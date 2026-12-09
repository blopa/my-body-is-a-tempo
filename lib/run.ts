// One run, from the first step to game over: the state and what each step does to it. Pure: the controller reads the
// clock and the generator, and tells this module what happened (a press, the cell the player arrived on, whether the
// beat had a press at all). Nothing here knows about time, sprites or storage.
//
// The whole game is three buttons pressed on every beat: left, stay, right. Running, they steer. Fighting, they still
// steer (out of the red lanes) and every one on the beat also hits the monster. A beat with no press breaks the combo,
// and in the strict game (not Relaxed timing) beats let go by in a row also cost health (`endBeat`).
import { type Battle, hitEnemy, startBattle, stepBattle } from "./combat";
import { pickDiscovery, shouldDiscover } from "./discovery";
import type { EnemyDef } from "./enemies";
import type { Cell } from "./generator";
import { CENTER_LANE, type Lane, moveLane } from "./lanes";
import type { Rng } from "./rng";
import { type Score, award, fail, newScore, succeed } from "./scoring";
import type { Judgement } from "./timing";

/** Health is counted in quarters of a heart: the heart sheet has a frame for each quarter (Hud.tsx `Hearts`). */
export const HP_PER_HEART = 4;
/** Four hearts. */
export const START_HP = 4 * HP_PER_HEART;
/** Steps of nothing at the start of a run, by default: one bar. The controller usually asks for about three seconds. */
export const COUNT_IN_STEPS = 4;
export const SPIKE_DAMAGE = HP_PER_HEART;
export const POISON_DAMAGE = HP_PER_HEART;
export const HEART_HEAL = HP_PER_HEART;
/** Beats in a row without a press on the beat (no press at all, or one off it) that cost MISS_DAMAGE. */
export const MISS_STREAK = 4;
/** A quarter of a heart. */
export const MISS_DAMAGE = 1;
/** A boss shows up after this many regular fights. */
export const BOSS_EVERY = 6;

export type Action = "left" | "stay" | "right";

export type RunState = {
  mode: "run" | "battle" | "over";
  hp: number;
  maxHp: number;
  lane: Lane;
  /** Rows crossed: the distance. */
  row: number;
  score: Score;
  coins: number;
  enemies: number;
  bosses: number;
  defeatsSinceBoss: number;
  /** Career Log entries found in this run. */
  found: string[];
  battle: Battle | null;
  /** Steps still to wait before the run starts (only at the very start). */
  countIn: number;
  /** Beats in a row let go by (no press on the beat), towards the next MISS_STREAK. Only counted in the strict game. */
  missed: number;
};

export type DamageSource = "spikes" | "poison" | "enemy" | "tempo";

export type RunEvent =
  | { type: "press"; action: Action; lane: Lane; judgement: Judgement }
  /** A beat went by without a press. */
  | { type: "skip" }
  | { type: "coin" }
  | { type: "heart" }
  /** `tempo`: MISS_STREAK beats in a row went by without a press on the beat. */
  | { type: "damage"; amount: number; source: DamageSource }
  /** `gate`: the monster filled the whole row, so there was no way around it. */
  | { type: "battle-start"; enemy: EnemyDef; gate?: boolean }
  | { type: "hit"; damage: number; judgement: "perfect" | "good"; enemyHp: number }
  | { type: "enrage" }
  | { type: "telegraph"; lanes: Lane[] }
  | { type: "strike"; lanes: Lane[]; hit: boolean }
  | { type: "defeated"; boss: boolean }
  | { type: "discovery"; id: string }
  /**
   * The player walked down the stairs onto the first row of the next floor (0 is the floor a run starts on). `trained`:
   * out of the tutorial's training room, so the run is for real from here, and `healed` hearts were given back.
   */
  | { type: "floor"; floor: number; trained?: true; healed?: number }
  | { type: "count-in"; remaining: number }
  /** A press before the run begins (the warm-up and the countdown): graded, so the player can find the beat, and nothing else. */
  | { type: "practice"; judgement: Judgement }
  /** The warm-up is over (the player kept the beat long enough, or skipped it): the countdown begins. */
  | { type: "warmup-done" }
  | { type: "game-over" };

export const newRun = (maxHp = START_HP, countIn = COUNT_IN_STEPS): RunState => ({
  mode: "run",
  hp: maxHp,
  maxHp,
  lane: CENTER_LANE as Lane,
  row: 0,
  score: newScore(),
  coins: 0,
  enemies: 0,
  bosses: 0,
  defeatsSinceBoss: 0,
  found: [],
  battle: null,
  countIn,
  missed: 0,
});

export type Step = { state: RunState; events: RunEvent[] };

const unchanged = (state: RunState): Step => ({ state, events: [] });

/** Whether the next enemy the player meets is a boss. */
export const bossDue = (state: RunState) => state.defeatsSinceBoss >= BOSS_EVERY;

/** Which enemy to put in front of the player: a boss when one is due, otherwise any regular one of this tier or below. */
export function pickEnemy(enemies: readonly EnemyDef[], tier: number, boss: boolean, rng: Rng): EnemyDef {
  const pool = enemies.filter((enemy) => enemy.boss === boss && enemy.tier <= tier);
  return rng.pick(pool.length > 0 ? pool : enemies.filter((enemy) => enemy.boss === boss));
}

export type FightContext = {
  rng: Rng;
  /** Every entry of the Career Log. */
  entries: readonly { id: string; major: boolean }[];
  /** Ids found in earlier visits. */
  foundBefore: Iterable<string>;
};

/** Takes damage, which also breaks the combo, and ends the run at zero. */
function hurt(state: RunState, amount: number, source: DamageSource, events: RunEvent[]): RunState {
  const hp = Math.max(0, state.hp - amount);
  events.push({ type: "damage", amount, source });
  const score = fail(state.score);
  if (hp > 0) return { ...state, hp, score };
  events.push({ type: "game-over" });
  return { ...state, hp: 0, score, mode: "over", battle: null };
}

/** The fight is won: back to the dungeon at once (the buttons mean the same), with the spoils. */
function win(state: RunState, events: RunEvent[], context: FightContext): RunState {
  const boss = state.battle?.enemy.boss ?? false;
  const gate = state.battle?.gate === true;
  let next: RunState = {
    ...state,
    mode: "run",
    battle: null,
    enemies: state.enemies + 1,
    bosses: state.bosses + (boss ? 1 : 0),
    defeatsSinceBoss: boss ? 0 : state.defeatsSinceBoss + 1,
    score: award(state.score, boss ? "boss" : "enemy"),
  };
  events.push({ type: "defeated", boss });
  if (shouldDiscover({ boss, gate, defeatsThisRun: next.enemies, rng: context.rng })) {
    const id = pickDiscovery({ entries: context.entries, found: [...context.foundBefore, ...next.found], boss, rng: context.rng });
    if (id) {
      next = { ...next, found: [...next.found, id] };
      events.push({ type: "discovery", id });
    }
  }
  return next;
}

/**
 * The player pressed a button. They move at once (left and right), even off the beat: forgiving on purpose. A press on
 * the beat grows the combo, one off it breaks it. In a fight, a press on the beat also hits the enemy.
 */
export function applyPress(state: RunState, action: Action, judgement: Judgement, context: FightContext): Step {
  if (state.mode === "over" || state.countIn > 0) return unchanged(state);
  const lane = action === "stay" ? state.lane : moveLane(state.lane, action === "left" ? -1 : 1);
  const score = judgement === "miss" ? fail(state.score) : succeed(state.score, judgement);
  let next: RunState = { ...state, lane, score };
  const events: RunEvent[] = [{ type: "press", action, lane, judgement }];
  if (next.mode === "battle" && next.battle && judgement !== "miss") {
    const result = hitEnemy(next.battle, judgement);
    next = { ...next, battle: result.battle };
    events.push({ type: "hit", damage: result.damage, judgement, enemyHp: result.battle.enemyHp });
    if (result.enraged) events.push({ type: "enrage" });
    if (result.defeated) next = win(next, events, context);
  }
  return { state: next, events };
}

/** A beat with no press: the combo is gone. */
function skipped(state: RunState, pressed: boolean, events: RunEvent[]): RunState {
  if (pressed) return state;
  events.push({ type: "skip" });
  return { ...state, score: fail(state.score) };
}

/**
 * One step of running: the player crosses a row and meets what is in their lane. `cell` is that cell; `enemy` is the
 * enemy to fight if it holds one (the caller picks it with `pickEnemy`). `pressed` says whether the beat had a press.
 * `gate` says the enemy fills the whole row (generator.ts `isGate`).
 */
export function stepRunning(state: RunState, cell: Cell, enemy: EnemyDef | null, pressed = true, gate = false): Step {
  if (state.mode !== "run") return unchanged(state);
  if (state.countIn > 0) {
    const countIn = state.countIn - 1;
    return { state: { ...state, countIn }, events: [{ type: "count-in", remaining: countIn }] };
  }
  const events: RunEvent[] = [];
  let next: RunState = skipped({ ...state, row: state.row + 1, score: award(state.score, "row") }, pressed, events);
  if (cell === "c") {
    next = { ...next, coins: next.coins + 1, score: award(next.score, "coin") };
    events.push({ type: "coin" });
  } else if (cell === "h") {
    next = { ...next, hp: Math.min(next.maxHp, next.hp + HEART_HEAL) };
    events.push({ type: "heart" });
  } else if (cell === "s") {
    next = hurt(next, SPIKE_DAMAGE, "spikes", events);
  } else if (cell === "o") {
    next = hurt(next, POISON_DAMAGE, "poison", events);
  } else if (cell === "e" && enemy) {
    next = { ...next, mode: "battle", battle: gate ? { ...startBattle(enemy), gate: true } : startBattle(enemy) };
    events.push(gate ? { type: "battle-start", enemy, gate: true } : { type: "battle-start", enemy });
  }
  return { state: next, events };
}

/** One step of a fight: the strikes due now land, and the enemy announces its next one. */
export function stepFighting(state: RunState, pressed = true): Step {
  if (state.mode !== "battle" || !state.battle) return unchanged(state);
  const events: RunEvent[] = [];
  let next = skipped(state, pressed, events);
  const result = stepBattle(state.battle, state.lane);
  next = { ...next, battle: result.battle };
  for (const strike of result.landed) events.push({ type: "strike", lanes: strike.lanes, hit: strike.hit });
  if (result.playerDamage > 0) next = hurt(next, result.playerDamage, "enemy", events);
  if (next.mode !== "over" && result.announced) events.push({ type: "telegraph", lanes: result.announced.lanes });
  return { state: next, events };
}

/**
 * The end of a playable beat in the strict game (the controller leaves it out with Relaxed timing, and in the
 * tutorial's training room). `kept`: the beat had a press on it. MISS_STREAK beats in a row without one cost
 * MISS_DAMAGE, and so do the next MISS_STREAK, so standing there is no way through the dungeon. A press on the beat
 * starts the count over.
 */
export function endBeat(state: RunState, kept: boolean): Step {
  if (state.mode === "over") return unchanged(state);
  if (kept) return state.missed === 0 ? unchanged(state) : { state: { ...state, missed: 0 }, events: [] };
  const missed = state.missed + 1;
  if (missed < MISS_STREAK) return { state: { ...state, missed }, events: [] };
  const events: RunEvent[] = [];
  return { state: hurt({ ...state, missed: 0 }, MISS_DAMAGE, "tempo", events), events };
}
