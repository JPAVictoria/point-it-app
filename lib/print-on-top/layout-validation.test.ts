import { describe, expect, it } from "vitest";
import { createEmptyLayout, createTextField } from "./factory";
import {
  LayoutValidationError,
  MAX_FIELDS,
  parseAuthorName,
  parseLayoutContent,
  parseLayoutId,
} from "./layout-validation";

const LAYOUT_ID = "0b6a3c2e-6f1d-4c55-9f0e-2b8f1a7d9c11";
const IMAGE_ID = "5d2c9a1e-3b4f-4a6d-8e7c-1f2a3b4c5d6e";

function validContent() {
  const layout = createEmptyLayout("Invoice");
  layout.fields = [createTextField(10, 20)];
  return {
    name: layout.name,
    page: layout.page,
    fields: layout.fields,
    background: {
      storagePath: `${LAYOUT_ID}/${IMAGE_ID}.png`,
      thumbnailPath: `${LAYOUT_ID}/${IMAGE_ID}.thumb.jpg`,
      naturalWidthPx: 1700,
      naturalHeightPx: 2200,
      fitMode: "contain",
      frame: { x: 0, y: 0, width: 612, height: 792 },
    },
  };
}

describe("parseLayoutContent", () => {
  it("accepts a well-formed layout and keeps only known keys", () => {
    const input = { ...validContent(), id: "spoofed", version: 99, extra: "dropped" };
    const parsed = parseLayoutContent(input, LAYOUT_ID);
    expect(Object.keys(parsed).sort()).toEqual(["background", "fields", "name", "page"]);
    expect(parsed.fields).toHaveLength(1);
    expect(parsed.background?.frame?.width).toBe(612);
  });

  it("allows a layout without an image", () => {
    expect(parseLayoutContent({ ...validContent(), background: null }, LAYOUT_ID).background).toBeNull();
  });

  it("keeps the image lock, and treats a missing or non-true lock as unlocked", () => {
    const locked = { ...validContent(), background: { ...validContent().background, locked: true } };
    expect(parseLayoutContent(locked, LAYOUT_ID).background?.locked).toBe(true);
    expect(parseLayoutContent(validContent(), LAYOUT_ID).background?.locked).toBeUndefined();
    const junk = { ...validContent(), background: { ...validContent().background, locked: "yes" } };
    expect(parseLayoutContent(junk, LAYOUT_ID).background?.locked).toBeUndefined();
  });

  it("rejects image paths outside the layout's own folder", () => {
    const content = validContent();
    content.background.storagePath = `11111111-1111-1111-1111-111111111111/${IMAGE_ID}.png`;
    expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(LayoutValidationError);
  });

  it("rejects path traversal in the thumbnail path", () => {
    const content = validContent();
    content.background.thumbnailPath = `${LAYOUT_ID}/../secrets.thumb.jpg`;
    expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(/thumbnail/);
  });

  it("rejects a blank name, bad numbers and unknown fonts", () => {
    expect(() => parseLayoutContent({ ...validContent(), name: "   " }, LAYOUT_ID)).toThrow(/empty/);
    const badPage = validContent();
    badPage.page = { ...badPage.page, widthPt: Number.NaN };
    expect(() => parseLayoutContent(badPage, LAYOUT_ID)).toThrow(/widthPt/);
    const badFont = validContent();
    badFont.fields = [{ ...badFont.fields[0], fontFamily: "Comic-Sans" as never }];
    expect(() => parseLayoutContent(badFont, LAYOUT_ID)).toThrow(/fontFamily/);
  });

  it("caps the number of fields", () => {
    const content = validContent();
    content.fields = Array.from({ length: MAX_FIELDS + 1 }, () => createTextField(0, 0));
    expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(/at most/);
  });
});

describe("small parsers", () => {
  it("validates layout ids", () => {
    expect(parseLayoutId(LAYOUT_ID)).toBe(LAYOUT_ID);
    expect(() => parseLayoutId("1; drop table layouts")).toThrow(LayoutValidationError);
  });

  it("normalizes author names", () => {
    expect(parseAuthorName("  Ana  ")).toBe("Ana");
    expect(parseAuthorName("   ")).toBeNull();
    expect(parseAuthorName(undefined)).toBeNull();
    expect(() => parseAuthorName("x".repeat(61))).toThrow();
  });
});

describe("date format", () => {
  it("keeps a field's date format and treats a blank one as none", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], dateFormat: "MMMM/DD/YY" };
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].dateFormat).toBe("MMMM/DD/YY");
    content.fields[0] = { ...content.fields[0], dateFormat: "" };
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].dateFormat).toBeUndefined();
  });

  it("rejects an oversized date format", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], dateFormat: "Y".repeat(51) };
    expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(LayoutValidationError);
  });
});

describe("max characters", () => {
  it("keeps a whole-number limit and rejects fractions", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], maxChars: 30 };
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].maxChars).toBe(30);
    content.fields[0] = { ...content.fields[0], maxChars: 2.5 };
    expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(LayoutValidationError);
  });
});

describe("field groups", () => {
  it("keeps a valid group and defaults the demo rows", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], group: { key: "orderItems", rowSpacing: 18, maxRows: 10 } } as never;
    const group = parseLayoutContent(content, LAYOUT_ID).fields[0].group;
    expect(group).toEqual({ key: "orderItems", rowSpacing: 18, maxRows: 10, previewRows: 3 });
  });

  it("rejects a blank key, a zero spacing and a fractional max", () => {
    for (const group of [
      { key: "  ", rowSpacing: 18 },
      { key: "a", rowSpacing: 0 },
      { key: "a", rowSpacing: 18, maxRows: 2.5 },
    ]) {
      const content = validContent();
      content.fields[0] = { ...content.fields[0], group } as never;
      expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(LayoutValidationError);
    }
  });
});

describe("template", () => {
  it("keeps a field's template and treats a blank one as none", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], template: "OS#: ${orderSlipNumber}" } as never;
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].template).toBe("OS#: ${orderSlipNumber}");
    content.fields[0] = { ...content.fields[0], template: "" } as never;
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].template).toBeUndefined();
  });
});

describe("line spacing", () => {
  it("keeps a positive spacing and rejects zero", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], lineSpacing: 24 } as never;
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].lineSpacing).toBe(24);
    content.fields[0] = { ...content.fields[0], lineSpacing: 0 } as never;
    expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(LayoutValidationError);
  });
});

describe("link id", () => {
  it("keeps a field's link id and treats a blank one as none", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], linkId: "g1" } as never;
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].linkId).toBe("g1");
    content.fields[0] = { ...content.fields[0], linkId: "" } as never;
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].linkId).toBeUndefined();
  });
});

describe("follow", () => {
  it("keeps a valid follow and rejects a blank key or a missing row count", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], follow: { key: "orderItems", baseRows: 5 } } as never;
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].follow).toEqual({ key: "orderItems", baseRows: 5 });
    for (const follow of [{ key: " ", baseRows: 5 }, { key: "a" }, { key: "a", baseRows: 0 }]) {
      content.fields[0] = { ...content.fields[0], follow } as never;
      expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(LayoutValidationError);
    }
  });
});

describe("number format", () => {
  it("keeps a valid format and rejects an unknown kind or too many decimals", () => {
    const content = validContent();
    content.fields[0] = { ...content.fields[0], numberFormat: { kind: "php", decimals: 2 } } as never;
    expect(parseLayoutContent(content, LAYOUT_ID).fields[0].numberFormat).toEqual({ kind: "php", decimals: 2, symbol: undefined });
    for (const numberFormat of [{ kind: "bitcoin" }, { kind: "number", decimals: 11 }, { kind: "number", decimals: 1.5 }]) {
      content.fields[0] = { ...content.fields[0], numberFormat } as never;
      expect(() => parseLayoutContent(content, LAYOUT_ID)).toThrow(LayoutValidationError);
    }
  });
});
