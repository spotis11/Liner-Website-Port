import { drawToken, white } from "./drawWord";
import { backgroundFont, mainFont, subtitleFont } from "./fonts";
import { tokenHighlight } from "./timing";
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
  // AI translations sing word-by-word: layoutSubtitle already places each
  // subtitle word separately, so word i maps onto the original sung word at
  // the same fractional position and rides ITS timing through the same
  // tokenHighlight sweep + glow the main words get. Before the line starts
  // and on untimed sheets words keep the static resting alpha.
  const sung = line.tokens.filter(
    (token) => !token.space && !token.background,
  );
  const words = layout.subtitle.length;
  layout.subtitle.forEach((word, index) => {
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
    }
    const synthetic = {
      text: word.text,
      startMs: source.startMs,
      durationMs: Math.max(1, source.durationMs),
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
