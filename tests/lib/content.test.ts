import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gameStringProblems } from "@/lib/strings";
import { loadResumeGameContent, loadResumeGameStrings } from "@/lib/content";
import { fixtureDir } from "./fixture";

const real = path.join(process.cwd(), "content");

describe("loadResumeGameContent", () => {
  it("resolves the Career Log from the portfolio in the page's language", () => {
    const content = loadResumeGameContent("pt-br", fixtureDir());
    expect(content.entries.map((e) => e.id)).toEqual(["acme", "award"]);
    expect(content.entries[0]).toMatchObject({ title: "Anos de Acme", org: "Acme", category: "work", major: true });
    expect(content.entries[1]).toMatchObject({ category: "recognition", date: "2021" });
  });

  it("gives tracks, enemies, patterns, environments and credits in the page's language", () => {
    const en = loadResumeGameContent("en", fixtureDir());
    expect(en.tracks.length).toBeGreaterThanOrEqual(3);
    expect(en.enemies.some((e) => e.boss)).toBe(true);
    expect(en.patterns.length).toBeGreaterThan(5);
    expect(en.environments.length).toBeGreaterThan(0);
    // One look for the tutorial's training room, and at least one floor of the dungeon besides it.
    expect(en.environments.filter((e) => e.training)).toHaveLength(1);
    expect(en.environments.filter((e) => !e.training).length).toBeGreaterThan(0);
    expect(en.credits[0].what).toContain("Pixel-boy");
    expect(loadResumeGameContent("pt-br", fixtureDir()).credits[0].what).toContain("Pixel art de Pixel-boy");
  });

  it("fails loudly when the credits are broken", () => {
    const dir = fixtureDir();
    writeFileSync(path.join(dir, "credits.json"), "[]");
    expect(() => loadResumeGameContent("en", dir)).toThrow();
  });
});

describe("resume game strings", () => {
  it("have the same keys in both languages, none empty", () => {
    expect(gameStringProblems(real)).toEqual([]);
  });

  it("use the same {holes} in both languages", () => {
    const en = loadResumeGameStrings("en") as unknown as Record<string, string>;
    const pt = loadResumeGameStrings("pt-br") as unknown as Record<string, string>;
    const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const key of Object.keys(en)) expect(holes(pt[key]), key).toEqual(holes(en[key]));
  });
});
