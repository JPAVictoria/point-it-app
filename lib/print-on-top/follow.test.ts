import { describe, expect, it } from "vitest";
import { createTextField } from "./factory";
import { canvasFollowOffset, followOffset, groupOf, groupPageCount, rowsOnLastPage, visibleRows } from "./follow";
import { FieldGroup } from "./types";

const group: FieldGroup = { key: "orderItems", rowSpacing: 20, maxRows: 10, previewRows: 5 };

function setup(previewRows = 5, maxRows: number | undefined = 10) {
  const item = { ...createTextField(0, 100), name: "item", group: { ...group, previewRows, maxRows } };
  const remark = { ...createTextField(0, 300), name: "remark", follow: { key: "orderItems", baseRows: 5 } };
  return [item, remark];
}

describe("pages and rows", () => {
  it("counts pages and the rows on the last one", () => {
    expect(groupPageCount(10, 10)).toBe(1);
    expect(groupPageCount(11, 10)).toBe(2);
    expect(groupPageCount(500)).toBe(1);
    expect(groupPageCount(0, 10)).toBe(1);
    expect(rowsOnLastPage(15, 10)).toBe(5);
    expect(rowsOnLastPage(20, 10)).toBe(10);
    expect(rowsOnLastPage(3, 10)).toBe(3);
    expect(rowsOnLastPage(40)).toBe(40);
    expect(rowsOnLastPage(0, 10)).toBe(1);
  });
});

describe("followOffset", () => {
  const [, remark] = setup();

  it("is zero at the designed row count, down for extra rows and up for fewer", () => {
    expect(followOffset(remark, group, 5)).toBe(0);
    expect(followOffset(remark, group, 8)).toBe(60);
    expect(followOffset(remark, group, 2)).toBe(-60);
  });

  it("does nothing for a field that doesn't follow, or when the group is gone", () => {
    expect(followOffset({ ...remark, follow: undefined }, group, 9)).toBe(0);
    expect(followOffset(remark, undefined, 9)).toBe(0);
  });
});

describe("canvas", () => {
  it("moves followers as the demo rows change, capped at one page", () => {
    const [item, remark] = setup(5);
    expect(canvasFollowOffset(remark, [item, remark])).toBe(0);
    const [item15, remark15] = setup(15, 20);
    expect(canvasFollowOffset(remark15, [item15, remark15])).toBe(200);
    const [item30, remark30] = setup(30, 10);
    expect(canvasFollowOffset(remark30, [item30, remark30])).toBe(100); // only 10 rows fit on the page
    expect(groupOf([item, remark], "orderItems")?.rowSpacing).toBe(20);
    expect(canvasFollowOffset(remark, [remark])).toBe(0);
    expect(visibleRows({ ...group, previewRows: 30 })).toBe(10);
  });
});
