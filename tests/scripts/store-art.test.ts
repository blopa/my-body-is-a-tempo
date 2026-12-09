// @vitest-environment node
// The pictures scripts/store-art.mjs made, as committed: Play refuses a wrong size only at upload time. And the app's
// identity, which is written in several places that have to agree.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config from "../../capacitor.config";
import { PACKAGE } from "../../scripts/lib/gplay.mjs";
import { versionCode } from "../../scripts/lib/version.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
/** Width and height from a PNG's header. */
const size = (file: string) => {
  const bytes = readFileSync(path.join(root, file));
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

describe.each(["en-US", "pt-BR"])("the store pictures in %s", (locale) => {
  const images = `android/play/metadata/${locale}/images`;

  it("has the icon and feature graphic at Play's sizes", () => {
    expect(size(`${images}/icon.png`)).toEqual([512, 512]);
    expect(size(`${images}/featureGraphic.png`)).toEqual([1024, 500]);
  });

  it.each(["phoneScreenshots", "sevenInchScreenshots", "tenInchScreenshots"])("has %s Play accepts", (type) => {
    const files = readdirSync(path.join(root, images, type));
    expect(files.length).toBeGreaterThanOrEqual(2);
    expect(files.length).toBeLessThanOrEqual(8);
    for (const name of files) {
      const [width, height] = size(`${images}/${type}/${name}`);
      expect(Math.min(width, height), name).toBeGreaterThanOrEqual(320);
      expect(Math.max(width, height), name).toBeLessThanOrEqual(3840);
      expect(Math.max(width, height) / Math.min(width, height), name).toBeLessThanOrEqual(2);
    }
  });
});

describe("the Android app", () => {
  it("has the three layers of its launcher icon", () => {
    for (const layer of ["background", "foreground", "monochrome"]) {
      expect(size(`android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_${layer}.png`)).toEqual([432, 432]);
    }
  });

  it("is the same package everywhere", () => {
    expect(config.appId).toBe(PACKAGE);
    expect(read("android/app/build.gradle")).toContain(`applicationId "${PACKAGE}"`);
  });

  it("takes its version from package.json, with the same sum as the release script", () => {
    expect(read("android/app/build.gradle")).toContain("versionCode major * 10000 + minor * 100 + patch");
    expect(versionCode(JSON.parse(read("package.json")).version)).toBeGreaterThan(0);
  });

  it("refuses to draw anything it was not asked for", () => {
    expect(() => execFileSync("node", [path.join(root, "scripts/store-art.mjs"), "video"], { stdio: "pipe" })).toThrow(/Usage/);
  });
});
