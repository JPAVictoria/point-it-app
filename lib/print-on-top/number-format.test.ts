import { describe, expect, it } from "vitest";
import { formatNumber, NumberFormat, NUMBER_FORMAT_KINDS, parseNumber } from "./number-format";

const fmt = (raw: string, format: NumberFormat) => formatNumber(raw, format);

describe("formatNumber", () => {
  it("formats each kind like the spreadsheet menu", () => {
    expect(fmt("1000.12", { kind: "number" })).toBe("1,000.12");
    expect(fmt("0.1012", { kind: "percent" })).toBe("10.12%");
    expect(fmt("1000.12", { kind: "scientific" })).toBe("1.00E+03");
    expect(fmt("1000.12", { kind: "accounting" })).toBe("$ 1,000.12");
    expect(fmt("-1000.12", { kind: "accounting" })).toBe("$ (1,000.12)");
    expect(fmt("1000.12", { kind: "financial" })).toBe("1,000.12");
    expect(fmt("-1000.12", { kind: "financial" })).toBe("(1,000.12)");
    expect(fmt("1000.12", { kind: "currency" })).toBe("$1,000.12");
    expect(fmt("-1000.12", { kind: "currency" })).toBe("-$1,000.12");
    expect(fmt("1000.12", { kind: "currencyRounded" })).toBe("$1,000");
    expect(fmt("1000.12", { kind: "php" })).toBe("PHP 1,000.12");
    expect(fmt("1000.12", { kind: "usd" })).toBe("$1,000.12");
  });

  it("applies decimals and a custom symbol", () => {
    expect(fmt("1000", { kind: "number", decimals: 0 })).toBe("1,000");
    expect(fmt("1000.126", { kind: "number", decimals: 1 })).toBe("1,000.1");
    expect(fmt("600", { kind: "currency", symbol: "€" })).toBe("€600.00");
    expect(fmt("0.5", { kind: "percent", decimals: 0 })).toBe("50%");
    expect(fmt("12345.678", { kind: "scientific", decimals: 1 })).toBe("1.2E+04");
    expect(fmt("0.00123", { kind: "scientific" })).toBe("1.23E-03");
  });

  it("keeps php and usd symbols fixed", () => {
    expect(fmt("5", { kind: "php", symbol: "$" })).toBe("PHP 5.00");
  });

  it("never prints a negative zero", () => {
    expect(fmt("-0.001", { kind: "number" })).toBe("0.00");
    expect(fmt("-0.001", { kind: "financial" })).toBe("0.00");
  });

  it("returns null for text that isn't a number, so the raw value can be shown", () => {
    expect(fmt("hello", { kind: "number" })).toBeNull();
    expect(fmt("", { kind: "number" })).toBeNull();
    expect(fmt("1.2.3", { kind: "number" })).toBeNull();
  });

  it("every kind formats a plain number", () => {
    for (const kind of NUMBER_FORMAT_KINDS) expect(fmt("1234.5", { kind })).toBeTruthy();
  });
});

describe("parseNumber", () => {
  it("reads separators, symbols and parentheses", () => {
    expect(parseNumber("1,000.12")).toBe(1000.12);
    expect(parseNumber("$ 1,000.12")).toBe(1000.12);
    expect(parseNumber("₱5")).toBe(5);
    expect(parseNumber("PHP 1,000.12")).toBe(1000.12);
    expect(parseNumber("(1,000.12)")).toBe(-1000.12);
    expect(parseNumber("-5")).toBe(-5);
    expect(parseNumber(".5")).toBe(0.5);
  });
});
