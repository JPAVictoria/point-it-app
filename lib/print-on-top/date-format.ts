/**
 * Date formatting for date fields. Patterns use the familiar tokens:
 *
 *   YYYY 2026   YY 26
 *   MMMM December   MMM Dec   MM 12   M 12 (no padding)
 *   DD 07   D 7
 *   dddd Monday   ddd Mon
 *   [text] is copied as-is
 *
 * Anything else (slashes, dashes, commas, spaces) is copied as typed.
 * Dates are plain calendar dates ("YYYY-MM-DD"), so no time zone can shift them.
 */

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const DEFAULT_DATE_FORMAT = "MM/DD/YYYY";

export const DATE_FORMAT_PRESETS: string[] = [
  "MM/DD/YYYY",
  "DD/MM/YYYY",
  "YYYY-MM-DD",
  "MM/DD/YY",
  "MMMM/DD/YY",
  "MMMM D, YYYY",
  "MMM D, YYYY",
  "DD MMM YYYY",
  "dddd, MMMM D, YYYY",
];

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TOKENS = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd/g;

interface DateParts {
  year: number;
  month: number; // 1–12
  day: number;
}

export function isIsoDate(value: string): boolean {
  return parseIsoDate(value) !== null;
}

function parseIsoDate(value: string): DateParts | null {
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  // Rejects things like 2026-02-31 that Date would roll over.
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Today's date in the browser's time zone as "YYYY-MM-DD". */
export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Formats an ISO date with `pattern`, or returns null when `iso` isn't a valid "YYYY-MM-DD" date. */
export function formatDate(iso: string, pattern: string): string | null {
  const parts = parseIsoDate(iso);
  if (!parts) return null;
  const { year, month, day } = parts;
  const weekday = WEEKDAY_NAMES[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  const pad = (n: number) => String(n).padStart(2, "0");

  return pattern.replace(TOKENS, (token, escaped: string | undefined) => {
    if (escaped !== undefined) return escaped;
    switch (token) {
      case "YYYY":
        return String(year);
      case "YY":
        return pad(year % 100);
      case "MMMM":
        return MONTH_NAMES[month - 1];
      case "MMM":
        return MONTH_NAMES[month - 1].slice(0, 3);
      case "MM":
        return pad(month);
      case "M":
        return String(month);
      case "DD":
        return pad(day);
      case "D":
        return String(day);
      case "dddd":
        return weekday;
      default:
        return weekday.slice(0, 3); // "ddd"
    }
  });
}
