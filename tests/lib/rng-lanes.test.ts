import { describe, expect, it } from "vitest";
import { LANES, moveLane } from "@/lib/lanes";
import { createRng } from "@/lib/rng";

describe("createRng", () => {
  it("repeats for the same seed and differs for another", () => {
    const a = createRng(7);
    const b = createRng(7);
    const seq = (r: ReturnType<typeof createRng>) => Array.from({ length: 5 }, () => r.next());
    expect(seq(a)).toEqual(seq(b));
    expect(seq(createRng(8))).not.toEqual(seq(createRng(7)));
  });

  it("stays in range", () => {
    const rng = createRng(1);
    for (let i = 0; i < 1000; i++) {
      const n = rng.next();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
      expect(rng.int(3)).toBeLessThan(3);
    }
  });
});

describe("moveLane", () => {
  it("moves one lane and stops at the edges", () => {
    expect(moveLane(1, -1)).toBe(0);
    expect(moveLane(1, 1)).toBe(2);
    expect(moveLane(0, -1)).toBe(0);
    expect(moveLane(2, 1)).toBe(2);
    expect(LANES).toBe(3);
  });
});
