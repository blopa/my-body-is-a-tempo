import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ResumeGameView from "@/components/ResumeGameView";
import { loadResumeGameContent, loadResumeGameStrings } from "@/lib/content";
import { hasLocale, hreflang, locales } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = loadResumeGameStrings(lang);
  return {
    title: t.title,
    description: t.description,
    keywords: t.keywords.split(", "),
    alternates: {
      canonical: `${lang}/`,
      languages: { ...Object.fromEntries(locales.map((l) => [hreflang[l], `${l}/`])), "x-default": "en/" },
    },
    openGraph: { title: t.title, description: t.description, type: "website", locale: hreflang[lang].replace("-", "_") },
  };
}

export default async function ResumeGamePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return <ResumeGameView t={loadResumeGameStrings(lang)} content={loadResumeGameContent(lang)} locale={lang} />;
}
