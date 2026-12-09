import { describe, expect, it } from "vitest";
import { type Discoverable, pickDiscovery, shouldDiscover } from "@/lib/discovery";
import { createRng } from "@/lib/rng";

const entries: Discoverable[] = Array.from({ length: 12 }, (_, i) => ({ id: `e${i}`, major: i % 4 === 0 }));

describe("pickDiscovery", () => {
  it("never repeats an entry until every one is found, then returns nothing", () => {
    const rng = createRng(5);
    const found: string[] = [];
    for (let i = 0; i < entries.length; i++) {
      const id = pickDiscovery({ entries, found, boss: false, rng });
      expect(id).not.toBeNull();
      expect(found).not.toContain(id);
      found.push(id as string);
    }
    expect(new Set(found).size).toBe(entries.length);
    expect(pickDiscovery({ entries, found, boss: false, rng })).toBeNull();
    expect(pickDiscovery({ entries, found, boss: true, rng })).toBeNull();
  });

  it("gives a boss a major entry while one is left, and anything after", () => {
    const rng = createRng(9);
    const majors = entries.filter((e) => e.major).map((e) => e.id);
    const found: string[] = [];
    for (let i = 0; i < majors.length; i++) {
      const id = pickDiscovery({ entries, found, boss: true, rng }) as string;
      expect(majors).toContain(id);
      found.push(id);
    }
    expect(majors).not.toContain(pickDiscovery({ entries, found, boss: true, rng }));
  });

  it("is deterministic for a seed", () => {
    const pick = () => pickDiscovery({ entries, found: [], boss: false, rng: createRng(77) });
    expect(pick()).toBe(pick());
  });

  it("does nothing with an empty log", () => {
    expect(pickDiscovery({ entries: [], found: [], boss: true, rng: createRng(1) })).toBeNull();
  });
});

describe("shouldDiscover", () => {
  it("always gives the first defeat of a run and every boss", () => {
    const rng = createRng(1);
    expect(shouldDiscover({ boss: false, defeatsThisRun: 1, rng })).toBe(true);
    expect(shouldDiscover({ boss: true, defeatsThisRun: 9, rng })).toBe(true);
    // A gate cannot be walked around, so it always pays.
    for (let i = 0; i < 50; i++) expect(shouldDiscover({ boss: false, gate: true, defeatsThisRun: 9, rng })).toBe(true);
  });

  it("gives about four in ten of the others", () => {
    const rng = createRng(3);
    let hits = 0;
    for (let i = 0; i < 5000; i++) if (shouldDiscover({ boss: false, defeatsThisRun: 5, rng })) hits++;
    expect(hits / 5000).toBeGreaterThan(0.36);
    expect(hits / 5000).toBeLessThan(0.44);
  });
});
