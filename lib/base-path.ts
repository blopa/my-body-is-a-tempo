/**
 * Where the site is served from. The GitHub Pages build lives under /my-body-is-a-tempo (the workflow sets
 * NEXT_PUBLIC_BASE_PATH, which next.config.ts also hands to Next as `basePath`); a local build and a Capacitor
 * app are served from the root, so it is empty. No trailing slash.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** A root-absolute path ("/gnaf-logo.svg") under the base path. Plain `<img>` and CSS urls need this; next/link does it alone. */
export const withBase = (path: string, base = BASE_PATH) => `${base}${path}`;
