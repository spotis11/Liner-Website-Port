#!/usr/bin/env python3
"""v2.2.2 patch batch:

1. timing.ts — subtitleHighlight(): the whole translation row sweeps and
   glows riding the LINE's own timing (same swipe/glow math as word tokens),
   so the AI translation visibly sings in sync instead of sitting static.
2. drawLine.ts — subtitle rows render through drawToken with that highlight
   (base 0.6 under a sweeping full-white + glow); inactive/untimed rows stay
   exactly as before.
3. FullscreenPlayer.tsx — the Lyrics on/off pill moves INTO the top-left
   notch, right next to the collapse (close) arrow; the floating bottom-left
   pill is gone (it sat on top of the volume slider).
"""
import pathlib, sys

ROOT = pathlib.Path("/home/z/my-project/liner-app/src")
fails = []


def patch(path, old, new):
    p = ROOT / path
    text = p.read_text(encoding="utf-8")
    if new in text and old not in text:
        print(f"SKIP  {path} (already patched)")
        return
    if old not in text:
        fails.append(f"{path}: pattern not found:\n---\n{old}\n---")
        return
    p.write_text(text.replace(old, new, 1), encoding="utf-8")
    print(f"OK    {path}")


# --- 1. timing.ts: line-timed highlight for subtitle rows -------------------
patch(
    "features/lyrics/canvas/timing.ts",
    "export { lineExitMs };",
    """/**
 * Whole-row highlight for subtitle rows (native / AI translations): the
 * sweep and glow ride the LINE's own timing instead of per-word timings,
 * so the translation visibly sings in sync with its original line.
 * Null before the line starts; rides exitFade after it ends.
 */
export function subtitleHighlight(
  line: LyricLineModel,
  timeMs: number,
  now: number,
): TokenHighlight | null {
  const exit = lineExitMs(line);
  if (timeMs < line.startMs || line.startMs > exit) return null;
  const elapsed = timeMs - line.startMs;
  if (timeMs >= exit) {
    const opacity = exitFade(line, timeMs, now);
    if (opacity <= 0) return null;
    return {
      opacity,
      solid: SWIPE_START_TO,
      clear: SWIPE_START_TO,
      glowRem: 0,
    };
  }
  // one virtual token spanning the whole line
  const row: LyricToken = {
    text: "",
    startMs: line.startMs,
    durationMs: Math.max(1, line.durationMs || exit - line.startMs),
    background: false,
    space: false,
  };
  const solid = sweepAt(row, elapsed);
  return {
    opacity: 1,
    solid,
    clear: solid + SWIPE_WIDTH,
    glowRem: glowAt(row, elapsed),
  };
}

export { lineExitMs };""",
)

# --- 2. drawLine.ts: subtitle through drawToken with the highlight ----------
patch(
    "features/lyrics/canvas/drawLine.ts",
    """  if (layout.subtitle.length === 0) return;
  ctx.font = subtitleFont(type);
  ctx.fillStyle = white(SUBTITLE_ALPHA);
  for (const text of layout.subtitle) {
    ctx.fillText(
      text.text,
      text.x,
      Math.round((top + text.baseline) * dpr) / dpr,
    );
  }
}""",
    """  if (layout.subtitle.length === 0) return;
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
}""",
)

# drawLine.ts import
patch(
    "features/lyrics/canvas/drawLine.ts",
    'import { tokenHighlight } from "./timing";',
    'import { subtitleHighlight, tokenHighlight } from "./timing";',
)

# --- 3. FullscreenPlayer: pill into the top-left notch ----------------------
# Atomic move: capture the whole bottom-left pill block, delete it, and
# re-insert the button inside the top-left notch after the close arrow.
import re

fp = ROOT / "features/player/ui/FullscreenPlayer.tsx"
text = fp.read_text(encoding="utf-8")

MARK = "      {/* lyrics on/off pill (website-port fork feature) — bottom-left glass notch */}"
END = "\n      )}\n"
start = text.find(MARK)
if start == -1 and "beside the close arrow" in text:
    print("SKIP  FullscreenPlayer.tsx (already moved)")
elif start == -1:
    fails.append("FullscreenPlayer.tsx: bottom-left pill marker not found")
else:
    end = text.find(END, start)
    if end == -1:
        fails.append("FullscreenPlayer.tsx: pill block end not found")
    else:
        block = text[start : end + len(END)]
        # the button lives at Notch > button; extract from '<button' to its
        # matching close — the block has exactly one <button ...> ... </button>
        m = re.search(r"(\n            <button\n.*\n            </button>\n)", block, re.S)
        if not m:
            fails.append("FullscreenPlayer.tsx: button extraction failed")
        else:
            button = m.group(1)
            # dedent two levels (was Notch>div nesting, now sits beside the
            # close button inside the top notch): 12 spaces -> 10
            button = "\n".join(
                (line[2:] if line.startswith("          ") else line)
                for line in button.split("\n")
            )
            anchor = "          </button>\n        </Notch>"  # close button + notch close
            if anchor not in text[:start]:
                fails.append("FullscreenPlayer.tsx: top-notch anchor not found")
            else:
                text = text.replace(anchor, "          </button>" + button + "        </Notch>", 1)
                text = text[:start] + text[start + len(block):]
                fp.write_text(text, encoding="utf-8")
                print("OK    FullscreenPlayer.tsx (pill moved beside close arrow)")

print()
if fails:
    print("FAILURES:")
    for f in fails:
        print(" *", f)
    sys.exit(1)
print("patches applied — finish the pill move (indent + close tags) manually")
