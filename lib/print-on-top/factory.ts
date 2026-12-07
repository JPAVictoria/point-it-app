import { FieldGroup, LayoutConfig, PageSize, TextField } from "./types";
import { inchesToPoints } from "./units";

function id(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createDefaultPageSize(): PageSize {
  return {
    widthPt: inchesToPoints(8.5),
    heightPt: inchesToPoints(11),
    displayUnit: "in",
    orientation: "portrait",
  };
}

export function createEmptyLayout(name = "Untitled Layout"): LayoutConfig {
  return {
    id: id(),
    name,
    page: createDefaultPageSize(),
    authorName: null,
    background: null,
    fields: [],
    version: 1,
    updatedAt: new Date().toISOString(),
  };
}

/** A new group with a key not in `takenKeys` ("rows", "rows2", …) and spacing that fits the font. */
export function createFieldGroup(takenKeys: string[], fontSize: number): FieldGroup {
  let key = "rows";
  for (let n = 2; takenKeys.includes(key); n += 1) key = `rows${n}`;
  return { key, rowSpacing: Math.max(10, Math.round(fontSize * 1.8)), previewRows: 3 };
}

let fieldCounter = 0;

/** Copies a field with a fresh id, offset so the copy is visible next to the original. */
export function duplicateTextField(field: TextField, offsetPt = 10): TextField {
  return { ...field, id: id(), name: `${field.name}_copy`, x: field.x + offsetPt, y: field.y + offsetPt };
}

export function createTextField(x: number, y: number): TextField {
  fieldCounter += 1;
  return {
    id: id(),
    name: `field${fieldCounter}`,
    label: `Field ${fieldCounter}`,
    sampleValue: "Sample text",
    x,
    y,
    fontSize: 12,
    fontFamily: "Helvetica",
    alignment: "left",
    enabled: true,
  };
}
