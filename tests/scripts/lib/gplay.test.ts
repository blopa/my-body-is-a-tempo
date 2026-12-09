import { describe, expect, it } from "vitest";
import { profile } from "../../../scripts/lib/gplay.mjs";

// The calls themselves are covered through the scripts that make them (release-android, play-listing).
describe("the gplay profile", () => {
  it("is this repo's choice, never the shell's GPLAY_PROFILE, which may be another app's", () => {
    expect(profile({})).toBe("musclog");
    expect(profile({ GPLAY_PROFILE: "pixelrewind" })).toBe("musclog");
    expect(profile({ BODYISATEMPO_GPLAY_PROFILE: "tempo" })).toBe("tempo");
  });
});
