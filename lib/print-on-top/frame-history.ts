import { ImageFrame } from "./types";

/**
 * Undo/redo for the steps taken while adjusting the background image. A
 * frame is `undefined` until the image has been moved or resized by hand.
 */
export type FrameValue = ImageFrame | undefined;

export interface FrameHistory {
  past: FrameValue[];
  future: FrameValue[];
}

const LIMIT = 100;

export const emptyFrameHistory: FrameHistory = { past: [], future: [] };

/** Call just before a change: remembers `current` so it can be undone, and drops any redo steps. */
export function recordFrame(history: FrameHistory, current: FrameValue): FrameHistory {
  return { past: [...history.past.slice(-(LIMIT - 1)), current], future: [] };
}

/** Steps back; null when there's nothing to undo. */
export function undoFrame(
  history: FrameHistory,
  current: FrameValue
): { history: FrameHistory; frame: FrameValue } | null {
  if (history.past.length === 0) return null;
  const frame = history.past[history.past.length - 1];
  return { history: { past: history.past.slice(0, -1), future: [current, ...history.future] }, frame };
}

/** Steps forward again; null when there's nothing to redo. */
export function redoFrame(
  history: FrameHistory,
  current: FrameValue
): { history: FrameHistory; frame: FrameValue } | null {
  if (history.future.length === 0) return null;
  const [frame, ...future] = history.future;
  return { history: { past: [...history.past, current], future }, frame };
}
