import { describe, expect, it } from "vitest";
import { iconZoom, pixelZoom, textZoom } from "@/lib/pixel";

describe("pixel scale", () => {
  it("is the biggest whole zoom that fits the 176x320 screen, at least 1", () => {
    expect(pixelZoom(390, 844)).toBe(2);
    expect(pixelZoom(1920, 1080)).toBe(3);
    expect(pixelZoom(2560, 1440)).toBe(4);
    expect(pixelZoom(300, 300)).toBe(1);
    expect(pixelZoom(100, 100)).toBe(1);
  });

  it("draws the text at about 0.7 of the art's zoom, in half steps, never under 1", () => {
    expect([1, 2, 3, 4, 6].map(textZoom)).toEqual([1, 1.5, 2, 3, 4]);
  });

  it("keeps a panel some 25 characters wide whatever the zoom", () => {
    // A panel is 150 game pixels, about 140 inside; a character of the font is 8 text pixels.
    for (const zoom of [2, 3, 4, 6]) {
      const chars = (140 * zoom) / (8 * textZoom(zoom));
      expect(chars).toBeGreaterThanOrEqual(22);
      expect(chars).toBeLessThanOrEqual(30);
    }
  });

  it("draws the sprites in the text at a whole zoom, never under 2", () => {
    expect([1, 2, 3, 4, 6].map(iconZoom)).toEqual([2, 2, 2, 3, 5]);
  });
});
