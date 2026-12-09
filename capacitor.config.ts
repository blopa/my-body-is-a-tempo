import type { CapacitorConfig } from "@capacitor/cli";

// The Android app is the static export (out/) in a web view. `npm run android:sync` builds it with no base path and
// copies it into android/. See docs/GOOGLE_PLAY.md.
const config: CapacitorConfig = {
  appId: "com.werules.bodyisatempo",
  appName: "My Body Is a Tempo",
  webDir: "out",
  // The game's ink color (app/globals.css), so nothing white shows before the page does.
  backgroundColor: "#131b1b",
  plugins: {
    // A game takes the whole screen. Capacitor still keeps the page clear of a notch or camera hole.
    SystemBars: { hidden: true, style: "DARK" },
  },
};

export default config;
