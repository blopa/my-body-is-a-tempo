// Builds the signed Android app and ships it to Google Play with gplay. docs/GOOGLE_PLAY.md has the whole story.
//
//   node scripts/release-android.mjs build                  the signed .aab (what Play takes)
//   node scripts/release-android.mjs apk                    a signed .apk, to install on a phone directly
//   node scripts/release-android.mjs check [--file AAB]     signature and offline policy scan
//   node scripts/release-android.mjs upload [options]       build, check, upload to a track
//       --track internal|alpha|beta|production              default: internal (testers only)
//       --rollout 0.1                                       staged rollout; required for production
//       --notes FILE                                        release notes (plain en-US text, or a JSON array)
//       --draft                                             leave the release as a draft. Play takes nothing else
//                                                           until the app's first release has been published
//       --skip-build                                        upload the .aab that is already built
//       --file AAB                                          upload this .aab (not to production)
//       --dry-run                                           check everything, say what would be uploaded
//   node scripts/release-android.mjs promote FROM TO [--rollout F]   move a release up (internal -> production ...)
//   node scripts/release-android.mjs rollout update F | halt | resume | complete [--track T]
//   node scripts/release-android.mjs status                 what is on each track
//
// It never changes the version: `npm version patch --no-git-tag-version` first.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { PACKAGE, gplay, gplayJson, withEdit } from "./lib/gplay.mjs";
import { versionCode } from "./lib/version.mjs";

const root = path.resolve(import.meta.dirname, "..");
const android = path.join(root, "android");
const AAB = path.join(android, "app/build/outputs/bundle/release/app-release.aab");
const APK = path.join(android, "app/build/outputs/apk/release/app-release.apk");
const TRACKS = ["internal", "alpha", "beta", "production"];

class UsageError extends Error {}
const fail = (message) => {
  throw new UsageError(message);
};
const note = (message) => console.log(`[release-android] ${message}`);

/** Splits `--track beta --dry-run` into flags and the plain words around them. */
function parse(argv, { values = [], switches = [] }) {
  const flags = {};
  const words = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) words.push(arg);
    else if (switches.includes(arg.slice(2))) flags[arg.slice(2)] = true;
    else if (values.includes(arg.slice(2))) {
      const value = argv[++i];
      if (value === undefined || value.startsWith("--")) fail(`${arg} needs a value.`);
      flags[arg.slice(2)] = value;
    } else fail(`Unknown option ${arg}.`);
  }
  return { flags, words };
}

const checkTrack = (track) => (TRACKS.includes(track) ? track : fail(`Unknown track "${track}" (${TRACKS.join(", ")}).`));
const checkFraction = (value) => (Number(value) > 0 && Number(value) <= 1 ? String(value) : fail("--rollout must be above 0 and at most 1."));

const version = () => JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;

const run = (command, args, options = {}) => execFileSync(command, args, { cwd: root, stdio: "inherit", ...options });

function gradle(task, output) {
  if (!existsSync(path.join(android, "keystore.properties"))) {
    fail("No release key: android/keystore.properties is missing (docs/GOOGLE_PLAY.md, Signing).");
  }
  // The app is served from the root: a base path left in the shell (the GitHub Pages build) would break every URL.
  const env = { ...process.env };
  delete env.NEXT_PUBLIC_BASE_PATH;
  env.ANDROID_HOME ||= path.join(homedir(), "Android/Sdk");
  // A failed build must not leave the previous one behind, looking fresh.
  rmSync(output, { force: true });
  note(`building ${version()} (versionCode ${versionCode(version())})`);
  run("npm", ["run", "build"], { env });
  run("npx", ["cap", "sync", "android"], { env });
  run("./gradlew", [task], { cwd: android, env });
  if (!existsSync(output)) fail(`The build finished but ${path.relative(root, output)} is missing.`);
  note(`built ${path.relative(root, output)}`);
}

/** Refuses a bundle that is unsigned or signed with Android's debug key: Play would, after spending the upload. */
function checkSignature(file) {
  const certificate = execFileSync("keytool", ["-J-Duser.language=en", "-printcert", "-jarfile", file], { encoding: "utf8" });
  const owner = /^Owner:.*$/m.exec(certificate)?.[0];
  if (!owner) fail(`${file} is not signed.`);
  if (/CN=Android Debug/i.test(owner)) fail(`${file} is signed with the Android debug key.`);
  note(`signed by ${owner.slice("Owner: ".length)}`);
}

/** Google's rules that can be checked without uploading. Errors stop; warnings are printed to be read. */
function preflight(file) {
  let report;
  try {
    report = gplayJson(["preflight", "--file", file, "--output", "json", "--fail-on", "error"]);
  } catch (error) {
    // It exits 1 when it finds an error, with the report still in the message.
    const start = error.message.indexOf("{");
    const end = error.message.lastIndexOf("}");
    if (start < 0) throw error;
    report = JSON.parse(error.message.slice(start, end + 1));
  }
  const findings = (report.findings ?? []).filter((f) => f.severity === "error" || f.severity === "warning");
  for (const f of findings) console.log(`  [${f.severity}] ${f.scanner}/${f.check}: ${f.message}${f.entry ? ` (${f.entry})` : ""}`);
  const errors = findings.filter((f) => f.severity === "error").length;
  if (errors) fail(`The preflight scan found ${errors} error(s).`);
  note("preflight scan: no errors");
}

function check(file) {
  if (!existsSync(file)) fail(`No bundle at ${file}. Run "build" first.`);
  checkSignature(file);
  preflight(file);
}

/** Play spends a versionCode even on a rejected upload, so look before sending. */
function checkVersionIsNew() {
  const highest = withEdit((edit) => {
    const bundles = gplayJson(["bundles", "list", ...edit.flags]).bundles ?? [];
    const tracks = gplayJson(["tracks", "list", ...edit.flags]).tracks ?? [];
    const released = tracks.flatMap((t) => (t.releases ?? []).flatMap((r) => r.versionCodes ?? []));
    return Math.max(0, ...bundles.map((b) => Number(b.versionCode)), ...released.map(Number));
  });
  const mine = versionCode(version());
  if (mine <= highest) fail(`versionCode ${mine} is not above the highest on Play (${highest}). Run: npm version patch --no-git-tag-version`);
  note(`versionCode ${mine} is new (Play's highest: ${highest || "none"})`);
}

function upload(argv) {
  const { flags, words } = parse(argv, { values: ["track", "rollout", "notes", "file"], switches: ["draft", "skip-build", "dry-run"] });
  if (words.length) fail(`Unexpected "${words[0]}".`);
  const track = checkTrack(flags.track ?? "internal");
  if (track === "production" && !flags.rollout && !flags.draft) fail("Production needs an explicit --rollout (1 is everyone). Start small: --rollout 0.1");
  const rollout = flags.rollout === undefined ? undefined : checkFraction(flags.rollout);
  if (track === "production" && flags.file) fail("--file is not allowed on production: let upload build it, or promote a tested release.");
  if (flags.notes && !existsSync(flags.notes)) fail(`No release notes file at ${flags.notes}.`);

  const file = flags.file ? path.resolve(flags.file) : AAB;
  if (!flags.file && !flags["skip-build"] && !flags["dry-run"]) gradle("bundleRelease", AAB);
  check(file);
  checkVersionIsNew();

  const args = ["release", "--package", PACKAGE, "--track", track, "--bundle", file, "--wait"];
  // A staged rollout is a release in progress; a draft is not rolling out at all.
  if (flags.draft) args.push("--status", "draft");
  else if (rollout) args.push("--rollout", rollout);
  if (flags.notes) args.push("--release-notes", `@${path.resolve(flags.notes)}`);
  if (flags["dry-run"]) return note(`dry run, nothing uploaded. Would run: gplay ${args.join(" ")}`);

  try {
    gplay(args, { show: true });
  } catch (error) {
    if (/draft app/i.test(error.message)) fail(`${error.message}\nThe app has not been published yet: upload again with --draft, then release it in Play Console.`);
    throw error;
  }
  note(`uploaded ${version()} to ${track}${flags.draft ? " as a draft" : ""}`);
}

function status() {
  withEdit((edit) => {
    for (const { track, releases = [] } of gplayJson(["tracks", "list", ...edit.flags]).tracks ?? []) {
      if (!releases.length) console.log(`${track.padEnd(11)} (nothing)`);
      for (const r of releases) {
        const share = r.userFraction ? ` at ${Math.round(r.userFraction * 100)}%` : "";
        console.log(`${track.padEnd(11)} ${r.name ?? "?"} (${(r.versionCodes ?? []).join(", ")}) ${r.status}${share}`);
      }
    }
  });
}

function promote(argv) {
  const { flags, words } = parse(argv, { values: ["rollout"] });
  if (words.length !== 2) fail("Usage: promote FROM TO [--rollout F]");
  const [from, to] = words.map(checkTrack);
  if (from === to) fail("FROM and TO are the same track.");
  if (to === "production" && !flags.rollout) fail("Promoting to production needs an explicit --rollout (1 is everyone).");
  const args = ["promote", "--package", PACKAGE, "--from", from, "--to", to];
  if (flags.rollout) args.push("--rollout", checkFraction(flags.rollout));
  gplay(args, { show: true });
}

function rollout(argv) {
  const { flags, words } = parse(argv, { values: ["track"] });
  const [action, fraction] = words;
  const track = checkTrack(flags.track ?? "production");
  const base = ["--package", PACKAGE, "--track", track];
  if (action === "update") gplay(["rollout", "update", ...base, "--rollout", checkFraction(fraction)], { show: true });
  else if (["halt", "resume", "complete"].includes(action)) gplay(["rollout", action, ...base], { show: true });
  else fail("Usage: rollout update F | halt | resume | complete [--track T]");
}

const commands = {
  build: () => gradle("bundleRelease", AAB),
  apk: () => gradle("assembleRelease", APK),
  check: (argv) => {
    const { flags } = parse(argv, { values: ["file"] });
    check(flags.file ? path.resolve(flags.file) : AAB);
  },
  upload,
  promote,
  rollout,
  status,
};

const [command, ...rest] = process.argv.slice(2);
try {
  if (!Object.hasOwn(commands, command ?? "")) {
    const header = readFileSync(import.meta.filename, "utf8").split("\nimport ")[0];
    fail(header.replace(/^\/\/ ?/gm, ""));
  }
  commands[command](rest);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
