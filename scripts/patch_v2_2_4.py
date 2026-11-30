#!/usr/bin/env python3
"""v2.2.4 patch batch:

1. RTL subtitles — "the translation is reading backwards (arabic)":
   the canvas laid subtitle rows out with the ORIGINAL line's direction
   (line.rtl), so a Filipino translation riding an Arabic line got mirrored
   word order (visually reversed), and an Arabic translation under an
   English line would read left-to-right. Subtitle rows now lay out, wrap,
   align and sweep by the TRANSLATION'S OWN script (first strong character),
   exactly like the main line does for its own script.
   - new canvas/direction.ts — shared isRtl() (moved out of buildLines)
   - types.ts — PlacedText carries its own rtl flag
   - layoutLines.ts — subtitle mirror/align by subtitle direction
   - drawLine.ts — per-word ctx.direction + sweep direction from that flag
2. AI Translate settings tab — every settings.ai_translate.* key was missing
   from the locales (raw keys on screen). Full English block added to
   en.json; the translator's en-fallback covers the other 11 locales.
3. changelog — 2.2.4 entry.
"""
import json, pathlib, sys

ROOT = pathlib.Path("/home/z/my-project/liner-app/src")
fails = []


def patch(path, old, new, count=1):
    p = ROOT / path
    text = p.read_text(encoding="utf-8")
    if new in text and old not in text:
        print(f"SKIP  {path}")
        return
    if old not in text:
        fails.append(f"{path}: pattern not found:\n---\n{old[:160]}\n---")
        return
    p.write_text(text.replace(old, new, count), encoding="utf-8")
    print(f"OK    {path}")


# --- 1a. shared direction helper ---------------------------------------------
direction = ROOT / "features/lyrics/canvas/direction.ts"
if not direction.exists():
    direction.write_text(
        '''// Script-direction detection shared by the main line and its subtitle
// rows: a translation must lay out by its OWN script, not by the original
// line's direction (a Filipino translation under an Arabic line reads
// left-to-right; an Arabic one under an English line reads right-to-left).
const RTL =
  /[\\p{Script=Arabic}\\p{Script=Hebrew}\\p{Script=Syriac}\\p{Script=Thaana}\\p{Script=Nko}\\p{Script=Adlam}\\p{Script=Mandaic}\\p{Script=Hanifi_Rohingya}\\p{Script=Samaritan}\\p{Script=Yezidi}\\p{Script=Mende_Kikakui}\\p{Script=Old_Hungarian}]/u;
const LTR =
  /[\\p{Script=Latin}\\p{Script=Greek}\\p{Script=Cyrillic}\\p{Script=Han}\\p{Script=Hangul}\\p{Script=Hiragana}\\p{Script=Katakana}]/u;

/** Direction of the first strong character — the same rule the main line
 * uses for its own words (moved here from buildLines to share). */
export function isRtl(text: string): boolean {
  for (const char of text) {
    if (RTL.test(char)) return true;
    if (LTR.test(char)) return false;
  }
  return false;
}
''',
        encoding="utf-8",
    )
    print("OK    features/lyrics/canvas/direction.ts (new)")
else:
    print("SKIP  features/lyrics/canvas/direction.ts (exists)")

# buildLines uses the shared helper
patch(
    "features/lyrics/canvas/buildLines.ts",
    '''import { lineSyncedParts, tokenize } from "./tokens";''',
    '''import { isRtl } from "./direction";
import { lineSyncedParts, tokenize } from "./tokens";''',
)
# drop the local copies
patch(
    "features/lyrics/canvas/buildLines.ts",
    '''const RTL =
  /[\\p{Script=Arabic}\\p{Script=Hebrew}\\p{Script=Syriac}\\p{Script=Thaana}\\p{Script=Nko}\\p{Script=Adlam}\\p{Script=Mandaic}\\p{Script=Hanifi_Rohingya}\\p{Script=Samaritan}\\p{Script=Yezidi}\\p{Script=Mende_Kikakui}\\p{Script=Old_Hungarian}]/u;
const LTR =
  /[\\p{Script=Latin}\\p{Script=Greek}\\p{Script=Cyrillic}\\p{Script=Han}\\p{Script=Hangul}\\p{Script=Hiragana}\\p{Script=Katakana}]/u;

function alignFor''',
    "function alignFor",
)
patch(
    "features/lyrics/canvas/buildLines.ts",
    '''function isRtl(text: string): boolean {
  for (const char of text) {
    if (RTL.test(char)) return true;
    if (LTR.test(char)) return false;
  }
  return false;
}

''',
    "",
)

# --- 1b. PlacedText carries its own direction --------------------------------
patch(
    "features/lyrics/canvas/types.ts",
    """export interface PlacedText {
  text: string;
  x: number;
  baseline: number;
}""",
    """export interface PlacedText {
  text: string;
  x: number;
  baseline: number;
  /** the subtitle row's own script direction — NOT the original line's */
  rtl: boolean;
}""",
)

# --- 1c. layoutSubtitle: mirror by the subtitle's script ---------------------
patch(
    "features/lyrics/canvas/layoutLines.ts",
    'import { layoutBlock, type BlockFrame } from "./layoutBlock";',
    '''import { isRtl } from "./direction";
import { layoutBlock, type BlockFrame } from "./layoutBlock";''',
)
patch(
    "features/lyrics/canvas/layoutLines.ts",
    """  const placed = wrapRuns(runs, frame.width);
  const extents = rowExtents(runs, placed);
  const align = line.rtl && line.align === "start" ? "end" : line.align;
  const rowHeight = type.size * SUBTITLE_SCALE * 1.3;
  const items = placed.map((item): PlacedText => {
    const ink = runs[item.index].inkWidth;
    const rowWidth = extents[item.row];
    const logical = line.rtl ? rowWidth - item.x - ink : item.x;
    return {
      text: chunks[item.index].trimEnd(),
      x: frame.left + alignOffset(align, rowWidth, frame.width) + logical,
      baseline: top + item.row * rowHeight + rowHeight * 0.78,
    };
  });""",
    """  const placed = wrapRuns(runs, frame.width);
  const extents = rowExtents(runs, placed);
  // the translation wraps, aligns and mirrors by ITS OWN script — a
  // Filipino translation under an Arabic line stays left-to-right, an
  // Arabic one under an English line mirrors right-to-left
  const subtitleRtl = isRtl(line.subtitle ?? "");
  const align = subtitleRtl && line.align === "start" ? "end" : line.align;
  const rowHeight = type.size * SUBTITLE_SCALE * 1.3;
  const items = placed.map((item): PlacedText => {
    const ink = runs[item.index].inkWidth;
    const rowWidth = extents[item.row];
    const logical = subtitleRtl ? rowWidth - item.x - ink : item.x;
    return {
      text: chunks[item.index].trimEnd(),
      x: frame.left + alignOffset(align, rowWidth, frame.width) + logical,
      baseline: top + item.row * rowHeight + rowHeight * 0.78,
      rtl: subtitleRtl,
    };
  });""",
)

# --- 1d. drawLine: per-word direction + sweep direction ----------------------
patch(
    "features/lyrics/canvas/drawLine.ts",
    """  layout.subtitle.forEach((word, index) => {
    const y = Math.round((top + word.baseline) * dpr) / dpr;
    const source = sung[
      words === 1
        ? 0
        : Math.min(
            sung.length - 1,
            Math.round((index * (sung.length - 1)) / (words - 1)),
          )
    ];
    if (!timed || !source) {
      ctx.fillStyle = white(SUBTITLE_ALPHA);
      ctx.fillText(word.text, word.x, y);
      return;
    }""",
    """  layout.subtitle.forEach((word, index) => {
    const y = Math.round((top + word.baseline) * dpr) / dpr;
    // the subtitle row draws and sweeps in ITS OWN direction, not the
    // original line's (see layoutSubtitle / direction.ts)
    ctx.direction = word.rtl ? "rtl" : "ltr";
    const source = sung[
      words === 1
        ? 0
        : Math.min(
            sung.length - 1,
            Math.round((index * (sung.length - 1)) / (words - 1)),
          )
    ];
    if (!timed || !source) {
      ctx.fillStyle = white(SUBTITLE_ALPHA);
      ctx.fillText(word.text, word.x, y);
      return;
    }""",
)
patch(
    "features/lyrics/canvas/drawLine.ts",
    """    const width = Math.max(1, ctx.measureText(word.text).width);
    drawToken(
      { ctx, top, rtl: line.rtl, base: SUBTITLE_ALPHA, remPx: REM_PX, dpr },""",
    """    const width = Math.max(1, ctx.measureText(word.text).width);
    drawToken(
      { ctx, top, rtl: word.rtl, base: SUBTITLE_ALPHA, remPx: REM_PX, dpr },""",
)

print()
if fails:
    print("FAILURES:")
    for f in fails:
        print(" *", f)
    sys.exit(1)
print("part 1 (rtl) applied")
