/**
 * Core data model for the Print-on-Top layout editor.
 *
 * Coordinate contract: all positions are stored in PDF points (1/72 inch),
 * using a TOP-LEFT origin. A field's (x, y) is the top-left corner of its
 * text em-box at `fontSize` — NOT the pdf-lib baseline. Converting to
 * pdf-lib's bottom-left baseline origin happens only at render time, see
 * `coordinates.ts`.
 */

import type { NumberFormat } from "./number-format";

export type LengthUnit = "pt" | "in" | "cm" | "mm";

export type TextAlignment = "left" | "center" | "right";

export type StandardFontFamily =
  | "Helvetica"
  | "Helvetica-Bold"
  | "Helvetica-Oblique"
  | "Helvetica-BoldOblique"
  | "Times-Roman"
  | "Times-Bold"
  | "Times-Italic"
  | "Times-BoldItalic"
  | "Courier"
  | "Courier-Bold"
  | "Courier-Oblique"
  | "Courier-BoldOblique";

export interface PageSize {
  /** Page width in PDF points. */
  widthPt: number;
  /** Page height in PDF points. */
  heightPt: number;
  /** Unit the user last edited dimensions in; purely a UI preference. */
  displayUnit: LengthUnit;
  orientation: "portrait" | "landscape";
}

/**
 * Settings for fields that repeat down the page, like the lines of an order.
 * Every field in a group carries the same copy; the editor keeps them in sync.
 * A field's own x / y describe the first row.
 */
export interface FieldGroup {
  /** Identifies the group and the rows of data it takes, e.g. "orderItems". */
  key: string;
  /** Fixed distance in points from one row to the next, matching the form's ruled lines. */
  rowSpacing: number;
  /** Rows per page; more rows continue on another page. Unset means no limit. */
  maxRows?: number;
  /** Rows shown in the editor and the PDF preview, for demo only; never exported. */
  previewRows: number;
}

export interface FieldFollow {
  /** Key of the repeating group (FieldGroup.key) this field follows. */
  key: string;
  /** How many rows the group had when the field was positioned. */
  baseRows: number;
}

export interface TextField {
  id: string;
  /** Machine identifier used to bind to real order data later, e.g. "customerName". */
  name: string;
  /** Human label shown in the editor UI. */
  label: string;
  /** Sample value used for on-canvas and PDF preview. */
  sampleValue: string;
  /** Top-left X in PDF points. */
  x: number;
  /** Top-left Y in PDF points (top-left origin). */
  y: number;
  fontSize: number;
  fontFamily: StandardFontFamily;
  alignment: TextAlignment;
  /** Optional max width in points; text is clipped/wrapped to this width if set. */
  maxWidth?: number;
  /** Optional max height in points, enabling line wrapping within the box. */
  maxHeight?: number;
  /** Optional max characters per line; longer text continues on the next line. */
  maxChars?: number;
  /**
   * Optional fixed distance in points between the baselines of wrapped lines,
   * to land each line on a pre-printed rule. Unset uses the font's natural line height.
   */
  lineSpacing?: number;
  enabled: boolean;
  /**
   * Present on date fields: a pattern like "MM/DD/YYYY" or "MMMM/DD/YY" (see
   * `date-format.ts`). `sampleValue` then holds an ISO date, "YYYY-MM-DD".
   */
  dateFormat?: string;
  /**
   * Set on number fields: how the value prints (number, percent, currency, …;
   * see `number-format.ts`). `sampleValue` then holds a plain number like "1000.12".
   * A field has a date format or a number format, not both.
   */
  numberFormat?: NumberFormat;
  /**
   * Optional template the value is printed inside, e.g. "OS#: ${orderSlipNumber}".
   * `${key}` is replaced by the field with that data key; a field's own key
   * stands for its own value (`sampleValue`, or the real data at render time).
   */
  template?: string;
  /**
   * Fields sharing a `linkId` are grouped in the editor, like Canva: selecting
   * one selects them all and they move together. Editor-only, never exported.
   * (Unrelated to `group`, which repeats a field down the page.)
   */
  linkId?: string;
  /** Set when the field repeats down the page as part of a group. */
  group?: FieldGroup;
  /**
   * Set when the field sits below a repeating group (remarks, totals) and must
   * move with it. `y` is where the field sits when the group has `baseRows`
   * rows; each extra row pushes it down by the group's row spacing, and each
   * missing row pulls it up. It prints once, on the group's last page.
   */
  follow?: FieldFollow;
}

export interface BackgroundImage {
  /**
   * Object path of the uploaded reference image in the Supabase Storage
   * bucket (`{layoutId}/{uuid}.{ext}`). Never included in the rendered PDF.
   * The editor displays it through a signed URL or a local object URL.
   */
  storagePath: string;
  /** Path of the ~600 px JPEG copy shown on the Compilation page. */
  thumbnailPath: string;
  /** Natural pixel dimensions of the uploaded image. */
  naturalWidthPx: number;
  naturalHeightPx: number;
  /**
   * How the image is displayed inside the page viewport when its aspect
   * ratio doesn't match the configured page size. "contain" (default)
   * keeps proportions and letterboxes; "stretch" fills the page exactly,
   * distorting the image, and should only be chosen deliberately.
   */
  fitMode: "contain" | "stretch";
  /**
   * Manually adjusted placement (move/resize in the editor), in points with
   * a top-left origin. When set it overrides `fitMode`; it may extend past
   * the page edges, in which case the image is clipped to the page.
   */
  frame?: ImageFrame;
  /** When true the image can't be adjusted, replaced or removed until it's unlocked. */
  locked?: boolean;
}

export interface ImageFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutConfig {
  id: string;
  name: string;
  /** Free-text name typed by whoever created the layout; not verified (the app has no logins). */
  authorName: string | null;
  page: PageSize;
  background: BackgroundImage | null;
  fields: TextField[];
  /** Incremented on every save; autosave sends it back to detect edits made elsewhere. */
  version: number;
  updatedAt: string;
}

/** The parts of a layout the editor saves. */
export type LayoutContent = Pick<LayoutConfig, "name" | "page" | "fields" | "background">;

/** A layout as listed on the Compilation page. */
export interface LayoutSummary extends LayoutConfig {
  createdAt: string;
  /** Short-lived signed URL of the thumbnail, or null when the layout has no image. */
  thumbnailUrl: string | null;
}

/** Values keyed by TextField.name, used to fill a layout for rendering. */
export type LayoutValues = Record<string, string>;

/** One set of values per row, keyed by FieldGroup.key, used to fill repeating fields. */
export type GroupRows = Record<string, LayoutValues[]>;

/** One entry of the JSON export: a field's data key, text and its pdf-lib drawText position. */
export interface FieldPosition {
  /** The field's data key (TextField.name), used to bind real data to this position. */
  dataKey: string;
  /** The field's value. When `template` is present this is the bare value (e.g. "559709"), not the printed text. */
  text: string;
  x: number;
  y: number;
  /** Date fields only: the pattern the text was formatted with. */
  dateFormat?: string;
  /** Number fields only: the format the text was printed with. `decimals` defaults to 2 (0 for currencyRounded), `symbol` to "$". */
  numberFormat?: NumberFormat;
  /**
   * Fields that follow a repeating group only: `y` is the position with `baseRows`
   * rows. With R rows on the group's last page the field goes at
   * `y − (R − baseRows) × rowSpacing` (bottom-left origin), once, on that page.
   */
  follow?: { groupKey: string; rowSpacing: number; baseRows: number };
  /** Repeating fields only: the group's key, row spacing and rows per page (no demo settings). */
  group?: { key: string; rowSpacing: number; maxRows?: number };
  /** Only when set on the field: the max characters per line the text wraps at. */
  maxChars?: number;
  /** Only when set on the field: points between the baselines of wrapped lines; otherwise the font's natural line height. */
  lineSpacing?: number;
  /** Only when the field has one: the template the value must be printed inside, e.g. "OS#: ${orderSlipNumber}". */
  template?: string;
}
