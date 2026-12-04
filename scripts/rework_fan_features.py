#!/usr/bin/env python3
"""Rework fan-features.ts: the AI Translate pill becomes a real toggle for the
app's own aiTranslateStore (via the fanBridge window events), and the old
fan-side translate panel — the "island" the owner reported — is removed along
with its now-dead helpers (lyrics registry, parser, modal layer, tick).
Idempotent-ish: every anchor must appear exactly once or the script aborts
without writing."""
import sys

path = "/home/z/my-project/liner-app/web-beta/fan-features.ts"
src = open(path).read()


def cut(start: str, end: str, label: str) -> None:
    """Remove start..end inclusive (single occurrences each)."""
    global src
    if src.count(start) != 1:
        sys.exit(f"FATAL: anchor start {label!r} appears {src.count(start)}x")
    if src.count(end) != 1:
        sys.exit(f"FATAL: anchor end {label!r} appears {src.count(end)}x")
    i = src.index(start)
    j = src.index(end)
    if j < i:
        sys.exit(f"FATAL: end anchor {label!r} before start")
    src = src[:i] + src[j + len(end):]
    print(f"cut {label}: {j + len(end) - i} chars")


# 1) playback position listeners + currentPositionSec (panel scroll sync only)
cut(
    "// ---------------------------------------------------------------------------\n"
    "// playback position — capture-phase media listeners (any <audio> element)\n"
    "// ---------------------------------------------------------------------------\n",
    "function currentPositionSec(): number {\n"
    "  if (pos.dur > 0 || pos.t > 0) return pos.t;\n"
    "  return w.__linerFanState ? w.__linerFanState.positionMs / 1000 : 0;\n"
    "}\n\n",
    "pos block",
)

# 2) lyrics parsing + registry (only the panel consumed it)
cut(
    "// ---------------------------------------------------------------------------\n"
    "// lyrics parsing (LRC + TTML + plain)\n"
    "// ---------------------------------------------------------------------------\n",
    "function registerLyrics(fan: FanLyrics): void {\n"
    "  if (!w.__linerFanLyrics) w.__linerFanLyrics = new Map();\n"
    "  w.__linerFanLyrics.set(fan.trackId, fan);\n"
    "  doc.dispatchEvent(new CustomEvent(\"liner-web-lyrics\", { detail: fan.trackId }));\n"
    "}\n\n",
    "lyrics parsing",
)

# 3) shared modal layer (panel only)
cut(
    "// ---------------------------------------------------------------------------\n"
    "// shared modal layer\n"
    "// ---------------------------------------------------------------------------\n",
    "function closeLayer(): void {\n"
    "  backdrop?.remove();\n"
    "  activePanel?.remove();\n"
    "  backdrop = null;\n"
    "  activePanel = null;\n"
    "}\n\n",
    "modal layer",
)

# 4) the whole translate system: LANGS .. openTranslate (the island panel)
cut(
    "// ---------------------------------------------------------------------------\n"
    "// 2) AI translate\n"
    "// ---------------------------------------------------------------------------\n",
    "  panel.addEventListener(\"scroll\", () => { userScrolledAt = Date.now(); }, true);\n"
    "  translatePanel = panel;\n"
    "  openLayer(panel);\n"
    "  renderTranslatePanel();\n"
    "}\n",
    "translate panel",
)

# 5) the panel tick + liner-web-lyrics listener
cut(
    "// ---------------------------------------------------------------------------\n"
    "// lyrics + translate panel tick (consume shim-sniffed lyrics, keep the\n"
    "// translate panel in step with the song)\n"
    "// ---------------------------------------------------------------------------\n",
    "// new lyrics for the current track → refresh the translate panel\n"
    "doc.addEventListener(\"liner-web-lyrics\", (e) => {\n"
    "  const id = (e as CustomEvent<string>).detail;\n"
    "  if (translatePanel && activePanel === translatePanel && currentTrackId() === id) renderTranslatePanel();\n"
    "});\n\n",
    "panel tick",
)

# 6) boot(): the warmer nudge goes away, the old-theme sweep stays
old_boot = """  window.addEventListener("resize", scheduleScan);
  // fresh lyrics for the current track as soon as the app reports one
  setTimeout(() => {
    doc.dispatchEvent(new CustomEvent("liner-web-state"));
  }, 3000);
  // a theme picked in an older build dies here — the app's original canvas
"""
new_boot = """  window.addEventListener("resize", scheduleScan);
  // a theme picked in an older build dies here — the app's original canvas
"""
if src.count(old_boot) != 1:
    sys.exit(f"FATAL: boot anchor appears {src.count(old_boot)}x")
src = src.replace(old_boot, new_boot)
print("cut boot warmer nudge")

# 7) injectAiCorner → the toggle pill
old_corner = """/** AI Translate sits in the top-right corner of the fullscreen player, the
 * mirror of the close notch. The fork's own app-side notch never showed on
 * the real page, so this chip is THE button — no veto, no fallback logic. */
function injectAiCorner(host: HTMLElement): void {
  if (doc.querySelector('[data-liner-fan="ai-corner"]')) return;
  host.appendChild(
    el("div", { "data-liner-fan": "ai-corner", class: "lf-corner" },
      el("div", { class: "lf-glass" }, notchChip("AI Translate", ICON_TRANSLATE, openTranslate))),
  );
}"""
new_corner = """/** AI Translate sits in the top-right corner of the fullscreen player, the
 * mirror of the close notch. It TOGGLES the app's own AI translate feature —
 * the same store Settings → AI Translate drives: the click dispatches
 * liner-ai-translate-toggle, the renderer's fanBridge flips the store and
 * mirrors the state back as liner-ai-translate-state. (The old fan-side
 * translate panel was an island: clicking it never affected the actual
 * translation — the owner's report.) */
function injectAiCorner(host: HTMLElement): void {
  if (doc.querySelector('[data-liner-fan="ai-corner"]')) return;
  const chip = notchChip("AI Translate", ICON_TRANSLATE, () => {
    window.dispatchEvent(new Event("liner-ai-translate-toggle"));
  });
  const sync = (): void => {
    const on = w.__linerAiTranslateEnabled === true;
    chip.classList.toggle("on", on);
    chip.setAttribute("aria-pressed", on ? "true" : "false");
  };
  window.addEventListener("liner-ai-translate-state", sync);
  sync();
  host.appendChild(
    el("div", { "data-liner-fan": "ai-corner", class: "lf-corner" },
      el("div", { class: "lf-glass" }, chip)),
  );
}"""
if src.count(old_corner) != 1:
    sys.exit(f"FATAL: corner anchor appears {src.count(old_corner)}x")
src = src.replace(old_corner, new_corner)
print("rewrote injectAiCorner as the native toggle")

open(path, "w").write(src)
print("fan-features.ts reworked")
