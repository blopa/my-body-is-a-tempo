// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flatKeys, gameDir, gameStringProblems, readGameStrings } from "@/lib/strings";

let dir: string;

const put = (locale: string, content: unknown) => {
  mkdirSync(path.join(dir, "i18n"), { recursive: true });
  writeFileSync(path.join(dir, "i18n", `${locale}.json`), typeof content === "string" ? content : JSON.stringify(content));
};

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "game-i18n-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe("loading the game strings", () => {
  it("reads one file per language, from the game's own folder", () => {
    put("en", { title: "Island", tabs: { posts: "Posts" } });
    put("pt-br", { title: "Ilha", tabs: { posts: "Posts" } });
    expect(readGameStrings("en", dir)).toEqual({ title: "Island", tabs: { posts: "Posts" } });
    expect(readGameStrings("pt-br", dir).title).toBe("Ilha");
  });

  it("looks in content/, or in GAME_DIR when it is set", () => {
    expect(gameDir()).toBe(path.join(process.cwd(), "content"));
    vi.stubEnv("GAME_DIR", dir);
    put("en", { title: "From the env" });
    expect(readGameStrings("en").title).toBe("From the env");
  });

  it("says which file is missing", () => {
    expect(() => readGameStrings("en", dir)).toThrow(/game strings for "en" are missing: .*i18n.en\.json/);
  });

  it("says which file is not valid JSON, or not an object", () => {
    put("en", "{ nope");
    expect(() => readGameStrings("en", dir)).toThrow(/en\.json is not valid JSON/);
    put("en", '["a"]');
    expect(() => readGameStrings("en", dir)).toThrow(/en\.json must be an object of strings/);
  });

});

describe("flatKeys", () => {
  it("lists the path of every string, nested ones included", () => {
    expect(flatKeys({ a: "x", b: { c: "y", d: { e: "z" } } }).sort()).toEqual(["a", "b.c", "b.d.e"]);
    expect(flatKeys({})).toEqual([]);
  });
});

describe("gameStringProblems", () => {
  it("has none when the languages hold the same strings", () => {
    put("en", { title: "Island", tabs: { posts: "Posts" } });
    put("pt-br", { title: "Ilha", tabs: { posts: "Posts" } });
    expect(gameStringProblems(dir)).toEqual([]);
  });

  it("names the file and the string that one language lacks, nested ones too", () => {
    put("en", { title: "Island", tabs: { posts: "Posts", quests: "Quests" } });
    put("pt-br", { title: "Ilha", tabs: { posts: "Posts" } });
    expect(gameStringProblems(dir)).toEqual(['content/i18n/pt-br.json: "tabs.quests" is missing (another language has it)']);
  });

  it("refuses a string that is empty or not a string", () => {
    put("en", { title: "Island", n: "x" });
    put("pt-br", { title: " ", n: 3 });
    expect(gameStringProblems(dir)).toEqual([
      'content/i18n/pt-br.json: "n" must be a string',
      'content/i18n/pt-br.json: "title" is empty',
    ]);
  });

  it("reports a missing language file instead of throwing, with the others still checked", () => {
    put("en", { title: "Island" });
    const problems = gameStringProblems(dir);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/game strings for "pt-br" are missing/);
  });

  it("passes for the real files", () => {
    expect(gameStringProblems()).toEqual([]);
  });
});
