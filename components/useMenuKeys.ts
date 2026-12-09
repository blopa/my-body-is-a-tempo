"use client";

import { type RefObject, useEffect } from "react";
import { NAV_KEYS, menuItems, navIndex } from "@/lib/menu-nav";

/**
 * Arrow keys for the menu inside `ref`: up and down move the focus, Home and End jump to the ends, and Enter ticks a
 * checkbox (the browser only does that on Space). It listens on the window, so the keys work even when nothing has the
 * focus yet; the choice marked `data-nav-default` is where the first press lands. Only one menu is on screen at a time.
 */
export function useMenuKeys(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const root = ref.current;
      if (!root || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const active = document.activeElement;
      if (event.key === "Enter" && active instanceof HTMLInputElement && active.type === "checkbox" && root.contains(active)) {
        event.preventDefault();
        active.click();
        return;
      }
      const move = NAV_KEYS[event.key] ?? NAV_KEYS[event.code];
      if (!move) return;
      const items = menuItems(root);
      if (items.length === 0) return;
      event.preventDefault();
      const start = items.findIndex((el) => el.hasAttribute("data-nav-default"));
      const next = items[navIndex(items.length, items.indexOf(active as HTMLElement), move, start)];
      next?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ref]);
}
