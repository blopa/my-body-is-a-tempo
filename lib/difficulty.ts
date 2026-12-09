// How hard a stretch of the dungeon is. The music never speeds up: difficulty is denser patterns, more kinds of
// enemy, shorter rests (generator.ts) and fewer hearts.

export const MAX_TIER = 3;
/** Rows of dungeon per tier. */
export const ROWS_PER_TIER = 60;

export const tierOfRow = (row: number) => Math.min(MAX_TIER, Math.max(0, Math.floor(row / ROWS_PER_TIER)));

/** Each floor of the dungeon (a new one after each boss) looks different: an index into the environments list. */
export const environmentIndex = (floor: number, count: number) => (count <= 0 ? 0 : floor % count);
