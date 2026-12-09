import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TrackPicker from "@/components/TrackPicker";
import { loadResumeGameStrings } from "@/lib/content";
import type { TrackDef } from "@/lib/tracks";

const t = loadResumeGameStrings("en");
const track = (id: string, name: string, bpm: number): TrackDef => ({ id, name, file: `${id}.mp3`, bpm, beatsPerBar: 4, stepEvery: 1, phaseHint: 0, loopBars: 48, artist: "Someone" });
const tracks = [track("a", "First", 120), track("b", "Second", 86.67), track("c", "Third", 140)];

describe("TrackPicker", () => {
  it("names the track picked, with its artist and tempo, and goes round both ways", () => {
    const onTrack = vi.fn();
    render(<TrackPicker t={t} tracks={tracks} track="a" onTrack={onTrack} />);
    expect(screen.getByRole("group", { name: t.menu_track }).textContent).toContain("FirstSomeone· 120 BPM");
    fireEvent.click(screen.getByRole("button", { name: t.menu_track_prev }));
    expect(onTrack).toHaveBeenLastCalledWith("c");
    fireEvent.click(screen.getByRole("button", { name: t.menu_track_next }));
    expect(onTrack).toHaveBeenLastCalledWith("b");
  });

  it("shows the first track when the saved one is gone, and nothing without tracks", () => {
    const view = render(<TrackPicker t={t} tracks={tracks} track="removed" onTrack={vi.fn()} />);
    expect(view.container.textContent).toContain("First");
    view.rerender(<TrackPicker t={t} tracks={[]} track="a" onTrack={vi.fn()} />);
    expect(view.container.innerHTML).toBe("");
  });
});
