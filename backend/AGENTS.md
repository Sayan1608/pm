# Backend guide

The backend is a FastAPI application in `app/main.py`. It exposes `/api/health` and `/api/hello`, the user's board API under `/api/users/{username}/board`, then serves the built Next.js static export from `app/static/` at `/`.

Dependencies and Python version are defined in `pyproject.toml` and locked in `uv.lock`. The Dockerfile installs them with `uv sync` and runs Uvicorn on port 8000. The root `.env` is supplied to the container at runtime by Docker Compose; it is excluded from the Docker build context.

Run the API locally from `backend/` with `uv run uvicorn app.main:app --reload` after syncing dependencies. Run backend tests with `uv run pytest`. The app creates `/data/kanban.sqlite3` by default (override with `DATABASE_PATH`), creates the schema on startup, and seeds the MVP `user` board only when it has no board. Docker Compose mounts `pm_data` at `/data` so board changes persist across container restarts.

Board routes support reading a board, renaming columns, creating/editing/deleting cards, and moving cards between positions. The username path scopes board ownership; the current `user` / `password` sign-in is an MVP-only client experience, not secure authentication.
