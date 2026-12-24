# Frontend guide

## Current application

This directory contains a Next.js App Router frontend for the Kanban Studio demo. The home route shows a client-side demo sign-in before rendering the board. The fixed `user` / `password` credentials are in the browser bundle and are not secure authentication. Board state starts from in-memory sample data and resets on reload. There is no backend board integration, persistence, card editing, or AI chat yet.

The board currently has five sample columns. Users can rename column titles, add cards, remove cards, and drag cards within or between columns. The UI uses the project's yellow, blue, purple, navy, and gray palette, with Tailwind CSS utilities and CSS variables in `src/app/globals.css`.

## Structure

- `src/app/page.tsx`: home route; renders the `AuthGate` sign-in gate.
- `src/app/layout.tsx`: root document, metadata, font setup, and global stylesheet import.
- `src/app/globals.css`: global styles, theme variables, and Tailwind setup.
- `src/components/AuthGate.tsx`: client-side signed-out/signed-in view state.
- `src/components/SignIn.tsx`: demo credential form and invalid-credential message.
- `src/components/KanbanBoard.tsx`: client-side board state, drag-and-drop handling, and column/card callbacks.
- `src/components/KanbanColumn.tsx`: editable column title, card list, drop target, and add-card form.
- `src/components/KanbanCard.tsx`: sortable card and remove action.
- `src/components/KanbanCardPreview.tsx`: drag overlay preview.
- `src/components/NewCardForm.tsx`: add-card form.
- `src/lib/kanban.ts`: board/card/column types, sample board data, card movement, and ID generation.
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

Playwright is configured to start the Next.js development server on `127.0.0.1:3000` if it is not already running. Set `PLAYWRIGHT_BASE_URL` to test an already-running deployment instead. The browser project currently targets Chromium.

## Guidance for frontend changes

- Keep board data types and pure board operations in `src/lib/kanban.ts` or a focused module alongside it.
- Keep UI components small and use the existing components where practical.
- Preserve keyboard-accessible labels and the current color variables when extending interactions.
- Add or update Vitest coverage for component and state behavior and Playwright coverage for user-visible flows.
- Docker builds the static Next.js export and FastAPI serves it; avoid adding features that require a running Next.js server unless the project plan is updated and approved.
