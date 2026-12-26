import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BoardAssistant } from "@/components/BoardAssistant";
import { chatWithBoard } from "@/lib/boardApi";
import { sampleBoard } from "@/test/board";

vi.mock("@/lib/boardApi", () => ({ chatWithBoard: vi.fn() }));

describe("BoardAssistant", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the assistant reply and updates the visible board", async () => {
    const user = userEvent.setup();
    const onBoardChange = vi.fn();
    const updatedBoard = structuredClone(sampleBoard);
    updatedBoard.cards["card-1"].title = "Updated by assistant";
    vi.mocked(chatWithBoard).mockResolvedValue({
      response: "I updated that card.",
      board: updatedBoard,
    });
    render(<BoardAssistant onBoardChange={onBoardChange} />);

    await user.type(screen.getByLabelText("Message the board assistant"), "Edit card one");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("I updated that card.")).toBeInTheDocument();
    expect(chatWithBoard).toHaveBeenCalledWith("Edit card one", []);
    expect(onBoardChange).toHaveBeenCalledWith(updatedBoard);
  });

  it("sends earlier exchanges as conversation history", async () => {
    const user = userEvent.setup();
    vi.mocked(chatWithBoard)
      .mockResolvedValueOnce({ response: "There are five columns.", board: sampleBoard })
      .mockResolvedValueOnce({ response: "Backlog has two cards.", board: sampleBoard });
    render(<BoardAssistant onBoardChange={vi.fn()} />);
    const input = screen.getByLabelText("Message the board assistant");

    await user.type(input, "How many columns?");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("There are five columns.");
    await user.type(input, "How many cards are in Backlog?");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Backlog has two cards.")).toBeInTheDocument();
    expect(chatWithBoard).toHaveBeenLastCalledWith(
      "How many cards are in Backlog?",
      [
        { role: "user", content: "How many columns?" },
        { role: "assistant", content: "There are five columns." },
      ]
    );
  });

  it("shows a clear error when the assistant request fails", async () => {
    const user = userEvent.setup();
    vi.mocked(chatWithBoard).mockRejectedValue(new Error("OpenRouter unavailable"));
    render(<BoardAssistant onBoardChange={vi.fn()} />);

    await user.type(screen.getByLabelText("Message the board assistant"), "Help");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("OpenRouter unavailable");
    expect(screen.getByText("Help")).toBeInTheDocument();
  });
});
