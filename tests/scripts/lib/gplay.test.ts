// @vitest-environment node
import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gplay, profile } from "../../../scripts/lib/gplay.mjs";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));
const run = vi.mocked(execFileSync);

const fails = (stderr: string) => () => {
  throw Object.assign(new Error("exit 1"), { stderr });
};
const dropped = fails('Error: oauth2: cannot fetch token: Post "https://oauth2.googleapis.com/token": net/http: TLS handshake timeout');

// Most calls are covered through the scripts that make them (release-android, play-listing).
describe("the gplay profile", () => {
  it("is this repo's choice, never the shell's GPLAY_PROFILE, which may be another app's", () => {
    expect(profile({})).toBe("musclog");
    expect(profile({ GPLAY_PROFILE: "pixelrewind" })).toBe("musclog");
    expect(profile({ BODYISATEMPO_GPLAY_PROFILE: "tempo" })).toBe("tempo");
  });
});

describe("a sign-in that drops", () => {
  beforeEach(() => void run.mockReset());

  it("is tried again, since nothing was sent", () => {
    run.mockImplementationOnce(dropped).mockImplementationOnce(dropped).mockReturnValue("done");
    expect(gplay(["images", "upload"])).toBe("done");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("is given up on after three attempts", () => {
    run.mockImplementation(dropped);
    expect(() => gplay(["images", "upload"])).toThrow("TLS handshake timeout");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("is the only failure tried again", () => {
    for (const said of ["Error: 403 Forbidden", 'oauth2: cannot fetch token: 400 Bad Request {"error":"invalid_grant"}', 'Post "https://androidpublisher.googleapis.com/upload": net/http: TLS handshake timeout']) {
      run.mockReset().mockImplementation(fails(said));
      expect(() => gplay(["edits", "commit"])).toThrow("gplay edits commit failed");
      expect(run).toHaveBeenCalledTimes(1);
    }
  });
});
