import {
  BackgroundImage,
  FieldFollow,
  FieldGroup,
  ImageFrame,
  LayoutContent,
  LengthUnit,
  PageSize,
  StandardFontFamily,
  TextAlignment,
  TextField,
} from "./types";

/**
 * Validates data arriving at the server from the browser. Server Functions
 * are reachable by direct POST, so nothing from the client is trusted: every
 * value is checked for type and range, and unknown keys are dropped.
 */

import { MAX_DECIMALS, NUMBER_FORMAT_KINDS, NumberFormat } from "./number-format";

export class LayoutValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LayoutValidationError";
  }
}

export const MAX_NAME_LENGTH = 80;
export const MAX_AUTHOR_NAME_LENGTH = 60;
export const MAX_FIELDS = 300;
const MAX_TEXT_LENGTH = 2000;
const MAX_DATE_FORMAT_LENGTH = 50;
const MAX_PREVIEW_ROWS = 50;
const DEFAULT_PREVIEW_ROWS = 3;
/** Generous upper bound for any length in points (~70 in). */
const MAX_PT = 5000;

const UNITS: LengthUnit[] = ["pt", "in", "cm", "mm"];
const ALIGNMENTS: TextAlignment[] = ["left", "center", "right"];
const FONTS: StandardFontFamily[] = [
  "Helvetica",
  "Helvetica-Bold",
  "Helvetica-Oblique",
  "Helvetica-BoldOblique",
  "Times-Roman",
  "Times-Bold",
  "Times-Italic",
  "Times-BoldItalic",
  "Courier",
  "Courier-Bold",
  "Courier-Oblique",
  "Courier-BoldOblique",
];

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID_RE = new RegExp(`^${UUID}$`, "i");

function fail(path: string, problem: string): never {
  throw new LayoutValidationError(`${path} ${problem}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path, "must be an object");
  return value as Record<string, unknown>;
}

function num(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(path, "must be a number");
  if (value < min || value > max) fail(path, `must be between ${min} and ${max}`);
  return value;
}

function str(value: unknown, path: string, maxLength: number): string {
  if (typeof value !== "string") fail(path, "must be a string");
  if (value.length > maxLength) fail(path, `must be at most ${maxLength} characters`);
  return value;
}

function optionalInt(value: unknown, path: string, min: number, max: number): number | undefined {
  const n = optionalNum(value, path, min, max);
  if (n !== undefined && !Number.isInteger(n)) fail(path, "must be a whole number");
  return n;
}

function optionalStr(value: unknown, path: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return str(value, path, maxLength);
}

function oneOf<T extends string>(value: unknown, path: string, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) fail(path, `must be one of ${allowed.join(", ")}`);
  return value as T;
}

function optionalNum(value: unknown, path: string, min: number, max: number): number | undefined {
  return value === undefined || value === null ? undefined : num(value, path, min, max);
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function parseLayoutId(value: unknown): string {
  if (!isUuid(value)) throw new LayoutValidationError("Layout id is invalid.");
  return value;
}

export function parseLayoutName(value: unknown): string {
  const name = str(value, "Layout name", MAX_NAME_LENGTH).trim();
  if (!name) fail("Layout name", "can't be empty");
  return name;
}

/** Trims, and turns blank into null. */
export function parseAuthorName(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const name = str(value, "Author name", MAX_AUTHOR_NAME_LENGTH).trim();
  return name || null;
}

export function parsePage(value: unknown): PageSize {
  const v = record(value, "page");
  return {
    widthPt: num(v.widthPt, "page.widthPt", 1, MAX_PT),
    heightPt: num(v.heightPt, "page.heightPt", 1, MAX_PT),
    displayUnit: oneOf(v.displayUnit, "page.displayUnit", UNITS),
    orientation: oneOf(v.orientation, "page.orientation", ["portrait", "landscape"] as const),
  };
}

function parseGroup(value: unknown, path: string): FieldGroup | undefined {
  if (value === undefined || value === null) return undefined;
  const v = record(value, path);
  const key = str(v.key, `${path}.key`, 100).trim();
  if (!key) fail(`${path}.key`, "can't be empty");
  return {
    key,
    rowSpacing: num(v.rowSpacing, `${path}.rowSpacing`, 1, MAX_PT),
    maxRows: optionalInt(v.maxRows, `${path}.maxRows`, 1, 1000),
    previewRows: optionalInt(v.previewRows, `${path}.previewRows`, 1, MAX_PREVIEW_ROWS) ?? DEFAULT_PREVIEW_ROWS,
  };
}

function parseNumberFormat(value: unknown, path: string): NumberFormat | undefined {
  if (value === undefined || value === null) return undefined;
  const v = record(value, path);
  return {
    kind: oneOf(v.kind, `${path}.kind`, NUMBER_FORMAT_KINDS),
    decimals: optionalInt(v.decimals, `${path}.decimals`, 0, MAX_DECIMALS),
    symbol: optionalStr(v.symbol, `${path}.symbol`, 5),
  };
}

function parseFollow(value: unknown, path: string): FieldFollow | undefined {
  if (value === undefined || value === null) return undefined;
  const v = record(value, path);
  const key = str(v.key, `${path}.key`, 100).trim();
  if (!key) fail(`${path}.key`, "can't be empty");
  const baseRows = optionalInt(v.baseRows, `${path}.baseRows`, 1, 1000);
  if (baseRows === undefined) fail(`${path}.baseRows`, "must be a number");
  return { key, baseRows };
}

function parseField(value: unknown, index: number): TextField {
  const path = `fields[${index}]`;
  const v = record(value, path);
  if (typeof v.enabled !== "boolean") fail(`${path}.enabled`, "must be true or false");
  return {
    id: str(v.id, `${path}.id`, 100),
    name: str(v.name, `${path}.name`, 200),
    label: str(v.label, `${path}.label`, 200),
    sampleValue: str(v.sampleValue, `${path}.sampleValue`, MAX_TEXT_LENGTH),
    x: num(v.x, `${path}.x`, -MAX_PT, MAX_PT),
    y: num(v.y, `${path}.y`, -MAX_PT, MAX_PT),
    fontSize: num(v.fontSize, `${path}.fontSize`, 1, 500),
    fontFamily: oneOf(v.fontFamily, `${path}.fontFamily`, FONTS),
    alignment: oneOf(v.alignment, `${path}.alignment`, ALIGNMENTS),
    maxWidth: optionalNum(v.maxWidth, `${path}.maxWidth`, 0, MAX_PT),
    maxHeight: optionalNum(v.maxHeight, `${path}.maxHeight`, 0, MAX_PT),
    lineSpacing: optionalNum(v.lineSpacing, `${path}.lineSpacing`, 1, MAX_PT),
    maxChars: optionalInt(v.maxChars, `${path}.maxChars`, 1, 1000),
    enabled: v.enabled,
    dateFormat: optionalStr(v.dateFormat, `${path}.dateFormat`, MAX_DATE_FORMAT_LENGTH),
    linkId: optionalStr(v.linkId, `${path}.linkId`, 100),
    template: optionalStr(v.template, `${path}.template`, MAX_TEXT_LENGTH),
    numberFormat: parseNumberFormat(v.numberFormat, `${path}.numberFormat`),
    group: parseGroup(v.group, `${path}.group`),
    follow: parseFollow(v.follow, `${path}.follow`),
  };
}

export function parseFields(value: unknown): TextField[] {
  if (!Array.isArray(value)) fail("fields", "must be a list");
  if (value.length > MAX_FIELDS) fail("fields", `can have at most ${MAX_FIELDS} entries`);
  return value.map(parseField);
}

function parseFrame(value: unknown): ImageFrame {
  const v = record(value, "background.frame");
  return {
    x: num(v.x, "background.frame.x", -MAX_PT, MAX_PT),
    y: num(v.y, "background.frame.y", -MAX_PT, MAX_PT),
    width: num(v.width, "background.frame.width", 1, MAX_PT * 2),
    height: num(v.height, "background.frame.height", 1, MAX_PT * 2),
  };
}

/** Object paths a layout may reference: only files inside its own folder, with the names the server issues. */
export function imagePathPattern(layoutId: string): RegExp {
  return new RegExp(`^${layoutId}/${UUID}\\.(png|jpg)$`, "i");
}

export function thumbnailPathPattern(layoutId: string): RegExp {
  return new RegExp(`^${layoutId}/${UUID}\\.thumb\\.jpg$`, "i");
}

export function parseBackground(value: unknown, layoutId: string): BackgroundImage | null {
  if (value === null || value === undefined) return null;
  const v = record(value, "background");
  const storagePath = str(v.storagePath, "background.storagePath", 200);
  const thumbnailPath = str(v.thumbnailPath, "background.thumbnailPath", 200);
  if (!imagePathPattern(layoutId).test(storagePath)) fail("background.storagePath", "is not an image of this layout");
  if (!thumbnailPathPattern(layoutId).test(thumbnailPath)) fail("background.thumbnailPath", "is not a thumbnail of this layout");
  return {
    storagePath,
    thumbnailPath,
    naturalWidthPx: num(v.naturalWidthPx, "background.naturalWidthPx", 1, 100000),
    naturalHeightPx: num(v.naturalHeightPx, "background.naturalHeightPx", 1, 100000),
    fitMode: oneOf(v.fitMode, "background.fitMode", ["contain", "stretch"] as const),
    frame: v.frame === undefined || v.frame === null ? undefined : parseFrame(v.frame),
    locked: v.locked === true ? true : undefined,
  };
}

export function parseLayoutContent(value: unknown, layoutId: string): LayoutContent {
  const v = record(value, "layout");
  return {
    name: parseLayoutName(v.name),
    page: parsePage(v.page),
    fields: parseFields(v.fields),
    background: parseBackground(v.background, layoutId),
  };
}
