import { describe, expect, it } from "vitest";
import { versionCode } from "../../../scripts/lib/version.mjs";

describe("versionCode", () => {
  it("packs major, minor and patch so that newer always sorts higher", () => {
    expect(versionCode("1.0.0")).toBe(10000);
    expect(versionCode("1.2.3")).toBe(10203);
    expect(versionCode("1.99.99")).toBeLessThan(versionCode("2.0.0"));
  });

  it.each(["1.0", "1.0.0-beta", "v1.0.0", "1.100.0", "1.0.100"])("refuses %s", (version) => {
    expect(() => versionCode(version)).toThrow();
  });
});
