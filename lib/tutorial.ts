// The interactive tutorial is the start of a normal run, in a training room in front of the dungeon: the easiest traps,
// and one gate with the training monster that guards the stairs down. Down those stairs the run is for real, without a
// stop (controller.ts `training`, session.ts). This only decides what the coach text says, from what happens: keep the
// beat, steer, find a monster, beat it, take the stairs.
import type { RunEvent } from "./run";

export type TutorialStage = "beat" | "move" | "seek" | "fight" | "done";
export type TutorialProgress = { stage: TutorialStage; count: number };

/** Presses on the beat (any button) before steering is explained. */
export const BEATS_TO_LEARN = 4;
/** Moves on the beat before the player is sent to find a monster. */
export const MOVES_TO_LEARN = 2;
export const newTutorial = (): TutorialProgress => ({ stage: "beat", count: 0 });

const onBeat = (event: RunEvent) => event.type === "press" && event.judgement !== "miss";

export function advanceTutorial(progress: TutorialProgress, event: RunEvent): TutorialProgress {
  // The warm-up taught the beat already: steering is next.
  if (event.type === "warmup-done" && progress.stage === "beat") return { stage: "move", count: 0 };
  // A monster met early skips ahead: the fight explains itself from there.
  if (event.type === "battle-start" && progress.stage !== "fight" && progress.stage !== "done") return { stage: "fight", count: 0 };
  switch (progress.stage) {
    case "beat": {
      if (!onBeat(event)) return progress;
      const count = progress.count + 1;
      return count >= BEATS_TO_LEARN ? { stage: "move", count: 0 } : { ...progress, count };
    }
    case "move": {
      if (!onBeat(event) || (event.type === "press" && event.action === "stay")) return progress;
      const count = progress.count + 1;
      return count >= MOVES_TO_LEARN ? { stage: "seek", count: 0 } : { ...progress, count };
    }
    case "fight":
      return event.type === "defeated" ? { stage: "done", count: 0 } : progress;
    default:
      return progress;
  }
}
