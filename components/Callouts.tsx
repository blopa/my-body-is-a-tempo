"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { Emitter } from "@/lib/emitter";
import type { ResumeGameStrings } from "@/lib/content";
import type { Fx, ResumeGameEvents } from "@/lib/events";
import { fmt } from "@/lib/format";
import type { Lane } from "@/lib/lanes";
import { BANNER_Y, ENEMY_AHEAD, PLAYER_Y, WORLD, WORLD_ZOOM, laneX, rowY } from "@/lib/layout";

type Tone = "perfect" | "good" | "miss" | "danger" | "heal" | "plain";
/** A number or a word that rises from where something happened in the dungeon and fades. */
type Float = { id: number; text: string; x: number; y: number; tone: Tone; big: boolean; life: number };
/**
 * A word across the middle of the screen: a fight starts, a monster falls, the multiplier goes up. `big` is for the few
 * that change the run (a boss, a gate, fever); the everyday ones (FIGHT!, K.O.!) are a size smaller.
 */
type Banner = {
  id: number;
  text: string;
  tone: Tone;
  life: number;
  big?: boolean;
  /** Its height in the dungeon (layout's BANNER_Y). */
  y: number;
  /**
   * A new banner replaces the one up, except that the combo's (x2!, FEVER) never replace a milestone (a boss, a gate,
   * a new floor): a combo that grows on the beat of the stairs or of a boss's fall must not wipe FLOOR 2 or BOSS DOWN!
   * off the screen.
   */
  kind?: "combo" | "milestone";
};

/**
 * Where a point of the dungeon (in its own pixels, layout's WORLD) is over the canvas: the camera keeps the dungeon's
 * centre in the middle of the window, WORLD_ZOOM times closer than the screens' whole zoom --px.
 */
export const gamePoint = (x: number, y: number): CSSProperties => ({
  left: `calc(50% + ${(x - WORLD.width / 2) * WORLD_ZOOM} * var(--px))`,
  top: `calc(50% + ${(y - WORLD.height / 2) * WORLD_ZOOM} * var(--px))`,
});

/** What each fx says, if anything, and where. `lane` is the player's. Exported for the tests. */
export function calloutOf(fx: Fx, lane: Lane, t: ResumeGameStrings, jitter = 0): { float?: Omit<Float, "id">; banner?: Omit<Banner, "id"> } {
  const over = (at: Lane, rise: number, text: string, tone: Tone, life: number, big = false) => ({ float: { text, x: laneX(at), y: PLAYER_Y - rise, tone, big, life } });
  switch (fx.kind) {
    case "press":
      return fx.judgement === "miss" ? over(fx.lane, 22, "x", "miss", 400) : {};
    case "coin":
      return over(fx.lane, 20, `+${Math.max(1, fx.streak)}`, "perfect", 700);
    case "heart":
      return over(fx.lane, 20, t.fx_heal, "heal", 700);
    case "hurt":
      // Beats let go by cost a quarter of a heart: the popup says why, across the middle, since "-1" would be a lie.
      if (fx.source === "tempo") return { float: { text: t.fx_offbeat, x: WORLD.width / 2, y: PLAYER_Y - 22, tone: "danger", big: false, life: 700 } };
      return over(lane, 22, "-1", "danger", 600);
    case "strike":
      return fx.hit ? {} : over(lane, 24, t.fx_dodge, "good", 500);
    case "hit":
      return { float: { text: `-${fx.damage}`, x: laneX(1) + jitter, y: rowY(ENEMY_AHEAD) - 30, tone: fx.perfect ? "perfect" : "plain", big: fx.perfect, life: 600 } };
    case "combo-break":
      return { float: { text: fmt(t.fx_combo_lost, { combo: fx.combo }), x: WORLD.width / 2, y: 55, tone: "miss", big: false, life: 900 } };
    case "battle-start": {
      const y = BANNER_Y.fight;
      if (fx.boss) return { banner: { text: t.fx_boss, tone: "danger", life: 1100, big: true, y, kind: "milestone" } };
      return { banner: fx.gate ? { text: t.fx_gate, tone: "danger", life: 1000, big: true, y, kind: "milestone" } : { text: t.fx_fight, tone: "perfect", life: 700, y } };
    }
    case "enrage":
      return { banner: { text: t.fx_rage, tone: "danger", life: 800, y: BANNER_Y.fight } };
    case "defeated":
      return {
        banner: fx.boss
          ? { text: t.fx_boss_down, tone: "perfect", life: 1200, big: true, y: BANNER_Y.fight, kind: "milestone" }
          : { text: t.fx_ko, tone: "perfect", life: 650, y: BANNER_Y.fight },
      };
    case "floor":
      // The run's biggest milestone after a boss: over the far rows, where the new floor is coming from.
      return { banner: { text: fmt(t.fx_floor, { floor: fx.floor + 1 }), tone: "plain", life: 1500, big: true, y: BANNER_Y.run, kind: "milestone" } };
    case "multiplier":
      // Fever is the best the combo gets: the gold of a perfect, never the red of a danger.
      return {
        banner:
          fx.multiplier >= 4
            ? { text: fmt(t.fx_fever, { multiplier: fx.multiplier }), tone: "perfect", life: 800, big: true, y: BANNER_Y.run, kind: "combo" }
            : { text: fmt(t.fx_multiplier, { multiplier: fx.multiplier }), tone: "perfect", life: 800, y: BANNER_Y.run, kind: "combo" },
      };
    default:
      return {};
  }
}

const TONE: Record<Tone, string> = { perfect: "rg-perfect", good: "rg-good", miss: "rg-miss", danger: "rg-danger", heal: "rg-heal", plain: "" };

type Props = { bus: Emitter<ResumeGameEvents>; t: ResumeGameStrings; /** The player's lane, from the HUD. */ lane: Lane; calm: boolean };

/**
 * The words and numbers that pop up over the dungeon, from the scene's fx events: a coin's +1, a hit's damage, FIGHT!,
 * K.O.! They are drawn here, in the screens' font, not on the canvas. Never takes a click, and the HUD's live region
 * already says the grades, so this is hidden from screen readers.
 */
export default function Callouts({ bus, t, lane, calm }: Props) {
  const [floats, setFloats] = useState<Float[]>([]);
  const [banner, setBanner] = useState<Banner | null>(null);
  const counter = useRef(0);
  const laneRef = useRef(lane);
  const tRef = useRef(t);

  useEffect(() => {
    laneRef.current = lane;
    tRef.current = t;
  }, [lane, t]);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, run: () => void) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        run();
      }, ms);
      timers.add(timer);
    };
    const off = bus.on("fx", (fx) => {
      const { float, banner: next } = calloutOf(fx, laneRef.current, tRef.current, Math.round(Math.random() * 12 - 6));
      if (float) {
        const id = ++counter.current;
        // At most a handful at once, like the scene's pool was: the oldest go first.
        setFloats((list) => [...list.slice(-9), { ...float, id }]);
        later(float.life, () => setFloats((list) => list.filter((item) => item.id !== id)));
      }
      if (next) {
        const id = ++counter.current;
        setBanner((current) => (current?.kind === "milestone" && next.kind === "combo" ? current : { ...next, id }));
        later(next.life, () => setBanner((current) => (current?.id === id ? null : current)));
      }
    });
    return () => {
      off();
      for (const timer of timers) clearTimeout(timer);
    };
  }, [bus]);

  return (
    <div className={`rg-outlined pointer-events-none absolute inset-0 overflow-hidden ${calm ? "rg-calm" : ""}`} aria-hidden>
      {floats.map((float) => (
        <span
          key={float.id}
          className={`rg-float absolute whitespace-nowrap ${float.big ? "rg-big" : ""} ${TONE[float.tone]}`}
          style={{ ...gamePoint(float.x, float.y), "--life": `${float.life}ms` } as CSSProperties}
        >
          {float.text}
        </span>
      ))}
      {banner && (
        <div
          key={banner.id}
          className={`rg-banner ${banner.big ? "rg-huge" : "rg-big"} absolute inset-x-0 px-2 text-center ${TONE[banner.tone]}`}
          style={{ top: gamePoint(0, banner.y).top, "--life": `${banner.life}ms` } as CSSProperties}
        >
          {banner.text}
        </div>
      )}
    </div>
  );
}
