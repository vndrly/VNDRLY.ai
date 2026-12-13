import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GateAdministrationWindow } from "./gate-administration-window";
vi.mock("./sphere-back-button", () => ({ default: () => <span /> }));

describe("fullscreen administration window", () => {
  it("preserves the form while moving between inline and fullscreen, and closes explicitly", () => {
    const close = vi.fn();
    const content = <input aria-label="Gate name" defaultValue="" />;
    const props = {
      open: true,
      onClose: close,
      primary: "#00aabb",
      children: content,
    };
    const view = render(
      <GateAdministrationWindow {...props} floating={false} />,
    );
    const input = screen.getByLabelText("Gate name");
    fireEvent.change(input, { target: { value: "New location" } });
    view.rerender(<GateAdministrationWindow {...props} floating />);
    expect(screen.getByRole("dialog").contains(input)).toBe(true);
    expect((input as HTMLInputElement).value).toBe("New location");
    fireEvent.click(screen.getByLabelText("Close administrative functions"));
    expect(close).toHaveBeenCalledOnce();
    view.rerender(<GateAdministrationWindow {...props} floating={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Gate name")).toBe(input);
    view.unmount();
    expect(document.getElementById("gate-administration")).toBeNull();
  });
  it("stays hidden until opened", () => {
    render(
      <GateAdministrationWindow
        floating
        open={false}
        onClose={() => {}}
        primary="#00aabb"
      >
        Form
      </GateAdministrationWindow>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("drags by its header and keeps the window inside the viewport", () => {
    const oldPointer = window.PointerEvent;
    window.PointerEvent = MouseEvent as typeof PointerEvent;
    render(
      <GateAdministrationWindow
        floating
        open
        onClose={() => {}}
        primary="#00aabb"
      >
        <header data-card-header-row>
          <strong>Administrative functions</strong>
        </header>
        Form
      </GateAdministrationWindow>,
    );
    const dialog = screen.getByRole("dialog");
    const header = screen.getByText("Administrative functions").parentElement!;
    header.parentElement!.setPointerCapture = vi.fn();
    const start = parseInt(dialog.style.left);
    fireEvent.pointerDown(header, { button: 0, clientX: 40, clientY: 100 });
    fireEvent.pointerMove(header, { clientX: 140, clientY: 130 });
    expect(parseInt(dialog.style.left)).toBe(start + 100);
    fireEvent.pointerMove(header, { clientX: -1000, clientY: -1000 });
    expect(parseInt(dialog.style.left)).toBe(8);
    expect(parseInt(dialog.style.top)).toBe(8);
    fireEvent.pointerUp(header);
    fireEvent.pointerMove(header, { clientX: 300, clientY: 300 });
    expect(parseInt(dialog.style.left)).toBe(8);
    window.PointerEvent = oldPointer;
  });
});
