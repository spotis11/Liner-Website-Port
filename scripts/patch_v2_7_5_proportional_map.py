#!/usr/bin/env python3
"""v2.7.5 AI-translate proportional word-map fallback (player chunk).

v2.7.4 made the char-share fallback span the sung words instead of the
provider's inflated line duration. That still assumed a uniform character
rate: with uneven sung-word durations (e.g. a held last word), the
translation lagged a word behind the vocal and only finished as the
original line ended ("If only we could fly" / "Giá như chúng ta có thể bay"
— "bay" still dim while "fly" was almost fully swept).

This patch (player chunk, both dist trees), in the subtitleSlots fallback:
  - timed lines first try a proportional word map (translated word i rides
    sung word floor(i * sungCount / translatedCount)) via the existing
    mapped-slots machinery, preserving uneven sung durations
  - the v2.7.4 sung-span char-share remains as the next fallback
  - renames the content-hashed player chunk and rewrites references

Mirrors liner-app/src/features/lyrics/canvas/subtitleTiming.ts
(proportionalWordMap + subtitleSlots).
"""
import base64
import hashlib
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]

OLD_FALLBACK = (
    "let v=e.tokens.filter(x=>!x.space&&!x.background&&x.durationMs>0);"
    "if(v.length){let s=Math.min(...v.map(x=>x.startMs)),w=Math.max(...v.map(x=>x.startMs+x.durationMs));"
    "if(w>s)return Up(t,s,w-s)}"
)
NEW_FALLBACK = (
    "let u=e.tokens.filter(x=>!x.space&&!x.background&&x.durationMs>0).map(x=>({startMs:x.startMs,durationMs:x.durationMs}));"
    "if(u.length){let m=t.map((_,i)=>Math.min(u.length-1,Math.floor(i*u.length/t.length))),r=Gp(t,m,u);if(r)return r}"
    "let v=e.tokens.filter(x=>!x.space&&!x.background&&x.durationMs>0);"
    "if(v.length){let s=Math.min(...v.map(x=>x.startMs)),w=Math.max(...v.map(x=>x.startMs+x.durationMs));"
    "if(w>s)return Up(t,s,w-s)}"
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

print("v2.7.5 proportional word-map fallback applied")
