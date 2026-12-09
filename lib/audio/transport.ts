// The one music transport of the game. It owns the AudioContext, plays the track as a looping source and is the
// authority for time: songTime() is seconds since the song started, read off the audio clock (never summed from frame
// deltas), as heard: the time of the sound coming out of the speakers right now. Running and fighting both read it, and
// nothing about the music stops when the game changes mode.
//
// The screen and the input read the very same clock (`heardAt`), so a press on the beat the player sees is a press on
// the beat they hear. The output timestamp of the context already is "as heard": the output latency is taken off only
// when that timestamp is missing and the clock falls back to currentTime.
//
// If audio cannot run (no Web Audio, a failed fetch or decode) it falls back to a silent performance.now() clock with
// the track's hinted phase, and the game stays playable with the on-screen beat indicator.
import { type ClockPair, type Track, beatLength, eventToContextTime, fitLoop, loopPoints } from "../clock";
import { lowEnd, measurePhase } from "../phase";
import { type TrackDef, resolvePhase, toTrack } from "../tracks";
import { type SongClock, createSilentClock } from "./silent-clock";
import { SYNTH_NAMES, type SynthName, playSynth } from "./synth";

/** The effects that are files. */
export type SampleName = "move" | "accept" | "coin" | "hit" | "impact" | "slash" | "alert" | "secret" | "gameover";
export type SfxName = SampleName | SynthName;
export type SfxOptions = {
  /** Song time to play it at (scheduled to the sample, so it can land on a beat); now when left out or already past. */
  at?: number;
  /** Playback rate of a file, or semitones up for a synth sound. */
  pitch?: number;
  gain?: number;
};

export type Transport = {
  /** Fetches and decodes a track, measures its beat phase and fits its loop. Resolves with the clock's track. */
  load(def: TrackDef, url: string): Promise<Track>;
  /** Loads the sound effects that are files (best effort: a missing one is silent). */
  loadSfx(urls: Record<SampleName, string>): Promise<void>;
  /** Starts the loaded track from its beginning; call from a user gesture. */
  start(): Promise<void>;
  /** Seconds since start, as heard. 0 before start, and frozen while paused. */
  songTime(): number;
  /** The song time of an input event's `event.timeStamp`. */
  songTimeAt(eventTimeStamp: number): number;
  pause(): Promise<void>;
  resume(): Promise<void>;
  readonly paused: boolean;
  /** True when a track is decoded and will play; false when the silent fallback clock is in use. */
  readonly hasAudio: boolean;
  setMusicVolume(volume: number): void;
  setSfxVolume(volume: number): void;
  /** Softens the music (a low-pass sweep) in a fight, without stopping it. */
  muffle(on: boolean): void;
  sfx(name: SfxName, options?: SfxOptions): void;
  /**
   * The title screen's preview of the loaded track: fades in, plays about 15 s from a bar line in the song at a lower
   * volume, fades out, and repeats until turned off. It never plays over the song itself, and a browser that has not
   * had a tap yet starts it on the first one. `preview(false)` fades out at once.
   */
  preview(on: boolean): void;
  /** Called when the tab goes to the background and the transport paused itself. */
  onAutoPause(listener: () => void): () => void;
  destroy(): void;
};

const MUFFLED_HZ = 900;
/** Where the beat phase is measured from: past the intro, which may not have the kick on the beat yet. */
const MEASURE_FROM_SECONDS = 8;
const MEASURE_SECONDS = 30;
/** Beyond this, the output timestamp is not trusted (stale after a suspend, or broken) and currentTime is used. */
const STAMP_TOLERANCE = 0.1;
const OPEN_HZ = 20000;
/** The preview: one pass is this long (fades included), then a short silence, then it starts again. */
export const PREVIEW_SECONDS = 15;
export const PREVIEW_FADE_SECONDS = 1.5;
const PREVIEW_GAP_SECONDS = 1;
/**
 * Of the effects volume: the pack's samples are mastered much louder than the songs, so at the same slider value they
 * would bury the music. The slider still goes 0 to 1; this is where 1 lands.
 */
export const SFX_MIX = 0.35;
/** Of the music volume: a preview is a hint, not the song. */
const PREVIEW_LEVEL = 0.5;
/** Where in the song a preview starts, as a share of its length: past the intro, into the groove. */
const PREVIEW_FROM = 0.3;
const PREVIEW_STOP_SECONDS = 0.2;

export function createTransport(): Transport {
  const AudioContextClass: typeof AudioContext | undefined =
    typeof window === "undefined" ? undefined : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  let context: AudioContext | null = null;
  let musicGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let filter: BiquadFilterNode | null = null;
  let buffer: AudioBuffer | null = null;
  let source: AudioBufferSourceNode | null = null;
  let track: Track | null = null;
  let startedAt = 0;
  let musicVolume = 0.8;
  let sfxVolume = 0.8;
  let destroyed = false;
  const sfxBuffers = new Map<SampleName, AudioBuffer>();
  /** The last song time handed out while playing: the clock never runs backwards on screen. */
  let lastSongTime = 0;
  const silent = createSilentClock();
  let previewWanted = false;
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  let previewSource: AudioBufferSourceNode | null = null;
  let previewGain: GainNode | null = null;
  const autoPauseListeners = new Set<() => void>();

  const ensureContext = (): AudioContext | null => {
    if (context || !AudioContextClass) return context;
    try {
      context = new AudioContextClass({ latencyHint: "interactive" });
      filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = OPEN_HZ;
      musicGain = context.createGain();
      musicGain.gain.value = musicVolume;
      sfxGain = context.createGain();
      sfxGain.gain.value = sfxVolume * SFX_MIX;
      filter.connect(musicGain).connect(context.destination);
      sfxGain.connect(context.destination);
    } catch {
      context = null;
    }
    return context;
  };

  const latency = () => (context ? (context.outputLatency || 0) + (context.baseLatency || 0) : 0);

  /**
   * The context time of the sound heard at `performanceMs` (a performance.now() or event.timeStamp time). The output
   * timestamp pairs the sample at the speakers with the time it got there, so it needs no latency taken off. Without
   * one (or with a stale one), currentTime is the sample being rendered now, and the output latency is taken off it.
   */
  const heardAt = (performanceMs: number): number => {
    const ctx = context as AudioContext;
    const now = performance.now();
    const fallback = eventToContextTime(performanceMs, { contextTime: ctx.currentTime, performanceMs: now }, latency());
    const stamp = ctx.getOutputTimestamp?.();
    if (!stamp || !(stamp.contextTime && stamp.contextTime > 0) || !(stamp.performanceTime && stamp.performanceTime > 0)) return fallback;
    const pair: ClockPair = { contextTime: stamp.contextTime, performanceMs: stamp.performanceTime };
    const fromStamp = eventToContextTime(performanceMs, pair, 0);
    return Math.abs(fromStamp - fallback) <= STAMP_TOLERANCE ? fromStamp : fallback;
  };

  /** Where a preview starts: a bar line (by the measured phase) a way into the song. */
  const previewOffset = (): number => {
    if (!buffer || !track) return 0;
    const bar = (60 / track.bpm) * track.beatsPerBar;
    const latest = Math.max(0, buffer.duration - PREVIEW_SECONDS - 1);
    const target = Math.min(buffer.duration * PREVIEW_FROM, latest);
    const aligned = track.phase + Math.floor(Math.max(0, target - track.phase) / bar) * bar;
    return aligned <= latest ? aligned : 0;
  };

  /** Ends the pass in progress with a short fade (or at once), and the next one with it. */
  const stopPreview = () => {
    if (previewTimer !== null) clearTimeout(previewTimer);
    previewTimer = null;
    const ending = previewSource;
    const gain = previewGain;
    previewSource = null;
    previewGain = null;
    if (!ending || !gain || !context) return;
    try {
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + PREVIEW_STOP_SECONDS);
      ending.stop(now + PREVIEW_STOP_SECONDS + 0.02);
    } catch {
      // Already stopped.
    }
  };

  const playPreview = () => {
    previewTimer = null;
    const ctx = context;
    if (!previewWanted || !ctx || !buffer || source || destroyed) return;
    if (ctx.state !== "running" || (typeof document !== "undefined" && document.hidden)) return;
    const level = musicVolume * PREVIEW_LEVEL;
    if (level > 0) {
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(level, now + PREVIEW_FADE_SECONDS);
      gain.gain.setValueAtTime(level, now + PREVIEW_SECONDS - PREVIEW_FADE_SECONDS);
      gain.gain.linearRampToValueAtTime(0, now + PREVIEW_SECONDS);
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(gain).connect(ctx.destination);
      node.start(now, previewOffset(), PREVIEW_SECONDS);
      previewSource = node;
      previewGain = gain;
    }
    previewTimer = setTimeout(playPreview, (PREVIEW_SECONDS + PREVIEW_GAP_SECONDS) * 1000);
  };

  /** A browser keeps the audio context asleep until the page has been touched: the first tap or key wakes it. */
  const wakeOnGesture = () => {
    const wake = () => {
      window.removeEventListener("pointerdown", wake, true);
      window.removeEventListener("keydown", wake, true);
      if (!previewWanted || !context) return;
      void context.resume().then(() => {
        if (previewWanted && previewTimer === null && !previewSource) playPreview();
      }, () => {});
    };
    window.addEventListener("pointerdown", wake, true);
    window.addEventListener("keydown", wake, true);
  };

  const onVisibility = () => {
    if (typeof document === "undefined" || destroyed) return;
    if (document.hidden) stopPreview();
    else if (previewWanted && previewTimer === null) playPreview();
    if (document.hidden && !transport.paused && (source || silent.songTime() > 0)) {
      void transport.pause().then(() => {
        for (const listener of autoPauseListeners) listener();
      });
    }
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);

  const decode = async (url: string, ctx: AudioContext): Promise<AudioBuffer> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return ctx.decodeAudioData(await response.arrayBuffer());
  };

  const transport: Transport = {
    async load(def, url) {
      // The preview plays the buffer being replaced: it goes, and comes back on the new one.
      stopPreview();
      const hinted = toTrack(def, def.phaseHint);
      const ctx = ensureContext();
      if (!ctx) {
        track = hinted;
        return hinted;
      }
      try {
        buffer = await decode(url, ctx);
        // Measure where the beats are on the decoded audio: decoders differ in the silence they leave at the start. The
        // window starts a whole number of beats in, past the intro, so the phase it finds is the phase of the file.
        const beat = beatLength(def);
        const skipBeats = buffer.duration > MEASURE_FROM_SECONDS + 8 ? Math.round(MEASURE_FROM_SECONDS / beat) : 0;
        const from = Math.round(skipBeats * beat * buffer.sampleRate);
        const frames = Math.min(Math.floor(buffer.duration * buffer.sampleRate), from + Math.floor(MEASURE_SECONDS * buffer.sampleRate));
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer!.getChannelData(i).subarray(from, frames));
        const measured = measurePhase(lowEnd(channels, buffer.sampleRate), buffer.sampleRate, def.bpm) % beat;
        const phase = resolvePhase(def, measured);
        track = fitLoop(toTrack(def, phase), buffer.duration);
        if (previewWanted && ctx.state === "running") playPreview();
        return track;
      } catch {
        buffer = null;
        track = hinted;
        return hinted;
      }
    },

    async loadSfx(urls) {
      const ctx = ensureContext();
      if (!ctx) return;
      await Promise.all(
        (Object.entries(urls) as [SampleName, string][]).map(async ([name, url]) => {
          try {
            sfxBuffers.set(name, await decode(url, ctx));
          } catch {
            // A missing effect is silent.
          }
        }),
      );
    },

    async start() {
      if (!track) throw new Error("Load a track before starting");
      silent.start();
      previewWanted = false;
      stopPreview();
      if (!context || !buffer || !filter) return;
      try {
        await context.resume();
        source?.stop();
        source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const { start, end } = loopPoints(track);
        source.loopStart = start;
        source.loopEnd = end;
        source.connect(filter);
        // A short lead so the first beat is not eaten by the start-up of the source.
        startedAt = context.currentTime + 0.05;
        lastSongTime = 0;
        source.start(startedAt);
      } catch {
        source = null;
      }
    },

    songTime() {
      if (!(context && source)) return silent.songTime();
      // Frozen while suspended: the output timestamp would keep extrapolating.
      if (context.state !== "running") return lastSongTime;
      lastSongTime = Math.max(lastSongTime, heardAt(performance.now()) - startedAt, 0);
      return lastSongTime;
    },

    songTimeAt(eventTimeStamp) {
      if (context && source) return heardAt(eventTimeStamp) - startedAt;
      return silent.songTime() - (performance.now() - eventTimeStamp) / 1000;
    },

    async pause() {
      if (context && source) await context.suspend();
      silent.pause();
    },

    async resume() {
      if (context && source) await context.resume();
      silent.resume();
    },

    get paused() {
      return context && source ? context.state === "suspended" : silent.paused;
    },
    // True once a track is decoded: the sound can play, whether or not it has started yet.
    get hasAudio() {
      return context !== null && buffer !== null;
    },

    setMusicVolume(volume) {
      musicVolume = volume;
      if (musicGain) musicGain.gain.value = volume;
    },
    setSfxVolume(volume) {
      sfxVolume = volume;
      if (sfxGain) sfxGain.gain.value = volume * SFX_MIX;
    },

    muffle(on) {
      if (context && filter) filter.frequency.setTargetAtTime(on ? MUFFLED_HZ : OPEN_HZ, context.currentTime, 0.12);
    },

    sfx(name, options = {}) {
      if (!context || !sfxGain || context.state !== "running") return;
      // A sound for song time T is heard at T when it is scheduled at T + startedAt: the music's own mapping.
      const when = options.at !== undefined && source ? Math.max(context.currentTime, options.at + startedAt) : context.currentTime;
      if ((SYNTH_NAMES as readonly string[]).includes(name)) {
        playSynth(context, sfxGain, name as SynthName, when, { pitch: options.pitch, gain: options.gain });
        return;
      }
      const sound = sfxBuffers.get(name as SampleName);
      if (!sound) return;
      const node = context.createBufferSource();
      node.buffer = sound;
      if (options.pitch) node.playbackRate.value = options.pitch;
      let out: AudioNode = sfxGain;
      if (options.gain !== undefined) {
        const gain = context.createGain();
        gain.gain.value = options.gain;
        gain.connect(sfxGain);
        out = gain;
      }
      node.connect(out);
      node.start(when);
    },

    preview(on) {
      previewWanted = on;
      if (!on) {
        stopPreview();
        return;
      }
      if (previewTimer !== null || source || !context || !buffer) return;
      if (context.state === "running") {
        playPreview();
        return;
      }
      wakeOnGesture();
      void context.resume().then(() => {
        if (previewWanted && previewTimer === null && !previewSource) playPreview();
      }, () => {});
    },

    onAutoPause(listener) {
      autoPauseListeners.add(listener);
      return () => void autoPauseListeners.delete(listener);
    },

    destroy() {
      destroyed = true;
      previewWanted = false;
      stopPreview();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
      autoPauseListeners.clear();
      try {
        source?.stop();
      } catch {
        // Already stopped.
      }
      source = null;
      void context?.close();
      context = null;
    },
  };
  return transport;
}

export type { SongClock };
