"use client";

import { useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";

const initialFormState = { title: "", details: "" };

type NewCardFormProps = {
  columnTitle: string;
  error?: string | null;
  disabled?: boolean;
  onAdd: (title: string, details: string) => Promise<boolean>;
};

export const NewCardForm = ({
  columnTitle,
  error,
  disabled = false,
  onAdd,
}: NewCardFormProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [formState, setFormState] = useState(initialFormState);

  const close = () => {
    setIsOpen(false);
    setHasFailed(false);
    setFormState(initialFormState);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!formState.title.trim()) return;
    const saved = await onAdd(formState.title.trim(), formState.details.trim());
    // Keep the dialog and the typed text in place when the save fails, so the
    // work is not lost. The board header reports the reason, but this dialog
    // covers it, so the dialog repeats it.
    setHasFailed(!saved);
    if (saved) close();
  };

  return (
    <div className="mt-4">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setHasFailed(false);
          setIsOpen(true);
        }}
        className="w-full rounded-full border border-dashed border-[var(--stroke)] px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--primary-blue)] transition hover:border-[var(--primary-blue)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)] disabled:opacity-50"
      >
        Add a card
      </button>
      {isOpen && (
        <Modal
          title="Add a card"
          description={`The card is added to ${columnTitle}.`}
          onClose={close}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {hasFailed && error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                Could not add the card: {error}
              </p>
            )}
            <div className="space-y-2">
              <label
                htmlFor="new-card-title"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--gray-text)]"
              >
                Card title
              </label>
              <input
                id="new-card-title"
                value={formState.title}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, title: event.target.value }))
                }
                placeholder="Card title"
                disabled={disabled}
                className="w-full rounded-xl border border-[var(--stroke)] bg-white px-3 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
                required
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="new-card-details"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--gray-text)]"
              >
                Details
              </label>
              <textarea
                id="new-card-details"
                value={formState.details}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, details: event.target.value }))
                }
                placeholder="Details"
                disabled={disabled}
                rows={4}
                className="w-full resize-none rounded-xl border border-[var(--stroke)] bg-white px-3 py-2.5 text-sm text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={disabled}
                onClick={close}
                className="rounded-full border border-[var(--stroke)] px-5 py-2.5 text-sm font-semibold text-[var(--gray-text)] transition hover:text-[var(--navy-dark)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={disabled}
                className="rounded-full bg-[var(--secondary-purple)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)] disabled:opacity-50"
              >
                Add card
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
