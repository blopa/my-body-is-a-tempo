"use client";

import { useMemo, useState } from "react";
import InlineMarkdown from "@/components/InlineMarkdown";
import type { CareerEntry, CareerKind } from "@/lib/career";
import type { ResumeGameStrings } from "@/lib/content";
import { fmt } from "@/lib/format";
import Panel from "./Panel";

type Filter = "all" | CareerKind;

type Props = { t: ResumeGameStrings; entries: CareerEntry[]; found: ReadonlySet<string>; resumeUrl: string; onClose: () => void };

/** Everything collected, and what is left to find (shown only as a quiet blank card). Opens without playing. */
export default function CareerLogScreen({ t, entries, found, resumeUrl, onClose }: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const count = entries.filter((entry) => found.has(entry.id)).length;
  const shown = useMemo(() => entries.filter((entry) => filter === "all" || entry.category === filter), [entries, filter]);
  const filters: [Filter, string][] = [
    ["all", t.log_all],
    ["work", t.log_work],
    ["project", t.log_project],
    ["recognition", t.log_recognition],
  ];
  return (
    <Panel title={t.log_title} wide>
      <div>
        <div className="rg-well rg-meter" aria-hidden>
          <span style={{ width: `${(100 * count) / Math.max(1, entries.length)}%` }} />
        </div>
        <p className="rg-small rg-dim-text mt-1">{count === entries.length && entries.length > 0 ? t.log_complete : fmt(t.log_progress, { found: count, total: entries.length })}</p>
      </div>
      {/* The side arrows go from one filter to the next and pick it, like any row of tabs; up and down leave the row. */}
      <div
        role="tablist"
        className="flex flex-wrap gap-1"
        onKeyDown={(event) => {
          const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          const at = filters.findIndex(([id]) => id === (event.target as HTMLElement).dataset.filter);
          if (!step || at < 0) return;
          event.preventDefault();
          const [next] = filters[(at + step + filters.length) % filters.length];
          setFilter(next);
          event.currentTarget.querySelector<HTMLElement>(`[data-filter="${next}"]`)?.focus();
        }}
      >
        {filters.map(([id, label]) => (
          <button key={id} type="button" role="tab" data-filter={id} aria-selected={filter === id} className="rg-quiet rg-small flex-auto" onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>
      <ul className="-mr-2 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-2">
        {shown.length === 0 && <li className="rg-small rg-dim-text">{t.log_empty}</li>}
        {shown.map((entry) =>
          found.has(entry.id) ? (
            <li key={entry.id} className="rg-dialog">
              <p className="rg-accent">{entry.title}</p>
              <p className="rg-small rg-dim-text">
                {[entry.org, entry.date].filter(Boolean).join(" · ")}
              </p>
              <p className="rg-prose mt-1">
                <InlineMarkdown>{entry.description}</InlineMarkdown>
              </p>
              {entry.tags.length > 0 && (
                <p className="mt-1 flex flex-wrap gap-1">
                  {entry.tags.map((tag) => (
                    <span key={tag} className="rg-chip rg-small">
                      {tag}
                    </span>
                  ))}
                </p>
              )}
              {entry.url && (
                <a href={entry.url} target="_blank" rel="noreferrer" className="rg-link rg-small mt-1 inline-block">
                  {t.log_open} ↗
                </a>
              )}
            </li>
          ) : (
            <li key={entry.id} className="rg-well px-1 opacity-70" aria-label={t.log_locked}>
              <p className="rg-dim-text">???</p>
              <p className="rg-small rg-dim-text">{t.log_locked_hint}</p>
            </li>
          ),
        )}
      </ul>
      <div className="flex items-center justify-between gap-2">
        <a href={resumeUrl} className="rg-link rg-small min-w-0">
          {t.log_resume}
        </a>
        <button type="button" className="rg-btn shrink-0" onClick={onClose}>
          {t.log_close}
        </button>
      </div>
    </Panel>
  );
}
