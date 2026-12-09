import { describe, expect, it } from "vitest";
import { BANNER_Y, BEAT_BAR, CELL, ENEMY_AHEAD, FLOOR_LEFT, FLOOR_WIDTH, JUDGE_Y, PLAYER_Y, TILE, VIEW, WORLD, WORLD_ZOOM, laneX, rowY, strikeMarkerY } from "@/lib/layout";

describe("layout", () => {
  it("zooms the dungeon in a whole number of times over the screens, so its pixels are all the same size", () => {
    expect(Number.isInteger(WORLD_ZOOM)).toBe(true);
    expect(WORLD.width * WORLD_ZOOM).toBe(VIEW.width);
    expect(WORLD.height * WORLD_ZOOM).toBe(VIEW.height);
  });

  it("centres three lanes of equal width on the screen, each wide enough for a sprite, on whole pixels", () => {
    expect(FLOOR_WIDTH).toBe(CELL * 3);
    expect(FLOOR_LEFT * 2 + FLOOR_WIDTH).toBe(WORLD.width);
    expect(laneX(1)).toBe(WORLD.width / 2);
    expect(laneX(2) - laneX(0)).toBe(CELL * 2);
    // A 16 px sprite fills its lane.
    expect(CELL).toBe(TILE);
    // A 16 px sprite centred in a lane starts on a whole pixel.
    for (const lane of [0, 1, 2]) expect(Number.isInteger(laneX(lane) - TILE / 2)).toBe(true);
  });

  it("puts rows ahead above the player, a whole row apart, and the player near the bottom", () => {
    expect(rowY(0)).toBe(PLAYER_Y);
    expect(rowY(1)).toBe(PLAYER_Y - CELL);
    expect(rowY(-1)).toBeGreaterThan(PLAYER_Y);
    expect(PLAYER_Y).toBeGreaterThan(WORLD.height / 2);
    expect(PLAYER_Y).toBeLessThan(WORLD.height);
  });

  it("drops a strike's marker from the monster to the player's row, reaching it on the beat the strike lands", () => {
    expect(strikeMarkerY(2)).toBeCloseTo(rowY(ENEMY_AHEAD) + 2, 6);
    expect(strikeMarkerY(1)).toBeGreaterThan(strikeMarkerY(2));
    expect(strikeMarkerY(0)).toBe(PLAYER_Y - 5);
    expect(strikeMarkerY(-1)).toBe(strikeMarkerY(0));
    expect(strikeMarkerY(5)).toBe(strikeMarkerY(2));
  });

  it("puts the beat bar under the player and inside the screen, with the coming beats inside the bar", () => {
    expect(BEAT_BAR.y).toBeGreaterThan(PLAYER_Y);
    expect(BEAT_BAR.y).toBeLessThan(WORLD.height);
    expect(BEAT_BAR.width).toBeGreaterThanOrEqual(FLOOR_WIDTH);
    expect(BEAT_BAR.width).toBeLessThanOrEqual(WORLD.width);
    expect(BEAT_BAR.beats * BEAT_BAR.spacing + 6).toBeLessThan(BEAT_BAR.width / 2);
  });

  it("grades a press between the hero's feet and the beat bar, clear of both, never over the rows ahead", () => {
    // The grade is a line of the screens' small text, a few pixels of the dungeon tall.
    expect(JUDGE_Y - 2).toBeGreaterThan(PLAYER_Y);
    expect(JUDGE_Y + 2).toBeLessThan(BEAT_BAR.y - 5);
  });

  it("puts a fight's banners between the monster's feet and the hero's head, above the strikes' marks", () => {
    expect(BANNER_Y.fight).toBeGreaterThan(rowY(ENEMY_AHEAD) + 3);
    expect(BANNER_Y.fight + 3).toBeLessThan(PLAYER_Y - 30);
    expect(BANNER_Y.run).toBeLessThan(BANNER_Y.fight);
  });
});
