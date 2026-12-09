import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import InlineMarkdown from "@/components/InlineMarkdown";

describe("InlineMarkdown", () => {
  it("renders bold, italic and code without a wrapping paragraph", () => {
    const { container } = render(<InlineMarkdown>{"Moved **pages** to *Next.js* with `jiti`."}</InlineMarkdown>);
    expect(container.querySelector("p")).toBeNull();
    expect(container.querySelector("strong")?.textContent).toBe("pages");
    expect(container.querySelector("em")?.textContent).toBe("Next.js");
    expect(container.querySelector("code")).toHaveClass("rg-code");
    expect(container.textContent).toBe("Moved pages to Next.js with jiti.");
  });

  it("opens links in a new tab, drawn like the game's other links", () => {
    const { container } = render(<InlineMarkdown>{"See [Musclog](https://musclog.app)."}</InlineMarkdown>);
    const link = container.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("https://musclog.app");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noreferrer");
    expect(link).toHaveClass("rg-link");
  });

  it("drops raw HTML tags, so nothing the portfolio contains can become an element", () => {
    const { container } = render(<InlineMarkdown>{"Hello <script>alert(1)</script><b>there</b> <img src=x onerror=alert(1)>"}</InlineMarkdown>);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toMatch(/<(script|b|img)\b/);
  });

  it("turns headings and lists into plain words", () => {
    const { container } = render(<InlineMarkdown>{"# Title"}</InlineMarkdown>);
    expect(container.querySelector("h1")).toBeNull();
    expect(container.textContent).toBe("Title");
  });
});
