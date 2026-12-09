import { afterEach, describe, expect, it, vi } from "vitest";
import { CSS_IMAGES, cssImageVar, cssImageVars } from "@/lib/asset-base";
import { withBase } from "@/lib/base-path";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("withBase", () => {
  it("puts the base path in front of a root-absolute path, and leaves it alone without one", () => {
    expect(withBase("/gnaf-logo.svg", "/my-body-is-a-tempo")).toBe("/my-body-is-a-tempo/gnaf-logo.svg");
    expect(withBase("/gnaf-logo.svg", "")).toBe("/gnaf-logo.svg");
  });

  it("reads NEXT_PUBLIC_BASE_PATH, which next.config.ts also hands to Next", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/my-body-is-a-tempo");
    vi.resetModules();
    expect((await import("@/lib/base-path")).BASE_PATH).toBe("/my-body-is-a-tempo");
    expect((await import("@/lib/asset-base")).ASSET_BASE).toBe("/my-body-is-a-tempo/assets");
  });

  it("is empty when nothing is set: a local build and an app are served from the root", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "");
    vi.resetModules();
    expect((await import("@/lib/base-path")).BASE_PATH).toBe("");
    expect((await import("@/lib/asset-base")).ASSET_BASE).toBe("/assets");
  });
});

describe("the stylesheet's pictures", () => {
  it("get a custom property named after the file", () => {
    expect(cssImageVar("ui/panel.png")).toBe("--img-ui-panel");
    expect(cssImageVar("items/coin.png")).toBe("--img-items-coin");
  });

  it("are full urls under the base, one property for each picture", () => {
    const vars = cssImageVars("/my-body-is-a-tempo/assets");
    expect(Object.keys(vars)).toHaveLength(CSS_IMAGES.length);
    expect(vars["--img-ui-button-hover"]).toBe('url("/my-body-is-a-tempo/assets/ui/button-hover.png")');
  });
});
