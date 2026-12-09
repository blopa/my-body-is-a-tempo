import { describe, expect, it } from "vitest";
import { slimeDef } from "./slime";
import type { RunEvent } from "@/lib/run";
import { BEATS_TO_LEARN, MOVES_TO_LEARN, type TutorialProgress, advanceTutorial, newTutorial } from "@/lib/tutorial";

const press = (action: "left" | "stay" | "right", judgement: "perfect" | "good" | "miss" = "perfect"): RunEvent => ({ type: "press", action, lane: 1, judgement });
const feed = (progress: TutorialProgress, events: RunEvent[]) => events.reduce(advanceTutorial, progress);

describe("tutorial", () => {
  it("starts by teaching the beat: any button, on the beat, a few times", () => {
    let progress = newTutorial();
    expect(progress.stage).toBe("beat");
    progress = feed(progress, [press("stay", "miss"), { type: "skip" }]);
    expect(progress.stage).toBe("beat");
    progress = feed(progress, Array.from({ length: BEATS_TO_LEARN }, () => press("stay")));
    expect(progress.stage).toBe("move");
  });

  it("then steering: Stay does not count, a move on the beat does", () => {
    let progress: TutorialProgress = { stage: "move", count: 0 };
    progress = feed(progress, [press("stay"), press("left", "miss")]);
    expect(progress.stage).toBe("move");
    progress = feed(progress, Array.from({ length: MOVES_TO_LEARN }, () => press("right", "good")));
    expect(progress.stage).toBe("seek");
  });

  it("a fight starts the fight lesson from any earlier stage, and a win ends the tutorial", () => {
    const start: RunEvent = { type: "battle-start", enemy: slimeDef };
    for (const stage of ["beat", "move", "seek"] as const) expect(advanceTutorial({ stage, count: 0 }, start).stage).toBe("fight");
    expect(advanceTutorial({ stage: "fight", count: 0 }, press("stay")).stage).toBe("fight");
    expect(advanceTutorial({ stage: "fight", count: 0 }, { type: "defeated", boss: false }).stage).toBe("done");
    expect(advanceTutorial({ stage: "done", count: 0 }, start).stage).toBe("done");
  });

  it("the end of the warm-up is the end of the beat lesson", () => {
    expect(advanceTutorial(newTutorial(), { type: "warmup-done" }).stage).toBe("move");
    expect(advanceTutorial({ stage: "seek", count: 0 }, { type: "warmup-done" }).stage).toBe("seek");
  });
});
