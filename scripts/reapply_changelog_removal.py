#!/usr/bin/env python3
"""Re-applies the changelog-feature removal (from commit a07da595) onto the
reworked fan-features.ts from origin/main (e6cc5569). Content-anchored, so
line drift between the two versions doesn't matter."""
import re, sys

PATH = "/home/z/my-project/liner-app/web-beta/fan-features.ts"
lines = open(PATH).read().splitlines(keepends=True)

def find(pred, start=0):
    for i in range(start, len(lines)):
        if pred(lines[i]):
            return i
    raise SystemExit(f"anchor not found after line {start}")

# --- 1) replace the changelog section (banner + code) with the shared-modal
#        layer banner; keep let backdrop...openLayer...closeLayer untouched
i_ch = find(lambda l: l.startswith("// 1) changelog"))
banner_start = i_ch - 1          # the "// ---" line above it
i_backdrop = find(lambda l: l.startswith("let backdrop: HTMLDivElement"))
modal_banner = [
    "// ---------------------------------------------------------------------------\n",
    "// shared modal layer\n",
    "// ---------------------------------------------------------------------------\n",
]
lines[banner_start:i_backdrop] = modal_banner

# --- 2) native injections banner gains the explanatory lines
i_native = find(lambda l: l.startswith("// native injections"))
comment = [
    "// (the changelog sidebar button lives in the app itself now — the fan layer\n",
    "// used to inject a second one and the rail showed the changelog twice)\n",
]
lines[i_native + 1:i_native + 1] = comment

# --- 3) remove buildSidebarItem (doc comment .. closing brace, up to
#        let tooltipNode) together with the tooltip helpers
i_doc = find(lambda l: l.startswith("/** Beta nav-rail icon button"))
i_tip = find(lambda l: l.startswith("let tooltipNode: HTMLElement"))
i_refresh = find(lambda l: l.startswith("function refreshSidebarDot"))
# tooltip helpers run from let tooltipNode up to refreshSidebarDot's doc gap;
# keep ONE blank line between the removal edges
lines[i_doc:i_refresh] = []

# --- 4) remove refreshSidebarDot + injectSidebar (up to offsetPillContainer doc)
i_pill = find(lambda l: l.startswith("/** The fullscreen player's top-center"))
i_refresh = find(lambda l: l.startswith("function refreshSidebarDot"))
lines[i_refresh:i_pill] = []

# --- 5) remove the injectSidebar() call inside scanDom
i_call = find(lambda l: l.strip() == "injectSidebar();")
del lines[i_call]

# --- 6) remove ICON_HISTORY (const line + its string line)
i_icon = find(lambda l: l.startswith("const ICON_HISTORY"))
del lines[i_icon:i_icon + 2]

# --- collapse runs of blank lines to a single blank (removal artifacts only)
out, blank_run = [], 0
for l in lines:
    if l.strip() == "":
        blank_run += 1
        if blank_run == 1:
            out.append(l)
    else:
        blank_run = 0
        out.append(l)
text = "".join(out)

for banned in ["ICON_HISTORY", "injectSidebar", "refreshSidebarDot",
               "openChangelog", "loadChangelog", "changelogUnseen",
               "SEEN_KEY", "showTooltip", "tooltipNode", "buildSidebarItem",
               '"changelog"']:
    if banned in text:
        hits = [n + 1 for n, l in enumerate(text.splitlines()) if banned in l]
        sys.exit(f"leftover reference {banned!r} at lines {hits[:6]}")
if "openLayer" not in text or "closeLayer" not in text:
    sys.exit("shared modal layer lost")

open(PATH, "w").write(text)
print("fan-features.ts surgery OK:", len(text.splitlines()), "lines")
