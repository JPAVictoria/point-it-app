import { FieldGroup, TextField } from "./types";

/** The group settings for `key`: those carried by the first field that repeats under it. */
export function groupOf(fields: TextField[], key: string): FieldGroup | undefined {
  return fields.find((f) => f.group?.key === key)?.group;
}

/** Pages a group needs: one, plus a continuation page for every `maxRows` rows beyond the first. */
export function groupPageCount(rows: number, maxRows?: number): number {
  return maxRows ? Math.max(1, Math.ceil(rows / maxRows)) : 1;
}

/** Rows on the group's last page, at least one so a follower never jumps above the first row. */
export function rowsOnLastPage(rows: number, maxRows?: number): number {
  if (rows <= 0) return 1;
  if (!maxRows) return rows;
  return rows % maxRows === 0 ? maxRows : rows % maxRows;
}

/** How far down (negative: up) a follower moves from its saved `y`, in points. */
export function followOffset(field: TextField, group: FieldGroup | undefined, rowsOnLast: number): number {
  if (!field.follow || !group) return 0;
  return (rowsOnLast - field.follow.baseRows) * group.rowSpacing;
}

/** The offset the canvas shows: the group's demo rows, as many as fit on one page. */
export function canvasFollowOffset(field: TextField, fields: TextField[]): number {
  if (!field.follow) return 0;
  const group = groupOf(fields, field.follow.key);
  if (!group) return 0;
  return followOffset(field, group, Math.min(group.previewRows, group.maxRows ?? group.previewRows));
}

/** Rows the group shows on the canvas, used as the starting "designed for" count of a follower. */
export function visibleRows(group: FieldGroup): number {
  return Math.min(group.previewRows, group.maxRows ?? group.previewRows);
}
