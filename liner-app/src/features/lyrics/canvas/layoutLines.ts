import {
  backgroundFont,
  mainFont,
  SUBTITLE_GAP,
  SUBTITLE_SCALE,
  subtitleFont,
} from "./fonts";
import { isRtl } from "./direction";
import { layoutBlock, type BlockFrame } from "./layoutBlock";
import type { TextMeasure } from "./textMeasure";
import type {
  LineLayout,
  LyricLineModel,
  LyricsTypography,
  PlacedText,
} from "./types";
import { alignOffset, rowExtents, wrapRuns, type Run } from "./wrapRuns";

export interface LayoutFrame extends BlockFrame {
  top: number;
}

function layoutSubtitleRows(
  text: string,
  line: LyricLineModel,
  measure: TextMeasure,
  type: LyricsTypography,
  frame: LayoutFrame,
  top: number,
): { items: PlacedText[]; rows: number } {
  if (!text) return { items: [], rows: 0 };
  const font = subtitleFont(type);
  const chunks = text.match(/\S+\s*/g) ?? [];
  const runs: Run[] = chunks.map((chunk) => ({
    width: measure.width(font, chunk),
    inkWidth: measure.width(font, chunk.trimEnd()),
    breakAfter: true,
  }));
  const placed = wrapRuns(runs, frame.width);
  const extents = rowExtents(runs, placed);
  // a wrapped row (translation or romanization) aligns and mirrors by ITS
  // OWN script — a Filipino translation under an Arabic line stays
  // left-to-right, an Arabic one under an English line mirrors right-to-left
  const rowRtl = isRtl(text);
  const align = rowRtl && line.align === "start" ? "end" : line.align;
  const rowHeight = type.size * SUBTITLE_SCALE * 1.3;
  const items = placed.map((item): PlacedText => {
    const ink = runs[item.index].inkWidth;
    const rowWidth = extents[item.row];
    const logical = rowRtl ? rowWidth - item.x - ink : item.x;
    return {
      text: chunks[item.index].trimEnd(),
      x: frame.left + alignOffset(align, rowWidth, frame.width) + logical,
      baseline: top + item.row * rowHeight + rowHeight * 0.78,
      rtl: rowRtl,
    };
  });
  return { items, rows: extents.length };
}

function layoutSung(
  line: LyricLineModel,
  measure: TextMeasure,
  type: LyricsTypography,
  frame: LayoutFrame,
  top: number,
): LineLayout {
  const font = mainFont(type);
  const ascent = Math.round(measure.ascent(font));
  const descent = Math.round(measure.descent(font));
  const baselineInRow =
    Math.floor((type.lineHeight - ascent - descent) / 2) + ascent;
  const rowBaseline = (row: number) =>
    type.paddingY + row * type.lineHeight + baselineInRow;
  const main = layoutBlock(
    line,
    line.tokens.filter((token) => token.space || !token.background),
    font,
    measure,
    frame,
    rowBaseline,
  );
  const background = layoutBlock(
    line,
    line.tokens.filter((token) => token.space || token.background),
    backgroundFont(type),
    measure,
    frame,
    (row) => rowBaseline(main.rows + row),
  );
  const rows = main.rows + background.rows;
  const textBottom = type.paddingY + rows * type.lineHeight;
  // two stacked secondary rows: the translation subtitle first, then the
  // Romanize row (each present only when its text exists)
  const subtitle = layoutSubtitleRows(
    line.subtitle ?? "",
    line,
    measure,
    type,
    frame,
    textBottom + SUBTITLE_GAP,
  );
  const subtitleHeight =
    subtitle.rows > 0
      ? SUBTITLE_GAP + subtitle.rows * type.size * SUBTITLE_SCALE * 1.3
      : 0;
  const romanized = layoutSubtitleRows(
    line.romanized ?? "",
    line,
    measure,
    type,
    frame,
    textBottom + subtitleHeight + SUBTITLE_GAP,
  );
  const romanizedHeight =
    romanized.rows > 0
      ? SUBTITLE_GAP + romanized.rows * type.size * SUBTITLE_SCALE * 1.3
      : 0;
  return {
    line,
    top,
    height: textBottom + subtitleHeight + romanizedHeight + type.paddingY,
    tokens: [...main.tokens, ...background.tokens],
    subtitle: subtitle.items,
    romanized: romanized.items,
  };
}

export function layoutLines(
  lines: LyricLineModel[],
  measure: TextMeasure,
  type: LyricsTypography,
  frame: LayoutFrame,
): LineLayout[] {
  let top = frame.top;
  return lines.map((line): LineLayout => {
    const layout = line.instrumental
      ? {
          line,
          top,
          height: type.paddingY * 2 + type.size,
          tokens: [],
          subtitle: [],
          romanized: [],
        }
      : layoutSung(line, measure, type, frame, top);
    top += layout.height;
    return layout;
  });
}
