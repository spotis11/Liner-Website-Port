#!/usr/bin/env python3
"""v2.7.8 official v2.3.0 small fixes ported into the shipped chunks.

Without replacing the renderer (all fan patches/badges stay):
  - PR548 theme reveal (GlobalTooltip chunk): percentage-based clip-path
    circle + new easing, so the theme circle reaches the corners on
    scaled displays instead of stopping short in px space
  - PR481 profile thumbnails (player chunk FadeImage K8): letterboxed
    images (aspect >= 1.2, e.g. 4:3 video thumbs) scale up 1.34x to crop
    the bars, square artwork untouched
  - PR524 outage dialog (ui chunk): connection checks that return
    api_outage / isp_blocked_all are re-asked twice (2.5s, 5s gaps) before
    the dialog shows; a published status.json outage still stands at once

Renames the three content-hashed chunks and rewrites references.
"""
import base64
import hashlib
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]

THEME_PATCHES = [
    (
        "wm=`cubic-bezier(0.22, 1, 0.36, 1)`",
        "wm=`cubic-bezier(0.33, 0.33, 0.67, 1)`",
    ),
    (
        "function Em({x:e,y:t}){return Math.hypot(Math.max(e,window.innerWidth-e),Math.max(t,window.innerHeight-t))}",
        "function Em({x:e,y:t}){let n=window.innerWidth,r=window.innerHeight,"
        "a=Math.hypot(Math.max(e,n-e),Math.max(t,r-t)),o=a/(Math.hypot(n,r)/Math.SQRT2)*100;"
        "return `circle(${o}% at ${e/n*100}% ${t/r*100}%)`}",
    ),
    (
        "clipPath:[`circle(0px at ${t.x}px ${t.y}px)`,`circle(${Em(t)}px at ${t.x}px ${t.y}px)`]",
        "clipPath:[`circle(0% at ${t.x/window.innerWidth*100}% ${t.y/window.innerHeight*100}%)`,Em(t)]",
    ),
]

FADE_PATCHES = [
    (
        "[l,u]=(0,Y.useState)(null),d=!!(e&&l!==e)",
        "[l,u]=(0,Y.useState)(null),[v,h]=(0,Y.useState)(null),d=!!(e&&l!==e)",
    ),
    (
        "t.naturalWidth>0&&c(e)",
        "t.naturalWidth>0&&(c(e),h(t.naturalWidth/t.naturalHeight>=1.2?e:null))",
    ),
    (
        "onLoad:()=>c(e),onError:()=>u(e)",
        "onLoad:t=>{c(e),h(t.currentTarget.naturalWidth/t.currentTarget.naturalHeight>=1.2?e:null)},onError:()=>u(e)",
    ),
    (
        "className:G(`size-full object-cover transition-opacity duration-300 ease-out`,f?`opacity-100`:`opacity-0`,r)",
        "className:G(`size-full object-cover transition-opacity duration-300 ease-out`,f?`opacity-100`:`opacity-0`,v===e&&`scale-[1.34]`,r)",
    ),
]

OUTAGE_PATCHES = [
    (
        "let r=await fs({includeStatus:n.includeStatus}),i=ms(r,{hasRecentApiFailures:n.hasRecentApiFailures});return e({",
        "let r=await fs({includeStatus:n.includeStatus}),i=ms(r,{hasRecentApiFailures:n.hasRecentApiFailures});"
        "for(let g of[2500,5e3]){if(i!==`api_outage`&&i!==`isp_blocked_all`)break;"
        "if(r.remoteStatus?.status===`outage`)break;"
        "await new Promise(q=>setTimeout(q,g));"
        "r=await fs({includeStatus:n.includeStatus}),i=ms(r,{hasRecentApiFailures:n.hasRecentApiFailures})}return e({",
    ),
]

CHUNKS = [
    ("GlobalTooltip-", THEME_PATCHES),
    ("player-", FADE_PATCHES),
    ("ui-", OUTAGE_PATCHES),
]


def apply_patches(src, patches, label):
    src = src.replace("\r\n", "\n")
    for old, new in patches:
        assert src.count(old) == 1, "%s anchor found %d times: %s" % (label, src.count(old), old[:60])
        src = src.replace(old, new)
    return src


renames = {}  # old filename -> new filename
for dist in DIRS:
    assets = os.path.join(dist, "assets")
    for prefix, patches in CHUNKS:
        found = [f for f in os.listdir(assets) if f.startswith(prefix) and f.endswith(".js")]
        assert len(found) == 1, "expected one %s chunk in %s: %s" % (prefix, assets, found)
        old_name = found[0]
        src = apply_patches(
            open(os.path.join(assets, old_name), encoding="utf-8").read(), patches, prefix
        )
        data = src.encode("utf-8")
        h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
        base = old_name[: -len(".js")]
        name_prefix = base.rsplit("-", 1)[0]
        new_name = "%s-%s.js" % (name_prefix, h[:8])
        assert new_name != old_name
        open(os.path.join(assets, new_name), "wb").write(data)
        os.remove(os.path.join(assets, old_name))
        renames[old_name] = new_name
        print("patched %s: %s -> %s" % (dist, old_name, new_name))

for dist in DIRS:
    assets = os.path.join(dist, "assets")
    targets = [os.path.join(assets, f) for f in os.listdir(assets) if f.endswith(".js")]
    targets.append(os.path.join(dist, "index.html"))
    for path in targets:
        if not os.path.isfile(path):
            continue
        text = open(path, encoding="utf-8", newline="").read()
        original = text
        for old_name, new_name in renames.items():
            text = text.replace(old_name, new_name)
        if text != original:
            open(path, "w", encoding="utf-8", newline="").write(text)

print("v2.7.8 v2.3.0 small fixes applied:", renames)
