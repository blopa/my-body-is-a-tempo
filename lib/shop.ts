// The memory shop: coins banked from runs buy Career Log entries not found yet. The player picks a part of the career
// (work, projects, recognition) and gets one of its locked entries at random, so a purchase is still a surprise and
// fighting stays the main way in. Pure: the screen hands it the save and an Rng.
import type { CareerKind } from "./career";
import type { Rng } from "./rng";
import type { SaveData } from "./save";

/** Coins for one memory: about what a decent run brings home. */
export const MEMORY_PRICE = 20;

export const SHOP_KINDS: readonly CareerKind[] = ["work", "project", "recognition"];

export type ShopEntry = { id: string; category: CareerKind };

/** What the shop has of one kind: how many entries are still locked, and whether the wallet pays for one. */
export type ShopOffer = { category: CareerKind; left: number; price: number; affordable: boolean };

export function shopOffers(entries: readonly ShopEntry[], found: Iterable<string>, wallet: number): ShopOffer[] {
  const have = new Set(found);
  return SHOP_KINDS.map((category) => {
    const left = entries.filter((entry) => entry.category === category && !have.has(entry.id)).length;
    return { category, left, price: MEMORY_PRICE, affordable: left > 0 && wallet >= MEMORY_PRICE };
  });
}

/**
 * Buys a locked entry of `category`: the save with the coins spent and the entry found, and its id. Null when the
 * wallet is short or nothing of that kind is left, and then nothing is spent.
 */
export function buyMemory(data: SaveData, entries: readonly ShopEntry[], category: CareerKind, rng: Rng): { data: SaveData; id: string } | null {
  if (data.wallet < MEMORY_PRICE) return null;
  const have = new Set(data.found);
  const pool = entries.filter((entry) => entry.category === category && !have.has(entry.id));
  if (pool.length === 0) return null;
  const id = rng.pick(pool).id;
  return { data: { ...data, wallet: data.wallet - MEMORY_PRICE, found: [...data.found, id] }, id };
}
