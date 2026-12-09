"use client";

import { useEffect, useRef } from "react";
import type { ResumeGameStrings } from "@/lib/content";
import { fmt } from "@/lib/format";
import { isTouchDevice } from "@/lib/fullscreen";
import { type TrackDef, stepTrack } from "@/lib/tracks";
import { useMenuKeys } from "./useMenuKeys";

type Props = {
  t: ResumeGameStrings;
  tracks: TrackDef[];
  track: string;
  best: number;
  found: number;
  total: number;
  /** Coins banked, for the shop. */
  wallet: number;
  loading: boolean;
  audio: boolean;
  /** The page the game was reached from. The app has none, so no link. */
  backUrl?: string;
  resumeUrl: string;
  onPlay: () => void;
  onTrack: (id: string) => void;
  /** Full screen is offered when the browser can do it. */
  fullscreen?: { active: boolean; onToggle: () => void };
  onLog: () => void;
  onShop: () => void;
  onSettings: () => void;
  /** Opens How to play (the rules, the keys, the tutorial and the credits): the title itself only shows the choices. */
  onHelp: () => void;
};

/**
 * The main menu: Play first, the track under it, then a few short buttons. The rules live behind the "?" in the corner
 * (HelpScreen), so the screen reads at a glance and the dungeon shows behind it. Up and down move between the choices,
 * Enter picks one, and the side arrows switch the track (the app handles those).
 */
export default function TitleScreen(p: Props) {
  const { t } = p;
  const root = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  useMenuKeys(root);
  // Play is disabled while the game loads, so its autoFocus misses on the first visit: it takes the focus once it can,
  // for Enter to start. Not on a touch screen, where nobody presses Enter and a focus ring would only be noise.
  useEffect(() => {
    if (p.loading || isTouchDevice()) return;
    if (!root.current?.contains(document.activeElement)) playRef.current?.focus();
  }, [p.loading]);
  const current = p.tracks.find((track) => track.id === p.track) ?? p.tracks[0];
  const pick = (step: number) => p.onTrack(stepTrack(p.tracks, p.track, step));
  return (
    <div ref={root} className="rg-dim-fade absolute inset-0 z-20 flex flex-col items-center gap-3 p-4">
      <div className="flex w-full items-start justify-between gap-2">
        {p.backUrl && (
          <a href={p.backUrl} className="rg-quiet rg-small">
            {t.back}
          </a>
        )}
        <button type="button" className="rg-quiet rg-help ml-auto shrink-0" aria-label={t.menu_how} title={t.menu_how} onClick={p.onHelp}>
          <span aria-hidden>?</span>
        </button>
      </div>
      <h2 className="rg-title text-center text-[calc(var(--tx)*20)] leading-[calc(var(--tx)*24)]">{t.title}</h2>
      <div className="flex w-full max-w-[calc(var(--px)*140)] flex-col gap-2">
        <button ref={playRef} type="button" className="rg-btn rg-btn-big" onClick={p.onPlay} disabled={p.loading} autoFocus data-nav-default>
          {p.loading ? t.loading : t.menu_play}
        </button>
        {current && (
          // Left out of the up and down order: the side arrows switch the track from anywhere on this screen.
          <div className="rg-outlined flex w-full items-center justify-between gap-1" role="group" aria-label={t.menu_track} data-nav-skip>
            <button type="button" className="rg-arrow" aria-label={t.menu_track_prev} onClick={() => pick(-1)} />
            <div className="min-w-0 flex-1 text-center" aria-live="polite">
              <p className="truncate">{current.name}</p>
              {/* A long artist name gives way, the tempo never does. */}
              <p className="rg-dim-text rg-small flex justify-center gap-1 whitespace-nowrap">
                <span className="min-w-0 truncate">{current.artist}</span>
                <span className="shrink-0">· {Math.round(current.bpm)} BPM</span>
              </p>
            </div>
            <button type="button" className="rg-arrow rg-arrow-next" aria-label={t.menu_track_next} onClick={() => pick(1)} />
          </div>
        )}
        <button type="button" className="rg-btn" onClick={p.onLog} aria-label={`${t.menu_log} · ${fmt(t.menu_found, { found: p.found, total: p.total })}`}>
          {/* Plain text, so a long name (Diário de carreira) wraps with its count instead of beside it. */}
          <span>
            {t.menu_log}{" "}
            <span className="rg-small whitespace-nowrap">
              {p.found}/{p.total}
            </span>
          </span>
        </button>
        <button type="button" className="rg-btn" onClick={p.onShop} aria-label={`${t.menu_shop} · ${fmt(t.menu_wallet, { coins: p.wallet })}`}>
          <span className="inline-flex items-center justify-center gap-1">
            {t.menu_shop} <span className="rg-small">{p.wallet}</span> <span className="rg-coin" aria-hidden />
          </span>
        </button>
        <a href={p.resumeUrl} className="rg-btn">
          {t.menu_resume}
        </a>
        <div className="flex flex-wrap gap-1 [&>*]:flex-auto">
          <button type="button" className="rg-quiet rg-small" onClick={p.onSettings}>
            {t.menu_settings}
          </button>
          {p.fullscreen && (
            <button type="button" className="rg-quiet rg-small" aria-pressed={p.fullscreen.active} onClick={p.fullscreen.onToggle}>
              {p.fullscreen.active ? t.menu_fullscreen_exit : t.menu_fullscreen}
            </button>
          )}
        </div>
      </div>
      {/* Only what changes: the best score once there is one, and a warning when the game has no sound. */}
      <div className="rg-outlined mt-auto flex flex-col items-center gap-1 text-center">
        {p.best > 0 && <p className="rg-accent">{fmt(t.menu_best, { score: p.best.toLocaleString() })}</p>}
        {!p.audio && <p className="rg-small rg-dim-text">{t.no_audio}</p>}
      </div>
    </div>
  );
}
