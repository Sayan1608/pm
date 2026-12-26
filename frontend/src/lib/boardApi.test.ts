import { afterEach, describe, expect, it, vi } from "vitest";
import { chatWithBoard, createCard, deleteCard, editCard, getBoard, moveCard, renameColumn } from "@/lib/boardApi";
import { sampleBoard } from "@/test/board";

describe("board API client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads the signed-in user's board without using a cached response", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => Response.json(sampleBoard));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getBoard()).resolves.toEqual(sampleBoard);
    expect(fetchMock).toHaveBeenCalledWith("/api/users/user/board", {
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
    });
  });

  it("sends each board mutation using the backend route and payload", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => Response.json(sampleBoard));
    vi.stubGlobal("fetch", fetchMock);

    await renameColumn("col backlog", "Queued");
    await createCard("col-backlog", "Task", "Details");
    await editCard("card-1", "Edited", "Updated");
    await deleteCard("card-1");
    await moveCard("card-1", "col-review", 0);

    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toEqual([
      ["/api/users/user/board/columns/col%20backlog", "PATCH", JSON.stringify({ title: "Queued" })],
      ["/api/users/user/board/cards", "POST", JSON.stringify({ column_id: "col-backlog", title: "Task", details: "Details" })],
      ["/api/users/user/board/cards/card-1", "PATCH", JSON.stringify({ title: "Edited", details: "Updated" })],
      ["/api/users/user/board/cards/card-1", "DELETE", undefined],
      ["/api/users/user/board/cards/card-1/move", "PATCH", JSON.stringify({ column_id: "col-review", position: 0 })],
    ]);
  });

  it("uses backend error details when a request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Column not found" }, { status: 404 })));
    await expect(renameColumn("missing", "Unknown")).rejects.toThrow("Column not found");
  });

  it("sends a chat message and history to the board assistant endpoint", async () => {
    const chatResult = { response: "Done.", board: sampleBoard };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(chatResult));
    vi.stubGlobal("fetch", fetchMock);
    const history = [{ role: "user" as const, content: "Question" }];

    await expect(chatWithBoard("Move a card", history)).resolves.toEqual(chatResult);
    expect(fetchMock).toHaveBeenCalledWith("/api/ai/users/user/board", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-Showcase-Token": "",
      },
      body: JSON.stringify({ message: "Move a card", history }),
    });
  });

  it("sends a showcase token from the link and caps the history it forwards", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () =>
        Response.json({ response: "ok", board: sampleBoard })
      );
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "", "/?token=link-token");
    sessionStorage.clear();
    const history = Array.from({ length: 14 }, (_, index) => ({
      role: "user" as const,
      content: `message ${index}`,
    }));

    await chatWithBoard("Latest", history);

    const [, options] = fetchMock.mock.calls[0];
    expect(options.headers["X-Showcase-Token"]).toBe("link-token");
    expect(JSON.parse(options.body).history).toHaveLength(10);
    expect(JSON.parse(options.body).history[0].content).toBe("message 4");

    // The token persists for later requests once the query string is gone.
    window.history.replaceState({}, "", "/");
    await chatWithBoard("Follow up", []);
    const [, second] = fetchMock.mock.calls[1];
    expect(second.headers["X-Showcase-Token"]).toBe("link-token");
    sessionStorage.clear();
  });
});
