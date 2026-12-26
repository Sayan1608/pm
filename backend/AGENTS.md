# Backend guide

The backend is a FastAPI application in `app/main.py`. It exposes `/api/health`, the user's board API under `/api/users/{username}/board`, the AI routes under `/api/ai/`, then serves the built Next.js static export from `app/static/` at `/`.

Dependencies and Python version are defined in `pyproject.toml` and locked in `uv.lock`. The Dockerfile installs them with `uv sync` and runs Uvicorn on port 8000 as the non-root `app` user (uid 1001). The root `.env` is supplied to the container at runtime by Docker Compose; it is excluded from the Docker build context.

Run the API locally from `backend/` with `uv run uvicorn app.main:app --reload` after syncing dependencies. Run backend tests with `uv run pytest` and lint with `uv run ruff check .`. Ruff is configured for pyflakes, error-class pycodestyle, and import sorting; `B008` stays off because FastAPI's `Depends()` belongs in parameter defaults.

The app creates `/data/kanban.sqlite3` by default (override with `DATABASE_PATH`), creates the schema on startup, and seeds the MVP `user` board only when it has no board. Docker Compose mounts `pm_data` at `/data` so board changes persist across container restarts.

## Database access

`connect_database` opens each connection with WAL journalling, a 10 second busy timeout, foreign keys on, and `check_same_thread=False`. The last of these is required: FastAPI may run a request's endpoint and the teardown of its connection dependency on different threadpool workers, and each request gets its own connection, so the connection is never shared between requests.

Mutations that read before they write - creating a card, moving a card, and applying AI changes - hold the write lock across both halves using `write_transaction`, which issues `BEGIN IMMEDIATE`. Without it, concurrent requests interleave and violate `UNIQUE (column_id, position)`. Single-statement mutations use a plain `with connection:` block.

## Routes

Board routes support reading a board, renaming columns, creating/editing/deleting cards, and moving cards between positions. The username path scopes board ownership; the current `user` / `password` sign-in is an MVP-only client experience, not secure authentication.

AI routes are gated by `require_showcase_token`. When `SHOWCASE_TOKEN` is set, requests must carry a matching `X-Showcase-Token` header or receive 401; when it is unset the routes are open, which is the local default. Set it on any public deployment so the OpenRouter key cannot be spent by anyone who finds the URL. Board routes are deliberately not gated: that data is ephemeral seed data.
