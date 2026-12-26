#!/bin/bash
# Assemble the Liner 0.2.20 beta web shell — THE ONLY UI, shipped at /liner
# (and served at /, /login, /library … via next.config.ts rewrites):
#
#   liner-app/beta-renderer/  (committed: minified 0.2.20 renderer from the
#                              AppImage + patched index.html)
#   liner-app/web-beta/       (shim.ts + fan-features.ts — everything a
#                              browser lacks + the four fan features)
#   liner-app/web-beta/changelog.json  (fan changelog data)
#        -> liner-app/dist    (deployable shell: CSP-injected)
#        -> public/liner      (what Next.js serves)
#
# 2026-11-25: the beta moves BACK to /liner as the only UI (the owner
# rejected the dual-ship with the old fan build as default). The shim gains
# the four fan features: changelog, AI translate, Discord RPC (direct
# gateway), lyric style themes. Both scripts get content-hashed filenames —
# every build is a new URL, immune to browser caching. potworker.html is the
# shim-only page the hidden mint worker iframe loads.
set -euo pipefail

# repo root = the directory this script lives in (scripts/) + one up — the
# shell builds from any checkout, not only the original absolute path
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BETA=$ROOT/liner-app/beta-renderer
DIST=$ROOT/liner-app/dist
OUT=$ROOT/liner-app/web-beta
BETA_BASE=/liner

cd "$ROOT/liner-app"

# 0) the changelog.json the updater's what's-new screen and the deploy
#    announce read — regenerate from the TS source so it is never stale
bash "$ROOT/scripts/extract_changelog_json.sh"

# 1) bundle the shim + the fan feature layer (esbuild, IIFE classic scripts)
if ! npx --yes esbuild web-beta/shim.ts --bundle --format=iife --target=es2022 --minify --outfile="$OUT/shim.js" 2>/tmp/esbuild-fallback.log; then
  echo "esbuild unavailable — using committed web-beta/shim.js" >&2
  [ -s "$OUT/shim.js" ] || { echo "FATAL: no esbuild and no committed shim.js" >&2; exit 1; }
fi
if ! npx --yes esbuild web-beta/fan-features.ts --bundle --format=iife --target=es2022 --minify --outfile="$OUT/fan-features.js" 2>>/tmp/esbuild-fallback.log; then
  echo "FATAL: fan-features bundle failed and there is no fallback" >&2
  exit 1
fi
# the updater is the shell's first script: it needs THIS build's version baked
# in via esbuild define, read from the same changelog source the deploy
# script's version.json and Discord announce use — one source of truth.
UPDATER_VER=$(node "$ROOT/scripts/last_changelog_json.cjs" 2>/dev/null | jq -r '.version' 2>/dev/null || true)
[ -n "$UPDATER_VER" ] || { echo "FATAL: cannot bake the client version for the updater (last_changelog_json.cjs failed)" >&2; exit 1; }
# the client BUILD identity (see scripts/liner_build_id.sh): shim + fan
# bundles, the updater SOURCE and the renderer assets — the deploy script
# computes the same value over the staged copies for version.json's "build",
# so the updater can tell same-version rebuilds apart (the version string
# alone made every bugfix deploy invisible to the update popup).
CLIENT_BUILD=$(bash "$ROOT/scripts/liner_build_id.sh" "$OUT/shim.js" "$OUT/fan-features.js" "web-beta/updater.ts" "$BETA/dist/assets")
if ! npx --yes esbuild web-beta/updater.ts --bundle --format=iife --target=es2022 --minify "--define:__LINER_CLIENT_VERSION__=\"$UPDATER_VER\"" "--define:__LINER_CLIENT_BUILD__=\"$CLIENT_BUILD\"" --outfile="$OUT/updater.js" 2>>/tmp/esbuild-fallback.log; then
  echo "FATAL: updater bundle failed" >&2
  exit 1
fi
hash_name() { # file prefix -> "<prefix>-<sha1[:10]>.js"
  python3 -c "import hashlib,sys;print(sys.argv[1]+'-'+hashlib.sha1(open(sys.argv[2],'rb').read()).hexdigest()[:10]+'.js')" "$1" "$2"
}
SHIM_NAME=$(hash_name shim "$OUT/shim.js")
FAN_NAME=$(hash_name fan-features "$OUT/fan-features.js")
UPD_NAME=$(hash_name updater "$OUT/updater.js")
echo "shim: $(wc -c < "$OUT/shim.js") bytes -> $SHIM_NAME"
echo "fan-features: $(wc -c < "$OUT/fan-features.js") bytes -> $FAN_NAME"
echo "updater: $(wc -c < "$OUT/updater.js") bytes -> $UPD_NAME (client version $UPDATER_VER)"

# 2) stage the renderer
rm -rf "$DIST"
mkdir -p "$DIST/fan"
cp -r "$BETA/dist/assets" "$DIST/assets"
cp "$OUT/shim.js" "$DIST/$SHIM_NAME"
cp "$OUT/fan-features.js" "$DIST/$FAN_NAME"
cp "$OUT/updater.js" "$DIST/$UPD_NAME"
cp "$OUT/changelog.json" "$DIST/fan/changelog.json"
# PWA service-worker registration (static, CSP requires a file not inline JS)
cp "$OUT/pwa.js" "$DIST/pwa.js"

# 3) index.html: shim first (classic script), the app module, then the fan
#    layer (classic script, after the module so it finds the booted app).
#    Absolute $base URLs + <base> make the shell work at EVERY document URL;
#    the window-controls style hides the desktop titlebar capsule (web has
#    no window — the owner explicitly asked the ✕ gone from the fullscreen
#    player).
python3 - "$SHIM_NAME" "$FAN_NAME" "$BETA_BASE" "$UPD_NAME" "$BETA/dist/index.html" "$DIST/index.html" <<'PYEOF'
import re, sys
shim_name, fan_name, base, upd_name = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
beta_index, dist_index = sys.argv[5], sys.argv[6]
src = open(beta_index).read()
# the committed 0.2.20 index.html uses ./ refs, but a fresh `vite build`
# (base=/liner/) already emits /liner/ refs — the negative lookahead keeps
# the rewrite idempotent so a rebuilt renderer never doubles the prefix
src = re.sub(r'(src|href)="\.?/(?!liner/)', r'\1="' + base + r'/', src)
assert "<head>" in src
out = src.replace(
    "<head>",
    '<head>\n    <base href="' + base + '/">\n'
    '    <style>[data-window-controls],.window-controls-pill{display:none!important}</style>\n'
    # PWA: installable app + offline shell via the root service worker. The
    # old fan SPA carried these head tags; the beta shell lost them when it
    # became the only UI — the owner noticed the PWA gone. /manifest is
    # root-scope and its icons live under /liner/ (kept by the publish step).
    '    <link rel="manifest" href="/manifest.webmanifest">\n'
    '    <meta name="theme-color" content="#0d0d10">\n'
    '    <meta name="mobile-web-app-capable" content="yes">\n'
    '    <meta name="apple-mobile-web-app-capable" content="yes">\n'
    '    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n'
    '    <meta name="apple-mobile-web-app-title" content="Liner">\n'
    '    <link rel="apple-touch-icon" href="/liner/icon-192.png">',
    1,
)
# the updater runs FIRST so it can check /liner/version.json while everything
# else loads, and show the update splash before the old app paints
upd = f'    <script src="{base}/{upd_name}"></script>\n'
shim = f'    <script src="{base}/{shim_name}"></script>\n'
fan = f'    <script defer src="{base}/{fan_name}"></script>\n'
assert "<script" in out
out = out.replace("    <script", upd + shim + "    <script", 1)
# append the fan layer after the app module script tag, then the PWA worker
# registration (deferred; it only acts on the load event)
pwa = '    <script defer src="' + base + '/pwa.js"></script>\n'
parts = out.rsplit("</script>", 1)
assert len(parts) == 2, "unexpected index.html shape"
out = parts[0] + "</script>\n" + fan + pwa + "</script>" + parts[1]
open(dist_index, "w").write(out)
print(f"index.html: absolute {base}/ refs + base + controls CSS, updater -> {upd_name}, shim -> {shim_name}, fan -> {fan_name}")
for m in re.findall(r'(?:src|href)="[^"]+"', out)[:8]:
    print("  ", m)
PYEOF

# 3.5) potworker.html: a shim-only page — the hidden mint-worker iframe
# loads this instead of the app (no module script at all)
cat > "$DIST/potworker.html" <<HTMLEOF
<!doctype html>
<html lang="en" class="antialiased">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>potworker</title>
    <script src="$BETA_BASE/$SHIM_NAME"></script>
  </head>
  <body></body>
</html>
HTMLEOF

# 4) website CSP (inject_web_csp.py operates on dist/index.html)
python3 "$ROOT/scripts/inject_web_csp.py" "$DIST/index.html"

# 5) publish: public/liner IS the beta shell now. Keep the icon set the
#    manifest/apple-touch links reference (generic Liner icons from the fan
#    build) — everything else (the old fan SPA chunks) is retired.
mkdir -p "$ROOT/public/liner"
for icon in icon.png icon-192.png icon-512.png icon-maskable-192.png icon-maskable-512.png; do
  if [ -f "$ROOT/public/liner/$icon" ]; then
    cp "$ROOT/public/liner/$icon" "/tmp/liner-icon-$icon"
  fi
done
rm -rf "$ROOT/public/liner"
mkdir -p "$ROOT/public/liner"
cp -r "$DIST/assets" "$ROOT/public/liner/assets"
cp "$DIST/index.html" "$DIST/potworker.html" "$ROOT/public/liner/"
# the beta registers cover-sw.js at scope "/" — ship it (headers() allows it)
cp "$BETA/dist/cover-sw.js" "$ROOT/public/liner/cover-sw.js"
cp "$DIST/$SHIM_NAME" "$DIST/$FAN_NAME" "$DIST/$UPD_NAME" "$DIST/pwa.js" "$ROOT/public/liner/"
cp -r "$DIST/fan" "$ROOT/public/liner/fan"
for icon in icon.png icon-192.png icon-512.png icon-maskable-192.png icon-maskable-512.png; do
  if [ -f "/tmp/liner-icon-$icon" ]; then cp "/tmp/liner-icon-$icon" "$ROOT/public/liner/$icon"; fi
done

echo "public/liner now ships the 0.2.20 beta shell (updater $UPD_NAME, shim $SHIM_NAME, fan $FAN_NAME)"
