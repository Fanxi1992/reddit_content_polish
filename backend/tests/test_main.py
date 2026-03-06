import json
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.main import app
from app.workspace_store import WorkspaceStore


def iter_sse_events(raw_text: str):
    chunks = [chunk for chunk in raw_text.strip().split("\n\n") if chunk.strip()]
    events = []
    for chunk in chunks:
        lines = chunk.splitlines()
        event_name = lines[0].removeprefix("event: ").strip()
        payload = json.loads(lines[1].removeprefix("data: ").strip())
        events.append((event_name, payload))
    return events


class FakeStream:
    def __init__(self, chunks):
        self._chunks = iter(chunks)
        self.closed = False

    def __aiter__(self):
        return self

    async def __anext__(self):
        try:
            return next(self._chunks)
        except StopIteration as error:
            raise StopAsyncIteration from error

    async def close(self):
        self.closed = True


class FakeClient:
    def __init__(self, chunks):
        self.stream = FakeStream(chunks)
        self.last_kwargs = None
        self.chat = SimpleNamespace(
            completions=SimpleNamespace(create=self._create),
        )

    async def _create(self, **kwargs):
        self.last_kwargs = kwargs
        return self.stream


def make_chunk(*, content="", finish_reason=None, error=None):
    return SimpleNamespace(
        choices=[
            SimpleNamespace(
                delta=SimpleNamespace(content=content),
                finish_reason=finish_reason,
            )
        ],
        error=error,
        model_extra={},
    )


def create_workspace_store(tmp_path: Path):
    return WorkspaceStore(tmp_path / "workspace.sqlite3")


def test_empty_prompt_returns_400():
    with TestClient(app) as client:
        response = client.post("/api/chat/stream", json={"prompt": "   "})

    assert response.status_code == 400
    assert response.json()["detail"] == "Prompt must not be empty."


def test_stream_emits_tokens_then_done():
    fake_client = FakeClient(
        [
            make_chunk(content="Hello"),
            make_chunk(content=" world", finish_reason="stop"),
        ]
    )
    app.state.openrouter_client = fake_client

    with TestClient(app) as client:
        response = client.post(
            "/api/chat/stream",
            json={"prompt": "Hi", "model": "google/gemini-3.1-pro-preview"},
        )

    app.state.openrouter_client = None

    assert response.status_code == 200
    events = iter_sse_events(response.text)
    assert events == [
        ("token", {"delta": "Hello"}),
        ("token", {"delta": " world"}),
        (
            "done",
            {"model": "google/gemini-3.1-pro-preview", "finish_reason": "stop"},
        ),
    ]
    assert fake_client.last_kwargs["model"] == "google/gemini-3.1-pro-preview"
    assert fake_client.stream.closed is True


def test_stream_rejects_unsupported_model():
    with TestClient(app) as client:
        response = client.post(
            "/api/chat/stream",
            json={"prompt": "Hi", "model": "openai/not-allowed"},
        )

    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == "Value error, Model is not supported."


def test_stream_maps_top_level_error():
    fake_client = FakeClient([make_chunk(error={"message": "upstream failed"})])
    app.state.openrouter_client = fake_client

    with TestClient(app) as client:
        response = client.post("/api/chat/stream", json={"prompt": "Hi"})

    app.state.openrouter_client = None

    assert response.status_code == 200
    events = iter_sse_events(response.text)
    assert events == [("error", {"message": "upstream failed"})]


def test_workspace_requires_allowed_employee_id(tmp_path, monkeypatch):
    monkeypatch.setenv("ALLOWED_EMPLOYEE_IDS", "001,002")
    app.state.workspace_store = create_workspace_store(tmp_path)

    with TestClient(app) as client:
        response = client.get("/api/workspaces/999")

    app.state.workspace_store = None

    assert response.status_code == 403
    assert response.json()["detail"] == "Employee ID is not allowed."


def test_workspace_bootstrap_returns_only_current_employee_data(tmp_path, monkeypatch):
    monkeypatch.setenv("ALLOWED_EMPLOYEE_IDS", "001,002")
    store = create_workspace_store(tmp_path)
    app.state.workspace_store = store

    category_001 = store.create_category("001", "Alpha")
    category_002 = store.create_category("002", "Beta")
    store.create_prompt("001", category_001.id, "Prompt A", "", "Content A")
    store.create_prompt("002", category_002.id, "Prompt B", "", "Content B")

    with TestClient(app) as client:
        response = client.get("/api/workspaces/001")

    app.state.workspace_store = None

    assert response.status_code == 200
    payload = response.json()
    assert payload["employeeId"] == "001"
    assert [category["name"] for category in payload["categories"]] == ["Alpha"]
    assert [prompt["title"] for prompt in payload["prompts"]] == ["Prompt A"]


def test_category_duplicate_and_non_empty_delete_are_blocked(tmp_path, monkeypatch):
    monkeypatch.setenv("ALLOWED_EMPLOYEE_IDS", "001")
    store = create_workspace_store(tmp_path)
    app.state.workspace_store = store

    with TestClient(app) as client:
        first = client.post("/api/workspaces/001/categories", json={"name": "Favorites"})
        duplicate = client.post("/api/workspaces/001/categories", json={"name": "Favorites"})
        category_id = first.json()["id"]
        client.post(
            "/api/workspaces/001/prompts",
            json={
                "category_id": category_id,
                "title": "P1",
                "description": "",
                "content": "Body",
            },
        )
        delete_response = client.delete(f"/api/workspaces/001/categories/{category_id}")

    app.state.workspace_store = None

    assert first.status_code == 200
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "Category name already exists."
    assert delete_response.status_code == 409
    assert delete_response.json()["detail"] == "Category still contains prompts."


def test_prompt_crud_persists_for_employee_workspace(tmp_path, monkeypatch):
    monkeypatch.setenv("ALLOWED_EMPLOYEE_IDS", "001")
    store = create_workspace_store(tmp_path)
    app.state.workspace_store = store

    with TestClient(app) as client:
        category = client.post("/api/workspaces/001/categories", json={"name": "Own"})
        category_id = category.json()["id"]
        create_response = client.post(
            "/api/workspaces/001/prompts",
            json={
                "category_id": category_id,
                "title": "Prompt A",
                "description": "Desc",
                "content": "Draft",
            },
        )
        prompt_id = create_response.json()["id"]
        update_response = client.patch(
            f"/api/workspaces/001/prompts/{prompt_id}",
            json={
                "category_id": category_id,
                "title": "Prompt B",
                "description": "Updated",
                "content": "Draft 2",
            },
        )
        workspace = client.get("/api/workspaces/001")
        delete_response = client.delete(f"/api/workspaces/001/prompts/{prompt_id}")
        workspace_after_delete = client.get("/api/workspaces/001")

    app.state.workspace_store = None

    assert create_response.status_code == 200
    assert update_response.status_code == 200
    assert workspace.status_code == 200
    assert workspace.json()["prompts"][0]["title"] == "Prompt B"
    assert workspace.json()["prompts"][0]["description"] == "Updated"
    assert delete_response.status_code == 204
    assert workspace_after_delete.json()["prompts"] == []
