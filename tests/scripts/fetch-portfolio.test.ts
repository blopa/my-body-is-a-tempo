// @vitest-environment node
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { portfolioFixtures } from "../helpers";

const root = path.resolve(import.meta.dirname, "../..");
let dir: string;
let server: Server | null;

/** A blog that answers /{lang}/portfolio.json with what `serve` says for that language (a status and a body). */
const blog = async (serve: (lang: string) => { status: number; body: string }) => {
  server = createServer((request, response) => {
    const lang = request.url?.split("/")[1] ?? "";
    const { status, body } = serve(lang);
    response.writeHead(status, { "content-type": "application/json" }).end(body);
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

const fixture = (lang: string) => readFileSync(path.join(portfolioFixtures, `${lang}.json`), "utf8");

// Not execFileSync: the blog above lives in this process, which must stay free to answer.
const run = (base: string, ...args: string[]) =>
  new Promise<{ status: number; stdout: string; stderr: string }>((resolve) => {
    execFile(
      "node",
      [path.join(root, "scripts/fetch-portfolio.mjs"), ...args],
      // CI is blanked so a test of the lenient mode is not made strict by the machine it runs on.
      { cwd: root, env: { ...process.env, CI: "", PORTFOLIO_DIR: dir, PORTFOLIO_API_BASE: base } },
      (error, stdout, stderr) => resolve({ status: error ? ((error as { code?: number }).code ?? 1) : 0, stdout, stderr }),
    );
  });

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "fetch-portfolio-"));
  server = null;
});
afterEach(async () => {
  rmSync(dir, { recursive: true, force: true });
  await new Promise((resolve) => (server ? server.close(resolve) : resolve(null)));
});

describe("scripts/fetch-portfolio.mjs", () => {
  it("saves the blog's portfolio of each language, and says so when nothing changed the next time", async () => {
    const base = await blog((lang) => ({ status: 200, body: fixture(lang) }));
    const first = await run(base);
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout).toContain("en: saved");
    expect(first.stdout).toContain("pt-br: saved");
    expect(JSON.parse(readFileSync(path.join(dir, "pt-br.json"), "utf8")).work[0].id).toBe("acme");
    const second = await run(base);
    expect(second.stdout).toContain("en: unchanged");
    expect(second.stdout).toContain("pt-br: unchanged");
  });

  it("keeps only the part the game uses", async () => {
    const base = await blog((lang) => ({ status: 200, body: JSON.stringify({ ...JSON.parse(fixture(lang)), heading: "x", timeline: [] }) }));
    expect((await run(base)).status).toBe(0);
    expect(Object.keys(JSON.parse(readFileSync(path.join(dir, "en.json"), "utf8"))).sort()).toEqual(["featured", "projects", "recognition", "work"]);
  });

  it("keeps the saved files, with a warning, when the blog does not have the endpoint (yet)", async () => {
    for (const lang of ["en", "pt-br"]) cpSync(path.join(portfolioFixtures, `${lang}.json`), path.join(dir, `${lang}.json`));
    const before = readFileSync(path.join(dir, "en.json"), "utf8");
    const base = await blog(() => ({ status: 404, body: "" }));
    const result = await run(base);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain("answered 404. Keeping the saved");
    expect(readFileSync(path.join(dir, "en.json"), "utf8")).toBe(before);
  });

  it("keeps the saved files when the blog cannot be reached", async () => {
    for (const lang of ["en", "pt-br"]) cpSync(path.join(portfolioFixtures, `${lang}.json`), path.join(dir, `${lang}.json`));
    const base = await blog(() => ({ status: 200, body: "" }));
    await new Promise((resolve) => server!.close(resolve));
    const result = await run(base);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain("could not be reached");
  });

  it("fails when there is nothing saved to fall back on", async () => {
    const base = await blog(() => ({ status: 404, body: "" }));
    const result = await run(base);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("answered 404");
    expect(existsSync(path.join(dir, "en.json"))).toBe(false);
  });

  it("never falls back in --strict mode, which is what CI runs", async () => {
    for (const lang of ["en", "pt-br"]) cpSync(path.join(portfolioFixtures, `${lang}.json`), path.join(dir, `${lang}.json`));
    const base = await blog(() => ({ status: 404, body: "" }));
    expect((await run(base, "--strict")).status).toBe(1);
  });

  it("never falls back from an answer that broke the contract, and leaves the saved files alone", async () => {
    for (const lang of ["en", "pt-br"]) cpSync(path.join(portfolioFixtures, `${lang}.json`), path.join(dir, `${lang}.json`));
    const before = readFileSync(path.join(dir, "en.json"), "utf8");
    const base = await blog(() => ({ status: 200, body: JSON.stringify({ work: [{ id: "acme" }] }) }));
    const result = await run(base);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("work[0].name");
    expect(readFileSync(path.join(dir, "en.json"), "utf8")).toBe(before);
  });

  it("with --offline only checks the saved files, without asking the blog", async () => {
    for (const lang of ["en", "pt-br"]) cpSync(path.join(portfolioFixtures, `${lang}.json`), path.join(dir, `${lang}.json`));
    const ok = await run("http://127.0.0.1:1", "--offline");
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.stdout).toContain("offline");
    writeFileSync(path.join(dir, "en.json"), "{}");
    expect((await run("http://127.0.0.1:1", "--offline")).status).toBe(1);
  });
});
