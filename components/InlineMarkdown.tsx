import type { ReactNode } from "react";
import Markdown from "react-markdown";
import rehypeExternalLinks from "rehype-external-links";

const INLINE = ["p", "strong", "em", "code", "a"];

/**
 * One line of markdown (bold, italic, code, links) without the wrapping paragraph: what the portfolio writes in its
 * highlights, shown in the Career Log and the shop. Links open in a new tab, and raw HTML is dropped.
 */
export default function InlineMarkdown({ children }: { children: string }) {
  return (
    <Markdown
      skipHtml
      allowedElements={INLINE}
      unwrapDisallowed
      rehypePlugins={[[rehypeExternalLinks, { target: "_blank", rel: ["noreferrer"] }]]}
      components={{
        p: ({ children: content }: { children?: ReactNode }) => <>{content}</>,
        a: ({ href, children: content, ...rest }) => (
          <a href={href} {...rest} className="rg-link">
            {content}
          </a>
        ),
        code: ({ children: content }) => <code className="rg-code">{content}</code>,
      }}
    >
      {children}
    </Markdown>
  );
}
