import { drawToken, white } from "./drawWord";
import { backgroundFont, mainFont, subtitleFont } from "./fonts";
import { subtitleHighlight, tokenHighlight } from "./timing";
import type { LineLayout, LyricsTypography } from "./types";

const INACTIVE_ALPHA = 0.3;
const BACKGROUND_ALPHA = INACTIVE_ALPHA * 0.78;
const SUBTITLE_ALPHA = 0.6;
const REM_PX = 16;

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
  if (layout.subtitle.length === 0) return;
  ctx.font = subtitleFont(type);
  // translation rows sing with their line: same sweep + glow model as the
  // main words, driven by the line's own timing; before the line starts and
  // on untimed sheets the row keeps its static resting alpha
  const highlight = timed ? subtitleHighlight(line, timeMs, now) : null;
  for (const text of layout.subtitle) {
    if (!highlight || highlight.opacity <= 0 || highlight.clear <= 0) {
      ctx.fillStyle = white(SUBTITLE_ALPHA);
      ctx.fillText(
        text.text,
        text.x,
        Math.round((top + text.baseline) * dpr) / dpr,
      );
      continue;
    }
    const width = Math.max(1, ctx.measureText(text.text).width);
    drawToken(
      { ctx, top, rtl: line.rtl, base: SUBTITLE_ALPHA, remPx: REM_PX, dpr },
      {
        token: {
          text: text.text,
          startMs: line.startMs,
          durationMs: line.durationMs,
          background: false,
          space: false,
        },
        x: text.x,
        baseline: text.baseline,
        width,
      },
      highlight,
    );
  }
}
