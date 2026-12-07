import { describe, expect, it } from "vitest";
import { DATE_FORMAT_PRESETS, formatDate, isIsoDate } from "./date-format";

describe("formatDate", () => {
  it("formats the common patterns", () => {
    expect(formatDate("2026-12-07", "MM/DD/YYYY")).toBe("12/07/2026");
    expect(formatDate("2026-12-07", "MMMM/DD/YY")).toBe("December/07/26");
    expect(formatDate("2026-12-07", "DD/MM/YYYY")).toBe("07/12/2026");
    expect(formatDate("2026-12-07", "MMM D, YYYY")).toBe("Dec 7, 2026");
    expect(formatDate("2026-12-07", "dddd, MMMM D, YYYY")).toBe("Monday, December 7, 2026");
    expect(formatDate("2026-01-05", "M/D/YY")).toBe("1/5/26");
  });

  it("copies [bracketed] text and unknown characters as typed", () => {
    expect(formatDate("2026-12-07", "[Date:] YYYY.MM.DD")).toBe("Date: 2026.12.07");
  });

  it("returns null for anything that isn't a real calendar date", () => {
    expect(formatDate("12/07/2026", "YYYY")).toBeNull();
    expect(formatDate("2026-02-31", "YYYY")).toBeNull();
    expect(formatDate("", "YYYY")).toBeNull();
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
  });

  it("every preset produces output", () => {
    for (const preset of DATE_FORMAT_PRESETS) expect(formatDate("2026-12-07", preset)).toBeTruthy();
  });
});
