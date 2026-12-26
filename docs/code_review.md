# Code review

Review of the whole repository at commit `79190f4`. Scope: `backend/app`, `backend/tests`, `frontend/src`, `frontend/tests`, Docker and Compose files, `render.yaml`, `scripts/`, and `docs/`.

Verification run for this review: eslint clean, 18/18 Vitest, 20/20 pytest, 8/8 Playwright against the container, plus live OpenRouter connectivity and a live structured board request. The build is in good shape; the findings below are about correctness under concurrency, state handling in two components, exposure of the public deployment, and leftover scaffolding.

Findings are ordered by severity. Each one names the evidence it rests on.

## High

### H1 Card edit form reverts changes made outside the component

`frontend/src/components/KanbanCard.tsx:16-17` seeds `title` and `details` with `useState(card.title)` / `useState(card.details)`. A `useState` initializer runs once per mounted instance, and the card keeps the same React key (`card.id`) when the board is replaced, so the form state never picks up a title changed by the AI assistant or by another client.

Proven with a temporary Vitest probe against `KanbanBoard`: the assistant renames `card-1` to "AI renamed this card", the card body correctly shows the new title (it reads `card.title` from props), but opening Edit prefills the stale `"Align roadmap themes"`, and clicking Save calls `editCard("card-1", "Align roadmap themes", ...)`. The user sees a card with the new title, clicks Edit, clicks Save, and silently reverts the assistant's work. This is quiet data loss, not just a display glitch.

### H2 The public deployment exposes an unauthenticated, uncapped AI endpoint

There is no authentication anywhere on the API. `frontend/src/components/SignIn.tsx:18` compares credentials in the browser, and `backend/app/board_api.py:66-76` treats the username path segment purely as an ownership selector. `docs/DATABASE.md` and `backend/AGENTS.md` both state this correctly for a local MVP.

`render.yaml` then publishes that same API on the public internet with a real `OPENROUTER_API_KEY`. Anyone who knows the URL can `POST /api/ai/users/user/board` with an arbitrary message and spend the key, and can read or rewrite the board through `/api/users/user/board` without signing in. The in-repo documentation describes the sign-in limitation but never flags this consequence of Part 11, and there is no rate limit, request cap, or shared secret.

### H3 Card moves read and write outside one transaction

`backend/app/board_api.py:208-283` resolves the card, the destination column, and the full ordering of the affected columns with plain reads, then opens `with connection:` and rewrites positions from the list it captured earlier. `backend/app/board_ai.py:118-188` does the same: `read_board`, a deep copy, validation of the whole batch, then a separate write block.

FastAPI dispatches these `def` endpoints to a worker threadpool, so requests genuinely run in parallel; a drag and an AI change arriving together can interleave read and write. The losing writer either persists an ordering computed from stale state or trips `UNIQUE (column_id, position)` and returns a 500. `connect_database` (`backend/app/database.py:103-110`) also leaves journal mode at the default and sets no `busy_timeout`, so a write collision surfaces as `database is locked` rather than waiting. No test covers concurrent mutation.

## Medium

### M1 Column title input keeps a value the server rejected

`frontend/src/components/KanbanColumn.tsx:123` holds the title in local state seeded from props, with the same once-only initializer problem as H1. The probe confirmed that after a rename fails with 503, the input still reads `"Typed but rejected"` while the server still holds `"Backlog"`, with only the generic banner to suggest otherwise. The column also will not reflect a title changed elsewhere until the page is reloaded. `frontend/tests/kanban.spec.ts:145` asserts the error banner appears but never asserts what the input shows afterwards.

### M2 Concurrent user actions are dropped without feedback

`frontend/src/components/KanbanBoard.tsx:72` returns `false` when `isSaving` is already set, and `handleDragEnd` (line 95) bails out the same way. A drag or a second edit that lands mid-save is discarded with no message; the card snaps back and nothing explains why.

### M3 Seed data is duplicated in two languages

`backend/app/database.py:6-71` defines the five columns and eight cards, and `frontend/src/lib/kanban.ts:18-72` defines the same board again as `initialData`. Nothing keeps them in step, and the backend is the only one that actually seeds anything. The frontend copy exists solely so tests have a fixture.

### M4 Part 2 scaffolding is still shipping

- `frontend/src/lib/kanban.ts:164` `createId` has no callers anywhere in `src` or `tests`.
- `initialData` is imported only by test files but lives in the production library, so it ships in the browser bundle.
- `backend/app/main.py:30` still serves `/api/hello`, the Part 2 placeholder. The only thing keeping it alive is the assertion at `frontend/tests/kanban.spec.ts:65-69`.

The project standard in `AGENTS.md` is "No extra features - focus on simplicity"; this is the opposite.

### M5 The position offset is a magic number in one of its two uses

`backend/app/board_api.py:11` defines `POSITION_OFFSET = 1_000_000_000`, and `backend/app/board_ai.py:170` hardcodes `position + 1000000000` in raw SQL instead of importing it. Two copies of the same trick, one of them unnamed.

### M6 The backend has no linter or formatter

The frontend runs eslint through `npm run lint`, while `backend/pyproject.toml` configures only pytest. Nothing enforces import order, unused names, or line length on the Python side, and `board_ai.py:6` already carries an over-long import line.

## Low

- **L1** `frontend/src/components/KanbanBoard.tsx:44-69` implements loading twice: `loadBoard` for the Retry button and a near-identical promise chain in the mount effect. One of them should call the other.
- **L2** `frontend/src/components/KanbanBoard.tsx:86` wraps a plain property read in `useMemo`, which costs more than it saves.
- **L3** `frontend/src/components/KanbanBoard.tsx:167` maps `column.cardIds` through `board.cards[cardId]` without a guard; a card id with no matching card would hand `undefined` to `KanbanCard` and throw during render. The backend keeps the two consistent today, so this is latent.
- **L4** `frontend/src/components/KanbanCard.tsx:80-82` labels the button `aria-label="Delete ..."` but renders the text "Remove". Voice control users say what they see, and the two disagree. The Playwright suite depends on the "Delete" name.
- **L5** There is no root `README.md`. `frontend/README.md` documents `npm run dev`, which is not how this app runs; the Docker scripts are described only inside `scripts/AGENTS.md`. The plan's completion criteria call for concise setup and operation instructions.
- **L6** The Dockerfile declares no `USER`, so Uvicorn runs as root in the container.
- **L7** There is no `.env.example`. `OPENROUTER_API_KEY` and the optional `OPENROUTER_MODEL` are discoverable only by reading the docs or the source.
- **L8** `frontend/src/components/BoardAssistant.tsx:15` grows the conversation without limit and sends all of it alongside the full board JSON on every turn (`backend/app/ai_api.py:52-70`), while `request_structured_completion` caps output at 2048 tokens. A long session eventually truncates the structured reply, which surfaces only as a generic "AI returned invalid structured output" 502.
- **L9** `frontend/tests/kanban.spec.ts` mutates the shared board it runs against and depends on prior state, with no fixture isolation or cleanup. This bit during this review: a leftover "Edited Playwright card" from an interrupted run made the suite assert against stale data, and the card had to be deleted by hand before the run could pass.

## Checked and not a problem

The `httpx2` dev dependency in `backend/pyproject.toml` looked like a typo for `httpx`, but it is legitimate: the installed Starlette declares `httpx2>=2.0.0` in its `full` extra, and `fastapi.testclient` works against it. No action needed.

## Status

Addressed on 2026-12-26, except L1 as noted. Part 12 of `docs/PLAN.md` holds the verification record.

| Finding | Status |
| --- | --- |
| H1 stale card edit form | Fixed. Edit state derives from props; Vitest covers the assistant-then-edit path. |
| H2 open AI endpoint | Fixed. `SHOWCASE_TOKEN` gates the AI routes, verified against the built image. |
| H3 read-modify-write races | Fixed. `BEGIN IMMEDIATE` around read-then-write mutations, WAL, busy timeout, and `check_same_thread=False`. Two concurrency tests added. |
| M1 stale column input | Fixed. The input falls back to the column prop after any blur. |
| M2 silently dropped actions | Fixed in the one place it can happen. Every button and field is already disabled during a save, so only a drag could be dropped silently; that path now reports "Another change is still saving." A Playwright test holds a create request open and drags while it is in flight. |
| M3 duplicated seed data | Fixed. The frontend copy is now a test fixture. |
| M4 Part 2 scaffolding | Fixed. `/api/hello`, `createId`, and `initialData` removed. |
| M5 duplicated offset | Fixed. `board_ai` imports `POSITION_OFFSET`. |
| M6 no backend linter | Fixed. Ruff added and passing. |
| L1 duplicated load paths | Not fixed. `react-hooks/set-state-in-effect` forbids calling a state-setting function in an effect body, so the split is required. A comment now records why. |
| L2 pointless memo | Fixed. |
| L3 unresolved card ids | Fixed. `flatMap` drops ids with no card. |
| L4 label and text disagree | Fixed. Both read "Remove"; selectors updated. |
| L5 no root README | Fixed. |
| L6 container runs as root | Fixed. Runs as uid 1001. An existing volume needs a one-time chown, recorded in the plan. |
| L7 no `.env.example` | Fixed. |
| L8 unbounded chat history | Fixed. Capped at 10 messages on both sides, and the parse failure now says what to do. |
| L9 e2e fixture isolation | Fixed. The suite clears and creates its own cards, and passes on repeat runs. |

Two further defects surfaced while fixing these, both real and both previously masked:

- `get_connection` is a generator dependency, and FastAPI can run a request's endpoint and that dependency's teardown on different threadpool workers. With sqlite3's default `check_same_thread=True` that raises `ProgrammingError` under concurrency. It had been passing only because anyio reuses one worker under light load.
- The browser suite's drag tests measured coordinates without scrolling the card into view. Columns are taller than the viewport and `boundingBox()` does not scroll, so on a taller board the drag began off screen and the card landed in an arbitrary column. The suite had been passing by luck of board state.

## Actions

Ordered by priority. H1, M1, and M4 are small, well-understood changes; H2 and H3 need a decision before code.

### Correctness

- [x] **H1** Prefill the card edit form from props at the moment editing opens, rather than from state seeded at mount. Simplest form: set `title`/`details` from `card` inside the Edit click handler, or mount the form under a key that includes the card's current values. Add a Vitest case asserting that a card changed by the assistant opens with the new title and that Save sends it.
- [x] **M1** Reset the column title input from `column.title` when a rename fails, and keep it in step when the board is replaced. Extend the existing Playwright failure test to assert the input reverts.
- [x] **H3** Wrap each mutation's reads and writes in one transaction. Open with `BEGIN IMMEDIATE` in `move_card` and `apply_board_changes`, and set `PRAGMA busy_timeout` plus WAL journal mode in `connect_database`. Add a backend test that issues two concurrent moves and asserts the board stays consistent and no request returns 500.
- [x] **L3** Filter out unresolved card ids in `KanbanBoard` before rendering, or type the lookup so the gap is explicit.

### Exposure

- [x] **H2** Decide what the Render deployment is for and write the decision into `docs/PLAN.md`. Options, cheapest first: take the public service down and demo locally; put the showcase behind a single shared secret checked by the backend; or keep it open but add a per-IP request cap on `/api/ai/...` and a hard spend limit on the OpenRouter key. Until then, treat the published URL as a key-spending endpoint open to anyone who finds it.
- [x] **L6** Add a non-root `USER` to the app stage of the Dockerfile.

### Simplification

- [x] **M4** Delete `createId`, move `initialData` out of `src/lib` into a test fixture under `src/test/`, and remove `/api/hello` along with its Playwright assertion.
- [x] **M3** Make `backend/app/database.py` the only definition of the seed board once M4 moves the frontend copy into the test fixtures.
- [x] **M5** Import `POSITION_OFFSET` from `board_api` into `board_ai` and drop the literal.
- [ ] **L1** Not done: the lint rule requires the split. A comment in `KanbanBoard.tsx` records why.
- [x] **L2** Drop the `cardsById` memo and read `board.cards` directly.

### Feedback and polish

- [x] **M2** Tell the user when an action is dropped because a save is in flight, or queue it. A disabled-state cue on the board during saves would also do.
- [x] **L4** Make the delete button's visible text and `aria-label` agree, and update the Playwright selector with it.
- [x] **L8** Cap the conversation history sent to the backend, and surface a clearer message when the structured reply fails to parse.

### Project hygiene

- [x] **L5** Add a short root `README.md` covering the Docker scripts, the ports, the `.env` requirement, and how to run each test suite. Keep it minimal, per the project standard.
- [x] **L7** Add a `.env.example` listing `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` with empty values.
- [x] **M6** Add ruff to the dev dependency group with a `uv run ruff check` command, and record it in `backend/AGENTS.md`.
- [x] **L9** Give the Playwright suite its own board state: run it against a container with a throwaway volume, or have each test clean up the cards it creates.
