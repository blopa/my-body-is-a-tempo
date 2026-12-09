// A small typed event bus between the Phaser game and the React screens around it (events.ts has the events).

export type Emitter<Events> = {
  on<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void): () => void;
  emit<K extends keyof Events>(event: K, payload: Events[K]): void;
  /** Removes every listener (the game is being destroyed). */
  clear(): void;
};

export function createEmitter<Events>(): Emitter<Events> {
  const listeners = new Map<keyof Events, Set<(payload: never) => void>>();
  return {
    on(event, listener) {
      const set = listeners.get(event) ?? new Set();
      set.add(listener as (payload: never) => void);
      listeners.set(event, set);
      return () => {
        set.delete(listener as (payload: never) => void);
      };
    },
    emit(event, payload) {
      // A copy, so a listener that unsubscribes while it is called does not skip the next one.
      for (const listener of [...(listeners.get(event) ?? [])]) listener(payload as never);
    },
    clear() {
      listeners.clear();
    },
  };
}
