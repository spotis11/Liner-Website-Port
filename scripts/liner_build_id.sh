#!/usr/bin/env bash
# liner shell BUILD identity — one hash, computed identically at shell-build
# time (baked into the updater via the __LINER_CLIENT_BUILD__ esbuild define)
# and deploy time (written into version.json's "build" field). The updater
# compares the two to detect silent deploys, INCLUDING same-version rebuilds
# that the version string alone can never see.
#
# Inputs deliberately exclude the updater's own BUNDLE (hashing content that
# embeds the hash is circular): it uses the updater's SOURCE instead, plus
# the shim/fan bundles and the whole renderer asset set — every deploy that
# ships any code change moves this hash.
#
# usage: liner_build_id.sh <shim.js> <fan-features.js> <updater.ts> <renderer-assets-dir>
set -euo pipefail
SHIM="$1"
FAN="$2"
UPD_SRC="$3"
ASSETS="$4"
{
  cat "$SHIM"
  cat "$FAN"
  cat "$UPD_SRC"
  # renderer assets: hashed names mean any code change moves one filename —
  # sort for determinism (LC_ALL=C matches the build-side ordering)
  for f in $(ls "$ASSETS"/*.js "$ASSETS"/*.css 2>/dev/null | LC_ALL=C sort); do
    cat "$f"
  done
} | sha1sum | cut -c1-10
