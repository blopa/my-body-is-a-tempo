"use client";

import type { ResumeGameStrings } from "@/lib/content";
import { type TrackDef, stepTrack } from "@/lib/tracks";

type Props = {
  t: ResumeGameStrings;
  tracks: TrackDef[];
  track: string;
  onTrack: (id: string) => void;
};

/**
 * The song for the run, between two arrows. It is on the newcomers' intro and on the title screen. Left out of the
 * menus' up and down order (data-nav-skip): the side arrows switch the track from anywhere on those screens.
 */
export default function TrackPicker({ t, tracks, track, onTrack }: Props) {
  const current = tracks.find((item) => item.id === track) ?? tracks[0];
  if (!current) return null;
  const pick = (step: number) => onTrack(stepTrack(tracks, track, step));
  return (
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
  );
}
