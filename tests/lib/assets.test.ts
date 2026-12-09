import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string) {
  const data = readFileSync(file);
  expect(data.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

describe("resume game tiles", () => {
  it("has the poison pool as two 16 px frames side by side, as BootScene loads it", () => {
    const file = path.join(process.cwd(), "content", "assets", "tiles", "poison.png");
    expect(pngSize(file)).toEqual({ width: 32, height: 16 });
  });
});

describe("resume game hero", () => {
  it("has the player as four 16 px columns (front, back, left, right) and at least four walk rows, as BootScene loads it", () => {
    const file = path.join(process.cwd(), "content", "assets", "actors", "player.png");
    const { width, height } = pngSize(file);
    expect(width).toBe(64);
    expect(height % 16).toBe(0);
    expect(height / 16).toBeGreaterThanOrEqual(4);
  });
});
