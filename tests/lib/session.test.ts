import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createEmitter } from "@/lib/emitter";
import type { Transport } from "@/lib/audio/transport";
import { type Track, stepLength, timeOfStep } from "@/lib/clock";
import type { EnemyDef } from "@/lib/enemies";
import type { Hud, ResumeGameEvents, RunSummary } from "@/lib/events";
import type { Pattern } from "@/lib/generator";
import { countdownFor } from "@/lib/controller";
import { BIG_COMBO, type GameData, WARMUP_BEATS, comboPitch, createSession, trainingPatterns } from "@/lib/session";
import type { Lane } from "@/lib/lanes";
import { START_HP } from "@/lib/run";
import { createSaveStore } from "@/lib/save";
import type { TrackDef } from "@/lib/tracks";

const read = (name: string) => JSON.parse(readFileSync(path.join(process.cwd(), "content", name), "utf8"));
const tracks = read("tracks.json") as TrackDef[];
const track: Track = { bpm: 120, beatsPerBar: 4, stepEvery: 1, phase: 0.02, loopBeats: 192 };
/** A run started at song time 0 without a warm-up: the countdown takes the first steps, and this is the first to press. */
const FIRST = countdownFor(track).countIn;

const data: GameData = {
  tracks,
  enemies: read("enemies.json") as EnemyDef[],
  patterns: read("patterns.json") as Pattern[],
  entries: Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, major: i % 5 === 0 })),
  base: "/resume-game",
};

/** A transport whose clock the test moves by hand, and that remembers what it was asked to do. */
function fakeTransport(loaded: Track = track) {
  const calls: string[] = [];
  const sounds: { name: string; at?: number; pitch?: number; gain?: number }[] = [];
  let time = 0;
  let started = false;
  let paused = false;
  let frozenAt = 0;
  /** The ids of the tracks loaded, in the order the loads finished. */
  const loads: string[] = [];
  /** Milliseconds a load of this id takes (0 by default). */
  const loadDelays: Record<string, number> = {};
  const transport: Transport = {
    async load(def) {
      calls.push("load");
      if (loadDelays[def.id]) await new Promise((done) => setTimeout(done, loadDelays[def.id]));
      loads.push(def.id);
      return loaded;
    },
    async loadSfx() {
      calls.push("loadSfx");
    },
    async start() {
      calls.push("start");
      started = true;
      paused = false;
    },
    songTime: () => (!started ? 0 : paused ? frozenAt : time),
    songTimeAt: (stamp) => stamp / 1000,
    async pause() {
      frozenAt = time;
      paused = true;
      calls.push("pause");
    },
    async resume() {
      paused = false;
      calls.push("resume");
    },
    get paused() {
      return paused;
    },
    hasAudio: true,
    preview: (on) => void calls.push(`preview:${on}`),
    setMusicVolume() {},
    setSfxVolume() {},
    muffle: (on) => void calls.push(on ? "muffle" : "unmuffle"),
    sfx: (name, options) => {
      calls.push(`sfx:${name}`);
      sounds.push({ name, ...options });
    },
    onAutoPause: () => () => {},
    destroy() {},
  };
  return { transport, calls, sounds, loads, loadDelays, setTime: (t: number) => (time = t) };
}

function setup(seed = 12345, loaded: Track = track) {
  const fake = fakeTransport(loaded);
  const bus = createEmitter<ResumeGameEvents>();
  const huds: Hud[] = [];
  const phases: string[] = [];
  const overs: RunSummary[] = [];
  const discoveries: string[] = [];
  const fx: ResumeGameEvents["fx"][] = [];
  bus.on("fx", (f) => fx.push(f));
  bus.on("hud", (h) => huds.push(h));
  bus.on("phase", (p) => phases.push(p.phase));
  bus.on("over", (o) => overs.push(o));
  bus.on("discovery", (d) => discoveries.push(d.id));
  const storage = (() => {
    const map = new Map<string, string>();
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) } as Storage;
  })();
  const save = createSaveStore(() => storage);
  const session = createSession({ transport: fake.transport, data, save, bus, seed: () => seed });
  return { ...fake, session, bus, save, huds, phases, overs, discoveries, fx };
}

/** Runs frames, one per 16 ms, until the song time `until`. */
function play(s: ReturnType<typeof setup>, from: number, until: number) {
  for (let t = from; t < until; t += 0.016) {
    s.setTime(t);
    s.session.frame();
  }
}

describe("session", () => {
  it("prepares a track once and starts the song with the first run", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.prepare("extended");
    expect(s.calls.filter((c) => c === "load")).toHaveLength(1);
    await s.session.start("run");
    expect(s.calls).toContain("start");
    expect(s.phases).toEqual(["playing"]);
    expect(s.huds[0]).toMatchObject({ hp: START_HP, maxHp: START_HP, countIn: FIRST, mode: "run", lane: 1, warmup: null });
  });

  it("an idle run ends in game over, saves the run, and reports a new best", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    play(s, 0.1, 400);
    expect(s.overs).toHaveLength(1);
    expect(s.overs[0]).toMatchObject({ newBest: true });
    expect(s.overs[0].score).toBeGreaterThan(0);
    expect(s.save.read().totals.runs).toBe(1);
    expect(s.save.read().best.score).toBe(s.overs[0].score);
    expect(s.session.phase).toBe("over");
    expect(s.calls).toContain("sfx:gameover");
    // The coins of the run are banked for the shop, and the game over screen is told the new total.
    expect(s.save.read().wallet).toBe(s.overs[0].coins);
    expect(s.overs[0].wallet).toBe(s.save.read().wallet);
  });

  it("beats let go by cost a quarter of a heart with a quieter thud, and nothing with Relaxed timing", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    play(s, 0.1, 400);
    expect(s.fx).toContainEqual({ kind: "hurt", source: "tempo" });
    expect(s.sounds).toContainEqual({ name: "impact", gain: 0.5 });
    // A trap or a monster still lands with the full thud.
    expect(s.sounds.filter((sound) => sound.name === "impact").some((sound) => sound.gain === undefined)).toBe(true);

    const relaxed = setup();
    relaxed.save.update((data) => ({ ...data, settings: { ...data.settings, relaxed: true } }));
    await relaxed.session.prepare("extended");
    await relaxed.session.start("run");
    play(relaxed, 0.1, 400);
    expect(relaxed.overs).toHaveLength(1);
    expect(relaxed.fx.filter((f) => f.kind === "hurt").length).toBeGreaterThan(0);
    expect(relaxed.fx).not.toContainEqual({ kind: "hurt", source: "tempo" });
  });

  it("restarting after game over does not restart the music, and begins a fresh run", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    play(s, 0.1, 400);
    expect(s.session.phase).toBe("over");
    s.setTime(400);
    await s.session.start("run");
    expect(s.calls.filter((c) => c === "start")).toHaveLength(1);
    expect(s.session.phase).toBe("playing");
    expect(s.huds.at(-1)).toMatchObject({ hp: START_HP, mode: "run", countIn: FIRST });
  });

  it("a track picked after a game over is the one that plays: the music switches as soon as it is loaded", async () => {
    // Regression: the old song went on playing after a game over, whatever track was picked on the title screen.
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    play(s, 0.1, 400);
    s.session.toTitle();
    await s.session.prepare("drama");
    expect(s.loads).toEqual(["extended", "drama"]);
    expect(s.calls.filter((c) => c === "start")).toHaveLength(2);
    // Playing the same track again leaves the song alone.
    s.setTime(5);
    await s.session.start("run");
    expect(s.calls.filter((c) => c === "start")).toHaveLength(2);
  });

  it("a track picked before any music plays is only loaded, and the sound effects are loaded once", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.prepare("toe");
    expect(s.loads).toEqual(["extended", "toe"]);
    expect(s.calls).not.toContain("start");
    expect(s.calls.filter((c) => c === "loadSfx")).toHaveLength(1);
  });

  it("quick track changes load one after the other and end on the last one picked", async () => {
    const s = setup();
    s.loadDelays.toe = 30;
    await Promise.all([s.session.prepare("toe"), s.session.prepare("drama")]);
    expect(s.loads).toEqual(["toe", "drama"]);
    await s.session.prepare("drama");
    expect(s.loads).toEqual(["toe", "drama"]);
  });

  it("a failed load does not block the next one", async () => {
    const s = setup();
    const load = s.transport.load;
    s.transport.load = async () => {
      throw new Error("no network");
    };
    await expect(s.session.prepare("toe")).rejects.toThrow("no network");
    s.transport.load = load;
    await s.session.prepare("drama");
    expect(s.loads).toEqual(["drama"]);
  });

  it("pauses and resumes the transport, and draws nothing new while paused", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    play(s, 0.1, 10);
    await s.session.pause();
    expect(s.session.phase).toBe("paused");
    const row = s.session.frame()?.visualRow;
    s.setTime(50);
    expect(s.session.frame()?.visualRow).toBe(row);
    await s.session.resume();
    expect(s.calls).toEqual(expect.arrayContaining(["pause", "resume"]));
    expect(s.session.phase).toBe("playing");
  });

  it("ignores a press when nothing is playing", async () => {
    const s = setup();
    await s.session.prepare("extended");
    s.session.press("left", 1000);
    expect(s.huds).toEqual([]);
  });

  it("the tutorial is never lost, never saves, and never gives a memory away", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("tutorial");
    play(s, 0.1, 400);
    expect(s.overs).toEqual([]);
    expect(s.discoveries).toEqual([]);
    expect(s.save.read().totals.runs).toBe(0);
    expect(s.session.phase).toBe("playing");
  });

  it("saves a memory the moment it is found, before the run ends", async () => {
    // A player who only presses Stay dies on the first trap in the middle lane. Look for a seed whose first obstacle is a
    // monster in the middle lane, so the fight happens and is won on the beat.
    for (let seed = 0; seed < 800; seed++) {
      const s = setup(seed);
      await s.session.prepare("extended");
      await s.session.start("run");
      for (let step = 0; step < 120 && s.session.phase === "playing" && s.discoveries.length === 0; step++) {
        s.setTime(timeOfStep(step, track) - 0.01);
        s.session.frame();
        s.session.press("stay", timeOfStep(step, track) * 1000);
        s.setTime(timeOfStep(step, track) + 0.15);
        s.session.frame();
      }
      if (s.discoveries.length === 0) continue;
      expect(s.session.phase).toBe("playing");
      expect(s.save.read().found).toEqual(expect.arrayContaining(s.discoveries));
      expect(s.save.read().totals.runs).toBe(0);
      return;
    }
    throw new Error("no seed found where an idle player wins a fight");
  });

  it("going back to the title leaves the music playing", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    s.session.toTitle();
    expect(s.session.phase).toBe("title");
    expect(s.session.frame()).toBeNull();
    expect(s.calls.filter((c) => c === "start")).toHaveLength(1);
  });

  it("schedules the countdown ticks (one per number, about a second apart) and the GO on the music's beats, ahead of time", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    play(s, 0, timeOfStep(FIRST + 1, track));
    const ticks = s.sounds.filter((sound) => sound.name === "tick");
    // 120 BPM: two beats a number, three numbers.
    expect(FIRST).toBe(6);
    expect(ticks.map((tick) => tick.at)).toEqual([0, 2, 4].map((step) => timeOfStep(step, track)));
    expect(s.sounds.find((sound) => sound.name === "go")?.at).toBe(timeOfStep(FIRST, track));
    expect(s.fx).toContainEqual({ kind: "go" });
  });

  it("a perfect press dings higher as the combo grows, and a new multiplier is celebrated", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    for (let step = FIRST; step < FIRST + BIG_COMBO + 1; step++) {
      play(s, timeOfStep(step, track) - 0.2, timeOfStep(step, track) - 0.01);
      s.session.press("stay", timeOfStep(step, track) * 1000);
    }
    const dings = s.sounds.filter((sound) => sound.name === "perfect");
    expect(dings.length).toBeGreaterThanOrEqual(BIG_COMBO);
    expect(dings.at(-1)?.pitch).toBeGreaterThan(dings[0].pitch ?? 0);
    expect(comboPitch(0)).toBe(0);
    expect(s.fx).toContainEqual({ kind: "multiplier", multiplier: 2 });
    expect(s.sounds.some((sound) => sound.name === "levelup")).toBe(true);
  });

  it("the ding climbs an octave at most, a step every four in the combo, so it never goes shrill", () => {
    const pitches = Array.from({ length: 200 }, (_, combo) => comboPitch(combo));
    expect(pitches).toEqual([...pitches].sort((a, b) => a - b));
    expect(Math.max(...pitches)).toBe(12);
    expect(comboPitch(20)).toBe(12);
    expect(comboPitch(3)).toBe(0);
    expect(comboPitch(4)).toBeGreaterThan(0);
  });

  it("a long combo lost has its own falling sound, with its popup; a short one does not", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    for (let step = FIRST; step < FIRST + BIG_COMBO; step++) {
      play(s, timeOfStep(step, track) - 0.2, timeOfStep(step, track) - 0.01);
      s.session.press("stay", timeOfStep(step, track) * 1000);
    }
    expect(s.huds.at(-1)?.combo).toBe(BIG_COMBO);
    expect(s.sounds.some((sound) => sound.name === "lost")).toBe(false);
    // The next beat goes by without a press.
    play(s, timeOfStep(FIRST + BIG_COMBO, track) - 0.2, timeOfStep(FIRST + BIG_COMBO + 1, track) + 0.1);
    expect(s.fx).toContainEqual({ kind: "combo-break", combo: BIG_COMBO });
    expect(s.sounds.filter((sound) => sound.name === "lost")).toHaveLength(1);
  });

  it("in a fight a hit is the slash alone; the heavy hit sound is kept for the blow that beats the monster", async () => {
    const s = setup(3);
    await s.session.prepare("extended");
    await s.session.start("run");
    // A good player, like the browser tests' bot: on every beat, out of the traps and out of the lanes about to slam.
    const near = (lane: number) => [lane, lane - 1, lane + 1].filter((l): l is Lane => l >= 0 && l <= 2);
    for (let step = FIRST; step < FIRST + 120 && !s.fx.some((f) => f.kind === "defeated"); step++) {
      play(s, timeOfStep(step, track) - 0.2, timeOfStep(step, track) - 0.01);
      const view = s.session.frame();
      if (!view) break;
      let target: number = view.lane;
      if (view.mode === "battle") {
        const landing = new Set((view.battle?.strikes ?? []).filter((strike) => Math.round(view.stepExact + strike.beatsLeft) === step).flatMap((strike) => strike.lanes));
        target = near(view.lane).find((lane) => !landing.has(lane)) ?? view.lane;
      } else {
        const row = view.rows.find((r) => r.index === view.state.row + 1);
        target = near(view.lane).find((lane) => row !== undefined && !"so".includes(row.cells[lane])) ?? view.lane;
      }
      s.session.press(target < view.lane ? "left" : target > view.lane ? "right" : "stay", timeOfStep(step, track) * 1000);
    }
    const hits = s.fx.filter((f) => f.kind === "hit");
    const defeats = s.fx.filter((f) => f.kind === "defeated");
    expect(defeats.length).toBeGreaterThan(0);
    expect(hits.length).toBeGreaterThan(defeats.length);
    expect(s.sounds.filter((sound) => sound.name === "slash")).toHaveLength(hits.length);
    expect(s.sounds.filter((sound) => sound.name === "hit")).toHaveLength(defeats.length);
  });

  it("the tutorial becomes the real run down the training room's stairs: nothing restarts, it is saved as done, and then it counts", async () => {
    const s = setup(3);
    const stages: (string | null)[] = [];
    s.bus.on("tutorial", (event) => stages.push(event ? event.stage : null));
    await s.session.prepare("extended");
    await s.session.start("tutorial");
    const near = (lane: number) => [lane, lane - 1, lane + 1].filter((l): l is Lane => l >= 0 && l <= 2);
    let step = FIRST;
    for (; step < FIRST + 300 && !s.fx.some((f) => f.kind === "floor"); step++) {
      s.setTime(timeOfStep(step, track) - 0.01);
      const view = s.session.frame();
      if (!view) break;
      let target: number = view.lane;
      if (view.mode === "battle") {
        const landing = (beats: number) => new Set((view.battle?.strikes ?? []).filter((strike) => Math.round(strike.beatsLeft + 0.01) === beats).flatMap((strike) => strike.lanes));
        const now = landing(0);
        const next = landing(1);
        target = near(view.lane).find((lane) => !now.has(lane) && near(lane).some((m) => !next.has(m))) ?? view.lane;
      } else {
        const row = view.rows.find((r) => r.index === view.state.row);
        target = near(view.lane).find((lane) => row !== undefined && !"so".includes(row.cells[lane])) ?? view.lane;
      }
      s.session.press(target < view.lane ? "left" : target > view.lane ? "right" : "stay", timeOfStep(step, track) * 1000);
      s.setTime(timeOfStep(step, track) + 0.15);
      s.session.frame();
    }
    expect(s.fx.filter((f) => f.kind === "floor")).toEqual([{ kind: "floor", floor: 0 }]);
    expect(stages).toContain("done");
    expect(stages[stages.length - 1]).toBeNull();
    expect(s.save.read().tutorialDone).toBe(true);
    expect(s.sounds.filter((sound) => sound.name === "descend")).toHaveLength(1);
    // One countdown, at the start of the tutorial: none when the real run begins.
    expect(s.sounds.filter((sound) => sound.name === "go")).toHaveLength(1);
    expect(s.session.phase).toBe("playing");
    expect(s.discoveries).toEqual([]);
    // From here it is a real run: an idle player loses it, and it is saved like any other.
    play(s, timeOfStep(step, track), timeOfStep(step, track) + 200);
    expect(s.overs).toHaveLength(1);
    expect(s.save.read().totals.runs).toBe(1);
  });

  it("the training room's traps are the first tier's, without its monsters: the room's monster waits at its gate", () => {
    const room = trainingPatterns(data.patterns);
    expect(room.length).toBeGreaterThan(0);
    for (const pattern of room) {
      expect(pattern.minTier).toBe(0);
      expect(pattern.rows.join("")).not.toContain("e");
    }
    // Content with nothing calm in its first tier still makes a room.
    expect(trainingPatterns([{ id: "x", minTier: 0, rows: [".e."] }])).toHaveLength(1);
  });

  it("going down the stairs after a boss plays the stairs jingle and names the new floor, once", async () => {
    const s = setup(11);
    await s.session.prepare("extended");
    await s.session.start("run");
    // The perfect player of the controller's tests, in a session: on every beat, out of the traps and the red lanes.
    const near = (lane: number) => [lane, lane - 1, lane + 1].filter((l): l is Lane => l >= 0 && l <= 2);
    for (let step = FIRST; step < FIRST + 900 && !s.fx.some((f) => f.kind === "floor"); step++) {
      s.setTime(timeOfStep(step, track) - 0.01);
      const view = s.session.frame();
      if (!view || view.mode === "over") break;
      let target: number = view.lane;
      if (view.mode === "battle") {
        const landing = (beats: number) => new Set((view.battle?.strikes ?? []).filter((strike) => Math.round(strike.beatsLeft + 0.01) === beats).flatMap((strike) => strike.lanes));
        const now = landing(0);
        const next = landing(1);
        target = near(view.lane).find((lane) => !now.has(lane) && near(lane).some((m) => !next.has(m))) ?? view.lane;
      } else {
        const row = view.rows.find((r) => r.index === view.state.row);
        target = near(view.lane).find((lane) => row !== undefined && !"so".includes(row.cells[lane])) ?? view.lane;
      }
      s.session.press(target < view.lane ? "left" : target > view.lane ? "right" : "stay", timeOfStep(step, track) * 1000);
      s.setTime(timeOfStep(step, track) + 0.15);
      s.session.frame();
    }
    expect(s.fx.filter((f) => f.kind === "floor")).toEqual([{ kind: "floor", floor: 1 }]);
    expect(s.sounds.filter((sound) => sound.name === "descend")).toHaveLength(1);
    // The boss fell first.
    expect(s.fx.findIndex((f) => f.kind === "defeated" && f.boss)).toBeLessThan(s.fx.findIndex((f) => f.kind === "floor"));
  });

  it("a beat with no press is a miss, with a sound and a grade", async () => {
    const s = setup();
    const grades: string[] = [];
    s.bus.on("judgement", (j) => grades.push(j.kind));
    await s.session.prepare("extended");
    await s.session.start("run");
    play(s, 0.1, timeOfStep(FIRST + 1, track) + 0.2);
    expect(s.fx).toContainEqual({ kind: "skip" });
    expect(grades).toContain("miss");
    expect(s.sounds.some((sound) => sound.name === "miss")).toBe(true);
  });

  it("grades a press with the transport's event time", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run");
    // The first rows after the count-in are always empty ground: press on the second beat of the run, a safe moment.
    play(s, 0.1, timeOfStep(FIRST + 1, track) - 0.2);
    // The fake maps a timestamp in ms straight to song seconds.
    s.session.press("left", timeOfStep(FIRST + 1, track) * 1000);
    const hud = s.huds.at(-1);
    expect(hud?.combo).toBe(1);
    // The HUD says the lane, for the popups drawn over the player.
    expect(hud?.lane).toBe(0);
    expect(stepLength(track)).toBeCloseTo(0.5);
  });

  it("a warm-up first: presses are graded but count for nothing, a soft metronome keeps the beat, nothing moves", async () => {
    const s = setup();
    const grades: string[] = [];
    s.bus.on("judgement", (j) => grades.push(j.kind));
    await s.session.prepare("extended");
    await s.session.start("run", { warmup: true });
    expect(s.huds.at(-1)).toMatchObject({ warmup: { streak: 0, needed: WARMUP_BEATS } });
    // Standing there for a minute: no skips, no damage, no countdown.
    play(s, 0, 60);
    expect(s.fx.filter((f) => f.kind === "skip" || f.kind === "hurt" || f.kind === "go")).toEqual([]);
    expect(s.session.frame()?.state.row).toBe(0);
    expect(s.sounds.filter((sound) => sound.name === "tick").every((tick) => (tick.gain ?? 1) < 1)).toBe(true);
    const step = Math.ceil(60 / stepLength(track));
    for (let i = 0; i < 3; i++) {
      s.setTime(timeOfStep(step + i, track) - 0.01);
      s.session.frame();
      s.session.press("right", timeOfStep(step + i, track) * 1000);
    }
    expect(grades).toEqual(["perfect", "perfect", "perfect"]);
    expect(s.huds.at(-1)).toMatchObject({ combo: 0, score: 0, warmup: { streak: 3, needed: WARMUP_BEATS } });
    expect(s.session.frame()?.lane).toBe(1);
  });

  it("keeping the beat ends the warm-up, then the countdown runs and the run starts on a bar", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run", { warmup: true });
    for (let step = 1; step <= WARMUP_BEATS; step++) {
      play(s, timeOfStep(step, track) - 0.2, timeOfStep(step, track) - 0.01);
      s.session.press("stay", timeOfStep(step, track) * 1000);
    }
    expect(s.huds.at(-1)?.warmup).toBeNull();
    const view = s.session.frame();
    const first = Math.round((view?.stepExact ?? 0) + (view?.countdown ?? 0));
    expect(first % track.beatsPerBar).toBe(0);
    expect(first - WARMUP_BEATS).toBeGreaterThanOrEqual(FIRST);
    play(s, timeOfStep(WARMUP_BEATS, track), timeOfStep(first, track) + 0.05);
    expect(s.sounds.filter((sound) => sound.name === "tick" && (sound.gain ?? 1) === 1)).toHaveLength(3);
    expect(s.sounds.find((sound) => sound.name === "go")?.at).toBe(timeOfStep(first, track));
  });

  it("the warm-up can be skipped: the countdown starts at once", async () => {
    const s = setup();
    await s.session.prepare("extended");
    await s.session.start("run", { warmup: true });
    play(s, 0, 3);
    s.session.skipWarmup();
    expect(s.huds.at(-1)?.warmup).toBeNull();
    expect(s.session.frame()?.count?.label).toBe("ready");
  });

  it("in the tutorial, the warm-up is the lesson on the beat: steering comes right after it", async () => {
    const s = setup();
    const stages: (string | null)[] = [];
    s.bus.on("tutorial", (t) => stages.push(t ? t.stage : null));
    await s.session.prepare("extended");
    await s.session.start("tutorial", { warmup: true });
    play(s, 0, 2);
    s.session.skipWarmup();
    expect(stages).toEqual(["beat", "move"]);
  });
});

describe("session on a track with a groove", () => {
  it("the warm-up metronome ticks on the hits of the groove (DUM DUM, rest), not on an even beat", async () => {
    // Regression: Extended's warm-up ticked every beat (or every second), never on its second hit.
    const groove: Track = { bpm: 120, beatsPerBar: 4, stepEvery: 1, groove: { beats: 2, steps: [0, 0.75] }, phase: 0.98, loopBeats: 188 };
    const s = setup(12345, groove);
    await s.session.prepare("extended");
    await s.session.start("run", { warmup: true });
    play(s, 0, 5);
    const ticks = s.sounds.filter((sound) => sound.name === "tick").map((tick) => tick.at as number);
    // Every tick is on a hit: 0.98 s into each second, or 375 ms after it (0.355 s is the second hit before the first).
    expect(ticks.length).toBeGreaterThanOrEqual(9);
    for (const at of ticks) expect([0.355, 0.98]).toContainEqual(+(at % 1).toFixed(6));
    const gaps = ticks.slice(1).map((at, i) => +(at - ticks[i]).toFixed(6));
    expect(new Set(gaps)).toEqual(new Set([0.375, 0.625]));
  });
});
