#!/bin/bash
# Rebuild the shim + updater + version.json for v2.7.2 from web-beta sources.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/liner-app"

sha1_10() { python3 -c "import hashlib,sys;print(hashlib.sha1(open(sys.argv[1],'rb').read()).hexdigest()[:10])" "$1" 2>/dev/null || python -c "import hashlib,sys;print(hashlib.sha1(open(sys.argv[1],'rb').read()).hexdigest()[:10])" "$1"; }

# 1) shim
npx --yes esbuild web-beta/shim.ts --bundle --format=iife --target=es2022 --minify --outfile="web-beta/shim.js"
SHIM_HASH=$(sha1_10 "web-beta/shim.js")
SHIM_NAME="shim-$SHIM_HASH.js"
for d in "$ROOT/public/liner" "$ROOT/liner-app/beta-renderer/dist"; do
  # keep shim-1fa8c2c9d9.js as a classic bootstrap fallback for cached documents
  for old in "$d"/shim-*.js; do
    [ -e "$old" ] || continue
    [ "$(basename "$old")" = "shim-1fa8c2c9d9.js" ] || rm -f "$old"
  done
  cp "web-beta/shim.js" "$d/$SHIM_NAME"
done
echo "shim: $SHIM_NAME"

# 2) build identity (same helper as running_deploy_web.sh)
FAN_NAME=$(grep -o 'fan-features-[a-zA-Z0-9_-]*\.js' "$ROOT/public/liner/index.html" | head -1)
FAN="$ROOT/public/liner/$FAN_NAME"
echo "fan: $FAN_NAME"
BUILD=$(bash "$ROOT/scripts/liner_build_id.sh" \
  "$ROOT/public/liner/$SHIM_NAME" "$FAN" "web-beta/updater.ts" "$ROOT/public/liner/assets")
echo "build=$BUILD"

# 3) updater with baked version + build
npx --yes esbuild web-beta/updater.ts --bundle --format=iife --target=es2022 --minify \
  "--define:__LINER_CLIENT_VERSION__=\"2.7.2\"" \
  "--define:__LINER_CLIENT_BUILD__=\"$BUILD\"" \
  --outfile="web-beta/updater.js"
UPD_HASH=$(sha1_10 "web-beta/updater.js")
UPD_NAME="updater-$UPD_HASH.js"
for d in "$ROOT/public/liner" "$ROOT/liner-app/beta-renderer/dist"; do
  # keep updater-d684bfd602.js for cached documents to run the update flow
  for old in "$d"/updater-*.js; do
    [ -e "$old" ] || continue
    [ "$(basename "$old")" = "updater-d684bfd602.js" ] || rm -f "$old"
  done
  cp "web-beta/updater.js" "$d/$UPD_NAME"
done
echo "updater: $UPD_NAME"

# 4) repoint index.html + potworker.html (both trees)
python - "$ROOT" "$SHIM_NAME" "$UPD_NAME" <<'PYEOF'
import os, re, sys
root, shim, upd = sys.argv[1], sys.argv[2], sys.argv[3]
for d in (os.path.join(root, "public/liner"), os.path.join(root, "liner-app/beta-renderer/dist")):
    for name in ("index.html", "potworker.html"):
        p = os.path.join(d, name)
        if not os.path.exists(p): continue
        c = open(p, encoding="utf-8", newline="").read()
        c = re.sub(r"shim-[a-zA-Z0-9_-]+\.js", shim, c)
        c = re.sub(r"updater-[a-zA-Z0-9_-]+\.js", upd, c)
        open(p, "w", encoding="utf-8", newline="").write(c)
PYEOF

# 5) restore classic boot scripts from recent generations (cached documents)
bash "$ROOT/scripts/keep_classic_scripts.sh"

# 6) version.json manifest
python - "$ROOT" "$BUILD" "$SHIM_NAME" "$UPD_NAME" <<'PYEOF'
import datetime, json, os, sys
root, build, cur_shim, cur_upd = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
pub = os.path.join(root, "public/liner")
assets = []
for dirpath, _, filenames in os.walk(pub):
    for fn in sorted(filenames):
        full = os.path.join(dirpath, fn)
        rel = os.path.relpath(full, pub).replace(os.sep, "/")
        # keep version.json to the CURRENT generation only: old classic scripts
        # stay on disk for cached documents but aren't pre-downloaded by the updater
        import os.path
        if rel.startswith("shim-") and rel != cur_shim: continue
        if rel.startswith("updater-") and rel != cur_upd: continue
        assets.append({"path": "/liner/" + rel, "bytes": os.path.getsize(full)})
assets.sort(key=lambda a: -a["bytes"])
now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
manifest = {"version": "2.7.2", "build": build, "generatedAt": now, "assets": assets}
for d in (pub, os.path.join(root, "liner-app/beta-renderer/dist")):
    with open(os.path.join(d, "version.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=1)
print("version.json: v2.7.2 build %s — %d assets, %.1f MB" % (build, len(assets), sum(a["bytes"] for a in assets)/1e6))
PYEOF
