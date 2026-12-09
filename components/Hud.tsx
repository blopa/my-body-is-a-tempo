"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { Emitter } from "@/lib/emitter";
import type { Hud as HudState, ResumeGameEvents } from "@/lib/events";
import { fmt } from "@/lib/format";
import type { ResumeGameStrings } from "@/lib/content";
import { HP_PER_HEART } from "@/lib/run";
import { JUDGE_Y, WORLD } from "@/lib/layout";
import { gamePoint } from "./Callouts";

/** Hearts from quarter hearts: the heart sheet has five states, 0 empty to 4 full, drawn at the text's scale. */
export function Hearts({ hp, maxHp }: { hp: number; maxHp: number }) {
  const hearts = Math.ceil(maxHp / HP_PER_HEART);
  return (
    <div className="flex" role="img" aria-label={`${hp} / ${maxHp}`}>
      {Array.from({ length: hearts }, (_, i) => {
        const frame = Math.min(HP_PER_HEART, Math.max(0, hp - i * HP_PER_HEART));
        return <span key={i} className="rg-heart" data-frame={frame} style={{ backgroundPositionX: `calc(var(--ix) * ${-16 * frame})` }} />;
      })}
    </div>
  );
}

type Props = { hud: HudState; t: ResumeGameStrings; bus: Emitter<ResumeGameEvents>; /** The rule of a fight, while one is on (the tutorial says it itself). */ fightHint?: boolean };

/** Gone before the next beat at the tempos of the tracks, so two grades never stack. */
export const POPUP_MS = 400;

/** The colour of the combo: the accent once it multiplies, the gold of a perfect at fever (x4). Never red: it is a reward. */
export const comboTone = (multiplier: number) => (multiplier >= 4 ? "rg-perfect" : multiplier >= 2 ? "rg-accent" : "");

/**
 * The score bar along the top, the combo, the rule of a fight while one is on, and the grade of each press, small, on
 * the beat bar under the hero (layout's JUDGE_Y): a press happens on every beat, so its grade must not cover the rows
 * ahead. It never takes a click or a key. The count-in is drawn by the scene, on the beat, not here.
 */
export default function Hud({ hud, t, bus, fightHint = true }: Props) {
  const [popup, setPopup] = useState<{ kind: "perfect" | "good" | "miss"; id: number } | null>(null);
  const counter = useRef(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = bus.on("judgement", ({ kind }) => {
      counter.current += 1;
      setPopup({ kind, id: counter.current });
      clearTimeout(timer);
      timer = setTimeout(() => setPopup(null), POPUP_MS);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [bus]);

  const label = { perfect: t.judge_perfect, good: t.judge_good, miss: t.judge_miss };
  const tone = { perfect: "rg-perfect", good: "rg-good", miss: "rg-miss" };
  return (
    <div className="rg-outlined pointer-events-none absolute inset-0 select-none p-2 pt-[calc(0.5rem+var(--safe-top))]">
      {/* Clear of the pause button in the corner. */}
      <div className="ml-[calc(var(--px)*26)] flex items-start justify-between gap-2">
        <Hearts hp={hud.hp} maxHp={hud.maxHp} />
        <div className="text-right">
          <div>{hud.score.toLocaleString()}</div>
          <div className="rg-accent flex items-center justify-end gap-1">
            {hud.coins} <span className="rg-coin" aria-hidden />
          </div>
        </div>
      </div>
      {hud.combo > 1 && (
        // The count first and bigger, the multiplier after it; the count hops a pixel each time it grows (rg-hop).
        <div className={`mt-1 flex items-baseline gap-[calc(var(--tx)*4)] ${comboTone(hud.multiplier)}`}>
          <span key={hud.combo} className="rg-big rg-hop" data-combo>
            {hud.combo}
          </span>
          <span className="rg-small">{fmt(t.hud_combo, { multiplier: hud.multiplier })}</span>
        </div>
      )}
      {fightHint && hud.mode === "battle" && (
        <p className="rg-dialog rg-small mx-auto mt-2 max-w-[calc(var(--px)*150)] text-center [text-shadow:none]" role="status">
          {t.fight_hint}
        </p>
      )}
      {popup && (
        <div
          key={popup.id}
          className={`rg-judge absolute whitespace-nowrap ${tone[popup.kind]}`}
          style={{ ...gamePoint(WORLD.width / 2, JUDGE_Y), "--life": `${POPUP_MS}ms` } as CSSProperties}
          aria-hidden
        >
          {label[popup.kind]}
        </div>
      )}
    </div>
  );
}
