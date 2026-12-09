// @vitest-environment node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { versionCode } from "../../scripts/lib/version.mjs";
import { fakePlay } from "./fake-play";

/** The versionCode of the version being released, whatever it is today. */
const current = String(versionCode(JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")).version));

let play: ReturnType<typeof fakePlay>;
let aab: string;
beforeEach(() => {
  play = fakePlay();
  aab = path.join(play.dir, "app.aab");
  writeFileSync(aab, "bundle");
});
afterEach(() => play.remove());

const run = (args: string[], options?: Parameters<ReturnType<typeof fakePlay>["run"]>[2]) => play.run("release-android.mjs", args, options);

describe("scripts/release-android.mjs upload", () => {
  it("checks the bundle and the version, then releases to the internal track", async () => {
    const result = await run(["upload", "--file", aab]);
    expect(result.status, result.output).toBe(0);
    expect(play.commands()).toEqual(["preflight", "edits create", "bundles list", "tracks list", "edits delete", "release"]);
    expect(play.argsOf("release")[0]).toEqual(["release", "--package", "com.werules.bodyisatempo", "--track", "internal", "--bundle", aab, "--wait"]);
  });

  it("signs in as its own gplay profile, whatever GPLAY_PROFILE says, unless told with its own variable", async () => {
    await run(["upload", "--file", aab], { env: { GPLAY_PROFILE: "someone-else" } });
    expect(new Set(play.calls().map((c) => c.profile))).toEqual(new Set(["musclog"]));
    await run(["status"], { env: { BODYISATEMPO_GPLAY_PROFILE: "tempo" } });
    expect(play.calls().at(-1)?.profile).toBe("tempo");
  });

  it("can leave the release as a draft, which Play requires before the app's first publication", async () => {
    await run(["upload", "--file", aab, "--draft"]);
    expect(play.argsOf("release")[0]).toContain("draft");
  });

  it("passes release notes on", async () => {
    const notes = path.join(play.dir, "notes.txt");
    writeFileSync(notes, "First release");
    await run(["upload", "--file", aab, "--track", "beta", "--rollout", "0.5", "--notes", notes]);
    expect(play.argsOf("release")[0]).toEqual(expect.arrayContaining(["--track", "beta", "--rollout", "0.5", "--release-notes", `@${notes}`]));
  });

  it("uploads nothing on a dry run", async () => {
    const result = await run(["upload", "--file", aab, "--dry-run"]);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("dry run, nothing uploaded");
    expect(play.argsOf("release")).toEqual([]);
  });

  it.each([
    ["production without a rollout", ["upload", "--track", "production"], "--rollout"],
    ["a given file on production", ["upload", "--track", "production", "--rollout", "0.1", "--file", "x.aab"], "--file is not allowed"],
    ["an unknown track", ["upload", "--track", "prod"], "Unknown track"],
    ["a rollout over 1", ["upload", "--rollout", "5"], "above 0 and at most 1"],
    ["a mistyped option", ["upload", "--dryrun"], "Unknown option"],
    ["notes that do not exist", ["upload", "--notes", "nope.txt"], "No release notes file"],
  ])("refuses %s before touching Play", async (_, args, message) => {
    const result = await run(args);
    expect(result.status).toBe(1);
    expect(result.output).toContain(message);
    expect(play.calls()).toEqual([]);
  });

  it.each([
    ["the debug key", "C=US, O=Android, CN=Android Debug", "debug key"],
    ["nothing", null, "not signed"],
  ])("refuses a bundle signed with %s", async (_, owner, message) => {
    play.signedBy(owner);
    const result = await run(["upload", "--file", aab]);
    expect(result.status).toBe(1);
    expect(result.output).toContain(message);
    expect(play.argsOf("release")).toEqual([]);
  });

  it("stops on an error from the policy scan, and shows it", async () => {
    const report = { findings: [{ severity: "error", scanner: "policy", check: "target_sdk", message: "too old" }] };
    const result = await run(["upload", "--file", aab], { answers: { preflight: { fails: JSON.stringify(report) } } });
    expect(result.status).toBe(1);
    expect(result.output).toContain("policy/target_sdk: too old");
    expect(play.argsOf("release")).toEqual([]);
  });

  it.each([
    ["on a track", { "tracks list": { tracks: [{ track: "internal", releases: [{ versionCodes: [current] }] }] } }],
    ["uploaded but not released", { "bundles list": { bundles: [{ versionCode: 999999 }] } }],
  ])("refuses a versionCode Play already has %s, and closes its edit", async (_, answers) => {
    const result = await run(["upload", "--file", aab], { answers });
    expect(result.status).toBe(1);
    expect(result.output).toContain("npm version patch");
    expect(play.commands()).toContain("edits delete");
    expect(play.argsOf("release")).toEqual([]);
  });

  it("says to use --draft when Play refuses because the app was never published", async () => {
    const result = await run(["upload", "--file", aab], { answers: { release: { fails: "Only releases with status draft may be created on draft app." } } });
    expect(result.status).toBe(1);
    expect(result.output).toContain("upload again with --draft");
  });
});

describe("scripts/release-android.mjs", () => {
  it("shows how to use it when asked for nothing it knows", async () => {
    const result = await run(["deploy"]);
    expect(result.status).toBe(1);
    expect(result.output).toContain("release-android.mjs upload");
  });

  it("says what is on each track", async () => {
    const tracks = [{ track: "production" }, { track: "internal", releases: [{ name: "1.0.0", versionCodes: ["10000"], status: "inProgress", userFraction: 0.1 }] }];
    const result = await run(["status"], { answers: { "tracks list": { tracks } } });
    expect(result.output).toContain("production  (nothing)");
    expect(result.output).toContain("internal    1.0.0 (10000) inProgress at 10%");
    expect(play.commands().at(-1)).toBe("edits delete");
  });

  it("promotes between tracks, but to production only with a rollout", async () => {
    expect((await run(["promote", "internal", "production"])).status).toBe(1);
    expect(play.calls()).toEqual([]);
    await run(["promote", "internal", "production", "--rollout", "0.1"]);
    expect(play.argsOf("promote")[0]).toEqual(["promote", "--package", "com.werules.bodyisatempo", "--from", "internal", "--to", "production", "--rollout", "0.1"]);
  });

  it("moves, stops and finishes a staged rollout", async () => {
    await run(["rollout", "update", "0.5"]);
    await run(["rollout", "halt", "--track", "beta"]);
    expect(play.argsOf("rollout")).toEqual([
      ["rollout", "update", "--package", "com.werules.bodyisatempo", "--track", "production", "--rollout", "0.5"],
      ["rollout", "halt", "--package", "com.werules.bodyisatempo", "--track", "beta"],
    ]);
    expect((await run(["rollout", "faster"])).status).toBe(1);
  });
});
