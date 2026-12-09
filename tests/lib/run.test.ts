import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { startBattle } from "@/lib/combat";
import type { EnemyDef } from "@/lib/enemies";
import { createRng } from "@/lib/rng";
import {
  BOSS_EVERY,
  COUNT_IN_STEPS,
  HEART_HEAL,
  HP_PER_HEART,
  MISS_DAMAGE,
  MISS_STREAK,
  POISON_DAMAGE,
  SPIKE_DAMAGE,
  START_HP,
  type FightContext,
  type RunState,
  applyPress,
  bossDue,
  endBeat,
  newRun,
  pickEnemy,
  stepFighting,
  stepRunning,
} from "@/lib/run";

const enemies = JSON.parse(readFileSync(path.join(process.cwd(), "content", "enemies.json"), "utf8")) as EnemyDef[];
const slime = enemies.find((e) => e.id === "slime") as EnemyDef;
const boss = enemies.find((e) => e.id === "giant-slime") as EnemyDef;
const striker: EnemyDef = { ...slime, id: "striker", phases: [{ fromHpFraction: 1, cycles: ["1"] }] };

const ready = (patch: Partial<RunState> = {}): RunState => ({ ...newRun(), countIn: 0, ...patch });
const context = (found: string[] = []): FightContext => ({ rng: createRng(1), entries: [{ id: "a", major: false }, { id: "b", major: true }], foundBefore: found });
const combo = (n: number) => ({ points: 0, combo: n, bestCombo: n, perfects: 0 });

describe("count-in", () => {
  it("a new run waits a bar before anything moves, and ignores presses meanwhile", () => {
    let state = newRun();
    expect(applyPress(state, "left", "perfect", context()).state).toBe(state);
    for (let i = COUNT_IN_STEPS - 1; i >= 0; i--) {
      const step = stepRunning(state, "s", null, false);
      expect(step.events).toEqual([{ type: "count-in", remaining: i }]);
      expect(step.state.row).toBe(0);
      state = step.state;
    }
    expect(stepRunning(state, ".", null).state.row).toBe(1);
  });
});

describe("pressing", () => {
  it("left and right move one lane at once, stay keeps the lane; on the beat grows the combo, off it breaks it", () => {
    const left = applyPress(ready(), "left", "perfect", context());
    expect(left.state.lane).toBe(0);
    expect(left.state.score.combo).toBe(1);
    expect(left.events).toEqual([{ type: "press", action: "left", lane: 0, judgement: "perfect" }]);
    const stay = applyPress(left.state, "stay", "good", context());
    expect(stay.state.lane).toBe(0);
    expect(stay.state.score.combo).toBe(2);
    const off = applyPress(stay.state, "right", "miss", context());
    expect(off.state.lane).toBe(1);
    expect(off.state.score.combo).toBe(0);
  });

  it("never leaves the track", () => {
    expect(applyPress(ready({ lane: 0 }), "left", "perfect", context()).state.lane).toBe(0);
    expect(applyPress(ready({ lane: 2 }), "right", "perfect", context()).state.lane).toBe(2);
  });
});

describe("running", () => {
  it("a beat with no press breaks the combo, a beat with one does not", () => {
    const kept = stepRunning(ready({ score: combo(5) }), ".", null, true);
    expect(kept.state.score.combo).toBe(5);
    expect(kept.events).toEqual([]);
    const skipped = stepRunning(ready({ score: combo(5) }), ".", null, false);
    expect(skipped.state.score.combo).toBe(0);
    expect(skipped.events).toEqual([{ type: "skip" }]);
    expect(skipped.state.row).toBe(1);
  });

  it("collects coins and hearts, heals only up to the maximum", () => {
    expect(stepRunning(ready(), "c", null).state.coins).toBe(1);
    expect(stepRunning(ready({ hp: 3 }), "h", null).state.hp).toBe(3 + HEART_HEAL);
    expect(stepRunning(ready({ hp: START_HP - 1 }), "h", null).state.hp).toBe(START_HP);
  });

  it("spikes and poison do damage and break the combo; zero health ends the run", () => {
    const hit = stepRunning(ready({ score: combo(9) }), "s", null);
    expect(hit.state.hp).toBe(START_HP - SPIKE_DAMAGE);
    expect(hit.state.score.combo).toBe(0);
    expect(hit.events).toContainEqual({ type: "damage", amount: SPIKE_DAMAGE, source: "spikes" });
    const poisoned = stepRunning(ready({ score: combo(9) }), "o", null);
    expect(poisoned.state.hp).toBe(START_HP - POISON_DAMAGE);
    expect(poisoned.state.score.combo).toBe(0);
    expect(poisoned.events).toContainEqual({ type: "damage", amount: POISON_DAMAGE, source: "poison" });
    const dead = stepRunning(ready({ hp: POISON_DAMAGE }), "o", null);
    expect(dead.state.mode).toBe("over");
    expect(dead.state.hp).toBe(0);
    expect(dead.events.map((e) => e.type)).toContain("game-over");
    expect(stepRunning(dead.state, ".", null).state).toBe(dead.state);
  });

  it("an enemy starts a fight at once, with no count-in: the buttons mean the same", () => {
    const step = stepRunning(ready(), "e", slime);
    expect(step.state.mode).toBe("battle");
    expect(step.state.battle?.enemy.id).toBe("slime");
    expect(step.state.countIn).toBe(0);
    expect(step.events).toContainEqual({ type: "battle-start", enemy: slime });
    expect(step.state.battle?.gate).toBeUndefined();
  });

  it("a gate monster says so when the fight starts, and remembers it for the fight", () => {
    const step = stepRunning(ready(), "e", slime, true, true);
    expect(step.events).toContainEqual({ type: "battle-start", enemy: slime, gate: true });
    expect(step.state.battle?.gate).toBe(true);
  });
});

describe("health", () => {
  it("is counted in quarter hearts: four hearts, and a trap, a poison or a heart is a whole one", () => {
    expect(START_HP).toBe(4 * HP_PER_HEART);
    expect([SPIKE_DAMAGE, POISON_DAMAGE, HEART_HEAL]).toEqual([HP_PER_HEART, HP_PER_HEART, HP_PER_HEART]);
    for (const enemy of enemies) expect(enemy.damage % HP_PER_HEART, enemy.id).toBe(0);
  });
});

describe("beats let go by (endBeat)", () => {
  const miss = (state: RunState, beats: number) => {
    const events = [];
    for (let i = 0; i < beats; i++) {
      const step = endBeat(state, false);
      state = step.state;
      events.push(...step.events);
    }
    return { state, events };
  };

  it("cost a quarter of a heart on the fourth in a row, and on every fourth after it", () => {
    const three = miss(ready(), MISS_STREAK - 1);
    expect(three.events).toEqual([]);
    expect(three.state).toMatchObject({ hp: START_HP, missed: MISS_STREAK - 1 });
    const four = miss(three.state, 1);
    expect(four.events).toEqual([{ type: "damage", amount: MISS_DAMAGE, source: "tempo" }]);
    expect(four.state).toMatchObject({ hp: START_HP - MISS_DAMAGE, missed: 0 });
    expect(MISS_DAMAGE * HP_PER_HEART).toBe(HP_PER_HEART);
    const eight = miss(four.state, MISS_STREAK);
    expect(eight.state.hp).toBe(START_HP - 2 * MISS_DAMAGE);
  });

  it("a beat kept starts the count over", () => {
    const three = miss(ready(), MISS_STREAK - 1).state;
    const kept = endBeat(three, true);
    expect(kept).toEqual({ state: { ...three, missed: 0 }, events: [] });
    expect(miss(kept.state, MISS_STREAK - 1).events).toEqual([]);
    const fresh = ready();
    expect(endBeat(fresh, true).state).toBe(fresh);
  });

  it("can end the run, and does nothing once it is over", () => {
    const dead = miss(ready({ hp: MISS_DAMAGE }), MISS_STREAK);
    expect(dead.state).toMatchObject({ hp: 0, mode: "over" });
    expect(dead.events.map((e) => e.type)).toEqual(["damage", "game-over"]);
    expect(endBeat(dead.state, false).state).toBe(dead.state);
  });

  it("counts in a fight too, and breaks no combo that is not already broken", () => {
    const fighting = ready({ mode: "battle", battle: startBattle(slime), missed: MISS_STREAK - 1 });
    const step = endBeat(fighting, false);
    expect(step.state).toMatchObject({ mode: "battle", hp: START_HP - MISS_DAMAGE });
  });
});

describe("fighting", () => {
  const fight = (patch: Partial<RunState> = {}, enemy = slime) => ready({ mode: "battle", battle: startBattle(enemy), ...patch });

  it("every press on the beat hits, whichever button; a press off the beat does not", () => {
    for (const action of ["left", "stay", "right"] as const) {
      const step = applyPress(fight(), action, "perfect", context());
      expect(step.state.battle?.enemyHp).toBe(slime.hp - 2);
      expect(step.events).toContainEqual({ type: "hit", damage: 2, judgement: "perfect", enemyHp: slime.hp - 2 });
    }
    const off = applyPress(fight(), "stay", "miss", context());
    expect(off.state.battle?.enemyHp).toBe(slime.hp);
  });

  it("the enemy announces a strike, which lands two steps later on the lane it named", () => {
    let state = fight({ lane: 1 }, striker);
    const first = stepFighting(state);
    expect(first.events).toContainEqual({ type: "telegraph", lanes: [1] });
    state = stepFighting(first.state).state;
    const landing = stepFighting({ ...state, lane: 1 });
    expect(landing.events).toContainEqual({ type: "strike", lanes: [1], hit: true });
    expect(landing.state.hp).toBe(START_HP - striker.damage);
  });

  it("stepping out of the red lane dodges the strike", () => {
    let state = fight({ lane: 1 }, striker);
    state = stepFighting(state).state;
    state = stepFighting(state).state;
    const dodged = stepFighting({ ...state, lane: 0 });
    expect(dodged.events).toContainEqual({ type: "strike", lanes: [1], hit: false });
    expect(dodged.state.hp).toBe(START_HP);
  });

  it("a beat with no press in a fight breaks the combo too", () => {
    expect(stepFighting(fight({ score: combo(5) }), false).state.score.combo).toBe(0);
    expect(stepFighting(fight({ score: combo(5) }), true).state.score.combo).toBe(5);
  });

  it("the winning hit goes back to running at once, counts the enemy, and the first defeat finds a memory", () => {
    const state = fight({ battle: { ...startBattle(slime), enemyHp: 1 } });
    const step = applyPress(state, "stay", "good", context());
    expect(step.state).toMatchObject({ mode: "run", battle: null, enemies: 1, defeatsSinceBoss: 1, countIn: 0 });
    expect(step.events.map((e) => e.type)).toEqual(expect.arrayContaining(["press", "hit", "defeated", "discovery"]));
    expect(step.state.found).toHaveLength(1);
  });

  it("beating a gate monster always finds a memory, even late in a run", () => {
    // Twenty fights already won: a regular monster finds one only now and then, a gate every time.
    for (let seed = 0; seed < 30; seed++) {
      const state = fight({ enemies: 20, battle: { ...startBattle(slime), enemyHp: 1, gate: true } });
      const step = applyPress(state, "stay", "good", { ...context(), rng: createRng(seed) });
      expect(step.events.map((e) => e.type), `seed ${seed}`).toContain("discovery");
    }
  });

  it("does not find an entry already found, and finds nothing when all are", () => {
    const state = fight({ battle: { ...startBattle(slime), enemyHp: 1 } });
    const step = applyPress(state, "stay", "good", context(["a", "b"]));
    expect(step.events.map((e) => e.type)).not.toContain("discovery");
    expect(step.state.found).toEqual([]);
  });

  it("a boss entering its next phase says so", () => {
    const state = fight({ battle: { ...startBattle(boss), enemyHp: boss.hp / 2 + 1 } }, boss);
    expect(applyPress(state, "stay", "perfect", context()).events.map((e) => e.type)).toContain("enrage");
  });

  it("dying in a fight ends the run", () => {
    let state = fight({ hp: 2, lane: 1 }, striker);
    for (let i = 0; i < 3; i++) state = stepFighting(state).state;
    expect(state.mode).toBe("over");
  });
});

describe("bosses", () => {
  it("come due after enough regular fights, reset the count, and always give a major memory", () => {
    expect(bossDue(ready({ defeatsSinceBoss: BOSS_EVERY - 1 }))).toBe(false);
    expect(bossDue(ready({ defeatsSinceBoss: BOSS_EVERY }))).toBe(true);
    const state = ready({ mode: "battle", defeatsSinceBoss: BOSS_EVERY, enemies: 6, battle: { ...startBattle(boss), enemyHp: 1, phase: 1 } });
    const step = applyPress(state, "left", "perfect", context());
    expect(step.state).toMatchObject({ bosses: 1, defeatsSinceBoss: 0 });
    expect(step.state.found).toEqual(["b"]);
  });

  it("pickEnemy gives a boss only when asked, and only enemies of the tier or lower", () => {
    const rng = createRng(2);
    for (let i = 0; i < 50; i++) {
      expect(pickEnemy(enemies, 0, false, rng).boss).toBe(false);
      expect(pickEnemy(enemies, 0, false, rng).tier).toBe(0);
      expect(pickEnemy(enemies, 3, true, rng).boss).toBe(true);
    }
  });
});
