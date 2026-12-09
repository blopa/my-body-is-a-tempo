"use client";

import type { PointerEvent } from "react";
import type { ResumeGameStrings } from "@/lib/content";
import type { Action } from "@/lib/run";

type Props = { mode: "run" | "battle" | "over"; t: ResumeGameStrings; onPress: (action: Action, timeStamp: number) => void };

/** The pack's key sprite of each button: the arrows, and the down arrow for Stay. */
const KEY: Record<Action, string> = { left: "rg-key-left", stay: "rg-key-down", right: "rg-key-right" };

/**
 * The three thumb zones: the lower part of the screen, split in three. Left, stay, right: the same three buttons in the
 * dungeon and in a fight, pressed on every beat. Pointer events (not clicks) so a press registers the moment it lands;
 * `touch-action: none` and no selection so the page never scrolls or highlights under a thumb.
 */
export default function TouchControls({ mode, t, onPress }: Props) {
  const fight = mode === "battle";
  const zone = (action: Action, label: string) => (
    <button
      type="button"
      aria-label={label}
      className={`rg-zone pointer-events-auto flex flex-1 select-none flex-col items-center justify-end gap-1 pb-[calc(0.75rem+var(--safe-bottom))] [-webkit-tap-highlight-color:transparent] [touch-action:none] ${fight ? "rg-zone-fight" : ""}`}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        event.preventDefault();
        // One press per pointer: a finger that stays down never repeats.
        onPress(action, event.nativeEvent.timeStamp);
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span aria-hidden className={`rg-key ${KEY[action]}`} />
      <span className="rg-small rg-outlined">{label}</span>
    </button>
  );
  return (
    <div className="absolute inset-x-0 bottom-0 flex h-[42%] select-none [touch-action:none]">
      {zone("left", t.control_left)}
      {zone("stay", t.control_stay)}
      {zone("right", t.control_right)}
    </div>
  );
}
