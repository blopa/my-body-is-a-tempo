// What the game remembers between visits, in localStorage: bests, lifetime numbers, the Career Log entries found,
// the settings. Same shape of safety as lib/game/save.ts: every access is in try/catch and there is an in-memory
// fallback, so private windows and blocked storage still play.
import { type Settings, normalizeSettings } from "./settings";

export const SAVE_KEY = "pablogg_resume_game_v1";
export const SAVE_VERSION = 1;

export type Totals = { runs: number; coins: number; enemies: number; bosses: number; perfects: number; distance: number };
export type Best = { score: number; distance: number; combo: number };

export type SaveData = {
  version: typeof SAVE_VERSION;
  best: Best;
  totals: Totals;
  /** Ids of the Career Log entries found, in the order they were. */
  found: string[];
  /** Coins banked from finished runs, to spend in the shop (shop.ts). */
  wallet: number;
  settings: Settings;
  tutorialDone: boolean;
  /** The intro for newcomers (IntroScreen) was answered with Play. */
  introSeen: boolean;
};

export const emptySave = (): SaveData => ({
  version: SAVE_VERSION,
  best: { score: 0, distance: 0, combo: 0 },
  totals: { runs: 0, coins: 0, enemies: 0, bosses: 0, perfects: 0, distance: 0 },
  found: [],
  wallet: 0,
  settings: normalizeSettings(undefined),
  tutorialDone: false,
  introSeen: false,
});

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});

/** A save from anything stored: fields it knows kept, the rest empty. Null for a newer version than this code. */
export function migrate(raw: unknown): SaveData | null {
  if (typeof raw !== "object" || raw === null) return null;
  const input = raw as Record<string, unknown>;
  if (typeof input.version === "number" && input.version > SAVE_VERSION) return null;
  const best = record(input.best);
  const totals = record(input.totals);
  const found = Array.isArray(input.found) ? input.found.filter((id): id is string => typeof id === "string") : [];
  return {
    version: SAVE_VERSION,
    best: { score: count(best.score), distance: count(best.distance), combo: count(best.combo) },
    totals: {
      runs: count(totals.runs),
      coins: count(totals.coins),
      enemies: count(totals.enemies),
      bosses: count(totals.bosses),
      perfects: count(totals.perfects),
      distance: count(totals.distance),
    },
    // No duplicates, whatever was stored.
    found: [...new Set(found)],
    // A save from before the shop: the coins of every run so far are in the wallet.
    wallet: typeof input.wallet === "number" ? count(input.wallet) : count(totals.coins),
    settings: normalizeSettings(input.settings),
    tutorialDone: input.tutorialDone === true,
    // Someone who already did the tutorial knows what the game is.
    introSeen: input.introSeen === true || input.tutorialDone === true,
  };
}

export type SaveStore = {
  read(): SaveData;
  /** Applies a change and stores the result. */
  update(change: (data: SaveData) => SaveData): SaveData;
};

const browserStorage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

export function createSaveStore(getStorage: () => Storage | null = browserStorage): SaveStore {
  let memory: SaveData | null = null;

  const load = (): SaveData => {
    try {
      const text = getStorage()?.getItem(SAVE_KEY);
      if (text) {
        const parsed = migrate(JSON.parse(text));
        if (parsed) return parsed;
      }
    } catch {
      // Unreadable: start from what is in memory, or empty.
    }
    return memory ?? emptySave();
  };

  return {
    read() {
      memory = load();
      return memory;
    },
    update(change) {
      const next = change(load());
      memory = next;
      try {
        getStorage()?.setItem(SAVE_KEY, JSON.stringify(next));
      } catch {
        // Storage is full or blocked: the run goes on, and the memory copy keeps this visit's progress.
      }
      return next;
    },
  };
}

/** The save after a run ends: bests, totals, the coins banked, and the entries found (added once each). */
export function recordRun(
  data: SaveData,
  run: { score: number; distance: number; combo: number; coins: number; enemies: number; bosses: number; perfects: number; found: readonly string[] },
): SaveData {
  return {
    ...data,
    best: { score: Math.max(data.best.score, run.score), distance: Math.max(data.best.distance, run.distance), combo: Math.max(data.best.combo, run.combo) },
    totals: {
      runs: data.totals.runs + 1,
      coins: data.totals.coins + run.coins,
      enemies: data.totals.enemies + run.enemies,
      bosses: data.totals.bosses + run.bosses,
      perfects: data.totals.perfects + run.perfects,
      distance: data.totals.distance + run.distance,
    },
    found: [...new Set([...data.found, ...run.found])],
    wallet: data.wallet + run.coins,
  };
}
