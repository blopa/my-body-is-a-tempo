"use client";

import { type CSSProperties, useEffect, useState } from "react";
import type { Emitter } from "@/lib/emitter";
import type { CareerEntry } from "@/lib/career";
import type { ResumeGameStrings } from "@/lib/content";
import type { ResumeGameEvents } from "@/lib/events";

const SHOWN_MS = 3200;

/**
 * Career Log discoveries, one at a time at the top edge, out of the lanes. Never takes focus, a click or a key, and
 * never pauses anything: a second find waits in the queue until the first has gone.
 */
export default function Toasts({ bus, entries, t }: { bus: Emitter<ResumeGameEvents>; entries: CareerEntry[]; t: ResumeGameStrings }) {
  const [queue, setQueue] = useState<string[]>([]);

  useEffect(() => bus.on("discovery", ({ id }) => setQueue((q) => [...q, id])), [bus]);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [current]);

  const entry = entries.find((item) => item.id === current);
  if (!entry) return null;
  return (
    <div className="pointer-events-none absolute inset-x-2 top-[calc(var(--px)*24+var(--safe-top))] z-20" role="status" aria-live="polite">
      {/* Steps down into place, and fades in its last quarter instead of vanishing. Keyed, so each find starts over. */}
      <div key={current} className="rg-dialog rg-toast mx-auto max-w-[calc(var(--px)*150)]" style={{ "--life": `${SHOWN_MS}ms` } as CSSProperties}>
        <div className="rg-small rg-accent uppercase">{t.toast_found}</div>
        <div>{entry.title}</div>
        {entry.org && <div className="rg-small rg-dim-text">{entry.org}</div>}
      </div>
    </div>
  );
}
