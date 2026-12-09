import Phaser from "phaser";
import type { Emitter } from "../emitter";
import type { ResumeGameEvents } from "../events";
import type { Session } from "../session";
import type { Settings } from "../settings";
import BootScene from "./BootScene";
import PlayScene from "./PlayScene";

export type GameParts = {
  session: Session;
  bus: Emitter<ResumeGameEvents>;
  settings: () => Settings;
  environments: unknown[];
};

/**
 * Starts the game in `parent`. The audio is the transport's, not Phaser's, so Phaser's own sound is off.
 * The scene reads the session, the bus and the settings from the registry.
 */
export function createGame(parent: HTMLElement, parts: GameParts): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#1a1226",
    pixelArt: true,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    scene: [BootScene, PlayScene],
  });
  game.registry.set("session", parts.session);
  game.registry.set("bus", parts.bus);
  game.registry.set("settings", parts.settings);
  game.registry.set("environments", parts.environments);
  if (process.env.NODE_ENV !== "production") (window as unknown as { __resumeGame?: Phaser.Game }).__resumeGame = game;
  return game;
}
