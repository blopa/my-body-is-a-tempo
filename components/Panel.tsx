"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { useMenuKeys } from "./useMenuKeys";

/**
 * The frame of every full-screen panel: the pack's wooden frame around a brown inside, over the dimmed game. It takes
 * focus when it opens and gives it back when it closes, so the keyboard never ends up behind it. Escape is handled by
 * the app; the arrow keys move between its choices (useMenuKeys). It steps in (rg-enter): two frames up and in, no bounce.
 */
export default function Panel({ title, children, wide = false, label }: { title: string; children: ReactNode; wide?: boolean; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useMenuKeys(ref);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // A button that asked for focus itself (Play again, Resume) keeps it; otherwise the dialog takes it.
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    return () => previous?.focus?.();
  }, []);
  return (
    <div className="rg-dim absolute inset-0 z-30 flex items-center justify-center p-3 pt-[calc(0.75rem+var(--safe-top))] pb-[calc(0.75rem+var(--safe-bottom))]">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label ?? title}
        tabIndex={-1}
        className={`rg-panel rg-enter flex max-h-full w-full flex-col outline-none ${wide ? "max-w-[calc(var(--px)*240)]" : "max-w-[calc(var(--px)*150)]"}`}
      >
        <div className="rg-inset flex min-h-0 flex-col gap-3 px-2 py-1">
          <h2 className="rg-big rg-accent rg-outlined text-center">{title}</h2>
          {children}
        </div>
      </div>
    </div>
  );
}
