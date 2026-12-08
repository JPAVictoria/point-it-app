import { describe, expect, it } from "vitest";
import { emptyFrameHistory, redoFrame, recordFrame, undoFrame } from "./frame-history";

const a = { x: 0, y: 0, width: 100, height: 100 };
const b = { x: 10, y: 10, width: 100, height: 100 };
const c = { x: 20, y: 20, width: 100, height: 100 };

describe("frame history", () => {
  it("undoes and redoes each step in order", () => {
    // frame goes undefined → a → b → c, recording before each change
    let h = recordFrame(emptyFrameHistory, undefined);
    h = recordFrame(h, a);
    h = recordFrame(h, b);

    const u1 = undoFrame(h, c);
    expect(u1?.frame).toEqual(b);
    const u2 = undoFrame(u1!.history, b);
    expect(u2?.frame).toEqual(a);
    const u3 = undoFrame(u2!.history, a);
    expect(u3?.frame).toBeUndefined(); // back to the untouched image
    expect(undoFrame(u3!.history, undefined)).toBeNull();

    const r1 = redoFrame(u3!.history, undefined);
    expect(r1?.frame).toEqual(a);
    const r2 = redoFrame(r1!.history, a);
    expect(r2?.frame).toEqual(b);
    const r3 = redoFrame(r2!.history, b);
    expect(r3?.frame).toEqual(c);
    expect(redoFrame(r3!.history, c)).toBeNull();
  });

  it("drops redo steps once a new change is made", () => {
    let h = recordFrame(emptyFrameHistory, a);
    const u = undoFrame(h, b)!;
    expect(u.history.future).toHaveLength(1);
    h = recordFrame(u.history, a);
    expect(h.future).toEqual([]);
    expect(redoFrame(h, b)).toBeNull();
  });

  it("does nothing on an empty history", () => {
    expect(undoFrame(emptyFrameHistory, a)).toBeNull();
    expect(redoFrame(emptyFrameHistory, a)).toBeNull();
  });
});
