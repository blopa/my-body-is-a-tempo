import Phaser from "phaser";
import { ASSET_BASE } from "../asset-base";

// 16 px frames: the tiles, the heroes and the small monsters. The player and the monsters have one column per
// facing (front, back, left, right) and one row per animation frame.
const SHEETS_16 = ["player", "slime", "skull", "snake", "spirit"] as const;

/** The only job of this scene is to load everything and start the play scene. */
export default class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  preload() {
    const bar = this.add.rectangle(this.scale.width / 2, this.scale.height / 2, 0, 6, 0xffffff);
    this.load.on("progress", (value: number) => bar.setSize(120 * value, 6));
    const path = (file: string) => `${ASSET_BASE}/${file}`;
    for (const name of SHEETS_16) this.load.spritesheet(name, path(`actors/${name}.png`), { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet("giant-slime", path("bosses/giant-slime-idle.png"), { frameWidth: 62, frameHeight: 52 });
    this.load.spritesheet("demon-cyclop", path("bosses/demon-cyclop-idle.png"), { frameWidth: 50, frameHeight: 50 });
    // A boss shows its hurt frames when hit.
    this.load.spritesheet("giant-slime-hit", path("bosses/giant-slime-hit.png"), { frameWidth: 62, frameHeight: 52 });
    this.load.spritesheet("demon-cyclop-hit", path("bosses/demon-cyclop-hit.png"), { frameWidth: 50, frameHeight: 50 });
    this.load.spritesheet("dungeon", path("tiles/dungeon.png"), { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet("poison", path("tiles/poison.png"), { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet("floor", path("tiles/interior-floor.png"), { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet("coin", path("items/coin.png"), { frameWidth: 10, frameHeight: 10 });
    this.load.spritesheet("heart", path("ui/heart.png"), { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet("cut", path("fx/cut-double.png"), { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet("spark", path("fx/spark.png"), { frameWidth: 10, frameHeight: 8 });
    this.load.spritesheet("shield", path("fx/shield.png"), { frameWidth: 24, frameHeight: 26 });
  }

  create() {
    // One white pixel: every particle, tinted.
    const dot = this.add.graphics();
    dot.fillStyle(0xffffff, 1);
    dot.fillRect(0, 0, 1, 1);
    dot.generateTexture("px", 1, 1);
    dot.destroy();
    this.scene.start("play");
  }
}
