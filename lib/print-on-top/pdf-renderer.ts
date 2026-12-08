import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { FieldPosition, GroupRows, LayoutConfig, LayoutValues, StandardFontFamily, TextField } from "./types";
import { followOffset, groupOf, groupPageCount, rowsOnLastPage } from "./follow";
import { formatFieldValue, previewText, resolveFieldText, sampleValues, withFormattedDates, wrapByChars } from "./field-text";
import { fieldToDrawParams } from "./coordinates";

const STANDARD_FONT_MAP: Record<StandardFontFamily, StandardFonts> = {
  Helvetica: StandardFonts.Helvetica,
  "Helvetica-Bold": StandardFonts.HelveticaBold,
  "Helvetica-Oblique": StandardFonts.HelveticaOblique,
  "Helvetica-BoldOblique": StandardFonts.HelveticaBoldOblique,
  "Times-Roman": StandardFonts.TimesRoman,
  "Times-Bold": StandardFonts.TimesRomanBold,
  "Times-Italic": StandardFonts.TimesRomanItalic,
  "Times-BoldItalic": StandardFonts.TimesRomanBoldItalic,
  Courier: StandardFonts.Courier,
  "Courier-Bold": StandardFonts.CourierBold,
  "Courier-Oblique": StandardFonts.CourierOblique,
  "Courier-BoldOblique": StandardFonts.CourierBoldOblique,
};

export const STANDARD_FONT_FAMILIES = Object.keys(
  STANDARD_FONT_MAP
) as StandardFontFamily[];

/** Wraps `text` into lines no wider than `maxWidth` at the given font/size. */
function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let current = words[0];

  for (const word of words.slice(1)) {
    const candidate = `${current} ${word}`;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines;
}

/**
 * The standard PDF fonts only cover Latin-1 characters; pdf-lib throws on
 * anything else (₱, emoji, …). Swap those for "?" so a preview never fails.
 */
function encodable(font: PDFFont, text: string): string {
  const supported = new Set(font.getCharacterSet());
  return [...text].map((ch) => (supported.has(ch.codePointAt(0) ?? -1) ? ch : "?")).join("");
}

function drawField(
  page: PDFPage,
  font: PDFFont,
  pageHeightPt: number,
  field: LayoutConfig["fields"][number],
  value: string
) {
  if (!field.enabled || value === "") return;
  value = encodable(font, value);

  // Break at the character limit first, then keep each line within the width if one is set.
  const byChars = wrapByChars(value, field.maxChars);
  const maxWidth = field.maxWidth;
  const lines = maxWidth ? byChars.flatMap((line) => wrapText(line, font, field.fontSize, maxWidth)) : byChars;

  const lineHeight = field.lineSpacing ?? font.heightAtSize(field.fontSize, { descender: true });
  const maxLines = field.maxHeight
    ? Math.max(1, Math.floor(field.maxHeight / lineHeight))
    : lines.length;

  lines.slice(0, maxLines).forEach((line, index) => {
    const lineY = field.y + index * lineHeight;
    const { x, y } = fieldToDrawParams(
      line,
      field.x,
      lineY,
      field.fontSize,
      field.alignment,
      pageHeightPt,
      font,
      field.maxWidth
    );
    page.drawText(line, {
      x,
      y,
      size: field.fontSize,
      font,
      color: rgb(0, 0, 0),
      maxWidth: field.maxWidth,
    });
  });
}

/** Returns a loader that embeds each standard font into `pdfDoc` at most once. */
function createFontLoader(pdfDoc: PDFDocument) {
  const fontCache = new Map<StandardFontFamily, PDFFont>();
  return async function getFont(family: StandardFontFamily): Promise<PDFFont> {
    const cached = fontCache.get(family);
    if (cached) return cached;
    const font = await pdfDoc.embedFont(STANDARD_FONT_MAP[family]);
    fontCache.set(family, font);
    return font;
  };
}

/**
 * How many pages the layout needs: one, plus continuation pages whenever a
 * repeating group has more rows than its `maxRows`.
 */
export function countPages(fields: TextField[], rows: GroupRows): number {
  let pages = 1;
  for (const field of fields) {
    const group = field.group;
    if (!group?.maxRows) continue;
    pages = Math.max(pages, Math.ceil((rows[group.key]?.length ?? 0) / group.maxRows));
  }
  return pages;
}

/**
 * Renders a layout filled with `values` into a PDF using pdf-lib. This is
 * the single rendering path shared by the editor's live preview and (in the
 * future) the real print-on-top document generators — both must call this
 * function so preview and final output can never drift apart.
 *
 * Repeating fields (those with a `group`) take their data from `rows[group.key]`,
 * one entry per row, and step down by the group's row spacing. When a group has
 * more rows than its `maxRows`, the form is printed again on a continuation page
 * (every other field repeats there) and the group carries on from its first row.
 *
 * The background reference image is intentionally never drawn here.
 *
 * `preview` is for the editor: each field prints its own sample even when
 * another field has the same data key.
 */
export async function renderLayoutToPdf(
  layout: LayoutConfig,
  values: LayoutValues,
  rows: GroupRows = {},
  preview = false
): Promise<Uint8Array> {
  const textOf = preview ? previewText : resolveFieldText;
  const pdfDoc = await PDFDocument.create();
  const getFont = createFontLoader(pdfDoc);
  const pageCount = countPages(layout.fields, rows);
  const baseValues = withFormattedDates(layout.fields, values);

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const page = pdfDoc.addPage([layout.page.widthPt, layout.page.heightPt]);

    for (const field of layout.fields) {
      const font = await getFont(field.fontFamily);
      const group = field.group;
      if (!group) {
        const followed = field.follow ? groupOf(layout.fields, field.follow.key) : undefined;
        if (!field.follow || !followed) {
          drawField(page, font, layout.page.heightPt, field, textOf(field, baseValues));
          continue;
        }
        // Remarks and totals under a repeating group: printed once, on the group's last page, below its last row.
        const total = rows[field.follow.key]?.length ?? 0;
        if (pageIndex !== groupPageCount(total, followed.maxRows) - 1) continue;
        const offset = followOffset(field, followed, rowsOnLastPage(total, followed.maxRows));
        drawField(page, font, layout.page.heightPt, { ...field, y: field.y + offset }, textOf(field, baseValues));
        continue;
      }

      const groupRows = rows[group.key] ?? [];
      const rowsPerPage = group.maxRows ?? Math.max(groupRows.length, 1);
      const first = pageIndex * rowsPerPage;
      for (let row = first; row < Math.min(groupRows.length, first + rowsPerPage); row += 1) {
        const rowField = { ...field, y: field.y + (row - first) * group.rowSpacing };
        drawField(page, font, layout.page.heightPt, rowField, textOf(field, { ...baseValues, ...withFormattedDates(layout.fields, groupRows[row]) }));
      }
    }
  }

  return pdfDoc.save();
}

/**
 * Rows for the editor's demo: each group repeats its fields' sample text
 * `previewRows` times.
 */
export function previewRows(fields: TextField[]): GroupRows {
  const rows: GroupRows = {};
  for (const field of fields) {
    if (field.group && !rows[field.group.key]) {
      rows[field.group.key] = Array.from({ length: field.group.previewRows }, () => ({}));
    }
  }
  return rows;
}

/** Convenience helper for the editor's "Preview" action: renders with each field's own sample value. */
export function renderLayoutPreview(layout: LayoutConfig): Promise<Uint8Array> {
  return renderLayoutToPdf(layout, sampleValues(layout.fields), previewRows(layout.fields), true);
}

function roundTo2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Resolves each enabled field to its text and the exact (x, y) passed to
 * pdf-lib's `page.drawText` for its first line: PDF points, bottom-left
 * origin, baseline y, alignment applied. This is what JSON export emits so
 * positions can be pasted straight into a print-on-top template.
 */
export async function computeFieldPositions(layout: LayoutConfig): Promise<FieldPosition[]> {
  const pdfDoc = await PDFDocument.create();
  const getFont = createFontLoader(pdfDoc);
  const positions: FieldPosition[] = [];
  const samples = sampleValues(layout.fields);

  for (const field of layout.fields) {
    if (!field.enabled) continue;
    const font = await getFont(field.fontFamily);
    const printed = previewText(field, samples) || field.label;
    // With a template, `text` stays the bare value so the template is clearly separate in the export.
    const text = field.template ? formatFieldValue(field, field.sampleValue) : printed;
    const { x, y } = fieldToDrawParams(
      encodable(font, wrapByChars(printed, field.maxChars)[0]),
      field.x,
      field.y,
      field.fontSize,
      field.alignment,
      layout.page.heightPt,
      font,
      field.maxWidth
    );
    const position: FieldPosition = { dataKey: field.name, text, x: roundTo2(x), y: roundTo2(y) };
    if (field.group) {
      const { key, rowSpacing, maxRows } = field.group;
      position.group = maxRows ? { key, rowSpacing, maxRows } : { key, rowSpacing };
    }
    const followed = field.follow ? groupOf(layout.fields, field.follow.key) : undefined;
    if (field.follow && followed) {
      position.follow = { groupKey: field.follow.key, rowSpacing: followed.rowSpacing, baseRows: field.follow.baseRows };
    }
    if (field.maxChars) position.maxChars = field.maxChars;
    if (field.lineSpacing) position.lineSpacing = field.lineSpacing;
    if (field.dateFormat) position.dateFormat = field.dateFormat;
    else if (field.numberFormat) position.numberFormat = field.numberFormat;
    if (field.template) position.template = field.template;
    positions.push(position);
  }

  return positions;
}
