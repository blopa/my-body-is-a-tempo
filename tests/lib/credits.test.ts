import { describe, expect, it } from "vitest";
import { isWebUrl, parseCredits } from "@/lib/credits";
import { readFileSync } from "node:fs";
import path from "node:path";

const text = (en: string) => ({ en, "pt-br": `${en} (pt)` });
const credit = (extra: object = {}) => ({ name: "Pack", what: text("Art"), url: "https://example.com/pack", ...extra });

describe("parseCredits", () => {
  it("reads a list of credits, with an optional license", () => {
    const { credits, errors } = parseCredits([credit(), credit({ name: "Engine", license: text("MIT") })]);
    expect(errors).toEqual([]);
    expect(credits.map((entry) => entry.name)).toEqual(["Pack", "Engine"]);
    expect(credits[0]).not.toHaveProperty("license");
    expect(credits[1].license).toEqual(text("MIT"));
  });

  it("needs a list with something in it", () => {
    expect(parseCredits({}).errors).toEqual(["credits.json: must be a list of { name, what, url, license? }"]);
    expect(parseCredits([]).errors).toEqual(["credits.json: credits: is empty: credit at least the art the game is made of"]);
  });

  it("names the credit and the field that is wrong, all at once", () => {
    const { credits, errors } = parseCredits([credit({ name: "Pack", what: { en: "Art" } }), credit({ name: "Engine", url: "javascript:alert(1)", color: "red" }), { what: text("x"), url: "https://a.b" }, 7]);
    expect(credits).toEqual([]);
    expect(errors).toEqual([
      'credits.json: credit "Pack": what is missing the pt-br text',
      'credits.json: credit "Engine": url must be a web link starting with https:// (got "javascript:alert(1)")',
      'credits.json: credit "Engine": color is not a field the game knows (it knows name, what, url, license)',
      "credits.json: credit #3: needs a name",
      "credits.json: credit #4: is not an object",
    ]);
  });

  it("refuses a license without both languages and a name used twice", () => {
    expect(parseCredits([credit({ license: { en: "MIT" } })]).errors).toEqual(['credits.json: credit "Pack": license is missing the pt-br text']);
    expect(parseCredits([credit(), credit()]).errors).toEqual(['credits.json: credit "Pack": appears twice']);
  });

  it("only lets web links through: the panel opens them in a new tab", () => {
    expect(isWebUrl("https://danieldiggle.itch.io/sunnyside")).toBe(true);
    expect(isWebUrl("http://example.com")).toBe(true);
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "/relative", "danieldiggle.itch.io", 5, undefined]) expect(isWebUrl(bad), String(bad)).toBe(false);
  });
});

describe("content/credits.json", () => {
  const raw = JSON.parse(readFileSync(path.join(process.cwd(), "content", "credits.json"), "utf8"));
  const { credits, errors } = parseCredits(raw);

  it("is valid", () => {
    expect(errors).toEqual([]);
  });

  it("credits the art, the hero, the music and the engine, each with its license", () => {
    expect(credits.map((entry) => entry.name)).toEqual(["Ninja Adventure Asset Pack", "Puny Characters", "Free Rhythm Game Music Pack 2", "Phaser"]);
    for (const entry of credits) expect(entry.license, entry.name).toBeDefined();
    expect(credits.find((entry) => entry.name === "Phaser")!.license).toEqual({ en: "MIT", "pt-br": "MIT" });
    for (const name of ["Ninja Adventure Asset Pack", "Puny Characters", "Free Rhythm Game Music Pack 2"]) {
      expect(credits.find((entry) => entry.name === name)!.license!.en, name).toBe("CC0");
    }
  });
});
