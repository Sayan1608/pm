import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import { createCard, deleteCard, editCard, getBoard, renameColumn } from "@/lib/boardApi";
import { initialData, type BoardData } from "@/lib/kanban";

vi.mock("@/lib/boardApi", () => ({
  createCard: vi.fn(),
  chatWithBoard: vi.fn(),
  deleteCard: vi.fn(),
  editCard: vi.fn(),
  getBoard: vi.fn(),
  moveCard: vi.fn(),
  renameColumn: vi.fn(),
}));

const copyBoard = (): BoardData => structuredClone(initialData);

describe("KanbanBoard backend integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getBoard).mockResolvedValue(copyBoard());
  });

  it("loads five columns from the board API", async () => {
    render(<KanbanBoard />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your board");
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(getBoard).toHaveBeenCalledOnce();
  });

  it("renames a column through the API", async () => {
    const user = userEvent.setup();
    const updated = copyBoard();
    updated.columns[0].title = "Queued";
    vi.mocked(renameColumn).mockResolvedValue(updated);
    render(<KanbanBoard />);

    const input = await screen.findAllByLabelText("Column title").then((items) => items[0]);
    await user.clear(input);
    await user.type(input, "Queued");
    await user.keyboard("{Enter}");

    expect(await screen.findByDisplayValue("Queued")).toBeInTheDocument();
    expect(renameColumn).toHaveBeenCalledWith("col-backlog", "Queued");
  });

  it("creates, edits, and deletes a card through the API", async () => {
    const user = userEvent.setup();
    const created = copyBoard();
    created.columns[0].cardIds.push("card-new");
    created.cards["card-new"] = { id: "card-new", title: "New card", details: "Notes" };
    vi.mocked(createCard).mockResolvedValue(created);
    const edited = structuredClone(created);
    edited.cards["card-new"] = { id: "card-new", title: "Edited card", details: "Updated" };
    vi.mocked(editCard).mockResolvedValue(edited);
    const deleted = structuredClone(edited);
    deleted.columns[0].cardIds = deleted.columns[0].cardIds.filter((id) => id !== "card-new");
    delete deleted.cards["card-new"];
    vi.mocked(deleteCard).mockResolvedValue(deleted);
    render(<KanbanBoard />);

    const column = (await screen.findAllByTestId(/column-/i))[0];
    await user.click(within(column).getByRole("button", { name: /add a card/i }));
    await user.type(within(column).getByPlaceholderText("Card title"), "New card");
    await user.type(within(column).getByPlaceholderText("Details"), "Notes");
    await user.click(within(column).getByRole("button", { name: "Add card" }));
    expect(await within(column).findByText("New card")).toBeInTheDocument();
    expect(createCard).toHaveBeenCalledWith("col-backlog", "New card", "Notes");

    const newCard = within(column).getByTestId("card-card-new");
    await user.click(within(newCard).getByRole("button", { name: "Edit" }));
    await user.clear(within(newCard).getByLabelText("Card title"));
    await user.type(within(newCard).getByLabelText("Card title"), "Edited card");
    await user.clear(within(newCard).getByLabelText("Card details"));
    await user.type(within(newCard).getByLabelText("Card details"), "Updated");
    await user.click(within(newCard).getByRole("button", { name: "Save" }));
    expect(await within(column).findByText("Edited card")).toBeInTheDocument();
    expect(editCard).toHaveBeenCalledWith("card-new", "Edited card", "Updated");

    await user.click(within(column).getByRole("button", { name: "Delete Edited card" }));
    await waitFor(() => expect(within(column).queryByText("Edited card")).not.toBeInTheDocument());
    expect(deleteCard).toHaveBeenCalledWith("card-new");
  });

  it("shows a visible error and keeps the board available when a save fails", async () => {
    const user = userEvent.setup();
    vi.mocked(renameColumn).mockRejectedValue(new Error("Database unavailable"));
    render(<KanbanBoard />);

    const input = (await screen.findAllByLabelText("Column title"))[0];
    await user.clear(input);
    await user.type(input, "Queued");
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable");
    expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
  });

  it("shows a retry action when loading fails", async () => {
    vi.mocked(getBoard)
      .mockRejectedValueOnce(new Error("Backend offline"))
      .mockResolvedValueOnce(copyBoard());
    const user = userEvent.setup();
    render(<KanbanBoard />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Backend offline");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(getBoard).toHaveBeenCalledTimes(2);
  });
});
