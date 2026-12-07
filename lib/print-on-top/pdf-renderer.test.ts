import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { createEmptyLayout, createTextField } from "./factory";
import { computeFieldPositions, renderLayoutToPdf } from "./pdf-renderer";

describe("renderLayoutToPdf", () => {
  it("produces a PDF with the configured page dimensions", async () => {
    const layout = createEmptyLayout("Test");
    layout.page = { widthPt: 594, heightPt: 495, displayUnit: "in", orientation: "landscape" };

    const bytes = await renderLayoutToPdf(layout, {});
    const doc = await PDFDocument.load(bytes);
    const page = doc.getPage(0);

    expect(doc.getPageCount()).toBe(1);
    expect(page.getWidth()).toBeCloseTo(594, 5);
    expect(page.getHeight()).toBeCloseTo(495, 5);
  });

  it("fills fields from the provided values, falling back to the sample value", async () => {
    const layout = createEmptyLayout("Test");
    const field = createTextField(50, 50);
    field.name = "customerName";
    field.sampleValue = "Jane Doe";
    layout.fields = [field];

    const bytesWithValue = await renderLayoutToPdf(layout, { customerName: "Acme Corp" });
    const bytesWithSample = await renderLayoutToPdf(layout, {});

    // Different text content should produce different byte output.
    expect(Buffer.from(bytesWithValue).equals(Buffer.from(bytesWithSample))).toBe(false);
  });

  it("skips disabled fields and empty values", async () => {
    const layout = createEmptyLayout("Test");
    const enabled = createTextField(50, 50);
    enabled.name = "a";
    enabled.sampleValue = "visible";

    const disabled = createTextField(50, 100);
    disabled.name = "b";
    disabled.sampleValue = "hidden";
    disabled.enabled = false;

    layout.fields = [enabled, disabled];

    // Should not throw, and should succeed even though one field is disabled.
    const bytes = await renderLayoutToPdf(layout, {});
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it("wraps text across multiple lines when maxWidth is set and does not throw", async () => {
    const layout = createEmptyLayout("Test");
    const field = createTextField(10, 10);
    field.name = "notes";
    field.sampleValue = "This is a long sentence that should wrap across more than one line.";
    field.maxWidth = 80;
    field.fontSize = 10;
    layout.fields = [field];

    const bytes = await renderLayoutToPdf(layout, {});
    expect(bytes.byteLength).toBeGreaterThan(0);
  });
});

describe("computeFieldPositions", () => {
  it("returns only text and drawText x/y for enabled fields", async () => {
    const layout = createEmptyLayout("Test");
    const shown = createTextField(50, 100);
    shown.sampleValue = "ACME";
    const hidden = createTextField(10, 10);
    hidden.enabled = false;
    layout.fields = [shown, hidden];

    const positions = await computeFieldPositions(layout);

    expect(positions).toHaveLength(1);
    expect(Object.keys(positions[0]).sort()).toEqual(["dataKey", "text", "x", "y"]);
    expect(positions[0].text).toBe("ACME");
    expect(positions[0].x).toBe(50);
    // Baseline sits below the top edge (y flipped to bottom-left origin, minus ascent).
    expect(positions[0].y).toBeLessThan(layout.page.heightPt - 100);
    expect(positions[0].y).toBeGreaterThan(layout.page.heightPt - 100 - 12);
  });
});

describe("computeFieldPositions with dates and templates", () => {
  it("exports formatted dates and filled templates, with the pattern or template alongside", async () => {
    const layout = createEmptyLayout("Test");
    const po = createTextField(10, 10);
    po.name = "poNumber";
    po.sampleValue = "PO-77";
    const poLine = createTextField(10, 40);
    poLine.name = "poLine";
    poLine.sampleValue = "PO Number: ${poNumber}";
    const issued = createTextField(10, 70);
    issued.name = "issued";
    issued.sampleValue = "2026-12-07";
    issued.dateFormat = "MMMM/DD/YY";
    layout.fields = [po, poLine, issued];

    const [a, b, c] = await computeFieldPositions(layout);

    expect(a).toMatchObject({ dataKey: "poNumber", text: "PO-77" });
    expect(a).not.toHaveProperty("template");
    expect(a).not.toHaveProperty("dateFormat");
    expect(b).toMatchObject({ dataKey: "poLine", text: "PO Number: PO-77", template: "PO Number: ${poNumber}" });
    expect(c).toMatchObject({ dataKey: "issued", text: "December/07/26", dateFormat: "MMMM/DD/YY" });
  });
});

describe("max characters per line", () => {
  it("draws one more line of text when the limit forces a wrap, and exports the limit", async () => {
    const layout = createEmptyLayout("Test");
    const f = createTextField(50, 50);
    f.name = "address";
    f.sampleValue = "A. SINGER COMPOUND SAN ISIDRO TAYTAY RIZAL";
    layout.fields = [f];

    const single = await renderLayoutToPdf(layout, {});
    f.maxChars = 30;
    const wrapped = await renderLayoutToPdf(layout, {});
    expect(Buffer.from(single).equals(Buffer.from(wrapped))).toBe(false);

    const [position] = await computeFieldPositions(layout);
    expect(position).toMatchObject({ dataKey: "address", maxChars: 30 });
    expect(position.text).toBe("A. SINGER COMPOUND SAN ISIDRO TAYTAY RIZAL");
  });
});
