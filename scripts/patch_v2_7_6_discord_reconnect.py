#!/usr/bin/env python3
"""v2.7.6 Discord RPC reconnect hardening (player chunk, both dist trees).

Follow-up to the v2.7.3 keepalive (presence-on-heartbeat + ACK zombies).
After hours idle-open the RPC still vanished, from the remaining holes in
the renderer gateway client (GC):

  - op 9 invalid-session with d=false re-identified on the SAME socket
    after 2s; Discord expects a fresh connection there. Now: close the
    socket so the normal close/reconnect path opens a new session.
  - scheduleReconnect retried every 5s forever at a robotic cadence (and a
    token-threatening one). Now exponential backoff 5s -> 60s, reset on
    READY.
  - doSendPresence awaited attachExternalAssets with no timeout; one hung
    artwork fetch wedged `syncing` forever and presence never resent.
    Now raced against an 8s timeout.

Plus the shim watchdog (shim.ts) gains stuck-`connecting` detection and a
visibilitychange immediate check. Renames the player chunk + rewrites refs.
"""
import base64
import hashlib
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]

OLD_OP9 = "case 9:setTimeout(()=>{this.token&&!this.manualDisconnect&&this.identify()},2e3);break;case 11:this.lastHeartbeatAck=Date.now();break;"
NEW_OP9 = "case 9:this.closeSocket();break;case 11:this.lastHeartbeatAck=Date.now();break;"

OLD_RECONNECT = "scheduleReconnect(){this.reconnectTimer||!this.token||this.manualDisconnect||(this.reconnectTimer=setTimeout(()=>{this.reconnectTimer=null,this.token&&!this.manualDisconnect&&!this.ws&&this.open()},wC))}"
NEW_RECONNECT = (
    "scheduleReconnect(){if(this.reconnectTimer||!this.token||this.manualDisconnect)return;"
    "this._rpcAttempts=(this._rpcAttempts||0)+1;"
    "let d=Math.min(6e4,wC*2**Math.min(this._rpcAttempts-1,4));"
    "this.reconnectTimer=setTimeout(()=>{this.reconnectTimer=null,this.token&&!this.manualDisconnect&&!this.ws&&this.open()},d)}"
)

OLD_READY = "this.lastSyncAt=0,this.latestPayload&&this.scheduleSync(0)"
NEW_READY = "this._rpcAttempts=0,this.lastSyncAt=0,this.latestPayload&&this.scheduleSync(0)"

OLD_ATTACH = "t&&(await this.attachExternalAssets(t),e=[t])"
NEW_ATTACH = "t&&(await Promise.race([this.attachExternalAssets(t),new Promise(rr=>setTimeout(rr,8e3))]),e=[t])"


def patch_player(src):
    src = src.replace("\r\n", "\n")
    for old, new in [
        (OLD_OP9, NEW_OP9),
        (OLD_RECONNECT, NEW_RECONNECT),
        (OLD_READY, NEW_READY),
        (OLD_ATTACH, NEW_ATTACH),
    ]:
        assert src.count(old) == 1, "anchor found %d times: %s" % (src.count(old), old[:60])
        src = src.replace(old, new)
    assert "_rpcAttempts" in src and "case 9:this.closeSocket()" in src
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

print("v2.7.6 discord reconnect hardening applied")
