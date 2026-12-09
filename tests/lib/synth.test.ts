import { describe, expect, it } from "vitest";
import { LOST_DELAY, SYNTH_NAMES, playSynth } from "@/lib/audio/synth";

/** A context that records the oscillators and noise sources started, with their frequency and start time. */
function recorder() {
  const started: { kind: string; when: number; frequency?: number }[] = [];
  const param = () => ({ value: 0, setValueAtTime(v: number) { this.value = v; }, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect: (n: unknown) => n });
  const ctx = {
    sampleRate: 8000,
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => ({ ...node(), type: "", frequency: param() }),
    createOscillator: () => {
      const frequency = param();
      return { ...node(), type: "", frequency, start: (when: number) => started.push({ kind: "osc", when, frequency: frequency.value }), stop() {} };
    },
    createBufferSource: () => ({ ...node(), buffer: null, start: (when: number) => started.push({ kind: "noise", when }), stop() {} }),
    createBuffer: (_c: number, length: number) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
  };
  return { ctx: ctx as unknown as BaseAudioContext, started };
}

describe("synth sounds", () => {
  it("every sound starts at the time asked, never before", () => {
    for (const name of SYNTH_NAMES) {
      const { ctx, started } = recorder();
      playSynth(ctx, {} as AudioNode, name, 2.5);
      expect(started.length).toBeGreaterThan(0);
      for (const sound of started) expect(sound.when).toBeGreaterThanOrEqual(2.5);
    }
  });

  it("pitch raises a sound by semitones: an octave doubles the frequency", () => {
    const low = recorder();
    playSynth(low.ctx, {} as AudioNode, "perfect", 0);
    const high = recorder();
    playSynth(high.ctx, {} as AudioNode, "perfect", 0, { pitch: 12 });
    expect(high.started[0].frequency).toBeCloseTo((low.started[0].frequency ?? 0) * 2, 6);
  });

  it("a lost combo falls: two notes, the second lower, both after the bonk of the miss that lost it", () => {
    const { ctx, started } = recorder();
    playSynth(ctx, {} as AudioNode, "lost", 1);
    expect(started).toHaveLength(2);
    expect(started[0].when).toBeCloseTo(1 + LOST_DELAY);
    expect(started[1].when).toBeGreaterThan(started[0].when);
    expect(started[1].frequency).toBeLessThan(started[0].frequency ?? 0);
  });

  it("the stairs jingle walks down the level-up arpeggio onto its root: one note after the other, each lower", () => {
    const { ctx, started } = recorder();
    playSynth(ctx, {} as AudioNode, "descend", 1);
    expect(started).toHaveLength(4);
    const times = started.map((s) => s.when);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    const notes = started.map((s) => s.frequency ?? 0);
    expect(notes).toEqual([...notes].sort((a, b) => b - a));
    // It lands an octave under where it began, on the root the level-up jingle starts from: good news, not a loss.
    expect(notes[0] / notes[3]).toBeCloseTo(2, 6);
    expect(notes[3]).toBeCloseTo(523, 0);
  });

  it("the level-up jingle is an arpeggio, one note after the other", () => {
    const { ctx, started } = recorder();
    playSynth(ctx, {} as AudioNode, "levelup", 1);
    const times = started.map((s) => s.when);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(new Set(times).size).toBe(4);
  });
});
