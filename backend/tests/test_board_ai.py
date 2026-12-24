import json

import pytest
from fastapi.testclient import TestClient

from app import ai_api
from app.main import create_app


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path / "board.sqlite3")) as test_client:
        yield test_client


def response(content, changes=None):
    return json.dumps({"response": content, "changes": changes or []})


def test_board_ai_request_includes_board_history_and_message(client, monkeypatch):
    captured = {}

    def complete(messages, schema):
        captured["messages"] = messages
        captured["schema"] = schema
        return response("The board has five columns.")

    monkeypatch.setattr(ai_api, "request_structured_completion", complete)
    result = client.post(
        "/api/ai/users/user/board",
        json={
            "message": "How many columns are there?",
            "history": [
                {"role": "user", "content": "Help with the board"},
                {"role": "assistant", "content": "Sure."},
            ],
        },
    )

    assert result.status_code == 200
    assert result.json()["response"] == "The board has five columns."
    assert "col-backlog" in captured["messages"][0]["content"]
    assert captured["messages"][1:] == [
        {"role": "user", "content": "Help with the board"},
        {"role": "assistant", "content": "Sure."},
        {"role": "user", "content": "How many columns are there?"},
    ]
    assert captured["schema"] == ai_api.BOARD_RESPONSE_SCHEMA


def test_board_ai_can_create_edit_and_move_cards(client, monkeypatch):
    changes = [
        {
            "action": "create_card",
            "card_id": None,
            "column_id": "col-backlog",
            "title": "Prepare launch brief",
            "details": "Summarize the rollout.",
            "position": None,
        },
        {
            "action": "edit_card",
            "card_id": "card-1",
            "column_id": None,
            "title": "Align launch roadmap",
            "details": None,
            "position": None,
        },
        {
            "action": "move_card",
            "card_id": "card-2",
            "column_id": "col-review",
            "title": None,
            "details": None,
            "position": None,
        },
    ]
    monkeypatch.setattr(
        ai_api,
        "request_structured_completion",
        lambda messages, schema: response("Done.", changes),
    )

    result = client.post(
        "/api/ai/users/user/board", json={"message": "Update the board."}
    )

    assert result.status_code == 200
    board = result.json()["board"]
    assert board["cards"]["card-1"]["title"] == "Align launch roadmap"
    assert board["columns"][0]["cardIds"][-1].startswith("card-")
    created = board["cards"][board["columns"][0]["cardIds"][-1]]
    assert created["title"] == "Prepare launch brief"
    assert board["columns"][3]["cardIds"] == ["card-6", "card-2"]
    assert client.get("/api/users/user/board").json() == board


def test_board_ai_response_only_leaves_board_unchanged(client, monkeypatch):
    monkeypatch.setattr(
        ai_api,
        "request_structured_completion",
        lambda messages, schema: response("No changes needed."),
    )

    result = client.post(
        "/api/ai/users/user/board", json={"message": "Summarize the board."}
    )

    assert result.status_code == 200
    assert result.json()["response"] == "No changes needed."
    assert len(result.json()["board"]["cards"]) == 8


def test_invalid_ai_output_does_not_apply_partial_changes(client, monkeypatch):
    changes = [
        {
            "action": "edit_card",
            "card_id": "card-1",
            "column_id": None,
            "title": "Changed title",
            "details": None,
            "position": None,
        },
        {
            "action": "move_card",
            "card_id": "missing-card",
            "column_id": "col-review",
            "title": None,
            "details": None,
            "position": 0,
        },
    ]
    monkeypatch.setattr(
        ai_api,
        "request_structured_completion",
        lambda messages, schema: response("I tried to update the board.", changes),
    )

    result = client.post(
        "/api/ai/users/user/board", json={"message": "Edit and move cards."}
    )

    assert result.status_code == 502
    assert "unknown card" in result.json()["detail"]
    board = client.get("/api/users/user/board").json()
    assert board["cards"]["card-1"]["title"] == "Align roadmap themes"
    assert board["columns"][0]["cardIds"] == ["card-1", "card-2"]


def test_malformed_ai_json_does_not_change_board(client, monkeypatch):
    monkeypatch.setattr(
        ai_api, "request_structured_completion", lambda messages, schema: "not json"
    )

    result = client.post(
        "/api/ai/users/user/board", json={"message": "Move a card."}
    )

    assert result.status_code == 502
    assert result.json()["detail"] == "AI returned invalid structured output"
    assert client.get("/api/users/user/board").json()["columns"][0]["cardIds"] == [
        "card-1",
        "card-2",
    ]


def test_ai_request_rejects_invalid_history_and_missing_user(client):
    invalid_history = client.post(
        "/api/ai/users/user/board",
        json={"message": "Question", "history": [{"role": "system", "content": "bad"}]},
    )
    missing_user = client.post(
        "/api/ai/users/missing/board", json={"message": "Question"}
    )

    assert invalid_history.status_code == 422
    assert missing_user.status_code == 404


