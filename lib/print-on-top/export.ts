import { buildInstructions } from "./export-instructions";
import { FieldPosition } from "./types";

export interface ExportOptions {
  /** Put an `instructions` block first, so the JSON explains how to read itself. */
  includeInstructions?: boolean;
  /** Name of the data object in the instructions, e.g. "order". Defaults to "data". */
  dataName?: string;
}

/**
 * Serializes field positions to the JSON export format. Without instructions
 * it is the plain list `[{ dataKey, text, x, y, … }]`. With them it is
 * `{ instructions: string[], fields: [...] }`.
 */
export function exportFieldPositionsToJson(positions: FieldPosition[], options: ExportOptions = {}): string {
  if (!options.includeInstructions) return JSON.stringify(positions, null, 2);
  const instructions = buildInstructions(positions, { dataName: options.dataName });
  return JSON.stringify({ instructions, fields: positions }, null, 2);
}
