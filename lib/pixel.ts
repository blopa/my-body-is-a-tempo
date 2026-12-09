// The pixel scale of the game, shared by the Phaser scene and the React screens around it, so the panels and buttons
// (the pack's nine-slice art) and the sprites are drawn at the same whole zoom, and the text at a size that fits them.
import { VIEW } from "./layout";

/** The biggest whole zoom at which the whole 176x320 screen fits the window: every game pixel stays the same size. */
export const pixelZoom = (width: number, height: number) => Math.max(1, Math.floor(Math.min(width / VIEW.width, height / VIEW.height)));

/**
 * The scale of the text (Press Start 2P, the site's pixel font, drawn on an 8 px grid): about 0.7 of the art's zoom, so
 * a panel holds some 25 characters a line at any size, in half steps (crisp on the high-density screens of phones,
 * where the zoom is small) and never under 1.
 */
export const textZoom = (zoom: number) => Math.max(1, Math.round(zoom * 1.4) / 2);

/** The scale of the small sprites that sit in the text (keys, hearts, the coin): a whole zoom, so they stay sharp. */
export const iconZoom = (zoom: number) => Math.max(2, Math.round(zoom * 0.75));
