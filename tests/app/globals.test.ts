import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
/** The declarations of the first rule whose selector list is exactly `selector`. */
const rule = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`));
  if (!match) throw new Error(`no rule for ${selector}`);
  return match[1];
};

describe("app/globals.css", () => {
  it("draws the speech box's paper as a background, not the stretched center of the art", () => {
    // Regression: the art's 54x10 center, stretched 10-15 times with `fill`, took half a pixel of the frame on GPU
    // browsers, so the paper shrank and the text ran over the frame.
    const dialog = rule(".rg-dialog");
    expect(dialog).not.toMatch(/\bfill\b/);
    expect(dialog).toMatch(/background: var\(--rg-paper\) padding-box;/);
    expect(dialog).toMatch(/padding: var\(--px\) calc\(var\(--px\) \* 3\);/);
  });

  it("measures how far a camera hole and a home indicator reach, for the screens to keep clear of", () => {
    expect(rule(".resume-ui")).toMatch(/--safe-top: env\(safe-area-inset-top, 0px\);/);
    expect(rule(".resume-ui")).toMatch(/--safe-bottom: env\(safe-area-inset-bottom, 0px\);/);
  });

  it("never lets the coin or the heart shrink in a flex row", () => {
    // Regression: a long "Coins banked" label squeezed the coin next to the shop button to a sliver.
    expect(rule(".rg-coin")).toMatch(/flex: none;/);
    expect(rule(".rg-heart")).toMatch(/flex: none;/);
  });

  it("hides what only a keyboard can use where a finger is the main pointer, the same test as the full screen", () => {
    const block = css.match(/@media \(pointer: coarse\) \{\s*\.resume-ui \.rg-keys-only \{([^}]*)\}/);
    expect(block?.[1]).toMatch(/display: none;/);
    // Unlayered (no @layer around it), so it beats the Tailwind `flex` utility on the same element.
    expect(css.slice(0, block?.index).match(/@layer/g)).toBeNull();
  });

  it("shows the hand over everything that can be clicked, but not over a disabled button", () => {
    // Regression: Tailwind 4 gives buttons the arrow, so the links drawn as buttons did not look clickable.
    const pointer = rule('.resume-ui button:not(:disabled, [aria-disabled="true"]),\n.resume-ui a[href]');
    expect(pointer).toMatch(/cursor: pointer;/);
  });
});

