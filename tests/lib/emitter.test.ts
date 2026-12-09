import { describe, expect, it, vi } from "vitest";
import { createEmitter } from "@/lib/emitter";

type GameEvents = { hud: { hp: number; maxHp: number } };

describe("createEmitter", () => {
  it("delivers a payload to everyone listening to that event", () => {
    const bus = createEmitter<GameEvents>();
    const a = vi.fn();
    const b = vi.fn();
    bus.on("hud", a);
    bus.on("hud", b);
    bus.emit("hud", { hp: 4, maxHp: 6 });
    expect(a).toHaveBeenCalledWith({ hp: 4, maxHp: 6 });
    expect(b).toHaveBeenCalledWith({ hp: 4, maxHp: 6 });
  });

  it("does nothing when nobody listens", () => {
    expect(() => createEmitter<GameEvents>().emit("hud", { hp: 1, maxHp: 6 })).not.toThrow();
  });

  it("stops delivering after the returned function is called", () => {
    const bus = createEmitter<GameEvents>();
    const listener = vi.fn();
    const off = bus.on("hud", listener);
    off();
    bus.emit("hud", { hp: 1, maxHp: 6 });
    expect(listener).not.toHaveBeenCalled();
  });

  it("does not skip a listener when another one unsubscribes while being called", () => {
    const bus = createEmitter<GameEvents>();
    const second = vi.fn();
    const off = bus.on("hud", () => off());
    bus.on("hud", second);
    bus.emit("hud", { hp: 2, maxHp: 6 });
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("clear removes every listener", () => {
    const bus = createEmitter<GameEvents>();
    const listener = vi.fn();
    bus.on("hud", listener);
    bus.clear();
    bus.emit("hud", { hp: 1, maxHp: 6 });
    expect(listener).not.toHaveBeenCalled();
  });
});
