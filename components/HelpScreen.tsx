"use client";

import type { ResumeGameStrings } from "@/lib/content";
import KeyText from "./KeyText";
import Panel from "./Panel";

type Props = {
  t: ResumeGameStrings;
  /** False when the browser gave the game no sound: then it says to follow the beat on screen. */
  audio: boolean;
  onTutorial: () => void;
  onCredits: () => void;
  onClose: () => void;
};

/**
 * How to play, behind the "?" of the title screen: what the game is for, the one rule, the keys, and the tutorial to
 * try it. The credits are here too, out of the main menu's way.
 */
export default function HelpScreen({ t, audio, onTutorial, onCredits, onClose }: Props) {
  return (
    <Panel title={t.menu_how}>
      <div className="flex flex-col gap-2 text-center">
        <p className="rg-accent">{t.menu_goal}</p>
        <p>
          <KeyText text={t.menu_rule} />
        </p>
        <p className="rg-small rg-dim-text">{audio ? t.menu_headphones : t.no_audio}</p>
        {/* The keys, as the pack draws them; the full list (A, D, S, Space) is in the hint. A touch screen has none. */}
        <p className="rg-keys-only rg-small flex flex-wrap items-center justify-center gap-2" title={t.keys_hint}>
          <span className="sr-only">{t.keys_hint}</span>
          <span aria-hidden className="rg-key rg-key-left" />
          <span aria-hidden>{t.control_left}</span>
          <span aria-hidden className="rg-key rg-key-down" />
          <span aria-hidden>{t.control_stay}</span>
          <span aria-hidden className="rg-key rg-key-right" />
          <span aria-hidden>{t.control_right}</span>
          <span aria-hidden className="rg-key rg-key-esc" />
          <span aria-hidden>{t.control_pause}</span>
        </p>
      </div>
      <div className="flex flex-col gap-1 pb-1">
        <button type="button" className="rg-btn" onClick={onTutorial} autoFocus data-nav-default>
          {t.help_tutorial}
        </button>
        <div className="flex flex-wrap gap-1 [&>*]:flex-auto">
          <button type="button" className="rg-quiet rg-small" onClick={onCredits}>
            {t.menu_credits}
          </button>
          <button type="button" className="rg-quiet rg-small" onClick={onClose}>
            {t.help_close}
          </button>
        </div>
      </div>
    </Panel>
  );
}
