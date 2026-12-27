import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  chatWithBoard,
  createCard,
  deleteCard,
  editCard,
  getBoard,
  renameColumn,
} from "@/lib/boardApi";
import type { BoardData } from "@/lib/kanban";
import { sampleBoard } from "@/test/board";

vi.mock("@/lib/boardApi", () => ({
  createCard: vi.fn(),
  chatWithBoard: vi.fn(),
  deleteCard: vi.fn(),
  editCard: vi.fn(),
  getBoard: vi.fn(),
  moveCard: vi.fn(),
  renameColumn: vi.fn(),
}));

const copyBoard = (): BoardData => structuredClone(sampleBoard);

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
    const addDialog = screen.getByRole("dialog", { name: "Add a card" });
    await user.type(within(addDialog).getByPlaceholderText("Card title"), "New card");
    await user.type(within(addDialog).getByPlaceholderText("Details"), "Notes");
    await user.click(within(addDialog).getByRole("button", { name: "Add card" }));
    expect(await within(column).findByText("New card")).toBeInTheDocument();
    expect(createCard).toHaveBeenCalledWith("col-backlog", "New card", "Notes");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const newCard = within(column).getByTestId("card-card-new");
    await user.click(within(newCard).getByRole("button", { name: "Edit" }));
    await user.clear(within(newCard).getByLabelText("Card title"));
    await user.type(within(newCard).getByLabelText("Card title"), "Edited card");
    await user.clear(within(newCard).getByLabelText("Card details"));
    await user.type(within(newCard).getByLabelText("Card details"), "Updated");
    await user.click(within(newCard).getByRole("button", { name: "Save" }));
    expect(await within(column).findByText("Edited card")).toBeInTheDocument();
    expect(editCard).toHaveBeenCalledWith("card-new", "Edited card", "Updated");

    await user.click(within(column).getByRole("button", { name: "Remove Edited card" }));
    const deleteDialog = screen.getByRole("dialog", { name: "Delete this card?" });
    await user.click(within(deleteDialog).getByRole("button", { name: "Delete card" }));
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

  it("edits a card using the title the assistant last stored, not a stale one", async () => {
    const user = userEvent.setup();
    const aiBoard = copyBoard();
    aiBoard.cards["card-1"].title = "AI renamed this card";
    vi.mocked(chatWithBoard).mockResolvedValue({
      response: "Renamed it.",
      board: aiBoard,
    });
    vi.mocked(editCard).mockResolvedValue(aiBoard);
    render(<KanbanBoard />);
    await screen.findAllByTestId(/column-/i);

    await user.type(
      screen.getByLabelText("Message the board assistant"),
      "Rename the roadmap card."
    );
    await user.click(screen.getByRole("button", { name: "Send" }));

    const card = await screen.findByTestId("card-card-1");
    expect(within(card).getByText("AI renamed this card")).toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: "Edit" }));
    expect(within(card).getByLabelText("Card title")).toHaveValue("AI renamed this card");

    await user.click(within(card).getByRole("button", { name: "Save" }));
    expect(editCard).toHaveBeenCalledWith(
      "card-1",
      "AI renamed this card",
      aiBoard.cards["card-1"].details
    );
  });

  it("restores the stored column title when a rename is rejected", async () => {
    const user = userEvent.setup();
    vi.mocked(renameColumn).mockRejectedValue(new Error("Service unavailable"));
    render(<KanbanBoard />);
    const input = (await screen.findAllByLabelText("Column title"))[0];

    await user.clear(input);
    await user.type(input, "Typed but rejected");
    await user.tab();

    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
    expect(input).toHaveValue("Backlog");
  });

  it("does not delete a card when the confirmation is dismissed", async () => {
    const user = userEvent.setup();
    render(<KanbanBoard />);
    const column = (await screen.findAllByTestId(/column-/i))[0];

    await user.click(within(column).getByRole("button", { name: "Remove Align roadmap themes" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this card?" });
    expect(dialog).toHaveTextContent("Align roadmap themes");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteCard).not.toHaveBeenCalled();
    expect(within(column).getByText("Align roadmap themes")).toBeInTheDocument();

    // Escape closes it too, and still does not delete.
    await user.click(within(column).getByRole("button", { name: "Remove Align roadmap themes" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteCard).not.toHaveBeenCalled();
  });

  it("keeps the add-card dialog and its text when the save fails", async () => {
    const user = userEvent.setup();
    vi.mocked(createCard).mockRejectedValue(new Error("Database unavailable"));
    render(<KanbanBoard />);
    const column = (await screen.findAllByTestId(/column-/i))[0];

    await user.click(within(column).getByRole("button", { name: /add a card/i }));
    const dialog = screen.getByRole("dialog", { name: "Add a card" });
    await user.type(within(dialog).getByPlaceholderText("Card title"), "Typed but rejected");
    await user.click(within(dialog).getByRole("button", { name: "Add card" }));

    // The dialog covers the board header, so it repeats the reason itself.
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Could not add the card: Database unavailable"
    );
    expect(screen.getByRole("dialog", { name: "Add a card" })).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Card title")).toHaveValue("Typed but rejected");
  });

  it("names the column the add-card dialog will add to", async () => {
    const user = userEvent.setup();
    render(<KanbanBoard />);
    const columns = await screen.findAllByTestId(/column-/i);

    await user.click(within(columns[1]).getByRole("button", { name: /add a card/i }));
    expect(screen.getByRole("dialog", { name: "Add a card" })).toHaveTextContent(
      `The card is added to ${sampleBoard.columns[1].title}.`
    );
  });

  it("renders a column whose card id has no matching card", async () => {
    const broken = copyBoard();
    broken.columns[0].cardIds.push("card-missing");
    vi.mocked(getBoard).mockResolvedValue(broken);
    render(<KanbanBoard />);

    const column = (await screen.findAllByTestId(/column-/i))[0];
    expect(within(column).getByText("Align roadmap themes")).toBeInTheDocument();
    expect(screen.queryByTestId("card-card-missing")).not.toBeInTheDocument();
  });
});
