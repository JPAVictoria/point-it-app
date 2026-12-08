import { FieldPosition } from "./types";

export interface InstructionOptions {
  /**
   * Name of the data object that keys without a dot are read from, e.g. "order".
   * Defaults to "data". Keys with a dot, like "order.orderItems", carry their own path.
   */
  dataName?: string;
}

/**
 * A reference implementation of the max-characters wrap, included in the
 * instructions. Kept as plain JavaScript text; a test runs it against the
 * editor's own wrapping so the two can't drift apart.
 */
export const WRAP_SKETCH =
  "function wrap(text, max) { const lines = []; let line = \"\"; " +
  "for (let word of text.split(/\\s+/).filter(Boolean)) { " +
  "if (line && line.length + 1 + word.length <= max) { line += \" \" + word; continue; } " +
  "if (line) lines.push(line); " +
  "while (word.length > max) { lines.push(word.slice(0, max)); word = word.slice(max); } " +
  "line = word; } lines.push(line); return lines; }";

const KIND_RULES: Record<string, string> = {
  number: 'number: "1,000.12"; negative "-1,000.12".',
  percent: 'percent: multiply the value by 100 and add "%": 0.1012 prints "10.12%".',
  scientific:
    'scientific: "1.00E+03": the mantissa has "decimals" digits, the exponent has a sign and at least 2 digits.',
  accounting: 'accounting: "<symbol> 1,000.12"; negative "<symbol> (1,000.12)". The symbol is "symbol", default "$".',
  financial: 'financial: "1,000.12"; negative "(1,000.12)"; no symbol.',
  currency: 'currency: "<symbol>1,000.12"; negative "-<symbol>1,000.12". The symbol is "symbol", default "$".',
  currencyRounded: 'currencyRounded: "<symbol>1,000" (0 decimals unless "decimals" is set); symbol default "$".',
  php: 'php: "PHP 1,000.12"; negative "-PHP 1,000.12".',
  usd: 'usd: "$1,000.12"; negative "-$1,000.12".',
};

/**
 * How to refer to a group's rows. A key written as a path ("order.orderItems")
 * is used as written; a plain key ("orderItems") hangs off the data object.
 */
function rowsRef(key: string, data: string): string {
  return key.includes(".") ? key : `${data}.${key}`;
}

function quote(values: string[]): string {
  return values.map((v) => `"${v}"`).join(", ");
}

/**
 * Plain-English instructions for whoever (or whatever) draws the real
 * document from the exported fields. Only the features this layout uses are
 * described, so a layout with no repeating rows says nothing about `.map`.
 */
export function buildInstructions(positions: FieldPosition[], options: InstructionOptions = {}): string[] {
  const data = options.dataName?.trim() || "data";
  const lines: string[] = [];

  const dated = positions.filter((p) => p.dateFormat);
  const numbered = positions.filter((p) => p.numberFormat);
  const templated = positions.filter((p) => p.template);
  const wrapped = positions.filter((p) => p.maxChars);
  const spaced = positions.filter((p) => p.lineSpacing);
  const grouped = positions.filter((p) => p.group);
  const followers = positions.filter((p) => p.follow);
  const dotted = positions.find((p) => p.dataKey.includes("."));

  lines.push(
    'These instructions explain how to turn the entries in "fields" into text drawn on a PDF page with pdf-lib. Follow them exactly.'
  );
  lines.push(
    "For each field, call page.drawText with the entry's x and y exactly as given: they are PDF points with a bottom-left origin, and y is the baseline of the field's first line. Do not convert or recompute them. Use the font and size from the template you are filling."
  );
  lines.push(
    `Read each field's value from ${data}[dataKey]. "text" is only a sample value: use it only when the data has no value for that key.`
  );
  lines.push(
    `A key that contains a dot is a path that carries its own object: read it as written, without the "${data}" prefix. A key without a dot is read from "${data}".` +
      (dotted ? ` For example the dataKey "${dotted.dataKey}" is read as ${dotted.dataKey}.` : "")
  );

  const steps = ["get the value"];
  if (dated.length || numbered.length) steps.push("apply dateFormat or numberFormat");
  if (templated.length) steps.push("apply template");
  if (wrapped.length) steps.push("wrap by maxChars");
  steps.push("draw");
  lines.push(`For each field do these steps in this order: ${steps.join(" → ")}.`);

  if (dated.length) {
    lines.push(
      'dateFormat: the value is an ISO date ("YYYY-MM-DD"). Print it with the pattern: YYYY = 4-digit year, YY = 2-digit year, MMMM = full month name, MMM = 3-letter month, MM = 2-digit month, M = month number, DD = 2-digit day, D = day number, dddd = full weekday name, ddd = 3-letter weekday, [text] = copy text as is. Any other character is copied as is. Example: 2026-12-07 with "MMMM/DD/YY" prints "December/07/26". If the value is not a valid date, print it unchanged.'
    );
  }

  if (numbered.length) {
    lines.push(
      'numberFormat: the value is a plain number such as 1000.12. "kind" says how to print it, with thousands separators. "decimals" is the number of digits after the decimal point (default 2). If the value is not a number, print it unchanged.'
    );
    const kinds = [...new Set(numbered.map((p) => p.numberFormat?.kind).filter((k): k is NonNullable<typeof k> => !!k))];
    for (const kind of kinds) lines.push(`numberFormat kind ${KIND_RULES[kind]}`);
  }

  if (templated.length) {
    const example = templated[0];
    lines.push(
      `template: "text" is only the bare value. Print the template instead, replacing each \${key} with the value for that key. \${${example.dataKey}} is this field's own value (already formatted); any other key is read the same way as a dataKey. Leave a \${key} that has no value unchanged. Example: value "${example.text}" with template "${example.template}" prints "${example.template?.replace("${" + example.dataKey + "}", example.text)}".`
    );
  }

  if (wrapped.length) {
    lines.push(
      `maxChars: after the format and template, wrap the printed text into lines of at most maxChars characters, breaking only at spaces. A word that does not fit on the current line moves whole to the next line. Never cut a word and never use slice or substring on the whole text. Only a single word that is longer than maxChars is split into pieces of maxChars. Reference implementation: ${WRAP_SKETCH}`
    );
  }
  if (wrapped.length || spaced.length) {
    lines.push(
      "Multi-line text: every line uses the same x. Draw line i (the first line is 0) at y - i * step, where step is the field's lineSpacing when it has one, otherwise font.heightAtSize(fontSize, { descender: true })."
    );
  }

  const groupKeys = [...new Set(grouped.map((p) => p.group?.key).filter((k): k is string => !!k))];
  for (const key of groupKeys) {
    const members = grouped.filter((p) => p.group?.key === key);
    const { rowSpacing, maxRows } = members[0].group!;
    const rows = rowsRef(key, data);
    lines.push(
      `Repeating rows "${key}": ${rows} is an array with one object per row. The fields whose group.key is "${key}" (${quote(members.map((m) => m.dataKey))}) are the columns, and their x and y are for row 0. Use ${rows}.map((row, i) => ...): for each of those fields draw row[dataKey] at (x, y - i * ${rowSpacing}). The row spacing is ${rowSpacing} points.`
    );
    lines.push(
      maxRows
        ? `Rows per page for "${key}": at most ${maxRows}. Draw rows 0 to ${maxRows - 1} on the first page. Put the next ${maxRows} rows on a new page, with the group starting again at the top (use i % ${maxRows} for the offset), and so on. Draw every field that has no "group" and no "follow" again on each new page.`
        : `"${key}" has no row limit: draw all of its rows on one page.`
    );
  }

  const followKeys = [...new Set(followers.map((p) => p.follow?.groupKey).filter((k): k is string => !!k))];
  for (const key of followKeys) {
    const members = followers.filter((p) => p.follow?.groupKey === key);
    const maxRows = grouped.find((p) => p.group?.key === key)?.group?.maxRows;
    const rows = rowsRef(key, data);
    const last = maxRows ? `(${rows}.length % ${maxRows}) or ${maxRows} if that is 0` : `${rows}.length`;
    lines.push(
      `Fields below the rows "${key}" (${quote(members.map((m) => m.dataKey))}) have a follow object. They print once, on the last page only. Let R = ${last}, and at least 1. Draw each at y - (R - baseRows) * rowSpacing, using its own follow.baseRows and follow.rowSpacing. They move down when there are more rows than baseRows and up when there are fewer.`
    );
  }

  lines.push(
    'The standard PDF fonts cannot draw characters outside Latin-1 (for example "₱" or emoji) and pdf-lib throws on them: replace such characters with "?" before drawing.'
  );

  return lines;
}
