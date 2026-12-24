# SQLite proposal

The proposed schema is in [DB_SCHEMA.json](DB_SCHEMA.json). It has four tables: `users` owns boards, each user has at most one board, boards contain ordered `board_columns`, and columns contain ordered cards. Column and card IDs remain text IDs to match the frontend. Positions preserve order and are unique within their board or column.

The planned database path is `/data/kanban.sqlite3` in the container, backed by the Compose volume `pm_data:/data`. The backend will enable SQLite foreign keys on each connection, create the database and tables if missing, and seed the existing five-column sample board only when the MVP user has no board. Existing data will be preserved.

The MVP username is `user`; the client-side demo password is not stored in SQLite. The board API uses `/api/users/{username}/board` to scope ownership, and the frontend uses `user`. This path is an ownership selector, not authentication: the current sign-in remains an MVP-only client experience. A future authentication layer must derive the username on the server. Card moves are restricted to columns on the requesting user's board.

The schema is implemented in `backend/app/database.py`; startup creates missing tables and seeds the sample board only when the `user` has no board. Docker Compose mounts `pm_data` at `/data` so the database persists across container restarts.
