# Backend guide

The backend is a FastAPI application in `app/main.py`. It currently exposes `/api/health` and `/api/hello`, then serves files from `app/static/` at `/`. The static directory contains the temporary hello-world page used for Part 2; Part 3 will replace it with the built Next.js frontend.

Dependencies and Python version are defined in `pyproject.toml` and locked in `uv.lock`. The Dockerfile installs them with `uv sync` and runs Uvicorn on port 8000. The root `.env` is supplied to the container at runtime by Docker Compose; it is excluded from the Docker build context.

Run the API locally from `backend/` with `uv run uvicorn app.main:app --reload` after syncing dependencies. Backend tests and SQLite board routes will be added in later plan parts.
