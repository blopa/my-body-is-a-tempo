import { describe, expect, it } from "vitest";
import { award, fail, multiplierFor, newScore, succeed } from "@/lib/scoring";

describe("scoring", () => {
  it("pays more for perfect and counts perfects", () => {
    expect(succeed(newScore(), "perfect")).toMatchObject({ points: 100, combo: 1, perfects: 1 });
    expect(succeed(newScore(), "good")).toMatchObject({ points: 50, combo: 1, perfects: 0 });
  });

  it("raises the multiplier every 8 in the combo, up to x4", () => {
    expect([0, 7, 8, 16, 24, 80].map(multiplierFor)).toEqual([1, 1, 2, 3, 4, 4]);
  });

  it("a failed attempt resets the combo but keeps the best", () => {
    let score = newScore();
    for (let i = 0; i < 5; i++) score = succeed(score, "good");
    score = fail(score);
    expect(score).toMatchObject({ combo: 0, bestCombo: 5 });
  });

  it("awards that are not actions do not touch the combo", () => {
    let score = succeed(newScore(), "perfect");
    score = award(score, "coin", 3);
    expect(score.combo).toBe(1);
    expect(score.points).toBe(130);
  });

  it("failing with no combo returns the same object", () => {
    const score = newScore();
    expect(fail(score)).toBe(score);
  });
});
