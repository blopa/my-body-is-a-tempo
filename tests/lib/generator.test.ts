import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GATE, GATE_EVERY, GATE_FIRST, LANDING, LANDING_ROW, TRAINING_LANDING, avoidable, createGenerator, gapFor, isGate, isHazard, parseRow, reachable, solvable, type Pattern, type Row } from "@/lib/generator";

const patterns = JSON.parse(readFileSync(path.join(process.cwd(), "content", "patterns.json"), "utf8")) as Pattern[];
const rows = (...texts: string[]): Row[] => texts.map(parseRow);

describe("solvable and reachable", () => {
  it("lets the player stay or step one lane each row", () => {
    expect(reachable(rows(".s."), [1])).toEqual([0, 2]);
    expect(solvable(rows("o.o"), [1])).toBe(true);
  });

  it("fails when a full row blocks the way, or the gap is two lanes away", () => {
    expect(solvable(rows("sss"), [0, 1, 2])).toBe(false);
    // The only gap is lane 2, two lanes from the lane 0 the player is in.
    expect(solvable(rows("oo."), [0])).toBe(false);
  });

  it("only allows one lane change per row", () => {
    // From lane 0 the only open lane of this row is lane 2, two lanes away.
    expect(solvable(rows("oo."), [0])).toBe(false);
    expect(solvable(rows("o.."), [0])).toBe(true);
  });

  it("treats an enemy as something that blocks, but avoidable() asks for a path around it", () => {
    expect(avoidable(rows("ee."), [0, 1, 2])).toBe(true);
    expect(avoidable(rows("eee"), [0, 1, 2])).toBe(false);
    expect(solvable(rows("eee"), [0, 1, 2])).toBe(false);
  });

  it("rejects malformed rows", () => {
    expect(() => parseRow("..")).toThrow();
    expect(() => parseRow("..x")).toThrow();
  });
});

describe("the shipped patterns", () => {
  it("each one can be crossed without fighting when the player may start in any lane", () => {
    for (const pattern of patterns) {
      const parsed = pattern.rows.map(parseRow);
      expect(avoidable(parsed, [0, 1, 2]), pattern.id).toBe(true);
    }
  });

  it("have unique ids and a tier-0 pattern to start with", () => {
    expect(new Set(patterns.map((p) => p.id)).size).toBe(patterns.length);
    expect(patterns.some((p) => p.minTier === 0)).toBe(true);
  });
});

describe("createGenerator", () => {
  const make = (seed: number) => createGenerator({ patterns, seed, tierOf: (row) => Math.min(3, Math.floor(row / 60)) });

  it("is the same for the same seed", () => {
    const a = make(42);
    const b = make(42);
    for (let i = 0; i < 300; i++) expect(a.rowAt(i)).toEqual(b.rowAt(i));
  });

  it("can always be survived, and never forces a fight except at a gate: 3000 seeds, 120 rows each", () => {
    for (let seed = 0; seed < 3000; seed++) {
      const generator = make(seed);
      const all: Row[] = [];
      for (let i = 0; i < 120; i++) all.push(generator.rowAt(i));
      // A gate is fought where the player stands, and they can be anywhere after it: it counts as an open row.
      const open = all.map((row) => (isGate(row) ? parseRow("...") : row));
      expect(avoidable(open, [1]), `seed ${seed}`).toBe(true);
      expect(solvable(all, [1]), `seed ${seed}`).toBe(false);
    }
  });

  it("puts a gate early and then at a steady pace, with a free row before each one", () => {
    for (let seed = 0; seed < 200; seed++) {
      const generator = make(seed);
      const gates: number[] = [];
      for (let i = 0; i < 400; i++) if (isGate(generator.rowAt(i))) gates.push(i);
      expect(gates[0], `seed ${seed}`).toBeGreaterThan(GATE_FIRST);
      // The first gate waits for the pattern on the way to end: never more than a pattern and its gap late.
      expect(gates[0], `seed ${seed}`).toBeLessThanOrEqual(GATE_FIRST + 8);
      for (let i = 1; i < gates.length; i++) {
        expect(gates[i] - gates[i - 1], `seed ${seed}`).toBeGreaterThan(GATE_EVERY);
        expect(gates[i] - gates[i - 1], `seed ${seed}`).toBeLessThanOrEqual(GATE_EVERY + 8);
      }
      for (const at of gates) expect(generator.rowAt(at - 1).some((cell) => cell === "s" || cell === "o" || cell === "e"), `seed ${seed}`).toBe(false);
    }
  });

  it("makes no gate when told not to, and a gate is the only full row of monsters", () => {
    const generator = createGenerator({ patterns, seed: 3, tierOf: () => 3, gates: false });
    for (let i = 0; i < 400; i++) expect(isGate(generator.rowAt(i))).toBe(false);
    expect(isGate(GATE)).toBe(true);
    expect(isGate(parseRow("ee."))).toBe(false);
  });

  it("leaves gaps of rest between patterns, shorter as the tier goes up", () => {
    expect(gapFor(0)).toBe(3);
    expect(gapFor(3)).toBe(1);
    expect(gapFor(9)).toBe(1);
  });

  it("forgets old rows so memory stays flat", () => {
    const generator = make(1);
    for (let i = 0; i < 5000; i++) {
      generator.rowAt(i);
      generator.release(i - 10);
    }
    expect(generator.rowAt(5000)).toBeDefined();
  });
});

describe("floors and their bosses", () => {
  const tierOf = (row: number) => Math.min(3, Math.floor(row / 60));
  /** A generator whose gates hold a boss when `boss(n)` says so for the n-th gate made (0 first). */
  const withBosses = (seed: number, boss: (gate: number) => boolean) => {
    let made = 0;
    const generator = createGenerator({ patterns, seed, tierOf, stairsGate: () => boss(made++) });
    return { generator, asked: () => made };
  };
  const gatesOf = (generator: ReturnType<typeof createGenerator>, rows: number) => {
    const gates: number[] = [];
    for (let i = 0; i < rows; i++) if (isGate(generator.rowAt(i))) gates.push(i);
    return gates;
  };

  it("is one floor with no boss unless asked for one", () => {
    const generator = createGenerator({ patterns, seed: 7, tierOf });
    for (let i = 0; i < 400; i++) {
      generator.rowAt(i);
      expect(generator.guardsStairs(i)).toBe(false);
      expect(generator.floorOf(i)).toBe(0);
    }
  });

  it("a boss gate is followed by a calm landing with a coin up the middle, and the next floor starts right after it", () => {
    for (let seed = 0; seed < 200; seed++) {
      // Every other gate holds a boss.
      const { generator } = withBosses(seed, (gate) => gate % 2 === 1);
      const gates = gatesOf(generator, 400);
      const bosses = gates.filter((at) => generator.guardsStairs(at));
      expect(bosses, `seed ${seed}`).toEqual(gates.filter((_, i) => i % 2 === 1));
      expect(bosses.length, `seed ${seed}`).toBeGreaterThan(1);
      bosses.forEach((at, floor) => {
        expect(generator.floorOf(at), `seed ${seed}`).toBe(floor);
        for (let row = at + 1; row <= at + LANDING; row++) {
          expect(generator.rowAt(row), `seed ${seed} row ${row}`).toEqual(LANDING_ROW);
          expect(generator.floorOf(row), `seed ${seed} row ${row}`).toBe(floor);
        }
        const stairs = at + LANDING + 1;
        expect(generator.floorOf(stairs), `seed ${seed}`).toBe(floor + 1);
        // The first row of the new floor is a rest like after any gate: nothing waits at the bottom of the stairs.
        expect(generator.rowAt(stairs).some(isHazard), `seed ${seed}`).toBe(false);
      });
      // A regular gate has no landing and changes nothing.
      for (const at of gates.filter((gate) => !generator.guardsStairs(gate))) expect(generator.floorOf(at + LANDING + 1)).toBe(generator.floorOf(at));
    }
  });

  it("with a boss at every gate, the dungeon can still always be survived", () => {
    for (let seed = 0; seed < 1000; seed++) {
      const { generator } = withBosses(seed, () => true);
      const all: Row[] = [];
      for (let i = 0; i < 200; i++) all.push(generator.rowAt(i));
      const open = all.map((row) => (isGate(row) ? parseRow("...") : row));
      expect(avoidable(open, [1]), `seed ${seed}`).toBe(true);
    }
  });

  it("decides once per gate, when it makes it: reading the rows again asks nothing", () => {
    const { generator, asked } = withBosses(4, (gate) => gate === 1);
    const gates = gatesOf(generator, 300);
    const before = asked();
    expect(before).toBeGreaterThanOrEqual(gates.length);
    expect(before).toBeLessThanOrEqual(gates.length + 1);
    gatesOf(generator, 300);
    expect(asked()).toBe(before);
  });

  it("forgets the boss of a released row, but never which floor a row is on", () => {
    const { generator } = withBosses(9, (gate) => gate === 0);
    const [first] = gatesOf(generator, 200);
    expect(generator.guardsStairs(first)).toBe(true);
    generator.release(first + 1);
    expect(generator.guardsStairs(first)).toBe(false);
    expect(generator.floorOf(first)).toBe(0);
    expect(generator.floorOf(first + LANDING + 1)).toBe(1);
    expect(generator.floorStart(1)).toBe(first + LANDING + 1);
    expect(generator.floorStart(2)).toBeNull();
  });

  it("takes a longer landing when asked: the training room's, for the coach's last line", () => {
    const generator = createGenerator({ patterns, seed: 5, tierOf, stairsGate: () => true, landing: TRAINING_LANDING });
    const [gate] = gatesOf(generator, 100);
    for (let row = gate + 1; row <= gate + TRAINING_LANDING; row++) expect(generator.rowAt(row)).toEqual(LANDING_ROW);
    expect(generator.floorStart(1)).toBe(gate + TRAINING_LANDING + 1);
  });
});
