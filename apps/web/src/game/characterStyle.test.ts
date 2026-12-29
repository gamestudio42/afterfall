import { describe, expect, it } from "vitest";
import { resolveCharacterStyle } from "./characterStyle";

describe("character preference", () => {
  it("retains the original default and ignores invalid values", () => {
    expect(resolveCharacterStyle(null, null)).toBe("current");
    expect(resolveCharacterStyle("unknown", "unknown")).toBe("current");
  });
  it("remembers the preview and allows explicit comparison links in either direction", () => {
    expect(resolveCharacterStyle(null, "reference")).toBe("reference");
    expect(resolveCharacterStyle("unknown", "reference")).toBe("reference");
    expect(resolveCharacterStyle("current", "reference")).toBe("current");
    expect(resolveCharacterStyle("reference", "current")).toBe("reference");
  });
});
