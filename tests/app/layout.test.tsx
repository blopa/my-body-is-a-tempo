import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/fonts", () => ({ fontVariables: "font-vars" }));

import Layout, { dynamicParams, generateStaticParams, metadata, viewport } from "@/app/[lang]/layout";
import { CSS_IMAGES, cssImageVar } from "@/lib/asset-base";

const props = (lang: string) => ({ params: Promise.resolve({ lang }), children: <p>child</p> }) as never;

describe("[lang] root layout", () => {
  it("builds one page per language and nothing else", () => {
    expect(generateStaticParams()).toEqual([{ lang: "en" }, { lang: "pt-br" }]);
    expect(dynamicParams).toBe(false);
  });

  it("sets the html language, the fonts and the content", async () => {
    const en = renderToStaticMarkup(await Layout(props("en")));
    expect(en).toContain('<html lang="en" class="font-vars"');
    expect(en).toContain("<p>child</p>");
    expect(renderToStaticMarkup(await Layout(props("pt-br")))).toContain('<html lang="pt-BR"');
  });

  it("sets every picture of the stylesheet on <html>, so the panels are there before any JavaScript", async () => {
    const html = renderToStaticMarkup(await Layout(props("en")));
    for (const file of CSS_IMAGES) expect(html, file).toContain(`${cssImageVar(file)}:url(&quot;/assets/${file}&quot;)`);
  });

  it("rejects an unknown language", async () => {
    await expect(Layout(props("xx"))).rejects.toThrow();
  });

  it("has no analytics, cookie banner or site chrome: it is only the game", async () => {
    const html = renderToStaticMarkup(await Layout(props("en")));
    expect(html).not.toMatch(/googletagmanager|<header|<footer|cookie/i);
  });

  it("resolves its metadata against where the game is published, and colors the browser bar like the game", () => {
    expect(String(metadata.metadataBase)).toBe("https://blopa.github.io/my-body-is-a-tempo/");
    expect(viewport.themeColor).toBe("#131b1b");
  });

  it("draws over the whole screen of a phone, behind its camera hole or notch too", () => {
    expect(viewport.viewportFit).toBe("cover");
  });
});
