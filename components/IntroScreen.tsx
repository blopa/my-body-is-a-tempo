"use client";

import { useEffect, useRef } from "react";
import type { ResumeGameStrings } from "@/lib/content";
import { isTouchDevice } from "@/lib/fullscreen";
import type { TrackDef } from "@/lib/tracks";
import Panel from "./Panel";
import TrackPicker from "./TrackPicker";

type Props = {
  t: ResumeGameStrings;
  loading: boolean;
  resumeUrl: string;
  tracks: TrackDef[];
  track: string;
  onTrack: (id: string) => void;
  onPlay: () => void;
};

/**
 * The first thing a new visitor of the website sees, before the busy title screen: most come from the QR code on the
 * printed résumé and have no idea what this is. One line of why, the song to play to, then play (straight into the
 * tutorial) or leave for the portfolio. Escape closes it to the title, like any other panel. The Android app does not
 * show it: whoever installed a game does not need to be asked whether to play it.
 */
export default function IntroScreen({ t, loading, resumeUrl, tracks, track, onTrack, onPlay }: Props) {
  const playRef = useRef<HTMLButtonElement>(null);
  // Play is disabled while the game loads: it takes the focus once it can, for Enter to start. Not on a touch screen.
  useEffect(() => {
    if (!loading && !isTouchDevice()) playRef.current?.focus();
  }, [loading]);
  return (
    <Panel title={t.title}>
      <div className="flex flex-col gap-2 text-center">
        <p>{t.intro_boring}</p>
        <p className="rg-accent">{t.intro_pitch}</p>
      </div>
      <div className="flex flex-col gap-2 pb-1">
        <TrackPicker t={t} tracks={tracks} track={track} onTrack={onTrack} />
        <button ref={playRef} type="button" className="rg-btn rg-btn-big" onClick={onPlay} disabled={loading} data-nav-default>
          {loading ? t.loading : t.intro_yes}
        </button>
        <a href={resumeUrl} className="rg-quiet rg-small text-center">
          {t.intro_no}
        </a>
      </div>
    </Panel>
  );
}
