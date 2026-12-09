import { describe, expect, it } from "vitest";
import { NAV_KEYS, menuItems, navIndex } from "@/lib/menu-nav";

describe("navIndex", () => {
  it("steps to the next and the previous choice, going round at both ends", () => {
    expect(navIndex(4, 0, "next")).toBe(1);
    expect(navIndex(4, 3, "next")).toBe(0);
    expect(navIndex(4, 2, "prev")).toBe(1);
    expect(navIndex(4, 0, "prev")).toBe(3);
  });

  it("jumps to the ends with Home and End, wherever the focus is", () => {
    expect(navIndex(4, 2, "first")).toBe(0);
    expect(navIndex(4, -1, "last")).toBe(3);
  });

  it("lands on the menu's main choice when nothing in it has the focus yet", () => {
    expect(navIndex(5, -1, "next", 1)).toBe(1);
    expect(navIndex(5, -1, "prev", 1)).toBe(1);
    // No main choice: the first one.
    expect(navIndex(5, -1, "next", -1)).toBe(0);
    expect(navIndex(5, 9, "next", 7)).toBe(4);
  });

  it("has nowhere to go in an empty menu", () => {
    expect(navIndex(0, -1, "next")).toBe(-1);
  });

  it("is driven by the up and down arrows, Home and End, and not by the side arrows (the track picker has those)", () => {
    expect(NAV_KEYS).toEqual({ ArrowDown: "next", ArrowUp: "prev", Home: "first", End: "last" });
  });
});

describe("menuItems", () => {
  it("lists what can be focused in order, leaving out what is disabled, skipped or hidden", () => {
    document.body.innerHTML = `
      <div id="menu">
        <a href="/en/">Back</a>
        <button>Play</button>
        <button disabled>Off</button>
        <a>No href</a>
        <input type="checkbox" aria-label="Check" />
        <input type="range" disabled aria-label="Off range" />
        <div data-nav-skip><button>Prev track</button></div>
        <div hidden><button>Hidden</button></div>
        <div tabindex="-1">Dialog</div>
        <div tabindex="0">Card</div>
      </div>`;
    const names = menuItems(document.getElementById("menu") as HTMLElement).map((el) => el.textContent || el.getAttribute("aria-label"));
    expect(names).toEqual(["Back", "Play", "Check", "Card"]);
  });
});
