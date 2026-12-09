import { describe, expect, it } from "vitest";
import { locales } from "@/lib/i18n";
import { BLOG_URL, REPO_URL, SITE_URL, blogUrl, portfolioUrl } from "@/lib/site";

describe("site urls", () => {
  it("send the player back to the blog's page in their own language", () => {
    expect(blogUrl("en")).toBe("https://pablo.gg/en/");
    expect(blogUrl("pt-br")).toBe("https://pablo.gg/pt-br/");
    expect(portfolioUrl("en")).toBe("https://pablo.gg/en/portfolio/");
    expect(portfolioUrl("pt-br")).toBe("https://pablo.gg/pt-br/portfolio/");
  });

  it("are absolute: the game is on another origin than the blog", () => {
    for (const locale of locales) {
      expect(blogUrl(locale).startsWith(`${BLOG_URL}/`)).toBe(true);
      expect(portfolioUrl(locale).startsWith(`${BLOG_URL}/`)).toBe(true);
    }
  });

  it("know where the game and its code live", () => {
    expect(SITE_URL).toBe("https://blopa.github.io/my-body-is-a-tempo/");
    expect(REPO_URL).toBe("https://github.com/blopa/my-body-is-a-tempo");
  });
});
