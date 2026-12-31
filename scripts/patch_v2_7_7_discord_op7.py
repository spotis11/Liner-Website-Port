#!/usr/bin/env python3
"""v2.7.7 Discord RPC op7/op9 reconnect fix (player chunk, both dist trees).

The renderer gateway client's closeSocket() nulls `this.ws` BEFORE closing,
but the socket's close listener guards on `e===this.ws` — so self-closed
sockets never reach handleClose and never schedule a reconnect:
  - op 7 (Discord's periodic server-requested reconnect, every ~30-60 min
    of session life) closed the socket and the RPC silently died, status
    stuck at stale "connected" so no watchdog could see it
  - op 9 from v2.7.6 had the same trap

This patch (player chunk, both dist trees):
  - op 7 and op 9 now scheduleReconnect() explicitly after closeSocket()
  - heartbeat ticks with no socket call scheduleReconnect() instead of
    returning silently (belt & braces if any other path strands ws=null)
  - renames the content-hashed player chunk and rewrites references
"""
import base64
import hashlib
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]

PATCHES = [
    (
        "case 7:this.closeSocket()",
        "case 7:this.closeSocket(),this.scheduleReconnect()",
    ),
    (
        "case 9:this.closeSocket();break;",
        "case 9:this.closeSocket(),this.scheduleReconnect();break;",
    ),
    (
        "if(!this.ws||this.ws.readyState!==WebSocket.OPEN)return;",
        "if(!this.ws){this.scheduleReconnect();return}if(this.ws.readyState!==WebSocket.OPEN)return;",
    ),
]


def patch_player(src):
    src = src.replace("\r\n", "\n")
    for old, new in PATCHES:
        assert src.count(old) == 1, "anchor found %d times: %s" % (src.count(old), old[:60])
        src = src.replace(old, new)
    assert "case 7:this.closeSocket(),this.scheduleReconnect()" in src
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

print("v2.7.7 discord op7/op9 reconnect fix applied")
