# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project instructions

`AGENTS.md` at the repo root holds the business requirements, technical decisions, color palette, and coding standards; read it first. `backend/AGENTS.md`, `frontend/AGENTS.md`, and `scripts/AGENTS.md` describe each area. `docs/PLAN.md` is the authoritative build log: Parts 1-11 are complete, each with its own tests, implementation decisions, and verification record. Update `docs/PLAN.md` when finishing work that corresponds to a part.

## Commands

Backend (from `backend/`, requires `uv`):

```bash
uv sync
uv run uvicorn app.main:app --reload
uv run pytest -q
uv run pytest tests/test_board_ai.py::test_name   # single test
```

Frontend (from `frontend/`):

```bash
npm run dev
npm run lint
npm run test:unit                       # Vitest, src/**/*.test.*
npm run test:unit -- src/lib/kanban.test.ts
npm run test:e2e                        # Playwright, tests/kanban.spec.ts
npx playwright test -g "sign in"        # single browser test
npm run build                           # static export to frontend/out
```

Full app (from repo root): `./scripts/start.sh` / `./scripts/stop.sh` on macOS and Linux, `scripts/start.ps1` / `scripts/stop.ps1` on Windows. These wrap Docker Compose and wait for the health check. The app serves on `http://localhost:8000`.

Playwright tests run against a *running container*, not `next dev`; start the app first, or point `PLAYWRIGHT_BASE_URL` at another instance.

## Architecture

One Docker image serves everything. The Dockerfile has two stages: `node:24` builds the Next.js static export (`output: "export"`), then the Python stage copies `frontend/out` into `backend/app/static`. FastAPI mounts that directory at `/` with `html=True`, so all API routes must stay under `/api/...` or the static mount swallows them. There is no Next.js server at runtime - avoid features that need one.

Request flow: browser -> same-origin `/api/...` -> FastAPI -> SQLite. The frontend never talks to OpenRouter; the API key lives only in the backend environment (root `.env`, passed in by Compose, excluded from the build context).

### Backend (`backend/app/`)

- `main.py` - `create_app(database_path)` factory; lifespan calls `initialize_database`, then routers are included and static files mounted last. Tests build apps against temporary SQLite files via this factory.
- `database.py` - schema creation plus the seed data for the MVP `user` board. Seeding happens only when that user has no board, so restarts preserve edits. Path defaults to `/data/kanban.sqlite3` (`DATABASE_PATH` overrides); Compose mounts the `pm_data` volume there.
- `board_api.py` - `/api/users/{username}/board`. `require_board_id` resolves ownership from the username path on every request, and every card query joins through `board_columns` to the board, which is what keeps users isolated. `read_board` returns the denormalized shape the frontend uses (`columns[].cardIds` + `cards` keyed by id). Card moves rewrite positions in one transaction, first shifting rows by `POSITION_OFFSET` to dodge the unique `(column_id, position)` constraint.
- `openrouter.py` - plain `urllib` POST to OpenRouter chat completions; `request_structured_completion` sends strict JSON Schema with `provider.require_parameters`. Model comes from `OPENROUTER_MODEL` (default `openai/gpt-oss-120b`). Raises `MissingOpenRouterKey` or `OpenRouterError`.
- `board_ai.py` - `BOARD_RESPONSE_SCHEMA` plus Pydantic validation of the model's `changes`. Only `create_card`, `edit_card`, and `move_card` are allowed. The whole batch is validated against an in-memory board snapshot before anything is written, then applied in one transaction - a single bad change leaves the board untouched.
- `ai_api.py` - `/api/ai/connectivity` and `/api/ai/users/{username}/board`. Builds the system prompt by embedding the current board JSON. Missing key -> 503, provider or change errors -> 502.

### Frontend (`frontend/src/`)

`AuthGate` holds signed-in state (credentials are in the browser bundle; MVP only, not authentication). `KanbanBoard` owns board state and dnd-kit handling, `BoardAssistant` owns the chat. Both mutate through `lib/boardApi.ts`, which hardcodes the `user` paths. Mutations are not optimistic: each API call returns the complete board and that response replaces local state, so failures leave the last good board visible with an error message. Pure board types and movement helpers live in `lib/kanban.ts`.

## Deployment

`render.yaml` deploys the same Dockerfile as one Render Free web service (`healthCheckPath: /api/health`, `PORT` honored by the container CMD). The free tier has no persistent disk, so SQLite resets to seed data on restart, and the showcase uses a `:free` OpenRouter model that is rate limited and may disappear from the catalog.
