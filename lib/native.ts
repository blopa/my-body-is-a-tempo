// What the game does differently inside the Android app (Capacitor, android/). In a browser all of it is inert.
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

/** True inside the app, false on the website. */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

/**
 * Calls `handler` on the system back button or gesture. Listening replaces Android's own handling, so the handler has
 * to do something with every press. Returns the way to stop listening.
 */
export function onBackButton(handler: () => void): () => void {
  if (!isNativeApp()) return () => {};
  const listener = App.addListener("backButton", handler);
  return () => void listener.then((l) => l.remove());
}

/** Back from the first screen: the app goes to the background, as Android apps do. */
export const leaveApp = (): void => void App.minimizeApp();
