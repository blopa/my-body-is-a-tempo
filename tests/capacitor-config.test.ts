import { describe, expect, it } from "vitest";
import config from "../capacitor.config";

describe("capacitor.config.ts", () => {
  it("gives the game the whole screen: no system bars, and no padding around a camera hole", () => {
    // Regression: Capacitor's own inset handling left a black band at the top of phones with a camera hole.
    expect(config.plugins?.SystemBars).toMatchObject({ hidden: true, insetsHandling: "disable" });
  });
});
