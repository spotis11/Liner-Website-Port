import { drawToken, white } from "./drawWord";
import { backgroundFont, mainFont, subtitleFont } from "./fonts";
import { tokenHighlight } from "./timing";
import { subtitleSlots } from "./subtitleTiming";
import type { LineLayout, LyricsTypography, PlacedText } from "./types";

const INACTIVE_ALPHA = 0.3;
const BACKGROUND_ALPHA = INACTIVE_ALPHA * 0.78;
const SUBTITLE_ALPHA = 0.6;
const REM_PX = 16;

// One secondary row under the main line — the translation subtitle and the
// Romanize row share this drawing path. Words sweep word-by-word in sync
// with the vocals (see subtitleTiming.ts), each row sweeping in its own
// script direction.
function drawSecondaryRow(
  ctx: CanvasRenderingContext2D,
  layout: LineLayout,
  top: number,
  timeMs: number,
  type: LyricsTypography,
  dpr: number,
  now: number,
  timed: boolean,
  items: PlacedText[],
) {
  if (items.length === 0) return;
  const { line } = layout;
  ctx.font = subtitleFont(type);
  // AI translations sing word-by-word. A translation has no per-word timing
  // of its own: when a word map ties each translated word to a sung word, the
  // word sweeps during that sung word; otherwise the words share the line's
  // span by character count (see subtitleTiming.ts). Either way the words
  // sweep and glow in order. Before the line starts and on untimed sheets
  // words keep the static resting alpha.
  const words = items.map((word) => word.text);
  const slots = subtitleSlots(line, words);
  items.forEach((word, index) => {
    const y = Math.round((top + word.baseline) * dpr) / dpr;
    // the row draws and sweeps in ITS OWN direction, not the original
    // line's (see layoutSubtitleRows / direction.ts)
    ctx.direction = word.rtl ? "rtl" : "ltr";
    if (!timed) {
      ctx.fillStyle = white(SUBTITLE_ALPHA);
      ctx.fillText(word.text, word.x, y);
      return;
    }
    const slot = slots[index];
    const synthetic = {
      text: word.text,
      startMs: slot.startMs,
      durationMs: Math.max(1, slot.durationMs),
      background: false,
      space: false,
    };
    const highlight = tokenHighlight(synthetic, line, timeMs, now);
    if (!highlight || highlight.clear <= 0) {
      ctx.fillStyle = white(SUBTITLE_ALPHA);
      ctx.fillText(word.text, word.x, y);
      return;
    }
    const width = Math.max(1, ctx.measureText(word.text).width);
    drawToken(
      { ctx, top, rtl: word.rtl, base: SUBTITLE_ALPHA, remPx: REM_PX, dpr },
      {
        token: synthetic,
        x: word.x,
        baseline: word.baseline,
        width,
      },
      highlight,
    );
  });
}

export function drawLine(
  ctx: CanvasRenderingContext2D,
  layout: LineLayout,
  top: number,
  timeMs: number,
  type: LyricsTypography,
  dpr: number,
  now: number,
  timed = true,
) {
  const { line } = layout;
  ctx.direction = line.rtl ? "rtl" : "ltr";
  let current = "";
  for (const placed of layout.tokens) {
    const background = placed.token.background;
    const font = background ? backgroundFont(type) : mainFont(type);
    if (font !== current) {
      current = font;
      ctx.font = font;
    }
    drawToken(
      {
        ctx,
        top,
        rtl: line.rtl,
        base: background ? BACKGROUND_ALPHA : INACTIVE_ALPHA,
        remPx: REM_PX,
        dpr,
      },
      placed,
      timed ? tokenHighlight(placed.token, line, timeMs, now) : null,
    );
  }
  drawSecondaryRow(
    ctx,
    layout,
    top,
    timeMs,
    type,
    dpr,
    now,
    timed,
    layout.subtitle,
  );
  drawSecondaryRow(
    ctx,
    layout,
    top,
    timeMs,
    type,
    dpr,
    now,
    timed,
    layout.romanized,
  );
}
