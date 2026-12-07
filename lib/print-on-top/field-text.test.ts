import { describe, expect, it } from "vitest";
import { createTextField } from "./factory";
import {
  displayText,
  fillTemplate,
  resolveFieldText,
  sampleValues,
  withFormattedDates,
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

  it("puts the field's own value into its template", () => {
    const f = field("orderSlipNumber", "559709", { template: "OS#: ${orderSlipNumber}" });
    expect(f.sampleValue).toBe("559709");
    expect(resolveFieldText(f, sampleValues([f]))).toBe("OS#: 559709");
  });

  it("uses real data for the field's own key, and other fields' values by their keys", () => {
    const fields = [
      field("poNumber", "PO-77"),
      field("poLine", "unused", { template: "PO ${poNumber} / ${poLine}" }),
    ];
    expect(resolveFieldText(fields[1], { ...sampleValues(fields), poLine: "A1" })).toBe("PO PO-77 / A1");
    expect(resolveFieldText(fields[1], sampleValues(fields))).toBe("PO PO-77 / unused");
  });

  it("shows an unresolved placeholder literally", () => {
    const f = field("tinLine", "123", { template: "TIN: ${tinNumber}" });
    expect(displayText(f, sampleValues([f]))).toBe("TIN: ${tinNumber}");
  });

  it("no longer treats placeholders typed into the text as a template", () => {
    const f = field("x", "OS# ${559709}");
    expect(resolveFieldText(f, sampleValues([f]))).toBe("OS# ${559709}");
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

  it("formats the date before it goes into a template", () => {
    const f = field("issued", "2026-12-07", { dateFormat: "MM/DD/YYYY", template: "Date: ${issued}" });
    expect(resolveFieldText(f, sampleValues([f]))).toBe("Date: 12/07/2026");
  });

  it("withFormattedDates formats supplied dates so other fields' templates print them formatted", () => {
    const fields = [field("issued", "2026-12-07", { dateFormat: "MM/DD/YYYY" })];
    expect(withFormattedDates(fields, { issued: "2027-01-02", other: "x" })).toEqual({
      issued: "01/02/2027",
      other: "x",
    });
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

describe("createFieldGroup", () => {
  it("picks an unused key and a spacing that fits the font", async () => {
    const { createFieldGroup } = await import("./factory");
    expect(createFieldGroup([], 12)).toEqual({ key: "rows", rowSpacing: 22, previewRows: 3 });
    expect(createFieldGroup(["rows", "rows2"], 12).key).toBe("rows3");
    expect(createFieldGroup([], 4).rowSpacing).toBe(10);
  });
});
