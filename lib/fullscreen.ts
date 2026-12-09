// Full screen for the game. A phone shows the page with the browser's bars around it, so on a touch screen the game
// asks for the whole display when the player starts it (the request must come from a tap). iPhone Safari has no
// element fullscreen at all: there `supported()` is false, and the page (fixed to the viewport) is all that can be done.

type FullscreenDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void; webkitFullscreenEnabled?: boolean };
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

export const fullscreenSupported = (doc: Document = document): boolean => {
  const d = doc as FullscreenDocument;
  return Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled);
};

export const isFullscreen = (doc: Document = document): boolean => {
  const d = doc as FullscreenDocument;
  return Boolean(d.fullscreenElement || d.webkitFullscreenElement);
};

/** A finger is the main pointer: a phone or a tablet, where the game should take the whole screen. */
export const isTouchDevice = (): boolean => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

/** Asks for the whole display. Call from a tap or key press; a refusal is fine (the page still fills the window). */
export async function enterFullscreen(doc: Document = document): Promise<boolean> {
  if (!fullscreenSupported(doc) || isFullscreen(doc)) return isFullscreen(doc);
  const root = doc.documentElement as FullscreenElement;
  try {
    await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: "hide" }) : root.webkitRequestFullscreen?.());
    // A portrait column is what the game is drawn for: keep a phone from turning it sideways (best effort).
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> } | undefined)?.lock?.("portrait").catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export async function exitFullscreen(doc: Document = document): Promise<void> {
  if (!isFullscreen(doc)) return;
  const d = doc as FullscreenDocument;
  try {
    await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
  } catch {
    // Already out.
  }
}
