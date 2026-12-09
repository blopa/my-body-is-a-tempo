import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import path from "node:path";
import { afterEach } from "vitest";

// findBy* and waitFor wait 1 s by default; the screens are big DOM trees and a full run renders many at once.
configure({ asyncUtilTimeout: 5000 });

// The Career Log reads the saved portfolio from here in tests, never the real content/portfolio.
process.env.PORTFOLIO_DIR = path.join(import.meta.dirname, "fixtures", "portfolio");

afterEach(() => {
  cleanup();
});
