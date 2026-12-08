#!/usr/bin/env python3
"""v2.6.3 client patch for the 0.2.20 beta renderer (beta shell pipeline).

Applies the two staged liner-app/src client changes to the committed
renderer bundles, then renames every bundle (content hash -> base64url
name, vite-style) and rewrites every cross-bundle reference so browsers
and service workers can never serve a stale cached chunk:

  1. useLyricsSyncAvailable is widened: a sheet that glows LINE by line
     (one timed block per line, e.g. Pata Pata) must still offer the
     Liner Sync pill — only >=2 individually-timed word parts of a line
     count as word-synced now.
  2. CJK syllable walking: runs of Hangul syllables / kana morae / Han
     ideographs inside a chunk are split character by character so the
     highlight moves one syllable at a time (splitPart + lineSyncedParts).

Mirrors the staged source in liner-app/src/features/lyrics
(ui/LyricsSyncButton.tsx + canvas/tokens.ts).
"""
import base64
import hashlib
import os
import re
import sys

ASSETS = "/home/z/my-project/liner-app/beta-renderer/dist/assets"
INDEX_HTML = "/home/z/my-project/liner-app/beta-renderer/dist/index.html"

# ---------------------------------------------------------------- patch 1
PLAYER = os.path.join(ASSETS, "player-ClLphWLx.js")
src = open(PLAYER, encoding="utf-8").read()

# helper name must not exist yet
helper = "Jq"
assert re.search(r"\b%s\s*\(" % helper, src) is None, "helper name collision"

old_sync = (
    "a=t.some(e=>(e.startTimeMs??0)>0||(e.durationMs??0)>0||(e.parts??[]).some("
    "e=>(e.durationMs??0)>0&&typeof e.words==`string`&&e.words.trim()!==``))"
    "||e.some(e=>e.provider===`Evi Sync`)"
)
new_sync = (
    "a=t.some(e=>(e.parts??[]).filter(e=>(e.durationMs??0)>0"
    "&&typeof e.words==`string`&&e.words.trim()!==``).length>=2)"
    "||e.some(e=>e.provider===`Evi Sync`)"
)
assert src.count(old_sync) == 1, "sync-availability anchor not unique: %d" % src.count(old_sync)
src = src.replace(old_sync, new_sync)

old_split = "function Dp(e){let t=e.words.match(/\\s+|\\S+/gu)??[],n="
new_split = (
    "function %s(e){if(Ep.test(e))return[e];let t=[],n=\"\";for(let r of e){"
    "let i=r.codePointAt(0)??0;"
    "if(i>=4352&&i<=4607||i>=12352&&i<=12543||i>=12592&&i<=12687||"
    "i>=13312&&i<=19903||i>=19968&&i<=40959||i>=43360&&i<=43391||"
    "i>=44032&&i<=55295||i>=63744&&i<=64255){n&&(t.push(n),n=\"\");t.push(r)}"
    "else n+=r}return n&&t.push(n),t}"
    "function Dp(e){let t=(e.words.match(/\\s+|\\S+/gu)??[]).flatMap(%s),n="
) % (helper, helper)
assert src.count(old_split) == 1, "splitPart anchor not unique: %d" % src.count(old_split)
src = src.replace(old_split, new_split)

old_line = (
    "function Op(e,t){let n=0;return(e.match(/\\s+|\\S+/gu)??[]).map(e=>{"
    "let r={startTimeMs:t+n*Tp,words:e,durationMs:0};return Ep.test(e)||(n+=1),r})"
)
new_line = (
    "function Op(e,t){let n=0;return(e.match(/\\s+|\\S+/gu)??[]).flatMap(e=>{"
    "let r=%s(e).map(e=>({startTimeMs:t+n*Tp,words:e,durationMs:0}));"
    "return Ep.test(e)||(n+=r.length),r})"
) % helper
assert src.count(old_line) == 1, "lineSyncedParts anchor not unique: %d" % src.count(old_line)
src = src.replace(old_line, new_line)

open(PLAYER, "w", encoding="utf-8").write(src)
print("patched player-ClLphWLx.js: sync pill widened + CJK syllable split (%d chars)" % len(src))

# ---------------------------------------------------------------- rename
js_files = sorted(f for f in os.listdir(ASSETS) if f.endswith(".js"))
mapping = {}
for name in js_files:
    data = open(os.path.join(ASSETS, name), "rb").read()
    h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
    stem, _ = os.path.splitext(name)
    prefix = stem.rsplit("-", 1)[0] if "-" in stem else stem
    new_name = "%s-%s.js" % (prefix, h[:8])
    mapping[name] = new_name

changed = {k: v for k, v in mapping.items() if k != v}
print("rename map (%d files, %d changed):" % (len(mapping), len(changed)))
for k, v in mapping.items():
    print("  %s -> %s" % (k, v))

# rewrite references inside every bundle + the shell index.html; a vite hash
# name is unique across the whole asset set, so a plain replace is safe
targets = [os.path.join(ASSETS, f) for f in js_files] + [INDEX_HTML]
for old, new in changed.items():
    for path in targets:
        text = open(path, encoding="utf-8").read()
        if old in text:
            open(path, "w", encoding="utf-8").write(text.replace(old, new))

for old, new in changed.items():
    src_path = os.path.join(ASSETS, old)
    if os.path.exists(src_path):
        os.rename(src_path, os.path.join(ASSETS, new))
print("bundles renamed + all references rewritten (bundles + index.html)")
sys.exit(0)
