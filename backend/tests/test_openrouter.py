import json
from io import BytesIO
from urllib.error import HTTPError

import pytest
from fastapi.testclient import TestClient

from app import ai_api, openrouter
from app.main import create_app


class FakeResponse:
    def __init__(self, body: bytes):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return None

    def read(self) -> bytes:
        return self.body


def test_request_completion_sends_model_message_and_bearer_key(monkeypatch):
    captured = {}

    def fake_urlopen(request, timeout):
        captured["url"] = request.full_url
        captured["headers"] = request.headers
        captured["payload"] = json.loads(request.data)
        captured["timeout"] = timeout
        return FakeResponse(
            b'{"choices":[{"message":{"content":"4"}}]}'
        )

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret")
    monkeypatch.setattr(openrouter, "urlopen", fake_urlopen)

    assert openrouter.request_completion("2+2") == "4"
    assert captured["url"] == openrouter.OPENROUTER_URL
    assert captured["headers"]["Authorization"] == "Bearer test-secret"
    assert captured["payload"] == {
        "model": "openai/gpt-oss-120b",
        "messages": [{"role": "user", "content": "2+2"}],
        "max_tokens": 64,
    }
    assert captured["timeout"] == 30


def test_structured_completion_sends_schema_and_conversation(monkeypatch):
    captured = {}

    def fake_urlopen(request, timeout):
        captured["payload"] = json.loads(request.data)
        return FakeResponse(
            b'{"choices":[{"message":{"content":"{\\"response\\":\\"ok\\",\\"changes\\":[]}"}}]}'
        )

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret")
    monkeypatch.setattr(openrouter, "urlopen", fake_urlopen)
    messages = [
        {"role": "system", "content": "Board context"},
        {"role": "user", "content": "Move a card"},
    ]
    schema = {"type": "object", "properties": {"response": {"type": "string"}}}

    result = openrouter.request_structured_completion(messages, schema)

    assert result == '{"response":"ok","changes":[]}'
    assert captured["payload"]["messages"] == messages
    assert captured["payload"]["response_format"] == {
        "type": "json_schema",
        "json_schema": {
            "name": "board_assistant_response",
            "strict": True,
            "schema": schema,
        },
    }
    assert captured["payload"]["provider"] == {"require_parameters": True}


def test_request_completion_requires_api_key(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    with pytest.raises(openrouter.MissingOpenRouterKey):
        openrouter.request_completion("2+2")


def test_request_completion_reports_provider_http_failure(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret")
    monkeypatch.setattr(
        openrouter,
        "urlopen",
        lambda *args, **kwargs: (_ for _ in ()).throw(
            HTTPError(openrouter.OPENROUTER_URL, 401, "Unauthorized", {}, BytesIO())
        ),
    )

    with pytest.raises(openrouter.OpenRouterError, match="HTTP 401"):
        openrouter.request_completion("2+2")


def test_request_completion_rejects_invalid_provider_response(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret")
    monkeypatch.setattr(openrouter, "urlopen", lambda *args, **kwargs: FakeResponse(b"{}"))

    with pytest.raises(openrouter.OpenRouterError, match="did not include an answer"):
        openrouter.request_completion("2+2")


def test_connectivity_endpoint_returns_provider_answer(monkeypatch, tmp_path):
    monkeypatch.setattr(ai_api, "request_completion", lambda message: f"answer: {message}")
    with TestClient(create_app(tmp_path / "db.sqlite3")) as client:
        response = client.post("/api/ai/connectivity", json={"message": "2+2"})

    assert response.status_code == 200
    assert response.json() == {"answer": "answer: 2+2"}


def test_connectivity_endpoint_exposes_configuration_and_provider_errors(monkeypatch, tmp_path):
    def missing_key(_message):
        raise openrouter.MissingOpenRouterKey("OPENROUTER_API_KEY is not configured")

    monkeypatch.setattr(ai_api, "request_completion", missing_key)
    with TestClient(create_app(tmp_path / "missing.sqlite3")) as client:
        missing = client.post("/api/ai/connectivity", json={"message": "2+2"})

    assert missing.status_code == 503
    assert missing.json()["detail"] == "OPENROUTER_API_KEY is not configured"

    def provider_error(_message):
        raise openrouter.OpenRouterError("OpenRouter returned HTTP 401")

    monkeypatch.setattr(ai_api, "request_completion", provider_error)
    with TestClient(create_app(tmp_path / "provider.sqlite3")) as client:
        failed = client.post("/api/ai/connectivity", json={"message": "2+2"})

    assert failed.status_code == 502
    assert failed.json()["detail"] == "OpenRouter returned HTTP 401"


def test_connectivity_endpoint_rejects_blank_message(tmp_path):
    with TestClient(create_app(tmp_path / "db.sqlite3")) as client:
        response = client.post("/api/ai/connectivity", json={"message": "  "})

    assert response.status_code == 422


def test_ai_routes_require_the_showcase_token_when_configured(monkeypatch, tmp_path):
    monkeypatch.setenv("SHOWCASE_TOKEN", "secret-token")
    monkeypatch.setattr(ai_api, "request_completion", lambda message: "4")
    with TestClient(create_app(tmp_path / "token.sqlite3")) as client:
        missing = client.post("/api/ai/connectivity", json={"message": "2+2"})
        wrong = client.post(
            "/api/ai/connectivity",
            json={"message": "2+2"},
            headers={"X-Showcase-Token": "guess"},
        )
        allowed = client.post(
            "/api/ai/connectivity",
            json={"message": "2+2"},
            headers={"X-Showcase-Token": "secret-token"},
        )
        board = client.post(
            "/api/ai/users/user/board",
            json={"message": "Summarize the board."},
        )

    assert missing.status_code == 401
    assert wrong.status_code == 401
    assert allowed.json() == {"answer": "4"}
    assert board.status_code == 401
