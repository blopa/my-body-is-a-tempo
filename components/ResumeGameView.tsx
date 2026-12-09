import type { Locale } from "@/lib/i18n";
import type { ResumeGameContent, ResumeGameStrings } from "@/lib/content";
import ResumeGameApp from "./ResumeGameApp";

/**
 * /{lang}/: the game fills the window. `t` are its own words (content/i18n) and `content`
 * the tracks, enemies and the Career Log in this language (lib/content.ts).
 */
export default function ResumeGameView({ t, content, locale }: { t: ResumeGameStrings; content: ResumeGameContent; locale: Locale }) {
  return (
    <div className="fixed inset-0">
      <h1 className="sr-only">{t.title}</h1>
      <ResumeGameApp lang={locale} t={t} content={content} />
    </div>
  );
}
