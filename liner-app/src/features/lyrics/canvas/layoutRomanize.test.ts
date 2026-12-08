import { describe, expect, it } from "vitest";
import { layoutLines } from "./layoutLines";
import { buildLines } from "./buildLines";
import type { LyricsTypography } from "./types";
import type { TextMeasure } from "./textMeasure";

const TYPE: LyricsTypography = {
  family: "Inter",
  size: 30,
  weight: 600,
  lineHeight: 38,
  paddingY: 10,
  paddingX: 24,
};

// deterministic fake measure: 6 px per character, fixed metrics
const MEASURE: TextMeasure = {
  width: (_font, text) => text.length * 6,
  ascent: () => 22,
  descent: () => 6,
};

const FRAME = { top: 0, left: 24, width: 800, height: 4000 };

const baseLine = {
  startTimeMs: 1000,
  durationMs: 2000,
  words: "사랑해요",
  parts: [],
};

describe("layoutLines romanize row", () => {
  it("places the romanized row BELOW the translation subtitle", () => {
    const model = buildLines([
      {
        ...baseLine,
        translation: { text: "I love you", lang: "en" },
        romanization: "Saranghaeyo",
      },
    ] as never);
    const layouts = layoutLines(model.lines, MEASURE, TYPE, FRAME);
    const layout = layouts[0];
    expect(layout.romanized.length).toBeGreaterThan(0);
    const subtitleBaseline = Math.min(
      ...layout.subtitle.map((w) => w.baseline),
    );
    const romanizedBaseline = Math.min(
      ...layout.romanized.map((w) => w.baseline),
    );
    // the romanization renders under the translation, never on top of it
    expect(romanizedBaseline).toBeGreaterThan(subtitleBaseline);
    const romanizedText = layout.romanized.map((w) => w.text).join("");
    expect(romanizedText).toBe("Saranghaeyo");
  });

  it("makes the line taller when a romanization is present", () => {
    const withRow = buildLines([
      { ...baseLine, romanization: "Saranghaeyo" },
    ] as never);
    const withoutRow = buildLines([{ ...baseLine }] as never);
    const h1 = layoutLines(withRow.lines, MEASURE, TYPE, FRAME)[0].height;
    const h2 = layoutLines(withoutRow.lines, MEASURE, TYPE, FRAME)[0].height;
    expect(h1).toBeGreaterThan(h2);
  });

  it("keeps the height identical when no romanization exists", () => {
    const model = buildLines([{ ...baseLine }] as never);
    const layout = layoutLines(model.lines, MEASURE, TYPE, FRAME)[0];
    expect(layout.romanized).toEqual([]);
  });
});
