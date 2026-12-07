import { describe, expect, it } from "vitest";
import { alignDeltas, boxesIntersect, snapBox, unionBox } from "./snapping";

const PAGE = { width: 600, height: 800 };
const box = (x: number, y: number, width = 100, height = 20) => ({ x, y, width, height });

describe("snapBox", () => {
  it("snaps a left edge to another box's left edge and reports the guide", () => {
    const r = snapBox(box(103, 300), [box(100, 50)], PAGE, 5);
    expect(r.dx).toBe(-3);
    expect(r.guides.xs).toContain(100);
    expect(r.dy).toBe(0);
    expect(r.guides.ys).toEqual([]);
  });

  it("snaps centers together", () => {
    // moving lines 255/275/295; other lines 200/278/356; page center 300 is further away than 275 → 278
    const r = snapBox(box(255, 300, 40), [box(200, 50, 156)], PAGE, 6);
    expect(r.dx).toBe(3);
    expect(r.guides.xs).toContain(278);
  });

  it("snaps to the page center and edges", () => {
    expect(snapBox(box(251, 10, 100), [], PAGE, 5).dx).toBe(-1); // center 301 → 300
    expect(snapBox(box(2, 10), [], PAGE, 5).dx).toBe(-2); // left edge → 0
  });

  it("doesn't snap beyond the threshold", () => {
    const r = snapBox(box(120, 300), [box(100, 50)], PAGE, 5);
    expect(r).toEqual({ dx: 0, dy: 0, guides: { xs: [], ys: [] } });
  });

  it("shows the guide when already aligned", () => {
    const r = snapBox(box(100, 300), [box(100, 50)], PAGE, 5);
    expect(r.dx).toBe(0);
    expect(r.guides.xs).toContain(100);
  });

  it("snaps both axes independently", () => {
    const r = snapBox(box(102, 148), [box(100, 150)], PAGE, 5);
    expect(r.dx).toBe(-2);
    expect(r.dy).toBe(2);
  });
});

describe("alignDeltas", () => {
  const boxes = { a: box(10, 100, 50, 10), b: box(80, 140, 100, 30) };

  it("aligns left and right edges to the group", () => {
    expect(alignDeltas(boxes, "left")).toEqual({ a: { dx: 0, dy: 0 }, b: { dx: -70, dy: 0 } });
    expect(alignDeltas(boxes, "right")).toEqual({ a: { dx: 120, dy: 0 }, b: { dx: 0, dy: 0 } });
  });

  it("aligns centers and middles", () => {
    // group spans x 10..180 → center 95; a center 35, b center 130
    expect(alignDeltas(boxes, "center")).toEqual({ a: { dx: 60, dy: 0 }, b: { dx: -35, dy: 0 } });
    // group spans y 100..170 → middle 135; a middle 105, b middle 155
    expect(alignDeltas(boxes, "middle")).toEqual({ a: { dx: 0, dy: 30 }, b: { dx: 0, dy: -20 } });
  });

  it("aligns top and bottom", () => {
    expect(alignDeltas(boxes, "top").b).toEqual({ dx: 0, dy: -40 });
    expect(alignDeltas(boxes, "bottom").a).toEqual({ dx: 0, dy: 60 });
  });
});

describe("boxes", () => {
  it("unions and intersects", () => {
    expect(unionBox([box(0, 0, 10, 10), box(20, 30, 10, 10)])).toEqual({ x: 0, y: 0, width: 30, height: 40 });
    expect(boxesIntersect(box(0, 0, 10, 10), box(5, 5, 10, 10))).toBe(true);
    expect(boxesIntersect(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBe(false);
  });
});
