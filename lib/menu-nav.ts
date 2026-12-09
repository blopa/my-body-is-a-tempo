// Moving through a menu with the keyboard: up and down go from one choice to the next (round at both ends), Home and
// End jump to the ends. Tab still works; this is for players who only use the arrows and Enter.

export type NavMove = "next" | "prev" | "first" | "last";

export const NAV_KEYS: Readonly<Record<string, NavMove>> = { ArrowDown: "next", ArrowUp: "prev", Home: "first", End: "last" };

/** What a menu can focus. `data-nav-skip` leaves something out (the track arrows, which the side arrows already drive). */
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function menuItems(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest("[data-nav-skip], [hidden], [aria-hidden='true']"));
}

/**
 * The index to focus after a move, from the one focused now (-1 when the focus is not on a choice: then any move
 * lands on `start`, the menu's main choice, except Home and End).
 */
export function navIndex(count: number, current: number, move: NavMove, start = 0): number {
  if (count <= 0) return -1;
  if (move === "first") return 0;
  if (move === "last") return count - 1;
  if (current < 0 || current >= count) return Math.min(Math.max(start, 0), count - 1);
  return (current + (move === "next" ? 1 : -1) + count) % count;
}
