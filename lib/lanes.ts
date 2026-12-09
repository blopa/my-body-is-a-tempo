// Three lanes, 0 (left) to 2 (right). A move never leaves them.

export const LANES = 3;
export const CENTER_LANE = 1;
export type Lane = 0 | 1 | 2;

/** One lane to the left or right, held inside the track. */
export function moveLane(lane: Lane, direction: -1 | 1): Lane {
  return Math.min(LANES - 1, Math.max(0, lane + direction)) as Lane;
}
