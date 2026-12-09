import { beforeEach, describe, expect, it, vi } from "vitest";
import { isNativeApp, leaveApp, onBackButton } from "@/lib/native";

const mocks = vi.hoisted(() => ({ native: false, remove: vi.fn(), addListener: vi.fn(), minimizeApp: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => mocks.native } }));
vi.mock("@capacitor/app", () => ({ App: { addListener: mocks.addListener, minimizeApp: mocks.minimizeApp } }));

beforeEach(() => {
  mocks.native = false;
  mocks.remove.mockReset();
  mocks.minimizeApp.mockReset();
  mocks.addListener.mockReset().mockResolvedValue({ remove: mocks.remove });
});

describe("native", () => {
  it("knows whether it runs in the app", () => {
    expect(isNativeApp()).toBe(false);
    mocks.native = true;
    expect(isNativeApp()).toBe(true);
  });

  it("leaves the browser's back button alone", () => {
    const stop = onBackButton(() => {});
    expect(mocks.addListener).not.toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
  });

  it("listens to the back button in the app until told to stop", async () => {
    mocks.native = true;
    const handler = vi.fn();
    const stop = onBackButton(handler);
    expect(mocks.addListener).toHaveBeenCalledWith("backButton", handler);
    stop();
    await vi.waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
  });

  it("leaves by putting the app in the background", () => {
    leaveApp();
    expect(mocks.minimizeApp).toHaveBeenCalledTimes(1);
  });
});
