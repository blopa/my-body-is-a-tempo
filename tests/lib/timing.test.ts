import { describe, expect, it } from "vitest";
import { ActionGate, DEFAULT_WINDOWS, judge, windowsFor } from "@/lib/timing";

describe("judge", () => {
  it("grades by distance from the beat, early or late", () => {
    expect(judge(0, DEFAULT_WINDOWS)).toBe("perfect");
    expect(judge(-59, DEFAULT_WINDOWS)).toBe("perfect");
    expect(judge(61, DEFAULT_WINDOWS)).toBe("good");
    expect(judge(-120, DEFAULT_WINDOWS)).toBe("good");
    expect(judge(121, DEFAULT_WINDOWS)).toBe("miss");
  });

  it("counts the edge of a window as inside", () => {
    expect(judge(60, DEFAULT_WINDOWS)).toBe("perfect");
    expect(judge(-120, DEFAULT_WINDOWS)).toBe("good");
  });

  it("widens every window by half when relaxed", () => {
    expect(windowsFor(true)).toEqual({ perfectMs: 90, goodMs: 180 });
    expect(judge(170, windowsFor(true))).toBe("good");
    expect(windowsFor(false)).toBe(DEFAULT_WINDOWS);
  });
});

describe("ActionGate", () => {
  it("accepts one action per step and never goes back", () => {
    const gate = new ActionGate();
    expect(gate.accept(4)).toBe(true);
    expect(gate.accept(4)).toBe(false);
    expect(gate.accept(3)).toBe(false);
    expect(gate.accept(5)).toBe(true);
  });

  it("can be reset for a new run", () => {
    const gate = new ActionGate();
    gate.accept(10);
    gate.reset();
    expect(gate.accept(0)).toBe(true);
  });
});
