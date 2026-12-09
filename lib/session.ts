// Everything about playing that is not drawing and not a screen: loading a track, starting a run against the song
// clock, grading presses, pausing and restarting while the music goes on, saving, and telling the screens.
// The Phaser scene calls `frame()` every animation frame and draws the view it returns; the screens call the rest.
import type { Emitter } from "./emitter";
import { type Track, offsetToNearestStep, stepPosition, timeOfStep } from "./clock";
import { type Controller, type View, countdownFor, createController } from "./controller";
import type { EnemyDef } from "./enemies";
import type { Pattern } from "./generator";
import { freshSeed } from "./rng";
import type { ResumeGameEvents, Hud, Phase, RunSummary } from "./events";
import { type Action, COUNT_IN_STEPS, type RunEvent, type RunState } from "./run";
import { type SaveStore, recordRun } from "./save";
import { multiplierFor } from "./scoring";
import type { SampleName, Transport } from "./audio/transport";
import type { TrackDef } from "./tracks";
import { type TutorialProgress, advanceTutorial, newTutorial } from "./tutorial";

export type GameData = {
  tracks: TrackDef[];
  enemies: EnemyDef[];
  patterns: Pattern[];
  /** The Career Log: only what discovery needs. */
  entries: { id: string; major: boolean }[];
  /** Where the audio files are served from. */
  base: string;
};

export type Session = {
  /** Loads a track's audio (and the sound effects, the first time). If music is already playing, the new track replaces it. */
  prepare(trackId: string): Promise<void>;
  /**
   * Starts a run (or the tutorial). With `warmup`, the player first keeps the beat for a few presses, standing still;
   * then a countdown of about three seconds, and the run begins on a bar line. Call from a user gesture.
   */
  start(kind: "run" | "tutorial", options?: { warmup?: boolean }): Promise<void>;
  /** Ends the warm-up now: the countdown starts. */
  skipWarmup(): void;
  /** Called by the scene every animation frame. Null when no run is on. */
  frame(): View | null;
  /** Makes sure the song is playing, for the timing calibration (a run starts it by itself). */
  startMusic(): Promise<void>;
  /** How far a tap was from the nearest beat, in milliseconds (late is positive), or null when no track is loaded. */
  tapOffset(timeStamp: number): number | null;
  /** A press of one of the three buttons. `timeStamp` is the DOM event's `timeStamp`. */
  press(action: Action, timeStamp: number): void;
  pause(hidden?: boolean): Promise<void>;
  resume(): Promise<void>;
  /** Goes back to the title screen: the music keeps playing. */
  toTitle(): void;
  readonly phase: Phase;
  readonly track: Track | null;
  readonly transport: Transport;
  destroy(): void;
};

const SFX_FILES: Record<SampleName, string> = {
  move: "move3",
  accept: "accept",
  coin: "coin",
  hit: "hit1",
  impact: "impact3",
  slash: "slash3",
  alert: "alert3",
  secret: "secret1",
  gameover: "gameover",
};

/**
 * Notes of a major pentatonic scale, in semitones: the ding of a perfect press climbs it as the combo grows, a step
 * every four, up to an octave (at a combo of 20). Higher than that the ding goes shrill over the music, at every beat.
 */
const SCALE = [0, 2, 4, 7, 9, 12];
export const comboPitch = (combo: number) => SCALE[Math.min(SCALE.length - 1, Math.floor(combo / 4))];
/** A combo this long, lost, gets its own sad sound. */
export const BIG_COMBO = 8;
/** How far ahead a sound that must land on a beat is scheduled, in seconds: more than a frame, less than a beat. */
const LOOKAHEAD = 0.1;
/** Beats in a row on the beat that end the warm-up. */
export const WARMUP_BEATS = 8;

/** The training room's patterns: the first tier's, without the monsters (the room's one monster is at its gate). */
export function trainingPatterns(patterns: readonly Pattern[]): Pattern[] {
  const first = patterns.filter((p) => p.minTier === 0);
  const calm = first.filter((p) => !p.rows.some((row) => row.includes("e")));
  return calm.length > 0 ? calm : first;
}

export type SessionOptions = {
  transport: Transport;
  data: GameData;
  save: SaveStore;
  bus: Emitter<ResumeGameEvents>;
  /** The seed of each new run: random by default, fixed in tests. */
  seed?: () => number;
};

export function createSession({ transport, data, save, bus, seed = freshSeed }: SessionOptions): Session {
  let track: Track | null = null;
  let loadedId: string | null = null;
  let controller: Controller | null = null;
  let tutorial: TutorialProgress | null = null;
  let phase: Phase = "title";
  let lastHud = "";
  let kind: "run" | "tutorial" = "run";
  /** The last step whose on-beat sounds were scheduled. */
  let lastCued = -1;
  let lastCombo = 0;
  let coinStreak = 0;

  const setPhase = (next: Phase, hidden?: boolean) => {
    phase = next;
    bus.emit("phase", { phase: next, hidden });
  };

  const hudOf = (state: RunState): Hud => ({
    warmup: controller?.warmup ?? null,
    hp: state.hp,
    maxHp: state.maxHp,
    score: state.score.points,
    combo: state.score.combo,
    multiplier: multiplierFor(state.score.combo),
    coins: state.coins,
    distance: state.row,
    mode: state.mode,
    lane: state.lane,
    countIn: state.countIn,
  });

  const emitHud = (state: RunState) => {
    const hud = hudOf(state);
    const key = JSON.stringify(hud);
    if (key === lastHud) return;
    lastHud = key;
    bus.emit("hud", hud);
  };

  /** The combo after a batch of events: a new multiplier is celebrated, a long combo lost is mourned. */
  const followCombo = (state: RunState) => {
    const combo = state.score.combo;
    if (multiplierFor(combo) > multiplierFor(lastCombo)) {
      transport.sfx("levelup", { pitch: (multiplierFor(combo) - 2) * 2 });
      bus.emit("fx", { kind: "multiplier", multiplier: multiplierFor(combo) });
    } else if (combo === 0 && lastCombo >= BIG_COMBO && state.mode !== "over") {
      transport.sfx("lost");
      bus.emit("fx", { kind: "combo-break", combo: lastCombo });
    }
    if (combo === 0) coinStreak = 0;
    lastCombo = combo;
  };

  const handle = (events: RunEvent[], state: RunState) => {
    for (const event of events) {
      if (tutorial) {
        const next = advanceTutorial(tutorial, event);
        if (next.stage !== tutorial.stage) bus.emit("tutorial", { stage: next.stage });
        tutorial = next;
      }
      switch (event.type) {
        case "practice":
          // Before the run: the same sounds and grades as a press, quieter, and no combo.
          if (event.judgement === "miss") transport.sfx("miss", { gain: 0.6 });
          else transport.sfx(event.judgement, { gain: 0.8 });
          bus.emit("fx", { kind: "press", judgement: event.judgement, action: "stay", lane: state.lane, combo: 0 });
          bus.emit("judgement", { kind: event.judgement, where: "run" });
          break;
        case "press": {
          const where = state.mode === "battle" ? "battle" : "run";
          if (event.judgement === "miss") transport.sfx("miss");
          else transport.sfx(event.judgement, { pitch: comboPitch(state.score.combo) });
          if (event.action !== "stay") transport.sfx("move", { gain: 0.5 });
          bus.emit("fx", { kind: "press", judgement: event.judgement, action: event.action, lane: event.lane, combo: state.score.combo });
          bus.emit("judgement", { kind: event.judgement, where });
          break;
        }
        case "skip":
          transport.sfx("miss", { gain: 0.45 });
          bus.emit("fx", { kind: "skip" });
          bus.emit("judgement", { kind: "miss", where: state.mode === "battle" ? "battle" : "run" });
          break;
        case "coin":
          coinStreak += 1;
          transport.sfx("coin", { pitch: Math.min(1.8, 1 + (coinStreak - 1) * 0.06) });
          bus.emit("fx", { kind: "coin", lane: state.lane, streak: coinStreak });
          break;
        case "heart":
          transport.sfx("accept");
          bus.emit("fx", { kind: "heart", lane: state.lane });
          break;
        case "damage":
          coinStreak = 0;
          // A quarter of a heart for beats let go by: the same thud, quieter than a hit.
          transport.sfx("impact", event.source === "tempo" ? { gain: 0.5 } : undefined);
          bus.emit("fx", { kind: "hurt", source: event.source });
          break;
        case "battle-start":
          transport.sfx("alert");
          bus.emit("fx", event.gate ? { kind: "battle-start", boss: event.enemy.boss, gate: true } : { kind: "battle-start", boss: event.enemy.boss });
          break;
        case "hit":
          // The ding of the press already says it was perfect: the slash, pitched up, is the hit. The heavy hit
          // sample is kept for the blow that beats the monster, so it means something when it plays.
          transport.sfx("slash", { pitch: event.judgement === "perfect" ? 1.15 : 0.9 });
          bus.emit("fx", { kind: "hit", perfect: event.judgement === "perfect", damage: event.damage });
          break;
        case "enrage":
          transport.sfx("alert", { pitch: 0.75 });
          bus.emit("fx", { kind: "enrage" });
          break;
        case "telegraph":
          transport.sfx("warn", { pitch: event.lanes.length > 1 ? 3 : 0 });
          bus.emit("fx", { kind: "telegraph", lanes: event.lanes });
          break;
        case "strike":
          if (!event.hit) transport.sfx("whoosh");
          bus.emit("fx", { kind: "strike", lanes: event.lanes, hit: event.hit });
          break;
        case "defeated":
          transport.sfx("slam", { gain: 0.8 });
          transport.sfx("hit");
          if (event.boss) transport.sfx("levelup", { pitch: 5 });
          bus.emit("fx", { kind: "defeated", boss: event.boss });
          break;
        case "floor":
          transport.sfx("descend");
          if (event.trained) graduate(state, event.healed ?? 0);
          bus.emit("fx", { kind: "floor", floor: event.floor });
          break;
        case "discovery":
          // The tutorial's training fight never gives a memory away.
          if (!tutorial) {
            transport.sfx("secret");
            // Saved at once, not at the end of the run: closing the tab mid-run keeps what was found.
            save.update((data) => ({ ...data, found: [...new Set([...data.found, event.id])] }));
            bus.emit("save", {});
            bus.emit("discovery", { id: event.id });
          }
          break;
        case "game-over":
          finish(state);
          break;
        default:
          break;
      }
    }
    if (events.length > 0) followCombo(state);
  };

  /**
   * Sounds that belong on a beat are scheduled a little before it, to the sample: a soft metronome through the warm-up,
   * a tick on each number of the countdown, and the slam of a strike, which lands on its beat whether or not the player
   * is under it. They follow the music's own beat grid.
   */
  const cue = (songTime: number, view: View) => {
    if (!track || !controller) return;
    const first = controller.firstStep;
    const { countIn, countPace } = controller;
    for (let step = lastCued + 1; timeOfStep(step, track) - songTime < LOOKAHEAD; step++) {
      lastCued = step;
      const at = timeOfStep(step, track);
      if (at < songTime - 0.02) continue;
      if (controller.warmup) transport.sfx("tick", { at, gain: 0.45, pitch: -12 });
      else if (step >= first - countIn && step < first && (first - step) % countPace === 0) transport.sfx("tick", { at });
      else if (step === first) {
        transport.sfx("go", { at });
        bus.emit("fx", { kind: "go" });
      }
      const lands = view.battle?.strikes.some((strike) => Math.round(view.stepExact + strike.beatsLeft) === step);
      if (lands) transport.sfx("slam", { at });
    }
  };

  /**
   * Down the training room's stairs: the tutorial is over and the same run goes on, for real. Nothing restarts: the
   * music, the beat and the combo carry on, and the coach's box gives way to the FLOOR 1 banner.
   */
  const graduate = (state: RunState, healed: number) => {
    kind = "run";
    tutorial = null;
    bus.emit("tutorial", null);
    save.update((data) => ({ ...data, tutorialDone: true }));
    bus.emit("save", {});
    if (healed > 0) bus.emit("fx", { kind: "heart", lane: state.lane });
  };

  const finish = (state: RunState) => {
    if (kind === "tutorial") return;
    transport.muffle(true);
    transport.sfx("gameover");
    const before = save.read();
    const after = save.update((data) =>
      recordRun(data, {
        score: state.score.points,
        distance: state.row,
        combo: state.score.bestCombo,
        coins: state.coins,
        enemies: state.enemies,
        bosses: state.bosses,
        perfects: state.score.perfects,
        found: state.found,
      }),
    );
    const summary: RunSummary = {
      score: state.score.points,
      distance: state.row,
      coins: state.coins,
      enemies: state.enemies,
      bosses: state.bosses,
      perfects: state.score.perfects,
      bestCombo: state.score.bestCombo,
      found: state.found,
      newBest: state.score.points > before.best.score,
      bestScore: after.best.score,
      wallet: after.wallet,
    };
    bus.emit("save", {});
    bus.emit("over", summary);
    setPhase("over");
  };

  /** A new run from `startTime`, with a warm-up or not, and the track's countdown unless told otherwise. */
  const makeController = (startTime: number, warmup: boolean, countdown?: { countIn: number; countPace: number }) => {
    if (!track) throw new Error("No track loaded");
    const settings = save.read().settings;
    controller = createController({
      track,
      patterns: data.patterns,
      enemies: data.enemies,
      // The tutorial is a training room in front of the dungeon: the easiest traps, and the training slime only at the
      // gate that guards its stairs, so the fight lesson always comes, and always last.
      ...(kind === "tutorial" ? { training: { patterns: trainingPatterns(data.patterns), enemies: data.enemies.filter((e) => e.id === "slime") } } : {}),
      entries: data.entries,
      foundBefore: save.read().found,
      seed: seed(),
      calibrationMs: settings.calibrationMs,
      relaxed: settings.relaxed,
      startTime,
      warmup: warmup ? WARMUP_BEATS : 0,
      ...(countdown ?? countdownFor(track)),
    });
    lastCued = Math.floor(stepPosition(startTime, track));
    lastCombo = 0;
    coinStreak = 0;
  };

  /**
   * Loads one track. When another track is already playing (the title screen keeps the music on after a run), the new
   * one starts at once: the transport's source would otherwise go on playing the old audio against the new beat grid.
   */
  const load = async (trackId: string) => {
    const def = data.tracks.find((t) => t.id === trackId) ?? data.tracks[0];
    if (loadedId === def.id && track) return;
    const playing = transport.songTime() > 0;
    track = await transport.load(def, `${data.base}/music/${def.file}`);
    loadedId = def.id;
    if (!sfxLoaded) {
      const urls = Object.fromEntries(Object.entries(SFX_FILES).map(([name, file]) => [name, `${data.base}/sfx/${file}.mp3`])) as Record<SampleName, string>;
      await transport.loadSfx(urls);
      sfxLoaded = true;
    }
    if (playing) await transport.start();
    bus.emit("ready", { audio: transport.hasAudio });
  };
  /** Loads run one after the other, so quick presses on the track arrows end on the last track picked. */
  let loading: Promise<void> = Promise.resolve();
  let sfxLoaded = false;

  const session: Session = {
    prepare(trackId) {
      const next = loading.then(() => load(trackId));
      loading = next.catch(() => undefined);
      return next;
    },

    async start(next, options = {}) {
      if (!track) throw new Error("Prepare a track before starting");
      kind = next;
      const settings = save.read().settings;
      transport.setMusicVolume(settings.music);
      transport.setSfxVolume(settings.sfx);
      transport.muffle(false);
      // The first start begins the song; later ones (restart, replay) leave it playing.
      if (transport.songTime() === 0 || transport.paused) await transport.start();
      makeController(transport.songTime(), options.warmup ?? false);
      tutorial = next === "tutorial" ? newTutorial() : null;
      bus.emit("tutorial", tutorial ? { stage: tutorial.stage } : null);
      lastHud = "";
      setPhase("playing");
      if (controller) emitHud(controller.state);
      transport.sfx("accept");
    },

    skipWarmup() {
      if (!controller || phase !== "playing") return;
      handle(controller.skipWarmup(transport.songTime()), controller.state);
      emitHud(controller.state);
    },

    async startMusic() {
      if (!track) throw new Error("Prepare a track before starting");
      if (transport.songTime() === 0) await transport.start();
      else if (transport.paused) await transport.resume();
    },

    tapOffset(timeStamp) {
      if (!track) return null;
      return offsetToNearestStep(transport.songTimeAt(timeStamp), track, 0).offsetMs;
    },

    frame() {
      if (!controller) return null;
      const time = transport.songTime();
      // Paused or over: nothing advances, but the scene still draws the last picture.
      if (phase !== "playing") return controller.view(time);
      const events = controller.update(time);
      handle(events, controller.state);
      // The tutorial cannot be lost: a fall restarts it where it was.
      if (kind === "tutorial" && controller.state.mode === "over") {
        // Back on its feet after a bar, not after a whole countdown.
        makeController(time, false, { countIn: COUNT_IN_STEPS, countPace: 1 });
        lastHud = "";
      }
      emitHud(controller.state);
      const view = controller.view(time);
      cue(time, view);
      return view;
    },

    press(action, timeStamp) {
      if (!controller || phase !== "playing") return;
      const result = controller.press(action, transport.songTimeAt(timeStamp));
      handle(result.events, controller.state);
      emitHud(controller.state);
    },

    async pause(hidden = false) {
      if (phase !== "playing") return;
      await transport.pause();
      setPhase("paused", hidden);
    },

    async resume() {
      if (phase !== "paused") return;
      await transport.resume();
      setPhase("playing");
    },

    toTitle() {
      controller = null;
      tutorial = null;
      transport.muffle(false);
      bus.emit("tutorial", null);
      if (transport.paused) void transport.resume();
      setPhase("title");
    },

    get phase() {
      return phase;
    },
    get track() {
      return track;
    },
    transport,

    destroy() {
      transport.destroy();
      controller = null;
    },
  };

  transport.onAutoPause(() => {
    if (phase === "playing") {
      // The transport already paused itself: only the phase and the pause menu are left to do.
      setPhase("paused", true);
    }
  });
  return session;
}
