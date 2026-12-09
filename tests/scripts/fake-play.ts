// A gplay (and a keytool) that never leaves the machine, for testing the Play scripts: it writes down every call and
// answers from a table. Anything not in the table answers `{}`.
import { execFile } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const root = path.resolve(import.meta.dirname, "../..");

/** What a command ("edits create", "preflight") answers: JSON, or a failure with this on stderr. */
export type Answers = Record<string, unknown | { fails: string }>;

const FAKE_GPLAY = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ args, profile: process.env.GPLAY_PROFILE }) + "\\n");
const answers = JSON.parse(fs.readFileSync(process.env.FAKE_ANSWERS, "utf8"));
const answer = answers[args.slice(0, 2).join(" ")] ?? answers[args[0]] ?? {};
if (answer.fails) { process.stderr.write(answer.fails); process.exit(1); }
process.stdout.write(JSON.stringify(answer));
`;

export function fakePlay() {
  const dir = mkdtempSync(path.join(tmpdir(), "fake-play-"));
  const log = path.join(dir, "calls.jsonl");
  const answersFile = path.join(dir, "answers.json");
  const tool = (name: string, body: string) => {
    writeFileSync(path.join(dir, name), body);
    chmodSync(path.join(dir, name), 0o755);
  };
  tool("gplay", FAKE_GPLAY);
  const signedBy = (owner: string | null) => tool("keytool", `#!/bin/sh\necho '${owner ? `Owner: ${owner}` : "Not a signed jar file"}'\n`);
  signedBy("CN=My Body Is a Tempo, O=Werules");

  const calls = (): { args: string[]; profile: string }[] =>
    existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];

  return {
    dir,
    signedBy,
    calls,
    /** "edits create", "listings update"... in the order they were called. */
    commands: () => calls().map(({ args }) => (args[1]?.startsWith("--") ? args[0] : `${args[0]} ${args[1]}`)),
    /** The arguments of every call to a command. */
    argsOf: (command: string) => calls().filter(({ args }) => `${args.slice(0, command.split(" ").length).join(" ")}` === command).map(({ args }) => args),
    run(script: string, args: string[], { answers = {}, env = {} }: { answers?: Answers; env?: Record<string, string> } = {}) {
      writeFileSync(answersFile, JSON.stringify({ "edits create": { id: "E1" }, ...answers }));
      return new Promise<{ status: number; output: string }>((resolve) => {
        execFile(
          "node",
          [path.join(root, "scripts", script), ...args],
          { cwd: root, env: { ...process.env, BODYISATEMPO_GPLAY_PROFILE: "", ...env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, FAKE_LOG: log, FAKE_ANSWERS: answersFile } },
          (error, stdout, stderr) => resolve({ status: error ? ((error as { code?: number }).code ?? 1) : 0, output: stdout + stderr }),
        );
      });
    },
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
