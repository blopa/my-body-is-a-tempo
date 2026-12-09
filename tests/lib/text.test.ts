import { describe, expect, it } from "vitest";
import { fill, isText, localize } from "@/lib/text";

describe("fill", () => {
  it("fills the holes, numbers included, as many times as they appear", () => {
    expect(fill("Got {item} ×{count}", { item: "Herb", count: 3 })).toBe("Got Herb ×3");
    expect(fill("{a} and {a}", { a: "x" })).toBe("x and x");
  });

  it("leaves a hole with no value as it is, and text with no holes alone", () => {
    expect(fill("Hi {name}", {})).toBe("Hi {name}");
    expect(fill("Hi", { name: "x" })).toBe("Hi");
  });

  it("does not interpret the values", () => {
    expect(fill("{a}", { a: "$& {b}" })).toBe("$& {b}");
  });
});

describe("localize and isText", () => {
  it("picks the language, and checks both are there", () => {
    expect(localize({ en: "a", "pt-br": "b" }, "pt-br")).toBe("b");
    expect(isText({ en: "a", "pt-br": "b" })).toBe(true);
    expect(isText({ en: "a" })).toBe(false);
  });
});
