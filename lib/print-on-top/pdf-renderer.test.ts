import { decodePDFRawStream, PDFContentStream, PDFDocument, PDFRawStream, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { createEmptyLayout, createTextField } from "./factory";
import { computeFieldPositions, countPages, previewRows, renderLayoutPreview, renderLayoutToPdf } from "./pdf-renderer";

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
  it("keeps text as the bare value and exports the template and date format beside it", async () => {
    const layout = createEmptyLayout("Test");
    const os = createTextField(10, 10);
    os.name = "orderSlipNumber";
    os.sampleValue = "559709";
    os.template = "OS#: ${orderSlipNumber}";
    const plain = createTextField(10, 40);
    plain.name = "customer";
    plain.sampleValue = "Jane";
    const issued = createTextField(10, 70);
    issued.name = "issued";
    issued.sampleValue = "2026-12-07";
    issued.dateFormat = "MMMM/DD/YY";
    layout.fields = [os, plain, issued];

    const [a, b, c] = await computeFieldPositions(layout);

    expect(a).toMatchObject({ dataKey: "orderSlipNumber", text: "559709", template: "OS#: ${orderSlipNumber}" });
    expect(b).toMatchObject({ dataKey: "customer", text: "Jane" });
    expect(b).not.toHaveProperty("template");
    expect(b).not.toHaveProperty("dateFormat");
    expect(c).toMatchObject({ dataKey: "issued", text: "December/07/26", dateFormat: "MMMM/DD/YY" });
  });

  it("prints the template around the value in the PDF", async () => {
    const layout = createEmptyLayout("Test");
    const os = createTextField(10, 10);
    os.name = "orderSlipNumber";
    os.sampleValue = "559709";
    layout.fields = [os];
    const bare = await renderLayoutToPdf(layout, {});
    os.template = "OS#: ${orderSlipNumber}";
    const withTemplate = await renderLayoutToPdf(layout, {});
    expect(Buffer.from(bare).equals(Buffer.from(withTemplate))).toBe(false);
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

describe("repeating groups", () => {
  function groupedLayout(maxRows?: number) {
    const layout = createEmptyLayout("Test");
    const header = createTextField(50, 30);
    header.name = "customer";
    header.sampleValue = "Jane";
    const item = createTextField(50, 100);
    item.name = "item";
    item.sampleValue = "Widget";
    item.group = { key: "orderItems", rowSpacing: 20, maxRows, previewRows: 3 };
    const qty = createTextField(250, 100);
    qty.name = "qty";
    qty.sampleValue = "1";
    qty.group = { ...item.group };
    layout.fields = [header, item, qty];
    return layout;
  }
  const rows = (n: number) => ({ orderItems: Array.from({ length: n }, (_, i) => ({ item: `Item ${i}`, qty: String(i) })) });

  it("needs a continuation page for rows beyond maxRows, and none otherwise", () => {
    const fields = groupedLayout(5).fields;
    expect(countPages(fields, rows(5))).toBe(1);
    expect(countPages(fields, rows(6))).toBe(2);
    expect(countPages(fields, rows(11))).toBe(3);
    expect(countPages(fields, {})).toBe(1);
    expect(countPages(groupedLayout().fields, rows(500))).toBe(1);
  });

  it("renders one PDF page per continuation", async () => {
    const doc = await PDFDocument.load(await renderLayoutToPdf(groupedLayout(5), {}, rows(12)));
    expect(doc.getPageCount()).toBe(3);
  });

  it("draws nothing for a group that has no rows", async () => {
    const withRows = await renderLayoutToPdf(groupedLayout(), {}, rows(2));
    const without = await renderLayoutToPdf(groupedLayout(), {}, {});
    expect(Buffer.from(withRows).equals(Buffer.from(without))).toBe(false);
  });

  it("previews each group's fields previewRows times, with continuation when over maxRows", async () => {
    const layout = groupedLayout(2);
    expect(previewRows(layout.fields)).toEqual({ orderItems: [{}, {}, {}] });
    const doc = await PDFDocument.load(await renderLayoutPreview(layout));
    expect(doc.getPageCount()).toBe(2);
  });

  it("exports the group on each repeating field, without the demo settings", async () => {
    const [customer, item, qty] = await computeFieldPositions(groupedLayout(5));
    expect(customer).not.toHaveProperty("group");
    expect(item.group).toEqual({ key: "orderItems", rowSpacing: 20, maxRows: 5 });
    expect(qty.group).toEqual({ key: "orderItems", rowSpacing: 20, maxRows: 5 });
    const [noMax] = (await computeFieldPositions(groupedLayout())).slice(1);
    expect(noMax.group).toEqual({ key: "orderItems", rowSpacing: 20 });
  });
});

describe("delivery address example: template + max characters + line spacing", () => {
  /** Reads the baseline y of every drawn line from the page's content stream, top to bottom. */
  async function lineBaselines(pdf: Uint8Array): Promise<number[]> {
    const doc = await PDFDocument.load(pdf);
    const contents = doc.getPage(0).node.normalizedEntries().Contents;
    let text = "";
    for (let i = 0; i < (contents?.size() ?? 0); i += 1) {
      const stream = contents?.lookup(i);
      const data = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : (stream as PDFContentStream).getUnencodedContents();
      text += Buffer.from(data).toString("latin1");
    }
    return [...text.matchAll(/1 0 0 1 [\d.]+ ([\d.]+) Tm/g)].map((m) => Number(m[1]));
  }

  function addressLayout(lineSpacing?: number) {
    const layout = createEmptyLayout("Test");
    layout.page = { widthPt: 612, heightPt: 792, displayUnit: "in", orientation: "portrait" };
    const f = createTextField(40, 100);
    f.name = "customer.deliveryAddress";
    f.sampleValue = "LOT 4B & 5A SINGER CMPD. ORTIGAS EXTN. AVE S";
    f.template = "DEL TO: ${customer.deliveryAddress}";
    f.maxChars = 51;
    f.lineSpacing = lineSpacing;
    layout.fields = [f];
    return layout;
  }

  it("wraps the printed line (prefix included) at the limit and puts line 2 exactly one line spacing below", async () => {
    const ys = await lineBaselines(await renderLayoutToPdf(addressLayout(24), { "customer.deliveryAddress": "LOT 4B & 5A SINGER CMPD. ORTIGAS EXTN. AVE S" }));
    expect(ys).toHaveLength(2);
    expect(ys[0] - ys[1]).toBeCloseTo(24, 5);
  });

  it("uses the font's natural line height when no line spacing is set", async () => {
    const ys = await lineBaselines(await renderLayoutToPdf(addressLayout(), {}));
    expect(ys).toHaveLength(2);
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    expect(ys[0] - ys[1]).toBeCloseTo(font.heightAtSize(12, { descender: true }), 5);
  });

  it("exports the bare address, the template, the limit and the line spacing", async () => {
    const [p] = await computeFieldPositions(addressLayout(24));
    expect(p).toMatchObject({
      dataKey: "customer.deliveryAddress",
      text: "LOT 4B & 5A SINGER CMPD. ORTIGAS EXTN. AVE S",
      template: "DEL TO: ${customer.deliveryAddress}",
      maxChars: 51,
      lineSpacing: 24,
    });
  });
});
