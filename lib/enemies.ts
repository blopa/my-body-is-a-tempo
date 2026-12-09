// The enemies of the game, read from content/enemies.json and checked. A fight happens in the three lanes:
// every beat the player presses hits the enemy, and the enemy slams lanes. A pattern is a string with one character per
// step; a strike is announced as soon as it is read and lands STRIKE_LEAD steps later (the red lanes on the screen).
//   .  nothing
//   0 1 2  that lane (left, middle, right)
//   p  the lane the player is in when the strike is announced: step out of it
//   s  both sides (stand in the middle)
//   l  left and middle (go right)
//   r  middle and right (go left)
import type { Lane } from "./lanes";
import { LANES } from "./lanes";

export type Token = "." | "0" | "1" | "2" | "p" | "s" | "l" | "r";
const TOKENS = ".012pslr";

/** Steps between a strike being announced and landing. */
export const STRIKE_LEAD = 2;

export type EnemyPhase = {
  /** The phase starts when the enemy's health falls to this fraction of its maximum or below. */
  fromHpFraction: number;
  /** Played one after the other, over and over. */
  cycles: string[];
};

export type EnemyDef = {
  id: string;
  sprite: string;
  boss: boolean;
  hp: number;
  /** Quarter hearts (run.ts HP_PER_HEART) of a strike that lands on the player. */
  damage: number;
  /** The first difficulty tier the enemy appears in. */
  tier: number;
  phases: EnemyPhase[];
};

/** The lanes a token slams, for a player standing in `lane` when it is announced. Never all three. */
export function strikeLanes(token: Token, lane: Lane): Lane[] {
  switch (token) {
    case "0":
    case "1":
    case "2":
      return [Number(token) as Lane];
    case "p":
      return [lane];
    case "s":
      return [0, 2];
    case "l":
      return [0, 1];
    case "r":
      return [1, 2];
    default:
      return [];
  }
}

/** The steps of a phase as one list that repeats. */
export const flatten = (phase: EnemyPhase): Token[] => phase.cycles.join("").split("") as Token[];

const ALL_LANES: Lane[] = [0, 1, 2];
const neighbours = (lane: Lane): Lane[] => ALL_LANES.filter((other) => Math.abs(other - lane) <= 1);

/**
 * Whether a player who moves at most one lane per step can dodge every strike of the pattern forever, from any lane.
 * A strike read at step k (aimed at the lane of step k for `p`) lands at step k + STRIKE_LEAD. The states are the
 * lanes of the last STRIKE_LEAD steps; after enough steps for every state to have repeated, a surviving set means a
 * loop that can be kept up for ever.
 */
export function survivable(tokens: readonly Token[]): boolean {
  if (tokens.length === 0) return true;
  for (const start of ALL_LANES) {
    // Each state is the history of lanes, newest last, as a string.
    let states = new Set<string>([String(start)]);
    const limit = tokens.length * LANES ** STRIKE_LEAD * 2 + STRIKE_LEAD;
    for (let step = 1; step <= limit && states.size > 0; step++) {
      const next = new Set<string>();
      for (const state of states) {
        const history = [...state].map(Number) as Lane[];
        const current = history[history.length - 1];
        const readAt = step - STRIKE_LEAD;
        const banned = readAt >= 0 ? strikeLanes(tokens[readAt % tokens.length], history[history.length - 1 - (STRIKE_LEAD - 1)] ?? current) : [];
        for (const lane of neighbours(current)) {
          if (banned.includes(lane)) continue;
          next.add([...history, lane].slice(-STRIKE_LEAD).join(""));
        }
      }
      states = next;
    }
    if (states.size === 0) return false;
  }
  return true;
}

/** Every problem of the enemy list: a bad token, a pattern that never strikes or cannot be dodged, phases out of order. */
export function enemyProblems(enemies: readonly EnemyDef[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const enemy of enemies) {
    const where = `enemies.json "${enemy.id}"`;
    if (ids.has(enemy.id)) problems.push(`${where}: duplicate id`);
    ids.add(enemy.id);
    if (!(enemy.hp > 0)) problems.push(`${where}: hp must be above 0`);
    if (enemy.phases.length === 0) problems.push(`${where}: needs a phase`);
    if (enemy.phases[0] && enemy.phases[0].fromHpFraction !== 1) problems.push(`${where}: the first phase must start at 1`);
    enemy.phases.forEach((phase, i) => {
      if (i > 0 && !(phase.fromHpFraction < enemy.phases[i - 1].fromHpFraction)) problems.push(`${where}: phases must go down in fromHpFraction`);
      if (phase.cycles.length === 0) problems.push(`${where}: phase ${i} has no cycles`);
      let valid = true;
      for (const cycle of phase.cycles) {
        if (cycle === "" || [...cycle].some((c) => !TOKENS.includes(c))) {
          problems.push(`${where}: bad cycle "${cycle}"`);
          valid = false;
        } else if (![...cycle].some((c) => c !== ".")) problems.push(`${where}: cycle "${cycle}" never strikes`);
      }
      if (valid && phase.cycles.length > 0 && !survivable(flatten(phase))) problems.push(`${where}: phase ${i} cannot be dodged`);
    });
  }
  return problems;
}

/** The index of the phase an enemy with `hp` left is in. */
export function phaseIndex(enemy: EnemyDef, hp: number): number {
  const fraction = hp / enemy.hp;
  let index = 0;
  enemy.phases.forEach((phase, i) => {
    if (fraction <= phase.fromHpFraction) index = i;
  });
  return index;
}
