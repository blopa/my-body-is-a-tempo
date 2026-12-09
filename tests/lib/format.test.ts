import { describe, expect, it } from "vitest";
import { fmt } from "@/lib/format";

describe("fmt", () => {
  it("fills every hole, in any order, and the same hole twice", () => {
    expect(fmt("{found} of {total}", { found: 3, total: 48 })).toBe("3 of 48");
    expect(fmt("{b}{a}{b}", { a: "x", b: "y" })).toBe("yxy");
  });

  it("leaves a missing value empty and a text without holes alone", () => {
    expect(fmt("a {nope} b", {})).toBe("a  b");
    expect(fmt("plain", { a: 1 })).toBe("plain");
  });
});
