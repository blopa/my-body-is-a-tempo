import { render, screen } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import GnafSplash from "@/components/GnafSplash";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("GnafSplash", () => {
  it("shows the logo, with the loading words, while the game loads", () => {
    const { container } = render(<GnafSplash show label="Loading..." />);
    const logo = screen.getByRole("img", { name: "GNAF, Games Nobody Asked For" });
    expect(logo.getAttribute("src")).toBe("/gnaf-logo.svg");
    expect(screen.getByRole("status")).toHaveTextContent("Loading...");
    const splash = container.firstElementChild as HTMLElement;
    expect(splash.hasAttribute("data-hidden")).toBe(false);
    expect(splash.hasAttribute("aria-hidden")).toBe(false);
  });

  it("only hides once the game is ready (CSS fades it), and drops the status and the logo from the accessibility tree", () => {
    const { container } = render(<GnafSplash show={false} label="Loading..." />);
    const splash = container.firstElementChild as HTMLElement;
    expect(splash.hasAttribute("data-hidden")).toBe(true);
    expect(splash.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("img", { name: /GNAF/ })).toBeNull();
  });

  it("works without a label, and takes extra classes for its stacking", () => {
    const { container } = render(<GnafSplash show className="z-30" />);
    expect(screen.queryByRole("status")).toBeNull();
    expect((container.firstElementChild as HTMLElement).className).toBe("gnaf-splash z-30");
  });

  it("finds the logo under the base path on GitHub Pages: a plain <img> is not prefixed by Next", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/my-body-is-a-tempo");
    vi.resetModules();
    const { default: Splash } = await import("@/components/GnafSplash");
    render(<Splash show />);
    expect(screen.getByRole("img", { name: /GNAF/ }).getAttribute("src")).toBe("/my-body-is-a-tempo/gnaf-logo.svg");
  });

  it("points at a logo that is in public/", () => {
    const file = join(process.cwd(), "public", "gnaf-logo.svg");
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("<svg");
  });
});
