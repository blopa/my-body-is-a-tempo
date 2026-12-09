// The rows of the hero's sheet (actors/player.png, cut from the pack's Puny Characters): one column per facing, one row
// per frame of the walk cycle.
export const WALK_FRAME = { stand: 0, bob: 1, rightStep: 2, leftStep: 3 } as const;

/**
 * The row of the sheet to show. Running, the hero takes one step per block, left foot, then right, then left: never the
 * stand or bob frames, which put both feet down and make every block look like a shuffle. Standing still (a battle,
 * the countdown), it stands and bobs, one frame per beat.
 */
export function walkFrame(stepExact: number, running: boolean): number {
  const even = Math.floor(stepExact) % 2 === 0;
  if (running) return even ? WALK_FRAME.leftStep : WALK_FRAME.rightStep;
  return even ? WALK_FRAME.stand : WALK_FRAME.bob;
}
