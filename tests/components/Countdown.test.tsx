import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Countdown, { COUNT_DROP, countLook } from "@/components/Countdown";
import { createEmitter } from "@/lib/emitter";
import { loadResumeGameStrings } from "@/lib/content";
import type { ResumeGameEvents } from "@/lib/events";

const t = loadResumeGameStrings("en");
const pt = loadResumeGameStrings("pt-br");

describe("countLook", () => {
  it("hops READY a pixel of the dungeon on the beat, like the hero", () => {
    expect(countLook({ label: "ready", progress: 0, beatFraction: 0 }, false).lift).toBe(2);
    expect(countLook({ label: "ready", progress: 0, beatFraction: 0.5 }, false).lift).toBe(0);
  });

  it("drops a number into place in whole steps as it changes, and fades GO out", () => {
    expect(countLook({ label: 3, progress: 0, beatFraction: 0 }, false)).toEqual({ lift: COUNT_DROP, opacity: 1 });
    const lifts = Array.from({ length: 100 }, (_, i) => countLook({ label: 3, progress: i / 100, beatFraction: 0 }, false).lift);
    // Never scaled, never a part of a pixel: 6, 4, 2, then still.
    expect(new Set(lifts)).toEqual(new Set([6, 4, 2, 0]));
    expect(lifts).toEqual([...lifts].sort((a, b) => b - a));
    expect(countLook({ label: 3, progress: 0.7, beatFraction: 0 }, false).lift).toBe(0);
    expect(countLook({ label: "go", progress: 0.25, beatFraction: 0 }, false)).toEqual({ lift: 0, opacity: 0.75 });
  });

  it("does not move with reduced motion", () => {
    expect(countLook({ label: 5, progress: 0, beatFraction: 0 }, true).lift).toBe(0);
    expect(countLook({ label: "ready", progress: 0, beatFraction: 0 }, true).lift).toBe(0);
  });
});

describe("Countdown", () => {
  it("shows what the scene sends, frame by frame, in the player's language, and goes when told", () => {
    const bus = createEmitter<ResumeGameEvents>();
    render(<Countdown bus={bus} t={pt} calm={false} />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => bus.emit("count", { label: "ready", progress: 0, beatFraction: 0.5 }));
    expect(screen.getByRole("status").textContent).toBe(pt.count_ready);
    act(() => bus.emit("count", { label: 2, progress: 0, beatFraction: 0 }));
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("2");
    expect(status.className).toContain("rg-giant");
    expect(status.style.transform).toBe(`translate(-50%, calc(-50% - ${COUNT_DROP} * var(--px)))`);
    act(() => bus.emit("count", { label: "go", progress: 0.5, beatFraction: 0 }));
    expect(screen.getByRole("status").textContent).toBe(pt.count_go);
    expect(screen.getByRole("status").style.opacity).toBe("0.5");
    act(() => bus.emit("count", null));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("stops listening when it is gone", () => {
    const bus = createEmitter<ResumeGameEvents>();
    const { unmount } = render(<Countdown bus={bus} t={t} calm={false} />);
    unmount();
    expect(() => bus.emit("count", { label: 1, progress: 0, beatFraction: 0 })).not.toThrow();
  });
});
