import { formatDate } from "./date-format";
import { LayoutValues, TextField } from "./types";

/** `${dataKey}` placeholders in a field's template, e.g. "OS#: ${orderSlipNumber}". */
const PLACEHOLDER = /\$\{\s*([\w.-]+)\s*\}/g;

/** Replaces each `${key}` with `values[key]`; placeholders with no value are left as typed. */
export function fillTemplate(template: string, values: LayoutValues): string {
  return template.replace(PLACEHOLDER, (whole, key: string) => values[key] ?? whole);
}

/** A date field's value as formatted text; falls back to the raw value if it isn't a valid date. */
function dateText(field: TextField, value: string): string {
  return field.dateFormat ? (formatDate(value, field.dateFormat) ?? value) : value;
}

/**
 * The text a field prints. Its value is whatever was supplied for its own data
 * key, or else its sample text, formatted if it's a date field. If the field has
 * a template, the value is then put into it: `${orderSlipNumber}` is this field's
 * value, and `${otherKey}` is another field's.
 */
export function resolveFieldText(field: TextField, values: LayoutValues = {}): string {
  const value = dateText(field, values[field.name] ?? field.sampleValue);
  return field.template ? fillTemplate(field.template, { ...values, [field.name]: value }) : value;
}

/** Every field's value (formatted for date fields) keyed by data key, for previewing and for filling templates. */
export function sampleValues(fields: TextField[]): LayoutValues {
  const values: LayoutValues = {};
  for (const field of fields) values[field.name] = dateText(field, field.sampleValue);
  return values;
}

/** `values` with the supplied values of date fields formatted, so templates that use them print the formatted date. */
export function withFormattedDates(fields: TextField[], values: LayoutValues): LayoutValues {
  const result = { ...values };
  for (const field of fields) {
    const supplied = values[field.name];
    if (field.dateFormat && supplied !== undefined) result[field.name] = dateText(field, supplied);
  }
  return result;
}

/**
 * Breaks `text` into lines of at most `maxChars` characters, at word
 * boundaries; a single word longer than the limit is split. With no limit
 * (undefined or below 1) the text stays on one line.
 */
export function wrapByChars(text: string, maxChars?: number): string[] {
  const limit = maxChars === undefined ? 0 : Math.floor(maxChars);
  if (limit < 1) return [text];
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let current = "";
  for (let word of words) {
    if (current && current.length + 1 + word.length <= limit) {
      current += ` ${word}`;
      continue;
    }
    if (current) lines.push(current);
    while (word.length > limit) {
      lines.push(word.slice(0, limit));
      word = word.slice(limit);
    }
    current = word;
  }
  lines.push(current);
  return lines;
}

/** What the editor shows for a field: its resolved text, or its label when empty. */
export function displayText(field: TextField, samples: LayoutValues): string {
  return resolveFieldText(field, samples) || field.label;
}
