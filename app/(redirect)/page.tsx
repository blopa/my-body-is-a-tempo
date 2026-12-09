import type { Metadata } from "next";
import { BASE_PATH } from "@/lib/base-path";

export const metadata: Metadata = {
  title: "My Body Is a Tempo",
  robots: { index: false },
};

/** The script that sends `/` to the player's language: Portuguese for a Portuguese browser, English for everything else. */
export const redirectScript = (base: string) =>
  `(function(){var l=/^pt/i.test(navigator.language||"")?"pt-br":"en";location.replace(${JSON.stringify(base)}+"/"+l+"/")})();`;

// Static export has no server redirects, so `/` picks the language in the browser. A page of its own, outside
// [lang]: the script is only ever rendered into this page's HTML, never created on the client.
export default function RootRedirect() {
  return (
    <>
      <noscript>
        <meta httpEquiv="refresh" content={`0; url=${BASE_PATH}/en/`} />
      </noscript>
      <script dangerouslySetInnerHTML={{ __html: redirectScript(BASE_PATH) }} />
      {/* Plain anchors on purpose: this page has no router context to fall back on. */}
      <p style={{ padding: "2rem" }}>
        <a href={`${BASE_PATH}/en/`}>English</a> · <a href={`${BASE_PATH}/pt-br/`}>Português</a>
      </p>
    </>
  );
}
