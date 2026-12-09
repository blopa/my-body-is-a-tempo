"use client";

import type { LocalCredit, ResumeGameStrings } from "@/lib/content";
import Panel from "./Panel";

export default function CreditsScreen({ t, credits, onClose }: { t: ResumeGameStrings; credits: LocalCredit[]; onClose: () => void }) {
  return (
    <Panel title={t.credits_title} wide>
      <p className="rg-small rg-dim-text">{t.credits_note}</p>
      <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto">
        {credits.map((credit) => (
          <li key={credit.name}>
            <a href={credit.url} target="_blank" rel="noreferrer" className="rg-link">
              {credit.name} ↗
            </a>
            {credit.license && <span className="rg-chip rg-small ml-2">{credit.license}</span>}
            <p className="rg-small rg-dim-text">{credit.what}</p>
          </li>
        ))}
      </ul>
      <p className="rg-small rg-dim-text">{t.credits_privacy}</p>
      <button type="button" className="rg-btn self-end" onClick={onClose} autoFocus>
        {t.credits_close}
      </button>
    </Panel>
  );
}
