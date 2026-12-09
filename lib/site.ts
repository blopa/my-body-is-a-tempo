import type { Locale } from "./i18n";

/** Where the game is published (GitHub Pages). Only used for metadata: the app itself works from any base path. */
export const SITE_URL = "https://blopa.github.io/my-body-is-a-tempo/";
export const REPO_URL = "https://github.com/blopa/my-body-is-a-tempo";

/** The blog the game is part of. Its portfolio API is the source of the Career Log (scripts/fetch-portfolio.mjs). */
export const BLOG_URL = "https://pablo.gg";

/** The blog's home in a language: where "Back to the blog" goes. */
export const blogUrl = (lang: Locale) => `${BLOG_URL}/${lang}/`;

/** The portfolio page the Career Log is drawn from. */
export const portfolioUrl = (lang: Locale) => `${BLOG_URL}/${lang}/portfolio/`;
