# Project Plan

## Product and technical scope

Build a local project management MVP with a single Kanban board for each signed-in user. The MVP sign-in uses the fixed credentials `user` / `password`; the data model should identify users so multiple users can be supported later. The board has a fixed set of columns whose names can be changed. Users can create, edit, delete, and drag cards between columns. An AI chat sidebar can answer questions about the current board and can optionally create, edit, or move cards.

The app uses a Next.js frontend exported as static files, a Python FastAPI backend, SQLite, and OpenRouter with `openai/gpt-oss-120b`. FastAPI serves the static frontend at `/` and provides the API. Docker is the local runtime. The OpenRouter key is read from the root `.env` and must not be included in the image or browser bundle. Start and stop scripts are provided for macOS, Windows, and Linux.

Keep the implementation focused on these requirements. Use the versions and idioms current when implementation starts. Preserve the existing frontend experience and color palette unless a change is needed for a requirement. Keep documentation concise and do not add emojis.

## Current status

- Part 1 is complete and approved.
- Part 2 is complete and approved. The user manually confirmed all routes and success criteria. The Docker hello-world app and Windows start/stop scripts were verified. A real Chromium browser check confirmed the page calls `/api/hello` and displays the response. Linux shell syntax and Compose command construction were checked in a Linux container; Docker-backed execution on macOS/Linux was not available in the current environment.
- Part 3 is complete, including dependency remediation and verification.
- Part 4 is complete.
- Parts 5, 6, and 7 are complete. The user approved the Part 5 schema. Backend, frontend unit, and Docker browser integration checks passed for Parts 6 and 7.
- Parts 8 through 13 are complete. Part 13 added the add-card and delete-card dialogs and the responsive layout, verified against the running container.

## Part 1: Planning and frontend documentation

- [x] Review the existing project instructions, plan, and frontend code.
- [x] Expand Parts 2–10 into implementation checklists, tests, and success criteria.
- [x] Add `frontend/AGENTS.md` describing the frontend structure and current behavior.
- [x] Have the user review and approve this plan before Part 2 begins.

**Tests:** No code test is needed for this documentation step. Review the plan against the business requirements and verify the frontend guide matches the repository.

**Success criteria:** Every later part has actionable checkboxes, tests, and observable completion criteria; the frontend guide describes the code that exists today; the user approves the plan before scaffolding.

## Part 2: Docker and backend scaffolding

- [x] Add a Dockerfile for the minimal FastAPI service and its example static HTML page. Part 3 will replace that page with the Next.js static export.
- [x] Add the minimal FastAPI application and a health/example API endpoint.
- [x] Configure Python dependencies and execution through `uv`.
- [x] Add macOS, Windows, and Linux start/stop scripts that build/start and stop the local container consistently.
- [x] Ensure the root `.env` supplies runtime configuration without copying the OpenRouter secret into the image or frontend build.
- [x] Add a minimal static hello-world page for this stage, to be replaced by the existing frontend in Part 3.

**Tests:** Build the Docker image; start it using the Windows PowerShell script; request `/`, `/api/health`, and `/api/hello`; confirm the page contains a browser API call; stop the container using the Windows script. The shell scripts are provided for macOS/Linux. Check that `.env` is excluded from the image and is optional at runtime.

**Verification record:** The image built successfully. PowerShell start and stop worked from the project root and another working directory; start waits for the health check. Direct HTTP checks passed for the page and both API endpoints. Headless Chromium observed HTTP 200 from `/api/hello` and the page displayed `Hello from FastAPI`. The app also started without `OPENROUTER_API_KEY`, and `.env` was absent from the image. Shell scripts passed syntax checks and a Linux-container stub check verified their Docker Compose arguments. macOS/Linux Docker-backed script execution was not tested because macOS was unavailable and Docker Desktop WSL integration was disabled.

**Success criteria:** The container runs locally, serves the example page at `/`, responds successfully from the example API endpoint, and can be stopped using the provided scripts.

## Part 3: Serve the existing frontend

- [x] Configure Next.js for static export and ensure the app can be built without runtime server features.
- [x] Update the Docker build to export the existing frontend and have FastAPI serve its static output at `/`.
- [x] Keep API paths separate from static asset and page routes.
- [x] Preserve the existing demo board and styling.
- [x] Add or adapt automated checks for static build and served-page behavior.

**Tests:** Frontend lint and all six unit tests passed. `npm run build` generated the static export. The Docker image built and started, and Playwright ran all three browser tests against the container: board and five columns rendered, static assets loaded, card creation and drag-and-drop worked, and both API routes responded successfully. Full and production-only `npm audit` checks report zero vulnerabilities after dependency updates.

**Verification record:** The home route was emitted as static output. FastAPI served the exported Next.js files at `/`; logs showed successful 200 responses for JavaScript, CSS, font assets, `/api/health`, and `/api/hello`. Next.js and its ESLint config are pinned to 16.5.3; Vitest and its coverage package are pinned to 4.1.12. All compatible audit fixes were applied without `--force`. The app and dependency tests passed, and the container was stopped after verification.

**Success criteria:** Opening the container at `/` shows the existing Kanban demo, its assets load, and the FastAPI endpoint still responds.

## Part 4: Fake sign-in and sign-out

- [x] Add a sign-in screen that accepts only `user` / `password`.
- [x] Hide the board until sign-in succeeds.
- [x] Add a sign-out action that returns to the sign-in screen.
- [x] Keep this explicitly an MVP-only client experience; do not present it as secure authentication.
- [x] Add unit and browser coverage for signed-out, invalid, valid, and signed-out-again states.

**Tests:** Lint and all 9 unit tests passed. The static build passed. Playwright ran all 5 browser tests against the Docker-served export: signed-out visit, both invalid credential cases, valid sign-in, sign-out, board display, static assets, existing card interactions, and API routes.

**Verification record:** Fresh page loads showed the sign-in form with no board columns. Incorrect username and incorrect password each kept the board hidden and showed the error. `user` / `password` revealed all five columns; sign-out hid them and returned to the form. The UI identifies the credentials as demo credentials. The Docker container was stopped after testing.

**Success criteria:** A fresh visit displays the sign-in screen; only the fixed credentials reveal the board; sign-out hides it again.

## Part 5: Database model proposal and approval

- [x] Propose a small SQLite schema for users, one board per user, columns, and cards.
- [x] Represent relationships and ordering explicitly so cards can move between columns and columns retain a fixed order.
- [x] Save the schema proposal as JSON under `docs/`.
- [x] Document the SQLite file location, table purpose, and initialization approach in a concise docs page.
- [x] Present the schema for user sign-off before implementing persistence in Part 6.

**Tests:** The JSON parsed successfully, and a consistency check confirmed that every foreign-key and unique-constraint column reference exists. The proposal was reviewed against the one-board-per-user, fixed ordered columns, and movable-card requirements. The user approved the schema before implementation in Part 6.

**Review files:** [docs/DB_SCHEMA.json](DB_SCHEMA.json) and [docs/DATABASE.md](DATABASE.md). The approved model uses `users`, `boards`, `board_columns`, and `cards`; defines ownership, fixed column order, card order, and same-board moves; and stores `/data/kanban.sqlite3` on a persistent Compose volume. The implementation is recorded in Part 6.

**Success criteria:** A reviewable JSON schema proposal and short database document exist, and the user approved the model before Part 6.

## Part 6: Backend board API and SQLite initialization

- [x] Initialize the SQLite database and required tables when the app starts, without overwriting existing data.
- [x] Add API routes to read and update the signed-in user's board.
- [x] Support the board operations required by the UI: rename a column, create/edit/delete a card, and move a card.
- [x] Validate request data and return clear success or error responses.
- [x] Use the MVP user identity consistently while keeping user ownership in the schema/API design.
- [x] Add backend unit tests for initialization, empty/default board behavior, each board operation, and invalid or missing records.

**Tests:** `uv run pytest -q` passed all 6 tests against temporary SQLite databases. Coverage verifies first-run creation and seed data, repeat startup preserving changes, column rename, card create/edit/delete, same-column and cross-column moves, unknown users and missing records, invalid titles/positions, foreign keys, and user board isolation. The Docker image built successfully. A container using an isolated named volume returned `/api/health`, `/api/hello`, the seeded board, and the static frontend; a column rename remained after restarting the container, and `/data/kanban.sqlite3` existed on the mounted volume. The default host port 8000 was occupied, so the smoke check used host port 18006.

**Implementation decisions:** Board ownership is resolved through `/api/users/{username}/board`; MVP requests use `user`. The username path scopes data but is not authentication. The client-side demo sign-in does not protect API requests, and a future authentication layer must derive the username on the server. SQLite startup creates missing tables and seeds the sample board only when `user` has no board.

**Success criteria:** A fresh database is created automatically; API reads and mutations persist correctly; tests confirm a user cannot read or change another user's board.

## Part 7: Connect the frontend to the backend

- [x] Replace in-memory board initialization and mutation with the backend API.
- [x] Load the signed-in user's persisted board and reflect successful changes in the UI.
- [x] Add card editing while retaining drag-and-drop, add, delete, and column rename behavior.
- [x] Handle loading and API failure states clearly without adding unrelated flows.
- [x] Add frontend tests for API behavior and browser integration tests against the running app.

**Tests:** Frontend lint passed; all 14 Vitest unit tests passed; all 6 Chromium tests passed against the Docker served app; the static production build passed; and all 6 backend tests passed. The browser suite verified sign-in, static assets and API health, board loading, rename, add, edit, drag between columns, reload persistence, delete persistence, and a visible message after a simulated 503 mutation failure. Docker tests used isolated SQLite storage and host port 18007 because port 8000 was occupied.

**Implementation decisions:** The static frontend calls the API on the same origin at `/api/users/user/board`. It loads the board after demo sign-in and shows a loading state; a failed initial load offers Retry. Each successful mutation replaces the visible board with the complete board returned by the API. Mutations are not applied optimistically; on failure, the last successful board stays visible and the UI shows the API error. Column titles save on Enter or blur, and card editing uses an inline form. Playwright targets the Docker-served app at `http://127.0.0.1:8000` by default; `PLAYWRIGHT_BASE_URL` selects another running instance.

**Success criteria:** Board changes persist across page refreshes, all required board interactions work through the API, and UI failures are visible to the user.

## Part 8: OpenRouter connectivity

- [x] Add a backend OpenRouter client using the configured API key and `openai/gpt-oss-120b` model.
- [x] Keep the API key on the backend and out of static assets, browser requests, and logs.
- [x] Add a small connectivity endpoint or focused backend operation for an AI request.
- [x] Add deterministic unit tests with the network call mocked and a manual live connectivity check using the configured key.

**Tests:** `uv run pytest -q` passed all 13 backend tests in Docker, including mocked request construction, response parsing, missing-key behavior, provider errors, and endpoint validation. A live backend request to OpenRouter using the root `.env` key returned `4` for `2+2`.

**Implementation:** `backend/app/openrouter.py` sends a non-streaming chat completion to OpenRouter. `POST /api/ai/connectivity` accepts a message and returns the provider answer; missing configuration returns 503 and provider failures return 502. The key is read from the backend environment and is not written to logs or returned to the browser.

**Success criteria:** A configured local instance can complete the `2+2` check through OpenRouter, and automated tests do not require a live key or network access.

## Part 9: Structured AI board operation

- [x] Extend the AI request to include the current board JSON, the user's message, and relevant conversation history.
- [x] Define and enforce a structured output containing a user-facing response and an optional set of board changes.
- [x] Limit supported changes to creating, editing, and moving cards; validate all referenced columns/cards and fields before applying changes.
- [x] Apply accepted changes through the same board persistence rules as normal API operations.
- [x] Add backend tests for response-only answers, valid single and multiple changes, malformed output, and invalid references.

**Tests:** `uv run pytest -q` passed all 20 backend tests in Docker. New tests cover board and history prompt inputs, strict OpenRouter schema request construction, response-only output, multiple create/edit/move operations, persistence, malformed output, invalid references, and unchanged data after a rejected multi-change response. A live request through `POST /api/ai/users/user/board` returned a board summary and confirmed the seeded 8 cards stayed unchanged.

**Implementation:** `POST /api/ai/users/{username}/board` accepts a message and optional `user` / `assistant` history. It sends the current board and conversation to OpenRouter using strict JSON Schema output. Supported actions are `create_card`, `edit_card`, and `move_card`. A move without a requested position appends the card to its destination column. The backend validates the entire proposed batch against a board snapshot before applying it in one SQLite transaction; invalid output returns a clear error without partial changes. The response includes both the assistant text and the resulting board.

**Success criteria:** Each request receives the board and conversation context; valid structured changes persist; invalid output leaves the board unchanged and returns a clear error.

## Part 10: AI chat sidebar

- [x] Add a sidebar chat widget to the signed-in board view.
- [x] Send user messages and conversation history to the backend AI endpoint.
- [x] Display assistant responses and clear request/loading/error states.
- [x] Refresh or update the visible board when the backend reports applied changes.
- [x] Add component and browser tests for chat, errors, and AI-driven board changes.

**Tests:** Frontend lint and static production build passed. All 18 frontend unit tests, all 8 Chromium browser tests against a fresh isolated Docker database, and all 20 backend tests passed. Browser tests cover a chat exchange, provider error feedback, and an AI response that updates the visible board without a reload. Backend tests verify that returned AI mutations persist and invalid output leaves the board unchanged.

**Implementation:** `BoardAssistant` appears alongside the board on wide screens and below it on narrower screens. It retains the conversation in the browser, sends the message and prior exchanges to the backend, and replaces the visible board with the returned board after a successful request.

**Success criteria:** The sidebar supports a complete chat exchange; AI board changes appear in the board and remain persisted after refresh.

## Part 11: Free public showcase deployment

- [x] Deploy the existing full-stack Docker application as one Render Free web service.
- [x] Configure backend environment variables without exposing secrets to the browser.
- [x] Use a currently available zero-cost OpenRouter model with structured output support for the showcase.
- [x] Verify the public site, API health, sign-in, board operations, and AI chat in a browser.

**Hosting limits:** Render Free services spin down after inactivity, so the first request can take about a minute. Their filesystem is ephemeral and there is no persistent disk on the free tier; SQLite board edits are reset when Render restarts or spins down. The app seeds the demo board at startup, so the showcase returns to its sample board after a reset. OpenRouter's free model variant is rate limited and can be unavailable; AI availability is not guaranteed. This deployment has no hosting charge but is not suitable for durable user data or dependable production service.

**Model selection:** `openai/gpt-oss-120b:free` returned HTTP 404 during the live deployment check and is absent from OpenRouter's current model catalog. The Render environment now selects `z-ai/glm-5.3:free`, which the current catalog lists with structured output support. Free model availability may change.

**Verification record:** Render service `pm-showcase-4ckb` is live at https://pm-showcase-4ckb.onrender.com. The latest deployment uses commit `93463aa`. Public checks returned HTTP 200 for `/`, `{"status":"ok"}` from `/api/health`, and a seeded board with 5 columns and 8 cards. All 8 Playwright browser tests passed against the public service, including sign-in, board reads and edits, persistence, and mocked chat success/error flows. Render has `OPENROUTER_API_KEY` and `OPENROUTER_MODEL`; the key name and OpenRouter host are absent from the served JavaScript. A live AI board request reached OpenRouter with the free model but returned HTTP 429, so the provider did not return an answer during verification. The demo board remained at its seeded 5 columns and 8 cards.

**Tests:** Deploy to Render; check the health endpoint and public page; run the listed browser flows against the public deployment, including an AI call when the free model is available. Confirm the configured OpenRouter model is a `:free` variant and verify no key is present in frontend output or browser requests.

**Success criteria:** The showcase is reachable on a public Render URL, the UI and API work together, AI requests use the free model variant, and hosting stays within free tiers. The provider returned HTTP 429 during the live AI check; free model availability is not guaranteed as documented above.

## Part 12: Code review remediation

- [x] Review the whole repository and record findings in `docs/code_review.md`.
- [x] Fix the high and medium findings, plus the low findings worth doing.
- [x] Add regression coverage for each correctness fix.
- [x] Decide and document how the public showcase is protected.

**Correctness fixes:** Inline card and column edit state is now derived from props, so a card the assistant changed no longer re-opens with a stale title and overwrite it on save, and a rejected rename no longer leaves the input showing a title the server never stored. Mutations that read before they write hold the write lock across both halves with `BEGIN IMMEDIATE`, and connections use WAL with a busy timeout.

**Root cause found while testing:** `get_connection` is a generator dependency, and FastAPI may run a request's endpoint and that dependency's teardown on different threadpool workers. With sqlite3's default `check_same_thread=True` this raises `ProgrammingError` under concurrency; it passed before only because anyio reuses one worker under light load. Connections now open with `check_same_thread=False`, which is safe because each request has its own connection.

**Showcase protection (H2):** The AI routes are gated by `SHOWCASE_TOKEN`. When it is set, requests must send a matching `X-Showcase-Token` or get 401; the frontend reads the token from a `?token=...` link and keeps it in session storage, so it is never in the bundle. `render.yaml` declares the variable with `sync: false`, so it is set by hand on the Render service. Board routes stay open on purpose: that data is ephemeral seed data, while the OpenRouter key is the asset worth protecting.

**Simplification:** Removed the Part 2 `/api/hello` placeholder, the unused `createId`, and `initialData` from the shipped bundle; the sample board now lives in `frontend/src/test/board.ts` as a fixture, leaving `backend/app/database.py` as the only seed definition.

**Container:** The image now runs as the non-root `app` user (uid 1001). An existing `pm_data` volume was created root-owned, so upgrading an existing local install needs a one-time `docker run --rm -v pm_pm_data:/data busybox chown -R 1001:1001 /data` or the app starts with "attempt to write a readonly database".

**Tests:** 23 backend pytest including two concurrency cases, ruff clean, eslint clean, 22 Vitest, and 9 Playwright run repeatedly. Both concurrency tests were checked against the pre-fix `board_api.py` taken from git and fail there with `UNIQUE constraint failed: cards.column_id, cards.position`, so both are real regression tests.

The showcase token was verified end to end in a browser against a container with `SHOWCASE_TOKEN` set: visiting without a token shows "AI access requires a valid token" in the sidebar and sends an empty header, while `?token=...` attaches the header and the request reaches the provider. The built image also returns 401 for a missing and a wrong token.

**Live deployment verification (commit `48ded51`):** `SHOWCASE_TOKEN` is set on Render service `pm-showcase-4ckb` and the gate was checked against https://pm-showcase-4ckb.onrender.com. `/api/health` returned `{"status":"ok"}`, a missing and a wrong `X-Showcase-Token` both returned 401 `AI access requires a valid token`, and `/api/users/user/board` still returned 200, which is the intended split. A request carrying the correct token passed the gate and reached the provider, where `z-ai/glm-5.3:free` returned HTTP 429, surfaced as 502 `OpenRouter returned HTTP 429`; the free model is rate limited as Part 11 already records, so a model answer through the public service remains unverified for provider reasons rather than code reasons. The gate runs ahead of request validation: an authenticated request with an empty body returns 422 `Field required: message`, which an unauthenticated one never reaches.

**Reachability note:** the `isSaving` guard in `saveBoard` cannot be reached from the UI, because every button and field is disabled while a save runs, and browsers suppress implicit Enter submission when the submit button is disabled. The one affordance that stays live during a save is dragging, so that path now reports "Another change is still saving" and a Playwright test holds a column rename open and drags while it is in flight.

**Not done:** L1 in the review (merging the two board-loading paths) is left as it was, because `react-hooks/set-state-in-effect` requires the split. Every other finding is addressed; `docs/code_review.md` carries the per-finding status.

## Part 13: Dialogs and responsive layout

- [x] Add a card through a dialog instead of an inline form in the column.
- [x] Confirm a card deletion in a dialog before the card is removed.
- [x] Keep the layout usable from phone width up, with no horizontal overflow.
- [x] Cover both dialogs and the responsive layout with tests.
- [x] Fix dropping a card onto a column that has no cards.

**Dialogs:** `Modal` is one shared accessible dialog: `role="dialog"` with `aria-modal`, labelled by its heading and described by its subtitle, focus moved to the first control on open and returned to the trigger on close, Tab cycling inside the panel, and close on Escape or a backdrop click. It is a portal into `document.body`, so the overlay cannot be clipped by the board or stacked under a column, and a dialog opened from a column is queried as a dialog rather than inside that column. Body scrolling is locked while it is open.

**Add a card:** the column keeps the "Add a card" button and the dialog holds the labelled title and details fields. A failed save keeps the dialog and the typed text, so the work is not lost, and repeats the reason inside the dialog because the dialog covers the board header that normally reports it.

**Delete a card:** "Remove" now opens a confirmation naming the card, with Cancel focused first and the destructive action second. The dialog closes on confirm whether the request succeeds or fails, because a failure is reported in the board header, which the dialog would otherwise cover.

**Responsive layout:** columns stack at phone width, go two across at `sm`, three at `lg`, and five at `xl`, which keeps the five-column desktop board unchanged; the assistant still moves beside the board at `2xl`. Column minimum height, page padding, heading size, sign-in card, and the assistant panel all step up at `sm`. Dialogs are full-width sheets on a phone and centred panels from `sm` up. Next.js already emits the `width=device-width` viewport meta, which was checked in the exported HTML rather than assumed.

**Touch drag, with evidence:** dnd-kit needs `touch-action: none` on whatever starts a drag, and on the card body that would stop a phone scrolling the page. The listeners therefore moved to a grip handle in the card header. Checked with a CDP touch sequence against the running container on an emulated Pixel 7: a touch press on the handle activates the drag, shown by the overlay rendering a second copy of the card, while the same press on the card body does not and the page scrolls instead. Moving the listeners also removed the `stopDrag` pointer-down workarounds that the whole-card drag needed on every button.

**Drop onto an empty column, root cause and fix:** a card dropped in the middle of a column with no cards landed in a neighbouring column, or appeared to stay where it was. Reproduced against the running container by emptying `col-progress` and dropping at its centre: no column highlighted, and the move request carried `col-discovery`, so the resolved target was a card in the next column rather than the column itself. Measuring the `closestCorners` scores from that drop point showed why: grid rows stretch every column to the tallest column's height, making the empty column 1404 px tall, so the distance from a dropped card to its corners beat every card in the neighbouring column, and the empty column did not reach the top five candidates. A column holding cards is only ever chosen because its own cards win that comparison, which is why the fault showed up on empty columns alone. `KanbanBoard` now resolves the drop from what the pointer is inside, `pointerWithin` with `rectIntersection` for the gaps between columns, which picks the card under the pointer when there is one and the column itself when there is not. The Playwright test "moves a card into a column that has no cards" was checked against the previous strategy and fails there, so it is a real regression test.

**Tests:** 29 Vitest, including four for `Modal` and three board tests for the dialogs, and 15 Playwright, including the empty-column drop above, no-horizontal-overflow checks at 390, 768, and 1280 px wide, the add-card dialog at phone width, and Escape and backdrop dismissal. The drag-while-saving browser test now holds a column rename open rather than a card create: with the add-card dialog over the board there is nothing left to drag.

**Success criteria:** Adding and deleting a card each go through a dialog that is keyboard accessible and dismissible; the board, sign-in, and assistant render without horizontal overflow from 390 px up; cards can still be dragged by mouse and by touch, including onto a column that has no cards; and every earlier part keeps its behaviour, proven by the existing suites still passing.

## Approval gates

1. User approval of this implementation plan is required before Part 2.
2. User sign-off on the SQLite schema proposal is required before Part 6.

## Completion

- [x] Parts 2–13 meet their success criteria and the user-approved scope.
- [x] The documented checks pass, including an end-to-end run using Docker.
- [x] Setup and operation instructions are concise and match the scripts and runtime configuration.
