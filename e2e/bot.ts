import type { Page } from "@playwright/test";

type BotView = {
  mode: string;
  countIn: number;
  countdown: number;
  warmup: { streak: number; needed: number } | null;
  lane: number;
  stepExact: number;
  stepFraction: number;
  rows: { index: number; cells: string[] }[];
  battle: { strikes: { lanes: number[]; beatsLeft: number }[] } | null;
  state: { row: number; enemies: number; bosses: number; hp: number; found: string[] };
};

/** What the page shows the tests, with `?e2e=1`: the session, read-only. */
type TestWindow = Window & {
  __resumeGameTest: { session: { frame(): BotView | null; press(action: "left" | "stay" | "right", t: number): void; phase: string } };
};

/**
 * A player inside the page, with good timing: just after every beat it presses one of the three buttons. Running, it
 * steers out of traps and obstacles by what it sees ahead and stays put otherwise; fighting, it steps out of the red
 * lanes that land on this beat. Before a run it presses Stay on every beat of the warm-up. It plays the real game
 * against the real audio clock, so a pass means the beat, the grading and the fights agree.
 */
export async function startBot(page: Page) {
  await page.evaluate(() => {
    const { session } = (window as unknown as TestWindow).__resumeGameTest;
    let last = -1;
    const near = (lane: number) => [lane, lane - 1, lane + 1].filter((l) => l >= 0 && l <= 2);
    const action = (from: number, to: number) => (to < from ? "left" : to > from ? "right" : "stay");
    const loop = () => {
      const view = session.frame();
      if (view && session.phase === "playing" && (view.countdown <= 0.05 || view.warmup)) {
        const step = Math.round(view.stepExact);
        if (view.stepFraction < 0.1 && step !== last) {
          last = step;
          let target = view.lane;
          if (view.mode === "battle") {
            const landing = (beats: number) => new Set((view.battle?.strikes ?? []).filter((s) => Math.round(s.beatsLeft) === beats).flatMap((s) => s.lanes));
            const now = landing(0);
            const next = landing(1);
            target = near(view.lane).find((l) => !now.has(l) && near(l).some((m) => !next.has(m))) ?? view.lane;
          } else if (view.mode === "run") {
            const row = view.rows.find((r) => r.index === view.state.row);
            const free = (lane: number) => row !== undefined && !"so".includes(row.cells[lane]);
            target = near(view.lane).find(free) ?? view.lane;
          }
          session.press(action(view.lane, target), performance.now());
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}

/** The latest view of the run, or null. */
export const view = (page: Page) =>
  page.evaluate(() => {
    const v = (window as unknown as TestWindow).__resumeGameTest.session.frame();
    return v ? { mode: v.mode, countIn: v.countIn, warmup: v.warmup, lane: v.lane, row: v.state.row, enemies: v.state.enemies, bosses: v.state.bosses, hp: v.state.hp, found: v.state.found } : null;
  });
