#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/liner-app"
BUILD=$(bash "$ROOT/scripts/liner_build_id.sh" \
  "$ROOT/public/liner/shim-28ea9b3764.js" \
  "$ROOT/public/liner/fan-features-3e75fdd803.js" \
  "web-beta/updater.ts" \
  "$ROOT/public/liner/assets")
echo "build=$BUILD"
npx --yes esbuild web-beta/updater.ts --bundle --format=iife --target=es2022 --minify \
  "--define:__LINER_CLIENT_VERSION__=\"2.7.1\"" \
  "--define:__LINER_CLIENT_BUILD__=\"$BUILD\"" \
  --outfile="web-beta/updater.js"
HASH=$(python3 -c "import hashlib,sys;print(hashlib.sha1(open(sys.argv[1],'rb').read()).hexdigest()[:10])" "web-beta/updater.js" 2>/dev/null || python -c "import hashlib,sys;print(hashlib.sha1(open(sys.argv[1],'rb').read()).hexdigest()[:10])" "web-beta/updater.js")
echo "updater-$HASH.js"
cp "web-beta/updater.js" "$ROOT/public/liner/updater-$HASH.js"
cp "web-beta/updater.js" "$ROOT/liner-app/beta-renderer/dist/updater-$HASH.js"
for f in "$ROOT/public/liner/index.html" "$ROOT/liner-app/beta-renderer/dist/index.html"; do
  python - "$f" "$HASH" <<'PYEOF'
import sys
p, h = sys.argv[1], sys.argv[2]
c = open(p, encoding="utf-8", newline="").read()
import re
c = re.sub(r"updater-[a-zA-Z0-9_-]+\.js", "updater-%s.js" % h, c)
open(p, "w", encoding="utf-8", newline="").write(c)
PYEOF
done
echo "UPDATER_HASH=$HASH" > "$ROOT/scripts/.updater_271_hash"
