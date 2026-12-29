#!/usr/bin/env python3
"""v2.7.2 login fix for the shipped 0.2.20 beta renderer.

The v2.7.1 sign-up notice card never rendered on the web because its
condition `!window.linerElectron` is always false in the web shell (the shim
defines that bridge with platform "web"), so the register form stayed live —
and registration posts to /v1/auth/register, bypassing the /api block.

This patch (player chunk, both dist trees):
  - drops the `!window.linerElectron` guard so register mode shows only the
    neutral "You can't create an account here" block (no amber warning card)
  - renames the content-hashed player chunk and rewrites references

Server-side, POST /v1/auth/register is refused with 403 SIGNUP_DISABLED in
src/app/v1/[[...path]]/route.ts (compiled chunk patched by
scripts/patch_server_502_fix.py).
"""
import base64
import hashlib
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]

OLD_TITLE = "!window.linerElectron&&a===`register`?`login.web_signup_title`"
NEW_TITLE = "a===`register`?`login.web_signup_title`"

OLD_CARD = (
    "!window.linerElectron&&a===`register`?(0,X.jsxs)(`div`,{className:`flex items-start gap-[12px] "
    "rounded-item border border-amber-500/25 bg-amber-500/[0.08] px-[14px] py-[12px]`,children:["
    "(0,X.jsx)(`span`,{className:`mt-[2px] shrink-0 text-[18px] leading-none text-amber-500`,children:`⚠`}),"
)
NEW_CARD = (
    "a===`register`?(0,X.jsxs)(`div`,{className:`flex items-start gap-[12px] rounded-item "
    "bg-fill px-[14px] py-[12px]`,children:["
)


def patch_player(src):
    src = src.replace("\r\n", "\n")
    assert src.count(OLD_TITLE) == 1, "title anchor found %d times" % src.count(OLD_TITLE)
    src = src.replace(OLD_TITLE, NEW_TITLE)
    assert src.count(OLD_CARD) == 1, "card anchor found %d times" % src.count(OLD_CARD)
    src = src.replace(OLD_CARD, NEW_CARD)
    assert "web_signup_body" in src and NEW_CARD[:60] in src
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

print("v2.7.2 sign-up block applied")
