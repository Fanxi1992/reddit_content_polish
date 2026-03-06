import json
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.main import app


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
        self.chat = SimpleNamespace(
            completions=SimpleNamespace(create=self._create),
        )

    async def _create(self, **_kwargs):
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
        response = client.post("/api/chat/stream", json={"prompt": "Hi"})

    app.state.openrouter_client = None

    assert response.status_code == 200
    events = iter_sse_events(response.text)
    assert events == [
        ("token", {"delta": "Hello"}),
        ("token", {"delta": " world"}),
        (
            "done",
            {"model": "anthropic/claude-opus-4.6", "finish_reason": "stop"},
        ),
    ]
    assert fake_client.stream.closed is True


def test_stream_maps_top_level_error():
    fake_client = FakeClient([make_chunk(error={"message": "upstream failed"})])
    app.state.openrouter_client = fake_client

    with TestClient(app) as client:
        response = client.post("/api/chat/stream", json={"prompt": "Hi"})

    app.state.openrouter_client = None

    assert response.status_code == 200
    events = iter_sse_events(response.text)
    assert events == [("error", {"message": "upstream failed"})]
