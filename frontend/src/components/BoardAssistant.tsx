"use client";

import { useState, type FormEvent } from "react";
import {
  chatWithBoard,
  type BoardChatMessage,
} from "@/lib/boardApi";
import type { BoardData } from "@/lib/kanban";

type BoardAssistantProps = {
  onBoardChange: (board: BoardData) => void;
};

export const BoardAssistant = ({ onBoardChange }: BoardAssistantProps) => {
  const [messages, setMessages] = useState<BoardChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || isSending) return;

    setDraft("");
    setError(null);
    setMessages((current) => [...current, { role: "user", content: message }]);
    setIsSending(true);

    try {
      const result = await chatWithBoard(message, messages);
      setMessages((current) => [
        ...current,
        { role: "assistant", content: result.response },
      ]);
      onBoardChange(result.board);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to contact the AI assistant."
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <aside className="flex h-[32rem] min-h-[20rem] flex-col overflow-hidden rounded-[28px] sm:h-[42.5rem] border border-[var(--stroke)] bg-white/90 shadow-[var(--shadow)] backdrop-blur">
      <header className="border-b border-[var(--stroke)] px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
          Board assistant
        </p>
        <h2 className="mt-1 font-display text-xl font-semibold text-[var(--navy-dark)]">
          Ask about your board
        </h2>
      </header>

      <div
        aria-live="polite"
        aria-relevant="additions text"
        className="flex-1 space-y-4 overflow-y-auto px-4 py-5"
        data-testid="assistant-messages"
      >
        {messages.length === 0 && (
          <p className="rounded-2xl bg-[var(--surface)] px-4 py-3 text-sm leading-6 text-[var(--gray-text)]">
            Ask a question or request a card to be created, edited, or moved.
          </p>
        )}
        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-6 ${
              message.role === "user"
                ? "ml-auto bg-[var(--navy-dark)] text-white"
                : "bg-[var(--surface)] text-[var(--navy-dark)]"
            }`}
          >
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-70">
              {message.role === "user" ? "You" : "Assistant"}
            </p>
            <p className="whitespace-pre-wrap">{message.content}</p>
          </div>
        ))}
        {isSending && (
          <p role="status" className="text-sm text-[var(--gray-text)]">
            Assistant is thinking…
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-[var(--stroke)] p-4">
        <label htmlFor="board-assistant-message" className="sr-only">
          Message the board assistant
        </label>
        <textarea
          id="board-assistant-message"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Ask or request a board change…"
          rows={3}
          disabled={isSending}
          className="w-full resize-none rounded-2xl border border-[var(--stroke)] bg-white px-4 py-3 text-sm text-[var(--navy-dark)] outline-none transition placeholder:text-[var(--gray-text)] focus:border-[var(--primary-blue)] disabled:opacity-60"
        />
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--gray-text)]">Enter to send, Shift+Enter for a new line</p>
          <button
            type="submit"
            disabled={isSending || !draft.trim()}
            className="rounded-full bg-[var(--secondary-purple)] px-5 py-2 text-sm font-semibold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-blue)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </form>
    </aside>
  );
};
