import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadResumeGameStrings } from "@/lib/content";
import { hasLocale } from "@/lib/i18n";
import { REPO_URL } from "@/lib/site";

// The privacy policy the Play Store listing links to (docs/GOOGLE_PLAY.md). It describes what the code does: if the
// game ever sends anything anywhere, this page, the Credits screen's line and Play's Data safety form change with it.

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = loadResumeGameStrings(lang);
  return { title: `${t.privacy_title} · ${t.title}`, alternates: { canonical: `${lang}/privacy/` } };
}

export default async function PrivacyPage({ params }: PageProps<"/[lang]/privacy">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = loadResumeGameStrings(lang);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-6 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] leading-relaxed">
      <h1 className="text-2xl font-bold">{t.privacy_title}</h1>
      <p>{t.privacy_intro}</p>
      <p>{t.privacy_device}</p>
      <p>{t.privacy_web}</p>
      <p>{t.privacy_links}</p>
      <p>
        <a href={`${REPO_URL}/issues`} className="underline">
          {t.privacy_contact}
        </a>
      </p>
      <p className="text-sm opacity-70">{t.privacy_updated}</p>
      <p>
        <Link href={`/${lang}/`} className="underline">
          {t.privacy_play}
        </Link>
      </p>
    </main>
  );
}
