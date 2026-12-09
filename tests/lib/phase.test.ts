import { describe, expect, it } from "vitest";
import { measurePhase } from "@/lib/phase";

/** A click track: a short burst at every beat, starting `offset` seconds in. */
function clicks(bpm: number, offset: number, seconds: number, sampleRate: number): Float32Array {
  const pcm = new Float32Array(Math.floor(seconds * sampleRate));
  const period = 60 / bpm;
  for (let t = offset; t < seconds; t += period) {
    const start = Math.round(t * sampleRate);
    for (let i = 0; i < sampleRate * 0.02 && start + i < pcm.length; i++) pcm[start + i] = 1 - i / (sampleRate * 0.02);
  }
  return pcm;
}

describe("measurePhase", () => {
  it.each([
    [120, 0.02],
    [120, 0.14],
    [130, 0.31],
    [90, 0.0],
  ])("finds the first beat of a %i bpm click track at %f s", (bpm, offset) => {
    const found = measurePhase(clicks(bpm, offset, 40, 4000), 4000, bpm);
    const period = 60 / bpm;
    const error = Math.min(Math.abs(found - offset), Math.abs(found - offset - period), Math.abs(found - offset + period));
    expect(error).toBeLessThanOrEqual(0.005);
  });

  it("rejects a bpm of zero", () => {
    expect(() => measurePhase(new Float32Array(10), 4000, 0)).toThrow();
  });
});
