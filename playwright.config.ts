import { defineConfig, devices } from "@playwright/test";

// Browser tests, against the static export in out/ (npm run build first: `npm run test:e2e` does). They build with
// no base path, so the game is at /en/. Desktop uses the keyboard, the phone project uses touch. They are not part of
// CI: it only runs the unit tests.
const PORT = 4173;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1100, height: 800 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx serve out -l ${PORT} --no-clipboard`,
    url: `http://localhost:${PORT}/en/`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
