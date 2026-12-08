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
      { term: "Add text", text: "Press T or click Add text, then click the page. Drag to move; arrow keys nudge." },
      { term: "Apply", text: "Property edits in the side panel are saved with Apply; Discard drops them." },
      { term: "Copy / paste", text: "⌘C and ⌘V copy fields, even into another layout in the same tab." },
    ],
  },
  {
    title: "Select and arrange",
    items: [
      { term: "Select several", text: "Drag a box on the page, Shift-click, or ⌘A. They move, nudge and delete together." },
      { term: "Guides", text: "Dragging snaps to other fields and the page. Hold Alt to move freely." },
      { term: "Align", text: "With 2 or more selected, the bar above the page aligns them." },
      { term: "Group", text: "⌘G keeps fields together so one click selects all. Double-click to edit just one." },
    ],
  },
  {
    title: "Reference image",
    items: [
      { term: "Upload", text: "A scan of the form to trace over. It is never printed." },
      { term: "Adjust", text: "Click the image to drag and resize it. ⌘Z undoes each move; Fit page and Fill page reset it." },
      { term: "Lock", text: "Locking stops the image from being moved, replaced or removed." },
    ],
  },
  {
    title: "Text options",
    items: [
      { term: "Format", text: "Print the value as a number, percent, currency or date, like a spreadsheet." },
      { term: "Template", text: "Wrap the value in text, e.g. OS#: ${orderSlipNumber}. The Text stays the bare value." },
      { term: "Max characters", text: "Moves text to the next line at that many characters, at word breaks." },
      { term: "Line spacing", text: "Fixed gap between wrapped lines so each lands on a printed rule." },
    ],
  },
  {
    title: "Repeating rows",
    items: [
      { term: "Repeat down", text: "For lines like order items. This field is row 1; the rest step down by the row spacing." },
      { term: "Max rows", text: "Rows per page. More rows continue on another page. Preview rows are for demo only." },
      { term: "Move down with rows", text: "For remarks or totals under the rows. Each extra row pushes them down; they print once, on the last page." },
    ],
  },
  {
    title: "Preview and export",
    items: [
      { term: "Preview PDF", text: "Opens the print dialog with the sample values, including demo rows." },
      { term: "Export", text: "JSON with each field's value and position (PDF points, bottom-left origin), plus any format, template, repeat and follow settings. Turn on Include instructions to paste it into an AI prompt with the steps for reading it." },
    ],
  },
];
