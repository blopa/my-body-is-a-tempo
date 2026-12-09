import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CareerLogScreen from "@/components/CareerLogScreen";
import CreditsScreen from "@/components/CreditsScreen";
import GameOverScreen from "@/components/GameOverScreen";
import HelpScreen from "@/components/HelpScreen";
import { gamePoint } from "@/components/Callouts";
import Hud, { POPUP_MS, comboTone } from "@/components/Hud";
import IntroScreen from "@/components/IntroScreen";
import PauseScreen from "@/components/PauseScreen";
import SettingsScreen from "@/components/SettingsScreen";
import ShopScreen from "@/components/ShopScreen";
import TitleScreen from "@/components/TitleScreen";
import Toasts from "@/components/Toasts";
import TouchControls from "@/components/TouchControls";
import Tutorial from "@/components/Tutorial";
import KeyText from "@/components/KeyText";
import WarmUp from "@/components/WarmUp";
import { createEmitter } from "@/lib/emitter";
import type { CareerEntry } from "@/lib/career";
import { loadResumeGameStrings } from "@/lib/content";
import type { Hud as HudState, ResumeGameEvents } from "@/lib/events";
import { JUDGE_Y, WORLD } from "@/lib/layout";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import type { TrackDef } from "@/lib/tracks";

const t = loadResumeGameStrings("en");
const entries: CareerEntry[] = [
  { id: "a", title: "Acme years", description: "Built **things**.", category: "work", org: "Acme", date: "2018 –", tags: ["Next.js"], url: "https://example.com", major: true },
  { id: "b", title: "Side project", description: "A game.", category: "project", org: "Game", date: "2021", tags: [], major: false },
  { id: "c", title: "A prize", description: "Won.", category: "recognition", date: "2022", tags: [], major: false },
];
const tracks: TrackDef[] = [{ id: "extended", name: "Extended", file: "e.mp3", bpm: 120, beatsPerBar: 4, stepEvery: 1, phaseHint: 0, loopBars: 48, artist: "x" }];
const hud = (patch: Partial<HudState> = {}): HudState => ({ hp: 7, maxHp: 16, score: 1234, combo: 9, multiplier: 2, coins: 7, distance: 40, mode: "run", lane: 1, countIn: 0, warmup: null, ...patch });

afterEach(() => vi.useRealTimers());

const down = (k: string) => fireEvent.keyDown(document.activeElement ?? window, { key: k, code: k });
const focusedName = () => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") || document.activeElement?.textContent;
const touchScreen = () => {
  const matchMedia = (query: string) => ({ matches: query.includes("coarse"), media: query, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("matchMedia", matchMedia);
  window.matchMedia = matchMedia as unknown as typeof window.matchMedia;
};

describe("TouchControls", () => {
  it("has three zones, left, stay and right, and reports each press on pointer down, one per touch", () => {
    const onPress = vi.fn();
    render(<TouchControls mode="run" t={t} onPress={onPress} />);
    const zones = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    expect(zones).toEqual(["Left", "Stay", "Right"]);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Left" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Stay" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Right" }));
    expect(onPress.mock.calls.map((c) => c[0])).toEqual(["left", "stay", "right"]);
    expect(typeof onPress.mock.calls[0][1]).toBe("number");
    // Holding a finger down or releasing it presses nothing more.
    fireEvent.pointerUp(screen.getByRole("button", { name: "Left" }));
    fireEvent.click(screen.getByRole("button", { name: "Left" }));
    expect(onPress).toHaveBeenCalledTimes(3);
  });

  it("keeps the same three buttons in a fight: nothing changes meaning", () => {
    render(<TouchControls mode="battle" t={t} onPress={() => {}} />);
    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Left", "Stay", "Right"]);
  });

  it("does not let the browser scroll, select or open a menu under a thumb", () => {
    render(<TouchControls mode="run" t={t} onPress={() => {}} />);
    const button = screen.getByRole("button", { name: "Left" });
    expect(button.className).toContain("touch-action:none");
    expect(button.className).toContain("select-none");
    const prevented = !fireEvent.contextMenu(button);
    expect(prevented).toBe(true);
    expect(!fireEvent.pointerDown(button)).toBe(true);
  });
});

describe("Toasts", () => {
  it("shows one find at a time, queues the next, and never takes focus or input", () => {
    vi.useFakeTimers();
    const bus = createEmitter<ResumeGameEvents>();
    render(<Toasts bus={bus} entries={entries} t={t} />);
    act(() => {
      bus.emit("discovery", { id: "a" });
      bus.emit("discovery", { id: "b" });
    });
    expect(screen.getByRole("status").textContent).toContain("Acme years");
    expect(screen.getByRole("status").className).toContain("pointer-events-none");
    act(() => void vi.advanceTimersByTime(3300));
    expect(screen.getByRole("status").textContent).toContain("Side project");
    act(() => void vi.advanceTimersByTime(3300));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("steps each find in and fades it out over its own time, starting over for the next one", () => {
    vi.useFakeTimers();
    const bus = createEmitter<ResumeGameEvents>();
    render(<Toasts bus={bus} entries={entries} t={t} />);
    act(() => {
      bus.emit("discovery", { id: "a" });
      bus.emit("discovery", { id: "b" });
    });
    const first = screen.getByText("Acme years").parentElement as HTMLElement;
    expect(first.className).toContain("rg-toast");
    expect(first.style.getPropertyValue("--life")).toBe("3200ms");
    act(() => void vi.advanceTimersByTime(3300));
    // A new element, so its animation plays again.
    expect(screen.getByText("Side project").parentElement).not.toBe(first);
  });

  it("ignores an id it does not know", () => {
    const bus = createEmitter<ResumeGameEvents>();
    render(<Toasts bus={bus} entries={entries} t={t} />);
    act(() => bus.emit("discovery", { id: "nope" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("stops listening when it unmounts", () => {
    const bus = createEmitter<ResumeGameEvents>();
    const { unmount } = render(<Toasts bus={bus} entries={entries} t={t} />);
    unmount();
    expect(() => bus.emit("discovery", { id: "a" })).not.toThrow();
  });
});

describe("Hud", () => {
  it("shows the hearts (quarter hearts count), score, coins and the combo", () => {
    render(<Hud hud={hud()} t={t} bus={createEmitter()} />);
    const hearts = screen.getByRole("img", { name: "7 / 16" });
    // Seven quarters of four hearts: one full, one at three quarters, two empty.
    expect([...hearts.children].map((heart) => heart.getAttribute("data-frame"))).toEqual(["4", "3", "0", "0"]);
    expect(screen.getByText("1,234")).toBeTruthy();
    expect(screen.getByText(/Combo x2/)).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says the one rule of a fight while one is on, unless the tutorial says it", () => {
    const { rerender } = render(<Hud hud={hud({ mode: "battle" })} t={t} bus={createEmitter()} />);
    expect(screen.getByRole("status").textContent).toBe(t.fight_hint);
    rerender(<Hud hud={hud({ mode: "run" })} t={t} bus={createEmitter()} />);
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<Hud hud={hud({ mode: "battle" })} t={t} bus={createEmitter()} fightHint={false} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not draw the count-in: the Countdown does, on the beat", () => {
    render(<Hud hud={hud({ countIn: 3 })} t={t} bus={createEmitter()} />);
    expect(screen.queryByText("3")).toBeNull();
  });

  it("pops up the grade of a press, then clears it", () => {
    vi.useFakeTimers();
    const bus = createEmitter<ResumeGameEvents>();
    render(<Hud hud={hud()} t={t} bus={bus} />);
    act(() => bus.emit("judgement", { kind: "perfect", where: "run" }));
    expect(screen.getByText("Perfect")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(600));
    expect(screen.queryByText("Perfect")).toBeNull();
  });

  it("grades a press small, on the beat bar under the hero, not over the rows ahead, and gone before the next beat", () => {
    const bus = createEmitter<ResumeGameEvents>();
    render(<Hud hud={hud()} t={t} bus={bus} />);
    act(() => bus.emit("judgement", { kind: "miss", where: "run" }));
    const grade = screen.getByText("Miss");
    expect(grade.className).toContain("rg-judge");
    expect(grade.className).toContain("rg-miss");
    expect(grade.className).not.toMatch(/rg-(big|huge|giant)/);
    expect(grade.style.top).toBe(gamePoint(WORLD.width / 2, JUDGE_Y).top);
    expect(grade.style.left).toBe(gamePoint(WORLD.width / 2, JUDGE_Y).left);
    expect(POPUP_MS).toBeLessThan(500);
  });

  it("shows the combo as a count that hops when it grows, in the accent once it multiplies and in gold at fever", () => {
    const { rerender, container } = render(<Hud hud={hud({ combo: 9, multiplier: 2 })} t={t} bus={createEmitter()} />);
    const count = container.querySelector("[data-combo]") as HTMLElement;
    expect(count.textContent).toBe("9");
    expect(count.className).toContain("rg-hop");
    rerender(<Hud hud={hud({ combo: 10, multiplier: 2 })} t={t} bus={createEmitter()} />);
    expect(container.querySelector("[data-combo]")).not.toBe(count);
    expect(comboTone(1)).toBe("");
    expect(comboTone(2)).toBe("rg-accent");
    expect(comboTone(4)).toBe("rg-perfect");
  });

  it("never catches a click or a key: it sits over the game", () => {
    const { container } = render(<Hud hud={hud()} t={t} bus={createEmitter()} />);
    expect((container.firstChild as HTMLElement).className).toContain("pointer-events-none");
  });
});

describe("CareerLogScreen", () => {
  const found = new Set(["a", "c"]);
  const renderLog = (onClose = vi.fn()) => render(<CareerLogScreen t={t} entries={entries} found={found} resumeUrl="/en/portfolio/" onClose={onClose} />);

  it("shows progress, the entries found with their facts, and the rest only as blanks", () => {
    renderLog();
    expect(screen.getByText("2 of 3 found")).toBeTruthy();
    expect(screen.getByText("Acme years")).toBeTruthy();
    expect(screen.getByText("Acme · 2018 –")).toBeTruthy();
    expect(screen.getByText("things").tagName).toBe("STRONG");
    expect(screen.getByText("Next.js")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open project/ }).getAttribute("href")).toBe("https://example.com");
    // The one not found shows nothing about itself.
    expect(screen.queryByText("Side project")).toBeNull();
    expect(screen.getByLabelText("Not found yet").textContent).toContain("???");
  });

  it("filters by category and links to the full résumé, which needs no play", () => {
    renderLog();
    fireEvent.click(screen.getByRole("tab", { name: "Recognition" }));
    expect(screen.queryByText("Acme years")).toBeNull();
    expect(screen.getByText("A prize")).toBeTruthy();
    expect(screen.getByRole("link", { name: "View the full résumé" }).getAttribute("href")).toBe("/en/portfolio/");
  });

  it("says when everything is found, and closes", () => {
    const onClose = vi.fn();
    render(<CareerLogScreen t={t} entries={entries} found={new Set(["a", "b", "c"])} resumeUrl="/x/" onClose={onClose} />);
    expect(screen.getByText(t.log_complete)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps Close at its width next to the résumé link, however long the link is", () => {
    renderLog();
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("shrink-0");
    expect(screen.getByRole("link", { name: "View the full résumé" }).className).toContain("min-w-0");
  });

  it("moves between the filters with the side arrows, picking each, and into the list with down", () => {
    render(<CareerLogScreen t={t} entries={entries} found={new Set(["a"])} resumeUrl="/en/portfolio/" onClose={() => {}} />);
    const tab = (name: string) => screen.getByRole("tab", { name });
    tab("All").focus();
    down("ArrowRight");
    expect(document.activeElement).toBe(tab("Work"));
    expect(tab("Work").getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByText("Side project")).toBeNull();
    down("ArrowLeft");
    down("ArrowLeft");
    expect(tab("Recognition").getAttribute("aria-selected")).toBe("true");
    tab("Projects").focus();
    down("ArrowDown");
    expect(document.activeElement).toBe(tab("Recognition"));
  });

  it("is a dialog that takes focus when it opens", () => {
    renderLog();
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(dialog);
  });
});

describe("GameOverScreen", () => {
  const summary = { score: 4200, distance: 90, coins: 12, enemies: 5, bosses: 1, perfects: 30, bestCombo: 21, found: ["a", "zzz"], newBest: true, bestScore: 4200, wallet: 31 };

  it("shows the run, a new best, and the memories it found (ignoring ones it cannot name)", () => {
    render(<GameOverScreen t={t} summary={summary} entries={entries} onRestart={() => {}} onMenu={() => {}} onLog={() => {}} onShop={() => {}} />);
    expect(screen.getByText("New personal best")).toBeTruthy();
    expect(screen.getByText("4,200")).toBeTruthy();
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Acme years")).toBeTruthy();
  });

  it("gives the stat names the room they need, so a word is never broken (Distância in Portuguese)", () => {
    render(<GameOverScreen t={t} summary={summary} entries={entries} onRestart={() => {}} onMenu={() => {}} onLog={() => {}} onShop={() => {}} />);
    const stats = screen.getByText(t.gameover_distance).closest("dl") as HTMLElement;
    expect(stats.className).toContain("grid-cols-[1fr_auto]");
  });

  it("says so when nothing was found, shows the best when this was not one, and restarts in one click", () => {
    const onRestart = vi.fn();
    render(<GameOverScreen t={t} summary={{ ...summary, found: [], newBest: false, bestScore: 9000 }} entries={entries} onRestart={onRestart} onMenu={() => {}} onLog={() => {}} onShop={() => {}} />);
    expect(screen.getByText(t.gameover_none)).toBeTruthy();
    expect(screen.getByText("Personal best: 9,000")).toBeTruthy();
    const restart = screen.getByRole("button", { name: "Play again" });
    expect(document.activeElement).toBe(restart);
    fireEvent.click(restart);
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it("shows the coins of the run going into the wallet, and opens the shop", () => {
    const onShop = vi.fn();
    render(<GameOverScreen t={t} summary={summary} entries={entries} onRestart={() => {}} onMenu={() => {}} onLog={() => {}} onShop={onShop} />);
    expect(screen.getByText("+12")).toBeTruthy();
    expect(screen.getByText(/Coins banked: 31/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Spend coins" }));
    expect(onShop).toHaveBeenCalledTimes(1);
  });

  it("keeps the coin right after the banked number, and puts the shop button under it when both do not fit", () => {
    // Regression: the label and the coin were a flex row, so a wrapped label squeezed the coin to a sliver.
    render(<GameOverScreen t={t} summary={summary} entries={entries} onRestart={() => {}} onMenu={() => {}} onLog={() => {}} onShop={() => {}} />);
    const wallet = screen.getByText(/Coins banked: 31/);
    expect(wallet.className).not.toMatch(/\bflex\b|inline-flex/);
    expect(wallet.textContent).toBe("Coins banked: 31 ");
    expect(wallet.lastElementChild?.className).toContain("rg-coin");
    expect((wallet.parentElement as HTMLElement).className).toContain("flex-wrap");
  });
});

describe("ShopScreen", () => {
  const renderShop = (patch: Partial<Parameters<typeof ShopScreen>[0]> = {}) => {
    const props = { t, entries, found: new Set<string>(), wallet: 45, onBuy: vi.fn(() => "a"), onLog: vi.fn(), onClose: vi.fn(), ...patch };
    render(<ShopScreen {...props} />);
    return props;
  };

  it("offers one locked memory of each kind for its price, and shows what was bought", () => {
    const props = renderShop();
    expect(screen.getByText("You have 45")).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: "Buy · 20" });
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[0]);
    expect(props.onBuy).toHaveBeenCalledWith("work");
    const bought = screen.getByRole("status");
    expect(within(bought).getByText("New memory")).toBeTruthy();
    expect(within(bought).getByText("Acme years")).toBeTruthy();
    expect(within(bought).getByText("things").tagName).toBe("STRONG");
  });

  it("cannot buy what the wallet does not cover or what is all found, and says how many coins are missing", () => {
    renderShop({ wallet: 5, found: new Set(["c"]) });
    for (const button of screen.getAllByRole("button", { name: "Buy · 20" })) expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("All found")).toBeTruthy();
    expect(screen.getByText("15 more coins for the next one.")).toBeTruthy();
  });

  it("says when every memory is found, and links to the Career Log", () => {
    const props = renderShop({ found: new Set(["a", "b", "c"]) });
    expect(screen.queryByRole("button", { name: "Buy · 20" })).toBeNull();
    expect(screen.getByText(t.log_complete)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.shop_log }));
    expect(props.onLog).toHaveBeenCalled();
  });

  it("never squeezes a button: the price wraps under a long name, and Close keeps its width next to a long link", () => {
    // Regression: in Portuguese on a phone "Reconhecimento" broke mid-word and "Fechar" ran out of its button.
    renderShop();
    const row = screen.getByText("Recognition").closest("li") as HTMLElement;
    expect(row.className).toContain("flex-wrap");
    expect(within(row).getByRole("button").className).toMatch(/\bml-auto\b.*\bshrink-0\b/);
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("shrink-0");
    expect(screen.getByRole("button", { name: t.shop_log }).className).toContain("min-w-0");
  });
});

describe("IntroScreen", () => {
  const picker = { tracks, track: "extended", onTrack: vi.fn() };

  it("offers the song to play to, between two arrows", () => {
    const onTrack = vi.fn();
    const two = [...tracks, { ...tracks[0], id: "other", name: "Other" }];
    render(<IntroScreen t={t} loading={false} resumeUrl="/en/portfolio/" tracks={two} track="extended" onTrack={onTrack} onPlay={vi.fn()} />);
    const group = screen.getByRole("group", { name: t.menu_track });
    expect(group.textContent).toContain("Extended");
    fireEvent.click(within(group).getByRole("button", { name: t.menu_track_next }));
    expect(onTrack).toHaveBeenLastCalledWith("other");
  });

  it("says why in two lines, then offers the game or the portfolio", () => {
    const onPlay = vi.fn();
    render(<IntroScreen t={t} loading={false} resumeUrl="/en/portfolio/" {...picker} onPlay={onPlay} />);
    const dialog = screen.getByRole("dialog", { name: t.title });
    expect(dialog.textContent).toContain(t.intro_boring);
    expect(dialog.textContent).toContain(t.intro_pitch);
    expect(screen.getByRole("link", { name: t.intro_no }).getAttribute("href")).toBe("/en/portfolio/");
    const yes = screen.getByRole("button", { name: t.intro_yes });
    expect(document.activeElement).toBe(yes);
    fireEvent.click(yes);
    expect(onPlay).toHaveBeenCalled();
  });

  it("cannot start while loading, and takes the focus once it can", () => {
    const view = render(<IntroScreen t={t} loading resumeUrl="/en/portfolio/" {...picker} onPlay={vi.fn()} />);
    const button = screen.getByRole("button", { name: t.loading }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    view.rerender(<IntroScreen t={t} loading={false} resumeUrl="/en/portfolio/" {...picker} onPlay={vi.fn()} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: t.intro_yes }));
  });

  it("moves between its two choices with the arrows", () => {
    render(<IntroScreen t={t} loading={false} resumeUrl="/en/portfolio/" {...picker} onPlay={vi.fn()} />);
    down("ArrowDown");
    expect(document.activeElement).toBe(screen.getByRole("link", { name: t.intro_no }));
    down("ArrowDown");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: t.intro_yes }));
  });

  it("leaves the focus alone on a touch screen", () => {
    touchScreen();
    render(<IntroScreen t={t} loading={false} resumeUrl="/en/portfolio/" {...picker} onPlay={vi.fn()} />);
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: t.intro_yes }));
    vi.unstubAllGlobals();
  });
});

describe("TitleScreen", () => {
  const base = { t, tracks, track: "extended", best: 0, found: 4, total: 48, wallet: 17, loading: false, audio: true, backUrl: "/en/", resumeUrl: "/en/portfolio/" };
  const handlers = () => ({ onPlay: vi.fn(), onTrack: vi.fn(), onLog: vi.fn(), onShop: vi.fn(), onSettings: vi.fn(), onHelp: vi.fn() });

  it("puts Play first, and everything else behind it", () => {
    const h = handlers();
    render(<TitleScreen {...base} {...h} />);
    const play = screen.getByRole("button", { name: "Play" });
    fireEvent.click(play);
    expect(h.onPlay).toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "View résumé" }).getAttribute("href")).toBe("/en/portfolio/");
    expect(screen.getByRole("link", { name: /Back to the blog/ }).getAttribute("href")).toBe("/en/");
    for (const [label, key] of [["Career Log · 4 of 48 memories", "onLog"], ["How to play", "onHelp"], ["Settings", "onSettings"], ["Memory shop · 17 coins", "onShop"]] as const) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(h[key]).toHaveBeenCalled();
    }
  });

  it("has no way back when there is no page to go back to (the app)", () => {
    render(<TitleScreen {...base} {...handlers()} backUrl={undefined} />);
    expect(screen.queryByRole("link", { name: /Back to the blog/ })).toBeNull();
    expect(screen.getByRole("button", { name: t.menu_how })).toBeTruthy();
  });

  it("shows the counts as short numbers next to the labels, and says them in full to a screen reader", () => {
    render(<TitleScreen {...base} {...handlers()} />);
    expect(screen.getByRole("button", { name: "Career Log · 4 of 48 memories" }).textContent).toBe("Career Log 4/48");
    expect(screen.getByRole("button", { name: "Memory shop · 17 coins" }).textContent).toContain("17");
  });

  it("keeps the rules, the key list and the credits off the title: they are behind the ? (HelpScreen)", () => {
    const { container } = render(<TitleScreen {...base} {...handlers()} best={1500} />);
    const text = container.textContent ?? "";
    for (const line of [t.menu_goal, t.menu_headphones, t.keys_hint, t.menu_credits]) expect(text).not.toContain(line);
    expect(text).not.toContain("Left");
    expect(container.querySelector(".rg-key")).toBeNull();
    expect(screen.getByRole("button", { name: t.menu_how }).textContent).toBe("?");
  });

  it("cannot start while loading, and says when there is no sound", () => {
    const { rerender } = render(<TitleScreen {...base} {...handlers()} loading audio={false} best={1500} />);
    expect((screen.getByRole("button", { name: "Tuning up…" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(t.no_audio)).toBeTruthy();
    expect(screen.getByText("Best: 1,500")).toBeTruthy();
    rerender(<TitleScreen {...base} {...handlers()} />);
    expect(screen.queryByText(t.no_audio)).toBeNull();
    expect(screen.queryByText(/Best:/)).toBeNull();
  });

  it("picks the track with the arrows, going round at both ends", () => {
    const many = [tracks[0], { ...tracks[0], id: "toe", name: "T.O.E." }, { ...tracks[0], id: "drama", name: "Drama", bpm: 130 }];
    const h = handlers();
    render(<TitleScreen {...base} {...h} tracks={many} />);
    expect(screen.getByRole("group", { name: "Track" }).textContent).toContain("Extended");
    fireEvent.click(screen.getByRole("button", { name: "Next track" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous track" }));
    expect(h.onTrack.mock.calls.map((c) => c[0])).toEqual(["toe", "drama"]);
  });

  it("names the artist and the tempo, and offers full screen only when the browser can", () => {
    const toggle = vi.fn();
    const { rerender } = render(<TitleScreen {...base} {...handlers()} />);
    expect(screen.getByRole("group", { name: "Track" }).textContent).toBe("Extendedx· 120 BPM");
    expect(screen.queryByRole("button", { name: t.menu_fullscreen })).toBeNull();
    rerender(<TitleScreen {...base} {...handlers()} fullscreen={{ active: false, onToggle: toggle }} />);
    fireEvent.click(screen.getByRole("button", { name: t.menu_fullscreen }));
    expect(toggle).toHaveBeenCalled();
    rerender(<TitleScreen {...base} {...handlers()} fullscreen={{ active: true, onToggle: toggle }} />);
    expect(screen.getByRole("button", { name: t.menu_fullscreen_exit })).toBeTruthy();
  });

  it("goes through the menu with up and down, from Play, skipping the track arrows the side arrows already drive", () => {
    const h = handlers();
    render(<TitleScreen {...base} {...h} fullscreen={{ active: false, onToggle: () => {} }} />);
    expect(focusedName()).toBe("Play");
    const order: (string | null | undefined)[] = [];
    for (let i = 0; i < 8; i++) {
      down("ArrowDown");
      order.push(focusedName());
    }
    expect(order).toEqual(["Career Log · 4 of 48 memories", "Memory shop · 17 coins", "View résumé", "Settings", "Full screen", "Back to the blog", "How to play", "Play"]);
    down("ArrowUp");
    expect(focusedName()).toBe("How to play");
    expect(screen.getByRole("group", { name: "Track" }).hasAttribute("data-nav-skip")).toBe(true);
  });

  it("gives Play the focus once loading is over, so Enter starts the game", () => {
    const { rerender } = render(<TitleScreen {...base} {...handlers()} loading />);
    // Regression: autoFocus missed the disabled button, and nothing had the focus once the game was ready.
    expect(document.activeElement).toBe(document.body);
    rerender(<TitleScreen {...base} {...handlers()} loading={false} />);
    expect(focusedName()).toBe("Play");
  });

  it("does not take the focus on a touch screen", () => {
    touchScreen();
    const { container, rerender } = render(<TitleScreen {...base} {...handlers()} loading />);
    rerender(<TitleScreen {...base} {...handlers()} loading={false} />);
    expect(document.activeElement).toBe(document.body);
    // Nothing on the title is for keyboards only any more: the key list moved to How to play.
    expect(container.querySelector(".rg-keys-only")).toBeNull();
    // They used to hang on the screen width, which showed them on a phone held sideways.
    expect(container.querySelector(".md\\:flex, .md\\:inline")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("shows a fractional tempo as a whole number", () => {
    render(<TitleScreen {...base} {...handlers()} tracks={[{ ...tracks[0], id: "drama", name: "Drama", bpm: 86.6667 }]} track="drama" />);
    const group = screen.getByRole("group", { name: "Track" }).textContent ?? "";
    expect(group).toContain("87");
    expect(group).not.toContain("86.6");
  });
});

describe("HelpScreen", () => {
  const fns = () => ({ onTutorial: vi.fn(), onCredits: vi.fn(), onClose: vi.fn() });

  it("says what the game is for, the one rule and the keys, and offers the tutorial first", () => {
    const h = fns();
    const { container } = render(<HelpScreen t={t} audio {...h} />);
    const dialog = screen.getByRole("dialog", { name: t.menu_how });
    expect(dialog.textContent).toContain(t.menu_goal);
    expect(dialog.textContent).toContain(t.menu_headphones);
    expect(dialog.textContent).toContain(t.keys_hint);
    // The rule draws ← → ● as the pack's keys, and the key list is for keyboards only (hidden on touch by app/globals.css).
    expect(container.querySelectorAll(".rg-key").length).toBeGreaterThanOrEqual(7);
    expect(container.querySelector(".rg-keys-only")?.textContent).toContain(t.keys_hint);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: t.help_tutorial }));
    for (const [label, key] of [[t.help_tutorial, "onTutorial"], [t.menu_credits, "onCredits"], [t.help_close, "onClose"]] as const) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(h[key]).toHaveBeenCalled();
    }
  });

  it("says to follow the beat on screen when there is no sound", () => {
    render(<HelpScreen t={t} audio={false} {...fns()} />);
    expect(screen.getByText(t.no_audio)).toBeTruthy();
    expect(screen.queryByText(t.menu_headphones)).toBeNull();
  });

  it("moves between its choices with the arrows", () => {
    render(<HelpScreen t={t} audio {...fns()} />);
    down("ArrowDown");
    expect(focusedName()).toBe(t.menu_credits);
    down("ArrowDown");
    expect(focusedName()).toBe(t.help_close);
  });
});

describe("PauseScreen and Tutorial and CreditsScreen", () => {
  // Google Play wants the privacy policy, or its substance, inside the app.
  it("the credits say what happens to the player's data", () => {
    render(<CreditsScreen t={t} credits={[]} onClose={() => {}} />);
    expect(screen.getByText(t.credits_privacy)).toBeTruthy();
  });

  it("pause offers resume first, and says when the tab caused it", () => {
    const fns = { onResume: vi.fn(), onRestart: vi.fn(), onLog: vi.fn(), onSettings: vi.fn(), onMenu: vi.fn() };
    render(<PauseScreen t={t} hidden {...fns} />);
    expect(screen.getByText(t.pause_tab_hidden)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    fireEvent.click(screen.getByRole("button", { name: "Restart run" }));
    fireEvent.click(screen.getByRole("button", { name: "Main menu" }));
    expect(fns.onResume).toHaveBeenCalled();
    expect(fns.onRestart).toHaveBeenCalled();
    expect(fns.onMenu).toHaveBeenCalled();
  });

  it("the tutorial coach shows the line of the stage and can be skipped", () => {
    const onSkip = vi.fn();
    const { rerender } = render(<Tutorial stage="beat" t={t} onSkip={onSkip} />);
    expect(screen.getByRole("status").textContent).toBe(t.tutorial_beat);
    rerender(<Tutorial stage="fight" t={t} onSkip={onSkip} />);
    expect(screen.getByRole("status").textContent).toBe(t.tutorial_fight);
    fireEvent.click(screen.getByRole("button", { name: "Skip tutorial" }));
    expect(onSkip).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Skip tutorial" }).querySelector(".rg-keys-only")?.textContent).toContain(t.key_enter);
  });

  it("the coach's last line points at the stairs, with nothing left to skip", () => {
    render(<Tutorial stage="done" t={t} />);
    expect(screen.getByRole("status").textContent).toBe(t.tutorial_done);
    expect(t.tutorial_done).toMatch(/stairs/);
    expect(screen.queryByRole("button", { name: "Skip tutorial" })).toBeNull();
  });

  it("credits link out safely, with the licence", () => {
    render(<CreditsScreen t={t} credits={[{ name: "Pack", what: "Art.", url: "https://example.com/p", license: "CC0" }]} onClose={() => {}} />);
    const link = screen.getByRole("link", { name: /Pack/ });
    expect(link.getAttribute("rel")).toBe("noreferrer");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(screen.getByText("CC0")).toBeTruthy();
  });
});

describe("SettingsScreen", () => {
  const renderSettings = (extra: Partial<Parameters<typeof SettingsScreen>[0]> = {}) => {
    const onChange = vi.fn();
    render(<SettingsScreen t={t} settings={DEFAULT_SETTINGS} onChange={onChange} onStartMusic={async () => {}} tapOffset={() => 40} onClose={() => {}} {...extra} />);
    return onChange;
  };

  it("changes each setting", () => {
    const onChange = renderSettings();
    fireEvent.click(screen.getByRole("checkbox", { name: /Relaxed timing/ }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, relaxed: true });
    fireEvent.click(screen.getByRole("checkbox", { name: /Reduced motion/ }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, reducedMotion: true });
    fireEvent.change(screen.getByRole("slider", { name: /Music/ }), { target: { value: "0.3" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, music: 0.3 });
  });

  it("calibrates from eight taps along with the beat, using the median", async () => {
    const offsets = [30, 40, 50, 45, 35, 42, 38, 60];
    let i = 0;
    const onChange = renderSettings({ tapOffset: () => offsets[i++] });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("0 of 8");
    for (let n = 0; n < 8; n++) fireEvent.keyDown(window, { code: "Space" });
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, calibrationMs: 41 });
    expect(await screen.findByText("Offset set to 41 ms")).toBeTruthy();
  });

  it("ticks a box with Enter, and says Space taps too only where there is a keyboard", () => {
    const onChange = renderSettings();
    const box = screen.getByRole("checkbox", { name: /Relaxed timing/ });
    box.focus();
    fireEvent.keyDown(box, { key: "Enter", code: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, relaxed: true });
    expect(screen.getByText(t.settings_calibrate_key).className).toContain("rg-keys-only");
    expect(t.settings_calibrate_hint).not.toMatch(/Space/);
  });

  it("resets the offset", () => {
    const onChange = renderSettings({ settings: { ...DEFAULT_SETTINGS, calibrationMs: 80 } });
    expect(screen.getByText("Timing offset: 80 ms")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset offset" }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, calibrationMs: 0 });
  });
});

describe("WarmUp", () => {
  it("asks for the beat, lights one light per beat kept, and can be skipped", () => {
    const onSkip = vi.fn();
    render(<WarmUp warmup={{ streak: 3, needed: 8 }} t={t} tutorial={false} onSkip={onSkip} />);
    expect(screen.getByText(t.warmup_title)).toBeTruthy();
    expect(screen.getByText(/8 times in a row/)).toBeTruthy();
    const lights = screen.getByRole("img", { name: "3 of 8" });
    expect(lights.querySelectorAll('[data-on="true"]')).toHaveLength(3);
    expect(lights.children).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: t.warmup_skip }));
    expect(onSkip).toHaveBeenCalled();
  });

  it("in the tutorial it is the lesson on the beat, and its way out skips the tutorial", () => {
    render(<WarmUp warmup={{ streak: 0, needed: 8 }} t={t} tutorial onSkip={() => {}} />);
    expect(screen.getByRole("status").textContent).toContain(t.tutorial_beat);
    expect(screen.getByRole("button", { name: t.tutorial_skip })).toBeTruthy();
  });

  it("says Enter skips too, where there is a keyboard, without changing the button's name", () => {
    render(<WarmUp warmup={{ streak: 0, needed: 8 }} t={t} tutorial={false} onSkip={() => {}} />);
    const skip = screen.getByRole("button", { name: t.warmup_skip });
    const hint = skip.querySelector(".rg-keys-only");
    expect(hint?.textContent).toContain(t.key_enter);
    expect(hint?.getAttribute("aria-hidden")).toBe("true");
  });

  it("never catches a press meant for the game, except its own button", () => {
    render(<WarmUp warmup={{ streak: 0, needed: 8 }} t={t} tutorial={false} onSkip={() => {}} />);
    expect(screen.getByRole("status").className).toContain("pointer-events-none");
  });
});

describe("KeyText", () => {
  it("draws the three buttons' glyphs as the pack's keys, and keeps the text whole for screen readers", () => {
    const { container } = render(
      <p>
        <KeyText text="← and → change lane, ● stays." />
      </p>,
    );
    expect(container.textContent).toBe("← and → change lane, ● stays.");
    expect([...container.querySelectorAll(".rg-key")].map((key) => key.className.split(" ")[1])).toEqual(["rg-key-left", "rg-key-right", "rg-key-down"]);
  });

  it("leaves text without them alone", () => {
    const { container } = render(<KeyText text="Walk into a monster." />);
    expect(container.innerHTML).toBe("Walk into a monster.");
  });
});

