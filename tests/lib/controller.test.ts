import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type Track, stepLength, timeOfStep } from "@/lib/clock";
import { type Controller, HOP, countOf, countdownAt, countdownFor, createController, hop } from "@/lib/controller";
import type { EnemyDef } from "@/lib/enemies";
import { LANDING, LANDING_ROW, type Pattern, type Row, TRAINING_LANDING, isHazard, solvable } from "@/lib/generator";
import type { Lane } from "@/lib/lanes";
import { type Action, HEART_HEAL, MISS_DAMAGE, MISS_STREAK, START_HP, type RunEvent, type RunState } from "@/lib/run";
import { trainingPatterns } from "@/lib/session";

const read = (name: string) => JSON.parse(readFileSync(path.join(process.cwd(), "content", name), "utf8"));
const patterns = read("patterns.json") as Pattern[];
const enemies = read("enemies.json") as EnemyDef[];
const entries = Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, major: i % 5 === 0 }));
const track: Track = { bpm: 120, beatsPerBar: 4, stepEvery: 1, phase: 0.02, loopBeats: 192 };

const make = (seed = 1, extra: Partial<Parameters<typeof createController>[0]> = {}) =>
  createController({ track, patterns, enemies, entries, foundBefore: [], seed, calibrationMs: 0, relaxed: false, ...extra });

/** Rows from the player's row on, with enemies treated as open ground: the bot fights what it meets. */
function ahead(controller: Controller, time: number, count = 10): Row[] {
  const view = controller.view(time, count + 4);
  const from = controller.state.row;
  return view.rows.filter((r) => r.index >= from && r.index < from + count).map((r) => r.cells.map((c) => (c === "e" ? "." : c)) as unknown as Row);
}

/** The lane to be in for the next row so that the rows after it can still be crossed: stay if possible, like a person would. */
function bestLane(rows: Row[], lane: Lane): Lane | null {
  const candidates = ([lane, lane - 1, lane + 1] as number[]).filter((l) => l >= 0 && l <= 2) as Lane[];
  return candidates.find((l) => !"so".includes(rows[0][l]) && solvable(rows.slice(1), [l])) ?? null;
}

const actionTo = (from: Lane, to: Lane): Action => (to < from ? "left" : to > from ? "right" : "stay");

/** In a fight: the lane out of the strikes landing on this beat, from which the next beat's strikes can be dodged too. */
function dodgeLane(controller: Controller, time: number): Lane {
  const view = controller.view(time - 0.001);
  const lane = controller.state.lane;
  const landing = (beats: number) => new Set((view.battle?.strikes ?? []).filter((s) => Math.round(s.beatsLeft) === beats).flatMap((s) => s.lanes));
  const now = landing(0);
  const next = landing(1);
  const near = (l: Lane) => ([l, l - 1, l + 1] as number[]).filter((x) => x >= 0 && x <= 2) as Lane[];
  return near(lane).find((l) => !now.has(l) && near(l).some((m) => !next.has(m))) ?? lane;
}

/**
 * A player with perfect timing and perfect sight: it presses exactly on every beat. Running, it steers around traps and
 * obstacles (and stays put otherwise); fighting, it steps out of the red lanes, and every press hits.
 */
function perfectBot(controller: Controller, steps: number, options: { press?: boolean; track?: Track } = {}) {
  const events: RunEvent[] = [];
  for (let step = 0; step < steps; step++) events.push(...perfectBot.step(controller, step, options));
  return events;
}

/** One beat of the perfect player. */
perfectBot.step = (controller: Controller, step: number, options: { press?: boolean; track?: Track } = {}) => {
  const events: RunEvent[] = [];
  const played = options.track ?? track;
  {
    const time = timeOfStep(step, played);
    events.push(...controller.update(time - 0.001));
    const state = controller.state;
    if (options.press !== false && state.countIn === 0 && step >= controller.firstStep) {
      if (state.mode === "run") {
        const rows = ahead(controller, time - 0.001);
        const target = rows.length > 1 ? bestLane(rows, state.lane) : null;
        events.push(...controller.press(actionTo(state.lane, target ?? state.lane), time).events);
      } else if (state.mode === "battle") {
        events.push(...controller.press(actionTo(state.lane, dodgeLane(controller, time)), time).events);
      }
    }
    events.push(...controller.update(time + stepLength(played) * 0.3));
  }
  return events;
};

describe("a run against the clock", () => {
  it("waits a bar, then crosses one row per step while running", () => {
    const controller = make();
    perfectBot(controller, 4);
    expect(controller.state.row).toBe(0);
    for (let step = 4; step < 40; step++) {
      const before = controller.state;
      perfectBot.step(controller, step);
      if (before.mode === "run" && controller.state.mode !== "over") expect(controller.state.row).toBe(before.row + 1);
    }
    expect(controller.state.row).toBeGreaterThan(10);
  });

  it("is the same for the same seed, and different for another", () => {
    const run = (seed: number) => {
      const c = make(seed);
      perfectBot(c, 200);
      return c.state;
    };
    expect(run(5)).toEqual(run(5));
    expect(run(5)).not.toEqual(run(6));
  });

  it("a perfect player survives a long run, fights and wins, beats a boss, and never drops the combo", () => {
    const controller = make(11);
    const events = perfectBot(controller, 900);
    const state = controller.state;
    expect(state.mode).not.toBe("over");
    expect(state.hp).toBe(state.maxHp);
    expect(state.enemies).toBeGreaterThan(5);
    expect(state.bosses).toBeGreaterThanOrEqual(1);
    expect(events.filter((e) => e.type === "skip")).toEqual([]);
    expect(state.score.bestCombo).toBe(state.score.combo);
    expect(state.score.perfects).toBeGreaterThan(800);
    expect(events.filter((e) => e.type === "defeated").length).toBe(state.enemies);
  });

  it("discovers memories without ever repeating one", () => {
    const controller = make(3);
    const events = perfectBot(controller, 1200);
    const found = events.filter((e) => e.type === "discovery").map((e) => (e as { id: string }).id);
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found).size).toBe(found.length);
  });

  it("does not rediscover what an earlier visit found", () => {
    const controller = make(3, { foundBefore: entries.slice(0, 39).map((e) => e.id) });
    const events = perfectBot(controller, 1200);
    const found = events.filter((e) => e.type === "discovery").map((e) => (e as { id: string }).id);
    expect(found.length).toBeLessThanOrEqual(1);
    for (const id of found) expect(id).toBe("e39");
  });

  it("an idle player skips every beat, is hurt by the hazards, and the run ends without a combo", () => {
    const controller = make(2);
    const events: RunEvent[] = [];
    for (let step = 0; step < 400 && controller.state.mode !== "over"; step++) events.push(...controller.update(timeOfStep(step, track) + 0.2));
    expect(controller.state.mode).toBe("over");
    expect(controller.state.hp).toBe(0);
    expect(controller.state.score.bestCombo).toBe(0);
    expect(events.filter((e) => e.type === "skip").length).toBeGreaterThan(0);
  });
});

describe("beats let go by", () => {
  /**
   * Plays beats from the start, pressing stay `offset(step)` seconds from each playable beat (null: no press), and
   * logs every event with its step. Stops at game over.
   */
  function play(controller: Controller, steps: number, offset: (beat: number) => number | null) {
    const log: { step: number; event: RunEvent }[] = [];
    for (let step = 0; step < steps && controller.state.mode !== "over"; step++) {
      const time = timeOfStep(step, track);
      const at = step >= controller.firstStep ? offset(step - controller.firstStep) : null;
      const events = at === null ? [] : controller.press("stay", time + at).events;
      events.push(...controller.update(time + 0.24));
      for (const event of events) log.push({ step, event });
    }
    return log;
  }
  const tempo = (log: { step: number; event: RunEvent }[]) =>
    log.filter(({ event }) => event.type === "damage" && event.source === "tempo").map(({ step, event }) => ({ step, amount: (event as { amount: number }).amount }));
  /** The steps of the 4th, 8th, ... beat in a row let go by, from the first playable one. */
  const every = (controller: Controller, count: number) => Array.from({ length: count }, (_, i) => ({ step: controller.firstStep + (i + 1) * MISS_STREAK - 1, amount: MISS_DAMAGE }));

  it("an idle player loses a quarter of a heart on every fourth beat, from the first one of the run", () => {
    const controller = make(2);
    const hits = tempo(play(controller, 400, () => null));
    expect(hits.length).toBeGreaterThan(2);
    expect(hits).toEqual(every(controller, hits.length));
  });

  it("three beats let go by in a row cost nothing, four do", () => {
    const three = make(2);
    const log = play(three, 80, (beat) => (beat % MISS_STREAK === MISS_STREAK - 1 ? 0 : null));
    // Kept going for a good number of rounds of three let go by and one kept, before a trap got it.
    expect(Math.max(...log.map((e) => e.step))).toBeGreaterThan(three.firstStep + 5 * MISS_STREAK);
    expect(tempo(log)).toEqual([]);
    const four = make(2);
    expect(tempo(play(four, 80, (beat) => (beat % (MISS_STREAK + 1) === MISS_STREAK ? 0 : null)))[0]).toEqual({ step: four.firstStep + MISS_STREAK - 1, amount: MISS_DAMAGE });
  });

  it("a press off the beat lets it go by too, and a late one for a beat already gone does not count it twice", () => {
    for (const offset of [-0.15, 0.15]) {
      const controller = make(2);
      const log = play(controller, 400, () => offset);
      expect(log.some(({ event }) => event.type === "press" && event.judgement === "miss"), `${offset}`).toBe(true);
      const hits = tempo(log);
      expect(hits.length, `${offset}`).toBeGreaterThan(2);
      expect(hits, `${offset}`).toEqual(every(controller, hits.length));
    }
  });

  it("cost nothing with Relaxed timing", () => {
    const controller = make(2, { relaxed: true });
    const log = play(controller, 400, () => null);
    expect(controller.state.mode).toBe("over");
    expect(log.filter(({ event }) => event.type === "skip").length).toBeGreaterThan(MISS_STREAK);
    expect(tempo(log)).toEqual([]);
  });

  it("cost nothing in the tutorial's training room, and count from the first row of the dungeon", () => {
    const controller = make(3, { training: { patterns: trainingPatterns(patterns), enemies: enemies.filter((e) => e.id === "slime") } });
    // Idle while running, so the training room's beats go by; fights well, so it gets down the stairs.
    const log: { step: number; event: RunEvent }[] = [];
    for (let step = 0; step < 400 && controller.state.mode !== "over" && tempo(log).length < 2; step++) {
      const time = timeOfStep(step, track);
      controller.update(time - 0.001);
      const events = step >= controller.firstStep && controller.state.mode === "battle" ? controller.press(actionTo(controller.state.lane, dodgeLane(controller, time)), time).events : [];
      events.push(...controller.update(time + stepLength(track) * 0.3));
      for (const event of events) log.push({ step, event });
    }
    const floor = log.find(({ event }) => event.type === "floor");
    expect(floor?.event).toMatchObject({ type: "floor", floor: 0, trained: true });
    expect(log.filter(({ step, event }) => event.type === "skip" && step < (floor?.step ?? 0)).length).toBeGreaterThan(MISS_STREAK);
    const hits = tempo(log);
    expect(hits[0]).toEqual({ step: (floor?.step ?? 0) + MISS_STREAK - 1, amount: MISS_DAMAGE });
  });
});

describe("the monster on the screen is the one that is fought", () => {
  it("is the same for a row before and when the player reaches it", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const controller = make(seed);
      let shown: string | null = null;
      // A function: TypeScript would narrow `controller.state.mode` from the loop condition.
      const mode = () => controller.state.mode;
      for (let step = 0; step < 300 && mode() !== "battle"; step++) {
        const time = timeOfStep(step, track);
        controller.update(time - 0.001);
        const state = controller.state;
        if (state.mode === "run" && step >= controller.firstStep) {
          const view = controller.view(time - 0.001, 12);
          const enemyRow = view.rows.find((r) => r.index === state.row && r.enemy);
          if (enemyRow && enemyRow.cells[state.lane] === "e") shown = enemyRow.enemy?.id ?? null;
          const target = bestLane(ahead(controller, time - 0.001, 12), state.lane);
          controller.press(actionTo(state.lane, target ?? state.lane), time);
        }
        controller.update(time + stepLength(track) * 0.3);
        if (mode() === "battle") {
          expect(shown).not.toBeNull();
          expect(controller.state.battle?.enemy.id).toBe(shown);
        }
      }
    }
  });

  it("a gate fills the row in the view, and walking into it is a gate fight that finds a memory", () => {
    for (const seed of [1, 2, 3]) {
      const controller = make(seed);
      const early = controller.view(timeOfStep(controller.firstStep, track), 40);
      const gate = early.rows.find((r) => r.gate);
      expect(gate, `seed ${seed}`).toBeDefined();
      expect(gate?.cells).toEqual(["e", "e", "e"]);
      expect(early.rows.filter((r) => r.enemy && !r.gate).every((r) => !r.cells.every((c) => c === "e"))).toBe(true);
      // Play until the gate fight is over: whatever lane the bot is in, it fights it, and it finds a memory.
      const events: RunEvent[] = [];
      const gateAt = () => events.findIndex((e) => e.type === "battle-start" && e.gate === true);
      for (let step = 0; step < 300 && !(gateAt() >= 0 && events.slice(gateAt()).some((e) => e.type === "defeated")); step++) events.push(...perfectBot.step(controller, step));
      expect(gateAt(), `seed ${seed}`).toBeGreaterThanOrEqual(0);
      const after = events.slice(gateAt()).map((e) => e.type);
      expect(after.indexOf("discovery"), `seed ${seed}`).toBeGreaterThan(after.indexOf("defeated"));
    }
  });

  it("only the first gate ahead can be a boss", () => {
    const controller = make(3);
    const view = controller.view(timeOfStep(2, track), 60);
    const withEnemy = view.rows.filter((r) => r.enemy);
    expect(withEnemy.length).toBeGreaterThan(1);
    expect(view.rows.filter((r) => r.gate).length).toBeGreaterThan(1);
    // No boss is due yet, so none shows up at all; and a boss is never anything but the first gate.
    expect(withEnemy.every((r) => r.enemy?.boss === false)).toBe(true);
  });

  // Regression: a due boss used to take the first enemy cell ahead, even a lone monster in one lane of a pattern. It then
  // showed up at random places (a 50 px sprite in one lane, nothing to fight) and even during a boss fight. Later the
  // first gate ahead turned into the boss on the screen as soon as one was due. Now the boss is picked when its gate is
  // made, so no row's monster ever changes while it is in sight.
  it("a boss only ever appears as a gate, never as a lone monster, and a monster never changes once it is in sight", () => {
    let bossGates = 0;
    for (const seed of [3, 11]) {
      const controller = make(seed);
      const seen = new Map<number, string>();
      for (let step = 0; step < 900; step++) {
        perfectBot.step(controller, step);
        const view = controller.view(timeOfStep(step, track) + 0.01, 30);
        const bosses = view.rows.filter((r) => r.enemy?.boss);
        for (const row of bosses) expect(row.gate, `seed ${seed} step ${step} row ${row.index}`).toBe(true);
        expect(bosses.length, `seed ${seed} step ${step}`).toBeLessThanOrEqual(1);
        // In a boss fight, the boss on the screen is the one being fought.
        if (controller.state.battle?.enemy.boss) for (const row of bosses) expect(row.index).toBe(view.foughtRow);
        for (const row of view.rows) {
          if (!row.enemy) continue;
          expect(seen.get(row.index) ?? row.enemy.id, `seed ${seed} step ${step} row ${row.index}`).toBe(row.enemy.id);
          seen.set(row.index, row.enemy.id);
        }
        bossGates += bosses.length;
      }
    }
    expect(bossGates).toBeGreaterThan(0);
  });
});

describe("floors", () => {
  it("the boss guards the stairs: a calm landing behind it, and the next floor in sight before the fight starts", () => {
    for (const seed of [3, 11, 21]) {
      const controller = make(seed);
      const mode = () => controller.state.mode;
      let shown: { gate: number; step: number } | null = null;
      let step = 0;
      for (; step < 900 && !controller.state.battle?.enemy.boss; step++) {
        perfectBot.step(controller, step);
        if (shown) continue;
        const view = controller.view(timeOfStep(step, track) + 0.01);
        const boss = view.rows.find((r) => r.enemy?.boss);
        if (boss) {
          shown = { gate: boss.index, step };
          // The stairs come with the boss: the rows after the landing are already the next floor.
          const after = view.rows.filter((r) => r.index > boss.index);
          for (const row of after.filter((r) => r.index <= boss.index + LANDING)) {
            expect(row.floor, `seed ${seed}`).toBe(0);
            expect(row.cells.some(isHazard), `seed ${seed}`).toBe(false);
          }
          for (const row of after.filter((r) => r.index > boss.index + LANDING)) expect(row.floor, `seed ${seed}`).toBe(1);
        }
      }
      expect(mode(), `seed ${seed}`).toBe("battle");
      expect(shown, `seed ${seed}`).not.toBeNull();
      expect(view(controller, step).foughtRow).toBe(shown?.gate);
    }
  });

  it("walking down the stairs after the boss says so once, on the beat of the first row of the next floor", () => {
    const controller = make(11);
    const events: { step: number; event: RunEvent }[] = [];
    for (let step = 0; step < 900; step++) for (const event of perfectBot.step(controller, step)) events.push({ step, event });
    const floors = events.filter((e) => e.event.type === "floor");
    const bossDown = events.filter((e) => e.event.type === "defeated" && e.event.boss);
    expect(bossDown.length).toBeGreaterThanOrEqual(1);
    expect(floors.map((e) => e.event)).toEqual(bossDown.slice(0, floors.length).map((_, i) => ({ type: "floor", floor: i + 1 })));
    // The blow that beats the boss already steps onto the landing (the dungeon moves again on that beat): LANDING beats
    // later, the stairs.
    expect(floors[0].step - bossDown[0].step).toBe(LANDING);
    // The player stands on the new floor from then on.
    expect(view(controller, 899).floor).toBe(floors.length);
  });

  it("a run without bosses (the tutorial's slime only) never leaves the first floor", () => {
    const controller = make(11, { enemies: enemies.filter((e) => e.id === "slime") });
    const events = perfectBot(controller, 600);
    expect(controller.state.enemies).toBeGreaterThan(6);
    expect(events.some((e) => e.type === "floor")).toBe(false);
    expect(view(controller, 599).rows.every((r) => r.floor === 0 && !r.enemy?.boss)).toBe(true);
  });
});

/** The view right after the beat of `step`. */
const view = (controller: Controller, step: number) => controller.view(timeOfStep(step, track) + 0.01);

describe("starting in the middle of a song", () => {
  it("begins on the next bar and does not play catch-up for the steps already gone", () => {
    const controller = make(1, { startTime: timeOfStep(100, track) + 0.1 });
    const events = controller.update(timeOfStep(100, track) + 0.2);
    expect(events).toEqual([]);
    expect(controller.state.countIn).toBe(4);
    // Step 100 is a bar line (100 is a multiple of 4), already passed: the first step is 104.
    controller.update(timeOfStep(104, track) + 0.2);
    expect(controller.state.countIn).toBe(3);
    expect(controller.update(timeOfStep(107, track) + 0.2).length).toBe(3);
    expect(controller.state.countIn).toBe(0);
    expect(controller.firstStep).toBe(108);
  });

  it("starts at step 0 for a song that has just begun", () => {
    const controller = make(1, { startTime: 0 });
    controller.update(timeOfStep(0, track) + 0.2);
    expect(controller.state.countIn).toBe(3);
    expect(controller.firstStep).toBe(4);
  });

  it("counts down to the first beat to press", () => {
    const controller = make(1, { startTime: 0 });
    expect(controller.view(timeOfStep(1, track)).countdown).toBeCloseTo(3, 6);
    expect(controller.view(timeOfStep(4, track)).countdown).toBeCloseTo(0, 6);
  });
});

describe("pressing", () => {
  it("moves at once and grades by the distance to the beat", () => {
    const controller = make();
    perfectBot(controller, 4, { press: false });
    const step = 5;
    controller.update(timeOfStep(step, track) - 0.05);
    const early = controller.press("left", timeOfStep(step, track) - 0.04);
    expect(early.judgement).toBe("perfect");
    expect(controller.state.lane).toBe(0);
    const off = controller.press("right", timeOfStep(step + 1, track) + 0.2);
    expect(off.judgement).toBe("miss");
    expect(controller.state.lane).toBe(1);
    expect(controller.state.score.combo).toBe(0);
  });

  it("stay keeps the lane and still counts as keeping the beat", () => {
    const controller = make();
    perfectBot(controller, 4, { press: false });
    const result = controller.press("stay", timeOfStep(4, track));
    expect(result.judgement).toBe("perfect");
    expect(controller.state.lane).toBe(1);
    expect(controller.state.score.combo).toBe(1);
  });

  it("takes one press per step: a double tap is ignored, not a miss", () => {
    const controller = make();
    perfectBot(controller, 4, { press: false });
    const time = timeOfStep(5, track);
    controller.update(time - 0.01);
    controller.press("left", time);
    const second = controller.press("right", time + 0.01);
    expect(second.judgement).toBeNull();
    expect(controller.state.lane).toBe(0);
  });

  it("grades presses during the count-in as practice, and they change nothing", () => {
    const controller = make();
    const result = controller.press("left", timeOfStep(1, track));
    const practice = (events: RunEvent[]) => events.filter((e) => e.type !== "count-in");
    expect(result.judgement).toBe("perfect");
    expect(practice(result.events)).toEqual([{ type: "practice", judgement: "perfect" }]);
    expect(controller.state.lane).toBe(1);
    expect(controller.state.score.combo).toBe(0);
    expect(practice(controller.press("right", timeOfStep(2, track) + 0.2).events)).toEqual([{ type: "practice", judgement: "miss" }]);
  });

  it("a press on the beat settles its step at once, so what it brings comes with the press", () => {
    const controller = make();
    perfectBot(controller, 4, { press: false });
    const result = controller.press("stay", timeOfStep(4, track));
    // The step was resolved by the press: the row was crossed then, not a grace window later.
    expect(controller.state.row).toBe(1);
    expect(result.events[0]).toMatchObject({ type: "press", judgement: "perfect" });
    expect(controller.update(timeOfStep(4, track) + 0.2)).toEqual([]);
  });

  it("a beat with no press is a skipped beat, settled once its late Good window is over", () => {
    const controller = make();
    perfectBot(controller, 4, { press: false });
    controller.press("stay", timeOfStep(4, track));
    expect(controller.update(timeOfStep(5, track) + 0.1)).toEqual([]);
    expect(controller.update(timeOfStep(5, track) + 0.13)).toContainEqual({ type: "skip" });
    expect(controller.state.score.combo).toBe(0);
  });

  it("a press a little after the beat still counts for that step's row (the grace)", () => {
    // Run with the bot until the next row has a trap or obstacle in the player's lane and a free lane beside it, then
    // dodge it 80 ms after the beat instead of on it.
    const controller = make(21);
    for (let step = 0; step < 300; step++) {
      const time = timeOfStep(step, track);
      controller.update(time - 0.001);
      const state = controller.state;
      if (state.mode === "run" && step >= controller.firstStep) {
        const rows = ahead(controller, time - 0.001);
        const target = bestLane(rows, state.lane);
        if (target !== null && target !== state.lane && "so".includes(rows[0][state.lane])) {
          const hp = state.hp;
          controller.update(time + 0.07);
          controller.press(actionTo(state.lane, target), time + 0.08);
          controller.update(time + 0.08 + stepLength(track) * 0.3);
          expect(controller.state.lane).toBe(target);
          expect(controller.state.hp).toBe(hp);
          return;
        }
        controller.press(actionTo(state.lane, target ?? state.lane), time);
      } else if (state.mode === "battle") {
        controller.press(actionTo(state.lane, dodgeLane(controller, time)), time);
      }
      controller.update(time + stepLength(track) * 0.3);
    }
    throw new Error("the run never met a hazard that needed a dodge");
  });
});

describe("fights against the clock", () => {
  it("shows each strike counting down to 0 on the beat it lands, and it lands on that beat", () => {
    const controller = make(11);
    for (let step = 0; step < 600; step++) {
      const time = timeOfStep(step, track);
      controller.update(time - 0.001);
      if (controller.state.mode === "run" && step >= controller.firstStep) {
        // Walk into the first monster ahead.
        const rows = controller.view(time - 0.001, 3).rows;
        const row = rows.find((r) => r.index === controller.state.row);
        const enemyLane = row?.cells.indexOf("e") ?? -1;
        const target = enemyLane >= 0 && Math.abs(enemyLane - controller.state.lane) <= 1 ? (enemyLane as Lane) : bestLane(ahead(controller, time - 0.001), controller.state.lane);
        controller.press(actionTo(controller.state.lane, target ?? controller.state.lane), time);
      }
      // Just after the beat, a strike announced on it has a little under two beats to go.
      const after = time + stepLength(track) * 0.3;
      controller.update(after);
      const view = controller.view(after);
      const strike = view.battle?.strikes.find((s) => s.beatsLeft > 1.5);
      if (strike) {
        const landsAt = Math.round(view.stepExact + strike.beatsLeft);
        expect(landsAt).toBe(step + 2);
        expect(controller.view(timeOfStep(landsAt, track)).battle?.strikes.some((s) => Math.abs(s.beatsLeft) < 1e-6)).toBe(true);
        // Stand under it on the beat: it lands with the press.
        const under = strike.lanes[0];
        let lane = controller.state.lane;
        for (let k = step + 1; k <= landsAt; k++) {
          controller.update(timeOfStep(k, track) - 0.001);
          const result = controller.press(actionTo(lane, (lane + Math.sign(under - lane)) as Lane), timeOfStep(k, track));
          lane = controller.state.lane;
          if (k === landsAt) expect(result.events).toContainEqual({ type: "strike", lanes: strike.lanes, hit: true });
        }
        return;
      }
    }
    throw new Error("no strike was ever announced");
  });
});

describe("view", () => {
  it("hops one row on every beat: quick right after the beat, still the rest of it, never backwards", () => {
    const controller = make(4);
    perfectBot(controller, 12);
    expect(controller.state.mode).toBe("run");
    const at = (fraction: number) => controller.view(timeOfStep(12 + fraction, track)).visualRow;
    expect(at(HOP) - at(0)).toBeCloseTo(1, 6);
    expect(at(0.9)).toBeCloseTo(at(HOP), 6);
    expect(hop(HOP / 2)).toBeGreaterThan(0.5);
    let last = -Infinity;
    for (let f = 0; f < 1; f += 0.02) {
      expect(at(f)).toBeGreaterThanOrEqual(last - 1e-9);
      last = at(f);
    }
  });

  it("tells the beat inside the bar and the fraction of the beat", () => {
    const controller = make();
    const view = controller.view(timeOfStep(5, track) + 0.25);
    expect(view.beatInBar).toBe(1);
    expect(view.beatFraction).toBeCloseTo(0.5, 5);
  });

  it("keeps only a window of rows in memory over a long run", () => {
    const controller = make(7);
    perfectBot(controller, 600);
    const view = controller.view(timeOfStep(600, track));
    expect(view.rows.length).toBeLessThan(20);
  });
});

describe("the warm-up", () => {
  const warm = (extra: Partial<Parameters<typeof createController>[0]> = {}) => make(1, { warmup: 4, countIn: 10, countPace: 2, ...extra });
  const pressOn = (controller: Controller, step: number, late = 0) => controller.press("stay", timeOfStep(step, track) + late);

  it("waits for the player as long as it takes: nothing moves, nothing is skipped, no first step yet", () => {
    const controller = warm();
    const events = controller.update(timeOfStep(500, track));
    expect(events).toEqual([]);
    expect(controller.state).toMatchObject({ row: 0, hp: START_HP, countIn: 10, mode: "run" });
    expect(controller.firstStep).toBe(Number.POSITIVE_INFINITY);
    const view = controller.view(timeOfStep(500, track));
    expect(view.warmup).toEqual({ streak: 0, needed: 4 });
    expect(view.count).toBeNull();
    expect(view.visualRow).toBe(-1);
  });

  it("ends after enough presses on the beat in a row, and the run begins on a bar after the whole countdown", () => {
    const controller = warm();
    const events: RunEvent[] = [];
    for (const step of [5, 6, 7, 8]) events.push(...pressOn(controller, step).events);
    expect(events.filter((e) => e.type === "practice")).toHaveLength(4);
    expect(events.at(-1)).toEqual({ type: "warmup-done" });
    expect(controller.warmup).toBeNull();
    // Ended on step 8: the countdown needs 10 steps, so the first bar line with room for it is 20.
    expect(controller.firstStep).toBe(20);
    expect(controller.view(timeOfStep(9, track)).count).toEqual({ label: "ready", progress: 0 });
    expect(controller.view(timeOfStep(10, track)).count).toEqual({ label: 5, progress: 0 });
    expect(controller.view(timeOfStep(19, track)).count).toEqual({ label: 1, progress: 0.5 });
    expect(controller.view(timeOfStep(20, track)).count?.label).toBe("go");
    // The count-in runs its 10 steps, then the run moves.
    controller.update(timeOfStep(19, track) + 0.2);
    expect(controller.state.countIn).toBe(0);
    pressOn(controller, 20);
    expect(controller.state.row).toBe(1);
    expect(controller.state.score.combo).toBe(1);
  });

  it("a press off the beat, or a beat let go by, starts the streak over", () => {
    const controller = warm();
    pressOn(controller, 1);
    pressOn(controller, 2);
    pressOn(controller, 3, 0.2);
    expect(controller.warmup?.streak).toBe(0);
    pressOn(controller, 4);
    pressOn(controller, 5);
    expect(controller.warmup?.streak).toBe(2);
    expect(controller.update(timeOfStep(6, track) + 0.2)).toEqual([{ type: "skip" }]);
    expect(controller.warmup?.streak).toBe(0);
    // Only once: the streak is already gone.
    expect(controller.update(timeOfStep(9, track) + 0.2)).toEqual([]);
    pressOn(controller, 10);
    expect(controller.warmup?.streak).toBe(1);
  });

  it("a press that skips a beat counts as the first of a new streak", () => {
    const controller = warm();
    pressOn(controller, 1);
    pressOn(controller, 2);
    // Step 3 gets no press: the press for step 4 starts the count over.
    pressOn(controller, 4);
    expect(controller.warmup?.streak).toBe(1);
  });

  it("can be skipped: the countdown starts from the next bar that leaves room for it", () => {
    const controller = warm();
    expect(controller.skipWarmup(timeOfStep(13, track) + 0.1)).toEqual([{ type: "warmup-done" }]);
    expect(controller.firstStep).toBe(24);
    expect(controller.skipWarmup(timeOfStep(14, track))).toEqual([]);
  });
});

describe("the countdown", () => {
  it("is three numbers of about a second, each a whole number of steps", () => {
    expect(countdownFor({ bpm: 120, stepEvery: 1 })).toEqual({ countIn: 6, countPace: 2 });
    expect(countdownFor({ bpm: 130, stepEvery: 1 })).toEqual({ countIn: 6, countPace: 2 });
    expect(countdownFor({ bpm: 90, stepEvery: 1 })).toEqual({ countIn: 6, countPace: 2 });
    expect(countdownFor({ bpm: 160, stepEvery: 2 })).toEqual({ countIn: 3, countPace: 1 });
    expect(countdownFor({ bpm: 60, stepEvery: 1 })).toEqual({ countIn: 3, countPace: 1 });
  });

  it("says READY before it starts, then the numbers, then GO for a moment", () => {
    expect(countdownAt(Number.POSITIVE_INFINITY, 6, 2)).toBeNull();
    expect(countdownAt(8, 6, 2)).toEqual({ label: "ready", progress: 0 });
    expect(countdownAt(6, 6, 2)).toEqual({ label: 3, progress: 0 });
    expect(countdownAt(5, 6, 2)).toEqual({ label: 3, progress: 0.5 });
    expect(countdownAt(4, 6, 2)).toEqual({ label: 2, progress: 0 });
    expect(countdownAt(0.5, 6, 2)).toEqual({ label: 1, progress: 0.75 });
    expect(countdownAt(0, 6, 2)).toEqual({ label: "go", progress: 0 });
    expect(countdownAt(-0.5, 6, 2)?.label).toBe("go");
    expect(countdownAt(-0.75, 6, 2)).toBeNull();
    expect(countdownAt(3, 4)).toEqual({ label: 3, progress: 0 });
  });
});

describe("what the player picks up", () => {
  it("is gone from the floor: a coin taken is not drawn again (regression)", () => {
    for (let seed = 1; seed < 50; seed++) {
      const controller = make(seed);
      for (let step = 0; step < 200 && controller.state.mode !== "over"; step++) {
        const events = perfectBot.step(controller, step);
        if (!events.some((e) => e.type === "coin" || e.type === "heart")) continue;
        // The row the player just crossed, in the lane they took it in.
        const row = controller.state.row - 1;
        const lane = controller.state.lane;
        const time = timeOfStep(step, track) + 0.3;
        expect(controller.view(time).rows.find((r) => r.index === row)?.cells[lane]).toBe(".");
        // Only that cell: the generator's row itself is untouched, the same row seen by a new run still has it.
        const fresh = make(seed);
        expect(fresh.view(0, row + 2).rows.find((r) => r.index === row)?.cells[lane]).toMatch(/[ch]/);
        return;
      }
    }
    throw new Error("no run picked anything up");
  });
});

describe("countOf", () => {
  it("is what the countdown shows on a frame, with the beat for READY's bounce", () => {
    expect(countOf({ count: { label: 3, progress: 0.4 }, mode: "run", beatFraction: 0.25 })).toEqual({ label: 3, progress: 0.4, beatFraction: 0.25 });
    expect(countOf({ count: { label: "ready", progress: 0 }, mode: "run", beatFraction: 0.5 })?.label).toBe("ready");
  });

  it("is nothing on the title screen, with no countdown, and once the run is over", () => {
    expect(countOf(null)).toBeNull();
    expect(countOf({ count: null, mode: "run", beatFraction: 0 })).toBeNull();
    expect(countOf({ count: { label: "go", progress: 0 }, mode: "over", beatFraction: 0 })).toBeNull();
  });
});

describe("a track with a groove (Extended: DUM DUM, rest)", () => {
  // 120 BPM, a step on the beat and one a dotted eighth later, every two beats: 0, 0.375, 1, 1.375 s... from the phase.
  const groove: Track = { bpm: 120, beatsPerBar: 4, stepEvery: 1, groove: { beats: 2, steps: [0, 0.75] }, phase: 0.98, loopBeats: 188 };
  const makeGroove = (seed = 1, extra: Partial<Parameters<typeof createController>[0]> = {}) => make(seed, { track: groove, ...extra });

  it("a perfect player pressing on both hits survives a long run, fights and wins, and never drops the combo", () => {
    const controller = makeGroove(3);
    const events = perfectBot(controller, 600, { track: groove });
    expect(events.filter((e) => e.type === "skip")).toEqual([]);
    expect(events.filter((e) => e.type === "press").every((e) => e.type === "press" && e.judgement === "perfect")).toBe(true);
    expect(events.some((e) => e.type === "defeated")).toBe(true);
    expect(controller.state.mode).not.toBe("over");
  });

  it("grades the second hit as a beat, and the old even beat between them as off it", () => {
    const controller = makeGroove();
    perfectBot(controller, 4, { press: false, track: groove });
    expect(controller.press("stay", timeOfStep(4, groove)).judgement).toBe("perfect");
    // Step 5 is 375 ms after step 4, not 500.
    expect(timeOfStep(5, groove) - timeOfStep(4, groove)).toBeCloseTo(0.375, 9);
    expect(controller.press("stay", timeOfStep(5, groove) + 0.02).judgement).toBe("perfect");
    // Where an even 120 BPM grid would put a beat (500 ms after step 6) is 125 ms after step 7: not even Good.
    expect(controller.press("stay", timeOfStep(6, groove) + 0.5).judgement).toBe("miss");
  });

  it("a step with no press is skipped once its Good window is over, in seconds, whatever its length", () => {
    const controller = makeGroove();
    perfectBot(controller, 4, { press: false, track: groove });
    controller.press("stay", timeOfStep(4, groove));
    // Step 5, the short one: still pressable 110 ms late, skipped after 120.
    expect(controller.update(timeOfStep(5, groove) + 0.11)).toEqual([]);
    expect(controller.update(timeOfStep(5, groove) + 0.13)).toContainEqual({ type: "skip" });
  });

  it("the beat bar spaces the coming steps by time, so it shows the rest", () => {
    const controller = makeGroove();
    const view = controller.view(timeOfStep(4, groove));
    // In average steps (0.5 s): 0, 0.75, 2, 2.75, two close, a gap, two close.
    expect(view.ahead.slice(0, 4).map((a) => a.step)).toEqual([4, 5, 6, 7]);
    [0, 0.75, 2, 2.75].forEach((expected, i) => expect(view.ahead[i].in).toBeCloseTo(expected, 9));
    // And the pulse follows the steps: the second hit is a pulse of its own.
    expect(controller.view(timeOfStep(5, groove) + 0.01).beatInBar).toBe(1);
  });

  it("an even track's beat bar is the step count, as before", () => {
    const view = make().view(timeOfStep(4, track) + 0.1);
    view.ahead.forEach((a) => expect(a.in).toBeCloseTo(a.step - view.stepExact, 9));
  });

  it("the warm-up keeps the groove: presses on both hits in a row end it", () => {
    const controller = makeGroove(1, { warmup: 4, countIn: 10, countPace: 2 });
    for (const step of [5, 6, 7, 8]) controller.press("stay", timeOfStep(step, groove));
    expect(controller.warmup).toBeNull();
  });

  it("counts down three numbers of one cycle (one second) each", () => {
    expect(countdownFor(groove)).toEqual({ countIn: 6, countPace: 2 });
  });
});

describe("the tutorial's training room", () => {
  const training = { patterns: trainingPatterns(patterns), enemies: enemies.filter((e) => e.id === "slime") };
  const tutorial = (seed = 3) => make(seed, { training });

  it("is floor -1: easy traps, then one gate with the training slime that guards the stairs, then a long landing", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const controller = tutorial(seed);
      const early = controller.view(timeOfStep(2, track), 60);
      expect(early.floor).toBe(-1);
      const room = early.rows.filter((r) => r.floor === -1);
      const gates = room.filter((r) => r.gate);
      expect(gates, `seed ${seed}`).toHaveLength(1);
      expect(gates[0].enemy?.id).toBe("slime");
      // The gate is the room's only monster: the fight lesson always comes, and always last.
      expect(room.filter((r) => r.enemy && !r.gate)).toEqual([]);
      const last = room[room.length - 1].index;
      expect(last - gates[0].index, `seed ${seed}`).toBe(TRAINING_LANDING);
      for (const row of room.filter((r) => r.index > gates[0].index)) expect(row.cells).toEqual(LANDING_ROW);
      expect(early.rows.find((r) => r.index === last + 1)?.floor).toBe(0);
    }
  });

  it("leads down to a dungeon laid out exactly like a run started from the title", () => {
    const after = tutorial(3).view(timeOfStep(2, track), 100);
    const start = after.rows.find((r) => r.floor === 0)?.index ?? -1;
    expect(start).toBeGreaterThan(0);
    const plain = make(3).view(timeOfStep(2, track), 60);
    for (const row of plain.rows.filter((r) => r.index < 50)) expect(after.rows.find((r) => r.index === row.index + start)?.cells, `row ${row.index}`).toEqual(row.cells);
  });

  it("walking down its stairs makes the run real without stopping anything: the next beat is the next row, the combo goes on", () => {
    const controller = tutorial(3);
    const events: { step: number; event: RunEvent }[] = [];
    let step = 0;
    for (; step < 300 && !events.some((e) => e.event.type === "floor"); step++) for (const event of perfectBot.step(controller, step)) events.push({ step, event });
    const floor = events.find((e) => e.event.type === "floor");
    const defeated = events.find((e) => e.event.type === "defeated");
    expect(floor?.event).toEqual({ type: "floor", floor: 0, trained: true, healed: 0 });
    // The training slime falls, the landing is walked, and the beat after it is the stairs.
    expect((floor?.step ?? 0) - (defeated?.step ?? 0)).toBe(TRAINING_LANDING);
    // The training fight is not one of the run's: no memory from it, and the boss counts its fights from here.
    expect(controller.state).toMatchObject({ enemies: 0, bosses: 0, defeatsSinceBoss: 0, found: [], hp: controller.state.maxHp, mode: "run" });
    // Nothing starts over: not the combo, not the score, and no countdown.
    expect(controller.state.score.combo).toBe(controller.state.score.bestCombo);
    expect(controller.state.score.combo).toBeGreaterThan(10);
    const row = controller.state.row;
    perfectBot.step(controller, step);
    expect(controller.state.row).toBe(row + 1);
    expect(controller.view(timeOfStep(step, track) + 0.2).floor).toBe(0);
  });

  it("gives back the hearts lost in training when the run becomes real", () => {
    let checked = 0;
    let healedSome = false;
    for (let seed = 1; seed < 60 && !(checked >= 3 && healedSome); seed++) {
      const controller = tutorial(seed);
      let before: RunState = controller.state;
      let floor: RunEvent | undefined;
      let heart = false;
      // A careless runner (it never steers, so it walks into the traps in its lane) who fights well.
      for (let step = 0; step < 300 && !floor && controller.state.mode !== "over"; step++) {
        const time = timeOfStep(step, track);
        controller.update(time - 0.001);
        before = controller.state;
        const events: RunEvent[] = [];
        if (step >= controller.firstStep) {
          const action = controller.state.mode === "battle" ? actionTo(controller.state.lane, dodgeLane(controller, time)) : "stay";
          events.push(...controller.press(action, time).events);
        }
        events.push(...controller.update(time + stepLength(track) * 0.3));
        floor = events.find((e) => e.type === "floor");
        heart = events.some((e) => e.type === "heart");
      }
      if (!floor || before.hp === before.maxHp) continue;
      checked++;
      // A heart on the stairs row heals first; the stairs give back the rest.
      const hp = Math.min(before.maxHp, before.hp + (heart ? HEART_HEAL : 0));
      expect(floor).toEqual({ type: "floor", floor: 0, trained: true, healed: before.maxHp - hp });
      expect(controller.state.hp).toBe(controller.state.maxHp);
      if (hp < before.maxHp) healedSome = true;
    }
    expect(checked).toBeGreaterThan(0);
    expect(healedSome).toBe(true);
  });

  it("without a training room there is no floor -1", () => {
    const view = make(3).view(timeOfStep(2, track), 60);
    expect(view.floor).toBe(0);
    expect(view.rows.every((r) => r.floor >= 0)).toBe(true);
  });
});
