import { describe, expect, it } from "vitest";
import { createTextField, duplicateTextFields } from "./factory";
import { expandLinked, linkedIds } from "./linking";

function fields() {
  const [a, b, c, d] = [1, 2, 3, 4].map((n) => ({ ...createTextField(n, n), id: `f${n}` }));
  a.linkId = "g1";
  b.linkId = "g1";
  c.linkId = "g2";
  return [a, b, c, d];
}

describe("linkedIds / expandLinked", () => {
  it("returns the whole group for a grouped field, and just itself otherwise", () => {
    expect(linkedIds(fields(), "f1")).toEqual(["f1", "f2"]);
    expect(linkedIds(fields(), "f3")).toEqual(["f3"]);
    expect(linkedIds(fields(), "f4")).toEqual(["f4"]);
    expect(linkedIds(fields(), "missing")).toEqual([]);
  });

  it("expands a partial selection to whole groups without duplicates", () => {
    expect(expandLinked(fields(), ["f2", "f4"])).toEqual(["f1", "f2", "f4"]);
    expect(new Set(expandLinked(fields(), ["f1", "f2"])).size).toBe(2);
  });
});

describe("duplicateTextFields", () => {
  it("keeps copies grouped with each other but not with the originals", () => {
    const [a, b, c, d] = fields();
    const copies = duplicateTextFields([a, b, d]);
    expect(copies).toHaveLength(3);
    expect(copies[0].linkId).toBeDefined();
    expect(copies[0].linkId).toBe(copies[1].linkId);
    expect(copies[0].linkId).not.toBe(a.linkId);
    expect(copies[2].linkId).toBeUndefined();
    expect(c.linkId).toBe("g2");
  });

  it("gives every copy a fresh id", () => {
    const [a, b] = fields();
    const copies = duplicateTextFields([a, b]);
    expect(copies.map((f) => f.id)).not.toContain(a.id);
    expect(new Set(copies.map((f) => f.id)).size).toBe(2);
  });
});

describe("unique names for new and copied fields", () => {
  it("skips names that are already used", async () => {
    const { createTextField: create, uniqueName } = await import("./factory");
    const taken = ["field1", "field2", "field3"];
    const added = create(0, 0, taken);
    expect(taken).not.toContain(added.name);
    expect(uniqueName("a_copy", ["a_copy", "a_copy2"])).toBe("a_copy3");
    expect(uniqueName("b", [])).toBe("b");
  });

  it("pasting twice gives each copy its own data key", () => {
    const [a, b] = fields();
    const first = duplicateTextFields([a, b], 10, [a.name, b.name]);
    const second = duplicateTextFields([a, b], 20, [a.name, b.name, ...first.map((f) => f.name)]);
    const names = [a.name, b.name, ...first.map((f) => f.name), ...second.map((f) => f.name)];
    expect(new Set(names).size).toBe(names.length);
  });
});
