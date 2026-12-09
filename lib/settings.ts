// The player's settings. Every field is clamped, so a hand-edited or old save cannot break the game.

export type Settings = {
  /** 0 to 1. */
  music: number;
  sfx: number;
  /** Milliseconds the beat is moved to match the player's speakers and screen: from the calibration. */
  calibrationMs: number;
  /** Wider timing windows. */
  relaxed: boolean;
  reducedMotion: boolean;
  /** The beat indicator on screen. */
  beatIndicator: boolean;
  /** The id of the track picked on the title screen. */
  track: string;
};

export const DEFAULT_SETTINGS: Settings = { music: 0.8, sfx: 0.8, calibrationMs: 0, relaxed: false, reducedMotion: false, beatIndicator: true, track: "toe" };

export const CALIBRATION_LIMIT_MS = 300;

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

/** Settings from anything (a parsed save, or nothing): known fields kept in range, the rest default. */
export function normalizeSettings(raw: unknown): Settings {
  const input = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    music: clamp(input.music, 0, 1, DEFAULT_SETTINGS.music),
    sfx: clamp(input.sfx, 0, 1, DEFAULT_SETTINGS.sfx),
    calibrationMs: Math.round(clamp(input.calibrationMs, -CALIBRATION_LIMIT_MS, CALIBRATION_LIMIT_MS, 0)),
    relaxed: bool(input.relaxed, DEFAULT_SETTINGS.relaxed),
    reducedMotion: bool(input.reducedMotion, DEFAULT_SETTINGS.reducedMotion),
    beatIndicator: bool(input.beatIndicator, DEFAULT_SETTINGS.beatIndicator),
    track: typeof input.track === "string" && input.track !== "" ? input.track : DEFAULT_SETTINGS.track,
  };
}

/**
 * The calibration from a tap-along: the player taps with the beat, and the median of how far each tap was from
 * the nearest beat (signed, milliseconds, late is positive) is the delay to take off.
 */
export function calibrationFromTaps(offsetsMs: readonly number[]): number {
  if (offsetsMs.length < 4) return 0;
  const sorted = [...offsetsMs].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(Math.min(CALIBRATION_LIMIT_MS, Math.max(-CALIBRATION_LIMIT_MS, median)));
}
