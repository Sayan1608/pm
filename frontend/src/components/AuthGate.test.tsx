import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { AuthGate } from "@/components/AuthGate";
import { getBoard } from "@/lib/boardApi";
import { initialData } from "@/lib/kanban";

vi.mock("@/lib/boardApi", () => ({
  getBoard: vi.fn(),
  createCard: vi.fn(),
  deleteCard: vi.fn(),
  editCard: vi.fn(),
  moveCard: vi.fn(),
  renameColumn: vi.fn(),
}));

describe("AuthGate", () => {
  beforeEach(() => vi.mocked(getBoard).mockResolvedValue(structuredClone(initialData)));
  it("shows the sign-in form and keeps the board hidden initially", () => {
    render(<AuthGate />);

    expect(
      screen.getByRole("heading", { name: "Sign in to your board" })
    ).toBeInTheDocument();
    expect(screen.queryAllByTestId(/column-/i)).toHaveLength(0);
  });

  it("rejects invalid credentials without revealing the board", async () => {
    const user = userEvent.setup();
    render(<AuthGate />);

    const username = screen.getByLabelText("Username");
    const password = screen.getByLabelText("Password");
    const signInButton = screen.getByRole("button", { name: "Sign in" });

    await user.type(username, "wrong-user");
    await user.type(password, "password");
    await user.click(signInButton);
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid username or password.");

    await user.clear(username);
    await user.type(username, "user");
    await user.clear(password);
    await user.type(password, "wrong-password");
    await user.click(signInButton);
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid username or password.");
    expect(screen.queryAllByTestId(/column-/i)).toHaveLength(0);
  });

  it("shows the board with valid credentials and signs out", async () => {
    const user = userEvent.setup();
    render(<AuthGate />);

    await user.type(screen.getByLabelText("Username"), "user");
    await user.type(screen.getByLabelText("Password"), "password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(screen.getAllByTestId(/column-/i)).toHaveLength(5));

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(
      screen.getByRole("heading", { name: "Sign in to your board" })
    ).toBeInTheDocument();
    expect(screen.queryAllByTestId(/column-/i)).toHaveLength(0);
  });
});
