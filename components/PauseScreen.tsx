"use client";

import type { ResumeGameStrings } from "@/lib/content";
import Panel from "./Panel";

type Props = { t: ResumeGameStrings; hidden: boolean; onResume: () => void; onRestart: () => void; onLog: () => void; onSettings: () => void; onMenu: () => void };

export default function PauseScreen({ t, hidden, onResume, onRestart, onLog, onSettings, onMenu }: Props) {
  return (
    <Panel title={t.pause_title}>
      {hidden && <p className="rg-small rg-dim-text text-center">{t.pause_tab_hidden}</p>}
      <div className="flex flex-col gap-1">
        <button type="button" className="rg-btn" onClick={onResume} autoFocus>
          {t.pause_resume}
        </button>
        <button type="button" className="rg-btn" onClick={onLog}>
          {t.menu_log}
        </button>
        <button type="button" className="rg-btn" onClick={onSettings}>
          {t.menu_settings}
        </button>
        <button type="button" className="rg-btn" onClick={onRestart}>
          {t.pause_restart}
        </button>
        <button type="button" className="rg-quiet" onClick={onMenu}>
          {t.pause_menu}
        </button>
      </div>
    </Panel>
  );
}
