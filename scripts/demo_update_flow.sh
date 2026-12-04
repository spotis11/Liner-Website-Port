#!/bin/bash
# Stage a LOCAL copy of the shipped shell with a fake "2.3.5" manifest so the
# updater runs its full flow in a browser — for owner-facing screenshots.
# Nothing here touches the repo, the live site, or any deploy.
set -euo pipefail
ROOT=/home/z/my-project
DEMO=/tmp/liner-demo

rm -rf "$DEMO"
mkdir -p "$DEMO"
cp -r "$ROOT/public/liner" "$DEMO/liner"

# the fake manifest: same shape the deploy script writes, but a version the
# demo shell (baked 2.3.4) will see as NEW
python3 - "$DEMO/liner" <<'PYEOF'
import datetime, json, os, sys
pub = sys.argv[1]
assets = []
for dirpath, _, filenames in os.walk(pub):
    for fn in sorted(filenames):
        if fn == "version.json":
            continue
        full = os.path.join(dirpath, fn)
        rel = os.path.relpath(full, pub).replace(os.sep, "/")
        assets.append({"path": "/liner/" + rel, "bytes": os.path.getsize(full)})
assets.sort(key=lambda a: -a["bytes"])
now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
manifest = {"version": "2.3.5", "build": "demo-235", "generatedAt": now, "assets": assets}
with open(os.path.join(pub, "version.json"), "w") as fh:
    json.dump(manifest, fh, indent=1)
print(f"demo manifest: v{manifest['version']} — {len(assets)} assets, {sum(a['bytes'] for a in assets)/1e6:.1f} MB")
PYEOF

# serve it (kill any stale server first)
pkill -f "http.server 8099" 2>/dev/null || true
sleep 0.5
nohup python3 -m http.server 8099 --directory "$DEMO" >/tmp/liner-demo-server.log 2>&1 &
sleep 1
curl -s -o /dev/null -w "server up: %{http_code}\n" "http://localhost:8099/liner/index.html"
