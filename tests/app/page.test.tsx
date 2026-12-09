import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ResumeGamePage, { generateMetadata } from "@/app/[lang]/page";
import { fixtureDir } from "../lib/fixture";

// The app pulls in Phaser and the audio; the page only has to hand it the right words and content.
vi.mock("@/components/ResumeGameApp", () => ({
  default: ({ t, content, lang }: { t: { title: string }; content: { entries: { title: string }[] }; lang: string }) => (
    <div data-testid="app" data-lang={lang}>
      {t.title}|{content.entries.map((e) => e.title).join(",")}
    </div>
  ),
}));

const props = (lang: string) => ({ params: Promise.resolve({ lang }) }) as never;

afterEach(() => vi.unstubAllEnvs());

describe("/[lang]", () => {
  it("renders the game window with the Career Log in the page's language", async () => {
    vi.stubEnv("GAME_DIR", fixtureDir());
    const pt = renderToStaticMarkup(await ResumeGamePage(props("pt-br")));
    expect(pt).toContain('data-lang="pt-br"');
    expect(pt).toContain("Anos de Acme,O prêmio");
    expect(renderToStaticMarkup(await ResumeGamePage(props("en")))).toContain("Acme years,The award");
  });

  it("has a single h1 for screen readers, and fills the window", async () => {
    vi.stubEnv("GAME_DIR", fixtureDir());
    const html = renderToStaticMarkup(await ResumeGamePage(props("en")));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('<h1 class="sr-only">My Body Is a Tempo</h1>');
    expect(html).toContain("fixed inset-0");
  });

  it("has hreflang links and can be found in search results", async () => {
    const metadata = await generateMetadata(props("en"));
    expect(metadata.title).toBe("My Body Is a Tempo");
    expect(metadata.alternates?.canonical).toBe("en/");
    expect(metadata.alternates?.languages).toMatchObject({ en: "en/", "pt-BR": "pt-br/", "x-default": "en/" });
    // The game is public now: nothing keeps it out of search results.
    expect(metadata.robots).toBeUndefined();
  });

  it("rejects unknown languages", async () => {
    await expect(ResumeGamePage(props("xx"))).rejects.toThrow();
    await expect(generateMetadata(props("xx"))).rejects.toThrow();
  });
});

describe("what the server renders", () => {
  // Phaser touches `window` when it is imported. Only the dynamic import in ResumeGameApp may reach it: any other
  // component importing the Phaser folder would crash the page on the server (it did, once, through a constant).
  it("no component imports the Phaser files at module level", () => {
    const dir = path.join(process.cwd(), "components");
    for (const file of readdirSync(dir)) {
      const source = readFileSync(path.join(dir, file), "utf8");
      const staticImports = source.split("\n").filter((line) => /^import .*lib\/phaser\//.test(line));
      expect(staticImports, file).toEqual([]);
    }
    expect(readFileSync(path.join(dir, "ResumeGameApp.tsx"), "utf8")).toContain('import("@/lib/phaser/createGame")');
  });

  it("the plain modules the components use do not import Phaser", () => {
    for (const file of ["asset-base.ts", "format.ts", "events.ts", "session.ts", "content.ts"]) {
      expect(readFileSync(path.join(process.cwd(), "lib", file), "utf8"), file).not.toMatch(/from "phaser"/);
    }
  });
});
