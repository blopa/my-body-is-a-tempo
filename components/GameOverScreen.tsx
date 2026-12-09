"use client";

import type { CareerEntry } from "@/lib/career";
import type { ResumeGameStrings } from "@/lib/content";
import type { RunSummary } from "@/lib/events";
import { fmt } from "@/lib/format";
import Panel from "./Panel";

type Props = { t: ResumeGameStrings; summary: RunSummary; entries: CareerEntry[]; onRestart: () => void; onMenu: () => void; onLog: () => void; onShop: () => void };

/** The end of a run: the numbers, the memories it found, and one big button to go again. */
export default function GameOverScreen({ t, summary, entries, onRestart, onMenu, onLog, onShop }: Props) {
  const rows: [string, string | number][] = [
    [t.gameover_score, summary.score.toLocaleString()],
    [t.gameover_distance, summary.distance],
    [t.gameover_coins, `+${summary.coins}`],
    [t.gameover_enemies, summary.enemies],
    [t.gameover_bosses, summary.bosses],
    [t.gameover_perfects, summary.perfects],
    [t.gameover_combo, summary.bestCombo],
  ];
  const found = summary.found.map((id) => entries.find((entry) => entry.id === id)).filter((entry): entry is CareerEntry => Boolean(entry));
  return (
    <Panel title={t.gameover_title}>
      <p className={`text-center ${summary.newBest ? "rg-accent" : "rg-small rg-dim-text"}`}>
        {summary.newBest ? t.gameover_new_best : fmt(t.gameover_best, { score: summary.bestScore.toLocaleString() })}
      </p>
      <dl className="rg-well grid grid-cols-[1fr_auto] gap-x-3 px-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="rg-dim-text">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="min-h-0 overflow-y-auto">
        <p className="rg-accent">{t.gameover_found}</p>
        {found.length === 0 ? (
          <p className="rg-small rg-dim-text">{t.gameover_none}</p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1">
            {found.map((entry) => (
              <li key={entry.id}>
                <button type="button" className="rg-link text-left" onClick={onLog}>
                  {entry.title}
                </button>
                {entry.org && <span className="rg-small rg-dim-text"> · {entry.org}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* The button goes under the coins when both do not fit on one line, instead of squeezing them. */}
      <div className="rg-well flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1">
        {/* Inline, not a flex row: when the label wraps, the coin stays right after the number (the no-break space). */}
        <span className="rg-accent min-w-0">
          {fmt(t.gameover_wallet, { coins: summary.wallet })}
          {" "}
          <span className="rg-coin -mt-[calc(var(--ix)*2)]" aria-hidden />
        </span>
        <button type="button" className="rg-btn rg-small ml-auto shrink-0" onClick={onShop}>
          {t.gameover_shop}
        </button>
      </div>
      <button type="button" className="rg-btn rg-btn-big" onClick={onRestart} autoFocus>
        {t.gameover_restart}
      </button>
      <button type="button" className="rg-quiet" onClick={onMenu}>
        {t.gameover_menu}
      </button>
    </Panel>
  );
}
