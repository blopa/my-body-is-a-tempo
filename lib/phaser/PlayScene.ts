import Phaser from "phaser";
import { HOP, type View, countOf } from "../controller";
import { environmentIndex } from "../difficulty";
import type { Emitter } from "../emitter";
import type { Fx, ResumeGameEvents } from "../events";
import { multiplierFor } from "../scoring";
import type { Session } from "../session";
import type { Settings } from "../settings";
import {
  BURST,
  DEATH,
  FALL,
  FX_COLOR,
  HIT_FLASH_MS,
  HIT_KNOCK_MS,
  HURT,
  LANDED,
  RAGE_MS,
  TRAUMA,
  addTrauma,
  decayTrauma,
  fallDim,
  hurtLook,
  rageTremble,
  shakeOffset,
  sparkFrame,
  stairBands,
  strikeLook,
  sunkRows,
} from "../feel";
import { pixelZoom } from "../pixel";
import { WALK_FRAME, walkFrame } from "../walk";
import { BEAT_BAR, CELL, ENEMY_AHEAD, FLOOR_LEFT, FLOOR_WIDTH, PLAYER_Y, TILE, WORLD, WORLD_ZOOM, laneX, rowY, strikeMarkerY } from "../layout";

// The one scene of the game. It never restarts: a new run only resets what the session holds. Every frame it asks the
// session for a view (the session reads the song clock) and draws it. All timing lives in the controller; this file
// turns a view into sprites, from a fixed set made once, and turns the session's fx events into flashes, particles,
// shakes (how much of each, and in which colours, is feel.ts). It draws no text: the countdown, the banners and the popups are React (components/), sent the
// same fx events and the countdown by the bus. Everything that pulses reads the beat off the view, so it moves with the music.
// Every sprite is drawn 1x1, at its own size and on whole pixels: the camera zoom (WORLD_ZOOM times the screens' zoom) is
// the only scale, so nothing in the dungeon has a pixel of a different size. Motion is a whole-pixel offset, never a stretch,
// and the camera shakes by whole pixels of the dungeon and never zooms.

/** A plain stone tile of the interior floor sheet (22 tiles to a row). */
const FLOOR_FRAME = 14 * 22 + 17;
const FRAME = { spikes: 16, brazier: 26 } as const;
/** The poison pool bubbles: two frames, one per beat. */
const POISON_FRAMES = 2;
const MAX_ROWS = 18;
/** Wall lights: pairs, one every two rows, wrapping around 12 rows of the dungeon. */
const BRAZIERS = 12;
/** Monsters face the player (the front column of their sheet); the player shows their back, until the run ends. */
const ENEMY_FRONT = 0;
const PLAYER_BACK = 1;
const PLAYER_FRONT = 0;
/** On the title screen the hero walks in place, one step this often. */
const IDLE_STEP_MS = 260;
const BOSS_FRAMES: Record<string, { idle: number; hit: number }> = { "giant-slime": { idle: 5, hit: 5 }, "demon-cyclop": { idle: 5, hit: 3 } };

const COLOR = FX_COLOR;

type Environment = { id: string; tint: string; torch: string; background: string; training?: boolean };
type Spark = "gold" | "white" | "red" | "green" | "dust";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** A remainder that is never negative: the song's step is negative before its first beat. */
const mod = (value: number, by: number) => ((value % by) + by) % by;
const px = Math.round;

export default class PlayScene extends Phaser.Scene {
  private session!: Session;
  private bus!: Emitter<ResumeGameEvents>;
  private settings!: () => Settings;
  /** The floors of the dungeon, in order (they cycle), and the tutorial's training room in front of them. */
  private environments: Environment[] = [];
  private trainingRoom: Environment | undefined;

  private floor!: Phaser.GameObjects.TileSprite;
  /** The next floor of the dungeon, from the stairs on: it scrolls in with the rows, over the floor the player is on. */
  private nextFloor!: Phaser.GameObjects.TileSprite;
  /** The stairs down, where the next floor starts. */
  private stairs!: Phaser.GameObjects.Graphics;
  private walls!: Phaser.GameObjects.Graphics;
  private cells: Phaser.GameObjects.Sprite[] = [];
  private braziers: Phaser.GameObjects.Sprite[] = [];
  private player!: Phaser.GameObjects.Sprite;
  private enemy!: Phaser.GameObjects.Sprite;
  /** A gate is one monster across the whole row: the same monster again, in the two other lanes. */
  private wings: Phaser.GameObjects.Sprite[] = [];
  /** The red band across a gate row, under the monster standing in it. */
  private gateBand!: Phaser.GameObjects.Graphics;
  private slash!: Phaser.GameObjects.Sprite;
  private lanes!: Phaser.GameObjects.Graphics;
  /** The pack's sparkle (fx/spark.png), in gold, on the beat target for a press right on the beat. */
  private spark!: Phaser.GameObjects.Sprite;
  private sparkBorn = Number.NEGATIVE_INFINITY;
  private hud!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Graphics;
  /** The countdown was showing on the last frame: React is told once when it goes. */
  private counting = false;
  private sparks!: Record<Spark, Phaser.GameObjects.Particles.ParticleEmitter>;
  private offs: (() => void)[] = [];
  private zoom = 1;
  /** The camera's shake, 0 to 1 (feel.ts): big moments add to it, and it settles by itself. */
  private trauma = 0;
  private lastTime = 0;

  private playerX = laneX(1);
  private enemyPos = { x: laneX(1), y: rowY(ENEMY_AHEAD) };
  private hurtUntil = 0;
  private enemyHitUntil = 0;
  private lungeUntil = 0;
  private slashUntil = 0;
  private missUntil = 0;
  private enrageUntil = 0;
  /** The white of a hit monster, shorter than its knock back. */
  private enemyFlashUntil = 0;
  private laneFlash: { until: number; hit: boolean }[] = [0, 1, 2].map(() => ({ until: 0, hit: false }));
  private enemyStrikeUntil = 0;
  private enemyStrikeLane = 1;
  private beatFlash = { until: 0, color: COLOR.paper as number };
  private death: { key: string; boss: boolean; gate: boolean; born: number; x: number; y: number } | null = null;
  private lastMode: View["mode"] | "title" = "title";
  /** When the run ended: the hero turns around and the dungeon darkens from then (feel.ts FALL). */
  private overSince = 0;

  constructor() {
    super("play");
  }

  create() {
    this.session = this.registry.get("session") as Session;
    this.bus = this.registry.get("bus") as Emitter<ResumeGameEvents>;
    this.settings = this.registry.get("settings") as () => Settings;
    const environments = (this.registry.get("environments") as Environment[]) ?? [];
    this.environments = environments.filter((environment) => !environment.training);
    this.trainingRoom = environments.find((environment) => environment.training);

    // The dungeon runs well past the designed screen, top and bottom, so a tall phone shows more of it instead of bars.
    const reach = 900;
    this.floor = this.add.tileSprite(WORLD.width / 2, WORLD.height / 2, FLOOR_WIDTH, reach * 2, "floor", FLOOR_FRAME).setDepth(0);
    // Whole tiles across the floor; if it is ever not a whole number of tiles wide, the same sliver on each side.
    this.floor.tilePositionX = -(FLOOR_WIDTH % TILE) / 2;
    // Its bottom edge sits on the stairs, and it reaches far up past the top of the screen.
    this.nextFloor = this.add.tileSprite(WORLD.width / 2, 0, FLOOR_WIDTH, reach * 2, "floor", FLOOR_FRAME).setOrigin(0.5, 1).setDepth(0.5).setVisible(false);
    this.nextFloor.tilePositionX = this.floor.tilePositionX;
    this.stairs = this.add.graphics().setDepth(0.8);
    this.walls = this.add.graphics().setDepth(1);
    this.walls.fillStyle(0x0e0a16, 1);
    this.walls.fillRect(-reach, -reach, reach + FLOOR_LEFT, reach * 2 + WORLD.height);
    this.walls.fillRect(FLOOR_LEFT + FLOOR_WIDTH, -reach, reach + FLOOR_LEFT, reach * 2 + WORLD.height);
    this.walls.fillStyle(COLOR.ink, 0.3);
    for (const lane of [1, 2]) this.walls.fillRect(FLOOR_LEFT + CELL * lane, -reach, 1, reach * 2 + WORLD.height);

    for (let i = 0; i < BRAZIERS; i++) this.braziers.push(this.add.sprite(i % 2 ? FLOOR_LEFT + FLOOR_WIDTH + 8 : FLOOR_LEFT - 8, 0, "dungeon", FRAME.brazier).setDepth(1));
    this.gateBand = this.add.graphics().setDepth(1.5);
    for (let i = 0; i < MAX_ROWS * 3; i++) this.cells.push(this.add.sprite(0, 0, "dungeon", FRAME.spikes).setVisible(false).setDepth(2));

    this.lanes = this.add.graphics().setDepth(3);
    this.enemy = this.add.sprite(laneX(1), rowY(ENEMY_AHEAD), "slime", ENEMY_FRONT).setOrigin(0.5, 1).setVisible(false).setDepth(4);
    for (let i = 0; i < 2; i++) this.wings.push(this.add.sprite(0, 0, "slime", ENEMY_FRONT).setOrigin(0.5, 1).setVisible(false).setDepth(4));
    this.slash = this.add.sprite(laneX(1), rowY(ENEMY_AHEAD), "cut", 0).setVisible(false).setDepth(6);
    this.player = this.add.sprite(laneX(1), PLAYER_Y, "player", PLAYER_BACK).setOrigin(0.5, 1).setDepth(5);

    const particle = (tint: number, extra: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {}) =>
      this.add
        .particles(0, 0, "px", { speed: { min: 10, max: 45 }, angle: { min: 0, max: 360 }, lifespan: { min: 250, max: 520 }, alpha: { start: 1, end: 0 }, gravityY: 50, tint, emitting: false, ...extra })
        .setDepth(7);
    this.sparks = {
      gold: particle(COLOR.perfect),
      white: particle(COLOR.paper, { speed: { min: 15, max: 55 } }),
      red: particle(COLOR.danger, { gravityY: 80 }),
      green: particle(COLOR.heal, { gravityY: -18 }),
      // Sand kicked up along the floor, to both sides: a monster sinking into it, a strike slamming it.
      dust: particle(COLOR.dust, { speed: { min: 6, max: 22 }, angle: { min: -200, max: 20 }, lifespan: { min: 220, max: 420 }, gravityY: 40 }),
    };

    this.hud = this.add.graphics().setDepth(9);
    this.spark = this.add.sprite(0, 0, "spark", 0).setVisible(false).setDepth(9.5).setTint(COLOR.perfect).setTintMode(Phaser.TintModes.FILL);
    this.overlay = this.add.graphics().setDepth(10);

    this.offs.push(
      this.bus.on("fx", (fx) => this.onFx(fx)),
      () => {
        this.scale.off("resize", this.applyZoom, this);
      },
    );
    this.scale.on("resize", this.applyZoom, this);
    this.applyZoom();

    const cleanup = () => {
      for (const off of this.offs.splice(0)) off();
    };
    this.events.once("shutdown", cleanup);
    this.events.once("destroy", cleanup);
    this.bus.emit("scene", {});
  }

  private applyZoom() {
    // The screens' whole zoom, times the dungeon's own: every pixel of the dungeon stays the same size.
    this.zoom = pixelZoom(this.scale.width, this.scale.height) * WORLD_ZOOM;
    const camera = this.cameras.main;
    camera.setZoom(this.zoom);
    camera.centerOn(WORLD.width / 2, WORLD.height / 2);
  }

  private get calm() {
    return this.settings().reducedMotion;
  }

  /** A big moment shakes the camera (feel.ts TRAUMA); reduced motion keeps it still. */
  private shake(amount: number) {
    if (!this.calm) this.trauma = addTrauma(this.trauma, amount);
  }

  /** The camera on the middle of the dungeon, pushed by the shake in whole pixels of it. */
  private placeCamera(time: number) {
    this.trauma = decayTrauma(this.trauma, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const { x, y } = this.calm ? { x: 0, y: 0 } : shakeOffset(this.trauma, time);
    const camera = this.cameras.main;
    camera.setZoom(this.zoom);
    camera.centerOn(WORLD.width / 2 + x, WORLD.height / 2 + y);
  }

  private burst(kind: Spark, count: number, x: number, y: number) {
    this.sparks[kind].explode(this.calm ? Math.ceil(count / 3) : count, x, y);
  }

  private onFx(fx: Fx) {
    const now = this.time.now;
    const feetX = this.playerX;
    switch (fx.kind) {
      case "press": {
        // A press is on every beat: the beat target answers it (a sparkle when it is right on), and nothing else does.
        this.beatFlash = { until: now + 160, color: COLOR[fx.judgement] };
        if (fx.judgement === "perfect") this.sparkBorn = now;
        else if (fx.judgement === "miss") this.missUntil = now + 180;
        break;
      }
      case "skip":
        this.beatFlash = { until: now + 160, color: COLOR.miss };
        break;
      case "coin":
        this.burst("gold", BURST.coin, laneX(fx.lane), PLAYER_Y - 10);
        break;
      case "heart":
        this.burst("green", BURST.heart, laneX(fx.lane), PLAYER_Y - 10);
        break;
      case "hurt":
        this.hurtUntil = now + HURT.ms;
        // Beats let go by cost a quarter of a heart every few beats while the player stands there: the hero blinks, and
        // the room does not shake or burst each time.
        if (fx.source === "tempo") break;
        this.shake(TRAUMA.hurt);
        this.burst("red", BURST.hurt, feetX, PLAYER_Y - 10);
        break;
      case "battle-start":
        // The monster the player walked into jumps back to its spot in the arena. Only a boss shakes the room.
        this.enemyPos = { x: this.playerX, y: rowY(0.6) };
        if (fx.boss) this.shake(TRAUMA.bossArrives);
        break;
      case "hit":
        this.enemyHitUntil = now + HIT_KNOCK_MS;
        this.enemyFlashUntil = now + (fx.perfect ? HIT_FLASH_MS.perfect : HIT_FLASH_MS.good);
        this.lungeUntil = now + 110;
        this.slashUntil = now + 170;
        this.burst("white", fx.perfect ? BURST.perfectHit : BURST.hit, this.enemyPos.x, this.enemyPos.y - 8);
        break;
      case "enrage":
        this.enrageUntil = now + RAGE_MS;
        break;
      case "telegraph":
        break;
      case "strike":
        for (const lane of fx.lanes) {
          this.laneFlash[lane] = { until: now + LANDED.ms, hit: fx.hit };
          this.burst("dust", BURST.slamDust, laneX(lane), PLAYER_Y - 1);
        }
        this.enemyStrikeUntil = now + 160;
        this.enemyStrikeLane = fx.lanes[0];
        break;
      case "defeated": {
        const battle = this.lastEnemy;
        if (battle) this.death = { key: battle.key, boss: battle.boss, gate: battle.gate, born: now, x: this.enemyPos.x, y: this.enemyPos.y };
        this.burst("gold", fx.boss ? BURST.bossGold : BURST.defeatGold, this.enemyPos.x, this.enemyPos.y - 8);
        this.burst("dust", fx.boss ? BURST.bossDust : BURST.defeatDust, this.enemyPos.x, this.enemyPos.y - 1);
        this.shake(fx.boss ? TRAUMA.bossDefeated : TRAUMA.defeated);
        break;
      }
      case "multiplier":
      case "floor":
      case "go":
        // The banner and the jingle say it; the dungeon does not need to.
        break;
    }
  }

  /** The monster on screen in the last fight frame, for its death animation. */
  private lastEnemy: { key: string; boss: boolean; gate: boolean } | null = null;

  update(time: number) {
    this.hud.clear();
    this.lanes.clear();
    this.gateBand.clear();
    this.overlay.clear();
    const view = this.session.frame();
    const settings = this.settings();
    if (!view) {
      // The title screen: the dungeon drifts by itself.
      this.drawIdle(time);
      this.lastMode = "title";
      this.sendCount(null);
      return;
    }
    if (view.mode === "over" && this.lastMode !== "over") this.overSince = time;
    this.cameras.main.setBackgroundColor(Number(this.environmentOf(view.floor)?.background ?? 0x1a1226));
    // Strong right on the beat and gone by the middle of it; stronger on the first beat of the bar.
    const pulse = this.calm ? 0 : Math.pow(1 - view.beatFraction, 3) * (view.beatInBar === 0 ? 1 : 0.6);
    const fever = multiplierFor(view.state.score.combo) >= 4;
    this.drawWorld(view, time, pulse, fever);
    this.drawStrikes(view, time);
    this.drawEnemy(view, time);
    this.drawPlayer(view, time);
    // The warm-up and the countdown are about finding the beat: the bar is there for them even when it is turned off.
    const bar = settings.beatIndicator || Boolean(view.warmup || view.count);
    if (bar) this.drawBeatBar(view, time, fever);
    this.drawSpark(time, bar);
    this.drawEffects(view, time);
    this.sendCount(view);
    this.lastMode = view.mode;
  }

  /** The look of a floor: the training room is floor -1, before the dungeon's. */
  private environmentOf(floor: number): Environment | undefined {
    if (floor < 0) return this.trainingRoom ?? this.environments[0];
    return this.environments[environmentIndex(floor, this.environments.length)];
  }

  /** A floor in the colour of its environment, a little lighter right on the beat. Fever lights the lamps, not the floor. */
  private tintFloor(sprite: Phaser.GameObjects.TileSprite, environment: Environment | undefined, pulse: number) {
    const { red, green, blue } = Phaser.Display.Color.ValueToColor(Number(environment?.tint ?? 0x6b5b95));
    const lift = Math.round(pulse * 32);
    sprite.setTint(Phaser.Display.Color.GetColor(Math.min(255, red + lift), Math.min(255, green + lift), Math.min(255, blue + lift)));
  }

  private drawIdle(time: number) {
    this.hideEnemy();
    this.slash.setVisible(false);
    this.spark.setVisible(false);
    this.floor.setVisible(true);
    this.floor.tilePositionY = px(-((time / 1000) * 0.9 * CELL) % (TILE * 2));
    this.tintFloor(this.floor, this.environments[0], 0);
    this.nextFloor.setVisible(false);
    this.stairs.clear();
    this.cameras.main.setBackgroundColor(Number(this.environments[0]?.background ?? 0x1a1226));
    this.trauma = 0;
    this.placeCamera(time);
    for (const cell of this.cells) cell.setVisible(false);
    this.positionBraziers((time / 1000) * 0.9, 0, this.environments[0], null, false);
    this.player.setVisible(true).setTexture("player", PLAYER_BACK + 4 * walkFrame(time / IDLE_STEP_MS, true)).setScale(1).setPosition(laneX(1), PLAYER_Y).setOrigin(0.5, 1).clearTint();
    this.playerX = laneX(1);
  }

  /** The lamps along the walls, in the colour of the floor they stand on: past the stairs, the next floor's. */
  private positionBraziers(scroll: number, pulse: number, environment: Environment | undefined, next: { y: number; environment: Environment | undefined } | null, fever: boolean) {
    this.braziers.forEach((brazier, i) => {
      const row = Math.floor(i / 2);
      const spacing = 3;
      const period = (BRAZIERS / 2) * spacing;
      const y = px(rowY(((((row * spacing - scroll) % period) + period) % period) - 3));
      const tint = Number((next && y < next.y ? next.environment : environment)?.torch ?? 0xffb347);
      brazier.setVisible(true).setPosition(brazier.x, y).setTint(fever ? COLOR.perfect : tint).setAlpha(0.8 + pulse * 0.2);
    });
  }

  /**
   * The floors: the one at the bottom of the screen, and the next one from the stairs on, once they are in sight. The
   * next floor scrolls in with the rows like everything else, so a new floor is never a sudden change of colour.
   */
  private drawFloors(view: View, pulse: number, fever: boolean): void {
    const base = view.rows[0]?.floor ?? view.floor;
    const environment = this.environmentOf(base);
    this.floor.setVisible(true);
    this.floor.tilePositionY = px(-view.visualRow * CELL);
    this.tintFloor(this.floor, environment, pulse);
    this.stairs.clear();
    const first = view.rows.find((row) => row.floor > base);
    if (!first) {
      this.nextFloor.setVisible(false);
      this.positionBraziers(view.visualRow, pulse, environment, null, fever);
      return;
    }
    const next = { y: px(rowY(first.index - view.visualRow)), environment: this.environmentOf(first.floor) };
    // The same tiles as the floor under it, lined up with them: only the colour changes at the stairs.
    const floorTop = this.floor.y - this.floor.displayHeight * this.floor.originY;
    const nextTop = next.y - this.nextFloor.displayHeight;
    this.nextFloor.setVisible(true).setPosition(this.nextFloor.x, next.y);
    this.nextFloor.tilePositionY = this.floor.tilePositionY + nextTop - floorTop;
    this.tintFloor(this.nextFloor, next.environment, pulse);
    this.drawStairs(next.y);
    this.positionBraziers(view.visualRow, pulse, environment, next, fever);
  }

  /** The stairs down, on the last row before the next floor: slabs with dark risers, darker as they go down (feel.ts). */
  private drawStairs(top: number) {
    for (const band of stairBands(CELL)) {
      this.stairs.fillStyle(band.color, band.alpha);
      this.stairs.fillRect(FLOOR_LEFT, top + band.y, FLOOR_WIDTH, band.height);
    }
  }

  private drawWorld(view: View, time: number, pulse: number, fever: boolean) {
    this.drawFloors(view, pulse, fever);

    let used = 0;
    const frame = mod(Math.floor(view.stepExact), 4);
    for (const row of view.rows) {
      const ahead = row.index - view.visualRow;
      if (ahead < -4.5 || ahead > 11.5) continue;
      const y = px(rowY(ahead));
      if (row.gate && row.index !== view.foughtRow) this.drawGateBand(y, pulse);
      row.cells.forEach((cell, lane) => {
        if (cell === "." || used >= this.cells.length) return;
        // The monster being fought (or just beaten) is drawn by itself, not in its cell.
        if (cell === "e" && row.index === view.foughtRow) return;
        // A gate is one monster across the row: a boss is drawn once, in the middle, the others in every lane.
        if (row.gate && row.enemy?.boss && lane !== 1) return;
        const sprite = this.cells[used++];
        const feet = y;
        sprite.setVisible(true).setScale(1).setPosition(laneX(lane), feet).setOrigin(0.5, 1).setAlpha(1).clearTint();
        if (cell === "s") sprite.setTexture("dungeon", FRAME.spikes);
        else if (cell === "o") sprite.setTexture("poison", mod(Math.floor(view.stepExact), POISON_FRAMES));
        else if (cell === "c") sprite.setTexture("coin", mod(Math.floor(view.beatFraction * 4), 4)).setPosition(laneX(lane), feet - 3 - px(pulse * 2));
        else if (cell === "h") sprite.setTexture("heart", 4).setPosition(laneX(lane), feet - 2 - px(pulse * 2));
        else if (cell === "e" && row.enemy) {
          const boss = row.enemy.boss;
          const key = row.enemy.sprite;
          sprite.setTexture(key, boss ? frame % (BOSS_FRAMES[key]?.idle ?? 1) : ENEMY_FRONT + 4 * frame);
        }
      });
    }
    for (let i = used; i < this.cells.length; i++) this.cells[i].setVisible(false);
  }

  /** A gate row: a red band wall to wall with a bright edge, so it reads as "no way around" from far away. */
  private drawGateBand(y: number, pulse: number) {
    const top = y - TILE - (CELL - TILE) / 2;
    this.gateBand.fillStyle(COLOR.danger, 0.18 + pulse * 0.12);
    this.gateBand.fillRect(FLOOR_LEFT, top, FLOOR_WIDTH, CELL);
    this.gateBand.fillStyle(COLOR.danger, 0.7);
    this.gateBand.fillRect(FLOOR_LEFT, top, FLOOR_WIDTH, 1);
    this.gateBand.fillRect(FLOOR_LEFT, top + CELL - 1, FLOOR_WIDTH, 1);
  }

  /** The red lanes of the strikes on their way, each with a marker that falls to the player's row as the strike comes. */
  private drawStrikes(view: View, time: number) {
    const now = time;
    for (const strike of view.battle?.strikes ?? []) {
      const left = strike.beatsLeft;
      if (left < -0.2) continue;
      const intensity = clamp01(1 - left / 2.4);
      // In the last beat the lane is armed: stronger, with a light edge (feel.ts). It changes once; it never blinks.
      const look = strikeLook(left);
      for (const lane of strike.lanes) {
        const x = FLOOR_LEFT + CELL * lane;
        const top = rowY(ENEMY_AHEAD) - TILE - 2;
        this.lanes.fillStyle(COLOR.danger, look.fill);
        this.lanes.fillRect(x + 1, top, CELL - 2, PLAYER_Y + 4 - top);
        this.lanes.lineStyle(1, look.armed ? COLOR.dangerLight : COLOR.danger, look.edge);
        this.lanes.strokeRect(x + 1.5, top + 0.5, CELL - 3, PLAYER_Y + 3 - top);
        // The falling marker: it hits the player's row on the beat the strike lands.
        const markerY = px(strikeMarkerY(left));
        this.lanes.fillStyle(COLOR.paper, 0.5 + intensity * 0.5);
        this.lanes.fillRect(x + 3, markerY - 2, CELL - 6, 4);
        this.lanes.fillStyle(COLOR.danger, 1);
        this.lanes.fillRect(x + 4, markerY - 1, CELL - 8, 2);
        // A "!" above the player's row of that lane.
        const markX = x + CELL / 2;
        this.lanes.fillStyle(COLOR.paper, 0.7 + intensity * 0.3);
        this.lanes.fillRect(markX - 1, PLAYER_Y - 30, 2, 5);
        this.lanes.fillRect(markX - 1, PLAYER_Y - 24, 2, 2);
      }
    }
    // Where a strike just landed: a light puff, red when it caught the player.
    this.laneFlash.forEach((flash, lane) => {
      const left = flash.until - now;
      if (left <= 0) return;
      this.lanes.fillStyle(flash.hit ? COLOR.danger : COLOR.paper, (left / LANDED.ms) * (flash.hit ? LANDED.hit : LANDED.dodged));
      this.lanes.fillRect(FLOOR_LEFT + CELL * lane, rowY(ENEMY_AHEAD) - TILE - 2, CELL, PLAYER_Y + 6 - rowY(ENEMY_AHEAD) + TILE + 2);
    });
  }

  private hideEnemy() {
    this.enemy.setVisible(false);
    for (const wing of this.wings) wing.setVisible(false);
  }

  /** The monster of a fight, and for a gate its twins in the two other lanes: same frame, same tint, same bob. */
  private placeEnemy(x: number, y: number, key: string, index: number, gate: boolean, alpha: number) {
    this.enemy.setVisible(true).setScale(1).setAlpha(alpha).setTexture(key, index).setCrop().setPosition(px(x), px(y));
    this.wings.forEach((wing, i) => {
      wing
        .setVisible(gate)
        .setScale(1)
        .setAlpha(alpha)
        .setTexture(key, index)
        .setCrop()
        .setPosition(px(x) + (i ? CELL : -CELL), px(y));
    });
  }

  /**
   * A beaten monster `rows` pixels into the floor: drawn that much lower, with its bottom rows cut off, so it sinks
   * through the line of its feet a whole pixel at a time.
   */
  private sinkEnemy(rows: number) {
    for (const sprite of [this.enemy, ...this.wings]) {
      if (!sprite.visible) continue;
      sprite.setCrop(0, 0, sprite.frame.width, sprite.frame.height - rows).setY(sprite.y + rows);
    }
  }

  private tintEnemy(tint: number | null, mode: number) {
    for (const sprite of [this.enemy, ...this.wings]) {
      if (tint === null) sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      else sprite.setTint(tint).setTintMode(mode);
    }
  }

  private drawEnemy(view: View, time: number) {
    const battle = view.battle;
    const frame = mod(Math.floor(view.stepExact), 4);
    if (!battle) {
      this.slash.setVisible(false);
      // The last monster, beaten: a white flash, then it sinks into the floor (feel.ts DEATH). A boss keeps its hurt face.
      if (this.death) {
        const { key, boss, gate, born, x, y } = this.death;
        const age = time - born;
        this.placeEnemy(x, y, boss && BOSS_FRAMES[key] ? `${key}-hit` : key, boss ? 0 : ENEMY_FRONT, gate, 1);
        const rows = sunkRows(age, boss, this.enemy.frame.height);
        if (rows === null) {
          this.death = null;
          this.hideEnemy();
        } else {
          this.sinkEnemy(rows);
          this.tintEnemy(age < DEATH.flashMs ? COLOR.paper : null, Phaser.TintModes.FILL);
        }
      } else this.hideEnemy();
      return;
    }
    const boss = battle.enemy.boss;
    const key = battle.enemy.sprite;
    this.lastEnemy = { key, boss, gate: battle.gate && !boss };
    // It glides to its spot after the player walks into it, leans toward the lane it slams, and is knocked back by hits.
    const target = { x: laneX(1), y: rowY(ENEMY_AHEAD) };
    this.enemyPos.x += (target.x - this.enemyPos.x) * 0.25;
    this.enemyPos.y += (target.y - this.enemyPos.y) * 0.25;
    const lean = time < this.enemyStrikeUntil ? (laneX(this.enemyStrikeLane) - target.x) * 0.25 : 0;
    const knock = time < this.enemyHitUntil ? -2 : 0;
    // Stomping to the music: up a couple of pixels right on the beat, then down.
    const bob = this.calm ? 0 : px(Math.pow(1 - view.beatFraction, 2) * 2);
    const hit = time < this.enemyHitUntil;
    // A boss has its own hurt frames: it never goes white, which on a sprite that big would be a flash on every beat.
    const flash = !boss && time < this.enemyFlashUntil;
    const rage = time < this.enrageUntil;
    const frames = BOSS_FRAMES[key];
    const texture = boss && hit && frames ? `${key}-hit` : key;
    const index = boss ? frame % ((hit ? frames?.hit : frames?.idle) ?? 1) : ENEMY_FRONT + 4 * frame;
    const tremble = rage && !this.calm ? rageTremble(time) : 0;
    this.placeEnemy(this.enemyPos.x + lean + tremble, this.enemyPos.y + knock - bob, texture, index, battle.gate && !boss, 1);
    if (flash) this.tintEnemy(COLOR.paper, Phaser.TintModes.FILL);
    else if (rage) this.tintEnemy(COLOR.danger, Phaser.TintModes.MULTIPLY);
    else this.tintEnemy(null, Phaser.TintModes.MULTIPLY);

    const slashLeft = this.slashUntil - time;
    this.slash.setVisible(slashLeft > 0).setPosition(px(this.enemyPos.x), px(this.enemyPos.y - this.enemy.displayHeight / 2));
    if (slashLeft > 0) this.slash.setFrame(Math.min(4, Math.floor((1 - slashLeft / 170) * 5)));

    // Health bar above it, as wide as the monster (all three lanes for a gate).
    const width = boss ? this.enemy.displayWidth - 6 : battle.gate ? CELL * 3 - 8 : TILE + 8;
    const top = px(this.enemyPos.y - this.enemy.displayHeight - 6);
    const left = px(laneX(1) - width / 2);
    const filled = Math.max(0, battle.enemyHp / battle.enemy.hp);
    this.hud.fillStyle(COLOR.ink, 1);
    this.hud.fillRect(left - 1, top - 1, width + 2, 5);
    this.hud.fillStyle(COLOR.dangerDark, 1);
    this.hud.fillRect(left, top, width, 3);
    this.hud.fillStyle(COLOR.danger, 1);
    this.hud.fillRect(left, top, px(width * filled), 3);
    this.hud.fillStyle(COLOR.dangerLight, 1);
    this.hud.fillRect(left, top, px(width * filled), 1);
  }

  private drawPlayer(view: View, time: number) {
    const targetX = laneX(view.lane);
    this.playerX = this.calm ? targetX : this.playerX + (targetX - this.playerX) * 0.5;
    const step = view.stepExact - Math.floor(view.stepExact);
    const running = view.mode === "run" && view.countdown <= 0;
    // The run is over: after a moment the hero stops, turns around to face you, and greys out (feel.ts FALL).
    const turned = view.mode === "over" && time - this.overSince >= FALL.turnMs;
    // A hop on every beat: up in the air through the hop.
    const air = running ? Math.sin(Math.PI * Math.min(1, step / HOP)) : 0;
    const bob = this.calm ? 0 : px(air * 2 + (view.mode === "battle" ? Math.pow(1 - view.beatFraction, 2) : 0));
    const lunge = time < this.lungeUntil ? 3 : 0;
    const walk = walkFrame(view.stepExact, running);
    this.player
      .setVisible(true)
      .setTexture("player", turned ? PLAYER_FRONT + 4 * WALK_FRAME.stand : PLAYER_BACK + 4 * walk)
      .setScale(1)
      .setPosition(px(this.playerX), PLAYER_Y - bob - lunge)
      .setOrigin(0.5, 1);
    // A hit taken: the hero blinks red (feel.ts HURT), the classic way, and the screen stays as it was.
    const hurt = hurtLook(time - (this.hurtUntil - HURT.ms));
    if (hurt) this.player.setTint(COLOR.danger).setTintMode(hurt === "fill" ? Phaser.TintModes.FILL : Phaser.TintModes.MULTIPLY);
    else if (turned) this.player.setTint(COLOR.miss).setTintMode(Phaser.TintModes.MULTIPLY);
    else if (time < this.missUntil) this.player.setTint(0x777777).setTintMode(Phaser.TintModes.MULTIPLY);
    else this.player.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    // A soft shadow that shrinks while the player is in the air.
    this.lanes.fillStyle(COLOR.ink, 0.35);
    this.lanes.fillEllipse(px(this.playerX), PLAYER_Y - 1, 12 - px(air * 4), 4 - px(air));
  }

  /** The sparkle of a press right on the beat: on the beat target, or at the hero's feet when the bar is hidden. */
  private drawSpark(time: number, bar: boolean) {
    const frame = sparkFrame(time - this.sparkBorn);
    this.spark.setVisible(frame !== null);
    if (frame === null) return;
    this.spark.setFrame(frame).setPosition(bar ? WORLD.width / 2 : px(this.playerX), bar ? BEAT_BAR.y : PLAYER_Y - 2);
  }

  private drawEffects(view: View, time: number) {
    // The end of a run: the dungeon darkens in a few steps behind the hero before the game-over panel comes.
    if (view.mode === "over") {
      this.overlay.fillStyle(COLOR.ink, fallDim(time - this.overSince));
      this.overlay.fillRect(-900, -900, 2000, 2200);
    }
    this.placeCamera(time);
  }

  /**
   * The coming beats slide in from both sides and meet in the middle on the beat. Red ones are strikes. They are spaced
   * by time, so a groove's uneven steps look the way they sound.
   */
  private drawBeatBar(view: View, time: number, fever: boolean) {
    const cx = WORLD.width / 2;
    const y = BEAT_BAR.y;
    this.hud.fillStyle(COLOR.ink, 0.55);
    this.hud.fillRoundedRect(cx - BEAT_BAR.width / 2, y - 5, BEAT_BAR.width, 10, 3);
    const strikes = new Set((view.battle?.strikes ?? []).map((strike) => Math.round(view.stepExact + strike.beatsLeft)));
    for (const { step, in: dt } of view.ahead) {
      if (dt < -0.15 || dt > BEAT_BAR.beats) continue;
      const alpha = dt < 0 ? 1 + dt / 0.15 : clamp01((BEAT_BAR.beats - dt) / 0.8);
      const offset = dt * BEAT_BAR.spacing;
      const color = strikes.has(step) ? COLOR.danger : step === this.firstStep(view) || fever ? COLOR.perfect : COLOR.paper;
      const tall = strikes.has(step) ? 6 : 4;
      this.hud.fillStyle(color, alpha);
      this.hud.fillRect(px(cx - offset) - 1 - 4, y - tall / 2, 2, tall);
      this.hud.fillRect(px(cx + offset) - 1 + 4, y - tall / 2, 2, tall);
    }
    // The target in the middle swells on each beat, and shows how the last press went.
    const flash = time < this.beatFlash.until ? this.beatFlash.color : COLOR.paper;
    const size = 2 + (this.calm ? 0 : px(Math.pow(1 - view.beatFraction, 4) * 2));
    this.hud.fillStyle(flash, 1);
    this.hud.fillTriangle(cx, y - size - 1, cx - size, y, cx + size, y);
    this.hud.fillTriangle(cx, y + size + 1, cx - size, y, cx + size, y);
  }

  private firstStep(view: View) {
    return Math.round(view.stepExact + view.countdown);
  }

  /** The countdown is React's (components/Countdown.tsx): it gets what to show, on every frame it shows. */
  private sendCount(view: View | null) {
    const count = countOf(view);
    if (count) {
      this.counting = true;
      this.bus.emit("count", count);
    } else if (this.counting) {
      this.counting = false;
      this.bus.emit("count", null);
    }
  }
}
