"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { ResumeGameStrings } from "@/lib/content";
import { fmt } from "@/lib/format";
import { type Settings, calibrationFromTaps } from "@/lib/settings";
import Panel from "./Panel";

const TAPS = 8;

type Props = {
  t: ResumeGameStrings;
  settings: Settings;
  onChange: (next: Settings) => void;
  /** Starts the music if it is not playing, so there is a beat to tap along to. */
  onStartMusic: () => Promise<void>;
  /** How far a tap was from the beat, in ms (late is positive), or null. */
  tapOffset: (timeStamp: number) => number | null;
  onClose: () => void;
};

export default function SettingsScreen({ t, settings, onChange, onStartMusic, tapOffset, onClose }: Props) {
  const [taps, setTaps] = useState<number[] | null>(null);
  const [result, setResult] = useState<number | null>(null);
  const collecting = taps !== null;
  const tapsRef = useRef<number[]>([]);

  const tap = (timeStamp: number) => {
    const offset = tapOffset(timeStamp);
    if (offset === null) return;
    tapsRef.current = [...tapsRef.current, offset];
    if (tapsRef.current.length >= TAPS) {
      const ms = calibrationFromTaps(tapsRef.current);
      onChange({ ...settings, calibrationMs: ms });
      setResult(ms);
      setTaps(null);
      tapsRef.current = [];
    } else {
      setTaps(tapsRef.current);
    }
  };

  // Space taps along while calibrating.
  useEffect(() => {
    if (!collecting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      tap(event.timeStamp);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });
  const toggle = (key: "relaxed" | "reducedMotion" | "beatIndicator", label: string) => (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span>{label}</span>
      <input type="checkbox" className="rg-check" checked={settings[key]} onChange={(event) => set(key, event.target.checked)} />
    </label>
  );
  const slider = (key: "music" | "sfx", label: string) => (
    <label className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        className="rg-range w-[calc(var(--tx)*60)]"
        style={{ "--fill": `${Math.round(settings[key] * 100)}%` } as CSSProperties}
        value={settings[key]}
        onChange={(event) => set(key, Number(event.target.value))}
      />
    </label>
  );

  return (
    <Panel title={t.settings_title}>
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
        {slider("music", t.settings_music)}
        {slider("sfx", t.settings_sfx)}
        {toggle("relaxed", t.settings_relaxed)}
        {toggle("reducedMotion", t.settings_motion)}
        {toggle("beatIndicator", t.settings_beat)}
        <div className="rg-well flex flex-col gap-1 px-1">
          <p className="rg-accent">{t.settings_calibrate}</p>
          <p className="rg-small rg-dim-text">
            {t.settings_calibrate_hint}
            <span className="rg-keys-only"> {t.settings_calibrate_key}</span>
          </p>
          <p className="rg-small" role="status">
            {collecting ? fmt(t.settings_calibrate_taps, { count: taps.length }) : result !== null ? fmt(t.settings_calibrate_result, { ms: result }) : fmt(t.settings_offset, { ms: settings.calibrationMs })}
          </p>
          <div className="mt-1 flex gap-1">
            <button
              type="button"
              className="rg-btn flex-1"
              onPointerDown={(event) => {
                if (collecting) {
                  event.preventDefault();
                  tap(event.nativeEvent.timeStamp);
                }
              }}
              onClick={async () => {
                if (collecting) return;
                await onStartMusic();
                tapsRef.current = [];
                setResult(null);
                setTaps([]);
              }}
            >
              {collecting ? <span aria-hidden className="rg-pip" data-on /> : t.settings_calibrate_start}
            </button>
            <button type="button" className="rg-quiet rg-small" onClick={() => { set("calibrationMs", 0); setResult(null); }}>
              {t.settings_reset}
            </button>
          </div>
        </div>
      </div>
      <button type="button" className="rg-btn self-end" onClick={onClose}>
        {t.settings_close}
      </button>
    </Panel>
  );
}
