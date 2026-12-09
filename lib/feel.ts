// How the game answers what happens in it, in one place: the colours of its effects, how long a flash lasts, which
// moments move the camera and how far, how a beaten monster leaves, how a strike warns, and how long the hero's fall
// holds before the game-over panel. Plain numbers and functions, so the scene, the screens and the tests agree.
//
// The rules behind them:
//  - Every colour is one the pack's sprites already have, so an effect never looks pasted on.
//  - The camera never zooms and only ever moves by whole pixels of the dungeon: the 1x1 grid of layout.ts holds.
//  - A press happens on every beat, so it gets a small answer (a spark, a sound); the shake, the dust and the long
//    flashes are kept for what happens a few times a run (a hit taken, a monster beaten, a boss).
//  - Nothing strobes: a warning changes state once, it does not blink.

/** The effects' colours, picked from the sprites (Ninja Adventure): the slash, the slime, the heart, the floor. */
export const FX_COLOR = {
  /** The light yellow edge of the slash. */
  perfect: 0xffe18d,
  /** The slime's blue. */
  good: 0x79b8ce,
  /** A warm grey: a beat that fell flat, which is not a danger. */
  miss: 0xbfa79d,
  /** The red of the hearts and the skull: danger, and only danger. */
  danger: 0xe0394c,
  /** The dark of that red: the empty part of a health bar. */
  dangerDark: 0x8f3e56,
  /** The light red of the heart's shine: the top edge of a health bar. */
  dangerLight: 0xfe9d80,
  heal: 0x98df3b,
  /** The paper of the speech box: the white of the game. */
  paper: 0xf2eaf1,
  /** The outline of every sprite. */
  ink: 0x141b1b,
  /** The floor's sand: what a monster sinking into it and a slam on it kick up. */
  dust: 0xd2b37d,
} as const;

/** The same colours as the screens' CSS custom properties (app/globals.css), which a test keeps equal to these. */
export const cssColor = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

/** How much each moment shakes the camera, from 0 to 1. The shake is its square, so a small one barely moves it. */
export const TRAUMA = { hurt: 0.6, bossArrives: 0.55, defeated: 0.45, bossDefeated: 1 } as const;
/** The farthest the camera moves, in pixels of the dungeon (each one is several pixels of the screen). */
export const SHAKE_PX = 2;
/** Trauma lost per second: a hit taken settles in a quarter of a second, a boss's fall in under half a second. */
export const SHAKE_DECAY = 2.4;

export const addTrauma = (trauma: number, amount: number) => Math.min(1, Math.max(0, trauma + amount));
export const decayTrauma = (trauma: number, ms: number) => Math.max(0, trauma - (SHAKE_DECAY * ms) / 1000);

/**
 * Where the camera is pushed at `timeMs`, in whole pixels of the dungeon. Two sines at unrelated rates on each axis, so
 * it sways and settles instead of buzzing like a new random offset every frame would.
 */
export function shakeOffset(trauma: number, timeMs: number): { x: number; y: number } {
  const amount = trauma * trauma * SHAKE_PX;
  const wave = (a: number, b: number, phase: number) => 0.6 * Math.sin(timeMs * a + phase) + 0.4 * Math.sin(timeMs * b + phase * 2);
  // `|| 0` turns the -0 of a rounded small negative into 0.
  // Slow enough (a sway of about a quarter of a second) that from one frame to the next it moves a pixel at most.
  return { x: Math.round(amount * wave(0.025, 0.04, 0)) || 0, y: Math.round(amount * wave(0.027, 0.036, 1.7)) || 0 };
}

/** How long a hit monster shows white: a few frames, enough to read, short enough not to be a white blob on every beat. */
export const HIT_FLASH_MS = { good: 50, perfect: 80 } as const;
/** How long a hit monster leans back, and a boss shows its hurt frames (bosses do not flash: they have hurt art). */
export const HIT_KNOCK_MS = 120;

/** A hit taken: the hero blinks this long, on and off every `blinkMs`. */
export const HURT = { ms: 420, blinkMs: 70 } as const;
/**
 * How the hero looks `ageMs` into a hurt: solid red for the first blink (the hit itself), then every other blink
 * reddened with their own shading kept, so the hero never turns into a red square over the spikes; null when as usual.
 */
export function hurtLook(ageMs: number): "fill" | "tint" | null {
  if (ageMs < 0 || ageMs >= HURT.ms) return null;
  const blink = Math.floor(ageMs / HURT.blinkMs);
  if (blink === 0) return "fill";
  return blink % 2 === 0 ? "tint" : null;
}

/** A raging monster trembles a pixel left and right, about ten times a second, for this long. */
export const RAGE_MS = 600;
export const rageTremble = (timeMs: number) => Math.round(Math.sin(timeMs / 32)) || 0;

/**
 * A beaten monster flashes white for a moment and then sinks into the floor, a row of its pixels at a time: slowly at
 * first, then all at once, as if the floor gave way. A boss takes longer.
 */
export const DEATH = { flashMs: 70, monsterMs: 420, bossMs: 900 } as const;

/** How many of a beaten monster's pixel rows are under the floor `ageMs` after it fell, or null once it has gone. */
export function sunkRows(ageMs: number, boss: boolean, height: number): number | null {
  const life = boss ? DEATH.bossMs : DEATH.monsterMs;
  if (ageMs >= life) return null;
  if (ageMs < DEATH.flashMs) return 0;
  const progress = (ageMs - DEATH.flashMs) / (life - DEATH.flashMs);
  return Math.min(height, Math.floor(progress * progress * height));
}

/** The pack's sparkle (fx/spark.png): drawn on the beat target for a press on the beat, one frame every `frameMs`. */
export const SPARK = { frames: 7, frameMs: 30, width: 10, height: 8 } as const;
/** The frame of the sparkle `ageMs` after the press, or null once it has played. */
export const sparkFrame = (ageMs: number) => (ageMs < 0 || ageMs >= SPARK.frames * SPARK.frameMs ? null : Math.floor(ageMs / SPARK.frameMs));

/**
 * A red lane while its strike comes: it fills in as the strike nears, and in the last beat it is "armed": stronger,
 * with a light edge. One change of state, not a blink.
 */
export function strikeLook(beatsLeft: number): { fill: number; edge: number; armed: boolean } {
  const near = Math.min(1, Math.max(0, 1 - beatsLeft / 2.4));
  const armed = beatsLeft < 1;
  return { fill: 0.1 + near * 0.26 + (armed ? 0.12 : 0), edge: 0.4 + near * 0.6, armed };
}

/** How long a lane stays lit after a strike lands in it, and how bright: a dodge is a puff, a hit is the hurt itself. */
export const LANDED = { ms: 180, dodged: 0.3, hit: 0.45 } as const;

/** The particles of each moment. A press on the beat has none: its sparkle is enough. */
export const BURST = {
  coin: 4,
  heart: 6,
  hurt: 6,
  hit: 3,
  perfectHit: 5,
  slamDust: 3,
  defeatDust: 8,
  defeatGold: 6,
  bossDust: 16,
  bossGold: 12,
} as const;

/**
 * The end of a run: the hero turns to face you, the dungeon darkens in a few steps, and only then the game-over
 * panel comes. All in milliseconds from the moment the run ended.
 */
export const FALL = { turnMs: 180, dimSteps: 4, dimStepMs: 120, dimTo: 0.4, panelMs: 800 } as const;

/** How dark the dungeon is `ageMs` after the run ended: in whole steps, like the rest of the pixels. */
export function fallDim(ageMs: number): number {
  if (ageMs < FALL.turnMs) return 0;
  const step = Math.min(FALL.dimSteps, 1 + Math.floor((ageMs - FALL.turnMs) / FALL.dimStepMs));
  return (FALL.dimTo * step) / FALL.dimSteps;
}

/**
 * The stairs down to the next floor fill the last row before it (one CELL tall): `steps` slabs, each a tread lit a
 * little (`lift`) with a dark riser under it, and each a shade darker than the one in front of it, as they go down.
 * Drawn in the ink and the paper over the floor, so they are cut out of the floor they are on.
 */
export const STAIRS = { steps: 4, lift: 0.16, deepest: 0.36, shade: 0.12, riser: 0.75 } as const;

export type StairBand = { y: number; height: number; color: number; alpha: number };

/** The bands of the stairs, drawn in this order: `y` is in pixels below the first row of the next floor. */
export function stairBands(height = 16): StairBand[] {
  const tread = Math.floor(height / STAIRS.steps);
  const bands: StairBand[] = [];
  for (let step = 0; step < STAIRS.steps; step++) {
    const y = step * tread;
    // The last slab takes what is left over, so the stairs always fill the row.
    const size = step === STAIRS.steps - 1 ? height - y : tread;
    bands.push({ y, height: size - 1, color: FX_COLOR.paper, alpha: STAIRS.lift });
    const depth = STAIRS.deepest - step * STAIRS.shade;
    if (depth > 1e-6) bands.push({ y, height: size - 1, color: FX_COLOR.ink, alpha: depth });
    bands.push({ y: y + size - 1, height: 1, color: FX_COLOR.ink, alpha: STAIRS.riser });
  }
  return bands;
}
