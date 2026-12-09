"use client";

import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import GnafSplash from "@/components/GnafSplash";
import { ASSET_BASE } from "@/lib/asset-base";
import { blogUrl, portfolioUrl } from "@/lib/site";
import { useSplashHold } from "@/lib/splash-hold";
import { type Emitter, createEmitter } from "@/lib/emitter";
import type { Locale } from "@/lib/i18n";
import { createTransport } from "@/lib/audio/transport";
import type { ResumeGameContent, ResumeGameStrings } from "@/lib/content";
import type { CareerKind } from "@/lib/career";
import type { Hud as HudState, Phase, ResumeGameEvents, RunSummary } from "@/lib/events";
import { FALL } from "@/lib/feel";
import { enterFullscreen, exitFullscreen, fullscreenSupported, isFullscreen, isTouchDevice } from "@/lib/fullscreen";
import { isNativeApp, leaveApp, onBackButton } from "@/lib/native";
import { iconZoom, pixelZoom, textZoom } from "@/lib/pixel";
import { type Action, START_HP } from "@/lib/run";
import { type Session, createSession } from "@/lib/session";
import { createRng, freshSeed } from "@/lib/rng";
import { type SaveStore, createSaveStore } from "@/lib/save";
import { buyMemory } from "@/lib/shop";
import type { Settings } from "@/lib/settings";
import { stepTrack } from "@/lib/tracks";
import type { TutorialStage } from "@/lib/tutorial";
import Callouts from "./Callouts";
import CareerLogScreen from "./CareerLogScreen";
import Countdown from "./Countdown";
import CreditsScreen from "./CreditsScreen";
import GameOverScreen from "./GameOverScreen";
import HelpScreen from "./HelpScreen";
import Hud from "./Hud";
import IntroScreen from "./IntroScreen";
import PauseScreen from "./PauseScreen";
import SettingsScreen from "./SettingsScreen";
import ShopScreen from "./ShopScreen";
import TitleScreen from "./TitleScreen";
import Toasts from "./Toasts";
import TouchControls from "./TouchControls";
import Tutorial from "./Tutorial";
import WarmUp from "./WarmUp";

type Props = { lang: Locale; t: ResumeGameStrings; content: ResumeGameContent; assetBase?: string };
type Overlay = "log" | "shop" | "settings" | "credits" | "help" | null;

/** The keys of the three buttons. Stay has several, so any key a hand rests on works. */
export const KEYS: Record<string, Action> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowDown: "stay",
  ArrowUp: "stay",
  KeyS: "stay",
  KeyW: "stay",
  Space: "stay",
};

const noSubscribe = () => () => {};
const onFullscreenChange = (notify: () => void) => {
  document.addEventListener("fullscreenchange", notify);
  document.addEventListener("webkitfullscreenchange", notify);
  return () => {
    document.removeEventListener("fullscreenchange", notify);
    document.removeEventListener("webkitfullscreenchange", notify);
  };
};

/** Fights won, over all runs, after which the rule of a fight stops being spelled out in every one. */
export const FIGHT_HINT_FIGHTS = 3;

const EMPTY_HUD: HudState = { hp: START_HP, maxHp: START_HP, score: 0, combo: 0, multiplier: 1, coins: 0, distance: 0, mode: "run", lane: 1, countIn: 4, warmup: null };

/**
 * Mounts the game and the screens around it. Phaser touches `window` on import, so it is loaded after the page is on
 * screen and destroyed on unmount (changing the [lang] root param remounts this). Keys and touches go to the
 * session, which grades them against the song clock; the scene only draws.
 */
export default function ResumeGameApp({ lang, t, content, assetBase = ASSET_BASE }: Props) {
  const parent = useRef<HTMLDivElement>(null);
  const [bus] = useState<Emitter<ResumeGameEvents>>(createEmitter);
  const [save] = useState<SaveStore>(() => createSaveStore());
  const [session, setSession] = useState<Session | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [audioReady, setAudioReady] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  const [settings, setSettings] = useState<Settings>(() => save.read().settings);
  const settingsRef = useRef(settings);
  const [found, setFound] = useState<ReadonlySet<string>>(() => new Set(save.read().found));
  const [best, setBest] = useState(() => save.read().best.score);
  const [wallet, setWallet] = useState(() => save.read().wallet);
  // Monsters beaten in finished runs: a player who has won a few fights knows the rule, and its box only hides the dungeon.
  const [fightsWon, setFightsWon] = useState(() => save.read().totals.enemies);
  const [tutorialDone, setTutorialDone] = useState(() => save.read().tutorialDone);
  // The welcome for newcomers (IntroScreen), over the title until it is answered or closed. Read through a store so the
  // page rendered at build time (no save there, so the intro) hydrates as it is, and a returning player then gets the title.
  const introSeen = useSyncExternalStore(noSubscribe, () => save.read().introSeen, () => false);
  const [introClosed, setIntroClosed] = useState(false);
  // The Android app is already full screen, and has no blog page behind it to go back to. Nor the intro: someone who
  // installed the game starts on the title screen.
  const native = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  const intro = !native && !introSeen && !introClosed;
  const introRef = useRef(intro);
  const closeIntro = useCallback(() => {
    introRef.current = false;
    setIntroClosed(true);
  }, []);

  const [phase, setPhase] = useState<Phase>("title");
  const [hidden, setHidden] = useState(false);
  const [hud, setHud] = useState<HudState>(EMPTY_HUD);
  const [tutorial, setTutorial] = useState<TutorialStage | null>(null);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  // The game-over panel waits for the hero to turn around and the dungeon to darken (feel.ts FALL).
  const [overReady, setOverReady] = useState(false);
  const [overlay, setOverlayState] = useState<Overlay>(null);
  const [zoom, setZoom] = useState(2);
  // Full screen: offered where the browser has it, followed through its own events (Escape and the system gesture exit it too).
  const canFullscreen = useSyncExternalStore(noSubscribe, fullscreenSupported, () => false);
  const fullscreen = useSyncExternalStore(onFullscreenChange, isFullscreen, () => false);
  // The keyboard handler reads this, not the state: a key pressed right after a screen opens must see it open.
  const overlayRef = useRef<Overlay>(null);
  const setOverlay = useCallback((next: Overlay) => {
    overlayRef.current = next;
    setOverlayState(next);
  }, []);

  const resumeUrl = portfolioUrl(lang);
  const backUrl = blogUrl(lang);
  const data = useMemo(
    () => ({ tracks: content.tracks, enemies: content.enemies, patterns: content.patterns, entries: content.entries.map((e) => ({ id: e.id, major: e.major })), base: assetBase }),
    [content, assetBase],
  );

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    introRef.current = intro;
  }, [intro]);

  // The screens are drawn at the canvas's whole zoom, so their pixels are the size of the sprites' pixels.
  useEffect(() => {
    const fit = () => setZoom(pixelZoom(window.innerWidth, window.innerHeight));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // Leaving the game for the blog must not leave the whole site in full screen.
  useEffect(() => () => void exitFullscreen(), []);

  // The game: transport, session and the Phaser scene, all made here and all undone on unmount.
  useEffect(() => {
    let cancelled = false;
    let destroyGame: (() => void) | undefined;
    const transport = createTransport();
    let overTimer: ReturnType<typeof setTimeout> | undefined;
    // `?seed=7` makes the dungeon the same every time, and `?e2e=1` shows the session to the browser tests.
    const query = new URLSearchParams(window.location.search);
    const fixedSeed = Number(query.get("seed"));
    const next = createSession({ transport, data, save, bus, seed: query.has("seed") && Number.isFinite(fixedSeed) ? () => fixedSeed : undefined });
    if (query.has("e2e")) (window as unknown as { __resumeGameTest?: unknown }).__resumeGameTest = { session: next, bus };
    const offs = [
      bus.on("scene", () => setSceneReady(true)),
      bus.on("ready", ({ audio }) => setAudioReady(audio)),
      bus.on("phase", ({ phase: p, hidden: h }) => {
        setPhase(p);
        setHidden(Boolean(h));
        if (p === "playing") setOverlay(null);
        if (p !== "over") {
          clearTimeout(overTimer);
          setOverReady(false);
        }
      }),
      bus.on("hud", setHud),
      bus.on("tutorial", (event) => setTutorial(event ? event.stage : null)),
      bus.on("over", (summaryOfRun) => {
        setSummary(summaryOfRun);
        setBest(summaryOfRun.bestScore);
        clearTimeout(overTimer);
        overTimer = setTimeout(() => setOverReady(true), FALL.panelMs);
      }),
      bus.on("save", () => {
        const data = save.read();
        setFound(new Set(data.found));
        setWallet(data.wallet);
        setFightsWon(data.totals.enemies);
        // The tutorial ends itself, down the training room's stairs (session.ts).
        setTutorialDone(data.tutorialDone);
      }),
    ];
    // The session exists after the first render, for the handlers below.
    queueMicrotask(() => !cancelled && setSession(next));

    import("@/lib/phaser/createGame")
      .then(({ createGame }) => {
        if (cancelled || !parent.current) return;
        const game = createGame(parent.current, { session: next, bus, settings: () => settingsRef.current, environments: content.environments });
        destroyGame = () => game.destroy(true);
      })
      .catch(() => !cancelled && setFailed(true));
    next.prepare(settingsRef.current.track).catch(() => !cancelled && setFailed(true));

    return () => {
      cancelled = true;
      clearTimeout(overTimer);
      for (const off of offs) off();
      destroyGame?.();
      next.destroy();
      bus.clear();
      setSession(null);
      setSceneReady(false);
    };
  }, [bus, content.environments, data, save, setOverlay]);

  const loading = !failed && (!session || !sceneReady || audioReady === null);
  // The logo stays up a little after the game has loaded, long enough to read it (but never over an error).
  const splash = useSplashHold(loading) && !failed;

  /** Starts a run or the tutorial. From the title there is a warm-up first, to find the beat; a restart goes straight to the countdown. */
  const startRun = useCallback(
    async (kind: "run" | "tutorial", warmup = false) => {
      if (!session) return;
      try {
        // Space presses Stay: it must not also click whichever button kept the focus.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        await session.prepare(settingsRef.current.track);
        await session.start(kind, { warmup });
      } catch {
        setFailed(true);
      }
    },
    [session],
  );

  // On a phone or tablet the game takes the whole screen when it starts: the request needs this tap.
  const play = () => {
    if (intro) {
      save.update((d) => ({ ...d, introSeen: true }));
      closeIntro();
    }
    if (isTouchDevice() && !isNativeApp()) void enterFullscreen();
    void startRun(tutorialDone ? "run" : "tutorial", true);
  };

  const finishTutorial = useCallback(() => {
    save.update((d) => ({ ...d, tutorialDone: true }));
    setTutorialDone(true);
    void startRun("run");
  }, [save, startRun]);

  // After the tutorial's last fight there is nothing to skip: the stairs to the real run are right ahead, and walking
  // down them starts it without stopping the game (session.ts). Skipping before then starts a fresh run at once.
  const skippable = tutorial !== null && tutorial !== "done";

  const changeSettings = (next: Settings) => {
    setSettings(next);
    save.update((d) => ({ ...d, settings: next }));
    session?.transport.setMusicVolume(next.music);
    session?.transport.setSfxVolume(next.sfx);
  };

  const changeTrack = (id: string) => {
    changeSettings({ ...settingsRef.current, track: id });
    void session?.prepare(id);
  };

  const stepRef = useRef<(step: number) => void>(() => {});
  useEffect(() => {
    stepRef.current = (step) => changeTrack(stepTrack(content.tracks, settingsRef.current.track, step));
  });

  /** Spends coins on a locked memory of that kind. Saved at once, like a memory found in a run. */
  const buy = (category: CareerKind): string | null => {
    const entries = content.entries.map((entry) => ({ id: entry.id, category: entry.category }));
    let bought: string | null = null;
    const data = save.update((current) => {
      const result = buyMemory(current, entries, category, createRng(freshSeed()));
      bought = result?.id ?? null;
      return result?.data ?? current;
    });
    setFound(new Set(data.found));
    setWallet(data.wallet);
    if (bought) session?.transport.sfx("secret");
    return bought;
  };

  const restart = async () => {
    if (!session) return;
    setSummary(null);
    if (session.phase === "paused") await session.resume();
    await startRun("run");
  };

  // The title screen (and the intro before it) plays a quiet preview of the track picked, and stops when something
  // else takes the screen.
  const previewing = phase === "title" && !overlay;
  useEffect(() => {
    session?.transport.preview(previewing);
    return () => session?.transport.preview(false);
  }, [session, previewing]);

  // What Enter skips during a run: the warm-up, or the whole tutorial while it is on (the same as their Skip buttons).
  const skipRef = useRef<(() => void) | null>(null);
  // Set while the screen is drawn, not after: an Enter pressed the moment the tutorial shows must find it.
  useLayoutEffect(() => {
    skipRef.current = phase !== "playing" ? null : tutorial ? (skippable ? finishTutorial : null) : hud.warmup ? () => session?.skipWarmup() : null;
  });

  /** One step out, for Escape and for Android's back button. False when there was nothing to close, pause or resume. */
  const stepBack = useCallback(
    (current: Session) => {
      if (overlayRef.current) setOverlay(null);
      else if (introRef.current) closeIntro();
      else if (current.phase === "playing") void current.pause();
      else if (current.phase === "paused") void current.resume();
      else return false;
      return true;
    },
    [setOverlay, closeIntro],
  );

  // Android's back button does what Escape does, then goes from the game over to the title, and from the title out.
  useEffect(
    () =>
      onBackButton(() => {
        if (session && stepBack(session)) return;
        if (session?.phase === "over") session.toTitle();
        else leaveApp();
      }),
    [session, stepBack],
  );

  // The keyboard: left, stay and right are the whole game; Escape pauses and closes things, Enter skips the warm-up.
  // The menus move with the arrows themselves (useMenuKeys). The handler asks the session
  // for the phase, which is always current, instead of waiting for React to hand it the new one.
  useEffect(() => {
    if (!session) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === "Escape") {
        stepBack(session);
        return;
      }
      // On the title screen, and on the intro before it, the side arrows switch the track.
      if (session.phase === "title" && !overlayRef.current && !(event.target instanceof HTMLInputElement)) {
        const step = event.code === "ArrowLeft" || event.code === "KeyA" ? -1 : event.code === "ArrowRight" || event.code === "KeyD" ? 1 : 0;
        if (step) {
          event.preventDefault();
          stepRef.current(step);
        }
        return;
      }
      if (session.phase !== "playing" || overlayRef.current) return;
      // A focused button (Tab reaches the Skip and pause buttons) is pressed by the browser itself: not twice.
      if ((event.code === "Enter" || event.code === "NumpadEnter") && !(event.target instanceof HTMLButtonElement)) {
        if (skipRef.current) {
          event.preventDefault();
          skipRef.current();
        }
        return;
      }
      const action = KEYS[event.code];
      if (!action) return;
      event.preventDefault();
      session.press(action, event.timeStamp);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session, stepBack]);

  return (
    <div
      className={`resume-ui absolute inset-0 select-none overflow-hidden [overscroll-behavior:none] [touch-action:none] ${settings.reducedMotion ? "rg-calm" : ""}`}
      style={{ "--px": `${zoom}px`, "--tx": `${textZoom(zoom)}px`, "--ix": `${iconZoom(zoom)}px` } as CSSProperties}
    >
      <div ref={parent} className="absolute inset-0 [&_canvas]:block [&_canvas]:[image-rendering:pixelated]" />
      {/* The text over the dungeon itself, placed in the game's own coordinates: the canvas draws no text. */}
      <Callouts bus={bus} t={t} lane={hud.lane} calm={settings.reducedMotion} />
      <Countdown bus={bus} t={t} calm={settings.reducedMotion} />
      {/* The screens sit in a column with the proportions of the game, centred over the canvas. */}
      <div className="absolute inset-y-0 left-1/2 w-full max-w-[min(100%,calc(100dvh*0.55))] -translate-x-1/2">
        {phase === "playing" && (
          <>
            <Hud hud={hud} t={t} bus={bus} fightHint={!tutorial && fightsWon < FIGHT_HINT_FIGHTS} />
            <button type="button" className="rg-btn rg-small absolute top-[calc(0.5rem+var(--safe-top))] left-2 z-10 !min-h-[calc(var(--px)*12)]" aria-label={t.pause_title} onClick={() => void session?.pause()}>
              <span aria-hidden>II</span>
            </button>
            <TouchControls mode={hud.mode} t={t} onPress={(action, timeStamp) => session?.press(action, timeStamp)} />
            {hud.warmup ? (
              <WarmUp warmup={hud.warmup} t={t} tutorial={tutorial !== null} onSkip={() => (tutorial ? finishTutorial() : session?.skipWarmup())} />
            ) : (
              tutorial && <Tutorial stage={tutorial} t={t} onSkip={skippable ? finishTutorial : undefined} />
            )}
          </>
        )}
        <Toasts bus={bus} entries={content.entries} t={t} />
        {phase === "title" && !overlay && intro && <IntroScreen t={t} loading={loading} resumeUrl={resumeUrl} tracks={content.tracks} track={settings.track} onTrack={changeTrack} onPlay={play} />}
        {phase === "title" && !overlay && !intro && (
          <TitleScreen
            t={t}
            tracks={content.tracks}
            track={settings.track}
            best={best}
            found={content.entries.filter((e) => found.has(e.id)).length}
            total={content.entries.length}
            wallet={wallet}
            loading={loading}
            audio={audioReady !== false}
            backUrl={native ? undefined : backUrl}
            resumeUrl={resumeUrl}
            onPlay={play}
            onTrack={changeTrack}
            fullscreen={canFullscreen && !native ? { active: fullscreen, onToggle: () => void (isFullscreen() ? exitFullscreen() : enterFullscreen()) } : undefined}
            onLog={() => setOverlay("log")}
            onShop={() => setOverlay("shop")}
            onSettings={() => setOverlay("settings")}
            onHelp={() => setOverlay("help")}
          />
        )}
        {phase === "paused" && !overlay && (
          <PauseScreen t={t} hidden={hidden} onResume={() => void session?.resume()} onRestart={() => void restart()} onLog={() => setOverlay("log")} onSettings={() => setOverlay("settings")} onMenu={() => session?.toTitle()} />
        )}
        {phase === "over" && summary && overReady && !overlay && (
          <GameOverScreen t={t} summary={summary} entries={content.entries} onRestart={() => void restart()} onMenu={() => session?.toTitle()} onLog={() => setOverlay("log")} onShop={() => setOverlay("shop")} />
        )}
        {overlay === "log" && <CareerLogScreen t={t} entries={content.entries} found={found} resumeUrl={resumeUrl} onClose={() => setOverlay(null)} />}
        {overlay === "shop" && (
          <ShopScreen t={t} entries={content.entries} found={found} wallet={wallet} onBuy={buy} onLog={() => setOverlay("log")} onClose={() => setOverlay(null)} />
        )}
        {overlay === "settings" && session && (
          <SettingsScreen
            t={t}
            settings={settings}
            onChange={changeSettings}
            onStartMusic={() => session.startMusic()}
            tapOffset={(stamp) => session.tapOffset(stamp)}
            onClose={() => setOverlay(null)}
          />
        )}
        {overlay === "help" && (
          <HelpScreen
            t={t}
            audio={audioReady !== false}
            onTutorial={() => {
              setOverlay(null);
              void startRun("tutorial", true);
            }}
            onCredits={() => setOverlay("credits")}
            onClose={() => setOverlay(null)}
          />
        )}
        {overlay === "credits" && <CreditsScreen t={t} credits={content.credits} onClose={() => setOverlay(null)} />}
      </div>
      {/* Over everything while the game loads; the screens under it are already there, so it only fades away. */}
      <GnafSplash show={splash} label={loading ? t.loading : undefined} className="z-30" />
      {failed && (
        <p role="alert" className="absolute inset-0 z-40 grid place-items-center bg-black/80 p-6 text-center text-sm text-white">
          {t.error}
        </p>
      )}
    </div>
  );
}
