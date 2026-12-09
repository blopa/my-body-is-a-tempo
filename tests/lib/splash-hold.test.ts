import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPLASH_MIN_MS, useSplashHold } from "@/lib/splash-hold";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useSplashHold", () => {
  it("holds the logo for its minimum time even when the game is already loaded (regression: it could barely be read)", () => {
    const { result } = renderHook(() => useSplashHold(false));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(SPLASH_MIN_MS - 1));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(false);
  });

  it("keeps it up for as long as the game is loading, however long that takes", () => {
    const { result, rerender } = renderHook(({ loading }) => useSplashHold(loading), { initialProps: { loading: true } });
    act(() => vi.advanceTimersByTime(SPLASH_MIN_MS * 4));
    expect(result.current).toBe(true);
    rerender({ loading: false });
    expect(result.current).toBe(false);
  });

  it("takes a different minimum, and stops its timer when it unmounts", () => {
    const { result, unmount } = renderHook(() => useSplashHold(false, 100));
    act(() => vi.advanceTimersByTime(100));
    expect(result.current).toBe(false);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
