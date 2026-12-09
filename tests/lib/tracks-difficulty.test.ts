import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { beatLength, loopPoints, offsetToNearestStep, timeOfStep } from "@/lib/clock";
import { MAX_TIER, ROWS_PER_TIER, environmentIndex, tierOfRow } from "@/lib/difficulty";
import { MAX_DECODER_SHIFT, MIN_STEP_GAP, type TrackDef, phaseLooksRight, resolvePhase, stepTrack, toTrack, trackProblems } from "@/lib/tracks";

const defs = JSON.parse(readFileSync(path.join(process.cwd(), "content", "tracks.json"), "utf8")) as TrackDef[];
/** A 120 BPM track (a beat of 0.5 s), for the checks that do not care which one. */
const plain120 = defs.find((d) => d.id === "toe") as TrackDef;

describe("tracks", () => {
  it("the shipped list has no problems and every file exists", () => {
    expect(trackProblems(defs)).toEqual([]);
    for (const def of defs) expect(() => readFileSync(path.join(process.cwd(), "content", "assets", "music", def.file))).not.toThrow();
  });

  it("flags a fast track played at full speed, a bad bpm and a repeated id", () => {
    const fast = { ...plain120, id: "fast", bpm: 190, phaseHint: 0, detectedPhase: 0 };
    expect(trackProblems([fast]).join()).toContain("shorter than 0.4 s");
    expect(trackProblems([{ ...fast, stepEvery: 2 }])).toEqual([]);
    expect(trackProblems([{ ...plain120, bpm: 10 }]).join()).toContain("bpm out of range");
    expect(trackProblems([plain120, plain120]).join()).toContain("duplicate id");
  });

  it("flags a groove that cannot be played", () => {
    const grooved: TrackDef = { ...plain120, id: "grooved", groove: { beats: 2, steps: [0, 0.75] }, phaseHint: 0.9 };
    expect(trackProblems([grooved])).toEqual([]);
    const problem = (groove: TrackDef["groove"], extra: Partial<TrackDef> = {}) => trackProblems([{ ...grooved, groove, ...extra }]).join();
    expect(problem({ beats: 2, steps: [0.25, 1] })).toContain("must start at 0");
    expect(problem({ beats: 2, steps: [0, 1, 0.5] })).toContain("rise");
    expect(problem({ beats: 2, steps: [0, 2] })).toContain("inside its beats");
    expect(problem({ beats: 3, steps: [0, 1.5] })).toContain("whole number of groove cycles");
    // 0.25 beats at 120 is 125 ms: the Good windows of the two steps would overlap.
    expect(problem({ beats: 2, steps: [0, 0.25] })).toContain(`closer than ${MIN_STEP_GAP} s`);
    expect(MIN_STEP_GAP).toBeCloseTo(0.36, 9);
    expect(problem({ beats: 2, steps: [0, 0.75, 1.5] })).toContain("shorter than 0.4 s, use fewer steps");
    expect(problem({ beats: 2, steps: [0, 0.75] }, { stepEvery: 2 })).toContain("leave stepEvery at 1");
    // With a groove the phase is anywhere in the cycle, which is two beats long here.
    expect(problem({ beats: 2, steps: [0, 0.75] }, { phaseHint: 1.1 })).toContain("phaseHint must be within the first cycle of the groove");
  });

  it("a loop is a whole number of beats, whatever the measured phase", () => {
    for (const def of defs) {
      const track = toTrack(def, 0.0257);
      const { start, end } = loopPoints(track);
      expect((end - start) / beatLength(track)).toBeCloseTo(def.loopBars * def.beatsPerBar, 9);
    }
  });

  it("flags a phase outside the first beat", () => {
    expect(trackProblems([{ ...plain120, phaseHint: 0.6 }]).join()).toContain("phaseHint must be within the first beat");
    expect(trackProblems([{ ...plain120, detectedPhase: -0.1 }]).join()).toContain("detectedPhase must be within the first beat");
  });

  it("without a reference measurement, trusts a measured phase near the hint, modulo a beat, and not a far one", () => {
    const plain: TrackDef = { ...plain120, phaseHint: 0, detectedPhase: undefined };
    expect(phaseLooksRight(plain, 0.03)).toBe(true);
    expect(phaseLooksRight(plain, 0.5 - 0.02)).toBe(true);
    expect(phaseLooksRight(plain, 0.25)).toBe(false);
    expect(resolvePhase(plain, 0.03)).toBe(0.03);
    expect(resolvePhase(plain, 0.25)).toBe(0);
  });

  it("with a reference measurement, moves the true phase only by the decoder's shift", () => {
    // Extended: the detector reads the second kick of each pair as 405 ms, but the beat is the first one, at 980 ms. The
    // same 405 ms in the browser means the browser decoded it like ffmpeg did.
    const extended = defs.find((d) => d.id === "extended") as TrackDef;
    const beat = beatLength(extended);
    expect(resolvePhase(extended, extended.detectedPhase as number)).toBeCloseTo(extended.phaseHint, 9);
    // A decoder that keeps 25 ms more of priming: everything is 25 ms later, and so is the beat (wrapping round the beat).
    // Extended's phase is within its two-beat cycle (1 s), so 0.98 + 0.025 wraps round to 0.005.
    expect(resolvePhase(extended, (extended.detectedPhase as number) + 0.025)).toBeCloseTo((extended.phaseHint + 0.025) % (2 * beat), 9);
    expect(resolvePhase(extended, (extended.detectedPhase as number) - 0.02)).toBeCloseTo(extended.phaseHint - 0.02, 9);
    // A shift no decoder makes is not believed.
    expect(resolvePhase(extended, (extended.detectedPhase as number) + MAX_DECODER_SHIFT + 0.05)).toBe(extended.phaseHint);
  });

  it("with a groove, the steps stay on the beat of the cycle the hint is on: the detector only knows the beat", () => {
    // Regression guard: the detector folds at the beat (0.5 s), so a phase wrapped to the beat would start the cycle on
    // 0.48 s, the rest between two "DUM DUM"s, and put every press half a beat off.
    const extended = defs.find((d) => d.id === "extended") as TrackDef;
    expect(resolvePhase(extended, (extended.detectedPhase as number) + 0.01)).toBeCloseTo(0.99, 9);
    expect(resolvePhase(extended, (extended.detectedPhase as number) - 0.01)).toBeCloseTo(0.97, 9);
    const unmeasured: TrackDef = { ...extended, detectedPhase: undefined };
    // A measurement 15 ms later than the hint, read a beat earlier (the detector cannot tell): 15 ms later, same beat.
    expect(resolvePhase(unmeasured, 0.98 - 0.5 + 0.015)).toBeCloseTo(0.995, 9);
    expect(resolvePhase(unmeasured, 0.7)).toBe(0.98);
  });

  it("the shipped phases put the beat where the kick's click and the hi-hats are, not where the old detector put it", () => {
    // Regression: Drama ran 62 ms behind its music, from the low-end detector reading the kick's body instead of its click.
    const byId = (id: string) => defs.find((d) => d.id === id) as TrackDef;
    expect(byId("drama").phaseHint).toBeCloseTo(0.552, 3);
    expect(byId("extended").phaseHint).toBeCloseTo(0.98, 3);
    expect(byId("toe").phaseHint).toBeCloseTo(0, 3);
    for (const def of defs) expect(def.detectedPhase).toBeTypeOf("number");
  });
});

describe("shipped tempos", () => {
  const byId = (id: string) => defs.find((d) => d.id === id) as TrackDef;

  it("Drama is played at the pulse its hi-hats keep, not at 130", () => {
    // Regression: at 130 BPM the game ran half again as fast as the music. Its hi-hats tick every 692 ms (86.67 BPM,
    // two thirds of 130), which is what the player hears as the beat.
    expect(beatLength(byId("drama"))).toBeCloseTo(0.6923, 3);
  });

  it("Extended asks for a press on both hits of its DUM DUM, then rests", () => {
    // Regression: at 120 BPM in even steps every other press fell on nothing, and at 60 the game only asked for the first
    // hit of each pair. The track goes "DUM DUM, rest" every second, the second hit 375 ms after the first (measured on
    // the hi-hats and clicks of the MP3: 0.98, 1.354, 1.98, 2.354 s...).
    const extended = toTrack(byId("extended"), byId("extended").phaseHint);
    expect(extended.bpm).toBe(120);
    const times = [0, 1, 2, 3].map((step) => timeOfStep(step, extended));
    [0.98, 1.355, 1.98, 2.355].forEach((expected, i) => expect(times[i]).toBeCloseTo(expected, 9));
    // The halfway point of the old even grid is no beat at all now: 125 ms off the second hit.
    expect(Math.abs(offsetToNearestStep(1.48, extended).offsetMs)).toBeCloseTo(125, 6);
  });

  it("every loop is at most as long as its file, so none is cut short at runtime", () => {
    // 96 s for Extended and T.O.E., 88.6 s for Drama: 48 bars at 120, 47 for Extended (it starts at 0.98 s), 30 at 86.67 (a
    // whole number of two-bar phrases, the period the track repeats in).
    const seconds: Record<string, number> = { extended: 96, toe: 96, drama: 88.615 };
    for (const def of defs) {
      const track = toTrack(def, def.phaseHint);
      expect(loopPoints(track).end).toBeLessThanOrEqual(seconds[def.id]);
    }
  });
});

describe("difficulty", () => {
  it("rises with the distance and stops at the top tier", () => {
    expect(tierOfRow(0)).toBe(0);
    expect(tierOfRow(ROWS_PER_TIER)).toBe(1);
    expect(tierOfRow(ROWS_PER_TIER * 99)).toBe(MAX_TIER);
  });

  it("cycles through the environments, one per floor of the dungeon", () => {
    expect([0, 1, 2, 3].map((b) => environmentIndex(b, 3))).toEqual([0, 1, 2, 0]);
    expect(environmentIndex(5, 0)).toBe(0);
  });
});

describe("stepTrack", () => {
  const ids = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("moves along the list and goes round at both ends", () => {
    expect(stepTrack(ids, "a", 1)).toBe("b");
    expect(stepTrack(ids, "c", 1)).toBe("a");
    expect(stepTrack(ids, "a", -1)).toBe("c");
    expect(stepTrack(ids, "b", -4)).toBe("a");
  });
  it("counts an unknown id as the first, and leaves an empty list alone", () => {
    expect(stepTrack(ids, "gone", 1)).toBe("b");
    expect(stepTrack([], "x", 1)).toBe("x");
  });
});
