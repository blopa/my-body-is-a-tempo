// @vitest-environment node
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakePlay, root } from "./fake-play";

let play: ReturnType<typeof fakePlay>;
let dir: string;

const file = (name: string, body: string) => {
  mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  writeFileSync(path.join(dir, name), body);
};
const sha = (body: string) => createHash("sha256").update(body).digest("hex");
const run = (args: string[], answers = {}) => play.run("play-listing.mjs", args, { answers, env: { PLAY_DIR: dir } });

/** Play, already saying what the files say. */
const inStep = {
  "details get": { defaultLanguage: "en-US" },
  "listings list": { listings: [{ language: "en-US", title: "A Game", shortDescription: "Short", fullDescription: "Long" }] },
  "images list": { images: [{ sha256: sha("one") }, { sha256: sha("two") }] },
};
const writes = ["details patch", "listings update", "images delete-all", "images upload", "edits commit"];
const written = () => play.commands().filter((c) => writes.includes(c));

beforeEach(() => {
  play = fakePlay();
  dir = path.join(play.dir, "play");
  file("app.json", JSON.stringify({ defaultLanguage: "en-US" }));
  file("metadata/en-US/title.txt", "A Game");
  file("metadata/en-US/short_description.txt", "Short");
  file("metadata/en-US/full_description.txt", "Long");
  file("metadata/en-US/images/phoneScreenshots/01.png", "one");
  file("metadata/en-US/images/phoneScreenshots/02.png", "two");
});
afterEach(() => play.remove());

describe("scripts/play-listing.mjs", () => {
  it("finds nothing to do when Play matches the files", async () => {
    const result = await run(["up", "--yes", "--with-images"], inStep);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("Play already matches");
    expect(written()).toEqual([]);
  });

  it("plan shows the differences and changes nothing", async () => {
    file("metadata/en-US/title.txt", "A Better Game");
    file("metadata/pt-BR/title.txt", "Um Jogo");
    const result = await run(["plan"], inStep);
    expect(result.output).toContain("en-US: change (title)");
    expect(result.output).toContain("pt-BR: new listing (title)");
    expect(written()).toEqual([]);
    expect(play.commands().at(-1)).toBe("edits delete");
  });

  it("check has Google validate the changes, then throws them away", async () => {
    file("metadata/en-US/title.txt", "A Better Game");
    const result = await run(["check"], inStep);
    expect(result.status, result.output).toBe(0);
    expect(play.commands()).toEqual(expect.arrayContaining(["listings update", "edits validate", "edits delete"]));
    expect(play.commands()).not.toContain("edits commit");
  });

  it("up publishes nothing without --yes", async () => {
    file("metadata/en-US/title.txt", "A Better Game");
    const result = await run(["up"], inStep);
    expect(result.output).toContain("Nothing was published");
    expect(written()).toEqual([]);
  });

  it("up --yes sends the changes and commits them, keeping what has no file", async () => {
    file("metadata/en-US/title.txt", "A Better Game");
    const answers = { ...inStep, "listings list": { listings: [{ ...inStep["listings list"].listings[0], video: "https://youtu.be/x" }] } };
    const result = await run(["up", "--yes"], answers);
    expect(result.status, result.output).toBe(0);
    // `listings update` replaces the listing, so the video Play has goes along.
    expect(play.argsOf("listings update")[0]).toEqual(expect.arrayContaining(["--title", "A Better Game", "--short-description", "Short", "--video", "https://youtu.be/x"]));
    expect(written()).toEqual(["listings update", "edits commit"]);
    expect(play.commands()).not.toContain("edits delete");
  });

  it("holds the changes back from review when asked", async () => {
    file("app.json", JSON.stringify({ defaultLanguage: "en-US", contactWebsite: "https://pablo.gg" }));
    await run(["up", "--yes", "--no-review"], inStep);
    expect(play.argsOf("details patch")[0]).toContain('{"contactWebsite":"https://pablo.gg"}');
    expect(play.argsOf("edits commit")[0]).toContain("--changes-not-sent-for-review");
  });

  it("sends images only with --with-images, replacing the whole set in name order", async () => {
    file("metadata/en-US/images/phoneScreenshots/02.png", "new two");
    const without = await run(["up", "--yes"], inStep);
    expect(without.output).toContain("needs --with-images");
    expect(written()).toEqual([]);
    await run(["up", "--yes", "--with-images"], inStep);
    expect(written()).toEqual(["images delete-all", "images upload", "images upload", "edits commit"]);
    expect(play.argsOf("images upload").map((a) => path.basename(a.at(-1)!))).toEqual(["01.png", "02.png"]);
  });

  it("closes its edit when Play refuses a change", async () => {
    file("metadata/en-US/title.txt", "A Better Game");
    const result = await run(["up", "--yes"], { ...inStep, "listings update": { fails: "403 forbidden" } });
    expect(result.status).toBe(1);
    expect(result.output).toContain("403 forbidden");
    expect(play.commands().at(-1)).toBe("edits delete");
  });

  it("refuses text Play would not take, all problems at once, before asking Play anything", async () => {
    file("metadata/en-US/title.txt", "A title that is much too long for the store");
    file("metadata/en-US/short_description.txt", "Short\n");
    file("metadata/en-US/images/phoneScreenshots/02.png", "two");
    file("metadata/en-US/images/tenInchScreenshots/01.png", "alone");
    const result = await run(["plan"]);
    expect(result.status).toBe(1);
    expect(result.output).toContain("Play allows 30");
    expect(result.output).toContain("remove the newline");
    expect(result.output).toContain("Play wants 2 to 8");
    expect(play.calls()).toEqual([]);
  });

  it("pulls text edited in the console into the files", async () => {
    const result = await run(["pull"], { ...inStep, "listings list": { listings: [{ language: "de-DE", title: "Ein Spiel" }] } });
    expect(result.status, result.output).toBe(0);
    expect(readFileSync(path.join(dir, "metadata/de-DE/title.txt"), "utf8")).toBe("Ein Spiel");
    expect(JSON.parse(readFileSync(path.join(dir, "app.json"), "utf8"))).toEqual({ defaultLanguage: "en-US" });
    expect(written()).toEqual([]);
  });

  it("refuses an option it does not know", async () => {
    const result = await run(["up", "--force"]);
    expect(result.status).toBe(1);
    expect(result.output).toContain("Unknown option --force");
    expect(play.calls()).toEqual([]);
  });

  it("accepts the listing in this repo", async () => {
    const result = await play.run("play-listing.mjs", ["plan"], { env: { PLAY_DIR: path.join(root, "android/play") } });
    expect(result.status, result.output).toBe(0);
  });
});
