import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Callouts, { calloutOf, gamePoint } from "@/components/Callouts";
import { createEmitter } from "@/lib/emitter";
import { loadResumeGameStrings } from "@/lib/content";
import type { ResumeGameEvents } from "@/lib/events";
import { BANNER_Y, ENEMY_AHEAD, PLAYER_Y, WORLD, WORLD_ZOOM, laneX, rowY } from "@/lib/layout";

const t = loadResumeGameStrings("en");
const pt = loadResumeGameStrings("pt-br");

afterEach(() => vi.useRealTimers());

describe("gamePoint", () => {
  it("places a point of the dungeon from the middle of the canvas, its pixels WORLD_ZOOM of the screens' pixels", () => {
    expect(gamePoint(WORLD.width / 2, WORLD.height / 2)).toEqual({ left: "calc(50% + 0 * var(--px))", top: "calc(50% + 0 * var(--px))" });
    expect(gamePoint(laneX(0), PLAYER_Y)).toEqual({
      left: `calc(50% + ${(laneX(0) - WORLD.width / 2) * WORLD_ZOOM} * var(--px))`,
      top: `calc(50% + ${(PLAYER_Y - WORLD.height / 2) * WORLD_ZOOM} * var(--px))`,
    });
    expect(WORLD_ZOOM).toBeGreaterThan(1);
    expect(WORLD.width * WORLD_ZOOM).toBe(176);
  });
});

describe("calloutOf", () => {
  it("floats a coin's streak, a heart and a miss over the lane they happened in", () => {
    expect(calloutOf({ kind: "coin", lane: 2, streak: 3 }, 1, t).float).toMatchObject({ text: "+3", x: laneX(2), tone: "perfect" });
    expect(calloutOf({ kind: "coin", lane: 0, streak: 0 }, 1, t).float?.text).toBe("+1");
    expect(calloutOf({ kind: "heart", lane: 0 }, 1, t).float).toMatchObject({ text: "+HP", tone: "heal" });
    expect(calloutOf({ kind: "press", judgement: "miss", action: "stay", lane: 1, combo: 0 }, 1, t).float).toMatchObject({ text: "x", tone: "miss" });
    expect(calloutOf({ kind: "press", judgement: "perfect", action: "stay", lane: 1, combo: 1 }, 1, t)).toEqual({});
  });

  it("puts a hurt and a dodge over the player's lane", () => {
    expect(calloutOf({ kind: "hurt", source: "spikes" }, 2, t).float).toMatchObject({ text: "-1", x: laneX(2), tone: "danger" });
    // Beats let go by cost a quarter of a heart, not one: the popup says why instead, across the middle.
    expect(calloutOf({ kind: "hurt", source: "tempo" }, 2, t).float).toMatchObject({ text: "KEEP THE BEAT!", x: WORLD.width / 2, y: PLAYER_Y - 22, tone: "danger" });
    expect(calloutOf({ kind: "hurt", source: "tempo" }, 0, pt).float?.text).toBe(pt.fx_offbeat);
    expect(calloutOf({ kind: "strike", lanes: [0], hit: false }, 2, t).float).toMatchObject({ text: t.fx_dodge, x: laneX(2), tone: "good" });
    expect(calloutOf({ kind: "strike", lanes: [2], hit: true }, 2, t)).toEqual({});
  });

  it("shows a hit's damage over the monster, big on a perfect", () => {
    expect(calloutOf({ kind: "hit", perfect: true, damage: 2 }, 1, t, 5).float).toMatchObject({ text: "-2", x: laneX(1) + 5, y: rowY(ENEMY_AHEAD) - 30, big: true, tone: "perfect" });
    expect(calloutOf({ kind: "hit", perfect: false, damage: 1 }, 1, t).float).toMatchObject({ big: false, tone: "plain" });
  });

  it("says the big moments in a banner, in the player's language", () => {
    expect(calloutOf({ kind: "battle-start", boss: false }, 1, t).banner?.text).toBe("FIGHT!");
    expect(calloutOf({ kind: "battle-start", boss: true }, 1, pt).banner).toMatchObject({ text: pt.fx_boss, tone: "danger" });
    expect(calloutOf({ kind: "battle-start", boss: false, gate: true }, 1, t).banner).toMatchObject({ text: "NO WAY AROUND!", tone: "danger" });
    expect(calloutOf({ kind: "battle-start", boss: true, gate: true }, 1, t).banner?.text).toBe(t.fx_boss);
    expect(calloutOf({ kind: "defeated", boss: true }, 1, t).banner?.text).toBe(t.fx_boss_down);
    expect(calloutOf({ kind: "defeated", boss: false }, 1, t).banner?.text).toBe("K.O.!");
    expect(calloutOf({ kind: "enrage" }, 1, t).banner?.text).toBe(t.fx_rage);
    expect(calloutOf({ kind: "multiplier", multiplier: 2 }, 1, t).banner).toMatchObject({ text: "x2!", tone: "perfect" });
    // Fever is a reward: gold, like a perfect, never the red of a danger.
    expect(calloutOf({ kind: "multiplier", multiplier: 4 }, 1, t).banner).toMatchObject({ text: "FEVER x4!", tone: "perfect", big: true });
    expect(calloutOf({ kind: "combo-break", combo: 42 }, 1, pt).float?.text).toBe("COMBO 42 PERDIDO");
    expect(calloutOf({ kind: "go" }, 1, t)).toEqual({});
  });

  it("names the floor the player walks down to, counting from 1, over the far rows where it comes from", () => {
    // Floor 0 is the one a run starts on: the first stairs lead to FLOOR 2.
    expect(calloutOf({ kind: "floor", floor: 1 }, 1, t).banner).toMatchObject({ text: "FLOOR 2", big: true, y: BANNER_Y.run });
    expect(calloutOf({ kind: "floor", floor: 2 }, 1, pt).banner?.text).toBe("ANDAR 3");
    // Down the tutorial's stairs, into the dungeon: the first floor of the run.
    expect(calloutOf({ kind: "floor", floor: 0 }, 1, t).banner?.text).toBe("FLOOR 1");
    // It stays up longer than BOSS DOWN!, which it follows a couple of seconds later.
    expect(calloutOf({ kind: "floor", floor: 1 }, 1, t).banner?.life).toBeGreaterThan(calloutOf({ kind: "defeated", boss: true }, 1, t).banner?.life ?? 0);
  });

  it("keeps the biggest size for what changes the run; the everyday banners are a size smaller", () => {
    const big = (fx: Parameters<typeof calloutOf>[0]) => calloutOf(fx, 1, t).banner?.big ?? false;
    expect(big({ kind: "battle-start", boss: true })).toBe(true);
    expect(big({ kind: "battle-start", boss: false, gate: true })).toBe(true);
    expect(big({ kind: "defeated", boss: true })).toBe(true);
    expect(big({ kind: "battle-start", boss: false })).toBe(false);
    expect(big({ kind: "defeated", boss: false })).toBe(false);
    expect(big({ kind: "multiplier", multiplier: 2 })).toBe(false);
  });

  it("puts a fight's banners between the monster and the hero, never on the monster it names", () => {
    for (const fx of [{ kind: "battle-start", boss: true }, { kind: "defeated", boss: false }, { kind: "enrage" }] as const) {
      expect(calloutOf(fx, 1, t).banner?.y).toBe(BANNER_Y.fight);
    }
    expect(BANNER_Y.fight).toBeGreaterThan(rowY(ENEMY_AHEAD));
    expect(BANNER_Y.fight).toBeLessThan(PLAYER_Y - 16);
    expect(calloutOf({ kind: "multiplier", multiplier: 3 }, 1, t).banner?.y).toBe(BANNER_Y.run);
  });
});

describe("Callouts", () => {
  it("shows each popup for its life, then removes it", () => {
    vi.useFakeTimers();
    const bus = createEmitter<ResumeGameEvents>();
    render(<Callouts bus={bus} t={t} lane={1} calm={false} />);
    act(() => bus.emit("fx", { kind: "coin", lane: 0, streak: 2 }));
    const float = screen.getByText("+2");
    expect(float.className).toContain("rg-perfect");
    expect(float.style.getPropertyValue("--life")).toBe("700ms");
    act(() => bus.emit("fx", { kind: "defeated", boss: false }));
    expect(screen.getByText("K.O.!")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(660));
    expect(screen.queryByText("K.O.!")).toBeNull();
    expect(screen.getByText("+2")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(100));
    expect(screen.queryByText("+2")).toBeNull();
  });

  // Regression: a perfect player's combo reached x4 on the beat of the tutorial's stairs, and FEVER x4! replaced the
  // FLOOR 1 banner the moment it showed.
  it("never lets the combo's banner wipe a milestone (a new floor, a boss) off the screen, but anything else replaces it", () => {
    vi.useFakeTimers();
    const bus = createEmitter<ResumeGameEvents>();
    render(<Callouts bus={bus} t={t} lane={1} calm={false} />);
    act(() => bus.emit("fx", { kind: "floor", floor: 0 }));
    act(() => bus.emit("fx", { kind: "multiplier", multiplier: 4 }));
    expect(screen.getByText("FLOOR 1")).toBeTruthy();
    expect(screen.queryByText("FEVER x4!")).toBeNull();
    act(() => bus.emit("fx", { kind: "defeated", boss: true }));
    expect(screen.getByText(t.fx_boss_down)).toBeTruthy();
    // Once it is gone, the combo's banners show again, and anything replaces them.
    act(() => void vi.advanceTimersByTime(1300));
    act(() => bus.emit("fx", { kind: "multiplier", multiplier: 2 }));
    expect(screen.getByText("x2!")).toBeTruthy();
    act(() => bus.emit("fx", { kind: "battle-start", boss: false }));
    expect(screen.getByText("FIGHT!")).toBeTruthy();
  });

  it("draws a banner at its size and height, dropping in by steps of whole pixels instead of scaling", () => {
    const bus = createEmitter<ResumeGameEvents>();
    render(<Callouts bus={bus} t={t} lane={1} calm={false} />);
    act(() => bus.emit("fx", { kind: "battle-start", boss: true }));
    const boss = screen.getByText(t.fx_boss);
    expect(boss.className).toContain("rg-banner");
    expect(boss.className).toContain("rg-huge");
    expect(boss.style.top).toBe(gamePoint(0, BANNER_Y.fight).top);
    act(() => bus.emit("fx", { kind: "battle-start", boss: false }));
    expect(screen.getByText("FIGHT!").className).toContain("rg-big");
    const css = readFileSync(path.join(process.cwd(), "app", "globals.css"), "utf8");
    const keyframes = (name: string) => css.slice(css.indexOf(`@keyframes ${name} {`), css.indexOf("}\n}", css.indexOf(`@keyframes ${name} {`)));
    for (const name of ["rg-drop", "rg-rise", "rg-judge", "rg-hop", "rg-enter"]) {
      expect(keyframes(name)).toContain("transform");
      expect(keyframes(name)).not.toMatch(/scale\(/);
    }
  });

  it("a new banner replaces the last one, which does not take the new one away when its time is up", () => {
    vi.useFakeTimers();
    const bus = createEmitter<ResumeGameEvents>();
    render(<Callouts bus={bus} t={t} lane={1} calm={false} />);
    act(() => bus.emit("fx", { kind: "defeated", boss: false }));
    act(() => void vi.advanceTimersByTime(400));
    act(() => bus.emit("fx", { kind: "multiplier", multiplier: 2 }));
    expect(screen.queryByText("K.O.!")).toBeNull();
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.getByText("x2!")).toBeTruthy();
  });

  it("uses the player's current lane, and keeps no more than ten popups", () => {
    const bus = createEmitter<ResumeGameEvents>();
    const { rerender } = render(<Callouts bus={bus} t={t} lane={1} calm />);
    rerender(<Callouts bus={bus} t={t} lane={2} calm />);
    act(() => bus.emit("fx", { kind: "hurt", source: "enemy" }));
    expect(screen.getByText("-1").style.left).toBe(gamePoint(laneX(2), 0).left);
    for (let i = 0; i < 12; i++) act(() => bus.emit("fx", { kind: "coin", lane: 0, streak: i + 2 }));
    expect(document.querySelectorAll(".rg-float")).toHaveLength(10);
  });

  it("is never read out or clicked: the HUD already says the grades", () => {
    const { container } = render(<Callouts bus={createEmitter<ResumeGameEvents>()} t={t} lane={1} calm={false} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(root.className).toContain("pointer-events-none");
  });

  it("has no z-index of its own: the panels and the HUD, later in the page, are drawn over the popups", () => {
    const { container } = render(<Callouts bus={createEmitter<ResumeGameEvents>()} t={t} lane={1} calm={false} />);
    expect((container.firstElementChild as HTMLElement).className).not.toMatch(/(^|\s)z-/);
  });
});
