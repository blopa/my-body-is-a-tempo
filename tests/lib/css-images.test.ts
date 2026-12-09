import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CSS_IMAGES, cssImageVar } from "@/lib/asset-base";

const css = readFileSync(path.join(process.cwd(), "app", "globals.css"), "utf8");

// A url("/...") in the stylesheet ignores the base path, so on GitHub Pages (/my-body-is-a-tempo/) every panel would be
// a 404. The stylesheet draws with var(--img-*) instead, and the root layout sets them (lib/asset-base.ts).
describe("app/globals.css", () => {
  it("never writes a root-absolute url()", () => {
    expect(css).not.toMatch(/url\(\s*["']?\//);
  });

  it("only uses pictures the layout sets, and every one set is used", () => {
    const used = new Set([...css.matchAll(/var\((--img-[a-z0-9-]+)\)/g)].map((match) => match[1]));
    const set = new Set(CSS_IMAGES.map(cssImageVar));
    expect([...used].filter((name) => !set.has(name))).toEqual([]);
    expect([...set].filter((name) => !used.has(name))).toEqual([]);
  });

  it("points at files that exist", () => {
    for (const file of CSS_IMAGES) expect(existsSync(path.join(process.cwd(), "content", "assets", file)), file).toBe(true);
  });
});
