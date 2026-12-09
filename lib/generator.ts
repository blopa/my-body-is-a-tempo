// The endless dungeon, one row per step. Rows come from small hand-made patterns picked by difficulty, and
// every row set is checked by `solvable` so a run can always be survived: there is a path through the hazards
// that changes lane at most once per row. Deterministic for a seed.
//
// Fighting is the player's choice, except at a gate: from time to time a monster fills the whole row, and there is
// no way around it. The first gate comes early, so every run meets a monster (and its memory) within seconds.
//
// The dungeon has floors. The last gate of a floor guards the stairs down (in the dungeon its monster is the boss, in
// the tutorial's training room the training monster), and behind it is a short landing with nothing to dodge (a trail
// of coins up the middle) that ends at the stairs: the next floor starts on the row after the landing. Which gate guards
// the stairs is decided once, when the gate is made, so the stairs are in place long before the player gets there and
// a gate never turns into a boss on the screen.
import { CENTER_LANE, LANES, type Lane, moveLane } from "./lanes";
import { type Rng, createRng } from "./rng";

export type Cell = "." | "c" | "h" | "s" | "o" | "e";
/** . empty, c coin, h heart, s spikes, o poison pool, e enemy. */
export type Row = readonly [Cell, Cell, Cell];

/** What blocks the way: a trap (spikes or poison) or an enemy (an enemy can be fought, but it still stops you). */
export const isHazard = (cell: Cell) => cell === "s" || cell === "o" || cell === "e";

export type Pattern = {
  id: string;
  /** The first difficulty tier this pattern may appear in. */
  minTier: number;
  /** Rows, as strings of three characters from `Cell`. */
  rows: readonly string[];
};

export const parseRow = (text: string): Row => {
  if (text.length !== LANES || ![...text].every((c) => ".chsoe".includes(c))) throw new Error(`Bad dungeon row "${text}"`);
  return [text[0], text[1], text[2]] as unknown as Row;
};

/**
 * Can the player cross these rows? Starting from any lane in `from`, each row allows staying or moving one
 * lane, and the lane arrived at must not be a hazard. Returns the lanes reachable after the last row.
 */
export function reachable(rows: readonly Row[], from: readonly Lane[]): Lane[] {
  let lanes = new Set<Lane>(from);
  for (const row of rows) {
    const next = new Set<Lane>();
    for (const lane of lanes) {
      for (const direction of [0, -1, 1] as const) {
        const target = direction === 0 ? lane : moveLane(lane, direction);
        if (!isHazard(row[target])) next.add(target);
      }
    }
    lanes = next;
    if (lanes.size === 0) return [];
  }
  return [...lanes].sort() as Lane[];
}

/** Whether a path exists through `rows` from the lanes in `from`. */
export const solvable = (rows: readonly Row[], from: readonly Lane[]): boolean => reachable(rows, from).length > 0;

/** Whether a path exists that never meets an enemy: fighting is the player's choice. */
export function avoidable(rows: readonly Row[], from: readonly Lane[]): boolean {
  const withoutEnemies = rows.map((row) => row.map((cell) => (cell === "e" ? "o" : cell)) as unknown as Row);
  return solvable(withoutEnemies, from);
}

/** A monster across all three lanes: the one row the player cannot walk around. */
export const GATE: Row = ["e", "e", "e"];
export const isGate = (row: Row) => row.every((cell) => cell === "e");

/** The first gate comes after this many rows, and the next ones this many rows after each other. */
export const GATE_FIRST = 12;
export const GATE_EVERY = 40;
/** Rows of calm between a boss and the stairs down: time for the boss to sink and for the next floor to scroll in. */
export const LANDING = 4;
/** The training room's landing is longer: the coach's last line is read on it. */
export const TRAINING_LANDING = 6;
/** The landing: a coin on each row, up the middle, to the stairs. */
export const LANDING_ROW: Row = [".", "c", "."];

export type GeneratorOptions = {
  patterns: readonly Pattern[];
  /** Difficulty tier of a row index: more patterns open up and the gaps between them shrink. */
  tierOf: (row: number) => number;
  seed: number;
  /** Chance that a gap row carries a heart (decreases with tier). */
  heartChance?: (tier: number) => number;
  /** Where the gates go (GATE_FIRST and GATE_EVERY by default), or false for none. */
  gates?: { first: number; every: number } | false;
  /**
   * Asked as each gate is made: does it guard the stairs down (in the dungeon, is its monster the boss)? Such a gate is
   * followed by the landing and the stairs, and the next floor starts after them. Never, by default.
   */
  stairsGate?: () => boolean;
  /** Rows of the landing between that gate and the stairs: LANDING by default. */
  landing?: number;
};

export type Generator = {
  /** The row at an index; rows are produced in order and remembered only while the game still needs them. */
  rowAt(index: number): Row;
  /** Forgets the rows before `index`, so a long run does not grow memory. */
  release(index: number): void;
  /** The lanes the player could be in when row `index` starts, assuming a safe path so far. */
  readonly entry: readonly Lane[];
  /** Whether the gate at `index` guards the stairs down. False for any other row, and once the row is released. */
  guardsStairs(index: number): boolean;
  /** The floor a row is on: 0 until the first landing is over, then 1, and so on. Valid for rows already made. */
  floorOf(index: number): number;
  /** The first row of floor `floor` (1 or more) once it has been made, else null. */
  floorStart(floor: number): number | null;
};

const EMPTY: Row = [".", ".", "."];

/** Gaps between patterns shrink as the tiers go up: 3 rows of rest at first, 1 later. */
export const gapFor = (tier: number) => Math.max(1, 3 - tier);

export function createGenerator(options: GeneratorOptions): Generator {
  const rng: Rng = createRng(options.seed);
  const heartChance = options.heartChance ?? ((tier) => Math.max(0.04, 0.2 - tier * 0.03));
  const buffer = new Map<number, Row>();
  /** The rows that hold a gate guarding the stairs, while they are remembered. */
  const guards = new Set<number>();
  /** The first row of each floor after the first, in order: one per stairs, so a long run keeps only a handful. */
  const floorStarts: number[] = [];
  let produced = 0;
  // Lanes the player can stand in at the start of the next row to be produced.
  let lanes: Lane[] = [CENTER_LANE as Lane];
  const gates = options.gates === undefined ? { first: GATE_FIRST, every: GATE_EVERY } : options.gates;
  let nextGate = gates ? gates.first : Number.POSITIVE_INFINITY;

  const push = (row: Row) => buffer.set(produced++, row);

  const decorate = (row: Row): Row => {
    // Coins go on empty cells, mostly in a lane that stays safe; hearts are rare and only on a gap row.
    const cells = [...row] as Cell[];
    const free = ([0, 1, 2] as const).filter((lane) => cells[lane] === ".");
    if (free.length > 0 && rng.chance(0.55)) cells[rng.pick(free)] = "c";
    return cells as unknown as Row;
  };

  const produce = () => {
    if (gates && produced >= nextGate) {
      // A breath, then the gate. Whatever lane the player is in, they fight, and they can step anywhere during it.
      push(decorate(EMPTY));
      const stairs = options.stairsGate?.() === true;
      if (stairs) guards.add(produced);
      push(GATE);
      if (stairs) {
        // The landing, and the stairs: the next row is the first of the next floor.
        for (let i = 0; i < (options.landing ?? LANDING); i++) push(LANDING_ROW);
        floorStarts.push(produced);
      }
      lanes = [0, 1, 2];
      nextGate = produced + gates.every;
      return;
    }
    const tier = options.tierOf(produced);
    const eligible = options.patterns.filter((pattern) => pattern.minTier <= tier);
    // A bounded number of tries: a pattern that cannot be crossed from where the player may be is dropped.
    for (let attempt = 0; attempt < 12; attempt++) {
      const pattern = rng.pick(eligible);
      const rows = pattern.rows.map(parseRow);
      if (!avoidable(rows, lanes)) continue;
      const after = reachable(rows.map((row) => row.map((cell) => (cell === "e" ? "o" : cell)) as unknown as Row), lanes);
      const gap = gapFor(tier);
      for (let i = 0; i < gap; i++) {
        const row = rng.chance(heartChance(tier)) && i === 0 ? ([".", "h", "."] as const as Row) : decorate(EMPTY);
        push(row);
      }
      for (const row of rows) push(decorate(row));
      lanes = after;
      return;
    }
    // Nothing fitted (cannot happen with the shipped patterns, which the tests check): rest.
    for (let i = 0; i < 2; i++) push(EMPTY);
    lanes = [0, 1, 2];
  };

  return {
    rowAt(index) {
      while (produced <= index) produce();
      return buffer.get(index) ?? EMPTY;
    },
    release(index) {
      for (const key of buffer.keys()) if (key < index) buffer.delete(key);
      for (const key of guards) if (key < index) guards.delete(key);
    },
    get entry() {
      return lanes;
    },
    guardsStairs(index) {
      return guards.has(index);
    },
    floorStart(floor) {
      return floorStarts[floor - 1] ?? null;
    },
    floorOf(index) {
      let floor = 0;
      while (floor < floorStarts.length && floorStarts[floor] <= index) floor++;
      return floor;
    },
  };
}
