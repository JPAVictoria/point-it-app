import { formatDate } from "./date-format";
import { LayoutValues, TextField } from "./types";

/** `${dataKey}` placeholders in a field's text, e.g. "PO Number: ${poNumber}". */
const PLACEHOLDER = /\$\{\s*([\w.-]+)\s*\}/g;

export function hasPlaceholders(text: string): boolean {
  return new RegExp(PLACEHOLDER.source).test(text);
}

/** Replaces each `${key}` with `values[key]`; placeholders with no value are left as typed. */
export function fillTemplate(template: string, values: LayoutValues): string {
  return template.replace(PLACEHOLDER, (whole, key: string) => values[key] ?? whole);
}

/** A date field's sample as formatted text; falls back to the raw sample if it isn't a valid date. */
function dateText(field: TextField, value: string): string {
  return field.dateFormat ? (formatDate(value, field.dateFormat) ?? value) : value;
}

/**
 * The text a field shows. A value supplied for the field's own data key wins;
 * otherwise the sample is used — formatted for date fields, and with
 * `${dataKey}` placeholders filled from `values` for text fields.
 */
export function resolveFieldText(field: TextField, values: LayoutValues = {}): string {
  const provided = values[field.name];
  if (provided !== undefined) return dateText(field, provided);
  if (field.dateFormat) return dateText(field, field.sampleValue);
  return fillTemplate(field.sampleValue, values);
}

/**
 * Sample values keyed by data key, for previewing. Fields whose text is a
 * template are left out, so they're expanded from the other fields' samples.
 */
export function sampleValues(fields: TextField[]): LayoutValues {
  const values: LayoutValues = {};
  for (const field of fields) {
    if (hasPlaceholders(field.sampleValue) && !field.dateFormat) continue;
    values[field.name] = dateText(field, field.sampleValue);
  }
  return values;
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
