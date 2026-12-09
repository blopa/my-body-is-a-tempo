import { fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it } from "vitest";
import { useMenuKeys } from "@/components/useMenuKeys";

function Menu() {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useMenuKeys(ref);
  return (
    <div ref={ref}>
      <button type="button">Back</button>
      <button type="button" data-nav-default>
        Play
      </button>
      <label>
        Sound
        <input type="checkbox" checked={on} onChange={(event) => setOn(event.target.checked)} />
      </label>
    </div>
  );
}

const key = (k: string, extra: Record<string, unknown> = {}) => fireEvent.keyDown(document.activeElement ?? window, { key: k, code: k, ...extra });
const focused = () => document.activeElement?.textContent || (document.activeElement as HTMLElement | null)?.getAttribute("type");

describe("useMenuKeys", () => {
  it("lands on the main choice first, even with nothing focused, then moves with up and down, going round", () => {
    render(<Menu />);
    expect(document.activeElement).toBe(document.body);
    key("ArrowDown");
    expect(focused()).toBe("Play");
    key("ArrowDown");
    expect(focused()).toBe("checkbox");
    key("ArrowDown");
    expect(focused()).toBe("Back");
    key("ArrowUp");
    expect(focused()).toBe("checkbox");
    key("Home");
    expect(focused()).toBe("Back");
    key("End");
    expect(focused()).toBe("checkbox");
  });

  it("keeps the page from scrolling under the arrows, and leaves alone keys with a modifier", () => {
    render(<Menu />);
    expect(key("ArrowDown")).toBe(false);
    const before = document.activeElement;
    expect(key("ArrowDown", { altKey: true })).toBe(true);
    expect(document.activeElement).toBe(before);
  });

  it("ticks a checkbox with Enter, which the browser only does on Space", () => {
    render(<Menu />);
    const box = screen.getByRole("checkbox") as HTMLInputElement;
    box.focus();
    key("Enter");
    expect(box.checked).toBe(true);
    key("Enter");
    expect(box.checked).toBe(false);
  });

  it("stops listening when the menu closes", () => {
    const view = render(<Menu />);
    view.unmount();
    expect(key("ArrowDown")).toBe(true);
  });
});
