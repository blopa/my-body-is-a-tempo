# My Body Is a Tempo (My resume as a game)

A rhythm dungeon runner that doubles as my interactive resume. Press a button on every beat while running through
three lanes, fight monsters on the beat, and every monster you beat unlocks a memory of my career (a job, a project,
a hackathon) in the **Career Log**.

**Play it: <https://blopa.github.io/my-body-is-a-tempo/>** (English and Portuguese, desktop or phone)

It started as the game version of my resume, inside my blog. The long story, with the code, is in the
[making-of post](https://pablo.gg/en/blog/coding/making-of-my-body-is-a-tempo-the-game-version-of-my-resume/). Now it
lives in its own repo, and the only thing it takes from the blog is the portfolio, through the blog's JSON API.

Next.js 16 (static export), Phaser 4, Tailwind 4, no backend, no analytics. MIT.

## Controls

Three buttons, pressed on every beat, that mean the same thing running and fighting: `←` or `A` moves one lane left,
`→` or `D` one lane right, and `↓`, `↑`, `S`, `W` or `Space` is Stay (keep the lane, keep the beat). `Esc` pauses. On a
phone the lower part of the screen is three thumb zones. A beat with no press breaks the combo, and so does a press off
the beat or a hit taken. A beat bar under the player shows the coming beats sliding in (red ones are strikes), for
anyone playing without sound.

A run started from the title begins with a **warm-up**: you stand still and press along with the music until you have
kept 8 beats in a row, or skip it. Then a countdown of five numbers, and the run starts on a bar line.

## Develop

Node 22 (`.nvmrc`).

```bash
npm install
npm run dev              # http://localhost:3000/en/
npm test                 # vitest
npm run lint
npm run typecheck
npm run build            # static export to out/
npm run test:e2e         # build + Playwright: a bot plays real runs (first time: npx playwright install chromium)
```

`npm run dev` and `npm run build` first run two scripts (`predev` / `prebuild`):

1. `scripts/fetch-portfolio.mjs` saves the blog's portfolio (see below).
2. `scripts/build-assets.mjs` checks everything in `content/` in both languages, and copies the art and sound to
   `public/assets/` (git-ignored). A problem fails the build and lists everything wrong at once.

## Where the Career Log comes from

The portfolio is not in this repo. It is my blog's, and the blog serves it as plain JSON:
`https://pablo.gg/{lang}/portfolio.json` (part of the blog's
[JSON API](https://github.com/blopa/new-pablo-gg#json-api)).

`npm run fetch-portfolio` reads it for `en` and `pt-br`, keeps the part the game uses (`work`, `featured`,
`projects`, `recognition`; `lib/portfolio.ts` checks the shape), and saves it to `content/portfolio/{lang}.json`. Those
files are **committed**, so tests and offline builds have something to read, and a portfolio edit shows up as a diff.
Never edit them by hand.

| Mode | When | If the blog can't be reached |
|------|------|------------------------------|
| default | `npm run dev`, `npm run build` | keeps the saved files and warns |
| `--strict` | CI (`CI=true` turns it on) | fails |
| `--offline` | `PORTFOLIO_OFFLINE=1` | doesn't ask, only checks the saved files |

A blog that answers with something that is **not** what `lib/portfolio.ts` expects always fails, in every mode: that
means the contract changed, and papering over it would put a memory with a hole in it in the game.
`PORTFOLIO_API_BASE` points the script somewhere else than `https://pablo.gg` (a local copy of the blog's `out/`, say).

### Editing the Career Log

The log is `content/career-log.json`: one line per memory, and each says **which piece of the portfolio** it shows, not
what it says:

```json
{ "id": "studocu-cookies", "kind": "work", "source": "studocu", "highlight": 2,
  "match": "Made Laravel and Next.js read and write",
  "title": { "en": "One session, two frameworks", "pt-br": "Uma sessão, dois frameworks" }, "major": true }
```

`kind` is `work`, `project` or `recognition`; `source` is the `id` of that entry in the portfolio; `highlight` is the
index of one of its highlights (leave it out to show the summary or description). The company, date, tags, link and the
text always come from the portfolio, in the page's language, so the game cannot say anything the portfolio does not.
Only the title is written here. `match` is the start of the English text: if the portfolio line is edited or
reordered, the build fails, so a memory never keeps a title that no longer fits. `major` memories are what bosses give
first. To add a memory, add a line; to hide one, remove it. Players' progress is by id, so keep ids stable.

**The ids are a contract with the blog.** The blog never renames a work, project or recognition `id`, and this repo
checks the rest. When I edit the portfolio on the blog and it breaks a memory, the weekly deploy (and the blog's deploy,
which pings this repo) fails with the memory and the line that no longer matches.

## How it works

The song is the clock: `lib/audio/transport.ts` plays a looping Web Audio source, and song time is read off the audio
clock as heard (the context's output timestamp, or `currentTime` minus the output latency without one), never summed
from frame deltas. The screen and the presses read that one clock, so a press on the beat you see is a press on the beat
you hear. Each track is cut to a whole number of bars, so the loop cannot drift.

A press is graded by its distance to the nearest beat (±60 ms perfect, ±120 ms good; `Relaxed timing` widens both by
half, and the timing offset can be calibrated by tapping along in Settings). A press acts at once (a move, a hit), and a
step is settled the moment it gets its press on the beat; a step with no press is settled when its late Good window is
over, and counts as a skipped beat. The dungeon hops one row on every beat. The music never speeds up: difficulty is
denser patterns, more monsters and shorter rests.

| Folder | What |
|--------|------|
| `lib/*.ts` | The rules, pure and unit-tested: `clock`, `timing`, `generator` (with its solvability check), `combat`, `run`, `scoring`, `career`, `discovery`, `save`, `controller` (a run against the clock) and `session` (loading, pausing, saving, telling the screens). |
| `lib/audio/` | The Web Audio transport, the synthesised sound effects and the silent fallback clock. |
| `lib/phaser/` | The scenes: they only draw what the controller's `view()` says. One scene, never restarted. |
| `lib/portfolio.ts`, `lib/site.ts` | The contract with the blog's API, and where the blog's pages are. |
| `components/` | The screens (title, tutorial, HUD, pause, settings, game over, Career Log, credits) and the three touch zones. |
| `content/` | Everything you edit: `tracks.json`, `enemies.json`, `patterns.json`, `environments.json`, `career-log.json`, `credits.json`, `i18n/`, `assets/`. `portfolio/` is written by `npm run fetch-portfolio`. |
| `app/` | `[lang]/` is the game (`/en/`, `/pt-br/`), `(redirect)/` is `/`, which picks a language. |
| `e2e/` | The Playwright bot. `?e2e=1` exposes the session to the tests, `?seed=7` fixes the dungeon. |

### Adding music

Tracks are in `tracks.json` (`id`, `name`, `file`, `bpm`, `beatsPerBar`, `stepEvery`, `groove`, `phaseHint`,
`detectedPhase`, `loopBars`, `artist`). `phaseHint` is where the first step really is in the MP3 (within one beat, or
one cycle of the groove): where the kick's click and the hi-hats sit on the grid. The bass body of a kick peaks tens of
milliseconds later, so a low-end detector alone reads the beat late, and a syncopated kick can fool it altogether.
`detectedPhase` is what `measurePhase` (the detector in `lib/phase.ts`, on the window the transport uses: 30 s starting a
whole number of beats past the first 8 s) finds on the MP3 as ffmpeg decodes it. At runtime the game measures the
decoded audio again, and the difference from `detectedPhase` is how far the browser's decoder shifted the file; the beat
is `phaseHint` moved by that shift. The shipped three come from the CC0 *Free Rhythm Game Music Pack 2* by Tricks & Traps.
To add one:

1. Put the WAV in a folder and add it to `TRACKS` in `scripts/encode-music.mjs` (id, file, BPM, bars to keep).
2. `npm run encode-music -- <folder>` (needs ffmpeg) measures where the first beat falls, cuts a whole number of bars
   starting on it, and writes `content/assets/music/<id>.mp3`. Pick a stretch without a breakdown: the tempo of these
   tracks drifts a little there, and the loop would not line up.
3. Add the entry to `tracks.json`, with `phaseHint` checked against the hi-hats and `detectedPhase` measured on the MP3.
   The `bpm` is the pulse a player taps along to, which is not always the tempo the track was made at: Drama's hi-hats
   tick at 86.67 (two thirds of the 130 an autocorrelation also finds). Use `"stepEvery": 2` for a track faster than
   about 150 BPM (a step is then two beats, which keeps it playable on a phone; the build refuses a step shorter than
   0.4 s). A track whose rhythm is not an even pulse gets a `groove`: a cycle of `beats` beats with a step at each of
   `steps` (in beats from the start of the cycle, starting at 0). Extended goes "DUM DUM, rest" every two beats at 120,
   the second hit a dotted eighth after the first, so it has `{ "beats": 2, "steps": [0, 0.75] }`. With a groove,
   `phaseHint` is the first hit of the cycle, a bar must hold whole cycles, the average step must still be 0.4 s and no
   two steps can be closer than 0.36 s (two relaxed Good windows).
4. Credit it in `content/assets/CREDITS.md` and `content/credits.json`, and check the license first.

### Adding enemies, patterns and looks

- **Enemies** (`enemies.json`): a `sprite` (a texture loaded in `lib/phaser/BootScene.ts`), `hp`, `damage` (half
  hearts), the `tier` it first appears in, and `phases`. A phase is a list of `cycles` played in order and repeated, one
  character per beat: `.` nothing, `0` `1` `2` a lane (left, middle, right), `p` the lane the player is in, `s` both
  sides, `l` left and middle, `r` middle and right. A strike is announced (a red lane) when it is read and lands two
  beats later: `"..p."` slams the player's lane every fourth beat. Every pattern must be dodgeable forever by a player
  moving one lane a beat, and the build checks it (`"lr"` is not). A press on the beat does 2 damage when perfect, 1 when
  good. A boss has several phases, each starting when its health falls to `fromHpFraction`.
- **Dungeon patterns** (`patterns.json`): rows of three characters, left to right: `.` empty, `s` spikes, `o` poison
  pool, `e` enemy (coins and hearts are added by the generator). A pattern must be crossable from any lane without a
  fight, changing lane at most once per row; the build checks that, and the generator checks every stretch it lays out.
- **Looks** (`environments.json`): a floor tint, torch color and background; the dungeon changes after each boss. New
  art goes in `content/assets/` and is loaded in `BootScene.ts`.
- **Words** are in `content/i18n/{en,pt-br}.json`; both languages must have every key. In the strings, `←`, `→` and `●`
  are drawn as the pack's keyboard keys (`components/KeyText.tsx`).
- **Screens** use the pack's *Theme Wood* nine-slice art (`.resume-ui` in `app/globals.css`), drawn at the canvas's whole
  zoom, and Press Start 2P. `ResumeGameApp` sets `--px` (one game pixel), `--tx` (the text's pixel) and `--ix` (the whole
  zoom of the key, heart and coin sprites in the text) from `lib/pixel.ts`. The font is drawn on an 8 px grid, so text
  sizes are multiples of 8 text pixels.
- **All text is React.** The Phaser scene draws the dungeon and nothing with letters.

## Build and deploy

`npm run build` writes a static site to `out/`. It needs a browser with Web Audio; without it the game still plays on a
silent clock.

The game is published on GitHub Pages at `https://blopa.github.io/my-body-is-a-tempo/`, so it is built with
`NEXT_PUBLIC_BASE_PATH=/my-body-is-a-tempo`. That one variable drives Next's `basePath` (`next.config.ts`) and
`lib/base-path.ts`, which covers what Next cannot prefix: plain `<img>` tags, the game's asset loader, and the
stylesheet, which never writes `url("/...")` but `var(--img-*)`, set on `<html>` by the layout (`lib/asset-base.ts`).
Without the variable (local builds, e2e, an app) everything is served from `/`.

- `.github/workflows/ci.yml`: lint, typecheck, test and build on pull requests.
- `.github/workflows/deploy.yml`: on push to `main`, on `repository_dispatch` (`portfolio-updated`, sent by the blog's
  deploy) and every Monday, it tests, builds and publishes `out/` with the official Pages actions. No secrets. Once, in
  the repo's Settings > Pages, set the source to **GitHub Actions**.

## Phone apps (later)

The plan is to wrap `out/` with [Capacitor](https://capacitorjs.com) for Android and iOS. The site is already built for
it: a pure static export, no server features, no base path in a local build, saves in `localStorage`, no network at
runtime (the portfolio is fetched at build time, so the app works offline). What will need care when it happens:

- The "Back to the blog" and portfolio links are plain same-tab links to `https://pablo.gg`. In a web view they would
  replace the game, so the app has to open them in the system browser (or hide them).
- Audio latency differs by device. Settings has a tap-along calibration; an app can read the real output latency.
- Safe areas (notches) and the system back button.
- Store assets and the CC0 credits screen the stores ask for (`content/credits.json` already has it).

## Saves

Progress (bests, the Career Log entries found, settings) lives in `localStorage` under `pablogg_resume_game_v1`, per
browser. The game moved from `pablo.gg` to `github.io`, which is another origin, so a save made on the old page does not
come along.

## Tests

Unit tests live in `tests/`, mirroring the source tree, and run with `npm test`. They cover the rules (beat maths,
timing windows, loop alignment, lane limits, generation and its solvability, enemy patterns, combat, scoring, Career Log
resolution, persistence), the session against a fake transport, the transport against a fake `AudioContext`, every
screen, and the contract with the blog (`lib/portfolio.ts`, `scripts/fetch-portfolio.mjs`). Portfolio-dependent tests
read `tests/fixtures/portfolio`, except the one that checks the real Career Log against the real saved portfolio. New code
needs tests. `npm run test:e2e` is not part of CI: it runs on a desktop and a phone-sized viewport.

## Credits and license

The code is [MIT](LICENSE). All art and sound effects come from the CC0 *Ninja Adventure Asset Pack* by Pixel-boy and
AAA, the hero from the CC0 *Puny Characters* by Shade, and the music from the CC0 *Free Rhythm Game Music Pack 2* by
Tricks & Traps. Sources, authors and licenses are in [`content/assets/CREDITS.md`](content/assets/CREDITS.md) and in the
in-game Credits screen (`content/credits.json`). Built with [Phaser](https://phaser.io) (MIT).
