#!/bin/bash
# Keep classic (non-React) boot scripts from recent generations so an open tab
# holding an older cached index.html never gets 404s for its shim/updater/fan
# layer while booting. Classic scripts cannot load React chunks or create a
# second Router, unlike old player-*/ui-* chunks, which MUST be removed.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# script -> commit that added it
KEEP=(
  "shim-1fa8c2c9d9.js:6953165"
  "shim-28ea9b3764.js:6d1cf46"
  "shim-301a553be3.js:a4b7cbb"
  "shim-9737f92bc7.js:070b91f"
  "shim-55929effd2.js:613770b"
  "shim-0283d7458c.js:0a6656b"
  "updater-d684bfd602.js:6953165"
  "updater-a6d68e30d2.js:d1cdb88"
  "updater-6938c8005c.js:a4b7cbb"
  "updater-9cc86cb218.js:3da7aaa"
  "updater-c3fe5b186e.js:0a6656b"
  "updater-9630063621.js:c69861f"
  "updater-7081c8cdab.js:7225da6"
  "updater-cb15d59141.js:613770b"
  "updater-1fa6e1daf1.js:d5a0f4e"
  "updater-194e1bdfdf.js:dbbb34b"
  "updater-3b1486515e.js:HEAD"
  "updater-ac2086867e.js:b1ff4f1"
  "updater-7c791c5e92.js:5d78ded"
  "updater-c36e6aa2bd.js:68d99e9"
  "fan-features-eb073bd91c.js:b1ff4f1"
  "fan-features-0fc0d51576.js:68d99e9"
  "updater-837824fa07.js:7f444ba"
  "fan-features-eb31509419.js:7f444ba"
  "updater-7a15035340.js:99901d6"
  "fan-features-f0e700b736.js:99901d6"
  "shim-f683aea86f.js:99901d6"
  "fan-features-9f724a9793.js:276fae5"
  "updater-9007b33a8f.js:276fae5"
  "shim-8917d63330.js:937fab4"
  "updater-2d3dea1588.js:937fab4"
  "shim-d314467217.js:ef7a0cb"
  "updater-74d12a5f7f.js:ef7a0cb"
  "updater-d12a4898d5.js:ea06019"
  "updater-34970191d1.js:b36a812"
  "fan-features-af1217a03c.js:652f66d"
  "updater-8cd5da151c.js:652f66d"
  "shim-15e9a90995.js:91eef5d"
  "updater-6d922b0d6b.js:91eef5d"
  "updater-ad391896b3.js:1dc73f3"
  "updater-23bcadac1a.js:070b91f"
  "fan-features-3e75fdd803.js:17da7d0"
  "fan-features-e7857d29bb.js:b56e2e8"
  "fan-features-b2d3c0c6f8.js:3da7aaa"
  "fan-features-14026f4569.js:070b91f"
)

for entry in "${KEEP[@]}"; do
  name="${entry%%:*}"
  rev="${entry##*:}"
  # Keep current generation if already present on disk
  has_file=0
  for d in "$ROOT/public/liner" "$ROOT/liner-app/beta-renderer/dist"; do
    [ -s "$d/$name" ] && has_file=1
  done
  [ "$has_file" -eq 1 ] && continue
  tmp="$(mktemp)"
  if git show "$rev:public/liner/$name" > "$tmp" 2>/dev/null && [ -s "$tmp" ]; then
    for d in "$ROOT/public/liner" "$ROOT/liner-app/beta-renderer/dist"; do
      cp "$tmp" "$d/$name"
    done
  fi
  rm -f "$tmp"
done
echo "classic compatibility scripts retained: $(ls "$ROOT/public/liner"/{shim,updater,fan-features}-*.js | wc -l)"
