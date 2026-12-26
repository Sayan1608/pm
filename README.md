# Project Management MVP

A single-board Kanban app with an AI assistant. Next.js is exported as static files and served by FastAPI, with SQLite for storage. Everything runs in one Docker container.

## Run

Requires Docker. Copy `.env.example` to `.env` and set `OPENROUTER_API_KEY` for the AI sidebar; the board works without it.

```bash
./scripts/start.sh      # macOS, Linux
scripts\start.ps1       # Windows
```

The app serves on http://localhost:8000. Sign in with `user` / `password`, which is a client-side demo gate, not authentication. Stop it with `./scripts/stop.sh` or `scripts\stop.ps1`.

Board data lives in the `pm_data` Docker volume at `/data/kanban.sqlite3` and survives restarts.

## Tests

```bash
cd backend  && uv run pytest -q && uv run ruff check .
cd frontend && npm run lint && npm run test:unit
cd frontend && npm run test:e2e     # needs the app running on port 8000
```

## Configuration

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Required for the AI sidebar. Backend only. |
| `OPENROUTER_MODEL` | Defaults to `openai/gpt-oss-120b`. |
| `SHOWCASE_TOKEN` | When set, AI requests must send a matching `X-Showcase-Token`. Set this on any public deployment; visitors get it from a `?token=...` link. |
| `DATABASE_PATH` | SQLite location. Defaults to `/data/kanban.sqlite3`. |

## Documentation

`docs/PLAN.md` records the build, `docs/DATABASE.md` the schema, and `docs/code_review.md` the review findings and their status.
