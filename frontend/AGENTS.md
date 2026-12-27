# Frontend guide

## Current application

This directory contains a Next.js App Router frontend for the Kanban Studio demo. The home route shows a client-side demo sign-in before loading the board for `user` from the FastAPI backend. The fixed `user` / `password` credentials are in the browser bundle and are not secure authentication. Board changes are saved through the API and persist in SQLite. The signed-in board includes an AI assistant sidebar that sends board questions and card change requests to FastAPI.

The board currently has five seeded columns. Users can rename column titles, add, edit, and remove cards, and drag cards within or between columns. Adding a card and deleting a card each open a dialog; cards are dragged by the grip handle in the card header. The UI uses the project's yellow, blue, purple, navy, and gray palette, with Tailwind CSS utilities and CSS variables in `src/app/globals.css`.

## Structure

- `src/app/page.tsx`: home route; renders the `AuthGate` sign-in gate.
- `src/app/layout.tsx`: root document, metadata, font setup, and global stylesheet import.
- `src/app/globals.css`: global styles, theme variables, and Tailwind setup.
- `src/components/AuthGate.tsx`: client-side signed-out/signed-in view state.
- `src/components/SignIn.tsx`: demo credential form and invalid-credential message.
- `src/components/KanbanBoard.tsx`: board loading, API-backed mutations, drag-and-drop handling, and visible loading/error states.
- `src/components/BoardAssistant.tsx`: AI conversation, request/loading/error states, and applying returned board state.
- `src/components/KanbanColumn.tsx`: editable column title, card list, drop target, and add-card trigger.
- `src/components/KanbanCard.tsx`: sortable card, drag handle, inline edit form, and remove action with a confirmation dialog.
- `src/components/KanbanCardPreview.tsx`: drag overlay preview.
- `src/components/NewCardForm.tsx`: add-card trigger and its dialog form.
- `src/components/Modal.tsx`: the shared dialog used by the add-card and delete-card flows.
- `src/lib/kanban.ts`: board/card/column types and card movement helpers.
- `src/lib/boardApi.ts`: same-origin API calls for loading and mutating the user's board, including AI chat.
- `src/test/board.ts`: the sample board fixture used by tests. It mirrors the seed data in `backend/app/database.py`, which is the only board the app actually loads.
- `src/lib/*.test.ts` and `src/components/*.test.tsx`: Vitest unit and component tests.
- `tests/kanban.spec.ts`: Playwright browser tests.
- `public/`: static image assets.
- `next.config.ts`: Next.js static export configuration.
- `vitest.config.ts`, `playwright.config.ts`: unit and browser test configuration.

## Commands

Run from `frontend/`:

```bash
npm run dev
npm run lint
npm run test:unit
npm run test:e2e
npm run build
```

Playwright tests require the Docker app to be running on port 8000. Set `PLAYWRIGHT_BASE_URL` when it is running on another host or port. The browser project currently targets Chromium.

## Guidance for frontend changes

- Keep board data types and pure board operations in `src/lib/kanban.ts` or a focused module alongside it.
- Keep UI components small and use the existing components where practical.
- Preserve keyboard-accessible labels and the current color variables when extending interactions.
- Add or update Vitest coverage for component and state behavior and Playwright coverage for user-visible flows.
- Docker builds the static Next.js export and FastAPI serves it; avoid adding features that require a running Next.js server unless the project plan is updated and approved.

## State and test notes

- Inline edit state is derived from props: `KanbanCard` keeps a `draft` that is null when not editing, and `KanbanColumn` keeps `draftTitle` the same way. Do not seed editing state with `useState(card.title)`; the initializer runs once per mount, so a card changed by the assistant would re-open with a stale value and overwrite it on save.
- `KanbanBoard` loads the board twice over: a promise chain on mount and `loadBoard` for Retry. They share handlers but are not merged, because `react-hooks/set-state-in-effect` rejects calling a state-setting function directly in an effect body.
- The board is responsive by breakpoint: columns stack at phone width, go two across at `sm`, three at `lg`, and five at `xl`; the assistant moves beside the board at `2xl`. Playwright asserts no horizontal overflow at phone, tablet, and laptop widths, so keep new fixed widths out of the board layout.
- `KanbanCard` carries the dnd-kit listeners on its grip handle, not the card body. A touch drag needs `touch-action: none`, and on the body that would stop the page scrolling on a phone. The Playwright `dragCardToColumn` helper presses the handle for this reason.
- `Modal` is a portal into `document.body`, so a dialog opened from a column is not queried inside that column: scope to `getByRole("dialog")`. It focuses its first control, cycles Tab inside itself, and closes on Escape or a backdrop click.
- The add-card dialog stays open when a save fails, to keep the typed text, and repeats the board error inside the dialog because it covers the header banner. The drag-while-saving Playwright test therefore holds a column rename open, not a card create: with the dialog up there is nothing to drag.
- `KanbanBoard` sets its own `collisionDetection`: `pointerWithin`, falling back to `rectIntersection`. Do not put `closestCorners` or `closestCenter` back. Grid rows stretch every column to the tallest column's height, so a distance measure scores an empty column's corners as far from a card dropped in its middle and picks a card in the neighbouring column instead. A column with cards works only because its own cards win that comparison. The Playwright test "moves a card into a column that has no cards" fails on the distance strategies.
- Playwright drags must bring the card into view first and drop inside the visible part of the target column. Columns are taller than the viewport and `boundingBox()` does not scroll, so measuring without scrolling yields off-screen coordinates and the card lands somewhere arbitrary. Use the `dragCardToColumn` helper.
- The browser suite runs against a shared board. It clears its own fixture cards before each test and creates whatever it needs, so runs stay repeatable.
