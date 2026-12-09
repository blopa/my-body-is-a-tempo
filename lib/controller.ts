// Plays a run against the song clock. The scene gives it the song time every frame and the player's presses as they
// happen; it turns them into steps of the pure run reducer (run.ts) and says what to draw (`view`). No Phaser, no
// Web Audio: the clock arrives as a number, so a test can drive a whole run.
//
// Timing rules, all from the beat grid of the track:
//  - A step is one beat (or two, in half time), or one hit of a track's groove (clock.ts). Row k is entered on the beat
//    of step k.
//  - A press is graded by its distance to the nearest step. It acts at once: a move, a hit.
//  - A step is resolved the moment it gets its press on the beat, so a coin, a dodge or a hit sounds on the beat the
//    player pressed. A step without a press waits for the end of its Good window (a late press still counts for it),
//    and then counts as a skipped beat.
//  - Without Relaxed timing, beats let go by in a row (no press, or one off the beat) cost health (run.ts `endBeat`).
//    Each beat counts once, when it is resolved: a late press for a beat already gone by does not count it again. The
//    tutorial's training room is spared, while the player learns.
//  - What moves on screen is read off the clock, never off when a step was resolved: the dungeon hops one row on
//    every beat, right as the beat lands.
//  - Before the run there can be a warm-up: the player presses along with the music, standing still, until they have
//    kept the beat a few times in a row (or skip it). Then the countdown starts, and the run begins on a bar line.
//    Presses before the run are only graded ("practice"): they change nothing.
import { type Track, offsetToNearestStep, pulseOf, stepLength, stepPosition, stepsPerBar, timeOfStep } from "./clock";
import { tierOfRow } from "./difficulty";
import type { EnemyDef } from "./enemies";
import { type Cell, GATE_FIRST, type Generator, type Pattern, type Row, TRAINING_LANDING, createGenerator, isGate } from "./generator";
import type { Lane } from "./lanes";
import type { Rng } from "./rng";
import { createRng } from "./rng";
import { type Action, COUNT_IN_STEPS, type FightContext, type RunEvent, type RunState, START_HP, applyPress, bossDue, endBeat, newRun, pickEnemy, stepFighting, stepRunning } from "./run";
import { type Judgement, type Windows, ActionGate, judge, windowsFor } from "./timing";

export type ControllerOptions = {
  track: Track;
  patterns: readonly Pattern[];
  enemies: readonly EnemyDef[];
  /** Every Career Log entry, for discovery. */
  entries: readonly { id: string; major: boolean }[];
  /** Ids found in earlier visits. */
  foundBefore: readonly string[];
  seed: number;
  calibrationMs: number;
  /** Wider windows, and beats let go by cost no health. */
  relaxed: boolean;
  /** Song time at which the run is created. It begins on the next bar, so a restart keeps the music's phrasing. Default 0. */
  startTime?: number;
  /** On-beat presses in a row the player makes, standing still, before the countdown starts. 0 (the default): no warm-up. */
  warmup?: number;
  /** Steps of countdown before the first playable step. Default one bar (COUNT_IN_STEPS). */
  countIn?: number;
  /** Steps each number of the countdown lasts. Default 1. */
  countPace?: number;
  /**
   * The tutorial's training room, before the dungeon: its own easy patterns and training monster, up to one gate that
   * guards the stairs down. The dungeon (made from `patterns` and `enemies`) starts at the bottom of those stairs.
   */
  training?: { patterns: readonly Pattern[]; enemies: readonly EnemyDef[] };
};

/** What the countdown shows: READY while it waits for its bar, then the numbers, then GO. `progress` runs 0 to 1 in each. */
export type Countdown = { label: "ready" | "go" | number; progress: number };

/** How long GO stays up after the first beat, in steps. */
const GO_STEPS = 0.75;

/**
 * The countdown `left` steps before the first playable one, for a countdown of `total` steps in which each number
 * lasts `pace` steps. Null once GO is gone, and while there is no first step yet (the warm-up: `left` is infinite).
 */
export function countdownAt(left: number, total: number, pace = 1): Countdown | null {
  if (!Number.isFinite(left) || left <= -GO_STEPS) return null;
  if (left <= 0) return { label: "go", progress: Math.max(0, -left) / GO_STEPS };
  if (left > total) return { label: "ready", progress: 0 };
  const label = Math.ceil(left / pace - 1e-9);
  return { label, progress: (label * pace - left) / pace };
}

/** Seconds of the countdown before a run, and the numbers in it (3, 2, 1). */
export const COUNTDOWN_SECONDS = 3;
/** How many numbers the countdown counts down from. */
const COUNTDOWN_NUMBERS = 3;
/**
 * The countdown of a track: three numbers of about a second each, every one a whole number of steps so the numbers
 * change on the beat. At 120 BPM that is two beats a number, six beats in all.
 */
export function countdownFor(track: Pick<Track, "bpm" | "stepEvery" | "groove">): { countIn: number; countPace: number } {
  const countPace = Math.max(1, Math.round(COUNTDOWN_SECONDS / COUNTDOWN_NUMBERS / stepLength(track)));
  return { countIn: COUNTDOWN_NUMBERS * countPace, countPace };
}

/** The warm-up while it lasts: how many beats in a row the player has kept, out of how many. */
export type Warmup = { streak: number; needed: number };

/** A strike on its way, for the red lanes: `beatsLeft` counts down to 0 at the beat it lands on. */
export type ViewStrike = { lanes: Lane[]; beatsLeft: number };

export type View = {
  mode: RunState["mode"];
  countIn: number;
  /** Beats until the first playable beat of the run: above 0 during the count-in, then negative. Infinite in the warm-up. */
  countdown: number;
  /** What the countdown shows now, if anything. */
  count: Countdown | null;
  /** The warm-up, while it lasts. */
  warmup: Warmup | null;
  lane: Lane;
  /** How far along the dungeon the player is, in rows: hops forward on each beat. */
  visualRow: number;
  /** The row of the monster being (or last) fought, which the scene draws apart. */
  foughtRow: number | null;
  /** The rows from a little behind the player to `ahead` rows in front, with their index. */
  rows: {
    index: number;
    cells: Row;
    /** The monster standing in this row, if it has one. */
    enemy: EnemyDef | null;
    /** The monster fills the whole row: drawn once, big, across the three lanes. */
    gate: boolean;
    /**
     * The floor of the dungeon this row is on: it changes on the row after a boss's landing (generator.ts). The
     * tutorial's training room, before the dungeon, is floor -1.
     */
    floor: number;
  }[];
  /** The floor the player stands on (-1 in the training room). */
  floor: number;
  battle: { enemy: EnemyDef; enemyHp: number; phase: number; strikes: ViewStrike[]; /** A gate monster: drawn bigger. */ gate: boolean } | null;
  /** Where the song is in steps (fractional, calibrated). */
  stepExact: number;
  /**
   * The coming steps, from the one just gone: `in` is how far ahead each one is, in seconds over the average step, so
   * the beat bar spaces them by time and a groove's "DUM DUM, rest" shows as it sounds. Evenly spaced tracks: `in` is
   * `step - stepExact`.
   */
  ahead: { step: number; in: number }[];
  /** 0 to 1 within the current step: for pulsing things to the beat. */
  stepFraction: number;
  /** Position within the beat 0 to 1 and the index of the beat in the bar (with a groove, of the step: clock.ts `pulseOf`). */
  beatFraction: number;
  beatInBar: number;
  state: RunState;
};

export type PressResult = { events: RunEvent[]; judgement: Judgement | null };

export type Controller = {
  /** Advance to this song time: resolves every step that has come due. Returns what happened, in order. */
  update(songTime: number): RunEvent[];
  /** The player pressed a button. `songTime` is the time of the press itself, not of the frame. */
  press(action: Action, songTime: number): PressResult;
  view(songTime: number, ahead?: number): View;
  /** Ends the warm-up now, kept or not: the countdown starts. Does nothing without one. */
  skipWarmup(songTime: number): RunEvent[];
  readonly state: RunState;
  /** The first playable step of the run (after the count-in). Infinite until the warm-up is over. */
  readonly firstStep: number;
  /** The warm-up, while it lasts. */
  readonly warmup: Warmup | null;
  /** Steps in the countdown, and steps per number of it. */
  readonly countIn: number;
  readonly countPace: number;
  setCalibration(ms: number): void;
};

/** How much of a step the hop of the dungeon takes: quick, so the beat is felt. */
/** What the countdown shows on a frame, for the screens (the bus's `count` event): nothing once the run is over. */
export function countOf(view: Pick<View, "count" | "mode" | "beatFraction"> | null): { label: Countdown["label"]; progress: number; beatFraction: number } | null {
  if (!view?.count || view.mode === "over") return null;
  return { label: view.count.label, progress: view.count.progress, beatFraction: view.beatFraction };
}

export const HOP = 0.32;
/** The progress of the hop `fraction` of a step after the beat: eases out, done after HOP. */
export const hop = (fraction: number) => (fraction <= 0 ? 0 : fraction >= HOP ? 1 : 1 - (1 - fraction / HOP) ** 2);

/** The first row after a generator's first stairs: it is made by then, since its first gate comes early. */
function stairsOf(generator: Generator): number {
  for (let row = 0; row < 1000; row++) {
    const start = generator.floorStart(1);
    if (start !== null) return start;
    generator.rowAt(row);
  }
  throw new Error("The training room has no stairs");
}

export function createController(options: ControllerOptions): Controller {
  const { track } = options;
  const rng: Rng = createRng(options.seed ^ 0x9e3779b9);
  const countIn = Math.max(0, options.countIn ?? COUNT_IN_STEPS);
  const countPace = Math.max(1, options.countPace ?? 1);
  let state = newRun(START_HP, countIn);
  const hasBoss = options.enemies.some((enemy) => enemy.boss);
  // A gate holds the boss when one is due by the fights already won at the moment the gate is made (a few rows before
  // it shows up), and it stays the boss: it never turns into one on the screen, and its stairs are there from the start.
  const generator: Generator = createGenerator({ patterns: options.patterns, seed: options.seed, tierOf: tierOfRow, stairsGate: () => hasBoss && bossDue(state) });
  // The training room ends at its first gate, whose stairs lead to the dungeon. The dungeon starts at row `dungeon` as
  // its own row 0, so the run after the tutorial is laid out as if it had been started from the title.
  const training: Generator | null = options.training
    ? createGenerator({
        patterns: options.training.patterns,
        seed: (options.seed ^ 0x2545f491) >>> 0,
        tierOf: () => 0,
        gates: { first: GATE_FIRST, every: Number.POSITIVE_INFINITY },
        stairsGate: () => true,
        landing: TRAINING_LANDING,
      })
    : null;
  const dungeon = training ? stairsOf(training) : 0;
  const trainingEnemies = options.training?.enemies ?? [];
  let calibration = options.calibrationMs / 1000;
  const windows: Windows = windowsFor(options.relaxed);
  const gate = new ActionGate();
  const context: FightContext = { rng, entries: options.entries, foundBefore: options.foundBefore };
  /** The first step to resolve: the first step of the first bar that begins after `startTime`. */
  const barSteps = stepsPerBar(track);
  const nextBar = (step: number) => Math.max(0, Math.ceil(step / barSteps - 1e-9) * barSteps);
  let nextStep = nextBar(stepPosition(options.startTime ?? 0, track, calibration));
  /** The warm-up: the beats kept in a row, and the last step that had a press. */
  let warm: { streak: number; last: number; needed: number } | null =
    (options.warmup ?? 0) > 0 ? { streak: 0, last: Number.NEGATIVE_INFINITY, needed: options.warmup ?? 0 } : null;
  let firstStep = warm ? Number.POSITIVE_INFINITY : nextStep + countIn;
  /** Steps that got a press, until they are resolved. */
  const pressed = new Set<number>();
  /** A step with no press is resolved once its late Good window is over: this song time. */
  const graceOver = (step: number) => timeOfStep(step, track, calibration) + windows.goodMs / 1000;
  /** While running, row `anchor.row` is entered on the beat of step `anchor.step`, and one more row on each beat after. */
  let anchor = { step: firstStep, row: 0 };
  let foughtRow: number | null = null;
  /** Coins and hearts already picked up, as `row * 3 + lane`: the screen must not draw them again. */
  const taken = new Set<number>();
  const cellKey = (row: number, lane: number) => row * 3 + lane;

  /**
   * The warm-up is over after a press at `step` (or at the moment it was skipped): the countdown starts and the run
   * begins on the first bar line that leaves the whole countdown in front of it.
   */
  const endWarmup = (step: number, events: RunEvent[]) => {
    if (!warm) return;
    warm = null;
    firstStep = nextBar(step + 1 + countIn);
    nextStep = firstStep - countIn;
    anchor = { step: firstStep, row: 0 };
    events.push({ type: "warmup-done" });
  };

  const inTraining = (row: number) => training !== null && row < dungeon;
  const rowAt = (index: number) => (training && index < dungeon ? training.rowAt(index) : generator.rowAt(index - dungeon));
  const floorOf = (index: number) => (inTraining(index) ? -1 : generator.floorOf(index - dungeon));
  const moving = () => state.mode === "run" && state.countIn === 0;
  // A function, not a check inline: TypeScript would narrow `state.mode` and not see that a press can end the run.
  const over = () => state.mode === "over";

  /**
   * The monster of an enemy row: the same for the same row of the same run, so the screen can draw the one the player
   * will fight. A boss is only ever the monster of a gate (the whole row, where it is drawn once in the middle): a lone
   * monster in one lane is too small a place for a 50 px boss, and the player can walk past it. Which gate holds the
   * boss is the generator's to say, decided when the gate was made.
   */
  const enemyFor = (row: number): EnemyDef => {
    const rng = createRng((options.seed ^ Math.imul(row + 1, 0x9e3779b1)) >>> 0);
    // The training room's gate guards its stairs too, but with the training monster: no boss before the dungeon.
    if (inTraining(row)) return pickEnemy(trainingEnemies, 0, false, rng);
    return pickEnemy(options.enemies, tierOfRow(row - dungeon), generator.guardsStairs(row - dungeon), rng);
  };

  /** Applies a change of state, and moves the anchor when the dungeon starts moving again (after a fight). */
  const commit = (next: RunState) => {
    const wasMoving = moving();
    state = next;
    if (!wasMoving && moving()) anchor = { step: nextStep, row: state.row };
  };

  /**
   * Out of the training room, down its stairs: from here the run is for real. The hearts are full again, and the
   * training fight is not one of the run's (no memory came from it, and the boss counts its fights from here). The
   * beat, the combo, the score and the coins go on: nothing stops or starts over.
   */
  const graduate = (step: { state: RunState; events: RunEvent[] }) => {
    const healed = step.state.maxHp - step.state.hp;
    const state: RunState = { ...step.state, hp: step.state.maxHp, enemies: 0, bosses: 0, defeatsSinceBoss: 0, found: [], missed: 0 };
    const events = step.events.map((event) => (event.type === "floor" ? { ...event, trained: true as const, healed } : event));
    return { state, events };
  };

  /** `kept`: the step is resolved by its press on the beat. */
  const resolve = (step: number, kept = false): RunEvent[] => {
    const hadPress = pressed.has(step);
    pressed.delete(step);
    // Read before the step: the beat that ends the countdown is not a playable one, and the gate of the training room
    // is still in it while the fight there lasts.
    const counts = !options.relaxed && state.countIn === 0 && !inTraining(state.row);
    let result;
    if (state.mode === "run") {
      const entered = state.row;
      const cell: Cell = state.countIn > 0 ? "." : rowAt(entered)[state.lane];
      const gate = isGate(rowAt(entered));
      const enemy: EnemyDef | null = cell === "e" && state.countIn === 0 ? enemyFor(entered) : null;
      if (enemy) foughtRow = entered;
      result = stepRunning(state, cell, enemy, hadPress, enemy !== null && gate);
      // Down the stairs: the first row of the next floor.
      if (state.countIn === 0 && entered > 0 && result.state.mode === "run") {
        const floor = floorOf(entered);
        if (floor > floorOf(entered - 1)) result = { ...result, events: [...result.events, { type: "floor" as const, floor }] };
        if (training && entered === dungeon) result = graduate(result);
      }
      if (result.events.some((event) => event.type === "coin" || event.type === "heart")) taken.add(cellKey(state.row, state.lane));
      const behind = result.state.row - 4;
      training?.release(behind);
      generator.release(behind - dungeon);
      for (const key of taken) if (key < cellKey(behind, 0)) taken.delete(key);
    } else if (state.mode === "battle") {
      result = stepFighting(state, hadPress);
    } else {
      return [];
    }
    if (counts) {
      const beat = endBeat(result.state, kept);
      result = { state: beat.state, events: [...result.events, ...beat.events] };
    }
    nextStep = step + 1;
    commit(result.state);
    return result.events;
  };

  const advance = (songTime: number): RunEvent[] => {
    const events: RunEvent[] = [];
    const exact = stepPosition(songTime, track, calibration);
    if (warm) {
      // Nothing moves in the warm-up. A beat let go by after the player had started keeping it breaks the streak.
      if (warm.streak > 0 && graceOver(warm.last + 1) <= songTime) {
        warm.streak = 0;
        events.push({ type: "skip" });
      }
      return events;
    }
    while (graceOver(nextStep) <= songTime && state.mode !== "over") events.push(...resolve(nextStep));
    if (state.mode === "over") nextStep = Math.max(nextStep, Math.floor(exact));
    return events;
  };

  return {
    get state() {
      return state;
    },
    get firstStep() {
      return firstStep;
    },
    get warmup() {
      return warm ? { streak: warm.streak, needed: warm.needed } : null;
    },
    countIn,
    countPace,

    skipWarmup(songTime) {
      const events: RunEvent[] = [];
      endWarmup(Math.floor(stepPosition(songTime, track, calibration)), events);
      return events;
    },

    setCalibration(ms) {
      calibration = ms / 1000;
    },

    update: advance,

    press(action, songTime) {
      // Anything that came due before the press happens first.
      const events = advance(songTime);
      if (state.mode === "over") return { events, judgement: null };
      const { step, offsetMs } = offsetToNearestStep(songTime, track, calibration);
      if (!gate.accept(step)) return { events, judgement: null };
      const judgement = judge(offsetMs, windows);
      if (step < firstStep) {
        // Before the run: graded so the player can find the beat, and it moves nothing.
        events.push({ type: "practice", judgement });
        if (warm) {
          warm.streak = judgement === "miss" ? 0 : step === warm.last + 1 ? warm.streak + 1 : 1;
          warm.last = step;
          if (warm.streak >= warm.needed) endWarmup(step, events);
        }
        return { events, judgement };
      }
      const result = applyPress(state, action, judgement, context);
      commit(result.state);
      events.push(...result.events);
      if (step >= nextStep) pressed.add(step);
      // On the beat: the step is settled now, so what it brings (a coin, a dodge) lands with the press.
      if (step === nextStep && judgement !== "miss" && !over()) events.push(...resolve(step, true));
      return { events, judgement };
    },

    view(songTime, ahead = 11) {
      const exact = stepPosition(songTime, track, calibration);
      let visualRow: number;
      if (moving()) {
        const since = exact - anchor.step;
        visualRow = anchor.row - 1 + (since <= 0 ? 0 : Math.floor(since) + hop(since - Math.floor(since)));
      } else {
        visualRow = state.row - 1;
      }
      const first = Math.max(0, Math.floor(visualRow) - 4);
      const rows = Array.from({ length: Math.max(0, Math.ceil(visualRow) + ahead - first) }, (_, i) => {
        const index = first + i;
        const generated = rowAt(index);
        // What the player picked up is gone from the floor.
        const cells = generated.some((_, lane) => taken.has(cellKey(index, lane))) ? (generated.map((cell, lane) => (taken.has(cellKey(index, lane)) ? "." : cell)) as unknown as Row) : generated;
        const hasEnemy = cells.includes("e");
        return { index, cells, enemy: hasEnemy ? enemyFor(index) : null, gate: isGate(generated), floor: floorOf(index) };
      });
      const pulse = pulseOf(songTime, track, calibration);
      const average = stepLength(track);
      const coming = Array.from({ length: 5 }, (_, i) => {
        const step = Math.floor(exact) + i;
        return { step, in: (timeOfStep(step, track, calibration) - songTime) / average };
      });
      const battle = state.battle;
      return {
        mode: state.mode,
        countIn: state.countIn,
        countdown: firstStep - exact,
        count: countdownAt(firstStep - exact, countIn, countPace),
        warmup: warm ? { streak: warm.streak, needed: warm.needed } : null,
        lane: state.lane,
        visualRow,
        foughtRow,
        rows,
        floor: floorOf(Math.max(0, Math.round(visualRow))),
        battle: battle
          ? {
              enemy: battle.enemy,
              enemyHp: battle.enemyHp,
              phase: battle.phase,
              gate: battle.gate === true,
              // A strike with `in` steps to go lands on the beat of step nextStep + in - 1.
              strikes: battle.strikes.map((strike) => ({ lanes: strike.lanes, beatsLeft: nextStep + strike.in - 1 - exact })),
            }
          : null,
        stepExact: exact,
        ahead: coming,
        stepFraction: exact - Math.floor(exact),
        beatFraction: pulse.fraction,
        beatInBar: pulse.index,
        state,
      };
    },
  };
}
