import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const google = vi.hoisted(() => vi.fn((options: { variable: string }) => ({ variable: options.variable.replace("--", "f-") })));
vi.mock("next/font/google", () => ({ Roboto: google, Press_Start_2P: google }));

describe("lib/fonts", () => {
  it("loads Press Start 2P, the menu font, and Roboto for the long text, and puts both variables on <html>", async () => {
    const { pressStart, roboto, fontVariables } = await import("@/lib/fonts");
    expect(fontVariables).toBe(`${roboto.variable} ${pressStart.variable}`);
    expect(google).toHaveBeenCalledWith(expect.objectContaining({ variable: "--font-press-start", weight: "400" }));
    expect(google).toHaveBeenCalledWith(expect.objectContaining({ variable: "--font-roboto" }));
  });

  it("is what the stylesheet draws with", () => {
    const css = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
    expect(css).toMatch(/--font-pixel: var\(--font-press-start\)/);
    expect(css).toMatch(/\.resume-ui \{[^}]*font-family: var\(--font-pixel\);/);
  });
});
