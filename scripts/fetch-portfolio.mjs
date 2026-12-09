// Saves the blog's portfolio, the source of the Career Log, to content/portfolio/{lang}.json. Runs before dev and build.
//
// The blog (pablo.gg) serves its portfolio as /{lang}/portfolio.json (its JSON API). This reads it, keeps the part the
// game uses (lib/portfolio.ts checks it: a change on the blog's side that breaks the contract fails here, with a
// message) and writes it only when it changed. The files are committed, so tests and offline builds have something to
// read, and a portfolio edit shows up as a diff.
//
//   node scripts/fetch-portfolio.mjs             fetch; if the blog cannot be reached, keep the saved files (warns)
//   node scripts/fetch-portfolio.mjs --strict    never fall back (CI does this: it sets CI=true)
//   node scripts/fetch-portfolio.mjs --offline   do not fetch, only check the saved files (PORTFOLIO_OFFLINE=1)
//
// PORTFOLIO_API_BASE points it somewhere else than https://pablo.gg, PORTFOLIO_DIR saves somewhere else.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createJiti } from "jiti";

const root = process.cwd();
const jiti = createJiti(import.meta.url, { alias: { "@": root }, moduleCache: false });
const { PortfolioFetchError, fetchPortfolio, portfolioDir, portfolioFile, readPortfolio } = await jiti.import(path.join(root, "lib/portfolio.ts"));
const { locales } = await jiti.import(path.join(root, "lib/i18n.ts"));
const { BLOG_URL } = await jiti.import(path.join(root, "lib/site.ts"));

const args = process.argv.slice(2);
const strict = args.includes("--strict") || ["true", "1"].includes(process.env.CI ?? "");
const offline = args.includes("--offline") || process.env.PORTFOLIO_OFFLINE === "1";
const base = process.env.PORTFOLIO_API_BASE ?? BLOG_URL;
const dir = portfolioDir();
const rel = (file) => path.relative(root, file);

mkdirSync(dir, { recursive: true });
let failed = false;

for (const locale of locales) {
  const file = portfolioFile(locale, dir);
  const saved = existsSync(file);
  try {
    if (offline) {
      readPortfolio(locale, dir);
      console.log(`[fetch-portfolio] ${locale}: offline, using ${rel(file)}`);
      continue;
    }
    const body = `${JSON.stringify(await fetchPortfolio(base, locale), null, 2)}\n`;
    if (saved && readFileSync(file, "utf8") === body) console.log(`[fetch-portfolio] ${locale}: unchanged`);
    else {
      writeFileSync(file, body);
      console.log(`[fetch-portfolio] ${locale}: saved ${rel(file)}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A blog that is down, or that has not deployed the endpoint yet, is not the game's fault: a saved copy will do,
    // except in CI. A blog that answers with something else than the contract is never papered over.
    const canFallBack = error instanceof PortfolioFetchError && error.kind !== "invalid" && !strict && saved;
    if (canFallBack) {
      console.warn(`[fetch-portfolio] ${locale}: ${message}. Keeping the saved ${rel(file)}.`);
    } else {
      console.error(`[fetch-portfolio] ${locale}: ${message}`);
      failed = true;
    }
  }
}

process.exit(failed ? 1 : 0);
