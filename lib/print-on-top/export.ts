import { buildInstructions } from "./export-instructions";
import { FieldPosition } from "./types";

export interface ExportOptions {
  /** Put an `instructions` block first, so the JSON explains how to read itself. */
  includeInstructions?: boolean;
  /** Name of the data object in the generated instructions, e.g. "order". Defaults to "data". */
  dataName?: string;
  /**
   * Instructions typed by hand. When given they are used instead of the generated
   * ones, one entry per non-empty line; when blank, only the fields are exported.
   */
  manualInstructions?: string;
}

/** One entry per non-empty line, trimmed. */
export function splitInstructionLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/**
 * Serializes field positions to the JSON export format. Without instructions
 * it is the plain list `[{ dataKey, text, x, y, … }]`. With them it is
 * `{ instructions: string[], fields: [...] }`, where the instructions are
 * generated from the layout or typed by hand.
 */
export function exportFieldPositionsToJson(positions: FieldPosition[], options: ExportOptions = {}): string {
  if (!options.includeInstructions) return JSON.stringify(positions, null, 2);
  const instructions =
    options.manualInstructions !== undefined
      ? splitInstructionLines(options.manualInstructions)
      : buildInstructions(positions, { dataName: options.dataName });
  if (instructions.length === 0) return JSON.stringify(positions, null, 2);
  return JSON.stringify({ instructions, fields: positions }, null, 2);
}
