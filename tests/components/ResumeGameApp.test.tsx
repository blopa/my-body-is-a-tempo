import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResumeGameApp, { FIGHT_HINT_FIGHTS } from "@/components/ResumeGameApp";
import { FALL } from "@/lib/feel";
import type { Transport } from "@/lib/audio/transport";
import type { Track } from "@/lib/clock";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { type ResumeGameContent, loadResumeGameContent, loadResumeGameStrings } from "@/lib/content";
import { START_HP } from "@/lib/run";
import { SAVE_KEY } from "@/lib/save";
import { SPLASH_MIN_MS } from "@/lib/splash-hold";
import { fixtureDir } from "../lib/fixture";

const track: Track = { bpm: 120, beatsPerBar: 4, stepEvery: 1, phase: 0.02, loopBeats: 192 };
const calls: string[] = [];
let time = 0;
let started = false;
let paused = false;
const transport: Transport = {
  async load() {
    return track;
  },
  async loadSfx() {},
  async start() {
    started = true;
    paused = false;
    calls.push("start");
  },
  songTime: () => (started ? time : 0),
  // One clock for the screen and the presses, like the real transport.
  songTimeAt: () => (started ? time : 0),
  async pause() {
    paused = true;
    calls.push("pause");
  },
  async resume() {
    paused = false;
    calls.push("resume");
  },
  get paused() {
    return paused;
  },
  hasAudio: true,
  preview: (on) => void calls.push(`preview:${on}`),
  setMusicVolume: (v) => void calls.push(`music:${v}`),
  setSfxVolume: () => {},
  muffle: () => {},
  sfx: () => {},
  onAutoPause: () => () => {},
  destroy: () => void calls.push("destroy"),
};
vi.mock("@/lib/audio/transport", () => ({ createTransport: () => transport }));

// The Android app: off unless a test says otherwise. `back` is the listener the game put on the system back button.
const app = vi.hoisted(() => ({ native: false, back: null as (() => void) | null, left: 0 }));
vi.mock("@/lib/native", () => ({
  isNativeApp: () => app.native,
  onBackButton: (handler: () => void) => {
    app.back = handler;
    return () => {};
  },
  leaveApp: () => void app.left++,
}));

const created: { destroyed: boolean; parts: unknown }[] = [];
vi.mock("@/lib/phaser/createGame", () => ({
  createGame: (_parent: HTMLElement, parts: { bus: { emit: (e: "scene", p: Record<string, never>) => void } }) => {
    const game = { destroyed: false, parts, destroy() { this.destroyed = true; } };
    created.push(game);
    parts.bus.emit("scene", {});
    return game;
  },
}));

const t = loadResumeGameStrings("en");
let content: ResumeGameContent;
const ui = () => render(<ResumeGameApp lang="en" t={t} content={content} />);
const press = (code: string) => act(() => void fireEvent.keyDown(window, { code }));
// Play exists, disabled, while the game loads, and the title's keys wait for the same moment: a test that pressed a key
// as soon as the button was found sometimes pressed it too early. So this waits until the button can be used.
const playButton = async () => {
  const button = await screen.findByRole("button", { name: "Play" });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
};

beforeEach(() => {
  vi.stubEnv("GAME_DIR", fixtureDir());
  content = loadResumeGameContent("en");
  calls.length = 0;
  created.length = 0;
  time = 0;
  started = false;
  paused = false;
  app.native = false;
  app.back = null;
  app.left = 0;
  window.localStorage.clear();
  // A returning player: the newcomers' intro has its own tests below.
  window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, introSeen: true }));
  window.history.replaceState({}, "", "/en/?seed=5");
});
afterEach(() => vi.unstubAllEnvs());

describe("ResumeGameApp", () => {
  it("boots behind the GNAF splash, which hides once the game has loaded", async () => {
    const { container } = ui();
    const splash = container.querySelector(".gnaf-splash") as HTMLElement;
    expect(splash).not.toBeNull();
    expect(screen.getByRole("img", { name: /GNAF/ })).toBeInTheDocument();
    await playButton();
    // Loaded now, but the logo stays up for its minimum time first.
    expect(splash.hasAttribute("data-hidden")).toBe(false);
    await waitFor(() => expect(splash.hasAttribute("data-hidden")).toBe(true), { timeout: SPLASH_MIN_MS + 1500 });
  });

  describe("the intro for newcomers", () => {
    const yes = () => screen.findByRole("button", { name: t.intro_yes });

    it("comes before the title on a first visit, and Sounds good goes straight to the tutorial", async () => {
      window.localStorage.clear();
      ui();
      const dialog = screen.getByRole("dialog", { name: t.title });
      expect(dialog.textContent).toContain(t.intro_boring);
      expect(within(dialog).getByRole("link", { name: t.intro_no }).getAttribute("href")).toBe("https://pablo.gg/en/portfolio/");
      expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
      const button = await yes();
      // It takes the focus once the game has loaded, for Enter to start.
      await waitFor(() => expect(document.activeElement).toBe(button));
      fireEvent.click(button);
      await waitFor(() => expect(document.body.textContent).toContain(t.tutorial_beat));
      expect(screen.queryByText(t.intro_boring)).toBeNull();
      expect(JSON.parse(window.localStorage.getItem(SAVE_KEY) as string).introSeen).toBe(true);
    });

    it("waits for the game to load before it can start", () => {
      window.localStorage.clear();
      ui();
      expect((screen.getByRole("button", { name: t.loading }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("lets the first song be picked, with the arrows or a tap, and plays a preview of it", async () => {
      window.localStorage.clear();
      ui();
      const button = await yes();
      // Its focus comes in the same effects as the app's key handler: once it is there, keys are listened to.
      await waitFor(() => expect(document.activeElement).toBe(button));
      expect(calls).toContain("preview:true");
      const picked = () => JSON.parse(window.localStorage.getItem(SAVE_KEY) as string).settings.track;
      const ids = content.tracks.map((track) => track.id);
      const start = ids.indexOf(DEFAULT_SETTINGS.track);
      press("ArrowRight");
      expect(picked()).toBe(ids[(start + 1) % ids.length]);
      fireEvent.click(screen.getByRole("button", { name: t.menu_track_prev }));
      expect(picked()).toBe(DEFAULT_SETTINGS.track);
      press("ArrowRight");
      fireEvent.click(button);
      await waitFor(() => expect(document.body.textContent).toContain(t.tutorial_beat));
      // The tutorial plays the song picked on the way in.
      expect(picked()).toBe(ids[(start + 1) % ids.length]);
    });

    it("closes to the title with Escape, without saving", async () => {
      window.localStorage.clear();
      ui();
      const button = await yes();
      await waitFor(() => expect(document.activeElement).toBe(button));
      press("Escape");
      expect(screen.queryByText(t.intro_boring)).toBeNull();
      expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
      expect(window.localStorage.getItem(SAVE_KEY)).toBeNull();
    });

    it("is not shown in the Android app: a new player starts on the title, picks a song, and Play teaches the game", async () => {
      app.native = true;
      window.localStorage.clear();
      ui();
      const play = await playButton();
      expect(screen.queryByText(t.intro_boring)).toBeNull();
      expect(screen.queryByRole("link", { name: t.intro_no })).toBeNull();
      expect(screen.getByRole("group", { name: t.menu_track })).toBeTruthy();
      fireEvent.click(play);
      await waitFor(() => expect(document.body.textContent).toContain(t.tutorial_beat));
    });

    it("is skipped by anyone who already did the tutorial", async () => {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
      ui();
      expect(await playButton()).toBeTruthy();
      expect(screen.queryByText(t.intro_boring)).toBeNull();
    });
  });

  it("shows the title screen, ready to play once the scene and the track are loaded", async () => {
    ui();
    expect((await playButton()).hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("link", { name: "View résumé" }).getAttribute("href")).toBe("https://pablo.gg/en/portfolio/");
    expect(screen.getByRole("button", { name: /Career Log · 0 of 2 memories/ })).toBeTruthy();
  });

  it("the first Play teaches the game; it can be skipped, and then the real run starts", async () => {
    ui();
    fireEvent.click(await playButton());
    // The tutorial opens with the warm-up, whose words are its lesson on the beat.
    await waitFor(() => expect(document.body.textContent).toContain(t.tutorial_beat));
    fireEvent.click(screen.getByRole("button", { name: "Skip tutorial" }));
    await waitFor(() => expect(document.body.textContent).not.toContain(t.tutorial_beat));
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY) as string).tutorialDone).toBe(true);
    // The controls and the HUD of a run are there.
    expect(screen.getByRole("button", { name: "Left" })).toBeTruthy();
    expect(screen.getByRole("img", { name: `${START_HP} / ${START_HP}` })).toBeTruthy();
  });

  it("switches the track with the side arrows on the title screen, going round, and not during a run", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
    ui();
    await playButton();
    const picked = () => JSON.parse(window.localStorage.getItem(SAVE_KEY) as string).settings.track;
    const ids = content.tracks.map((track) => track.id);
    expect(ids.length).toBeGreaterThan(1);
    const start = ids.indexOf(DEFAULT_SETTINGS.track);
    const at = (offset: number) => ids[(start + offset + ids.length) % ids.length];
    press("ArrowRight");
    expect(picked()).toBe(at(1));
    press("ArrowLeft");
    press("ArrowLeft");
    expect(picked()).toBe(at(-1));
    press("KeyD");
    expect(picked()).toBe(at(0));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    fireEvent.click(await screen.findByRole("button", { name: t.warmup_skip }));
    await screen.findByRole("button", { name: "Left" });
    press("ArrowRight");
    expect(picked()).toBe(at(0));
  });

  it("previews the track on the title screen, and stops when something else takes the screen", async () => {
    ui();
    const play = await playButton();
    await waitFor(() => expect(calls.filter((c) => c.startsWith("preview:")).at(-1)).toBe("preview:true"));
    fireEvent.click(play);
    await screen.findByRole("button", { name: "Skip tutorial" });
    // The tutorial can appear before React runs the effect that stops the title preview.
    await waitFor(() => expect(calls.filter((c) => c.startsWith("preview:")).at(-1)).toBe("preview:false"));
  });

  it("goes full screen when Play is tapped on a touch screen, and leaves it when the game is left", async () => {
    const request = vi.fn(async () => {});
    const exit = vi.fn(async () => {});
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => (request.mock.calls.length ? document.documentElement : null) });
    document.documentElement.requestFullscreen = request;
    document.exitFullscreen = exit;
    const matchMedia = vi.fn((query: string) => ({ matches: query.includes("coarse"), media: query, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("matchMedia", matchMedia);
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia;
    const view = ui();
    expect(await screen.findByRole("button", { name: t.menu_fullscreen })).toBeTruthy();
    fireEvent.click(await playButton());
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    view.unmount();
    expect(exit).toHaveBeenCalled();
    Reflect.deleteProperty(document, "fullscreenEnabled");
    Reflect.deleteProperty(document, "fullscreenElement");
    vi.unstubAllGlobals();
  });

  describe("in the Android app", () => {
    const back = () => act(() => app.back?.());
    const returning = () => window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, introSeen: true, tutorialDone: true }));

    it("offers no way back to the blog and no full screen button, which the app does not need", async () => {
      app.native = true;
      Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
      ui();
      await playButton();
      expect(screen.queryByRole("link", { name: t.back })).toBeNull();
      expect(screen.queryByRole("button", { name: t.menu_fullscreen })).toBeNull();
      Reflect.deleteProperty(document, "fullscreenEnabled");
    });

    it("keeps the link back to the blog on the website", async () => {
      ui();
      await playButton();
      expect(screen.getByRole("link", { name: t.back })).toBeTruthy();
    });

    it("never asks the browser for full screen: the app already has it", async () => {
      app.native = true;
      returning();
      const request = vi.fn(async () => {});
      Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
      document.documentElement.requestFullscreen = request;
      const matchMedia = vi.fn((query: string) => ({ matches: query.includes("coarse"), media: query, addEventListener() {}, removeEventListener() {} }));
      vi.stubGlobal("matchMedia", matchMedia);
      ui();
      fireEvent.click(await playButton());
      await screen.findByRole("button", { name: "Left" });
      expect(request).not.toHaveBeenCalled();
      Reflect.deleteProperty(document, "fullscreenEnabled");
      vi.unstubAllGlobals();
    });

    it("back pauses a run, and pressed again continues it", async () => {
      returning();
      ui();
      fireEvent.click(await playButton());
      await screen.findByRole("button", { name: "Left" });
      back();
      expect(await screen.findByRole("dialog", { name: t.pause_title })).toBeTruthy();
      back();
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(calls).toContain("resume");
      expect(app.left).toBe(0);
    });

    it("back closes an open panel, and from the bare title leaves the app", async () => {
      returning();
      ui();
      await playButton();
      fireEvent.click(screen.getByRole("button", { name: t.menu_how }));
      back();
      expect(screen.queryByRole("dialog", { name: t.menu_how })).toBeNull();
      expect(app.left).toBe(0);
      back();
      expect(app.left).toBe(1);
    });

    it("back closes the newcomers' intro before it leaves", async () => {
      window.localStorage.clear();
      ui();
      const yes = await screen.findByRole("button", { name: t.intro_yes });
      await waitFor(() => expect(document.activeElement).toBe(yes));
      back();
      expect(screen.queryByText(t.intro_boring)).toBeNull();
      expect(app.left).toBe(0);
    });

    it("back goes from the game over to the title", async () => {
      returning();
      ui();
      fireEvent.click(await playButton());
      await screen.findByRole("button", { name: "Left" });
      const { session } = created[0].parts as { session: { phase: string; toTitle: () => void } };
      const toTitle = vi.spyOn(session, "toTitle");
      vi.spyOn(session, "phase", "get").mockReturnValue("over");
      back();
      expect(toTitle).toHaveBeenCalled();
      expect(app.left).toBe(0);
    });
  });

  it("goes straight to the run once the tutorial has been done", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
    ui();
    fireEvent.click(await playButton());
    await screen.findByRole("button", { name: "Left" });
    expect(document.body.textContent).not.toContain(t.tutorial_beat);
  });

  it("a run from the title starts with a warm-up to find the beat, which can be skipped", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
    ui();
    fireEvent.click(await playButton());
    expect(await screen.findByText(t.warmup_title)).toBeTruthy();
    expect(screen.getByRole("img", { name: "0 of 8" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.warmup_skip }));
    await waitFor(() => expect(screen.queryByText(t.warmup_title)).toBeNull());
    expect(screen.getByRole("button", { name: "Left" })).toBeTruthy();
  });

  it("plays with the keyboard alone: Enter starts, skips the tutorial, and later skips the warm-up", async () => {
    ui();
    const play = await playButton();
    await waitFor(() => expect(document.activeElement).toBe(play));
    // Enter on a focused button is a click in the browser; jsdom needs it spelled out.
    fireEvent.click(play);
    await waitFor(() => expect(document.body.textContent).toContain(t.tutorial_beat));
    expect(fireEvent.keyDown(window, { key: "Enter", code: "Enter" })).toBe(false);
    await waitFor(() => expect(document.body.textContent).not.toContain(t.tutorial_beat));
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY) as string).tutorialDone).toBe(true);
    // From the pause menu back to the title, then a new run: its warm-up goes with Enter too.
    press("Escape");
    fireEvent.click(await screen.findByRole("button", { name: "Main menu" }));
    fireEvent.click(await playButton());
    expect(await screen.findByText(t.warmup_title)).toBeTruthy();
    fireEvent.keyDown(window, { key: "NumpadEnter", code: "NumpadEnter" });
    await waitFor(() => expect(screen.queryByText(t.warmup_title)).toBeNull());
    // With nothing left to skip, Enter does nothing to the run.
    expect(fireEvent.keyDown(window, { key: "Enter", code: "Enter" })).toBe(true);
  });

  it("does not skip twice when Enter lands on a focused Skip button, which the browser clicks by itself", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
    ui();
    fireEvent.click(await playButton());
    const skip = await screen.findByRole("button", { name: t.warmup_skip });
    skip.focus();
    expect(fireEvent.keyDown(skip, { key: "Enter", code: "Enter" })).toBe(true);
    expect(screen.getByText(t.warmup_title)).toBeTruthy();
  });

  it("moves through the pause menu with the arrows", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
    ui();
    fireEvent.click(await playButton());
    fireEvent.click(await screen.findByRole("button", { name: t.warmup_skip }));
    await screen.findByRole("button", { name: "Left" });
    press("Escape");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Resume" })));
    fireEvent.keyDown(window, { key: "ArrowDown", code: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: t.menu_log }));
    fireEvent.keyDown(window, { key: "End", code: "End" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Main menu" }));
  });

  it("draws the screens at the canvas's whole zoom", async () => {
    ui();
    await playButton();
    const root = document.querySelector(".resume-ui") as HTMLElement;
    // jsdom's window is 1024x768: 768 / 320 is a 2x zoom.
    expect(root.style.getPropertyValue("--px")).toBe("2px");
    // The text a step smaller (a half step, on the font's 8 px grid), the sprites in it at a whole zoom.
    expect(root.style.getPropertyValue("--tx")).toBe("1.5px");
    expect(root.style.getPropertyValue("--ix")).toBe("2px");
  });

  it("draws the countdown and the popups the scene sends, in React and not on the canvas", async () => {
    ui();
    await playButton();
    const bus = (created[0].parts as { bus: { emit: (event: string, payload: unknown) => void } }).bus;
    act(() => bus.emit("count", { label: 3, progress: 0.2, beatFraction: 0 }));
    expect(screen.getByRole("status").textContent).toBe("3");
    act(() => bus.emit("count", null));
    expect(screen.queryByText("3")).toBeNull();
    act(() => bus.emit("fx", { kind: "battle-start", boss: false }));
    expect(screen.getByText(t.fx_fight)).toBeTruthy();
    // Before the screens in the page, so a panel opened over the game covers them.
    const popup = screen.getByText(t.fx_fight);
    const title = screen.getByRole("heading", { name: t.title, level: 2 });
    expect(popup.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  describe("the look of a run", () => {
    type Bus = { emit: (event: string, payload: unknown) => void };
    const busOf = () => (created[0].parts as { bus: Bus }).bus;
    const battle = { hp: START_HP, maxHp: START_HP, score: 0, combo: 0, multiplier: 1, coins: 0, distance: 3, mode: "battle", lane: 1, countIn: 0, warmup: null };
    const summary = { score: 10, distance: 3, coins: 0, enemies: 0, bosses: 0, perfects: 0, bestCombo: 0, found: [], newBest: true, bestScore: 10, wallet: 0 };

    it("waits for the hero to turn around and the dungeon to darken before the game-over panel comes", async () => {
      ui();
      await playButton();
      const bus = busOf();
      act(() => {
        bus.emit("over", summary);
        bus.emit("phase", { phase: "over" });
      });
      expect(screen.queryByRole("dialog", { name: t.gameover_title })).toBeNull();
      const panel = await screen.findByRole("dialog", { name: t.gameover_title }, { timeout: FALL.panelMs + 1000 });
      // It steps in, it does not just appear.
      expect(panel.className).toContain("rg-enter");
    });

    it("a new run before the panel came does not bring it up later", async () => {
      ui();
      await playButton();
      const bus = busOf();
      act(() => {
        bus.emit("over", summary);
        bus.emit("phase", { phase: "over" });
        bus.emit("phase", { phase: "playing" });
      });
      await new Promise((done) => setTimeout(done, FALL.panelMs + 100));
      expect(screen.queryByRole("dialog", { name: t.gameover_title })).toBeNull();
    });

    it("spells out the rule of a fight to a newcomer", async () => {
      ui();
      await playButton();
      act(() => {
        busOf().emit("phase", { phase: "playing" });
        busOf().emit("hud", battle);
      });
      expect(screen.getByText(t.fight_hint)).toBeTruthy();
    });

    it("does not spell out the rule of a fight to someone who has won a few", async () => {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, introSeen: true, totals: { enemies: FIGHT_HINT_FIGHTS } }));
      ui();
      await playButton();
      act(() => {
        busOf().emit("phase", { phase: "playing" });
        busOf().emit("hud", battle);
      });
      expect(screen.queryByText(t.fight_hint)).toBeNull();
    });

    it("tells every animation of the screens about reduced motion, so they fade instead of moving", async () => {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, introSeen: true, settings: { ...DEFAULT_SETTINGS, reducedMotion: true } }));
      ui();
      await playButton();
      expect((document.querySelector(".resume-ui") as HTMLElement).className).toContain("rg-calm");
    });
  });

  it("Escape pauses, and pressing it again continues; the music is paused with it", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
    ui();
    fireEvent.click(await playButton());
    await screen.findByRole("button", { name: "Left" });
    press("Escape");
    expect(await screen.findByRole("dialog", { name: t.pause_title })).toBeTruthy();
    expect(calls).toContain("pause");
    press("Escape");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls).toContain("resume");
  });

  it("the pause screen leads to the Career Log and Escape closes it again", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
    ui();
    fireEvent.click(await playButton());
    await screen.findByRole("button", { name: "Left" });
    press("Escape");
    fireEvent.click(await screen.findByRole("button", { name: "Career Log" }));
    expect(await screen.findByRole("dialog", { name: t.log_title })).toBeTruthy();
    press("Escape");
    expect(await screen.findByRole("dialog", { name: t.pause_title })).toBeTruthy();
  });

  it("keeps the rules behind the ?, which opens How to play; its tutorial starts at once, even after it was done", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, introSeen: true, tutorialDone: true }));
    ui();
    await playButton();
    expect(document.body.textContent).not.toContain(t.menu_goal);
    fireEvent.click(screen.getByRole("button", { name: t.menu_how }));
    const help = screen.getByRole("dialog", { name: t.menu_how });
    expect(help.textContent).toContain(t.menu_goal);
    // The preview stops while the panel covers the title.
    expect(calls.at(-1)).toBe("preview:false");
    press("Escape");
    expect(screen.queryByRole("dialog", { name: t.menu_how })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t.menu_how }));
    fireEvent.click(screen.getByRole("button", { name: t.help_tutorial }));
    await waitFor(() => expect(document.body.textContent).toContain(t.tutorial_beat));
    expect(screen.queryByRole("dialog", { name: t.menu_how })).toBeNull();
  });

  it("opens the Career Log, settings and credits (through How to play) from the title without playing", async () => {
    ui();
    await playButton();
    fireEvent.click(screen.getByRole("button", { name: /Career Log/ }));
    expect(screen.getByRole("dialog", { name: t.log_title })).toBeTruthy();
    expect(screen.getAllByLabelText("Not found yet")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("dialog", { name: t.settings_title })).toBeTruthy();
    fireEvent.change(screen.getByRole("slider", { name: /Music/ }), { target: { value: "0.5" } });
    expect(calls).toContain("music:0.5");
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY) as string).settings.music).toBe(0.5);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: t.menu_how }));
    fireEvent.click(screen.getByRole("button", { name: "Credits" }));
    expect(screen.getByRole("dialog", { name: t.credits_title })).toBeTruthy();
  });

  it("spends banked coins in the shop on a locked memory, which is saved and shows in the Career Log", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, introSeen: true, wallet: 25 }));
    ui();
    await playButton();
    fireEvent.click(screen.getByRole("button", { name: /Memory shop · 25 coins/ }));
    const shop = screen.getByRole("dialog", { name: t.shop_title });
    const [work, , recognition] = within(shop).getAllByRole("button", { name: /Buy/ });
    // The fixture has no project: that one cannot be bought.
    expect((within(shop).getAllByRole("button", { name: /Buy/ })[1] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(work);
    expect(within(shop).getByText("Acme years")).toBeTruthy();
    expect(within(shop).getByText("You have 5")).toBeTruthy();
    // Five coins left: not enough for the award.
    expect((recognition as HTMLButtonElement).disabled).toBe(true);
    const stored = JSON.parse(window.localStorage.getItem(SAVE_KEY) as string);
    expect(stored).toMatchObject({ wallet: 5, found: ["acme"] });
    fireEvent.click(within(shop).getByRole("button", { name: t.shop_log }));
    expect(screen.getByRole("dialog", { name: t.log_title })).toBeTruthy();
    expect(screen.getAllByLabelText("Not found yet")).toHaveLength(1);
  });

  it("shows a memory already found in the Career Log, from the save", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, introSeen: true, found: ["acme"] }));
    ui();
    await playButton();
    fireEvent.click(screen.getByRole("button", { name: /Career Log · 1 of 2 memories/ }));
    expect(screen.getByText("Acme years")).toBeTruthy();
    expect(screen.getAllByLabelText("Not found yet")).toHaveLength(1);
  });

  it("on the title the up and down keys move through the menu, in a run they press Stay, and the page never scrolls", async () => {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, tutorialDone: true }));
    ui();
    await playButton();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Play" })));
    expect(fireEvent.keyDown(window, { key: "ArrowUp", code: "ArrowUp" })).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: t.menu_how }));
    expect(fireEvent.keyDown(window, { key: "ArrowDown", code: "ArrowDown" })).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Play" }));
    fireEvent.click(await playButton());
    await screen.findByRole("button", { name: "Left" });
    const during = fireEvent.keyDown(window, { code: "ArrowRight" });
    expect(during).toBe(false);
    expect(fireEvent.keyDown(window, { code: "KeyA" })).toBe(false);
    // Stay has keys too, Space among them, which must not click a button or scroll.
    for (const code of ["ArrowDown", "ArrowUp", "KeyS", "KeyW", "Space"]) expect([code, fireEvent.keyDown(window, { code })]).toEqual([code, false]);
    // Keys that are not the game's are left alone.
    expect(fireEvent.keyDown(window, { code: "KeyQ" })).toBe(true);
    // A held key does not repeat.
    expect(fireEvent.keyDown(window, { code: "KeyD", repeat: true })).toBe(true);
  });

  it("destroys the game and the audio on unmount, and does not start a game that was unmounted before Phaser loaded", async () => {
    const { unmount } = ui();
    await playButton();
    expect(created).toHaveLength(1);
    unmount();
    expect(created[0].destroyed).toBe(true);
    expect(calls).toContain("destroy");
    const quick = ui();
    quick.unmount();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(created.filter((game) => !game.destroyed)).toHaveLength(0);
  });

  it("exposes the session to browser tests only when asked", async () => {
    ui();
    await playButton();
    expect((window as unknown as { __resumeGameTest?: unknown }).__resumeGameTest).toBeUndefined();
    window.history.replaceState({}, "", "/en/?e2e=1");
    ui();
    await waitFor(() => expect((window as unknown as { __resumeGameTest?: unknown }).__resumeGameTest).toBeDefined());
  });
});
