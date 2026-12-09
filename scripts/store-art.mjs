// Draws the app's icon and the Play Store pictures from the game itself, so they can be made again after the game
// changes. Needs a build in out/ (`npm run build`), Playwright's Chromium and ImageMagick.
//
//   node scripts/store-art.mjs icons         launcher icon (android/.../res), Play icon and feature graphic
//   node scripts/store-art.mjs screenshots   phone and tablet screenshots of the real game, played by the e2e bot
//   node scripts/store-art.mjs               both
//
// They go to android/play/metadata/<locale>/images/; publish them with `npm run play -- up --yes --with-images`.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { createJiti } from "jiti";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");
const res = path.join(root, "android/app/src/main/res/mipmap-xxxhdpi");
const metadata = path.join(root, "android/play/metadata");
const LOCALES = { "en-US": "en", "pt-BR": "pt-br" };
// A made-up address that is served from out/: no server to start.
const ORIGIN = "http://app.local";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".txt": "text/plain" };

/** Portrait sizes Play accepts, as a CSS viewport and its pixel density. */
const SCREENS = {
  phoneScreenshots: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 },
  sevenInchScreenshots: { viewport: { width: 600, height: 960 }, deviceScaleFactor: 2 },
  tenInchScreenshots: { viewport: { width: 800, height: 1280 }, deviceScaleFactor: 2 },
};

async function serveBuild(context) {
  await context.route(`${ORIGIN}/**`, (route) => {
    let file = path.join(out, decodeURIComponent(new URL(route.request().url()).pathname));
    if (file.endsWith(path.sep)) file = path.join(file, "index.html");
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
}

const savePng = (file, dataUrl, { opaque = false } = {}) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(dataUrl.split(",")[1], "base64"));
  // Play refuses a feature graphic or a screenshot with transparency.
  if (opaque) execFileSync("magick", [file, "-background", "#131b1b", "-alpha", "remove", "-alpha", "off", `PNG24:${file}`]);
  console.log(path.relative(root, file));
};

// Runs in the page. The launcher icon is drawn 36 pixels wide and scaled up, so its pixels match the game's.
async function drawArt(title) {
  const load = (src) =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`cannot load ${src}`));
      image.src = src;
    });
  const [floor, hero, slime, skull, heart] = await Promise.all(
    ["tiles/interior-floor.png", "actors/player.png", "actors/slime.png", "actors/skull.png", "ui/heart.png"].map((f) => load(`/assets/${f}`)),
  );
  const canvas = (width, height) => {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    return [c, g];
  };
  const scaled = (source, size, crop = source.width) => {
    const [c, g] = canvas(size, size);
    const edge = (source.width - crop) / 2;
    g.drawImage(source, edge, edge, crop, crop, 0, 0, size, size);
    return c;
  };
  /** The crypt, the first floor of the dungeon: its floor tile under its tint, darker at the edges. */
  const crypt = (g, width, height) => {
    for (let y = 0; y < height; y += 16) for (let x = 0; x < width; x += 16) g.drawImage(floor, 16, 0, 16, 16, x, y, 16, 16);
    g.globalCompositeOperation = "multiply";
    g.fillStyle = "#6b5b95";
    g.fillRect(0, 0, width, height);
    g.globalCompositeOperation = "source-over";
    const shade = g.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.65);
    shade.addColorStop(0, "rgba(26,18,38,0)");
    shade.addColorStop(1, "rgba(26,18,38,0.85)");
    g.fillStyle = shade;
    g.fillRect(0, 0, width, height);
  };
  /** The beat: a ring of whole pixels. */
  const ring = (g, cx, cy, radius, thickness, color) => {
    g.fillStyle = color;
    for (let y = Math.floor(cy - radius); y <= cy + radius; y++) {
      for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d <= radius && d > radius - thickness) g.fillRect(x, y, 1, 1);
      }
    }
  };
  const emblem = (g) => {
    ring(g, 18, 18, 12.5, 3, "#131b1b");
    ring(g, 18, 18, 11.8, 1.6, "#ffad55");
    g.fillStyle = "rgba(19,27,27,0.55)";
    g.fillRect(13, 24, 10, 2);
    g.drawImage(hero, 0, 0, 16, 16, 10, 10, 16, 16);
  };

  const [background, bg] = canvas(36, 36);
  crypt(bg, 36, 36);
  const [foreground, fg] = canvas(36, 36);
  emblem(fg);
  // Android 13's themed icons: one color, the shape in the transparency.
  const [monochrome, mono] = canvas(36, 36);
  mono.drawImage(foreground, 0, 0);
  const pixels = mono.getImageData(0, 0, 36, 36);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const bright = pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2] > 150;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255;
    pixels.data[i + 3] = pixels.data[i + 3] && bright ? 255 : 0;
  }
  mono.putImageData(pixels, 0, 0);
  const [whole, w] = canvas(36, 36);
  w.drawImage(background, 0, 0);
  w.drawImage(foreground, 0, 0);

  const [feature, f] = canvas(1024, 500);
  const [small, s] = canvas(171, 84);
  crypt(s, 171, 84);
  f.drawImage(small, 0, 0, 1026, 504);
  const sprite = (image, x, y, zoom, frame = 0) => f.drawImage(image, 0, frame, 16, 16, x, y, 16 * zoom, 16 * zoom);
  sprite(skull, 800, 70, 7);
  sprite(slime, 865, 275, 7);
  const [mark, m] = canvas(36, 36);
  emblem(m);
  f.drawImage(mark, 20, 70, 360, 360);
  // Only the first family: next/font's fallback is a local() font, which a Linux machine may not have.
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-press-start").split(",")[0];
  await document.fonts.load(`48px ${font}`, title);
  f.font = `48px ${font}`;
  f.textBaseline = "top";
  const words = title.toUpperCase().split(" ");
  const lines = [words.slice(0, 2).join(" "), words.slice(2, 4).join(" "), words.slice(4).join(" ")];
  lines.forEach((line, i) => {
    f.fillStyle = "#131b1b";
    f.fillText(line, 396, 146 + i * 72);
    f.fillStyle = i === 2 ? "#ffad55" : "#fff6e8";
    f.fillText(line, 390, 140 + i * 72);
  });
  for (let i = 0; i < 3; i++) f.drawImage(heart, 64, 0, 16, 16, 390 + i * 56, 372, 48, 48);

  return {
    background: scaled(background, 432).toDataURL(),
    foreground: scaled(foreground, 432).toDataURL(),
    monochrome: scaled(monochrome, 432).toDataURL(),
    // The store shows the whole square, so it is cropped to about what a launcher shows.
    icon: scaled(whole, 512, 32).toDataURL(),
    feature: feature.toDataURL(),
  };
}

async function icons(browser) {
  const context = await browser.newContext();
  await serveBuild(context);
  const page = await context.newPage();
  for (const [locale, lang] of Object.entries(LOCALES)) {
    // Any page of the build brings the pixel font along; this one draws nothing else.
    await page.goto(`${ORIGIN}/${lang}/privacy/`);
    const art = await page.evaluate(drawArt, "My Body Is a Tempo");
    if (lang === "en") {
      for (const layer of ["background", "foreground", "monochrome"]) savePng(path.join(res, `ic_launcher_${layer}.png`), art[layer]);
    }
    savePng(path.join(metadata, locale, "images/icon.png"), art.icon);
    savePng(path.join(metadata, locale, "images/featureGraphic.png"), art.feature, { opaque: true });
  }
  await context.close();
}

async function screenshots(browser) {
  const jiti = createJiti(import.meta.url);
  const { startBot, view } = await jiti.import(path.join(root, "e2e/bot.ts"));
  const log = JSON.parse(readFileSync(path.join(root, "content/career-log.json"), "utf8"));
  const found = log.filter((_, i) => i % 3 !== 2).map((memory) => memory.id);
  // A player who has been at it for a while, so the screens have something to show.
  const save = JSON.stringify({ version: 1, introSeen: true, tutorialDone: true, found, wallet: 140, best: { score: 12480, distance: 214, combo: 61 }, totals: { runs: 9, enemies: 38 } });

  for (const [locale, lang] of Object.entries(LOCALES)) {
    const t = JSON.parse(readFileSync(path.join(root, `content/i18n/${lang}.json`), "utf8"));
    for (const [type, size] of Object.entries(SCREENS)) {
      const folder = path.join(metadata, locale, "images", type);
      rmSync(folder, { recursive: true, force: true });
      mkdirSync(folder, { recursive: true });
      const context = await browser.newContext({ ...size, isMobile: true, hasTouch: true });
      await serveBuild(context);
      // The screens as the Android app draws them: no link back to the blog, no full screen button.
      await context.addInitScript((data) => {
        window.androidBridge = { postMessage() {} };
        window.localStorage.setItem("pablogg_resume_game_v1", data);
      }, save);
      const page = await context.newPage();
      let shot = 0;
      const take = async (name) => {
        const file = path.join(folder, `${String(++shot).padStart(2, "0")}-${name}.png`);
        await page.screenshot({ path: file });
        console.log(path.relative(root, file));
      };
      const play = () => page.getByRole("button", { name: t.menu_play, exact: true });
      const open = async () => {
        await page.goto(`${ORIGIN}/${lang}/?seed=3&e2e=1`);
        await play().click({ trial: true });
        // The splash fades once the game has loaded.
        await page.locator(".gnaf-splash[data-hidden]").waitFor({ state: "attached" });
        await page.waitForTimeout(800);
      };

      await open();
      await take("title");
      await play().click();
      await page.getByRole("button", { name: t.warmup_skip }).click();
      await startBot(page);
      await page.waitForFunction(() => (window.__resumeGameTest.session.frame()?.state.row ?? 0) >= 4, null, { timeout: 60_000 });
      await take("dungeon");
      await page.waitForFunction(() => window.__resumeGameTest.session.frame()?.mode === "battle", null, { timeout: 60_000 });
      await page.waitForTimeout(2500);
      if ((await view(page))?.mode === "battle") await take("fight");

      await open();
      await page.getByRole("button", { name: new RegExp(t.menu_log) }).click();
      await page.waitForTimeout(600);
      await take("career-log");
      await open();
      await page.getByRole("button", { name: new RegExp(t.menu_shop) }).click();
      await page.waitForTimeout(600);
      await take("shop");
      await context.close();
    }
  }
}

const what = process.argv[2];
if (what && !["icons", "screenshots"].includes(what)) {
  console.error("Usage: node scripts/store-art.mjs [icons|screenshots]");
  process.exit(1);
}
if (!existsSync(path.join(out, "en/index.html"))) {
  console.error("No build in out/. Run `npm run build` first.");
  process.exit(1);
}
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  if (what !== "screenshots") await icons(browser);
  if (what !== "icons") await screenshots(browser);
} finally {
  await browser.close();
}
