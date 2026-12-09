// Where things are on the portrait screen. Plain numbers, so the scene and its tests agree.
import { LANES } from "./lanes";

/** The screen the menus, the HUD and the touch controls are laid out on, in the pixels of their art (at the zoom --px). */
export const VIEW = { width: 176, height: 320 } as const;
/**
 * The dungeon is zoomed in closer than the screens: one of its pixels is this many pixels of their art. Inside it every
 * sprite is drawn at its own size (1x1), so the camera zoom is the only scale and all its pixels are the same size.
 */
export const WORLD_ZOOM = 2;
/** The same screen in the dungeon's own pixels: everything below is in these. */
export const WORLD = { width: VIEW.width / WORLD_ZOOM, height: VIEW.height / WORLD_ZOOM } as const;
export const TILE = 16;
/** One lane and one row are one tile: a sprite fills its lane, and three lanes make a floor three tiles wide. */
export const CELL = TILE;
export const FLOOR_WIDTH = CELL * LANES;
export const FLOOR_LEFT = (WORLD.width - FLOOR_WIDTH) / 2;
/** The player stands here (the feet of the sprite). */
export const PLAYER_Y = 122;

export const laneX = (lane: number) => FLOOR_LEFT + CELL * lane + CELL / 2;

/** The screen y of a row that is `rowsAhead` rows in front of the player (negative: behind). */
export const rowY = (rowsAhead: number) => PLAYER_Y - rowsAhead * CELL;

/** A fight happens in the lanes: the monster stands this many rows ahead of the player, over the middle lane. */
export const ENEMY_AHEAD = 3.5;
/**
 * The beat bar under the player: the coming beats slide in from both sides to the centre, `spacing` px per beat. It is
 * `width` px wide, a little wider than the floor, so a beat is far enough from the next to read.
 */
export const BEAT_BAR = { y: 137, spacing: 9, beats: 2.4, width: 64 } as const;
/**
 * The grade of a press (Perfect, Good, Miss) sits right over the beat bar, under the hero's feet: where the timing is
 * read, not over the rows the player is about to step into.
 */
export const JUDGE_Y = BEAT_BAR.y - 9;
/**
 * Where the banners (FIGHT!, BOSS!, x2!) cross the screen. Running, over the far rows. In a fight, halfway between the
 * monster's feet and the hero's head, so a banner never sits on the monster it names (a boss is 50 px tall) and stays
 * clear of the "!" marks of the strikes.
 */
export const BANNER_Y = { run: 60, fight: (rowY(ENEMY_AHEAD) + PLAYER_Y - TILE) / 2 } as const;
/** The red marker of a strike falls from the monster to the player's row as the strike comes: its y, `beatsLeft` before. */
export const strikeMarkerY = (beatsLeft: number, lead = 2) => {
  const top = rowY(ENEMY_AHEAD) + 2;
  const progress = Math.min(1, Math.max(0, 1 - beatsLeft / lead));
  return top + (PLAYER_Y - 5 - top) * progress;
};
