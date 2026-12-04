#!/bin/bash
# Registers the freshly generated commit-signing public key on the spotis11
# GitHub account as a SIGNING key (/user/ssh_signing_keys — GitHub keeps a
# separate registry from auth keys; a key added via /user/keys verifies auth
# but every commit signed with it comes back unknown_key) (the previous signing key's private half was lost in a
# workspace recycle; its registration stays, orphaned). Prints only the new
# key id and title — never the token, never the key material.
set -euo pipefail
TOKEN=$(cat /home/z/my-project/.secrets/github_token)
PUB=$(cat /home/z/my-project/.secrets/claude_signing_ed25519.pub)
RESP=$(curl -sS -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/user/ssh_signing_keys \
  -d "$(jq -n --arg key "$PUB" '{title: "Liner Website Port commit signing (2026-12-01 re-arm)", key: $key}')")
if jq -e '.id' <<<"$RESP" >/dev/null 2>&1; then
  echo "registered: key id $(jq -r '.id' <<<"$RESP") — \"$(jq -r '.title' <<<"$RESP")\""
  echo "created_at: $(jq -r '.created_at' <<<"$RESP")"
else
  echo "registration failed:"
  jq -c '{message, errors: (.errors // []) | .[0:2]}' <<<"$RESP" 2>/dev/null || head -c 300 <<<"$RESP"
  exit 1
fi
