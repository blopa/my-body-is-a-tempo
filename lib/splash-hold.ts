"use client";

import { useEffect, useState } from "react";

/** How long the GNAF logo stays up at least, from the moment the game mounts, even if the game loads faster than that. */
export const SPLASH_MIN_MS = 2500;

/**
 * Whether the GNAF splash should still be showing: while the game loads, and for at least `minMs` after it mounted,
 * so a fast load does not flash the logo away before anyone can read it. It starts true, so the page rendered at
 * build time has the logo up.
 */
export function useSplashHold(loading: boolean, minMs = SPLASH_MIN_MS): boolean {
  const [held, setHeld] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setHeld(false), minMs);
    return () => clearTimeout(timer);
  }, [minMs]);

  return loading || held;
}
