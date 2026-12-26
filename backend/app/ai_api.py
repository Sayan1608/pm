import json
import os
import secrets
import sqlite3

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field, field_validator

from app.board_ai import (
    BOARD_RESPONSE_SCHEMA,
    BoardChangeError,
    ChatMessage,
    apply_board_changes,
    parse_board_response,
)
from app.board_api import get_connection, read_board, require_board_id
from app.openrouter import (
    MissingOpenRouterKey,
    OpenRouterError,
    request_completion,
    request_structured_completion,
)

router = APIRouter(prefix="/api/ai", tags=["ai"])
HISTORY_LIMIT = 10


def require_showcase_token(x_showcase_token: str = Header(default="")) -> None:
    """Gate AI requests when SHOWCASE_TOKEN is set, so a public deployment
    cannot be used by anyone who finds the URL. Unset means open, for local use."""
    expected = os.getenv("SHOWCASE_TOKEN")
    if expected and not secrets.compare_digest(x_showcase_token, expected):
        raise HTTPException(status_code=401, detail="AI access requires a valid token")


class ConnectivityRequest(BaseModel):
    message: str

    @field_validator("message")
    @classmethod
    def message_must_not_be_blank(cls, message: str) -> str:
        message = message.strip()
        if not message:
            raise ValueError("Message must not be blank")
        return message


class BoardAIRequest(BaseModel):
    message: str
    history: list[ChatMessage] = Field(default_factory=list)

    @field_validator("message")
    @classmethod
    def message_must_not_be_blank(cls, message: str) -> str:
        message = message.strip()
        if not message:
            raise ValueError("Message must not be blank")
        return message


def build_board_messages(
    board: dict, history: list[ChatMessage], message: str
) -> list[dict[str, str]]:
    system_message = (
        "You help manage the user's Kanban board. Answer board questions and only "
        "propose create_card, edit_card, or move_card changes when asked. Use only "
        "the exact card and column IDs in the board. For create_card, omit card_id "
        "and position by setting them to null. For move_card, set position to null "
        "to append to the destination column when the user did not specify an order. "
        "For edit_card, set fields that should stay unchanged to null. Return an "
        "empty changes array when no board change "
        "is needed. Current board JSON:\n"
        f"{json.dumps(board, ensure_ascii=False)}"
    )
    messages = [{"role": "system", "content": system_message}]
    messages.extend(
        {"role": item.role, "content": item.content}
        for item in history[-HISTORY_LIMIT:]
    )
    messages.append({"role": "user", "content": message})
    return messages


@router.post("/connectivity", dependencies=[Depends(require_showcase_token)])
def check_connectivity(payload: ConnectivityRequest) -> dict[str, str]:
    try:
        return {"answer": request_completion(payload.message)}
    except MissingOpenRouterKey as error:
        raise HTTPException(status_code=503, detail=str(error)) from None
    except OpenRouterError as error:
        raise HTTPException(status_code=502, detail=str(error)) from None


@router.post(
    "/users/{username}/board", dependencies=[Depends(require_showcase_token)]
)
def chat_with_board(
    username: str,
    payload: BoardAIRequest,
    connection: sqlite3.Connection = Depends(get_connection),
) -> dict:
    board_id = require_board_id(connection, username)
    board = read_board(connection, board_id)
    messages = build_board_messages(board, payload.history, payload.message)

    try:
        raw_response = request_structured_completion(messages, BOARD_RESPONSE_SCHEMA)
        ai_response = parse_board_response(raw_response)
        updated_board = apply_board_changes(connection, board_id, ai_response.changes)
    except MissingOpenRouterKey as error:
        raise HTTPException(status_code=503, detail=str(error)) from None
    except (OpenRouterError, BoardChangeError) as error:
        raise HTTPException(status_code=502, detail=str(error)) from None

    return {"response": ai_response.response, "board": updated_board}
