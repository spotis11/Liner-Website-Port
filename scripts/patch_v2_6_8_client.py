#!/usr/bin/env python3
"""v2.6.8 client patch for the 0.2.20 beta renderer (beta shell pipeline).

Two changes, both about Discord RPC on the web shell:

  1. Settings → Discord RPC: the "Connect with Discord" section — the
     user-token field, the amber "Unofficial method … self-bot" warning and
     the Connect/Disconnect controls — was gated on `!window.linerElectron`.
     The web shim DEFINES window.linerElectron (the whole desktop bridge the
     beta needs to run), so on the website the section never rendered: no
     token field, no warning. The gate in the Discord settings component
     (NA) is forced open — the section now always shows on the web shell,
     exactly like it does on the official web build.

  2. Presence routing: the player effect fed playback state EITHER to the
     shim bridge (window.linerElectron.discordUpdateState) OR to the app's
     own web-RPC store (GC.pushState) — never both. With the bridge present
     GC starved, so even a connected web-RPC session had nothing to show.
     Now BOTH get the state: the shim keeps feeding the fan layer
     (window.__linerFanState) while GC drives the real presence through its
     own gateway session (which auto-connects from the stored token at boot).

With GC owning presence, the Settings status-line dropdown's "Liner" option
(value "app") renders the activity name "Liner Website Port By JayJoice" —
the constant DC in this bundle, the same string commit 8f10285 gave the fork
gateway ("discord: rename RPC activity to 'Liner Website Port By JayJoice'").

Then renames every bundle (content hash -> base64url name, vite-style) and
rewrites every cross-bundle reference so browsers and service workers can
never serve a stale cached chunk (same machinery as patch_v2_6_3_client.py).
"""
import base64
import hashlib
import os
import re
import sys

# repo root = the directory this script lives in (scripts/) + one up
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "liner-app/beta-renderer/dist/assets")
INDEX_HTML = os.path.join(ROOT, "liner-app/beta-renderer/dist/index.html")

# find the player chunk (the one carrying the Discord settings gate)
players = [f for f in os.listdir(ASSETS) if f.startswith("player-") and f.endswith(".js")]
assert len(players) == 1, "expected exactly one player chunk: %s" % players
PLAYER = os.path.join(ASSETS, players[0])
src = open(PLAYER, encoding="utf-8").read()

# ---------------------------------------------------------------- patch 1
# force the NA gate open: `let t=typeof window<`u`&&!window.linerElectron`
# -> `let t=!0` (t is used exactly once inside NA — the MA gate)
old_gate = (
    "function NA({searchQuery:e}){let t=typeof window<`u`&&!window.linerElectron,"
    "{t:n}=q(),[r,i]=(0,Y.useState)(!1)"
)
new_gate = (
    "function NA({searchQuery:e}){let t=!0,"
    "{t:n}=q(),[r,i]=(0,Y.useState)(!1)"
)
assert src.count(old_gate) == 1, "NA gate anchor not unique: %d" % src.count(old_gate)
src = src.replace(old_gate, new_gate)

# ---------------------------------------------------------------- patch 2
# feed BOTH consumers: shim bridge (fan state) AND the app's web-RPC store
old_route = (
    "window.linerElectron?.discordUpdateState"
    "?window.linerElectron.discordUpdateState(g):GC.pushState(g)"
)
new_route = (
    "window.linerElectron?.discordUpdateState"
    "&&window.linerElectron.discordUpdateState(g),GC.pushState(g)"
)
assert src.count(old_route) == 1, "presence route anchor not unique: %d" % src.count(old_route)
src = src.replace(old_route, new_route)

# sanity: the "Liner Website Port By JayJoice" constant must still be intact
assert src.count("Liner Website Port By JayJoice") >= 1, "DC constant missing?!"
assert src.count("Unofficial method") == 1, "warning copy moved: %d" % src.count("Unofficial method")

open(PLAYER, "w", encoding="utf-8").write(src)
print("patched %s: MA gate open + dual presence route (%d chars)" % (players[0], len(src)))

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
