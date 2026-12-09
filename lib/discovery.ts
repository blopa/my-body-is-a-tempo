// Which Career Log entry a defeated enemy gives, if any. Never one already found until all are: then nothing.
import type { Rng } from "./rng";

export type Discoverable = { id: string; major: boolean };

/**
 * Whether a defeat unlocks an entry: the first defeat of a run always does, a boss and a gate always do,
 * any other one in four out of ten.
 */
export function shouldDiscover(options: { boss: boolean; gate?: boolean; defeatsThisRun: number; rng: Rng }): boolean {
  if (options.boss || options.gate || options.defeatsThisRun <= 1) return true;
  return options.rng.chance(0.4);
}

/** The id of the entry to unlock, or null when everything is found. A boss picks a major entry when one is left. */
export function pickDiscovery(options: { entries: readonly Discoverable[]; found: Iterable<string>; boss: boolean; rng: Rng }): string | null {
  const found = new Set(options.found);
  const pool = options.entries.filter((entry) => !found.has(entry.id));
  if (pool.length === 0) return null;
  const major = options.boss ? pool.filter((entry) => entry.major) : [];
  return options.rng.pick(major.length > 0 ? major : pool).id;
}
