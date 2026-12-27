"use client";

import { useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import type { Card } from "@/lib/kanban";
import { Modal } from "@/components/Modal";

type KanbanCardProps = {
  card: Card;
  disabled?: boolean;
  onEdit: (cardId: string, title: string, details: string) => Promise<boolean>;
  onDelete: (cardId: string) => Promise<boolean>;
};

export const KanbanCard = ({ card, disabled = false, onEdit, onDelete }: KanbanCardProps) => {
  const [draft, setDraft] = useState<{ title: string; details: string } | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const isEditing = draft !== null;
  const { title, details } = draft ?? card;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const saveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await onEdit(card.id, title.trim(), details.trim())) setDraft(null);
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "rounded-2xl border border-transparent bg-white px-4 py-4 shadow-[0_12px_24px_rgba(3,33,71,0.08)]",
        "transition-all duration-150",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      data-testid={`card-${card.id}`}
    >
      {isEditing ? (
        <form onSubmit={saveEdit} className="space-y-2">
          <input
            aria-label="Card title"
            value={title}
            onChange={(event) => setDraft({ title: event.target.value, details })}
            className="w-full rounded-lg border border-[var(--stroke)] px-2 py-1.5 text-sm"
            required
          />
          <textarea
            aria-label="Card details"
            value={details}
            onChange={(event) => setDraft({ title, details: event.target.value })}
            rows={3}
            className="w-full rounded-lg border border-[var(--stroke)] px-2 py-1.5 text-sm"
          />
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={disabled}
              className="text-xs font-semibold text-[var(--primary-blue)]"
            >
              Save
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setDraft(null)}
              className="text-xs text-[var(--gray-text)]"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2">
            <h4 className="min-w-0 break-words font-display text-base font-semibold text-[var(--navy-dark)]">
              {card.title}
            </h4>
            {/* The drag listeners live on this handle rather than the whole
                card: a touch drag needs touch-action none, and putting that on
                the card body would stop the page scrolling on a phone. */}
            <button
              type="button"
              aria-label={`Drag ${card.title}`}
              className="-mr-1 -mt-1 shrink-0 cursor-grab touch-none rounded-lg px-2 py-1 text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--navy-dark)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)] active:cursor-grabbing"
              {...attributes}
              {...listeners}
            >
              <svg aria-hidden="true" viewBox="0 0 10 16" className="h-4 w-2.5 fill-current">
                <circle cx="2" cy="3" r="1.4" />
                <circle cx="8" cy="3" r="1.4" />
                <circle cx="2" cy="8" r="1.4" />
                <circle cx="8" cy="8" r="1.4" />
                <circle cx="2" cy="13" r="1.4" />
                <circle cx="8" cy="13" r="1.4" />
              </svg>
            </button>
          </div>
          <p className="mt-2 break-words text-sm leading-6 text-[var(--gray-text)]">
            {card.details}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setDraft({ title: card.title, details: card.details })}
              className="text-xs font-semibold text-[var(--primary-blue)] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)] disabled:opacity-50"
            >
              Edit
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setIsConfirmingDelete(true)}
              className="text-xs font-semibold text-[var(--gray-text)] transition hover:text-[var(--navy-dark)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)] disabled:opacity-50"
              aria-label={`Remove ${card.title}`}
            >
              Remove
            </button>
          </div>
        </>
      )}
      {isConfirmingDelete && (
        <Modal
          title="Delete this card?"
          description={`"${card.title}" is removed from the board. This cannot be undone.`}
          onClose={() => setIsConfirmingDelete(false)}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setIsConfirmingDelete(false)}
              className="rounded-full border border-[var(--stroke)] px-5 py-2.5 text-sm font-semibold text-[var(--gray-text)] transition hover:text-[var(--navy-dark)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                // Close either way: a failure is reported by the board header,
                // which this dialog would otherwise cover.
                setIsConfirmingDelete(false);
                void onDelete(card.id);
              }}
              className="rounded-full bg-red-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50"
            >
              Delete card
            </button>
          </div>
        </Modal>
      )}
    </article>
  );
};
