import { TextField } from "./types";

/** The ids of every field grouped with `id` (including itself); just `[id]` when it isn't grouped. */
export function linkedIds(fields: TextField[], id: string): string[] {
  const field = fields.find((f) => f.id === id);
  if (!field) return [];
  if (!field.linkId) return [id];
  return fields.filter((f) => f.linkId === field.linkId).map((f) => f.id);
}

/** `ids` plus everyone grouped with any of them, so a group is always selected as a whole. */
export function expandLinked(fields: TextField[], ids: string[]): string[] {
  const result = new Set<string>();
  for (const id of ids) for (const member of linkedIds(fields, id)) result.add(member);
  return [...result];
}
