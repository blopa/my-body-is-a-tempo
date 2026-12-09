// The beat maths. The only source of time is the audio clock: a time in seconds since the song started
// playing (AudioContext.currentTime minus the moment it started), never a sum of frame deltas. The song
// loops on a whole number of beats, so the song time can keep growing past every loop and the beat
// numbers stay exact: there is no wrapping here for drift to hide in.
//
// Steps are usually evenly spaced, one a beat (or one every two beats). A track whose rhythm is not an even pulse has a
// groove instead: a cycle of a few beats with the steps where the music hits inside it, so Extended's "DUM DUM, rest"
// is two steps a dotted eighth apart and then a longer one. A step position is then piecewise linear in time: it still
// counts one per step, so the run, the combat and the countdown work in steps the same way for every track.

/** The steps of one cycle: a cycle lasts `beats` beats and has a step at each of `steps` (in beats, from 0, rising). */
export type Groove = { beats: number; steps: readonly number[] };

export type Track = {
  bpm: number;
  beatsPerBar: number;
  /** A step of the game is this many beats: 1 normally, 2 for a fast track played in half time. 1 with a groove. */
  stepEvery: number;
  /** Uneven steps, for a track whose rhythm is not an even pulse. Without one, a step every `stepEvery` beats. */
  groove?: Groove;
  /** Seconds where the step grid starts in the audio file: within the first beat, or the first cycle of a groove. */
  phase: number;
  /** Beats in the loop: the file is cut to this many whole beats. */
  loopBeats: number;
};

export const beatLength = (track: Pick<Track, "bpm">) => 60 / track.bpm;

/** The track's cycle of steps: its groove, or one step every `stepEvery` beats. */
export const grooveOf = (track: Pick<Track, "stepEvery" | "groove">): Groove => track.groove ?? { beats: track.stepEvery, steps: [0] };

/** How long a step lasts: with a groove, on average over its cycle (each one is in `timeOfStep`). */
export function stepLength(track: Pick<Track, "bpm" | "stepEvery" | "groove">): number {
  const { beats, steps } = grooveOf(track);
  return (beatLength(track) * beats) / steps.length;
}

/** Steps in a bar. A groove's cycle fits a whole number of times in a bar (tracks.ts checks it). */
export function stepsPerBar(track: Pick<Track, "beatsPerBar" | "stepEvery" | "groove">): number {
  const { beats, steps } = grooveOf(track);
  return Math.max(1, Math.round((track.beatsPerBar / beats) * steps.length));
}

/** Where the song is in beats (fractional), after the player's latency calibration. Negative before the first beat. */
export function beatPosition(songTime: number, track: Track, calibrationSeconds = 0): number {
  return (songTime - calibrationSeconds - track.phase) / beatLength(track);
}

/** Where the song is in game steps (fractional): what the running and the combat count in. */
export function stepPosition(songTime: number, track: Track, calibrationSeconds = 0): number {
  const beat = beatPosition(songTime, track, calibrationSeconds);
  const { beats, steps } = grooveOf(track);
  if (steps.length === 1) return beat / beats;
  const cycle = Math.floor(beat / beats);
  const within = beat - cycle * beats;
  let index = steps.length - 1;
  while (index > 0 && steps[index] > within) index--;
  const end = index + 1 < steps.length ? steps[index + 1] : beats;
  return cycle * steps.length + index + (within - steps[index]) / (end - steps[index]);
}

/** The beat (fractional) a step position falls on: the inverse of `stepPosition`, in beats. */
export function beatOfStep(step: number, track: Pick<Track, "stepEvery" | "groove">): number {
  const { beats, steps } = grooveOf(track);
  if (steps.length === 1) return step * beats;
  const cycle = Math.floor(step / steps.length);
  const at = step - cycle * steps.length;
  const index = Math.floor(at);
  const end = index + 1 < steps.length ? steps[index + 1] : beats;
  return cycle * beats + steps[index] + (at - index) * (end - steps[index]);
}

/**
 * The pulse the screen moves to: how far into it the song is (0 to 1) and its place in the bar (0 on the bar line).
 * It is the beat, but with a groove it is the steps: what the player hears and presses on, not the beats under them.
 */
export function pulseOf(songTime: number, track: Track, calibrationSeconds = 0): { fraction: number; index: number } {
  const position = track.groove ? stepPosition(songTime, track, calibrationSeconds) : beatPosition(songTime, track, calibrationSeconds);
  const length = track.groove ? stepsPerBar(track) : track.beatsPerBar;
  const whole = Math.floor(position);
  return { fraction: position - whole, index: ((whole % length) + length) % length };
}

/** The bar and the beat in it (both 0-based) of a beat number. */
export function barOf(beat: number, track: Pick<Track, "beatsPerBar">): { bar: number; beat: number } {
  const whole = Math.floor(beat);
  return { bar: Math.floor(whole / track.beatsPerBar), beat: ((whole % track.beatsPerBar) + track.beatsPerBar) % track.beatsPerBar };
}

/** The position inside a beat cut in `parts` (an eighth note is 2, a sixteenth 4): 0 to parts - 1, and the fraction left. */
export function subdivision(beat: number, parts: number): { index: number; fraction: number } {
  const scaled = (beat - Math.floor(beat)) * parts;
  const index = Math.floor(scaled);
  return { index, fraction: scaled - index };
}

/** The song time, in seconds, at which the given step starts. */
export const timeOfStep = (step: number, track: Track, calibrationSeconds = 0) =>
  beatOfStep(step, track) * beatLength(track) + track.phase + calibrationSeconds;

/**
 * Signed milliseconds from `songTime` to the nearest step: negative when early, positive when late. Nearest in time:
 * with a groove the steps on either side can be different distances away.
 */
export function offsetToNearestStep(songTime: number, track: Track, calibrationSeconds = 0): { step: number; offsetMs: number } {
  const before = Math.floor(stepPosition(songTime, track, calibrationSeconds));
  const sinceBefore = songTime - timeOfStep(before, track, calibrationSeconds);
  const untilAfter = timeOfStep(before + 1, track, calibrationSeconds) - songTime;
  // Halfway counts for the later step, as rounding always did.
  return untilAfter <= sinceBefore ? { step: before + 1, offsetMs: -untilAfter * 1000 } : { step: before, offsetMs: sinceBefore * 1000 };
}

/** The loop of the audio source in seconds of the file: where it starts and where it jumps back. */
export function loopPoints(track: Track): { start: number; end: number } {
  return { start: track.phase, end: track.phase + track.loopBeats * beatLength(track) };
}

/** A pair of readings of the two clocks taken together (AudioContext.getOutputTimestamp()). */
export type ClockPair = { contextTime: number; performanceMs: number };

/**
 * An input event carries a performance.now()-style timestamp. This turns it into audio-context time, using a
 * pair of readings taken together, and takes off the output latency: the sound the player reacted to left the
 * speakers `outputLatency` seconds after the context clock said so.
 */
export function eventToContextTime(eventMs: number, pair: ClockPair, outputLatency = 0): number {
  return pair.contextTime + (eventMs - pair.performanceMs) / 1000 - outputLatency;
}

/**
 * The track with its loop cut down to whole beats that fit in the decoded audio. A decoder can hand back a buffer a few
 * milliseconds shorter than the file was cut to; a loop end past the buffer would silently become the buffer end and the
 * loop would no longer be a whole number of beats, which is drift. Shortening to whole beats keeps the grid exact.
 */
export function fitLoop(track: Track, bufferSeconds: number): Track {
  const room = Math.floor((bufferSeconds - track.phase) / beatLength(track) + 1e-9);
  if (room < track.beatsPerBar) throw new Error("The audio is too short to loop");
  // Whole bars, so the loop also ends on a bar.
  const fits = Math.min(track.loopBeats, room);
  return { ...track, loopBeats: fits - (fits % track.beatsPerBar) };
}
