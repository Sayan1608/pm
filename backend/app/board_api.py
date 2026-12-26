import sqlite3
from collections.abc import Iterator
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.database import connect_database, write_transaction

router = APIRouter(prefix="/api/users/{username}/board", tags=["board"])
POSITION_OFFSET = 1_000_000_000


class ColumnRename(BaseModel):
    title: str

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, title: str) -> str:
        title = title.strip()
        if not title:
            raise ValueError("Title must not be blank")
        return title


class CardCreate(BaseModel):
    column_id: str
    title: str
    details: str = ""

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, title: str) -> str:
        title = title.strip()
        if not title:
            raise ValueError("Title must not be blank")
        return title


class CardEdit(BaseModel):
    title: str
    details: str = ""

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, title: str) -> str:
        title = title.strip()
        if not title:
            raise ValueError("Title must not be blank")
        return title


class CardMove(BaseModel):
    column_id: str
    position: int = Field(ge=0)


def get_connection(request: Request) -> Iterator[sqlite3.Connection]:
    connection = connect_database(request.app.state.database_path)
    try:
        yield connection
    finally:
        connection.close()


def require_board_id(connection: sqlite3.Connection, username: str) -> int:
    board = connection.execute(
        "SELECT boards.id FROM boards "
        "JOIN users ON users.id = boards.user_id "
        "WHERE users.username = ?",
        (username,),
    ).fetchone()
    if board is None:
        raise HTTPException(status_code=404, detail="User board not found")
    return board["id"]


def read_board(connection: sqlite3.Connection, board_id: int) -> dict:
    columns = connection.execute(
        "SELECT id, title FROM board_columns "
        "WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()
    cards = connection.execute(
        "SELECT cards.id, cards.title, cards.details, cards.column_id "
        "FROM cards JOIN board_columns ON board_columns.id = cards.column_id "
        "WHERE board_columns.board_id = ? "
        "ORDER BY board_columns.position, cards.position",
        (board_id,),
    ).fetchall()

    card_ids_by_column: dict[str, list[str]] = {column["id"]: [] for column in columns}
    cards_by_id: dict[str, dict[str, str]] = {}
    for card in cards:
        card_ids_by_column[card["column_id"]].append(card["id"])
        cards_by_id[card["id"]] = {
            "id": card["id"],
            "title": card["title"],
            "details": card["details"],
        }

    return {
        "columns": [
            {
                "id": column["id"],
                "title": column["title"],
                "cardIds": card_ids_by_column[column["id"]],
            }
            for column in columns
        ],
        "cards": cards_by_id,
    }


@router.get("")
def get_board(
    username: str, connection: sqlite3.Connection = Depends(get_connection)
) -> dict:
    board_id = require_board_id(connection, username)
    return read_board(connection, board_id)


@router.patch("/columns/{column_id}")
def rename_column(
    username: str,
    column_id: str,
    payload: ColumnRename,
    connection: sqlite3.Connection = Depends(get_connection),
) -> dict:
    board_id = require_board_id(connection, username)
    with connection:
        result = connection.execute(
            "UPDATE board_columns SET title = ? WHERE id = ? AND board_id = ?",
            (payload.title, column_id, board_id),
        )
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Column not found")
    return read_board(connection, board_id)


@router.post("/cards", status_code=201)
def create_card(
    username: str,
    payload: CardCreate,
    connection: sqlite3.Connection = Depends(get_connection),
) -> dict:
    board_id = require_board_id(connection, username)
    card_id = f"card-{uuid4().hex}"
    with write_transaction(connection):
        column = connection.execute(
            "SELECT id FROM board_columns WHERE id = ? AND board_id = ?",
            (payload.column_id, board_id),
        ).fetchone()
        if column is None:
            raise HTTPException(status_code=404, detail="Column not found")

        position = connection.execute(
            "SELECT COALESCE(MAX(position) + 1, 0) AS next_position "
            "FROM cards WHERE column_id = ?",
            (payload.column_id,),
        ).fetchone()["next_position"]
        connection.execute(
            "INSERT INTO cards (id, column_id, title, details, position) "
            "VALUES (?, ?, ?, ?, ?)",
            (card_id, payload.column_id, payload.title, payload.details, position),
        )
    return read_board(connection, board_id)


@router.patch("/cards/{card_id}")
def edit_card(
    username: str,
    card_id: str,
    payload: CardEdit,
    connection: sqlite3.Connection = Depends(get_connection),
) -> dict:
    board_id = require_board_id(connection, username)
    with connection:
        result = connection.execute(
            "UPDATE cards SET title = ?, details = ? "
            "WHERE id = ? AND column_id IN "
            "(SELECT id FROM board_columns WHERE board_id = ?)",
            (payload.title, payload.details, card_id, board_id),
        )
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Card not found")
    return read_board(connection, board_id)


@router.delete("/cards/{card_id}")
def delete_card(
    username: str,
    card_id: str,
    connection: sqlite3.Connection = Depends(get_connection),
) -> dict:
    board_id = require_board_id(connection, username)
    with connection:
        result = connection.execute(
            "DELETE FROM cards WHERE id = ? AND column_id IN "
            "(SELECT id FROM board_columns WHERE board_id = ?)",
            (card_id, board_id),
        )
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Card not found")
    return read_board(connection, board_id)


@router.patch("/cards/{card_id}/move")
def move_card(
    username: str,
    card_id: str,
    payload: CardMove,
    connection: sqlite3.Connection = Depends(get_connection),
) -> dict:
    board_id = require_board_id(connection, username)
    with write_transaction(connection):
        card = connection.execute(
            "SELECT cards.column_id FROM cards "
            "JOIN board_columns ON board_columns.id = cards.column_id "
            "WHERE cards.id = ? AND board_columns.board_id = ?",
            (card_id, board_id),
        ).fetchone()
        destination = connection.execute(
            "SELECT id FROM board_columns WHERE id = ? AND board_id = ?",
            (payload.column_id, board_id),
        ).fetchone()
        if card is None:
            raise HTTPException(status_code=404, detail="Card not found")
        if destination is None:
            raise HTTPException(status_code=404, detail="Column not found")

        source_column_id = card["column_id"]
        destination_column_id = payload.column_id
        source_ids = [
            row["id"]
            for row in connection.execute(
                "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
                (source_column_id,),
            ).fetchall()
        ]
        source_ids.remove(card_id)

        if source_column_id == destination_column_id:
            if payload.position > len(source_ids):
                raise HTTPException(
                    status_code=422, detail="Position is outside the column"
                )
            source_ids.insert(payload.position, card_id)
            connection.execute(
                "UPDATE cards SET position = position + ? WHERE column_id = ?",
                (POSITION_OFFSET, source_column_id),
            )
            for position, moved_id in enumerate(source_ids):
                connection.execute(
                    "UPDATE cards SET position = ? WHERE id = ?",
                    (position, moved_id),
                )
        else:
            destination_ids = [
                row["id"]
                for row in connection.execute(
                    "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
                    (destination_column_id,),
                ).fetchall()
            ]
            if payload.position > len(destination_ids):
                raise HTTPException(
                    status_code=422, detail="Position is outside the column"
                )
            destination_ids.insert(payload.position, card_id)

            connection.execute(
                "UPDATE cards SET position = position + ? WHERE column_id IN (?, ?)",
                (POSITION_OFFSET, source_column_id, destination_column_id),
            )
            for position, moved_id in enumerate(source_ids):
                connection.execute(
                    "UPDATE cards SET position = ? WHERE id = ?",
                    (position, moved_id),
                )
            for position, moved_id in enumerate(destination_ids):
                connection.execute(
                    "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
                    (destination_column_id, position, moved_id),
                )

    return read_board(connection, board_id)
