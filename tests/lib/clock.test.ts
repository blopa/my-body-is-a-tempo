import { describe, expect, it } from "vitest";
import { barOf, beatLength, beatOfStep, beatPosition, eventToContextTime, fitLoop, loopPoints, offsetToNearestStep, pulseOf, stepLength, stepPosition, stepsPerBar, subdivision, timeOfStep, type Track } from "@/lib/clock";

const track: Track = { bpm: 120, beatsPerBar: 4, stepEvery: 1, phase: 0.02, loopBeats: 192 };

describe("beat maths", () => {
  it("counts beats from the phase of the grid", () => {
    expect(beatLength(track)).toBeCloseTo(0.5);
    expect(beatPosition(0.02, track)).toBeCloseTo(0);
    expect(beatPosition(1.02, track)).toBeCloseTo(2);
    expect(beatPosition(0, track)).toBeLessThan(0);
  });

  it("moves the beat later when the calibration is positive", () => {
    expect(beatPosition(1.02, track, 0.1)).toBeCloseTo(1.8);
  });

  it("keeps beat numbers exact after many loops: nothing accumulates", () => {
    const loopSeconds = track.loopBeats * beatLength(track);
    for (const loops of [1, 100, 10_000]) {
      const time = track.phase + loops * loopSeconds + 3 * beatLength(track);
      expect(beatPosition(time, track)).toBeCloseTo(loops * track.loopBeats + 3, 6);
    }
  });

  it("steps are two beats long in half time", () => {
    const fast = { ...track, bpm: 160, stepEvery: 2 };
    expect(stepLength(fast)).toBeCloseTo(0.75);
    expect(stepPosition(fast.phase + 1.5, fast)).toBeCloseTo(2);
  });

  it("finds the bar and the beat in it", () => {
    expect(barOf(0, track)).toEqual({ bar: 0, beat: 0 });
    expect(barOf(7.9, track)).toEqual({ bar: 1, beat: 3 });
    expect(barOf(-1, track)).toEqual({ bar: -1, beat: 3 });
  });

  it("splits a beat into parts", () => {
    expect(subdivision(3.5, 2)).toMatchObject({ index: 1 });
    expect(subdivision(3.26, 4).index).toBe(1);
    expect(subdivision(3, 4)).toEqual({ index: 0, fraction: 0 });
  });

  it("gives the signed offset to the nearest step", () => {
    const early = offsetToNearestStep(timeOfStep(8, track) - 0.04, track);
    expect(early.step).toBe(8);
    expect(early.offsetMs).toBeCloseTo(-40, 3);
    const late = offsetToNearestStep(timeOfStep(8, track) + 0.07, track);
    expect(late.offsetMs).toBeCloseTo(70, 3);
    expect(offsetToNearestStep(timeOfStep(8, track) + 0.3, track).step).toBe(9);
  });

  it("puts the loop on whole beats of the file", () => {
    const { start, end } = loopPoints(track);
    expect(start).toBeCloseTo(0.02);
    expect((end - start) / beatLength(track)).toBeCloseTo(192);
  });

  it("turns an event timestamp into context time and takes off the output latency", () => {
    const pair = { contextTime: 10, performanceMs: 5000 };
    expect(eventToContextTime(5250, pair)).toBeCloseTo(10.25);
    expect(eventToContextTime(5250, pair, 0.03)).toBeCloseTo(10.22);
  });
});

describe("a groove: steps that are not an even pulse", () => {
  // Extended: 120 BPM, "DUM DUM, rest" every two beats, the second hit a dotted eighth (0.75 beats) after the first.
  const groove: Track = { bpm: 120, beatsPerBar: 4, stepEvery: 1, groove: { beats: 2, steps: [0, 0.75] }, phase: 0.98, loopBeats: 188 };

  it("puts the steps where the music hits, not every beat", () => {
    const times = [0, 1, 2, 3, 4, 5].map((step) => timeOfStep(step, groove));
    [0.98, 1.355, 1.98, 2.355, 2.98, 3.355].forEach((expected, i) => expect(times[i]).toBeCloseTo(expected, 9));
  });

  it("counts one step per hit, moving faster through the short gap and slower through the rest", () => {
    expect(stepPosition(0.98, groove)).toBeCloseTo(0, 9);
    expect(stepPosition(0.98 + 0.1875, groove)).toBeCloseTo(0.5, 9);
    expect(stepPosition(1.355, groove)).toBeCloseTo(1, 9);
    expect(stepPosition(1.355 + 0.3125, groove)).toBeCloseTo(1.5, 9);
    expect(stepPosition(1.98, groove)).toBeCloseTo(2, 9);
    // Before the first step, too, and never backwards.
    expect(stepPosition(0.98 - 0.625, groove)).toBeCloseTo(-1, 9);
    let last = -Infinity;
    for (let time = 0; time < 6; time += 0.01) {
      expect(stepPosition(time, groove)).toBeGreaterThan(last);
      last = stepPosition(time, groove);
    }
  });

  it("goes from steps to time and back, calibration included", () => {
    for (const step of [-3.4, 0, 0.25, 1, 1.9, 7, 1000.5]) {
      expect(stepPosition(timeOfStep(step, groove, 0.04), groove, 0.04)).toBeCloseTo(step, 9);
      expect(beatOfStep(step, groove)).toBeCloseTo(beatPosition(timeOfStep(step, groove), groove), 9);
    }
  });

  it("grades a press by the nearest step in time, which the step count alone would get wrong", () => {
    // 0.2 s after the first hit is only 0.175 s before the second one: that is the nearest.
    expect(offsetToNearestStep(0.98 + 0.2, groove)).toMatchObject({ step: 1 });
    expect(offsetToNearestStep(0.98 + 0.2, groove).offsetMs).toBeCloseTo(-175, 6);
    // 0.3 s after the second hit, the rest still has 0.325 s to go: the second hit is nearer, late.
    expect(offsetToNearestStep(1.355 + 0.3, groove)).toMatchObject({ step: 1 });
    expect(offsetToNearestStep(1.355 + 0.3, groove).offsetMs).toBeCloseTo(300, 6);
    // Where the old even grid had its second beat (0.5 s in) is 125 ms late for the second hit.
    expect(offsetToNearestStep(1.48, groove).offsetMs).toBeCloseTo(125, 6);
  });

  it("an average step, the steps in a bar, and a loop on whole bars", () => {
    expect(stepLength(groove)).toBeCloseTo(0.5, 9);
    expect(stepsPerBar(groove)).toBe(4);
    expect(fitLoop(groove, 96).loopBeats).toBe(188);
    expect(loopPoints(groove)).toEqual({ start: 0.98, end: 0.98 + 94 });
  });

  it("pulses on the steps, and on the beats without a groove", () => {
    expect(pulseOf(timeOfStep(1, groove) + 0.1, groove)).toEqual({ index: 1, fraction: expect.closeTo(0.1 / 0.625, 9) });
    expect(pulseOf(timeOfStep(4, groove), groove).index).toBe(0);
    expect(pulseOf(track.phase + 1.25, track)).toEqual({ index: 2, fraction: expect.closeTo(0.5, 9) });
  });

  it("leaves an even track as it was", () => {
    const half = { ...track, bpm: 160, stepEvery: 2 };
    expect(stepsPerBar(half)).toBe(2);
    expect(timeOfStep(3, half)).toBeCloseTo(3 * 0.75 + track.phase, 12);
    expect(stepPosition(track.phase + 1.3, track)).toBe(beatPosition(track.phase + 1.3, track));
  });
});
