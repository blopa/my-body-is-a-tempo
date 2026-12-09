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
    // A game takes the whole screen, behind a notch or camera hole too. Left to itself Capacitor pads the page away
    // from them (a black band at the top); the page keeps its own text and buttons clear instead (globals.css).
    SystemBars: { hidden: true, style: "DARK", insetsHandling: "disable" },
  },
};

export default config;
