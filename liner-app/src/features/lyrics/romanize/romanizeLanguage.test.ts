import { describe, expect, it } from "vitest";
import {
  hasNonLatinScript,
  needsRomanization,
} from "./romanizeLanguage";

describe("hasNonLatinScript", () => {
  it("flags the alphabets the option exists for", () => {
    expect(hasNonLatinScript("你好 world")).toBe(true); // Chinese
    expect(hasNonLatinScript("안녕하세요")).toBe(true); // Korean
    expect(hasNonLatinScript("Привет, мир")).toBe(true); // Russian
    expect(hasNonLatinScript("مرحبا بالعالم")).toBe(true); // Arabic
    expect(hasNonLatinScript("こんにちは")).toBe(true); // Japanese kana
    expect(hasNonLatinScript("สวัสดี")).toBe(true); // Thai
    expect(hasNonLatinScript("שלום")).toBe(true); // Hebrew
    expect(hasNonLatinScript("Γειά σου")).toBe(true); // Greek
  });

  it("never flags Latin scripts — accented or not", () => {
    expect(hasNonLatinScript("Pata Pata")).toBe(false);
    expect(hasNonLatinScript("café ñoño über")).toBe(false);
    expect(hasNonLatinScript("Ma-ñi-ka bu-san-ka")).toBe(false);
    expect(hasNonLatinScript("")).toBe(false);
    expect(hasNonLatinScript("123 !!! … (hey)")).toBe(false);
  });
});

describe("needsRomanization", () => {
  it("is true when any line carries a non-Latin alphabet", () => {
    expect(needsRomanization(["la la la", "사랑해요"])).toBe(true);
    expect(needsRomanization(["Привет"])).toBe(true);
  });

  it("is false for pure-Latin sheets, blanks included", () => {
    expect(needsRomanization(["oh yeah", "  ", "la la"])).toBe(false);
    expect(needsRomanization([])).toBe(false);
  });
});
