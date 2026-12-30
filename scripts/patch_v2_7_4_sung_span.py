#!/usr/bin/env python3
"""v2.7.4 AI-translate sung-span fix for the shipped 0.2.20 beta renderer.

The canvas subtitle sweep (subtitleSlots, minified Kp in the player chunk)
falls back to char-share over the provider's line.durationMs when no word
map applies. Providers often stretch that duration to the next line, so
during a trailing gap the translation was only partway revealed when the
singer stopped — it reads as stopping midway through the line.

This patch (player chunk, both dist trees):
  - char-share fallback now spans the SUNG words (first timed token start
    to last timed token end) when the line has word timing, so the
    translation finishes with the vocal; line-synced sheets (untimed
    tokens) keep the whole-line span
  - renames the content-hashed player chunk and rewrites references

Mirrors the source fix in liner-app/src/features/lyrics/canvas/subtitleTiming.ts.
"""
import base64
import hashlib
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]

OLD_FALLBACK = "return Up(t,e.startMs,e.durationMs)}var qp=`/api/ai-translate/align`"
NEW_FALLBACK = (
    "let v=e.tokens.filter(x=>!x.space&&!x.background&&x.durationMs>0);"
    "if(v.length){let s=Math.min(...v.map(x=>x.startMs)),w=Math.max(...v.map(x=>x.startMs+x.durationMs));"
    "if(w>s)return Up(t,s,w-s)}"
    "return Up(t,e.startMs,e.durationMs)}var qp=`/api/ai-translate/align`"
)


def patch_player(src):
    src = src.replace("\r\n", "\n")
    assert src.count(OLD_FALLBACK) == 1, "fallback anchor found %d times" % src.count(OLD_FALLBACK)
    src = src.replace(OLD_FALLBACK, NEW_FALLBACK)
    assert NEW_FALLBACK[:80] in src
    return src


old_name = None
new_name = None
for dist in DIRS:
    assets = os.path.join(dist, "assets")
    players = [f for f in os.listdir(assets) if f.startswith("player-") and f.endswith(".js")]
    assert len(players) == 1, "expected one player chunk in %s: %s" % (assets, players)
    old_name = players[0]
    src = patch_player(open(os.path.join(assets, old_name), encoding="utf-8").read())
    data = src.encode("utf-8")
    h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
    prefix = old_name.rsplit("-", 1)[0]
    new_name = "%s-%s.js" % (prefix, h[:8])
    assert new_name != old_name
    open(os.path.join(assets, new_name), "wb").write(data)
    os.remove(os.path.join(assets, old_name))
    print("patched %s: %s -> %s" % (dist, old_name, new_name))

for dist in DIRS:
    assets = os.path.join(dist, "assets")
    targets = [os.path.join(assets, f) for f in os.listdir(assets) if f.endswith(".js")]
    targets.append(os.path.join(dist, "index.html"))
    for path in targets:
        if not os.path.isfile(path):
            continue
        text = open(path, encoding="utf-8", newline="").read()
        if old_name in text:
            open(path, "w", encoding="utf-8", newline="").write(text.replace(old_name, new_name))

print("v2.7.4 sung-span subtitle sweep applied")
