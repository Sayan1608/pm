"use client";

import { useEffect, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { BoardAssistant } from "@/components/BoardAssistant";
import {
  createCard,
  deleteCard,
  editCard,
  getBoard,
  moveCard as moveBoardCard,
  renameColumn,
} from "@/lib/boardApi";
import { moveCard, type BoardData } from "@/lib/kanban";

type KanbanBoardProps = {
  onSignOut?: () => void;
};

// Resolve the drop from what the pointer is actually inside, not from rect
// distance. Grid rows stretch every column to the height of the tallest, so a
// distance measure scores an empty column's corners as far from a card dropped
// in its middle, and cards in the neighbouring column win instead: the card
// then lands one column over, or back where it started. Inside a column the
// pointer is within both the column and any card under it, and pointerWithin
// orders by distance to each rect's centre, so the card still wins when there
// is one. rectIntersection covers the gaps between columns, where the pointer
// is inside nothing.
const collisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  return pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);
};

export const KanbanBoard = ({ onSignOut }: KanbanBoardProps) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const loadFailed = (reason: unknown) =>
    setError(reason instanceof Error ? reason.message : "Unable to load the board.");

  // The mount path uses promise callbacks rather than calling loadBoard: the
  // react-hooks/set-state-in-effect rule forbids a state-setting call in an
  // effect body, so the two paths share handlers instead of a function.
  const loadBoard = async () => {
    setIsLoading(true);
    setError(null);
    try {
      setBoard(await getBoard());
    } catch (reason) {
      loadFailed(reason);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    getBoard()
      .then((loadedBoard) => {
        if (active) setBoard(loadedBoard);
      })
      .catch((reason: unknown) => {
        if (active) loadFailed(reason);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveBoard = async (request: () => Promise<BoardData>): Promise<boolean> => {
    // Buttons and fields are disabled while a save runs, so this only guards
    // against overlapping calls; the drag path reports its own message.
    if (isSaving) return false;
    setIsSaving(true);
    setError(null);
    try {
      setBoard(await request());
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save the board.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);
    if (!board || !over || active.id === over.id) return;
    // Every other affordance is disabled while a save runs, but a drag is not,
    // so say why the card snapped back instead of dropping it silently.
    if (isSaving) {
      setError("Another change is still saving. Try the move again in a moment.");
      return;
    }

    const nextColumns = moveCard(board.columns, active.id as string, over.id as string);
    const destination = nextColumns.find((column) => column.cardIds.includes(active.id as string));
    if (!destination) return;
    const position = destination.cardIds.indexOf(active.id as string);
    void saveBoard(() => moveBoardCard(active.id as string, destination.id, position));
  };

  if (isLoading) {
    return <p role="status" className="p-8 text-center text-[var(--gray-text)]">Loading your board…</p>;
  }

  if (!board) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-5 px-6 text-center">
        <p role="alert" className="text-sm text-red-700">Could not load your board: {error}</p>
        <button type="button" onClick={() => void loadBoard()} className="rounded-full bg-[var(--secondary-purple)] px-5 py-2 text-sm font-semibold text-white">Retry</button>
        {onSignOut && <button type="button" onClick={onSignOut} className="text-sm text-[var(--gray-text)]">Sign out</button>}
      </main>
    );
  }

  const handleRenameColumn = (columnId: string, title: string) =>
    saveBoard(() => renameColumn(columnId, title));
  const handleAddCard = (columnId: string, title: string, details: string) =>
    saveBoard(() => createCard(columnId, title, details));
  const handleEditCard = (cardId: string, title: string, details: string) =>
    saveBoard(() => editCard(cardId, title, details));
  const handleDeleteCard = (cardId: string) => saveBoard(() => deleteCard(cardId));
  const activeCard = activeCardId ? board.cards[activeCardId] : null;

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.18)_0%,_rgba(117,57,145,0.05)_55%,_transparent_75%)]" />

      <main className="relative mx-auto flex min-h-screen max-w-[1800px] flex-col gap-6 px-4 pb-12 pt-8 sm:gap-8 sm:px-6 sm:pb-16 sm:pt-12">
        <header className="flex flex-col gap-6 rounded-[28px] border border-[var(--stroke)] bg-white/80 p-5 sm:rounded-[32px] sm:p-8 shadow-[var(--shadow)] backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">Single Board Kanban</p>
              <h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl text-[var(--navy-dark)]">Kanban Studio</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--gray-text)]">Keep momentum visible. Rename columns, drag cards between stages, and capture quick notes without getting buried in settings.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">Focus</p>
                <p className="mt-2 text-lg font-semibold text-[var(--primary-blue)]">One board. Five columns. Zero clutter.</p>
              </div>
              {onSignOut && <button type="button" onClick={onSignOut} className="rounded-full border border-[var(--stroke)] px-4 py-2 text-sm font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)]">Sign out</button>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {board.columns.map((column) => <div key={column.id} className="flex items-center gap-2 rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"><span className="h-2 w-2 rounded-full bg-[var(--accent-yellow)]" />{column.title}</div>)}
          </div>
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Could not save your change: {error}</p>}
          {isSaving && <p role="status" className="text-xs text-[var(--gray-text)]">Saving…</p>}
        </header>

        <section className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_360px]">
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <section className="grid min-w-0 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-5">
              {board.columns.map((column) => (
                <KanbanColumn
                  key={column.id}
                  column={column}
                  cards={column.cardIds.flatMap((cardId) => board.cards[cardId] ?? [])}
                  disabled={isSaving}
                  error={error}
                  onRename={handleRenameColumn}
                  onAddCard={handleAddCard}
                  onEditCard={handleEditCard}
                  onDeleteCard={handleDeleteCard}
                />
              ))}
            </section>
            <DragOverlay>{activeCard ? <div className="w-[260px]"><KanbanCardPreview card={activeCard} /></div> : null}</DragOverlay>
          </DndContext>
          <BoardAssistant onBoardChange={setBoard} />
        </section>
      </main>
    </div>
  );
};
