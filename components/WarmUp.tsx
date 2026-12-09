"use client";

import type { ResumeGameStrings } from "@/lib/content";
import { fmt } from "@/lib/format";
import KeyText from "./KeyText";

type Props = {
  /** The beats kept in a row so far, out of how many. */
  warmup: { streak: number; needed: number };
  t: ResumeGameStrings;
  /** In the tutorial the warm-up is its first lesson: it says that lesson, and the way out skips the whole tutorial. */
  tutorial: boolean;
  onSkip: () => void;
};

/**
 * Before a run: the player keeps the beat, standing still, until the row of lights is full; then the countdown starts.
 * Every press is graded (the scene shows it) but nothing can be lost here.
 */
export default function WarmUp({ warmup, t, tutorial, onSkip }: Props) {
  const progress = fmt(t.warmup_progress, { streak: warmup.streak, needed: warmup.needed });
  return (
    <div className="absolute inset-x-2 top-[calc(12%+var(--safe-top))] z-10 flex flex-col items-center gap-2">
      <div className="rg-dialog pointer-events-none flex max-w-[calc(var(--px)*150)] flex-col items-center gap-1 text-center" role="status">
        <p className="rg-accent">{t.warmup_title}</p>
        <p className="rg-small">
          <KeyText text={tutorial ? t.tutorial_beat : fmt(t.warmup_text, { needed: warmup.needed })} />
        </p>
        <div className="mt-1 flex gap-1" role="img" aria-label={progress}>
          {Array.from({ length: warmup.needed }, (_, i) => (
            <span key={i} className="rg-pip" data-on={i < warmup.streak} />
          ))}
        </div>
      </div>
      <button type="button" className="rg-quiet rg-small" onClick={onSkip}>
        {tutorial ? t.tutorial_skip : t.warmup_skip}
        {/* Enter skips too (the app handles it); a touch screen has no Enter to show. */}
        <span className="rg-keys-only rg-dim-text ml-[calc(var(--tx)*4)]" aria-hidden>
          · {t.key_enter}
        </span>
      </button>
    </div>
  );
}
