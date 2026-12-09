// The music tracks, from content/tracks.json. Each file is already cut to whole bars starting on a beat
// (scripts/encode-music.mjs), so it loops with nothing to drift. The real phase is measured on the decoded
// audio at runtime (phase.ts): MP3 decoders add different amounts of silence at the start, and this cancels that out.
import { type Groove, type Track, stepLength } from "./clock";
import { DEFAULT_WINDOWS, RELAXED_FACTOR } from "./timing";

export type TrackDef = {
  id: string;
  name: string;
  /** Path under assets/music/. */
  file: string;
  bpm: number;
  beatsPerBar: number;
  /** 1, or 2 to play a fast track in half time. */
  stepEvery: number;
  /**
   * For a track whose rhythm is not an even pulse: a cycle of `beats` beats with a step at each of `steps` (in beats
   * from the start of the cycle). Extended goes "DUM DUM, rest" every two beats: `{ "beats": 2, "steps": [0, 0.75] }`.
   */
  groove?: Groove;
  /**
   * Seconds of the first step in the file (within one beat, or one cycle of the groove): where the kick's click and the
   * hi-hats line up on the grid, from an onset analysis of the whole file. The bass body of a kick peaks tens of milliseconds later, so a low-end
   * detector alone reads the beat late.
   */
  phaseHint: number;
  /**
   * What `measurePhase` finds on this file as ffmpeg decodes it (the same window the game uses). The detector can be
   * fooled by a syncopated kick, but it is fooled the same way every time: the browser's result minus this one is how
   * far its MP3 decoder shifted the audio, which is the only thing the game needs to learn at runtime.
   */
  detectedPhase?: number;
  loopBars: number;
  artist: string;
};

/** The shortest time between two steps: the Good windows of two steps next to each other never overlap, even relaxed. */
export const MIN_STEP_GAP = (2 * DEFAULT_WINDOWS.goodMs * RELAXED_FACTOR) / 1000;

/** How far into the file the phase can be: one beat, or one cycle of the groove (which beat of it the steps start on matters). */
export const phasePeriod = (def: Pick<TrackDef, "bpm" | "groove">) => (60 / def.bpm) * (def.groove?.beats ?? 1);

/** The problems of a groove: its steps start the cycle, rise, fit in it and are not too close; a bar holds whole cycles. */
function grooveProblems(track: TrackDef, where: string): string[] {
  const groove = track.groove;
  if (!groove) return [];
  const { beats, steps } = groove;
  if (track.stepEvery !== 1) return [`${where}: a groove sets its own steps, leave stepEvery at 1`];
  const rising = steps.every((at, i) => i === 0 || at > steps[i - 1]);
  if (!(beats > 0) || steps.length === 0 || steps[0] !== 0 || !rising || steps[steps.length - 1] >= beats) {
    return [`${where}: a groove's steps must start at 0, rise and stay inside its beats`];
  }
  if (!Number.isInteger(track.beatsPerBar / beats)) return [`${where}: a bar must hold a whole number of groove cycles`];
  const gaps = steps.map((at, i) => (i + 1 < steps.length ? steps[i + 1] : beats) - at);
  if (Math.min(...gaps) * (60 / track.bpm) < MIN_STEP_GAP - 1e-9) return [`${where}: two steps of the groove are closer than ${MIN_STEP_GAP} s`];
  return [];
}

export function trackProblems(tracks: readonly TrackDef[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const track of tracks) {
    const where = `tracks.json "${track.id}"`;
    if (ids.has(track.id)) problems.push(`${where}: duplicate id`);
    ids.add(track.id);
    if (!(track.bpm >= 60 && track.bpm <= 220)) problems.push(`${where}: bpm out of range`);
    if (![1, 2].includes(track.stepEvery)) problems.push(`${where}: stepEvery must be 1 or 2`);
    if (!(track.loopBars > 0) || !Number.isInteger(track.loopBars)) problems.push(`${where}: loopBars must be a whole number above 0`);
    if (!(track.beatsPerBar >= 2)) problems.push(`${where}: beatsPerBar must be at least 2`);
    const beat = 60 / track.bpm;
    const period = phasePeriod(track);
    if (!(track.phaseHint >= 0 && track.phaseHint < period)) problems.push(`${where}: phaseHint must be within the first ${track.groove ? "cycle of the groove" : "beat"}`);
    if (track.detectedPhase !== undefined && !(track.detectedPhase >= 0 && track.detectedPhase < beat)) problems.push(`${where}: detectedPhase must be within the first beat`);
    // A step must last at least 0.4 s (on average, with a groove): faster than that is not playable on a phone.
    if (stepLength(track) < 0.4) problems.push(`${where}: a step is shorter than 0.4 s, ${track.groove ? "use fewer steps in the groove" : "use stepEvery 2"}`);
    problems.push(...grooveProblems(track, where));
  }
  return problems;
}

/** The clock's track from a definition and the phase measured on the decoded audio. */
export const toTrack = (def: TrackDef, measuredPhase: number): Track => ({
  bpm: def.bpm,
  beatsPerBar: def.beatsPerBar,
  stepEvery: def.stepEvery,
  ...(def.groove ? { groove: def.groove } : {}),
  phase: measuredPhase,
  loopBeats: def.loopBars * def.beatsPerBar,
});

/** The measured phase is trusted only when it is near the hint (modulo a beat): a far one means the audio is wrong. */
export function phaseLooksRight(def: TrackDef, measured: number, toleranceSeconds = 0.08): boolean {
  const beat = 60 / def.bpm;
  const distance = Math.abs(((measured - def.phaseHint) % beat + beat) % beat);
  return Math.min(distance, beat - distance) <= toleranceSeconds;
}

/** The largest decoder shift believed: MP3 decoders differ by a few tens of milliseconds of priming at most. */
export const MAX_DECODER_SHIFT = 0.06;

/**
 * The phase to play a track with, from what the browser measured on the decoded audio. With a reference measurement,
 * the true phase moves by the decoder's shift (and nothing else); without one, the measurement itself is used when it
 * is near the hint. Anything implausible falls back to the hint.
 *
 * The detector folds the audio at the beat, so it only tells where in a beat the grid is. With a groove the steps start
 * on one particular beat of the cycle: that comes from the hint, and the measurement only moves it by the shift.
 */
export function resolvePhase(def: TrackDef, measured: number): number {
  const beat = 60 / def.bpm;
  const period = phasePeriod(def);
  const wrap = (value: number) => ((((value + beat / 2) % beat) + beat) % beat) - beat / 2;
  const moved = (shift: number) => (((def.phaseHint + shift) % period) + period) % period;
  if (def.detectedPhase === undefined) {
    if (!phaseLooksRight(def, measured)) return def.phaseHint;
    return def.groove ? moved(wrap(measured - def.phaseHint)) : measured;
  }
  const shift = wrap(measured - def.detectedPhase);
  if (Math.abs(shift) > MAX_DECODER_SHIFT) return def.phaseHint;
  return moved(shift);
}

/** The id of the track `step` places after `id`, going round at both ends (an unknown id counts as the first). */
export function stepTrack(tracks: readonly Pick<TrackDef, "id">[], id: string, step: number): string {
  if (tracks.length === 0) return id;
  const index = Math.max(0, tracks.findIndex((track) => track.id === id));
  return tracks[(((index + step) % tracks.length) + tracks.length) % tracks.length].id;
}
