import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/rng";
import { emptySave } from "@/lib/save";
import { MEMORY_PRICE, type ShopEntry, buyMemory, shopOffers } from "@/lib/shop";

const entries: ShopEntry[] = [
  { id: "w1", category: "work" },
  { id: "w2", category: "work" },
  { id: "p1", category: "project" },
  { id: "r1", category: "recognition" },
];

describe("shopOffers", () => {
  it("counts what is locked of each kind and says what the wallet pays for", () => {
    expect(shopOffers(entries, ["w1"], MEMORY_PRICE)).toEqual([
      { category: "work", left: 1, price: MEMORY_PRICE, affordable: true },
      { category: "project", left: 1, price: MEMORY_PRICE, affordable: true },
      { category: "recognition", left: 1, price: MEMORY_PRICE, affordable: true },
    ]);
    expect(shopOffers(entries, [], MEMORY_PRICE - 1).every((offer) => !offer.affordable)).toBe(true);
    expect(shopOffers(entries, ["r1"], 999).find((offer) => offer.category === "recognition")).toMatchObject({ left: 0, affordable: false });
  });
});

describe("buyMemory", () => {
  const rich = { ...emptySave(), wallet: 50, found: ["w1"] };

  it("spends the price and finds a locked entry of the kind picked", () => {
    const result = buyMemory(rich, entries, "work", createRng(1));
    expect(result?.id).toBe("w2");
    expect(result?.data.wallet).toBe(50 - MEMORY_PRICE);
    expect(result?.data.found).toEqual(["w1", "w2"]);
  });

  it("never sells an entry already found, so every one can be bought once", () => {
    let data = { ...emptySave(), wallet: MEMORY_PRICE * 10 };
    const bought: string[] = [];
    for (const category of ["work", "work", "project", "recognition"] as const) {
      const result = buyMemory(data, entries, category, createRng(bought.length));
      if (!result) throw new Error("should have bought");
      bought.push(result.id);
      data = result.data;
    }
    expect(new Set(bought)).toEqual(new Set(["w1", "w2", "p1", "r1"]));
    expect(buyMemory(data, entries, "work", createRng(9))).toBeNull();
  });

  it("spends nothing when the wallet is short or the kind is all found", () => {
    expect(buyMemory({ ...rich, wallet: MEMORY_PRICE - 1 }, entries, "project", createRng(1))).toBeNull();
    expect(buyMemory({ ...rich, found: ["p1"] }, entries, "project", createRng(1))).toBeNull();
  });
});
