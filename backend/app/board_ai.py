import copy
import sqlite3
from collections.abc import Sequence
from typing import Literal
from uuid import uuid4

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    field_validator,
    model_validator,
)

from app.board_api import POSITION_OFFSET, read_board
from app.database import write_transaction

BOARD_RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {
        "response": {"type": "string"},
        "changes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["create_card", "edit_card", "move_card"]},
                    "card_id": {"type": ["string", "null"]},
                    "column_id": {"type": ["string", "null"]},
                    "title": {"type": ["string", "null"]},
                    "details": {"type": ["string", "null"]},
                    "position": {"type": ["integer", "null"]},
                },
                "required": ["action", "card_id", "column_id", "title", "details", "position"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["response", "changes"],
    "additionalProperties": False,
}


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, content: str) -> str:
        content = content.strip()
        if not content:
            raise ValueError("Message content must not be blank")
        return content


class BoardChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["create_card", "edit_card", "move_card"]
    card_id: str | None
    column_id: str | None
    title: str | None
    details: str | None
    position: int | None = Field(ge=0)

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, title: str | None) -> str | None:
        if title is not None:
            title = title.strip()
            if not title:
                raise ValueError("Title must not be blank")
        return title

    @model_validator(mode="after")
    def require_action_fields(self):
        if self.action == "create_card":
            if self.column_id is None or self.title is None:
                raise ValueError("create_card requires column_id and title")
            if self.card_id is not None or self.position is not None:
                raise ValueError("create_card does not accept card_id or position")
        elif self.action == "edit_card":
            if self.card_id is None or (self.title is None and self.details is None):
                raise ValueError("edit_card requires card_id and at least one field")
            if self.column_id is not None or self.position is not None:
                raise ValueError("edit_card does not accept column_id or position")
        elif self.action == "move_card":
            if self.card_id is None or self.column_id is None:
                raise ValueError("move_card requires card_id and column_id")
            if self.title is not None or self.details is not None:
                raise ValueError("move_card does not accept title or details")
        return self


class BoardAIResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    response: str
    changes: list[BoardChange]

    @field_validator("response")
    @classmethod
    def response_must_not_be_blank(cls, response: str) -> str:
        response = response.strip()
        if not response:
            raise ValueError("Response must not be blank")
        return response


class BoardChangeError(Exception):
    pass


def parse_board_response(content: str) -> BoardAIResponse:
    try:
        return BoardAIResponse.model_validate_json(content)
    except (ValidationError, ValueError):
        raise BoardChangeError(
            "The AI reply could not be read as a board update. "
            "Try again with a shorter request."
        ) from None


def apply_board_changes(
    connection: sqlite3.Connection, board_id: int, changes: Sequence[BoardChange]
) -> dict:
    if not changes:
        return read_board(connection, board_id)

    with write_transaction(connection):
        _apply_validated_changes(connection, board_id, changes)
    return read_board(connection, board_id)


def _apply_validated_changes(
    connection: sqlite3.Connection, board_id: int, changes: Sequence[BoardChange]
) -> None:
    board = read_board(connection, board_id)
    updated = copy.deepcopy(board)
    new_card_ids: set[str] = set()

    for change in changes:
        column_by_id = {column["id"]: column for column in updated["columns"]}
        if change.action == "create_card":
            if change.column_id not in column_by_id:
                raise BoardChangeError("AI referenced an unknown column")
            card_id = f"card-{uuid4().hex}"
            updated["cards"][card_id] = {
                "id": card_id,
                "title": change.title,
                "details": change.details or "",
            }
            column_by_id[change.column_id]["cardIds"].append(card_id)
            new_card_ids.add(card_id)
        elif change.action == "edit_card":
            card = updated["cards"].get(change.card_id)
            if card is None:
                raise BoardChangeError("AI referenced an unknown card")
            if change.title is not None:
                card["title"] = change.title
            if change.details is not None:
                card["details"] = change.details
        else:
            card = updated["cards"].get(change.card_id)
            destination = column_by_id.get(change.column_id)
            if card is None:
                raise BoardChangeError("AI referenced an unknown card")
            if destination is None:
                raise BoardChangeError("AI referenced an unknown column")
            source = next(
                column
                for column in updated["columns"]
                if change.card_id in column["cardIds"]
            )
            source["cardIds"].remove(change.card_id)
            position = change.position
            if position is None:
                position = len(destination["cardIds"])
            if position > len(destination["cardIds"]):
                raise BoardChangeError("AI requested a position outside the column")
            destination["cardIds"].insert(position, change.card_id)

    connection.execute(
        "UPDATE cards SET position = position + ? "
        "WHERE column_id IN (SELECT id FROM board_columns WHERE board_id = ?)",
        (POSITION_OFFSET, board_id),
    )
    for column in updated["columns"]:
        for position, card_id in enumerate(column["cardIds"]):
            card = updated["cards"][card_id]
            if card_id in new_card_ids:
                connection.execute(
                    "INSERT INTO cards (id, column_id, title, details, position) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (card_id, column["id"], card["title"], card["details"], position),
                )
            else:
                connection.execute(
                    "UPDATE cards SET column_id = ?, title = ?, details = ?, "
                    "position = ? WHERE id = ?",
                    (column["id"], card["title"], card["details"], position, card_id),
                )
