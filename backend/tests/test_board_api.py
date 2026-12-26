from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.database import connect_database
from app.main import create_app


@pytest.fixture
def database_path(tmp_path):
    return tmp_path / "data" / "kanban.sqlite3"


@pytest.fixture
def client(database_path):
    with TestClient(create_app(database_path)) as test_client:
        yield test_client


def test_first_start_creates_database_and_seed_board(client, database_path):
    assert database_path.exists()

    response = client.get("/api/users/user/board")

    assert response.status_code == 200
    board = response.json()
    assert [column["id"] for column in board["columns"]] == [
        "col-backlog",
        "col-discovery",
        "col-progress",
        "col-review",
        "col-done",
    ]
    assert board["columns"][0]["cardIds"] == ["card-1", "card-2"]
    assert len(board["cards"]) == 8

    connection = connect_database(database_path)
    try:
        assert connection.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        users = connection.execute("SELECT username FROM users").fetchall()
        assert [row["username"] for row in users] == ["user"]
    finally:
        connection.close()


def test_restart_preserves_existing_board(client, database_path):
    renamed = client.patch(
        "/api/users/user/board/columns/col-backlog",
        json={"title": "Queued"},
    )
    assert renamed.status_code == 200

    with TestClient(create_app(database_path)) as restarted_client:
        board = restarted_client.get("/api/users/user/board").json()

    assert board["columns"][0]["title"] == "Queued"
    assert len(board["cards"]) == 8


def test_rename_column_and_create_edit_delete_card(client):
    renamed = client.patch(
        "/api/users/user/board/columns/col-review",
        json={"title": "Ready"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["columns"][3]["title"] == "Ready"

    created = client.post(
        "/api/users/user/board/cards",
        json={
            "column_id": "col-review",
            "title": "Ship API",
            "details": "Write and verify routes.",
        },
    )
    assert created.status_code == 201
    board = created.json()
    card_id = board["columns"][3]["cardIds"][-1]
    assert board["cards"][card_id] == {
        "id": card_id,
        "title": "Ship API",
        "details": "Write and verify routes.",
    }

    edited = client.patch(
        f"/api/users/user/board/cards/{card_id}",
        json={"title": "Ship verified API", "details": "Routes verified."},
    )
    assert edited.status_code == 200
    assert edited.json()["cards"][card_id]["title"] == "Ship verified API"
    assert edited.json()["cards"][card_id]["details"] == "Routes verified."

    deleted = client.delete(f"/api/users/user/board/cards/{card_id}")
    assert deleted.status_code == 200
    assert card_id not in deleted.json()["cards"]
    assert card_id not in deleted.json()["columns"][3]["cardIds"]


def test_move_card_reorders_within_and_between_columns(client):
    reordered = client.patch(
        "/api/users/user/board/cards/card-2/move",
        json={"column_id": "col-backlog", "position": 0},
    )
    assert reordered.status_code == 200
    assert reordered.json()["columns"][0]["cardIds"] == ["card-2", "card-1"]

    moved = client.patch(
        "/api/users/user/board/cards/card-2/move",
        json={"column_id": "col-review", "position": 1},
    )
    assert moved.status_code == 200
    board = moved.json()
    assert board["columns"][0]["cardIds"] == ["card-1"]
    assert board["columns"][3]["cardIds"] == ["card-6", "card-2"]


def test_user_boards_are_isolated(client, database_path):
    connection = connect_database(database_path)
    try:
        with connection:
            connection.execute("INSERT INTO users (username) VALUES ('alice')")
            alice_id = connection.execute(
                "SELECT id FROM users WHERE username = 'alice'"
            ).fetchone()["id"]
            board_id = connection.execute(
                "INSERT INTO boards (user_id) VALUES (?)", (alice_id,)
            ).lastrowid
            connection.execute(
                "INSERT INTO board_columns (id, board_id, title, position) "
                "VALUES ('alice-backlog', ?, 'Alice backlog', 0)",
                (board_id,),
            )
            connection.execute(
                "INSERT INTO cards (id, column_id, title, details, position) "
                "VALUES ('alice-card', 'alice-backlog', 'Alice task', '', 0)"
            )
    finally:
        connection.close()

    user_board = client.get("/api/users/user/board").json()
    alice_board = client.get("/api/users/alice/board").json()
    assert "alice-card" not in user_board["cards"]
    assert alice_board["columns"][0]["id"] == "alice-backlog"
    assert list(alice_board["cards"]) == ["alice-card"]

    cross_user_rename = client.patch(
        "/api/users/user/board/columns/alice-backlog",
        json={"title": "Changed"},
    )
    cross_user_edit = client.patch(
        "/api/users/user/board/cards/alice-card",
        json={"title": "Changed", "details": ""},
    )
    cross_user_move = client.patch(
        "/api/users/user/board/cards/card-1/move",
        json={"column_id": "alice-backlog", "position": 0},
    )
    assert cross_user_rename.status_code == 404
    assert cross_user_edit.status_code == 404
    assert cross_user_move.status_code == 404


def test_missing_records_and_invalid_values_return_errors(client):
    assert client.get("/api/users/missing/board").status_code == 404
    assert (
        client.patch(
            "/api/users/user/board/columns/missing",
            json={"title": "No column"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/users/user/board/cards",
            json={"column_id": "missing", "title": "No column"},
        ).status_code
        == 404
    )
    assert (
        client.patch(
            "/api/users/user/board/cards/missing",
            json={"title": "No card", "details": ""},
        ).status_code
        == 404
    )
    assert client.delete("/api/users/user/board/cards/missing").status_code == 404
    assert (
        client.patch(
            "/api/users/user/board/cards/card-1/move",
            json={"column_id": "col-review", "position": 100},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/users/user/board/columns/col-review",
            json={"title": "   "},
        ).status_code
        == 422
    )


def test_concurrent_card_creation_keeps_positions_unique(client):
    def create(index):
        return client.post(
            "/api/users/user/board/cards",
            json={"column_id": "col-review", "title": f"Concurrent {index}"},
        )

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(create, range(8)))

    assert [result.status_code for result in results] == [201] * 8
    board = client.get("/api/users/user/board").json()
    review = next(
        column for column in board["columns"] if column["id"] == "col-review"
    )
    assert len(review["cardIds"]) == 9
    assert len(set(review["cardIds"])) == 9


def test_concurrent_moves_leave_the_board_consistent(client):
    board = client.get("/api/users/user/board").json()
    card_ids = [card_id for column in board["columns"] for card_id in column["cardIds"]]

    def move(card_id):
        return client.patch(
            f"/api/users/user/board/cards/{card_id}/move",
            json={"column_id": "col-progress", "position": 0},
        )

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(move, card_ids))

    assert all(result.status_code == 200 for result in results)
    updated = client.get("/api/users/user/board").json()
    moved = [column for column in updated["columns"] if column["id"] == "col-progress"][0]
    assert sorted(moved["cardIds"]) == sorted(card_ids)
    assert len(updated["cards"]) == len(card_ids)
