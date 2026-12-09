// The Play Store listing as files: android/play/ is what the store should say, and this makes it so.
//
//   node scripts/play-listing.mjs plan                    what differs from Play. Changes nothing
//   node scripts/play-listing.mjs check [--with-images]   rehearsal: Google validates the changes, then they are thrown away
//   node scripts/play-listing.mjs up --yes [--with-images] [--no-review]
//                                                         publish them (sent to Google review; --no-review holds them back)
//   node scripts/play-listing.mjs pull                    Play -> files, for text edited in the console (not images)
//
// android/play/app.json                                   contactEmail, contactPhone, contactWebsite, defaultLanguage
// android/play/metadata/<locale>/title.txt, short_description.txt, full_description.txt, video.txt
// android/play/metadata/<locale>/images/                  icon.png, featureGraphic.png, phoneScreenshots/,
//                                                         sevenInchScreenshots/, tenInchScreenshots/
// What has no file is left as Play has it. Images are only sent with --with-images, and a screenshot folder replaces
// the whole set on Play, in name order.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gplay, gplayJson, withEdit } from "./lib/gplay.mjs";

const playDir = () => process.env.PLAY_DIR ?? path.resolve(import.meta.dirname, "../android/play");

/** Listing field -> its file and Play's limit in characters. */
const TEXT = {
  title: { file: "title.txt", flag: "--title", limit: 30 },
  shortDescription: { file: "short_description.txt", flag: "--short-description", limit: 80 },
  fullDescription: { file: "full_description.txt", flag: "--full-description", limit: 4000 },
  video: { file: "video.txt", flag: "--video", limit: 500 },
};
const SINGLE_IMAGES = ["icon", "featureGraphic"];
const SCREENSHOTS = ["phoneScreenshots", "sevenInchScreenshots", "tenInchScreenshots"];
const DETAILS = ["contactEmail", "contactPhone", "contactWebsite", "defaultLanguage"];

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const isImage = (name) => /\.(png|jpe?g)$/i.test(name);

/** Everything android/play/ says, and everything wrong with it. */
function readLocal() {
  const dir = playDir();
  const problems = [];
  const detailsFile = path.join(dir, "app.json");
  const details = existsSync(detailsFile) ? readJson(detailsFile) : {};
  for (const key of Object.keys(details)) if (!DETAILS.includes(key)) problems.push(`app.json: unknown key "${key}"`);

  const metadata = path.join(dir, "metadata");
  const locales = {};
  for (const locale of existsSync(metadata) ? readdirSync(metadata).sort() : []) {
    const listing = {};
    for (const [field, { file, limit }] of Object.entries(TEXT)) {
      const full = path.join(metadata, locale, file);
      if (!existsSync(full)) continue;
      const text = readFileSync(full, "utf8");
      // Play stores no final newline: with one, the field would show as changed forever.
      if (text.endsWith("\n")) problems.push(`${locale}/${file}: remove the newline at the end`);
      if ([...text].length > limit) problems.push(`${locale}/${file}: ${[...text].length} characters, Play allows ${limit}`);
      listing[field] = text;
    }
    const images = {};
    for (const type of SINGLE_IMAGES) {
      const file = path.join(metadata, locale, "images", `${type}.png`);
      if (existsSync(file)) images[type] = [file];
    }
    for (const type of SCREENSHOTS) {
      const folder = path.join(metadata, locale, "images", type);
      const files = existsSync(folder) ? readdirSync(folder).filter(isImage).sort() : [];
      if (!files.length) continue;
      if (files.length < 2 || files.length > 8) problems.push(`${locale}/images/${type}: ${files.length} screenshots, Play wants 2 to 8`);
      images[type] = files.map((name) => path.join(folder, name));
    }
    locales[locale] = { listing, images };
  }
  return { details, locales, problems };
}

/** What would have to change on Play, as seen inside an open edit. */
function diff(edit, local) {
  const changes = [];
  const details = gplayJson(["details", "get", ...edit.flags]);
  const wanted = Object.fromEntries(Object.entries(local.details).filter(([key, value]) => (details[key] ?? "") !== value));
  if (Object.keys(wanted).length) changes.push({ kind: "details", details: wanted });

  const remote = Object.fromEntries((gplayJson(["listings", "list", ...edit.flags]).listings ?? []).map((l) => [l.language, l]));
  for (const [locale, { listing, images }] of Object.entries(local.locales)) {
    const current = remote[locale];
    const fields = Object.keys(listing).filter((field) => (current?.[field] ?? "") !== listing[field]);
    // `update` replaces the whole listing, so what has no file goes back as Play has it.
    if (fields.length) changes.push({ kind: "listing", locale, fields, isNew: !current, listing: { ...current, ...listing } });
    for (const [type, files] of Object.entries(images)) {
      // A language Play does not have yet has no images to ask about.
      const there = current ? (gplayJson(["images", "list", ...edit.flags, "--locale", locale, "--type", type]).images ?? []) : [];
      if (there.map((i) => i.sha256).join() !== files.map(sha256).join()) changes.push({ kind: "images", locale, type, files, replaces: there.length });
    }
  }
  return changes;
}

const describe = (change) => {
  if (change.kind === "details") return `app details: ${Object.entries(change.details).map(([k, v]) => `${k} = ${v}`).join(", ")}`;
  if (change.kind === "listing") return `${change.locale}: ${change.isNew ? "new listing" : "change"} (${change.fields.join(", ")})`;
  return `${change.locale} ${change.type}: upload ${change.files.length} image(s)${change.replaces ? `, replacing ${change.replaces}` : ""}`;
};

function apply(edit, change) {
  if (change.kind === "details") {
    gplay(["details", "patch", ...edit.flags, "--json", JSON.stringify(change.details)]);
  } else if (change.kind === "listing") {
    const flags = Object.entries(TEXT).flatMap(([field, { flag }]) => (change.listing[field] ? [flag, change.listing[field]] : []));
    gplay(["listings", "update", ...edit.flags, "--locale", change.locale, ...flags]);
  } else {
    const where = [...edit.flags, "--locale", change.locale, "--type", change.type];
    if (change.replaces) gplay(["images", "delete-all", ...where, "--confirm"]);
    for (const file of change.files) gplay(["images", "upload", ...where, "--file", file]);
  }
}

function lint() {
  const local = readLocal();
  if (local.problems.length) throw new Error(`Problems in ${playDir()}:\n  ${local.problems.join("\n  ")}`);
  return local;
}

/** Shows the changes and returns the ones to send: images only when asked for. */
function planned(edit, local, withImages) {
  const changes = diff(edit, local);
  if (!changes.length) console.log("Play already matches the files.");
  for (const change of changes) console.log(`  ${describe(change)}${change.kind === "images" && !withImages ? "  [skipped: needs --with-images]" : ""}`);
  return changes.filter((change) => withImages || change.kind !== "images");
}

const commands = {
  plan() {
    const local = lint();
    withEdit((edit) => void planned(edit, local, true));
    console.log("Nothing was changed.");
  },
  check(flags) {
    const local = lint();
    withEdit((edit) => {
      for (const change of planned(edit, local, flags.has("--with-images"))) apply(edit, change);
      gplay(["edits", "validate", ...edit.flags]);
    });
    console.log("Google accepted the changes. Nothing was published.");
  },
  up(flags) {
    const local = lint();
    withEdit((edit) => {
      const changes = planned(edit, local, flags.has("--with-images"));
      if (!changes.length) return;
      if (!flags.has("--yes")) return console.log("Nothing was published. Run again with --yes to publish the above.");
      for (const change of changes) apply(edit, change);
      edit.commit(flags.has("--no-review") ? ["--changes-not-sent-for-review"] : []);
      console.log("Published. Changes reach the store after Google's review.");
    });
  },
  pull() {
    withEdit((edit) => {
      const dir = playDir();
      const details = gplayJson(["details", "get", ...edit.flags]);
      mkdirSync(dir, { recursive: true });
      const kept = Object.fromEntries(DETAILS.filter((key) => details[key]).map((key) => [key, details[key]]));
      writeFileSync(path.join(dir, "app.json"), `${JSON.stringify(kept, null, 2)}\n`);
      for (const listing of gplayJson(["listings", "list", ...edit.flags]).listings ?? []) {
        const folder = path.join(dir, "metadata", listing.language);
        mkdirSync(folder, { recursive: true });
        for (const [field, { file }] of Object.entries(TEXT)) if (listing[field]) writeFileSync(path.join(folder, file), listing[field]);
        console.log(`pulled ${listing.language}`);
      }
    });
  },
};

const [command, ...rest] = process.argv.slice(2);
const flags = new Set(rest);
const unknown = rest.find((flag) => !["--with-images", "--yes", "--no-review"].includes(flag));
try {
  if (!Object.hasOwn(commands, command ?? "") || unknown) {
    throw new Error(`${unknown ? `Unknown option ${unknown}.\n` : ""}Usage: node scripts/play-listing.mjs plan | check [--with-images] | up --yes [--with-images] [--no-review] | pull`);
  }
  commands[command](flags);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
