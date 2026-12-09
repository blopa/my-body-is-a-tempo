// Shared by release-android.mjs and play-listing.mjs: how this repo talks to Google Play, through `gplay`
// (https://github.com/tamtom/play-console-cli). docs/GOOGLE_PLAY.md has the setup.
import { execFileSync } from "node:child_process";

export const PACKAGE = "com.werules.bodyisatempo";

/**
 * The gplay sign-in this repo uses. ~/.gplay/config.json is shared with other apps' repos, so every call names its
 * profile instead of trusting the machine's default. The plain GPLAY_PROFILE is not read: it may be exported for
 * another app. The default is the profile whose service account was given access to this app.
 *
 * @param {Record<string, string | undefined>} [env]
 */
export const profile = (env = process.env) => env.BODYISATEMPO_GPLAY_PROFILE || "musclog";

export class GplayError extends Error {}

// gplay signs in again on every run, and an upload is dozens of runs. A sign-in that never reached Google sent
// nothing, so running the command again is safe, also for one that changes something.
const SIGN_IN_DROPPED = /cannot fetch token: Post .*(TLS handshake timeout|i\/o timeout|connection reset|EOF)/;
const ATTEMPTS = 3;

/** Runs gplay and returns what it printed. `show` lets its output through to the terminal instead. */
export function gplay(args, { show = false } = {}) {
  const env = { ...process.env, GPLAY_PROFILE: profile(), GPLAY_NO_UPDATE: "1", GPLAY_NO_STAR_PROMPT: "1" };
  for (let attempt = 1; ; attempt++) {
    try {
      return execFileSync("gplay", args, { env, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", show ? "inherit" : "pipe", "pipe"] }) ?? "";
    } catch (error) {
      if (error.code === "ENOENT") throw new GplayError("gplay is not installed (docs/GOOGLE_PLAY.md, Setup).");
      const said = `${error.stderr ?? ""}${error.stdout ?? ""}`.trim();
      if (attempt < ATTEMPTS && SIGN_IN_DROPPED.test(said)) continue;
      throw new GplayError(`gplay ${args.slice(0, 2).join(" ")} failed (profile "${profile()}"):\n${said}`);
    }
  }
}

export const gplayJson = (args) => {
  const out = gplay(args);
  try {
    return JSON.parse(out);
  } catch {
    throw new GplayError(`gplay ${args.slice(0, 2).join(" ")} did not answer with JSON:\n${out}`);
  }
};

/**
 * Opens a Play edit (a draft of changes), hands it to `work`, and deletes it afterwards unless `work` committed it.
 * Play allows one open edit per app, so one left behind would be in the way of the next run and of the console.
 */
export function withEdit(work) {
  const { id } = gplayJson(["edits", "create", "--package", PACKAGE]);
  if (!id) throw new GplayError("gplay edits create gave no edit id.");
  let committed = false;
  const edit = {
    id,
    /** The flags every call inside the edit needs. */
    flags: ["--package", PACKAGE, "--edit", id],
    commit(extra = []) {
      gplay(["edits", "commit", "--package", PACKAGE, "--edit", id, ...extra]);
      committed = true;
    },
  };
  try {
    return work(edit);
  } finally {
    if (!committed) {
      try {
        gplay(["edits", "delete", "--package", PACKAGE, "--edit", id, "--confirm"]);
      } catch {
        // It expires by itself; the error that got us here matters more.
      }
    }
  }
}
