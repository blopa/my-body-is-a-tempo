// Score, combo and multiplier. The combo counts presses on the beat in a row: a press off the beat, a beat with no
// press at all, or taking damage breaks it.

export type Score = { points: number; combo: number; bestCombo: number; perfects: number };

export const newScore = (): Score => ({ points: 0, combo: 0, bestCombo: 0, perfects: 0 });

/** x1, then one more every 8 in the combo, up to x4. */
export const multiplierFor = (combo: number) => Math.min(4, 1 + Math.floor(combo / 8));

export const POINTS = { perfect: 100, good: 50, coin: 10, enemy: 300, boss: 2000, row: 1 } as const;

/** A well-timed action: it adds to the combo, and pays by how good it was. */
export function succeed(score: Score, judgement: "perfect" | "good"): Score {
  const combo = score.combo + 1;
  return {
    points: score.points + POINTS[judgement] * multiplierFor(score.combo),
    combo,
    bestCombo: Math.max(score.bestCombo, combo),
    perfects: score.perfects + (judgement === "perfect" ? 1 : 0),
  };
}

/** A press off the beat, a skipped beat or a hit taken. */
export const fail = (score: Score): Score => (score.combo === 0 ? score : { ...score, combo: 0 });

/** Points that do not touch the combo: coins, the distance, a defeated enemy. */
export const award = (score: Score, kind: "coin" | "enemy" | "boss" | "row", count = 1): Score => ({
  ...score,
  points: score.points + POINTS[kind] * count * multiplierFor(score.combo),
});
