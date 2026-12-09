import type { NextConfig } from "next";

// The GitHub Pages build is served under /my-body-is-a-tempo (the workflow sets this); a local build and the
// Capacitor app are served from the root. lib/base-path.ts reads the same variable for what Next cannot prefix:
// plain <img> tags, the stylesheet's pictures and the game's own asset loader.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
