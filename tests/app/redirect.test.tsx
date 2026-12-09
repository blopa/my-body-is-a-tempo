import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/fonts", () => ({ fontVariables: "font-vars" }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const load = async (base: string) => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", base);
  vi.resetModules();
  return import("@/app/(redirect)/page");
};

/** Runs the script as a browser would, with this language and page, and says where it sent the player. */
const whereTo = (script: string, language: string) => {
  const replace = vi.fn();
  new Function("navigator", "location", script)({ language }, { replace });
  return replace.mock.calls[0]?.[0];
};

describe("/ (the language redirect)", () => {
  it("sends a Portuguese browser to /pt-br/ and everyone else to /en/", async () => {
    const { redirectScript } = await load("");
    expect(whereTo(redirectScript(""), "pt-BR")).toBe("/pt-br/");
    expect(whereTo(redirectScript(""), "pt")).toBe("/pt-br/");
    expect(whereTo(redirectScript(""), "en-US")).toBe("/en/");
    expect(whereTo(redirectScript(""), "nl-NL")).toBe("/en/");
  });

  it("stays under the base path on GitHub Pages", async () => {
    const { redirectScript } = await load("/my-body-is-a-tempo");
    expect(whereTo(redirectScript("/my-body-is-a-tempo"), "pt-BR")).toBe("/my-body-is-a-tempo/pt-br/");
    expect(whereTo(redirectScript("/my-body-is-a-tempo"), "en")).toBe("/my-body-is-a-tempo/en/");
  });

  it("has a refresh and two plain links for visitors without JavaScript, all under the base path", async () => {
    const { default: Page } = await load("/my-body-is-a-tempo");
    const html = renderToStaticMarkup(<Page />);
    expect(html).toContain('content="0; url=/my-body-is-a-tempo/en/"');
    expect(html).toContain('href="/my-body-is-a-tempo/en/"');
    expect(html).toContain('href="/my-body-is-a-tempo/pt-br/"');
    expect(html).toContain("location.replace");
  });

  it("is out of search results, and has its own root layout", async () => {
    const { metadata } = await load("");
    expect(metadata.robots).toEqual({ index: false });
    const { default: Layout } = await import("@/app/(redirect)/layout");
    const html = renderToStaticMarkup(await Layout({ children: <p>child</p> } as never));
    expect(html).toContain('<html lang="en" class="font-vars">');
    expect(html).toContain("<p>child</p>");
  });
});
