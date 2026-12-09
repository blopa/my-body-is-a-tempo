// What the game tells the React screens around it (the bus), and what the screens tell it.
import type { Lane } from "./lanes";
import type { Action, DamageSource } from "./run";
import type { Judgement } from "./timing";
import type { TutorialStage } from "./tutorial";

/** Something happened that the scene shows with a flash, a shake, a particle or a popup. */
export type Fx =
  | { kind: "press"; judgement: Judgement; action: Action; lane: Lane; combo: number }
  | { kind: "skip" }
  | { kind: "coin"; lane: Lane; streak: number }
  | { kind: "heart"; lane: Lane }
  /** `tempo`: beats let go by in a row cost a quarter of a heart (run.ts `endBeat`). */
  | { kind: "hurt"; source: DamageSource }
  | { kind: "battle-start"; boss: boolean; /** A monster across the whole row. */ gate?: boolean }
  | { kind: "hit"; perfect: boolean; damage: number }
  | { kind: "enrage" }
  | { kind: "telegraph"; lanes: Lane[] }
  | { kind: "strike"; lanes: Lane[]; hit: boolean }
  | { kind: "defeated"; boss: boolean }
  | { kind: "multiplier"; multiplier: number }
  /** Down the stairs to the next floor (0 is the floor a run starts on). */
  | { kind: "floor"; floor: number }
  | { kind: "combo-break"; combo: number }
  /** The first beat of the run, after the count-in. */
  | { kind: "go" };

export type Phase = "title" | "playing" | "paused" | "over";

export type Hud = {
  hp: number;
  maxHp: number;
  score: number;
  combo: number;
  multiplier: number;
  coins: number;
  distance: number;
  mode: "run" | "battle" | "over";
  /** The lane the player stands in: the popups over the player are drawn there. */
  lane: Lane;
  /** Steps of count-in left at the start of a run (0 when playing). */
  countIn: number;
  /** The warm-up before the countdown, while it lasts: the beats kept in a row, out of how many. */
  warmup: { streak: number; needed: number } | null;
};

export type RunSummary = {
  score: number;
  distance: number;
  coins: number;
  enemies: number;
  bosses: number;
  perfects: number;
  bestCombo: number;
  /** Ids found in this run, in order. */
  found: string[];
  newBest: boolean;
  bestScore: number;
  /** Coins banked after this run, for the shop. */
  wallet: number;
};

export type ResumeGameEvents = {
  hud: Hud;
  /** A press was graded: the popup in the middle of the screen. */
  judgement: { kind: Judgement; where: "run" | "battle" };
  fx: Fx;
  /** A Career Log entry was found. Queued and shown at the top edge, never in the lanes. */
  discovery: { id: string };
  tutorial: { stage: TutorialStage } | null;
  phase: { phase: Phase; /** Paused because the tab went to the background. */ hidden?: boolean };
  over: RunSummary;
  /**
   * The countdown before a run, sent by the scene on every frame while it shows (it reads the song clock), then null
   * once when it is gone. `beatFraction` is how far into the beat the song is, for READY's bounce.
   */
  count: { label: "ready" | "go" | number; progress: number; beatFraction: number } | null;
  /** The Phaser scene is built and drawing. */
  scene: Record<string, never>;
  /** The track is loaded and the game can start. */
  ready: { audio: boolean };
  /** The save changed (found entries, settings...): screens that show it should read it again. */
  save: Record<string, never>;
};
