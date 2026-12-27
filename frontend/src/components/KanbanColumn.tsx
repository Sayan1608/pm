import clsx from "clsx";
import { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Card, Column } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  error?: string | null;
  disabled?: boolean;
  onRename: (columnId: string, title: string) => Promise<boolean>;
  onAddCard: (columnId: string, title: string, details: string) => Promise<boolean>;
  onEditCard: (cardId: string, title: string, details: string) => Promise<boolean>;
  onDeleteCard: (cardId: string) => Promise<boolean>;
};

export const KanbanColumn = ({
  column,
  cards,
  error,
  disabled = false,
  onRename,
  onAddCard,
  onEditCard,
  onDeleteCard,
}: KanbanColumnProps) => {
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const title = draftTitle ?? column.title;
  const { setNodeRef, isOver } = useDroppable({ id: column.id });

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-w-0 flex-col rounded-3xl border border-[var(--stroke)] bg-[var(--surface-strong)] p-4 shadow-[var(--shadow)] transition",
        "min-h-[260px] lg:min-h-[520px]",
        isOver && "ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="w-full">
          <div className="flex items-center gap-3">
            <div className="h-2 w-10 rounded-full bg-[var(--accent-yellow)]" />
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
              {cards.length} cards
            </span>
          </div>
          <input
            value={title}
            disabled={disabled}
            onChange={(event) => setDraftTitle(event.target.value)}
            onBlur={async () => {
              const nextTitle = title.trim();
              if (nextTitle && nextTitle !== column.title) {
                await onRename(column.id, nextTitle);
              }
              // Always fall back to the column prop, so a rejected rename does
              // not leave the input showing a title the server never stored.
              setDraftTitle(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") setDraftTitle(null);
            }}
            className="mt-3 w-full rounded-lg bg-transparent font-display text-lg font-semibold text-[var(--navy-dark)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)]"
            aria-label="Column title"
          />
        </div>
      </div>
      <div className="mt-4 flex flex-1 flex-col gap-3">
        <SortableContext items={column.cardIds} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              disabled={disabled}
              onEdit={onEditCard}
              onDelete={onDeleteCard}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-[var(--stroke)] px-3 py-6 text-center text-xs font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
            Drop a card here
          </div>
        )}
      </div>
      <NewCardForm
        disabled={disabled}
        columnTitle={column.title}
        error={error}
        onAdd={(cardTitle, details) => onAddCard(column.id, cardTitle, details)}
      />
    </section>
  );
};
