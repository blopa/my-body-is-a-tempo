"use client";

import { useEffect, useRef, useState } from "react";
import type { Emitter } from "@/lib/emitter";
import type { ResumeGameStrings } from "@/lib/content";
import type { ResumeGameEvents } from "@/lib/events";
import { WORLD } from "@/lib/layout";
import { gamePoint } from "./Callouts";

type Count = NonNullable<ResumeGameEvents["count"]>;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** How high a number of the countdown starts, in pixels of the screens: it drops into place in three steps. */
export const COUNT_DROP = 6;

/**
 * Where the countdown is and how visible, at a moment: READY hops a pixel of the dungeon on each beat (like the hero and
 * the monsters), a number drops into place in whole steps as it changes, GO stays and fades. `lift` is in pixels of the
 * screens (--px), always whole: the pixel font is never scaled.
 */
export function countLook(count: Count, calm: boolean): { lift: number; opacity: number } {
  const opacity = count.label === "go" ? 1 - count.progress : 1;
  if (calm || count.label === "go") return { lift: 0, opacity };
  if (count.label === "ready") return { lift: count.beatFraction < 0.25 ? 2 : 0, opacity };
  const step = Math.floor(clamp01(count.progress) * 10);
  return { lift: Math.max(0, COUNT_DROP - 2 * step), opacity };
}

/**
 * The countdown before a run, over the middle of the dungeon. The scene sends it on every frame (it reads the song
 * clock, so it stays on the beat); the label is React state, and the pop is written to the element directly, so a
 * frame does not render anything.
 */
export default function Countdown({ bus, t, calm }: { bus: Emitter<ResumeGameEvents>; t: ResumeGameStrings; calm: boolean }) {
  const [label, setLabel] = useState<Count["label"] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const calmRef = useRef(calm);

  useEffect(() => {
    calmRef.current = calm;
  }, [calm]);

  useEffect(
    () =>
      bus.on("count", (count) => {
        setLabel(count ? count.label : null);
        const element = ref.current;
        if (!count || !element) return;
        const { lift, opacity } = countLook(count, calmRef.current);
        element.style.transform = `translate(-50%, calc(-50% - ${lift} * var(--px)))`;
        element.style.opacity = String(opacity);
      }),
    [bus],
  );

  if (label === null) return null;
  const number = typeof label === "number";
  const text = label === "ready" ? t.count_ready : label === "go" ? t.count_go : String(label);
  return (
    <div
      ref={ref}
      className={`rg-outlined pointer-events-none absolute whitespace-nowrap ${number ? "rg-giant" : "rg-huge"} ${label === "go" ? "rg-perfect" : ""}`}
      style={{ ...gamePoint(WORLD.width / 2, 75), transform: "translate(-50%, -50%)" }}
      role="status"
    >
      {text}
    </div>
  );
}
