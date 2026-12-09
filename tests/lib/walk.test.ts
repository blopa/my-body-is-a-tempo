import { describe, expect, it } from "vitest";
import { WALK_FRAME, walkFrame } from "@/lib/walk";

describe("walkFrame", () => {
  it("takes one step per block while running: left, right, left, right", () => {
    expect([0, 1, 2, 3].map((step) => walkFrame(step, true))).toEqual([WALK_FRAME.leftStep, WALK_FRAME.rightStep, WALK_FRAME.leftStep, WALK_FRAME.rightStep]);
  });

  it("holds the same foot through the whole block, so a block never shows both legs moving", () => {
    for (const within of [0, 0.25, 0.5, 0.75, 0.99]) {
      expect(walkFrame(4 + within, true)).toBe(WALK_FRAME.leftStep);
      expect(walkFrame(5 + within, true)).toBe(WALK_FRAME.rightStep);
    }
  });

  it("never shows the stand or bob frames while running", () => {
    for (let step = 0; step < 8; step += 0.1) expect([WALK_FRAME.leftStep, WALK_FRAME.rightStep]).toContain(walkFrame(step, true));
  });

  it("stands and bobs, one frame per beat, when not running", () => {
    expect([0, 1, 2, 3].map((step) => walkFrame(step + 0.5, false))).toEqual([WALK_FRAME.stand, WALK_FRAME.bob, WALK_FRAME.stand, WALK_FRAME.bob]);
  });
});
