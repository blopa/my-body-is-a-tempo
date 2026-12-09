import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Phaser needs WebGL, so the scene is checked in a browser; its numbers are feel.ts's, tested on their own. These keep
// the rules of its look from coming back undone.
const source = readFileSync(path.join(process.cwd(), "lib/phaser/PlayScene.ts"), "utf8");
const boot = readFileSync(path.join(process.cwd(), "lib/phaser/BootScene.ts"), "utf8");

describe("PlayScene", () => {
  it("only ever zooms the camera to the whole pixel zoom: no zoom punch breaks the grid of the dungeon", () => {
    const zooms = source.match(/setZoom\(([^)]*)\)/g) ?? [];
    expect(zooms).toEqual(["setZoom(this.zoom)", "setZoom(this.zoom)"]);
  });

  it("shakes by whole pixels from feel.ts, never with Phaser's random per-frame shake", () => {
    expect(source).not.toMatch(/cameras\.main\.shake\(/);
    expect(source).toMatch(/shakeOffset\(this\.trauma, time\)/);
  });

  it("a quarter of a heart for beats let go by blinks the hero, and does not shake the room or burst", () => {
    const hurt = source.match(/case "hurt":([\s\S]*?)case "battle-start":/)?.[1] ?? "";
    expect(hurt).toMatch(/this\.hurtUntil = now \+ HURT\.ms;[\s\S]*if \(fx\.source === "tempo"\) break;[\s\S]*this\.shake\(TRAUMA\.hurt\)/);
  });

  it("never jitters a sprite by a new random offset every frame", () => {
    expect(source).not.toMatch(/Math\.random|Phaser\.Math\.Between/);
  });

  it("draws in the pack's palette (feel.ts FX_COLOR), with no colour of its own for the effects", () => {
    expect(source).toMatch(/const COLOR = FX_COLOR;/);
    expect(source).not.toMatch(/0xffffff|0x000000|HSVToRGB/);
  });

  it("covers no more of the screen than the end of a run: a hit taken no longer turns it red", () => {
    const overlays = source.match(/this\.overlay\.fillStyle\(.*\);/g) ?? [];
    expect(overlays).toEqual(["this.overlay.fillStyle(COLOR.ink, fallDim(time - this.overSince));"]);
  });

  // Regression: the whole dungeon used to take the next floor's colours on the frame the boss's health hit zero, while
  // the hero was still under it, so the stage changed under the player all at once. A floor's colour now belongs to
  // its rows, and the next one scrolls in from the stairs.
  it("colours the floors by the rows they belong to, not by the bosses beaten: the next floor scrolls in at the stairs", () => {
    expect(source).not.toMatch(/state\.bosses/);
    expect(source).toMatch(/view\.rows\.find\(\(row\) => row\.floor > base\)/);
    expect(source).toMatch(/this\.drawStairs\(next\.y\)/);
    // The tutorial's training room (floor -1) has a look of its own, apart from the floors the dungeon cycles through.
    expect(source).toMatch(/if \(floor < 0\) return this\.trainingRoom/);
    expect(source).toMatch(/environments\.filter\(\(environment\) => !environment\.training\)/);
  });

  it("plays the pack's sparkle for a press on the beat, loaded at the size feel.ts expects", () => {
    expect(boot).toMatch(/load\.spritesheet\("spark", path\("fx\/spark\.png"\), \{ frameWidth: 10, frameHeight: 8 \}\)/);
    expect(source).toMatch(/sparkFrame\(time - this\.sparkBorn\)/);
  });
});
