import { describe, expect, it } from "vitest";
import { type Track, beatLength, fitLoop } from "@/lib/clock";
import { lowEnd, measurePhase } from "@/lib/phase";
import { createSilentClock } from "@/lib/audio/silent-clock";

const track: Track = { bpm: 120, beatsPerBar: 4, stepEvery: 1, phase: 0.03, loopBeats: 192 };

describe("fitLoop", () => {
  it("keeps the loop when the buffer holds it", () => {
    expect(fitLoop(track, 96.5)).toEqual(track);
  });

  it("shortens to whole bars when the decoded buffer is a little short", () => {
    // 5 ms short of 96.03 s: the last beat no longer fits, and the loop must still end on a bar.
    const fitted = fitLoop(track, 96.03 - 0.005);
    expect(fitted.loopBeats).toBe(188);
    expect(fitted.loopBeats % 4).toBe(0);
    expect(track.phase + fitted.loopBeats * beatLength(track)).toBeLessThanOrEqual(96.03 - 0.005);
  });

  it("refuses audio shorter than a bar", () => {
    expect(() => fitLoop(track, 1)).toThrow("too short");
  });
});

describe("lowEnd and measurePhase together, as the browser uses them", () => {
  it("finds the beat in a stereo mix of a kick and a hi-hat", () => {
    const sampleRate = 44100;
    const seconds = 20;
    const left = new Float32Array(sampleRate * seconds);
    const right = new Float32Array(sampleRate * seconds);
    const offset = 0.057;
    const period = 0.5;
    for (let t = offset; t < seconds; t += period) {
      const start = Math.round(t * sampleRate);
      for (let i = 0; i < 2000 && start + i < left.length; i++) {
        const kick = Math.sin((2 * Math.PI * 60 * i) / sampleRate) * (1 - i / 2000);
        left[start + i] += kick;
        right[start + i] += kick;
      }
    }
    // A bright hi-hat off the beat, which the low-pass must ignore.
    for (let t = offset + 0.25; t < seconds; t += period) {
      const start = Math.round(t * sampleRate);
      for (let i = 0; i < 400 && start + i < left.length; i++) left[start + i] += Math.sin((2 * Math.PI * 9000 * i) / sampleRate) * 0.8;
    }
    const found = measurePhase(lowEnd([left, right], sampleRate), sampleRate, 120);
    expect(Math.abs(found - offset)).toBeLessThanOrEqual(0.012);
  });
});

describe("silent clock", () => {
  it("counts seconds from the start and stops while paused", () => {
    let now = 1000;
    const clock = createSilentClock(() => now);
    expect(clock.songTime()).toBe(0);
    clock.start();
    now += 2500;
    expect(clock.songTime()).toBeCloseTo(2.5);
    clock.pause();
    now += 10_000;
    expect(clock.songTime()).toBeCloseTo(2.5);
    expect(clock.paused).toBe(true);
    clock.resume();
    now += 500;
    expect(clock.songTime()).toBeCloseTo(3);
    expect(clock.paused).toBe(false);
  });
});
