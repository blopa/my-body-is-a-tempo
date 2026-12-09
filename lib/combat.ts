// One fight, in the three lanes. The rules fit in one line: every press on the beat hits the enemy, and the red lanes
// it announces must be empty when they land. The player keeps the same three buttons as in the dungeon (left, stay,
// right), so nothing changes meaning when a fight starts. This module decides what happened: nothing in it knows about
// time, sprites or the screen.
import { type EnemyDef, type Token, STRIKE_LEAD, flatten, phaseIndex, strikeLanes } from "./enemies";
import type { Lane } from "./lanes";

/** A strike that was announced: it lands on these lanes after `in` more steps (1 means the next step). */
export type Strike = { lanes: Lane[]; in: number };

export type Battle = {
  enemy: EnemyDef;
  enemyHp: number;
  /** Which step of the pattern comes next. */
  cursor: number;
  phase: number;
  /** The strikes on their way, oldest first. */
  strikes: Strike[];
  /** The monster filled the whole row (a gate): the player could not walk around it. */
  gate?: boolean;
};

/** Damage of a press on the enemy: a perfect one does 2, a good one 1. */
export const HIT_DAMAGE: Record<"perfect" | "good", number> = { perfect: 2, good: 1 };

export const startBattle = (enemy: EnemyDef): Battle => ({ enemy, enemyHp: enemy.hp, cursor: 0, phase: 0, strikes: [] });

/** The next tokens of the enemy's pattern. */
export function upcoming(battle: Battle, count = 4): Token[] {
  const tokens = flatten(battle.enemy.phases[battle.phase]);
  return Array.from({ length: count }, (_, i) => tokens[(battle.cursor + i) % tokens.length]);
}

export type HitResult = {
  battle: Battle;
  damage: number;
  defeated: boolean;
  /** The enemy went into a new phase: its pattern starts over and the strikes on their way are called off. */
  enraged: boolean;
};

/** A press on the beat lands a hit. */
export function hitEnemy(battle: Battle, judgement: "perfect" | "good"): HitResult {
  const damage = Math.min(HIT_DAMAGE[judgement], battle.enemyHp);
  const enemyHp = battle.enemyHp - damage;
  if (enemyHp <= 0) return { battle: { ...battle, enemyHp: 0, strikes: [] }, damage, defeated: true, enraged: false };
  const phase = phaseIndex(battle.enemy, enemyHp);
  if (phase !== battle.phase) return { battle: { ...battle, enemyHp, phase, cursor: 0, strikes: [] }, damage, defeated: false, enraged: true };
  return { battle: { ...battle, enemyHp }, damage, defeated: false, enraged: false };
}

export type StepResult = {
  battle: Battle;
  /** The strikes that landed this step, and whether the player was under one. */
  landed: { lanes: Lane[]; hit: boolean }[];
  /** Quarter hearts the player lost. */
  playerDamage: number;
  /** The strike the enemy announced this step, if any. */
  announced: Strike | null;
};

/**
 * One step of the fight, with the player standing in `lane` (after their press for this step, if any): the strikes due
 * now land, then the enemy reads the next token of its pattern and announces a strike, aimed at `lane` for `p`.
 */
export function stepBattle(battle: Battle, lane: Lane): StepResult {
  const moved = battle.strikes.map((strike) => ({ ...strike, in: strike.in - 1 }));
  const landed = moved.filter((strike) => strike.in <= 0).map((strike) => ({ lanes: strike.lanes, hit: strike.lanes.includes(lane) }));
  const strikes = moved.filter((strike) => strike.in > 0);
  const playerDamage = landed.some((strike) => strike.hit) ? battle.enemy.damage : 0;

  const tokens = flatten(battle.enemy.phases[battle.phase]);
  const token = tokens[battle.cursor % tokens.length];
  const lanes = strikeLanes(token, lane);
  const announced = lanes.length > 0 ? { lanes, in: STRIKE_LEAD } : null;
  if (announced) strikes.push(announced);
  return { battle: { ...battle, cursor: battle.cursor + 1, strikes }, landed, playerDamage, announced };
}
