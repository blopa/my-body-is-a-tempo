// The song clock when there is no audio (no Web Audio, a failed decode, or sound that never started): a
// performance.now() based clock with the same shape as the transport's, so the game stays playable with the visual
// beat indicator alone. It can be paused. Not used while real audio plays: the audio clock is the authority there.

export type SongClock = {
  /** Seconds since the song started. Stops while paused. */
  songTime(): number;
  pause(): void;
  resume(): void;
  readonly paused: boolean;
};

export function createSilentClock(now: () => number = () => performance.now()): SongClock & { start(): void } {
  let startedAt: number | null = null;
  let pausedAt: number | null = null;
  return {
    start() {
      startedAt = now();
      pausedAt = null;
    },
    songTime() {
      if (startedAt === null) return 0;
      return ((pausedAt ?? now()) - startedAt) / 1000;
    },
    pause() {
      if (startedAt !== null && pausedAt === null) pausedAt = now();
    },
    resume() {
      if (startedAt !== null && pausedAt !== null) {
        startedAt += now() - pausedAt;
        pausedAt = null;
      }
    },
    get paused() {
      return pausedAt !== null;
    },
  };
}
