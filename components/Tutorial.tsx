"use client";

import type { ResumeGameStrings } from "@/lib/content";
import type { TutorialStage } from "@/lib/tutorial";
import KeyText from "./KeyText";

const TEXT: Record<TutorialStage, keyof ResumeGameStrings> = {
  beat: "tutorial_beat",
  move: "tutorial_move",
  seek: "tutorial_seek",
  fight: "tutorial_fight",
  done: "tutorial_done",
};

/** The coach line of the tutorial, in the pack's speech box near the top of the screen, with a way out while there is one. */
export default function Tutorial({ stage, t, onSkip }: { stage: TutorialStage; t: ResumeGameStrings; onSkip?: () => void }) {
  return (
    <div className="absolute inset-x-2 top-[calc(12%+var(--safe-top))] z-10 flex flex-col items-center gap-2">
      <p className="rg-dialog pointer-events-none max-w-[calc(var(--px)*150)] text-center" role="status">
        <KeyText text={t[TEXT[stage]]} />
      </p>
      {onSkip && (
        <button type="button" className="rg-quiet rg-small" onClick={onSkip}>
          {t.tutorial_skip}
          {/* Enter skips too (the app handles it); a touch screen has no Enter to show. */}
          <span className="rg-keys-only rg-dim-text ml-[calc(var(--tx)*4)]" aria-hidden>
            · {t.key_enter}
          </span>
        </button>
      )}
    </div>
  );
}
