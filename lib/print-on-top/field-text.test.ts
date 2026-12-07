import { describe, expect, it } from "vitest";
import { createTextField } from "./factory";
import {
  displayText,
  fillTemplate,
  hasPlaceholders,
  resolveFieldText,
  sampleValues,
  wrapByChars,
} from "./field-text";

function field(name: string, sampleValue: string, extra: Partial<ReturnType<typeof createTextField>> = {}) {
  return { ...createTextField(0, 0), name, sampleValue, ...extra };
}

describe("templates", () => {
  it("fills placeholders and leaves unknown ones as typed", () => {
    expect(fillTemplate("PO Number: ${poNumber}", { poNumber: "PO-1" })).toBe("PO Number: PO-1");
    expect(fillTemplate("TIN: ${ tin }", { tin: "123" })).toBe("TIN: 123");
    expect(fillTemplate("A ${missing} B", {})).toBe("A ${missing} B");
    expect(fillTemplate("${a}-${a}", { a: "x" })).toBe("x-x");
  });

  it("detects placeholders", () => {
    expect(hasPlaceholders("TIN: ${tinNumber}")).toBe(true);
    expect(hasPlaceholders("plain $5 {text}")).toBe(false);
  });

  it("previews a template from other fields' samples", () => {
    const fields = [field("poNumber", "PO-77"), field("poLine", "PO Number: ${poNumber}")];
    const samples = sampleValues(fields);
    expect(samples).toEqual({ poNumber: "PO-77" });
    expect(resolveFieldText(fields[1], samples)).toBe("PO Number: PO-77");
  });

  it("shows an unresolved placeholder literally in the preview", () => {
    const f = field("tinLine", "TIN: ${tinNumber}");
    expect(displayText(f, sampleValues([f]))).toBe("TIN: ${tinNumber}");
  });

  it("lets real data for the field's own key win", () => {
    const f = field("poLine", "PO Number: ${poNumber}");
    expect(resolveFieldText(f, { poLine: "custom" })).toBe("custom");
  });
});

describe("date fields", () => {
  it("formats the sample, and formats supplied ISO dates", () => {
    const f = field("issued", "2026-12-07", { dateFormat: "MMMM/DD/YY" });
    expect(resolveFieldText(f, sampleValues([f]))).toBe("December/07/26");
    expect(resolveFieldText(f, { issued: "2027-01-02" })).toBe("January/02/27");
  });

  it("falls back to the raw value when it isn't an ISO date", () => {
    const f = field("issued", "soon", { dateFormat: "MM/DD/YYYY" });
    expect(resolveFieldText(f, sampleValues([f]))).toBe("soon");
  });

  it("can be used inside another field's template", () => {
    const fields = [
      field("issued", "2026-12-07", { dateFormat: "MM/DD/YYYY" }),
      field("dateLine", "Date: ${issued}"),
    ];
    expect(resolveFieldText(fields[1], sampleValues(fields))).toBe("Date: 12/07/2026");
  });
});

describe("wrapByChars", () => {
  it("wraps at word boundaries within the limit", () => {
    expect(wrapByChars("A. SINGER COMPOUND SAN ISIDRO TAYTAY RIZAL", 30)).toEqual([
      "A. SINGER COMPOUND SAN ISIDRO",
      "TAYTAY RIZAL",
    ]);
    expect(wrapByChars("aaa bbb ccc", 7)).toEqual(["aaa bbb", "ccc"]);
  });

  it("allows a line of exactly the limit", () => {
    expect(wrapByChars("aaa bbb", 7)).toEqual(["aaa bbb"]);
  });

  it("splits a single word longer than the limit", () => {
    expect(wrapByChars("abcdefghij kl", 4)).toEqual(["abcd", "efgh", "ij", "kl"]);
  });

  it("leaves the text on one line without a limit", () => {
    expect(wrapByChars("one two three")).toEqual(["one two three"]);
    expect(wrapByChars("one two three", 0)).toEqual(["one two three"]);
  });

  it("handles empty text", () => {
    expect(wrapByChars("", 10)).toEqual([""]);
  });
});
