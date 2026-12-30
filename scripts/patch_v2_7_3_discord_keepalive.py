#!/usr/bin/env python3
"""v2.7.3 Discord RPC keepalive for the shipped 0.2.20 beta renderer.

The renderer's own gateway client (GC in the player chunk) only sends bare
op-1 heartbeats: presence is pushed solely on track/status changes, and
there is no heartbeat-ACK tracking. During long continuous playback (worse
in a background tab, where timers throttle), Discord expires the activity
and/or the socket silently zombifies — the RPC vanishes and never returns.

This patch (player chunk, both dist trees):
  - re-sends presence on every heartbeat (scheduleSync(0) when connected),
    mirroring the shim client's flush-on-beat behavior
  - tracks op-11 heartbeat ACKs; a stale ACK (>2 heartbeat intervals) closes
    the socket so the client's existing reconnect path re-identifies and
    READY resends the current presence
  - renames the content-hashed player chunk and rewrites references

The shim adds a second safety net (liner-app/web-beta/shim.ts
installDiscordRpc watchdog): if the renderer client ends up disconnected
with a stored token and no fatal error, reconnect it.
"""
import base64
import hashlib
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]

OLD_HEARTBEAT = (
    "startHeartbeat(e){this.stopHeartbeat(),this.heartbeatTimer=setInterval("
    "()=>{this.ws&&this.ws.readyState===WebSocket.OPEN&&this.send({op:1,d:this.seq})},Math.max(5e3,e))}"
)
NEW_HEARTBEAT = (
    "startHeartbeat(e){this.stopHeartbeat(),this.lastHeartbeatAck=Date.now(),"
    "this.heartbeatTimer=setInterval(()=>{"
    "if(!this.ws||this.ws.readyState!==WebSocket.OPEN)return;"
    "if(Date.now()-this.lastHeartbeatAck>2*Math.max(5e3,e)){this.closeSocket();return}"
    "this.send({op:1,d:this.seq}),this.status.connected&&this.scheduleSync(0)"
    "},Math.max(5e3,e))}"
)

OLD_OP9 = (
    "case 9:setTimeout(()=>{this.token&&!this.manualDisconnect&&this.identify()},2e3);"
    "break;case 7:this.closeSocket()}}"
)
NEW_OP9 = (
    "case 9:setTimeout(()=>{this.token&&!this.manualDisconnect&&this.identify()},2e3);"
    "break;case 11:this.lastHeartbeatAck=Date.now();break;case 7:this.closeSocket()}}"
)


def patch_player(src):
    src = src.replace("\r\n", "\n")
    assert src.count(OLD_HEARTBEAT) == 1, "heartbeat anchor found %d times" % src.count(OLD_HEARTBEAT)
    src = src.replace(OLD_HEARTBEAT, NEW_HEARTBEAT)
    assert src.count(OLD_OP9) == 1, "op9/op7 anchor found %d times" % src.count(OLD_OP9)
    src = src.replace(OLD_OP9, NEW_OP9)
    assert "lastHeartbeatAck" in src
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

print("v2.7.3 discord keepalive applied")
