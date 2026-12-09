import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyPage, { generateMetadata } from "@/app/[lang]/privacy/page";
import { loadResumeGameStrings } from "@/lib/content";
import { locales } from "@/lib/i18n";

const props = (lang: string) => ({ params: Promise.resolve({ lang }) }) as never;

describe("/[lang]/privacy", () => {
  it.each(locales)("says in %s what is collected, where progress is kept and how to ask", async (lang) => {
    const t = loadResumeGameStrings(lang);
    const html = renderToStaticMarkup(await PrivacyPage(props(lang))).replaceAll("&#x27;", "'");
    for (const text of [t.privacy_title, t.privacy_intro, t.privacy_device, t.privacy_web, t.privacy_links, t.privacy_updated]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('href="https://github.com/blopa/my-body-is-a-tempo/issues"');
    expect(html).toContain(`href="/${lang}`);
  });

  it("has its own title and address", async () => {
    const metadata = await generateMetadata(props("en"));
    expect(metadata.title).toBe("Privacy policy · My Body Is a Tempo");
    expect(metadata.alternates?.canonical).toBe("en/privacy/");
  });

  it("rejects unknown languages", async () => {
    await expect(PrivacyPage(props("xx"))).rejects.toThrow();
    await expect(generateMetadata(props("xx"))).rejects.toThrow();
  });
});
