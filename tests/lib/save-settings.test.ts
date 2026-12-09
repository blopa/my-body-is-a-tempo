import { describe, expect, it } from "vitest";
import { SAVE_KEY, createSaveStore, emptySave, migrate, recordRun } from "@/lib/save";
import { CALIBRATION_LIMIT_MS, DEFAULT_SETTINGS, calibrationFromTaps, normalizeSettings } from "@/lib/settings";

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

describe("normalizeSettings", () => {
  it("defaults to the T.O.E. track", () => {
    expect(DEFAULT_SETTINGS.track).toBe("toe");
    expect(normalizeSettings({ track: "" }).track).toBe("toe");
  });

  it("fills defaults and clamps", () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ music: 4, sfx: -1, calibrationMs: 9999, relaxed: "yes" })).toMatchObject({ music: 1, sfx: 0, calibrationMs: CALIBRATION_LIMIT_MS, relaxed: false });
    expect(normalizeSettings({ calibrationMs: NaN }).calibrationMs).toBe(0);
  });
});

describe("calibrationFromTaps", () => {
  it("is the median of the offsets", () => {
    expect(calibrationFromTaps([40, 50, 60, 45, 55, 52, 48, 51])).toBe(51);
    expect(calibrationFromTaps([-30, -20, -25, -22])).toBe(-23);
  });

  it("ignores one wild tap, and needs enough taps", () => {
    expect(calibrationFromTaps([40, 42, 44, 41, 500])).toBe(42);
    expect(calibrationFromTaps([40, 50])).toBe(0);
  });
});

describe("migrate", () => {
  it("keeps what it knows and drops duplicates in found", () => {
    const data = migrate({ version: 1, best: { score: 9, distance: 3 }, found: ["a", "b", "a", 7], tutorialDone: true, extra: 1 });
    expect(data).toMatchObject({ best: { score: 9, distance: 3, combo: 0 }, found: ["a", "b"], tutorialDone: true });
  });

  it("remembers the intro was answered, and counts a done tutorial as having seen it", () => {
    expect(migrate({ version: 1 })?.introSeen).toBe(false);
    expect(migrate({ version: 1, introSeen: true })?.introSeen).toBe(true);
    expect(migrate({ version: 1, introSeen: "yes" })?.introSeen).toBe(false);
    expect(migrate({ version: 1, tutorialDone: true })?.introSeen).toBe(true);
  });

  it("refuses a newer version and non-objects", () => {
    expect(migrate({ version: 99 })).toBeNull();
    expect(migrate("nope")).toBeNull();
    expect(migrate(null)).toBeNull();
  });

  it("reads a save without a version (the first one)", () => {
    expect(migrate({ found: ["x"] })?.found).toEqual(["x"]);
  });

  it("keeps the wallet, and gives a save from before the shop every coin it ever collected", () => {
    expect(migrate({ version: 1, wallet: 12, totals: { coins: 300 } })?.wallet).toBe(12);
    expect(migrate({ version: 1, wallet: 0, totals: { coins: 300 } })?.wallet).toBe(0);
    expect(migrate({ version: 1, totals: { coins: 57 } })?.wallet).toBe(57);
    expect(migrate({ version: 1, wallet: -4 })?.wallet).toBe(0);
    expect(emptySave().wallet).toBe(0);
  });
});

describe("recordRun and the wallet", () => {
  it("banks the coins of the run", () => {
    const run = { score: 10, distance: 5, combo: 2, coins: 9, enemies: 1, bosses: 0, perfects: 3, found: [] };
    const once = recordRun({ ...emptySave(), wallet: 4 }, run);
    expect(once.wallet).toBe(13);
    expect(recordRun(once, run).wallet).toBe(22);
  });
});

describe("createSaveStore", () => {
  it("persists across stores (a reload)", () => {
    const storage = memoryStorage();
    createSaveStore(() => storage).update((d) => ({ ...d, found: ["a"] }));
    expect(createSaveStore(() => storage).read().found).toEqual(["a"]);
    expect(JSON.parse(storage.getItem(SAVE_KEY) as string).version).toBe(1);
  });

  it("starts empty when the stored text is corrupt", () => {
    const storage = memoryStorage({ [SAVE_KEY]: "{not json" });
    expect(createSaveStore(() => storage).read()).toEqual(emptySave());
  });

  it("keeps working in memory when storage is blocked or full", () => {
    const store = createSaveStore(() => null);
    store.update((d) => ({ ...d, found: ["a"] }));
    expect(store.read().found).toEqual(["a"]);
    const full = memoryStorage();
    full.setItem = () => {
      throw new Error("quota");
    };
    const store2 = createSaveStore(() => full);
    expect(() => store2.update((d) => ({ ...d, tutorialDone: true }))).not.toThrow();
    expect(store2.read().tutorialDone).toBe(true);
  });
});

describe("recordRun", () => {
  const run = { score: 500, distance: 80, combo: 12, coins: 7, enemies: 3, bosses: 1, perfects: 9, found: ["a", "b"] };

  it("raises the bests, adds the totals and the found entries", () => {
    const first = recordRun(emptySave(), run);
    expect(first.best).toEqual({ score: 500, distance: 80, combo: 12 });
    expect(first.totals).toMatchObject({ runs: 1, coins: 7, enemies: 3, bosses: 1, perfects: 9, distance: 80 });
    const second = recordRun(first, { ...run, score: 100, found: ["b", "c"] });
    expect(second.best.score).toBe(500);
    expect(second.totals.runs).toBe(2);
    expect(second.found).toEqual(["a", "b", "c"]);
  });
});
