import { type Page, expect, test } from "@playwright/test";
import { startBot, view } from "./bot";

const URL = "/en/?seed=3&e2e=1";

async function open(page: Page, url = URL) {
  await page.goto(url);
  await page.getByRole("button", { name: "Got it!" }).click({ timeout: 3000 }).catch(() => {});
  // A first visit opens on the intro for newcomers (its own test below): Escape closes it to the title.
  const intro = page.getByRole("button", { name: "Sounds good" });
  await expect(intro.or(page.getByRole("button", { name: "Play", exact: true }))).toBeEnabled();
  if (await intro.isVisible()) await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
}

/** Starts a real run: Play, then skip the tutorial (a first visit starts with it). */
async function startRun(page: Page) {
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Skip tutorial" }).click();
  await expect(page.getByRole("button", { name: /^(← )?Left$/ })).toBeVisible();
}

test("opens on a title screen that puts Play first and fits the screen", async ({ page }) => {
  await open(page);
  // The page's own h1 is for screen readers; the big title on the screen is the h2.
  await expect(page.getByRole("heading", { name: "My Body Is a Tempo", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "My Body Is a Tempo", level: 1 })).toBeAttached();
  expect(await page.locator("canvas").count()).toBe(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const play = await page.getByRole("button", { name: "Play", exact: true }).boundingBox();
  const viewport = page.viewportSize();
  expect(play && viewport && play.y + play.height <= viewport.height).toBe(true);
});

test("a first visit opens on an intro: Sounds good starts the tutorial, and the portfolio is the other choice", async ({ page }) => {
  await page.goto(URL);
  await page.getByRole("button", { name: "Got it!" }).click({ timeout: 3000 }).catch(() => {});
  const intro = page.getByRole("dialog", { name: "My Body Is a Tempo" });
  await expect(intro).toContainText("Reading a bunch of text is indeed very boring.");
  await expect(intro.getByRole("link", { name: "Nah, take me to your portfolio" })).toHaveAttribute("href", "https://pablo.gg/en/portfolio/");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeHidden();
  // The song for the first run can be picked right here.
  const song = intro.getByRole("group", { name: "Track" });
  const first = await song.textContent();
  await song.getByRole("button", { name: "Next track" }).click();
  await expect(song).not.toHaveText(first ?? "");
  await intro.getByRole("button", { name: "Sounds good" }).click();
  await expect(page.getByRole("button", { name: "Skip tutorial" })).toBeVisible();
  // Answered once: the next visit opens on the title.
  await page.reload();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Sounds good" })).toBeHidden();
});

test("the full résumé is one click away, without playing", async ({ page }) => {
  await open(page);
  // The portfolio is the blog's page, on another origin: the test checks where the link goes and does not leave the game.
  await expect(page.getByRole("link", { name: "View résumé" })).toHaveAttribute("href", "https://pablo.gg/en/portfolio/");
});

test("the Career Log opens from the title with every memory still to find", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /Career Log/ }).click();
  const dialog = page.getByRole("dialog", { name: "Career Log" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/0 of \d+ found/)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "View the full résumé" })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("a run can be played: lane changes, a fight, back to the dungeon, a memory found and kept after a reload", async ({ page }) => {
  await open(page);
  await startRun(page);
  await startBot(page);
  // Wait for a won fight, with the game back in the dungeon.
  await expect.poll(async () => (await view(page))?.enemies ?? 0, { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(async () => (await view(page))?.mode, { timeout: 20_000 }).toBe("run");
  const state = await view(page);
  expect(state?.hp).toBeGreaterThan(0);
  expect(state?.found.length).toBeGreaterThanOrEqual(1);
  // The memory is kept: after a reload it counts in the Career Log.
  await page.reload();
  await open(page);
  await page.getByRole("button", { name: /Career Log/ }).click();
  const dialog = page.getByRole("dialog", { name: "Career Log" });
  await expect(dialog.getByText(/^[1-9]\d* of \d+ found$/)).toBeVisible();
});

test("the dungeon goes on without end: rows keep coming and the game stays in memory budget", async ({ page }) => {
  await open(page);
  // T.O.E., at 120 BPM: two rows a second, whatever the default track is (Extended is one a second).
  const picker = page.getByRole("group", { name: "Track" });
  for (let i = 0; i < 4 && !(await picker.innerText()).includes("T.O.E."); i++) await page.getByRole("button", { name: "Next track" }).click();
  await expect(picker).toContainText("T.O.E.");
  await startRun(page);
  await startBot(page);
  await expect.poll(async () => (await view(page))?.row ?? 0, { timeout: 70_000 }).toBeGreaterThan(60);
  const sprites = await page.evaluate(() => (window as unknown as { __resumeGame?: { scene: { getScenes(a: boolean): { children: { length: number } }[] } } }).__resumeGame?.scene.getScenes(true)[0].children.length ?? -1);
  // Dev builds expose the game; production does not. When it does, the number of objects is fixed, not growing.
  if (sprites >= 0) expect(sprites).toBeLessThan(120);
});

test("a run ends in game over, and Play again starts a new one without reloading the page", async ({ page }) => {
  await open(page);
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  await startRun(page);
  // No one is playing: the first traps end the run.
  await expect(page.getByRole("dialog", { name: "Game over" })).toBeVisible({ timeout: 80_000 });
  await expect(page.getByText(/New personal best|Personal best:/)).toBeVisible();
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  // Four hearts, counted in quarters.
  await expect(page.getByRole("img", { name: /16 \/ 16/ })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true);
});

test("a track picked on the title after a run is the one that plays", async ({ page }) => {
  // Regression: back on the title, the old song went on playing whatever track was picked.
  type Exposed = { __resumeGameTest: { session: { track: { bpm: number; groove?: unknown } | null; transport: { songTime(): number; hasAudio: boolean } } } };
  const song = () => page.evaluate(() => {
    const { session } = (window as unknown as Exposed).__resumeGameTest;
    return { bpm: session.track?.bpm, groove: Boolean(session.track?.groove), time: session.transport.songTime(), audio: session.transport.hasAudio };
  });
  await open(page);
  await startRun(page);
  await expect.poll(async () => (await song()).time, { timeout: 15_000 }).toBeGreaterThan(4);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Main menu" }).click();
  const before = await song();
  await page.getByRole("button", { name: "Next track" }).click();
  // Drama comes after T.O.E. (the default): its own beat grid (86.67 BPM, not 120), and the song started again from the top.
  await expect.poll(async () => (await song()).bpm).toBeCloseTo(86.6667, 2);
  expect(before).toMatchObject({ bpm: 120, groove: false });
  const after = await song();
  expect(after.time).toBeLessThan(before.time);
  expect(after.time).toBeLessThan(3);
});

test("pauses and resumes", async ({ page, isMobile }) => {
  await open(page);
  await startRun(page);
  if (isMobile) await page.getByRole("button", { name: "Paused" }).or(page.getByRole("button", { name: "Pause" })).first().click();
  else await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Paused" })).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("a run from the title starts with a warm-up: keeping the beat starts the countdown, then the run", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("pablogg_resume_game_v1", JSON.stringify({ version: 1, tutorialDone: true })));
  await open(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText("Find the beat")).toBeVisible();
  await startBot(page);
  await expect.poll(async () => (await view(page))?.warmup ?? null, { timeout: 15_000 }).toBeNull();
  await expect(page.getByText("Find the beat")).toBeHidden();
  await expect.poll(async () => (await view(page))?.row ?? 0, { timeout: 20_000 }).toBeGreaterThan(2);
});

test("the controls move the player: arrow keys on a keyboard, the three thumb zones on a phone", async ({ page, isMobile }) => {
  await open(page);
  await startRun(page);
  // Wait for the count-in to finish.
  await expect.poll(async () => (await view(page))?.countIn, { timeout: 15_000 }).toBe(0);
  const before = (await view(page))?.lane;
  if (isMobile) {
    const box = page.viewportSize()!;
    // The middle zone is Stay: it keeps the lane. The left one moves left.
    await page.touchscreen.tap(box.width * 0.5, box.height * 0.85);
    expect((await view(page))?.lane).toBe(before);
    // One press counts per beat: the next one waits for the next beat.
    await page.waitForTimeout(600);
    await page.touchscreen.tap(box.width * 0.2, box.height * 0.85);
    await expect.poll(async () => (await view(page))?.lane).toBe((before ?? 1) - 1);
    // Nothing scrolls under a thumb.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  } else {
    await page.keyboard.press("Space");
    expect((await view(page))?.lane).toBe(before);
    // One press counts per beat: the next one waits for the next beat.
    await page.waitForTimeout(600);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => (await view(page))?.lane).toBe((before ?? 1) - 1);
  }
});

test("settings are kept: relaxed timing stays on after a reload", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  const toggle = page.getByRole("checkbox", { name: /Relaxed timing/ });
  await toggle.check();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.reload();
  await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("checkbox", { name: /Relaxed timing/ })).toBeChecked();
});

test("speaks Portuguese on the Portuguese page", async ({ page }) => {
  await page.goto("/pt-br/");
  await page.getByRole("button", { name: "Aceitar" }).click({ timeout: 2000 }).catch(() => {});
  // A first visit: the intro, in Portuguese too.
  await expect(page.getByRole("link", { name: "Não, me leva pro portfólio" })).toHaveAttribute("href", "https://pablo.gg/pt-br/portfolio/");
  await expect(page.getByRole("button", { name: "Bora!" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Jogar", exact: true })).toBeEnabled();
  await expect(page.getByRole("link", { name: "Ver currículo" })).toBeVisible();
});
