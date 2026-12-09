import { BASE_PATH } from "./base-path";

/** Where the build puts the game's files (scripts/build-assets.mjs), under the base path. A plain module: the server renders with it. */
export const ASSET_BASE = `${BASE_PATH}/assets`;

/**
 * The pictures the stylesheet draws (app/globals.css). CSS cannot know the base path, so it never writes a url():
 * it says `var(--img-ui-panel)`, and the root layout sets that variable (cssImageVars) to the full url. A test keeps
 * this list and the stylesheet in step.
 */
export const CSS_IMAGES = [
  "ui/panel.png",
  "ui/panel-inset.png",
  "ui/well.png",
  "ui/dialog.png",
  "ui/button.png",
  "ui/button-hover.png",
  "ui/button-pressed.png",
  "ui/button-disabled.png",
  "ui/arrow-left.png",
  "ui/arrow-left-hover.png",
  "ui/arrow-right.png",
  "ui/arrow-right-hover.png",
  "ui/check-off.png",
  "ui/check-on.png",
  "ui/grabber.png",
  "ui/key-left.png",
  "ui/key-right.png",
  "ui/key-down.png",
  "ui/key-escape.png",
  "ui/key-space.png",
  "items/coin.png",
  "ui/heart.png",
] as const;

/** "ui/panel.png" -> "--img-ui-panel" */
export const cssImageVar = (file: string) => `--img-${file.replace(/\.[a-z]+$/, "").replace(/\//g, "-")}`;

/** The custom properties for the root element: every picture of the stylesheet, as a url under `base`. */
export function cssImageVars(base = ASSET_BASE): Record<string, string> {
  return Object.fromEntries(CSS_IMAGES.map((file) => [cssImageVar(file), `url("${base}/${file}")`]));
}
