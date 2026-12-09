import { describe, expect, it } from "vitest";
import { Report, isRecord } from "@/lib/schema";

describe("isRecord", () => {
  it("is true for plain objects only", () => {
    expect(isRecord({})).toBe(true);
    for (const value of [null, undefined, [], "x", 3]) expect(isRecord(value)).toBe(false);
  });
});

describe("Report", () => {
  it("writes every problem as file: where: message, and knows when nothing new went wrong", () => {
    const report = new Report("credits.json");
    const mark = report.errors.length;
    expect(report.cleanSince(mark)).toBe(true);
    report.error('credit "Pack"', "needs a name");
    expect(report.errors).toEqual(['credits.json: credit "Pack": needs a name']);
    expect(report.cleanSince(mark)).toBe(false);
    expect(report.cleanSince(report.errors.length)).toBe(true);
  });
});
