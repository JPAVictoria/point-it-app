/** A rectangle in PDF points, top-left origin. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Lines to draw while snapped: x positions (vertical lines) and y positions (horizontal lines), in points. */
export interface Guides {
  xs: number[];
  ys: number[];
}

export interface SnapResult {
  /** Amount to add to the moving box's position so it sits on the snapped lines. */
  dx: number;
  dy: number;
  guides: Guides;
}

export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";

const EPSILON = 0.01;

const xLines = (b: Box) => [b.x, b.x + b.width / 2, b.x + b.width];
const yLines = (b: Box) => [b.y, b.y + b.height / 2, b.y + b.height];

/** The smallest shift (within the threshold) that puts one of `own` on one of `targets`, plus the lines it lands on. */
function snapAxis(own: number[], targets: number[], threshold: number): { delta: number; lines: number[] } {
  let best: number | null = null;
  for (const line of own) {
    for (const target of targets) {
      const d = target - line;
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
  }
  if (best === null) return { delta: 0, lines: [] };
  const shift = best;
  const lines = targets.filter((t) => own.some((o) => Math.abs(o + shift - t) < EPSILON));
  return { delta: shift, lines: [...new Set(lines)] };
}

/**
 * Snaps a moving box's edges and center to other boxes and to the page's edges
 * and center, like the guides in Canva or PowerPoint. Each axis snaps on its own.
 */
export function snapBox(
  moving: Box,
  others: Box[],
  page: { width: number; height: number },
  threshold: number
): SnapResult {
  const targetXs = [0, page.width / 2, page.width, ...others.flatMap(xLines)];
  const targetYs = [0, page.height / 2, page.height, ...others.flatMap(yLines)];
  const x = snapAxis(xLines(moving), targetXs, threshold);
  const y = snapAxis(yLines(moving), targetYs, threshold);
  return { dx: x.delta, dy: y.delta, guides: { xs: x.lines, ys: y.lines } };
}

/** Smallest box containing all of `boxes`. */
export function unionBox(boxes: Box[]): Box {
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** True when the two boxes overlap (touching edges don't count). */
export function boxesIntersect(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** How far each box must move to line up with the group, like PowerPoint's Align menu. */
export function alignDeltas(boxes: Record<string, Box>, mode: AlignMode): Record<string, { dx: number; dy: number }> {
  const list = Object.values(boxes);
  const bounds = unionBox(list);
  const result: Record<string, { dx: number; dy: number }> = {};
  for (const [id, b] of Object.entries(boxes)) {
    let dx = 0;
    let dy = 0;
    if (mode === "left") dx = bounds.x - b.x;
    else if (mode === "center") dx = bounds.x + bounds.width / 2 - (b.x + b.width / 2);
    else if (mode === "right") dx = bounds.x + bounds.width - (b.x + b.width);
    else if (mode === "top") dy = bounds.y - b.y;
    else if (mode === "middle") dy = bounds.y + bounds.height / 2 - (b.y + b.height / 2);
    else dy = bounds.y + bounds.height - (b.y + b.height);
    result[id] = { dx, dy };
  }
  return result;
}
