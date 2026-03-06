import inspect
import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from openai import APIError, APIStatusError, AsyncOpenAI
from pydantic import BaseModel, field_validator

from .workspace_store import (
    DuplicateRecordError,
    MissingResourceError,
    NonEmptyCategoryError,
    WorkspaceStore,
)

load_dotenv()

DEFAULT_MODEL_NAME = "anthropic/claude-opus-4.6"
AVAILABLE_MODELS = (
    DEFAULT_MODEL_NAME,
    "google/gemini-3.1-pro-preview",
    "minimax/minimax-m2.5",
)


@dataclass(frozen=True)
class Settings:
    openrouter_api_key: str | None
    app_base_url: str | None
    app_name: str
    allowed_employee_ids: tuple[str, ...]
    workspace_db_path: Path


class ChatRequest(BaseModel):
    prompt: str
    model: str = DEFAULT_MODEL_NAME

    @field_validator("model")
    @classmethod
    def validate_model(cls, value: str) -> str:
        model = value.strip()
        if model not in AVAILABLE_MODELS:
            raise ValueError("Model is not supported.")
        return model


class CategoryRequest(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        name = value.strip()
        if not name:
            raise ValueError("Category name must not be empty.")
        return name


class PromptRequest(BaseModel):
    category_id: str
    title: str
    description: str = ""
    content: str

    @field_validator("category_id", "title", "content")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Field must not be empty.")
        return normalized

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str) -> str:
        return value.strip()


def get_settings() -> Settings:
    employee_ids = tuple(
        employee_id.strip()
        for employee_id in os.getenv(
            "ALLOWED_EMPLOYEE_IDS",
            "001,002,003,004,005,006",
        ).split(",")
        if employee_id.strip()
    )
    workspace_db_path = Path(
        os.getenv(
            "WORKSPACE_DB_PATH",
            str(Path(__file__).resolve().parents[1] / "data" / "workspace.sqlite3"),
        )
    )
    return Settings(
        openrouter_api_key=os.getenv("OPENROUTER_API_KEY"),
        app_base_url=os.getenv("APP_BASE_URL"),
        app_name=os.getenv("APP_NAME", "OpenRouter Chatbot"),
        allowed_employee_ids=employee_ids,
        workspace_db_path=workspace_db_path,
    )


def build_openrouter_client(settings: Settings) -> AsyncOpenAI:
    headers: dict[str, str] = {"X-OpenRouter-Title": settings.app_name}
    if settings.app_base_url:
        headers["HTTP-Referer"] = settings.app_base_url

    return AsyncOpenAI(
        api_key=settings.openrouter_api_key,
        base_url="https://openrouter.ai/api/v1",
        default_headers=headers,
    )


async def get_openrouter_client(request: Request, settings: Settings) -> AsyncOpenAI:
    client = getattr(request.app.state, "openrouter_client", None)
    if client is not None:
        return client

    if not settings.openrouter_api_key:
        raise HTTPException(
            status_code=500,
            detail="OPENROUTER_API_KEY is not configured on the server.",
        )

    client = build_openrouter_client(settings)
    request.app.state.openrouter_client = client
    return client


def get_workspace_store(request: Request, settings: Settings) -> WorkspaceStore:
    store = getattr(request.app.state, "workspace_store", None)
    if store is None:
        store = WorkspaceStore(settings.workspace_db_path)
        request.app.state.workspace_store = store
    return store


def validate_employee_id(employee_id: str, settings: Settings) -> None:
    if not employee_id.isdigit() or len(employee_id) != 3:
        raise HTTPException(status_code=403, detail="Employee ID must be a 3-digit code.")
    if employee_id not in settings.allowed_employee_ids:
        raise HTTPException(status_code=403, detail="Employee ID is not allowed.")


def serialize_category(category: Any) -> dict[str, str]:
    return {
        "id": category.id,
        "name": category.name,
        "createdAt": category.created_at,
        "updatedAt": category.updated_at,
    }


def serialize_prompt(prompt: Any) -> dict[str, str]:
    return {
        "id": prompt.id,
        "categoryId": prompt.category_id,
        "title": prompt.title,
        "description": prompt.description,
        "content": prompt.content,
        "createdAt": prompt.created_at,
        "updatedAt": prompt.updated_at,
    }


def format_sse(event: str, payload: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


def extract_error_message(chunk: Any) -> str | None:
    direct_error = getattr(chunk, "error", None)
    if direct_error:
        if isinstance(direct_error, str):
            return direct_error
        if isinstance(direct_error, dict):
            return str(direct_error.get("message") or direct_error)
        return str(direct_error)

    model_extra = getattr(chunk, "model_extra", None) or {}
    nested_error = model_extra.get("error")
    if nested_error:
        if isinstance(nested_error, dict):
            return str(nested_error.get("message") or nested_error)
        return str(nested_error)

    return None


def extract_delta_text(delta: Any) -> str:
    content = getattr(delta, "content", "")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
                continue
            if hasattr(item, "text") and item.text:
                parts.append(item.text)
                continue
            if isinstance(item, dict) and item.get("text"):
                parts.append(str(item["text"]))
        return "".join(parts)
    return ""


async def close_stream(stream: Any) -> None:
    close_method = getattr(stream, "close", None)
    if close_method is None:
        return
    result = close_method()
    if inspect.isawaitable(result):
        await result


def map_api_error(error: Exception) -> str:
    if isinstance(error, APIStatusError):
        status_messages = {
            401: "OpenRouter authentication failed. Check OPENROUTER_API_KEY.",
            402: "OpenRouter billing or credit issue blocked the request.",
            429: "OpenRouter rate limit reached. Retry in a moment.",
        }
        return status_messages.get(
            error.status_code,
            f"OpenRouter request failed with status {error.status_code}.",
        )

    if isinstance(error, APIError):
        return str(error.message or "OpenRouter request failed.")

    return "The model request failed unexpectedly."


app = FastAPI(title="OpenRouter Chatbot API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/workspaces/{employee_id}")
async def get_workspace(employee_id: str, request: Request, settings: Settings = Depends(get_settings)):
    validate_employee_id(employee_id, settings)
    store = get_workspace_store(request, settings)
    categories, prompts = store.get_workspace(employee_id)
    return {
        "employeeId": employee_id,
        "categories": [serialize_category(category) for category in categories],
        "prompts": [serialize_prompt(prompt) for prompt in prompts],
    }


@app.post("/api/workspaces/{employee_id}/categories")
async def create_category(
    employee_id: str,
    body: CategoryRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    validate_employee_id(employee_id, settings)
    store = get_workspace_store(request, settings)
    try:
        category = store.create_category(employee_id, body.name)
    except DuplicateRecordError as error:
        raise HTTPException(status_code=409, detail="Category name already exists.") from error

    return serialize_category(category)


@app.patch("/api/workspaces/{employee_id}/categories/{category_id}")
async def update_category(
    employee_id: str,
    category_id: str,
    body: CategoryRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    validate_employee_id(employee_id, settings)
    store = get_workspace_store(request, settings)
    try:
        category = store.update_category(employee_id, category_id, body.name)
    except DuplicateRecordError as error:
        raise HTTPException(status_code=409, detail="Category name already exists.") from error
    except MissingResourceError as error:
        raise HTTPException(status_code=404, detail="Category not found.") from error

    return serialize_category(category)


@app.delete("/api/workspaces/{employee_id}/categories/{category_id}", status_code=204)
async def delete_category(
    employee_id: str,
    category_id: str,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    validate_employee_id(employee_id, settings)
    store = get_workspace_store(request, settings)
    try:
        store.delete_category(employee_id, category_id)
    except NonEmptyCategoryError as error:
        raise HTTPException(
            status_code=409,
            detail="Category still contains prompts.",
        ) from error
    except MissingResourceError as error:
        raise HTTPException(status_code=404, detail="Category not found.") from error


@app.post("/api/workspaces/{employee_id}/prompts")
async def create_prompt(
    employee_id: str,
    body: PromptRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    validate_employee_id(employee_id, settings)
    store = get_workspace_store(request, settings)
    try:
        prompt = store.create_prompt(
            employee_id,
            body.category_id,
            body.title,
            body.description,
            body.content,
        )
    except MissingResourceError as error:
        raise HTTPException(status_code=404, detail="Category not found.") from error

    return serialize_prompt(prompt)


@app.patch("/api/workspaces/{employee_id}/prompts/{prompt_id}")
async def update_prompt(
    employee_id: str,
    prompt_id: str,
    body: PromptRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    validate_employee_id(employee_id, settings)
    store = get_workspace_store(request, settings)
    try:
        prompt = store.update_prompt(
            employee_id,
            prompt_id,
            body.category_id,
            body.title,
            body.description,
            body.content,
        )
    except MissingResourceError as error:
        raise HTTPException(status_code=404, detail="Prompt or category not found.") from error

    return serialize_prompt(prompt)


@app.delete("/api/workspaces/{employee_id}/prompts/{prompt_id}", status_code=204)
async def delete_prompt(
    employee_id: str,
    prompt_id: str,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    validate_employee_id(employee_id, settings)
    store = get_workspace_store(request, settings)
    try:
        store.delete_prompt(employee_id, prompt_id)
    except MissingResourceError as error:
        raise HTTPException(status_code=404, detail="Prompt not found.") from error


@app.post("/api/chat/stream")
async def stream_chat(
    body: ChatRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    prompt = body.prompt.strip()
    if not prompt:
        raise HTTPException(status_code=400, detail="Prompt must not be empty.")

    client = await get_openrouter_client(request, settings)
    model_name = body.model

    async def event_generator():
        stream = None
        finish_reason: str | None = None
        try:
            stream = await client.chat.completions.create(
                model=model_name,
                messages=[{"role": "user", "content": prompt}],
                stream=True,
                extra_body={
                    "reasoning": {"enabled": True, "exclude": True},
                    "provider": {"require_parameters": True},
                },
            )

            async for chunk in stream:
                if await request.is_disconnected():
                    break

                stream_error = extract_error_message(chunk)
                if stream_error:
                    yield format_sse("error", {"message": stream_error})
                    return

                choice = chunk.choices[0] if getattr(chunk, "choices", None) else None
                if choice is None:
                    continue

                if choice.finish_reason:
                    finish_reason = choice.finish_reason

                delta_text = extract_delta_text(choice.delta)
                if delta_text:
                    yield format_sse("token", {"delta": delta_text})

            if not await request.is_disconnected():
                yield format_sse(
                    "done",
                    {"model": model_name, "finish_reason": finish_reason},
                )
        except Exception as error:
            yield format_sse("error", {"message": map_api_error(error)})
        finally:
            if stream is not None:
                await close_stream(stream)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
