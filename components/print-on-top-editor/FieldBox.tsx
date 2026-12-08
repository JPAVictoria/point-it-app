import { PointerEvent as ReactPointerEvent } from "react";
import { TextField } from "@/lib/print-on-top/types";

interface FieldBoxProps {
  field: TextField;
  /** What to draw: the field's resolved text (date formatted, placeholders filled). */
  text: string;
  scale: number;
  selected: boolean;
  /** Selection and drag are handled by the canvas so a whole group can move together. */
  onPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Part of an editor group (moves and selects with the others); shown with a faint dashed outline. */
  grouped?: boolean;
  onDoubleClick?: () => void;
  /** A dimmed demo copy of a repeating field: not clickable and invisible to selection and snapping. */
  ghost?: boolean;
}

const FONT_CSS_FAMILY: Record<string, string> = {
  Helvetica: "Helvetica, Arial, sans-serif",
  Times: "'Times New Roman', Times, serif",
  Courier: "'Courier New', Courier, monospace",
};

export function cssFontFamily(fontFamily: string): string {
  if (fontFamily.startsWith("Times")) return FONT_CSS_FAMILY.Times;
  if (fontFamily.startsWith("Courier")) return FONT_CSS_FAMILY.Courier;
  return FONT_CSS_FAMILY.Helvetica;
}

export function cssFontWeight(fontFamily: string): string {
  return fontFamily.includes("Bold") ? "bold" : "normal";
}

export function cssFontStyle(fontFamily: string): string {
  return fontFamily.includes("Oblique") || fontFamily.includes("Italic") ? "italic" : "normal";
}

export function FieldBox({ field, text, scale, selected, onPointerDown, ghost, grouped, onDoubleClick }: FieldBoxProps) {
  if (!field.enabled) return null;

  return (
    <div
      role={ghost ? undefined : "button"}
      tabIndex={ghost ? undefined : 0}
      aria-hidden={ghost || undefined}
      data-field-id={ghost ? undefined : field.id}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onClick={ghost ? undefined : (e) => e.stopPropagation()}
      style={{
        position: "absolute",
        left: field.x * scale,
        top: field.y * scale,
        minWidth: (field.maxWidth ?? 20) * scale,
        maxWidth: field.maxWidth ? field.maxWidth * scale : undefined,
        fontSize: field.fontSize * scale,
        fontFamily: cssFontFamily(field.fontFamily),
        fontWeight: cssFontWeight(field.fontFamily),
        fontStyle: cssFontStyle(field.fontFamily),
        textAlign: field.alignment,
        lineHeight: field.lineSpacing ? `${field.lineSpacing * scale}px` : 1.15,
        cursor: ghost ? "default" : "move",
        pointerEvents: ghost ? "none" : undefined,
        opacity: ghost ? 0.35 : undefined,
        touchAction: "none",
        whiteSpace: field.maxWidth ? "pre-wrap" : "pre",
        userSelect: "none",
      }}
      className={`rounded-[2px] px-0.5 text-zinc-900 outline-offset-1 ${
        ghost
          ? ""
          : selected
          ? "bg-blue-500/8 outline-[1.5px] outline-blue-500 outline-solid"
          : grouped
            ? "outline-1 outline-sky-300/80 outline-dashed hover:outline-blue-400/80"
            : "outline-1 outline-transparent hover:outline-blue-400/60 hover:outline-dashed"
      }`}
    >
      {field.lineSpacing ? (
        // A fixed line height centers each line in its box; pull the text up so the first line stays at the
        // field's y, as in the PDF, and the following lines step down by exactly the line spacing.
        <div style={{ position: "relative", top: -((field.lineSpacing - field.fontSize * 1.15) / 2) * scale }}>
          {text}
        </div>
      ) : (
        text
      )}
    </div>
  );
}
