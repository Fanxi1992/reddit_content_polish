import inspect
import json
import os
from dataclasses import dataclass
from typing import Any

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from openai import APIError, APIStatusError, AsyncOpenAI
from pydantic import BaseModel

load_dotenv()

MODEL_NAME = "anthropic/claude-opus-4.6"


@dataclass(frozen=True)
class Settings:
    openrouter_api_key: str | None
    app_base_url: str | None
    app_name: str


class ChatRequest(BaseModel):
    prompt: str


def get_settings() -> Settings:
    return Settings(
        openrouter_api_key=os.getenv("OPENROUTER_API_KEY"),
        app_base_url=os.getenv("APP_BASE_URL"),
        app_name=os.getenv("APP_NAME", "OpenRouter Chatbot"),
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

    async def event_generator():
        stream = None
        finish_reason: str | None = None
        try:
            stream = await client.chat.completions.create(
                model=MODEL_NAME,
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
                    {"model": MODEL_NAME, "finish_reason": finish_reason},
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
