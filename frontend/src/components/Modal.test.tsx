import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "@/components/Modal";

const renderModal = (onClose = vi.fn()) => {
  render(
    <Modal title="Delete this card?" description="This cannot be undone." onClose={onClose}>
      <button type="button">Cancel</button>
      <button type="button">Delete card</button>
    </Modal>
  );
  return onClose;
};

describe("Modal", () => {
  it("labels the dialog with its title and description", () => {
    renderModal();
    const dialog = screen.getByRole("dialog", { name: "Delete this card?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveTextContent("This cannot be undone.");
  });

  it("moves focus to the first control and keeps Tab inside the dialog", async () => {
    const user = userEvent.setup();
    renderModal();
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const confirm = screen.getByRole("button", { name: "Delete card" });
    expect(cancel).toHaveFocus();

    await user.tab();
    expect(confirm).toHaveFocus();
    // Past the last control, focus wraps to the first rather than leaving.
    await user.tab();
    expect(cancel).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
  });

  it("closes on Escape and on a click outside the panel", async () => {
    const user = userEvent.setup();
    const onClose = renderModal();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTestId("modal-overlay"));
    expect(onClose).toHaveBeenCalledTimes(2);

    // A click on the panel itself is not a click outside.
    await user.click(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("locks body scrolling while open and restores it on unmount", () => {
    const { unmount } = render(
      <Modal title="Add a card" onClose={vi.fn()}>
        <button type="button">Add card</button>
      </Modal>
    );
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("");
  });
});
