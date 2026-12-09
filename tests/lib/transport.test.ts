import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SFX_MIX, createTransport } from "@/lib/audio/transport";
import type { TrackDef } from "@/lib/tracks";

const def: TrackDef = { id: "t", name: "T", file: "t.mp3", bpm: 120, beatsPerBar: 4, stepEvery: 1, phaseHint: 0, loopBars: 4, artist: "x" };

// A kick every half second starting at `offset` seconds, on a 44.1 kHz mono buffer of `seconds` seconds. An intro can
// put louder kicks somewhere else for its first `intro.seconds`.
function clickBuffer(offset: number, seconds: number, intro?: { offset: number; seconds: number }) {
  const sampleRate = 44100;
  const data = new Float32Array(Math.round(seconds * sampleRate));
  const kick = (t: number, gain: number) => {
    const start = Math.round(t * sampleRate);
    for (let i = 0; i < 1500 && start + i < data.length; i++) data[start + i] = gain * Math.sin((2 * Math.PI * 70 * i) / sampleRate) * (1 - i / 1500);
  };
  for (let t = intro ? intro.offset : offset; intro && t < intro.seconds; t += 0.5) kick(t, 4);
  for (let t = offset + (intro ? Math.ceil((intro.seconds - offset) / 0.5) * 0.5 : 0); t < seconds; t += 0.5) kick(t, 1);
  return { duration: seconds, sampleRate, numberOfChannels: 1, getChannelData: () => data };
}

class FakeSource {
  buffer: unknown;
  playbackRate = { value: 1 };
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  startedAt: number | null = null;
  offset: number | undefined;
  duration: number | undefined;
  stoppedAt: number | null = null;
  connect(node: unknown) {
    return node;
  }
  start(when: number, offset?: number, duration?: number) {
    this.startedAt = when;
    this.offset = offset;
    this.duration = duration;
  }
  stop(when?: number) {
    this.stoppedAt = when ?? 0;
  }
}

// The transport makes its own AudioContext; the test reads the one it made from here.
const made: { current: FakeContext | null } = { current: null };
const context = () => made.current as FakeContext;
class FakeContext {
  currentTime = 0;
  outputLatency = 0.02;
  baseLatency = 0.01;
  state = "suspended";
  destination = {};
  sources: FakeSource[] = [];
  decoded = clickBuffer(0.046, 8.5);
  constructor() {
    made.current = this;
  }
  createBiquadFilter() {
    return { type: "", frequency: { value: 0, setTargetAtTime() {} }, connect: (n: unknown) => n };
  }
  /** Every gain node made, in order: the music bus first, then the effects bus. */
  gains: { gain: { value: number } }[] = [];
  createGain() {
    const node = { gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }, connect: (n: unknown) => n };
    this.gains.push(node);
    return node;
  }
  oscillators: { startedAt: number | null }[] = [];
  createOscillator() {
    const osc = { type: "", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, startedAt: null as number | null, connect: (n: unknown) => n, start(when: number) { this.startedAt = when; }, stop() {} };
    this.oscillators.push(osc);
    return osc;
  }
  sampleRate = 44100;
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  createBufferSource() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  decodeAudioData = async () => this.decoded;
  async resume() {
    this.state = "running";
  }
  async suspend() {
    this.state = "suspended";
  }
  async close() {}
  /** Like a real one: the sample at the speakers now is `outputLatency` behind the one being rendered. */
  stampOffset = 0;
  getOutputTimestamp?: () => { contextTime: number; performanceTime: number } = () => ({ contextTime: this.currentTime - this.outputLatency + this.stampOffset, performanceTime: performance.now() });
}

beforeEach(() => {
  vi.stubGlobal("AudioContext", FakeContext);
  (window as unknown as { AudioContext: unknown }).AudioContext = FakeContext;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })));
});
afterEach(() => vi.unstubAllGlobals());

describe("transport", () => {
  it("mixes the effects well under the music, at the default volume and after the slider moves", async () => {
    const transport = createTransport();
    await transport.load(def, "/t.mp3");
    const [music, effects] = context().gains;
    expect(SFX_MIX).toBeLessThan(0.5);
    expect(effects.gain.value).toBeCloseTo(0.8 * SFX_MIX);
    expect(effects.gain.value).toBeLessThan(music.gain.value / 2);
    transport.setSfxVolume(1);
    expect(effects.gain.value).toBeCloseTo(SFX_MIX);
    transport.setSfxVolume(0);
    expect(effects.gain.value).toBe(0);
    transport.destroy();
  });

  it("measures the beat phase on the decoded audio, not from the config", async () => {
    const transport = createTransport();
    const track = await transport.load(def, "/t.mp3");
    expect(track.phase).toBeCloseTo(0.046, 2);
    expect(transport.hasAudio).toBe(true);
    transport.destroy();
  });

  it("loops on whole beats that fit the decoded buffer, with the loop points bar-aligned", async () => {
    const transport = createTransport();
    await transport.load(def, "/t.mp3");
    await transport.start();
    const source = context().sources[0];
    expect(source.loop).toBe(true);
    // 4 bars of 120 bpm are 8 s, plus the 46 ms phase, but the buffer is 8.5 s: the whole loop fits.
    expect((source.loopEnd - source.loopStart) / 0.5).toBeCloseTo(16, 9);
    expect(source.loopStart).toBeCloseTo(0.046, 2);
    transport.destroy();
  });

  it("shortens the loop to whole bars when the decoded buffer is a little short", async () => {
    const transport = createTransport();
    const track = await transport.load({ ...def, loopBars: 5 }, "/t.mp3");
    expect(track.loopBeats % 4).toBe(0);
    expect(track.loopBeats).toBeLessThan(20);
    transport.destroy();
  });

  it("measures the phase past the intro, where the kick may not be on the beat yet", async () => {
    const transport = createTransport();
    // The context is made as the load starts: give it audio with a loud intro whose kicks are off the beat.
    const loading = transport.load(def, "/t.mp3");
    context().decoded = clickBuffer(0.046, 40, { offset: 0.3, seconds: 8 });
    expect((await loading).phase).toBeCloseTo(0.046, 2);
    transport.destroy();
  });

  it("reads song time off the output timestamp, which is already the sound as heard, and freezes it while paused", async () => {
    const transport = createTransport();
    await transport.load(def, "/t.mp3");
    expect(transport.songTime()).toBe(0);
    await transport.start();
    const startedAt = context().sources[0].startedAt as number;
    context().currentTime = startedAt + 2;
    // The output latency is in the timestamp already: it is not taken off a second time.
    expect(transport.songTime()).toBeCloseTo(2 - 0.02, 2);
    await transport.pause();
    expect(transport.paused).toBe(true);
    const frozen = transport.songTime();
    context().currentTime = startedAt + 5;
    expect(transport.songTime()).toBe(frozen);
    await transport.resume();
    expect(transport.paused).toBe(false);
    transport.destroy();
  });

  it("a press made now is graded at the song time on screen now: input and screen read one clock", async () => {
    // Regression: the press time took the output latency off twice, so every press was graded early by that much.
    const transport = createTransport();
    await transport.load(def, "/t.mp3");
    await transport.start();
    context().currentTime = (context().sources[0].startedAt as number) + 3;
    const shown = transport.songTime();
    expect(transport.songTimeAt(performance.now())).toBeCloseTo(shown, 2);
    // A press 100 ms ago was 100 ms earlier in the song.
    expect(transport.songTimeAt(performance.now() - 100)).toBeCloseTo(shown - 0.1, 2);
    transport.destroy();
  });

  it("without an output timestamp, or with a stale one, falls back to currentTime minus the output latency", async () => {
    const transport = createTransport();
    await transport.load(def, "/t.mp3");
    await transport.start();
    const startedAt = context().sources[0].startedAt as number;
    context().currentTime = startedAt + 2;
    context().stampOffset = -5;
    expect(transport.songTime()).toBeCloseTo(2 - 0.03, 2);
    context().getOutputTimestamp = undefined;
    context().currentTime = startedAt + 4;
    expect(transport.songTime()).toBeCloseTo(4 - 0.03, 2);
    transport.destroy();
  });

  it("never runs backwards on screen", async () => {
    const transport = createTransport();
    await transport.load(def, "/t.mp3");
    await transport.start();
    const startedAt = context().sources[0].startedAt as number;
    context().currentTime = startedAt + 2;
    const first = transport.songTime();
    context().currentTime = startedAt + 1.99;
    expect(transport.songTime()).toBeGreaterThanOrEqual(first);
    transport.destroy();
  });

  it("schedules a sound on a song time, to the sample, with the music's own mapping", async () => {
    const transport = createTransport();
    await transport.load(def, "/t.mp3");
    await transport.loadSfx({ move: "/m.mp3", accept: "/a.mp3", coin: "/c.mp3", hit: "/h.mp3", impact: "/i.mp3", slash: "/s.mp3", alert: "/al.mp3", secret: "/se.mp3", gameover: "/g.mp3" });
    await transport.start();
    const startedAt = context().sources[0].startedAt as number;
    context().currentTime = startedAt + 2.9;
    // A synth sound for song time 3 starts at context time startedAt + 3, the moment the music plays its beat 3 s in.
    transport.sfx("tick", { at: 3 });
    expect(context().oscillators.at(-1)?.startedAt).toBeCloseTo(startedAt + 3, 9);
    // A file, pitched up.
    transport.sfx("coin", { at: 3.5, pitch: 1.2 });
    const coin = context().sources.at(-1) as FakeSource;
    expect(coin.startedAt).toBeCloseTo(startedAt + 3.5, 9);
    expect(coin.playbackRate.value).toBe(1.2);
    // A time already gone plays now.
    transport.sfx("tick", { at: 1 });
    expect(context().oscillators.at(-1)?.startedAt).toBe(context().currentTime);
    transport.destroy();
  });

  it("falls back to a silent clock when the audio cannot be fetched or decoded, and stays playable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) })));
    const transport = createTransport();
    const track = await transport.load(def, "/missing.mp3");
    expect(transport.hasAudio).toBe(false);
    expect(track.phase).toBe(0);
    await transport.start();
    expect(transport.songTime()).toBeGreaterThanOrEqual(0);
    transport.destroy();
  });

  it("pauses itself and says so when the tab goes to the background", async () => {
    const transport = createTransport();
    await transport.load(def, "/t.mp3");
    await transport.start();
    const heard = vi.fn();
    transport.onAutoPause(heard);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    await Promise.resolve();
    expect(transport.paused).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    transport.destroy();
  });

  it("refuses to start before a track is loaded", async () => {
    await expect(createTransport().start()).rejects.toThrow("Load a track");
  });
});

describe("transport preview", () => {
  // A 40 s file at 120 bpm, kicks on the beat from 46 ms.
  const long = () => clickBuffer(0.046, 40);
  const loaded = async () => {
    const transport = createTransport();
    const loading = transport.load(def, "/t.mp3");
    context().decoded = long();
    await loading;
    return transport;
  };

  afterEach(() => vi.useRealTimers());

  it("plays 15 s from a bar line a way into the song, then again after a short silence", async () => {
    vi.useFakeTimers();
    const transport = await loaded();
    context().state = "running";
    transport.preview(true);
    const [first] = context().sources;
    expect(first.duration).toBe(15);
    // 30% of 40 s is 12 s: the bar line (2 s bars from 0.046 s) at or before it.
    expect(first.offset).toBeCloseTo(0.046 + 5 * 2, 2);
    expect(first.offset).toBeLessThan(40 - 15);
    // Repeats once the pass and its gap are over.
    vi.advanceTimersByTime(15_900);
    expect(context().sources).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(context().sources).toHaveLength(2);
    transport.destroy();
  });

  it("is quiet at the start and the end of a pass, and lower than the music", async () => {
    vi.useFakeTimers();
    const transport = await loaded();
    const ctx = context();
    ctx.state = "running";
    const ramps: [string, number, number][] = [];
    type Setter = () => void;
    ctx.createGain = () => ({
      gain: {
        value: 1,
        setValueAtTime: ((v: number, t: number) => void ramps.push(["set", v, t])) as unknown as Setter,
        linearRampToValueAtTime: ((v: number, t: number) => void ramps.push(["ramp", v, t])) as unknown as Setter,
        cancelScheduledValues() {},
        exponentialRampToValueAtTime() {},
      },
      connect: (n: unknown) => n,
    });
    transport.setMusicVolume(0.8);
    transport.preview(true);
    expect(ramps).toEqual([
      ["set", 0, 0],
      ["ramp", 0.4, 1.5],
      ["set", 0.4, 13.5],
      ["ramp", 0, 15],
    ]);
    transport.destroy();
  });

  it("waits for the first tap when the browser keeps the audio asleep, and stays silent at volume 0", async () => {
    vi.useFakeTimers();
    const transport = await loaded();
    const ctx = context();
    ctx.resume = async () => {};
    transport.preview(true);
    expect(ctx.sources).toHaveLength(0);
    ctx.resume = async () => {
      ctx.state = "running";
    };
    window.dispatchEvent(new Event("pointerdown"));
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.sources).toHaveLength(1);
    transport.destroy();

    const mute = await loaded();
    context().state = "running";
    mute.setMusicVolume(0);
    const before = context().sources.length;
    mute.preview(true);
    expect(context().sources).toHaveLength(before);
    mute.destroy();
  });

  it("fades out and stops when turned off, and does not come back", async () => {
    vi.useFakeTimers();
    const transport = await loaded();
    context().state = "running";
    transport.preview(true);
    const [source] = context().sources;
    transport.preview(false);
    expect(source.stoppedAt).not.toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(context().sources).toHaveLength(1);
    transport.destroy();
  });

  it("never plays over the song, and the song starting ends it", async () => {
    vi.useFakeTimers();
    const transport = await loaded();
    context().state = "running";
    transport.preview(true);
    const [preview] = context().sources;
    await transport.start();
    expect(preview.stoppedAt).not.toBeNull();
    const count = context().sources.length;
    transport.preview(true);
    vi.advanceTimersByTime(60_000);
    expect(context().sources).toHaveLength(count);
    transport.destroy();
  });

  it("comes back on the new track after a load, and pauses while the tab is hidden", async () => {
    vi.useFakeTimers();
    const transport = await loaded();
    context().state = "running";
    transport.preview(true);
    const loading = transport.load(def, "/t.mp3");
    await loading;
    expect(context().sources).toHaveLength(2);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(context().sources[1].stoppedAt).not.toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(context().sources).toHaveLength(2);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(context().sources).toHaveLength(3);
    transport.destroy();
  });
});
