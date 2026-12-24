import type { BoardData } from "@/lib/kanban";

const boardUrl = "/api/users/user/board";
const boardAIUrl = "/api/ai/users/user/board";

async function requestBoard(path = "", options: RequestInit = {}): Promise<BoardData> {
  const response = await fetch(`${boardUrl}${path}`, {
    ...options,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new Error(body?.detail ?? `Request failed (${response.status})`);
  }

  return (await response.json()) as BoardData;
}

export const getBoard = () => requestBoard();

export const renameColumn = (columnId: string, title: string) =>
  requestBoard(`/columns/${encodeURIComponent(columnId)}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });

export const createCard = (columnId: string, title: string, details: string) =>
  requestBoard("/cards", {
    method: "POST",
    body: JSON.stringify({ column_id: columnId, title, details }),
  });

export const editCard = (cardId: string, title: string, details: string) =>
  requestBoard(`/cards/${encodeURIComponent(cardId)}`, {
    method: "PATCH",
    body: JSON.stringify({ title, details }),
  });

export const deleteCard = (cardId: string) =>
  requestBoard(`/cards/${encodeURIComponent(cardId)}`, { method: "DELETE" });

export const moveCard = (cardId: string, columnId: string, position: number) =>
  requestBoard(`/cards/${encodeURIComponent(cardId)}/move`, {
    method: "PATCH",
    body: JSON.stringify({ column_id: columnId, position }),
  });

export type BoardChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type BoardChatResponse = {
  response: string;
  board: BoardData;
};

export const chatWithBoard = async (
  message: string,
  history: BoardChatMessage[]
): Promise<BoardChatResponse> => {
  const response = await fetch(boardAIUrl, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new Error(body?.detail ?? `Request failed (${response.status})`);
  }

  return (await response.json()) as BoardChatResponse;
};
