import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BURST,
  DEATH,
  FALL,
  FX_COLOR,
  HIT_FLASH_MS,
  HIT_KNOCK_MS,
  HURT,
  SHAKE_DECAY,
  SHAKE_PX,
  SPARK,
  STAIRS,
  TRAUMA,
  addTrauma,
  cssColor,
  decayTrauma,
  fallDim,
  hurtLook,
  rageTremble,
  shakeOffset,
  sparkFrame,
  stairBands,
  strikeLook,
  sunkRows,
} from "@/lib/feel";

const ASSETS = path.join(process.cwd(), "content", "assets");

/** Every opaque colour of every sprite sheet the game draws. */
async function packColors(): Promise<Set<number>> {
  const colors = new Set<number>();
  for (const folder of ["actors", "bosses", "fx", "items", "tiles", "ui"]) {
    for (const file of readdirSync(path.join(ASSETS, folder)).filter((name) => name.endsWith(".png"))) {
      const { data } = await sharp(path.join(ASSETS, folder, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    }
  }
  return colors;
}

describe("the colours of the effects", () => {
  it("are all colours the pack's own sprites use", async () => {
    const pack = await packColors();
    for (const [name, color] of Object.entries(FX_COLOR)) expect(pack.has(color), `${name} ${cssColor(color)}`).toBe(true);
  });

  it("are the screens' colours too, so a grade, a float and a spark of the same thing match", () => {
    const css = readFileSync(path.join(process.cwd(), "app", "globals.css"), "utf8");
    for (const name of ["perfect", "good", "miss", "danger", "heal"] as const) {
      expect(css).toContain(`--rg-${name}: ${cssColor(FX_COLOR[name])};`);
    }
  });

  it("keep danger for danger: no other effect is red", () => {
    const others = [FX_COLOR.perfect, FX_COLOR.good, FX_COLOR.miss, FX_COLOR.heal];
    expect(others).not.toContain(FX_COLOR.danger);
  });

  it("cssColor pads to six digits", () => {
    expect(cssColor(0x0a0b0c)).toBe("#0a0b0c");
  });
});

describe("the camera shake", () => {
  it("does not move at all without trauma, and never by part of a pixel", () => {
    for (let time = 0; time < 2000; time += 16) expect(shakeOffset(0, time)).toEqual({ x: 0, y: 0 });
    for (const trauma of [0.2, 0.5, 0.8, 1]) {
      for (let time = 0; time < 2000; time += 7) {
        const { x, y } = shakeOffset(trauma, time);
        expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
        expect(Math.abs(x)).toBeLessThanOrEqual(SHAKE_PX);
        expect(Math.abs(y)).toBeLessThanOrEqual(SHAKE_PX);
        expect(Object.is(x, -0) || Object.is(y, -0)).toBe(false);
      }
    }
  });

  it("sways instead of buzzing: from one frame to the next it moves a pixel at most", () => {
    for (let time = 0; time < 2000; time += 16) {
      const a = shakeOffset(1, time);
      const b = shakeOffset(1, time + 16);
      expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
    }
  });

  it("is felt for the big moments only, and a small one barely moves the camera", () => {
    const peak = (trauma: number) => Math.max(...Array.from({ length: 300 }, (_, i) => Math.abs(shakeOffset(trauma, i * 7).x)));
    expect(peak(TRAUMA.bossDefeated)).toBe(SHAKE_PX);
    expect(peak(TRAUMA.hurt)).toBeLessThanOrEqual(1);
    expect(TRAUMA.bossDefeated).toBeGreaterThan(TRAUMA.defeated);
  });

  it("adds up to 1 at most, and settles by itself in a fraction of a second", () => {
    expect(addTrauma(0.8, 0.8)).toBe(1);
    expect(addTrauma(0.2, -1)).toBe(0);
    expect(decayTrauma(1, 1000 / SHAKE_DECAY)).toBe(0);
    expect(decayTrauma(TRAUMA.hurt, 300)).toBe(0);
    // Two hits close together add up instead of resetting each other.
    expect(addTrauma(decayTrauma(addTrauma(0, TRAUMA.hurt), 30), TRAUMA.hurt)).toBeGreaterThan(TRAUMA.hurt);
  });
});

describe("flashes", () => {
  it("are a few frames long, and the white of a hit ends before its knock back", () => {
    expect(HIT_FLASH_MS.good).toBeLessThan(HIT_FLASH_MS.perfect);
    expect(HIT_FLASH_MS.perfect).toBeLessThanOrEqual(100);
    expect(HIT_FLASH_MS.perfect).toBeLessThan(HIT_KNOCK_MS);
  });

  it("a hit taken: solid red for the hit itself, then the hero blinks with their shading kept, then is as usual", () => {
    expect(hurtLook(-1)).toBeNull();
    expect(hurtLook(0)).toBe("fill");
    expect(hurtLook(HURT.blinkMs)).toBeNull();
    expect(hurtLook(HURT.blinkMs * 2)).toBe("tint");
    expect(hurtLook(HURT.blinkMs * 3)).toBeNull();
    expect(hurtLook(HURT.ms)).toBeNull();
    const looks = Array.from({ length: HURT.ms }, (_, ms) => hurtLook(ms));
    expect(looks.filter((look) => look === "fill")).toHaveLength(HURT.blinkMs);
  });

  it("a hit taken blinks no more than about seven times a second", () => {
    expect(1000 / (HURT.blinkMs * 2)).toBeLessThan(8);
  });

  it("a raging monster trembles by whole pixels, one at most", () => {
    for (let time = 0; time < 1000; time += 5) {
      const x = rageTremble(time);
      expect([-1, 0, 1]).toContain(x);
      expect(Object.is(x, -0)).toBe(false);
    }
  });
});

describe("a beaten monster", () => {
  it("flashes, then sinks into the floor a whole row at a time, slowly and then all at once, and is gone", () => {
    expect(sunkRows(0, false, 16)).toBe(0);
    expect(sunkRows(DEATH.flashMs - 1, false, 16)).toBe(0);
    let last = 0;
    const steps: number[] = [];
    for (let age = DEATH.flashMs; age < DEATH.monsterMs; age += 10) {
      const rows = sunkRows(age, false, 16) as number;
      expect(Number.isInteger(rows)).toBe(true);
      expect(rows).toBeGreaterThanOrEqual(last);
      expect(rows).toBeLessThanOrEqual(16);
      steps.push(rows - last);
      last = rows;
    }
    // Slow at first, faster at the end: the floor gives way.
    expect(steps.slice(0, 5).reduce((a, b) => a + b, 0)).toBeLessThan(steps.slice(-5).reduce((a, b) => a + b, 0));
    expect(sunkRows(DEATH.monsterMs, false, 16)).toBeNull();
  });

  it("takes longer when it is a boss", () => {
    expect(sunkRows(DEATH.monsterMs + 10, true, 52)).not.toBeNull();
    expect(sunkRows(DEATH.bossMs, true, 52)).toBeNull();
    expect(DEATH.bossMs).toBeGreaterThan(DEATH.monsterMs);
  });

  it("leaves a little dust and gold, more for a boss, never a cloud", () => {
    expect(BURST.bossDust).toBeGreaterThan(BURST.defeatDust);
    expect(BURST.bossGold).toBeGreaterThan(BURST.defeatGold);
    expect(BURST.bossDust + BURST.bossGold).toBeLessThanOrEqual(30);
  });
});

describe("the sparkle of a perfect press", () => {
  it("plays each frame of the pack's sparkle once, and goes", () => {
    const frames = Array.from({ length: SPARK.frames * SPARK.frameMs }, (_, ms) => sparkFrame(ms));
    expect(new Set(frames)).toEqual(new Set([0, 1, 2, 3, 4, 5, 6]));
    expect(sparkFrame(-1)).toBeNull();
    expect(sparkFrame(SPARK.frames * SPARK.frameMs)).toBeNull();
    expect(sparkFrame(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("matches the sprite sheet: seven frames of 10x8", async () => {
    const { width, height } = await sharp(path.join(ASSETS, "fx", "spark.png")).metadata();
    expect(width).toBe(SPARK.frames * SPARK.width);
    expect(height).toBe(SPARK.height);
  });

  it("is over before the next beat even at 180 BPM", () => {
    expect(SPARK.frames * SPARK.frameMs).toBeLessThan(60_000 / 180);
  });
});

describe("a strike on its way", () => {
  it("gets stronger as it nears and never blinks: it only ever gets brighter", () => {
    let last = 0;
    for (let left = 3; left >= 0; left -= 0.01) {
      const { fill } = strikeLook(left);
      expect(fill).toBeGreaterThanOrEqual(last - 1e-9);
      last = fill;
    }
  });

  it("is armed in its last beat, and only then", () => {
    expect(strikeLook(1.5).armed).toBe(false);
    expect(strikeLook(0.99).armed).toBe(true);
    expect(strikeLook(0.5).fill).toBeGreaterThan(strikeLook(1.01).fill);
  });
});

describe("the end of a run", () => {
  it("darkens the dungeon in whole steps after the hero turns around, up to a limit", () => {
    expect(fallDim(0)).toBe(0);
    expect(fallDim(FALL.turnMs - 1)).toBe(0);
    const values = new Set(Array.from({ length: 2000 }, (_, ms) => fallDim(ms)));
    expect(values.size).toBe(FALL.dimSteps + 1);
    expect(Math.max(...values)).toBeCloseTo(FALL.dimTo);
  });

  it("brings the panel only once the dungeon is dark", () => {
    expect(FALL.panelMs).toBeGreaterThanOrEqual(FALL.turnMs + (FALL.dimSteps - 1) * FALL.dimStepMs);
    expect(fallDim(FALL.panelMs)).toBeCloseTo(FALL.dimTo);
  });
});

describe("the stairs down to the next floor", () => {
  it("fill the row in front of the next floor, slab after slab, each ending in a dark riser", () => {
    const bands = stairBands(16);
    const risers = bands.filter((band) => band.height === 1 && band.color === FX_COLOR.ink);
    expect(risers.map((band) => band.y + 1)).toEqual([4, 8, 12, 16]);
    for (const band of bands) {
      expect(band.y).toBeGreaterThanOrEqual(0);
      expect(band.y + band.height).toBeLessThanOrEqual(16);
      expect(Number.isInteger(band.y) && Number.isInteger(band.height)).toBe(true);
    }
    // A row that does not split evenly: the last slab takes the rest.
    expect(Math.max(...stairBands(18).map((band) => band.y + band.height))).toBe(18);
  });

  it("go down: the slab nearest the next floor is the darkest, and each one in front of it is lighter", () => {
    const shade = (step: number) =>
      stairBands(16)
        .filter((band) => band.color === FX_COLOR.ink && band.height > 1 && band.y === step * 4)
        .reduce((sum, band) => sum + band.alpha, 0);
    const shades = Array.from({ length: STAIRS.steps }, (_, step) => shade(step));
    expect(shades).toEqual([...shades].sort((a, b) => b - a));
    expect(shades[0]).toBeGreaterThan(shades[STAIRS.steps - 1]);
  });

  it("are drawn in the ink and the paper only, never a strobe of their own", () => {
    for (const band of stairBands(16)) {
      expect([FX_COLOR.ink, FX_COLOR.paper]).toContain(band.color);
      expect(band.alpha).toBeGreaterThan(0);
      expect(band.alpha).toBeLessThan(1);
    }
  });
});
