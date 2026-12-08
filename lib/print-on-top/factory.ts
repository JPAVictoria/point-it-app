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

/** Identifies a set of fields grouped together in the editor. */
export function createLinkId(): string {
  return id();
}

/**
 * Copies fields for duplicate and paste. Fields that were grouped together stay
 * grouped with each other, but the copies get their own group so they don't join the originals.
 */
export function duplicateTextFields(fields: TextField[], offsetPt = 10, takenNames: string[] = []): TextField[] {
  const newLinkIds = new Map<string, string>();
  const taken = [...takenNames];
  return fields.map((field) => {
    const copy = duplicateTextField(field, offsetPt, taken);
    taken.push(copy.name);
    if (field.linkId) {
      if (!newLinkIds.has(field.linkId)) newLinkIds.set(field.linkId, id());
      copy.linkId = newLinkIds.get(field.linkId);
    }
    return copy;
  });
}

/** A new group with a key not in `takenKeys` ("rows", "rows2", …) and spacing that fits the font. */
export function createFieldGroup(takenKeys: string[], fontSize: number): FieldGroup {
  let key = "rows";
  for (let n = 2; takenKeys.includes(key); n += 1) key = `rows${n}`;
  return { key, rowSpacing: Math.max(10, Math.round(fontSize * 1.8)), previewRows: 3 };
}

let fieldCounter = 0;

/** `base`, or `base2`, `base3`, … when it's already in `taken`. */
export function uniqueName(base: string, taken: string[]): string {
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base}${n}`)) n += 1;
  return `${base}${n}`;
}

/**
 * Copies a field with a fresh id, offset so the copy is visible next to the original.
 * The copy's data key is made different from every name in `takenNames`, so two
 * fields don't end up sharing a data key by accident.
 */
export function duplicateTextField(field: TextField, offsetPt = 10, takenNames: string[] = []): TextField {
  return {
    ...field,
    id: id(),
    name: uniqueName(`${field.name}_copy`, takenNames),
    x: field.x + offsetPt,
    y: field.y + offsetPt,
  };
}

/**
 * A new text field. Its default name is the next "fieldN" that isn't in
 * `takenNames`; the counter restarts on every page load, so without this a new
 * field would reuse the name of an existing one.
 */
export function createTextField(x: number, y: number, takenNames: string[] = []): TextField {
  fieldCounter += 1;
  while (takenNames.includes(`field${fieldCounter}`)) fieldCounter += 1;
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
