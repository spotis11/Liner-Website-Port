# Strip the fan lyric-theme/overlay system out of fan-features.ts —
# the fullscreen lyrics become the app's original canvas again.
# Every replacement is anchored on an exact unique string; the script
# fails loudly if any anchor is missing or any symbol survives.
import re, sys

P = "/home/z/my-project/liner-app/web-beta/fan-features.ts"
s = open(P).read()
orig = len(s)

def rep(old, new):
    global s
    n = s.count(old)
    if n != 1:
        print(f"ANCHOR FAIL (count={n}): {old[:70]!r}")
        sys.exit(1)
    s = s.replace(old, new)

# --- CSS: themes overlay block ---
rep("""/* lyric themes overlay */
.lf-overlay{position:fixed;inset:0;z-index:2147482900;display:flex;flex-direction:column;justify-content:center;align-items:center;overflow:hidden;padding:0 6vw;text-align:center;background:radial-gradient(120% 90% at 50% 10%, rgba(0,0,0,.14), rgba(0,0,0,.5))}
.lf-lyrics{max-height:72vh;overflow:hidden;position:relative;width:100%}
.lf-line{transition:opacity .28s,filter .28s,transform .28s;color:#fff;cursor:pointer;padding:.18em 0}
.lf-theme-card{cursor:pointer;border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:10px 12px;text-align:left;background:rgba(255,255,255,.03)}
.lf-theme-card:hover{border-color:rgba(190,255,170,.5)}
.lf-theme-card.on{border-color:#8fe36b;background:rgba(143,227,107,.08)}
.lf-theme-name{font-size:12.5px;font-weight:700;color:#fff}
.lf-theme-cat{font-size:10px;color:#8a8a92;letter-spacing:.06em;text-transform:uppercase}
.lf-theme-preview{font-size:15px;color:#fff;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* fullscreen top notch: the Styles chip and the corner AI Translate pill */""",
    "/* fullscreen top notch: the corner AI Translate pill */")

rep("@media (max-width:640px){.lf-overlay{padding:0 5vw}}\n", "")

# --- the whole section 3 (lyric style themes), header through openStyles ---
m = re.search(r"// -{20,}\n// 3\) lyric style themes\n// -{20,}\n[\s\S]*?(?=\n// -{20,}\n// native injections)", s)
if not m:
    print("ANCHOR FAIL: section 3 header/end")
    sys.exit(1)
s = s[:m.start()] + s[m.end():]

# --- visibility loop: isPlayerVisible dies, loop keeps lyrics ingest + translate scroll ---
rep("""// ---------------------------------------------------------------------------
// fullscreen-player visibility loop (drives the themes overlay)
// ---------------------------------------------------------------------------

function isPlayerVisible(): boolean {
  return betaLyricsCanvases().length > 0;
}

setInterval(() => {""",
    """// ---------------------------------------------------------------------------
// lyrics + translate panel tick (consume shim-sniffed lyrics, keep the
// translate panel in step with the song)
// ---------------------------------------------------------------------------

setInterval(() => {""")

rep("""  syncOverlay();
  if (overlay) tickOverlay();
  if (translatePanel""",
    "  if (translatePanel")

# --- event listeners: overlay refresh blocks die, translate panel refresh stays ---
rep("""// track changed → refresh overlay + warm the lyrics registry
doc.addEventListener("liner-web-state", () => {
  if (!overlay || !overlayTheme) return;
  // a new track drops the previous track's lines, even when the new one has none yet
  const fan = currentLyrics();
  if ((fan?.trackId ?? null) !== (overlayFan?.trackId ?? null)) {
    overlayFan = fan;
    renderOverlay();
  }
});
doc.addEventListener("liner-web-lyrics", (e) => {
  const id = (e as CustomEvent<string>).detail;
  if (overlay && overlayTheme && currentTrackId() === id) {
    overlayFan = w.__linerFanLyrics?.get(id) ?? null;
    renderOverlay();
  }
  if (translatePanel && activePanel === translatePanel && currentTrackId() === id) renderTranslatePanel();
});""",
    """// new lyrics for the current track → refresh the translate panel
doc.addEventListener("liner-web-lyrics", (e) => {
  const id = (e as CustomEvent<string>).detail;
  if (translatePanel && activePanel === translatePanel && currentTrackId() === id) renderTranslatePanel();
});""")

# --- boot: keep the registry-warming dispatch, erase any saved theme choice ---
rep("""  window.addEventListener("resize", scheduleScan);
  // fresh lyrics for the current track as soon as the app reports one
  setTimeout(() => {
    doc.dispatchEvent(new CustomEvent("liner-web-state"));
  }, 3000);
}""",
    """  window.addEventListener("resize", scheduleScan);
  // fresh lyrics for the current track as soon as the app reports one
  setTimeout(() => {
    doc.dispatchEvent(new CustomEvent("liner-web-state"));
  }, 3000);
  // a theme picked in an older build dies here — the app's original canvas
  // is the only fullscreen lyrics from now on
  try { localStorage.removeItem("liner_web_lyric_style"); } catch { /* private mode */ }
}""")

# --- nothing of the theme system may survive ("liner-web-state" legitimately
# remains: the doc header comment and the line-427 lyrics-registry warmer) ---
leftovers = [t for t in ["ThemeDef", "THEMES", "STYLE_KEY", "applyThemeCss",
    "betaLyricsCanvases", "isPlayerVisible", "syncOverlay", "activateOverlay",
    "deactivateOverlay", "tickOverlay", "renderOverlay", "openStyles",
    "scrollOverlayToActive", "wrapChild", "lf-overlay", "lf-lyrics", "lf-line{",
    "lf-theme", "overlay", "overlayTheme", "overlayFan", "SERIF", "MONO"]
    if t in s]
if leftovers:
    print("LEFTOVER SYMBOLS:", leftovers)
    sys.exit(1)

open(P, "w").write(s)
print(f"stripped {orig - len(s)} bytes; fan-features.ts now {len(s)} bytes, {s.count(chr(10)) + 1} lines")
