import { describe, expect, it } from "vitest";
import { buildInstructions, WRAP_SKETCH } from "./export-instructions";
import { exportFieldPositionsToJson } from "./export";
import { wrapByChars } from "./field-text";
import { FieldPosition } from "./types";

const plain: FieldPosition = { dataKey: "customer", text: "Jane", x: 10, y: 700 };
const item: FieldPosition = {
  dataKey: "item", text: "Widget", x: 60, y: 520,
  group: { key: "orderItems", rowSpacing: 22, maxRows: 10 },
};
const qty: FieldPosition = {
  dataKey: "qty", text: "1", x: 320, y: 520,
  group: { key: "orderItems", rowSpacing: 22, maxRows: 10 },
};
const remark: FieldPosition = {
  dataKey: "remarks", text: "Handle with care", x: 60, y: 400,
  follow: { groupKey: "orderItems", rowSpacing: 22, baseRows: 3 },
};
const slip: FieldPosition = {
  dataKey: "orderSlipNumber", text: "559709", x: 141, y: 401,
  template: "OS#: ${orderSlipNumber}",
};
const address: FieldPosition = {
  dataKey: "customer.deliveryAddress", text: "LOT 4B", x: 40, y: 688,
  template: "DEL TO: ${customer.deliveryAddress}", maxChars: 51, lineSpacing: 24,
};

const all = (lines: string[]) => lines.join("\n");

describe("buildInstructions", () => {
  it("always explains coordinates, where values come from, and the font limit", () => {
    const text = all(buildInstructions([plain]));
    expect(text).toContain("bottom-left origin");
    expect(text).toContain("data[dataKey]");
    expect(text).toContain("Latin-1");
  });

  it("says nothing about features the layout doesn't use", () => {
    const text = all(buildInstructions([plain]));
    for (const word of ["Repeating rows", "template:", "maxChars", "dateFormat", "numberFormat", "follow", ".map"]) {
      expect(text).not.toContain(word);
    }
  });

  it("explains a repeating group with .map on the group key and the data name", () => {
    const text = all(buildInstructions([item, qty], { dataName: "order" }));
    expect(text).toContain('Repeating rows "orderItems"');
    expect(text).toContain("order.orderItems.map((row, i) => ...)");
    expect(text).toContain('"item", "qty"');
    expect(text).toContain("y - i * 22");
    expect(text).toContain("at most 10");
    expect(text).toContain("i % 10");
  });

  it("defaults the data name to data, and says when there's no row limit", () => {
    const noMax = { ...item, group: { key: "orderItems", rowSpacing: 22 } };
    const text = all(buildInstructions([noMax]));
    expect(text).toContain("data.orderItems.map");
    expect(text).toContain("no row limit");
  });

  it("explains followers with the right last-page row count", () => {
    const text = all(buildInstructions([item, remark], { dataName: "order" }));
    expect(text).toContain('"remarks"');
    expect(text).toContain("(order.orderItems.length % 10) or 10 if that is 0");
    expect(text).toContain("y - (R - baseRows) * rowSpacing");
    expect(all(buildInstructions([{ ...remark }], { dataName: "order" }))).toContain("order.orderItems.length");
  });

  it("explains templates with an example from the layout", () => {
    const text = all(buildInstructions([slip]));
    expect(text).toContain("template:");
    expect(text).toContain('value "559709" with template "OS#: ${orderSlipNumber}" prints "OS#: 559709"');
  });

  it("explains wrapping and line spacing", () => {
    const text = all(buildInstructions([address]));
    expect(text).toContain("maxChars:");
    expect(text).toContain("never use slice or substring on the whole text");
    expect(text).toContain("lineSpacing");
  });

  it("reads a dotted key as its own path, without the data name", () => {
    const text = all(buildInstructions([address], { dataName: "order" }));
    expect(text).toContain('the dataKey "customer.deliveryAddress" is read as customer.deliveryAddress');
    expect(text).toContain('without the "order" prefix');
    expect(text).not.toContain('order["customer');
    expect(text).not.toContain("order.customer");
  });

  it("uses a group key written as a path as it is, and prefixes a plain one", () => {
    const pathItem = { ...item, group: { key: "order.orderItems", rowSpacing: 22, maxRows: 10 } };
    const pathRemark = { ...remark, follow: { groupKey: "order.orderItems", rowSpacing: 22, baseRows: 3 } };
    const text = all(buildInstructions([pathItem, pathRemark], { dataName: "x" }));
    expect(text).toContain("order.orderItems.map((row, i) => ...)");
    expect(text).toContain("(order.orderItems.length % 10) or 10 if that is 0");
    expect(text).not.toContain("x.order.orderItems");
    const plainText = all(buildInstructions([item, remark], { dataName: "x" }));
    expect(plainText).toContain("x.orderItems.map");
  });

  it("describes only the date and number kinds in use", () => {
    const d: FieldPosition = { ...plain, dateFormat: "MM/DD/YYYY" };
    const n: FieldPosition = { ...plain, numberFormat: { kind: "percent" } };
    expect(all(buildInstructions([d]))).toContain("dateFormat:");
    const text = all(buildInstructions([n]));
    expect(text).toContain("numberFormat kind percent:");
    expect(text).not.toContain("numberFormat kind accounting");
  });

  it("only lists the steps that apply, in order", () => {
    expect(all(buildInstructions([plain]))).toContain("get the value → draw");
    expect(all(buildInstructions([address]))).toContain("get the value → apply template → wrap by maxChars → draw");
  });
});

describe("the wrap sketch in the instructions", () => {
  const wrap = new Function(`return ${WRAP_SKETCH}`)() as (text: string, max: number) => string[];

  it("matches the editor's own wrapping", () => {
    const cases: [string, number][] = [
      ["A. SINGER COMPOUND SAN ISIDRO TAYTAY RIZAL", 30],
      ["DEL TO: LOT 4B & 5A SINGER CMPD. ORTIGAS EXTN. AVE S", 51],
      ["abcdefghij kl", 4],
      ["aaa bbb ccc", 7],
      ["one", 10],
      ["", 5],
      ["x ".repeat(40), 9],
    ];
    for (const [text, max] of cases) expect(wrap(text, max)).toEqual(wrapByChars(text, max));
  });
});

describe("exportFieldPositionsToJson", () => {
  it("is the plain list without instructions", () => {
    expect(JSON.parse(exportFieldPositionsToJson([plain]))).toEqual([plain]);
  });

  it("uses hand-typed instructions, one entry per non-empty line", () => {
    const json = exportFieldPositionsToJson([plain], {
      includeInstructions: true,
      manualInstructions: "Use our printRow helper.\n\n  Draw at x, y as given.  \r\nDone.",
    });
    const parsed = JSON.parse(json);
    expect(parsed.instructions).toEqual(["Use our printRow helper.", "Draw at x, y as given.", "Done."]);
    expect(parsed.fields).toEqual([plain]);
  });

  it("ignores the generated text when manual instructions are given", () => {
    const parsed = JSON.parse(
      exportFieldPositionsToJson([item], { includeInstructions: true, manualInstructions: "mine", dataName: "order" })
    );
    expect(parsed.instructions).toEqual(["mine"]);
  });

  it("exports just the fields when the manual text is blank or instructions are off", () => {
    expect(JSON.parse(exportFieldPositionsToJson([plain], { includeInstructions: true, manualInstructions: "  \n " }))).toEqual([plain]);
    expect(JSON.parse(exportFieldPositionsToJson([plain], { includeInstructions: false, manualInstructions: "x" }))).toEqual([plain]);
  });

  it("wraps the fields after the instructions when asked", () => {
    const json = exportFieldPositionsToJson([plain], { includeInstructions: true, dataName: "order" });
    const parsed = JSON.parse(json);
    expect(Object.keys(parsed)).toEqual(["instructions", "fields"]);
    expect(parsed.fields).toEqual([plain]);
    expect(parsed.instructions[2]).toContain("order[dataKey]");
  });
});
