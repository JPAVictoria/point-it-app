/**
 * Number formats modelled on a spreadsheet's Format menu. A field's value is a
 * plain number such as "1000.12"; the format decides how it prints.
 *
 *   number           1,000.12
 *   percent          10.12%        (the value is a fraction: 0.1012)
 *   scientific       1.00E+03
 *   accounting       $ 1,000.12    negatives: $ (1,000.12)
 *   financial        1,000.12      negatives: (1,000.12)
 *   currency         $1,000.12     negatives: -$1,000.12
 *   currencyRounded  $1,000
 *   php              PHP 1,000.12   (the PDF fonts have no ₱, so it's spelled out)
 *   usd              $1,000.12
 */

export type NumberFormatKind =
  | "number"
  | "percent"
  | "scientific"
  | "accounting"
  | "financial"
  | "currency"
  | "currencyRounded"
  | "php"
  | "usd";

export interface NumberFormat {
  kind: NumberFormatKind;
  /** Digits after the decimal point; 2 unless set (0 for currencyRounded). */
  decimals?: number;
  /** Currency symbol for accounting, currency and currencyRounded; "$" unless set. */
  symbol?: string;
}

export const NUMBER_FORMAT_KINDS: NumberFormatKind[] = [
  "number",
  "percent",
  "scientific",
  "accounting",
  "financial",
  "currency",
  "currencyRounded",
  "php",
  "usd",
];

/** Kinds whose symbol the user can change. */
export const KINDS_WITH_SYMBOL: NumberFormatKind[] = ["accounting", "currency", "currencyRounded"];

export const MAX_DECIMALS = 10;
export const DEFAULT_SYMBOL = "$";

export const NUMBER_FORMAT_LABELS: Record<NumberFormatKind, string> = {
  number: "Number",
  percent: "Percent",
  scientific: "Scientific",
  accounting: "Accounting",
  financial: "Financial",
  currency: "Currency",
  currencyRounded: "Currency rounded",
  php: "Philippine Peso",
  usd: "US Dollar",
};

/** Reads a typed number: "1,000.12", "$1,000.12", "₱ 5" and "(1,000.12)" (negative) all work. */
export function parseNumber(raw: string): number | null {
  let text = raw.trim();
  if (text === "") return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/PHP|USD/gi, "").replace(/[,\s$₱€£¥]/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

function symbolFor(format: NumberFormat): string {
  if (format.kind === "php") return "PHP ";
  if (format.kind === "usd") return "$";
  return format.symbol ?? DEFAULT_SYMBOL;
}

function decimalsFor(format: NumberFormat): number {
  const fallback = format.kind === "currencyRounded" ? 0 : 2;
  const d = format.decimals ?? fallback;
  return Math.min(MAX_DECIMALS, Math.max(0, Math.round(d)));
}

/** Absolute value with thousands separators, e.g. "1,000.12". */
function grouped(abs: number, decimals: number): string {
  return abs.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Formats `raw` with `format`, or returns null when `raw` isn't a number. */
export function formatNumber(raw: string, format: NumberFormat): string | null {
  const parsed = parseNumber(raw);
  if (parsed === null) return null;
  const decimals = decimalsFor(format);
  const symbol = symbolFor(format);
  const value = format.kind === "percent" ? parsed * 100 : parsed;

  if (format.kind === "scientific") {
    const [mantissa, exponent] = value.toExponential(decimals).split("e");
    return `${mantissa}E${exponent[0]}${exponent.slice(1).padStart(2, "0")}`;
  }

  const digits = grouped(Math.abs(value), decimals);
  // A value that rounds to zero is not negative.
  const negative = value < 0 && /[1-9]/.test(digits);

  switch (format.kind) {
    case "number":
      return `${negative ? "-" : ""}${digits}`;
    case "percent":
      return `${negative ? "-" : ""}${digits}%`;
    case "accounting":
      return negative ? `${symbol} (${digits})` : `${symbol} ${digits}`;
    case "financial":
      return negative ? `(${digits})` : digits;
    default: // currency, currencyRounded, php, usd
      return `${negative ? "-" : ""}${symbol}${digits}`;
  }
}
