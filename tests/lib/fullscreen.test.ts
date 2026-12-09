import { afterEach, describe, expect, it, vi } from "vitest";
import { enterFullscreen, exitFullscreen, fullscreenSupported, isFullscreen, isTouchDevice } from "@/lib/fullscreen";

type Fake = Record<string, unknown>;
const doc = (patch: Fake = {}) => ({ documentElement: { requestFullscreen: vi.fn(async () => {}) }, fullscreenEnabled: true, fullscreenElement: null, exitFullscreen: vi.fn(async () => {}), ...patch }) as unknown as Document & Fake;

afterEach(() => vi.unstubAllGlobals());

describe("fullscreen", () => {
  it("knows when the browser can, and when it is", () => {
    expect(fullscreenSupported(doc())).toBe(true);
    expect(fullscreenSupported(doc({ fullscreenEnabled: false }))).toBe(false);
    expect(fullscreenSupported(doc({ fullscreenEnabled: undefined, webkitFullscreenEnabled: true }))).toBe(true);
    expect(isFullscreen(doc())).toBe(false);
    expect(isFullscreen(doc({ webkitFullscreenElement: {} }))).toBe(true);
  });

  it("asks for the whole display once, from the page root", async () => {
    vi.stubGlobal("screen", { orientation: { lock: vi.fn(async () => {}) } });
    const d = doc();
    expect(await enterFullscreen(d)).toBe(true);
    expect((d.documentElement as unknown as Fake).requestFullscreen).toHaveBeenCalledWith({ navigationUI: "hide" });
    expect((screen.orientation as unknown as Fake).lock).toHaveBeenCalledWith("portrait");
  });

  it("does nothing where it is not supported or already on, and a refusal is not an error", async () => {
    const off = doc({ fullscreenEnabled: false });
    expect(await enterFullscreen(off)).toBe(false);
    expect((off.documentElement as unknown as Fake).requestFullscreen).not.toHaveBeenCalled();
    const on = doc({ fullscreenElement: {} });
    expect(await enterFullscreen(on)).toBe(true);
    expect((on.documentElement as unknown as Fake).requestFullscreen).not.toHaveBeenCalled();
    const refused = doc();
    (refused.documentElement as unknown as Fake).requestFullscreen = vi.fn(async () => {
      throw new Error("denied");
    });
    expect(await enterFullscreen(refused)).toBe(false);
  });

  it("leaves it only when it is on, and survives the browser saying no", async () => {
    const on = doc({ fullscreenElement: {} });
    await exitFullscreen(on);
    expect(on.exitFullscreen).toHaveBeenCalled();
    const off = doc();
    await exitFullscreen(off);
    expect(off.exitFullscreen).not.toHaveBeenCalled();
    await expect(exitFullscreen(doc({ fullscreenElement: {}, exitFullscreen: async () => Promise.reject(new Error("no")) }))).resolves.toBeUndefined();
  });

  it("treats a coarse pointer as a phone or tablet", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)" }));
    expect(isTouchDevice()).toBe(true);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(isTouchDevice()).toBe(false);
  });
});
