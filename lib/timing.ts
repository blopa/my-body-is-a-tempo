// How good a press was, from how far it was from the beat.

export type Windows = { perfectMs: number; goodMs: number };
export type Judgement = "perfect" | "good" | "miss";

/** The starting windows: ±60 ms is perfect, ±120 ms is good. */
export const DEFAULT_WINDOWS: Windows = { perfectMs: 60, goodMs: 120 };
/** The assist for touch screens and slow displays: every window 50% wider. */
export const RELAXED_FACTOR = 1.5;

export const windowsFor = (relaxed: boolean, base: Windows = DEFAULT_WINDOWS): Windows =>
  relaxed ? { perfectMs: base.perfectMs * RELAXED_FACTOR, goodMs: base.goodMs * RELAXED_FACTOR } : base;

/** `offsetMs` is signed (early or late); the edge of a window still counts as inside it. */
export function judge(offsetMs: number, windows: Windows): Judgement {
  const distance = Math.abs(offsetMs);
  if (distance <= windows.perfectMs) return "perfect";
  if (distance <= windows.goodMs) return "good";
  return "miss";
}

/**
 * At most one accepted action per step. A press for a step that already took one is ignored (not a miss: a
 * double tap should not cost the combo). Steps only move forward.
 */
export class ActionGate {
  private last = Number.NEGATIVE_INFINITY;

  accept(step: number): boolean {
    if (step <= this.last) return false;
    this.last = step;
    return true;
  }

  reset() {
    this.last = Number.NEGATIVE_INFINITY;
  }
}
