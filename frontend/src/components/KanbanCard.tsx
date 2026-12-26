import { useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import type { Card } from "@/lib/kanban";

type KanbanCardProps = {
  card: Card;
  disabled?: boolean;
  onEdit: (cardId: string, title: string, details: string) => Promise<boolean>;
  onDelete: (cardId: string) => Promise<boolean>;
};

export const KanbanCard = ({ card, disabled = false, onEdit, onDelete }: KanbanCardProps) => {
  const [draft, setDraft] = useState<{ title: string; details: string } | null>(null);
  const isEditing = draft !== null;
  const { title, details } = draft ?? card;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const stopDrag = (event: React.PointerEvent) => event.stopPropagation();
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
      {...attributes}
      {...listeners}
      data-testid={`card-${card.id}`}
    >
      <div className="flex items-start justify-between gap-3">
        {isEditing ? (
          <form onSubmit={saveEdit} className="w-full space-y-2" onPointerDown={stopDrag}>
            <input
              aria-label="Card title"
              value={title}
              onChange={(event) =>
                setDraft({ title: event.target.value, details })
              }
              className="w-full rounded-lg border border-[var(--stroke)] px-2 py-1 text-sm"
              required
            />
            <textarea
              aria-label="Card details"
              value={details}
              onChange={(event) => setDraft({ title, details: event.target.value })}
              rows={3}
              className="w-full rounded-lg border border-[var(--stroke)] px-2 py-1 text-sm"
            />
            <div className="flex gap-2">
              <button type="submit" disabled={disabled} className="text-xs font-semibold text-[var(--primary-blue)]">Save</button>
              <button type="button" disabled={disabled} onClick={() => setDraft(null)} className="text-xs text-[var(--gray-text)]">Cancel</button>
            </div>
          </form>
        ) : (
          <>
            <div>
              <h4 className="font-display text-base font-semibold text-[var(--navy-dark)]">{card.title}</h4>
              <p className="mt-2 text-sm leading-6 text-[var(--gray-text)]">{card.details}</p>
              <button type="button" disabled={disabled} onPointerDown={stopDrag} onClick={() => setDraft({ title: card.title, details: card.details })} className="mt-3 text-xs font-semibold text-[var(--primary-blue)]">Edit</button>
            </div>
            <button
              type="button"
              disabled={disabled}
              onPointerDown={stopDrag}
              onClick={() => void onDelete(card.id)}
              className="rounded-full border border-transparent px-2 py-1 text-xs font-semibold text-[var(--gray-text)] transition hover:border-[var(--stroke)] hover:text-[var(--navy-dark)] disabled:opacity-50"
              aria-label={`Remove ${card.title}`}
            >
              Remove
            </button>
          </>
        )}
      </div>
    </article>
  );
};
