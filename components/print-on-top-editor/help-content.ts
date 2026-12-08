/** Short "how it works" notes shown on the Info tab of the help dialog. */
export interface HelpItem {
  term: string;
  text: string;
}

export interface HelpSection {
  title: string;
  items: HelpItem[];
}

export const HELP_SECTIONS: HelpSection[] = [
  {
    title: "Fields",
    items: [
      { term: "Add text", text: "Press T or click Add text, then click the page. Drag to move; arrow keys nudge (Shift for 10 pt)." },
      { term: "Apply", text: "Property edits in the side panel are saved with Apply; Discard drops them." },
      { term: "Data key", text: "The name real data is read from, e.g. customerName or customer.deliveryAddress. Two fields with the same key print the same value." },
      { term: "Include in PDF", text: "Switch a field off under Output to hide it from the PDF and the export." },
      { term: "Copy / paste", text: "⌘C and ⌘V copy fields, even into another layout in the same tab. ⌘D makes a copy next to the original." },
    ],
  },
  {
    title: "Select and arrange",
    items: [
      { term: "Select several", text: "Drag a box on the page, Shift-click, or ⌘A. They move, nudge and delete together." },
      { term: "Guides", text: "Dragging snaps to other fields and the page. Hold Alt to move freely." },
      { term: "Align", text: "With 2 or more selected, the bar above the page aligns them." },
      { term: "Group", text: "⌘G keeps fields together so one click selects all. Double-click to edit just one. Not the same as Repeat down." },
    ],
  },
  {
    title: "Reference image",
    items: [
      { term: "Upload", text: "A scan of the form to trace over. It is never printed. Replace or remove it from the toolbar." },
      { term: "Adjust", text: "Click the image to drag and resize it. ⌘Z undoes each move; Fit page and Fill page reset it." },
      { term: "Lock", text: "Locking stops the image from being moved, replaced or removed." },
    ],
  },
  {
    title: "Text options",
    items: [
      { term: "Font and size", text: "Pick a font, size and left, center or right alignment under Typography." },
      { term: "Format", text: "Number, percent, currency or date, like a spreadsheet. Text that isn't a number prints as typed. Percent takes a fraction: 0.1012 prints 10.12%." },
      { term: "Template", text: "Wrap the value in text, e.g. OS#: ${orderSlipNumber}. The Text stays the bare value. ${otherKey} uses another field's value." },
      { term: "Max characters", text: "Moves text to the next line at that many characters, at word breaks." },
      { term: "Max width / height", text: "Max width wraps words to a width. Max height limits how many lines print." },
      { term: "Line spacing", text: "Fixed gap between wrapped lines so each lands on a printed rule." },
    ],
  },
  {
    title: "Repeating rows",
    items: [
      { term: "Repeat down", text: "For lines like order items. This field is row 1; the rest step down by the row spacing." },
      { term: "Group key", text: "Where the rows come from, e.g. orderItems or order.orderItems. Fields with the same key repeat together." },
      { term: "Max rows", text: "Rows per page. More rows continue on another page. Preview rows are for demo only." },
      { term: "Move down with rows", text: "For remarks or totals under the rows. Each extra row pushes them down; they print once, on the last page." },
    ],
  },
  {
    title: "Page and saving",
    items: [
      { term: "Page size", text: "Click the size in the toolbar for presets, a custom size, orientation and units." },
      { term: "Zoom", text: "⌘+ and ⌘− zoom; ⌘0 fits the page. Rulers follow your units." },
      { term: "Autosave", text: "Changes save on their own; ⌘S saves now. If it was saved elsewhere, a banner lets you reload or overwrite." },
      { term: "Undo", text: "⌘Z and ⇧⌘Z step through your changes." },
    ],
  },
  {
    title: "Preview and export",
    items: [
      { term: "Preview PDF", text: "Opens the print dialog with the sample values, including demo rows." },
      { term: "Export", text: "JSON with each field's value and position (PDF points, bottom-left origin), plus any format, template, repeat and follow settings." },
      { term: "Instructions", text: "Off, Generated (written from the layout) or Manual (you type them). Paste the JSON into an AI prompt so it knows how to read it." },
    ],
  },
];
