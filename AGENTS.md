## This is NOT the Next.js you know

This version has breaking changes: APIs, conventions, and file structure may all differ from your training data.
Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

## Project: My Body Is a Tempo

A rhythm dungeon runner that doubles as an interactive resume. Next.js 16 static export + Phaser 4 + Tailwind 4, MIT.
It used to live inside the pablo.gg blog; it reads that blog's portfolio through the blog's JSON API. Read `README.md`
first: it has the content format, the Career Log and the build/deploy setup.

### Commands

```bash
npm run dev              # dev server (fetches the portfolio first; falls back to the saved copy offline)
npm run build            # static export to out/
npm run lint
npm run typecheck
npm test                 # vitest (unit tests)
npm run test:e2e         # build + Playwright (a bot plays the real game)
npm run fetch-portfolio  # refresh content/portfolio/{en,pt-br}.json from https://pablo.gg
```

### Rules

- **Tests are mandatory.** Every new or changed module in `lib/`, `components/`, `app/` or `scripts/` needs unit tests
  in the same change (in `tests/`, mirroring the path), and a bug fix needs a regression test. Run `npm test`,
  `npm run lint`, `npm run typecheck` and `npm run build` before considering work done. Do not skip, delete or weaken
  tests to make them pass.
- **Pure static export.** No server-only features (no proxy, redirects, rewrites, dynamic routes without
  `generateStaticParams`). It must also work as the web content of a Capacitor (Android / iOS) app, served from the root.
- **Never write a root-absolute URL.** The site is served under a base path on GitHub Pages
  (`NEXT_PUBLIC_BASE_PATH=/my-body-is-a-tempo`), and from `/` locally and in an app. Use `withBase()` (`lib/base-path.ts`)
  for `<img>` and `fetch`, `ASSET_BASE` for game assets, and `var(--img-*)` in CSS (never `url("/...")`; a test checks it).
- **The portfolio is the blog's.** Never edit `content/portfolio/*.json` by hand: `npm run fetch-portfolio` writes
  them. The Career Log (`content/career-log.json`) points at portfolio entries by `id`, so those ids are a contract with
  the blog (`lib/portfolio.ts` checks the shape).
- No analytics, no cookie banner, no tracking. Saves live in `localStorage`.
- Both languages (`en`, `pt-br`) must stay in sync in `content/i18n/*.json` (the build checks it).
- Never put a raw `<script>` in `app/[lang]/layout.tsx` or a page under `[lang]`: changing the `[lang]` root param
  remounts the layout on the client and React errors on client-created scripts. The root redirect has its own root layout.
- Verify behavior in `out/` after `npm run build`, not only through unit tests, when touching `<head>`, routing or
  metadata, and build once with `NEXT_PUBLIC_BASE_PATH=/my-body-is-a-tempo` when touching anything that has a URL.
