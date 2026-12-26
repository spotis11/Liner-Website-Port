#!/bin/bash
# Deploy the Liner web app (prebuilt Next.js standalone) to running.sh as a
# third service in the "liner-bot" project. Requires a completed build:
#   npm run build   (produces .next/standalone per package.json)
# Secrets come from the gitignored .env, extracted silently — never printed,
# never shipped inside the image (running.sh injects them as env vars).
set -euo pipefail

API="${RUNNING_API_URL:-https://running.sh}/api/v1"
# repo root = the directory this script lives in (scripts/) + one up — the
# deploy works from any checkout, not only the original absolute path
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOKEN=$(cat "$ROOT/.secrets/running_token")
rs() { curl -sS -H "Authorization: Bearer $TOKEN" -H "content-type: application/json" "$@"; }
STG=/tmp/liner-web-staging

envval() { grep -E "^$1=" "$ROOT/.env" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' | tr -d ' '; }

# Discord announcement: when a deployment settles, post "New update from Liner
# Website Port" with the deployment id/status, the GitHub commit behind it and
# the newest changelog release, plus TWO real link buttons — Open Liner and
# View commit. Incoming webhooks DO accept style-5 link components (verified
# 200 against the live webhook, 2026-12-01; the earlier "buttons are dropped"
# claim came from a bad test — the probe message was deleted right after).
# The webhook URL lives in .secrets and is never printed.
WEBHOOK_URL=$(cat "$ROOT/.secrets/deploy_webhook_url" 2>/dev/null || true)
# Signing secret for the deploy hook (Standard Webhooks shape: whsec_ + the
# base64 key). Kept in .secrets like the URL itself, never in the repo.
WEBHOOK_SECRET=$(cat "$ROOT/.secrets/deploy_webhook_secret" 2>/dev/null || echo "${DEPLOY_WEBHOOK_SECRET:-}")
SITE_URL="https://liner-web-liner-bot-f3eq.running.sh"
FORUM_URL="https://running.sh"
ANNOUNCED=0

notify_discord() {
  # $1 = "ACTIVE" | "FAILED";  $2 = optional failure detail
  [ -n "${WEBHOOK_URL:-}" ] || return 0
  ANNOUNCED=1
  local status="$1" detail="${2:-}"
  local commit_hash commit_subject commit_author commit_url
  commit_hash=$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo "unknown")
  commit_subject=$(git -C "$ROOT" log -1 --pretty=%s 2>/dev/null | head -c 250 || true)
  commit_author=$(git -C "$ROOT" log -1 --pretty=%an 2>/dev/null || echo "unknown")
  commit_url="https://github.com/spotis11/Liner-Website-Port/commit/${commit_hash}"
  # newest changelog release → embed field; truncate inside jq so the
  # 1024-char Discord field limit is respected without splitting a UTF-8 char
  local changelog="Changelog data unavailable"
  local changelog_json
  if changelog_json=$(node "$ROOT/scripts/last_changelog_json.cjs" 2>/dev/null); then
    changelog=$(printf '%s' "$changelog_json" | jq -r '
      ("v" + .version + " — " + .title + "\n" +
      ([.entries[] |
        (if .type == "added" then "✨ " elif .type == "fixed" then "🛠 " else "♻️ " end) + .text]
       | join("\n")))[0:1000]' 2>/dev/null || echo "Changelog data unavailable")
  fi
  local color=3066993
  [ "$status" = "ACTIVE" ] || color=15158332
  jq -n \
    --arg deployment "${D:-unknown} — $status · service tryliner-web" \
    --arg detail "$detail" \
    --arg commit_url "$commit_url" \
    --arg commit_hash "$commit_hash" \
    --arg commit_subject "$commit_subject" \
    --arg commit_author "$commit_author" \
    --arg changelog "$changelog" \
    --arg site "$SITE_URL" \
    --arg forum "$FORUM_URL" \
    --arg ts "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    --arg color "$color" \
    '{username: "Liner Deploys",
      embeds: [{
        title: "New update from Liner Website Port",
        color: ($color | tonumber),
        fields: (
          [{name: "Deployment", value: $deployment},
           {name: "GitHub", value: ("[" + $commit_hash + "](" + $commit_url + ") — " + $commit_subject + "\nauthor: " + $commit_author)},
           {name: "Latest changelog", value: $changelog}]
          + (if $detail != "" then [{name: "Failure detail", value: $detail}] else [] end)
        ),
        footer: {text: "deployed from running.sh"},
        timestamp: $ts
      }],
      components: [{
        type: 1,
        components: [
          {type: 2, style: 5, label: "Open Liner", url: $site},
          {type: 2, style: 5, label: "View commit", url: $commit_url}
        ]
      }]}' > /tmp/liner-deploy-webhook.json 2>/dev/null || return 0
  # with_components=true: non-application-owned webhooks IGNORE the
  # components field without it (Discord docs, execute-webhook) — that was
  # the real reason the buttons never rendered; style-5 link buttons are
  # non-interactive and are allowed with the param.
  # Sign the payload when a secret is configured: Standard Webhooks shape,
  # HMAC-SHA256 over "<id>.<timestamp>.<body>", key = base64 part of whsec_...
  # Discord ignores the extra headers; any verifying receiver can check them.
  local -a sign_headers=()
  if [ -n "${WEBHOOK_SECRET:-}" ]; then
    local ts msg_id sig
    ts=$(date +%s)
    msg_id=$(openssl rand -hex 16 2>/dev/null || date +%s%N)
    sig=$(python3 - "$WEBHOOK_SECRET" "$msg_id" "$ts" /tmp/liner-deploy-webhook.json <<'PYEOF'
import base64, hashlib, hmac, sys
secret, msg_id, ts, path = sys.argv[1:5]
key_b64 = secret.split("_", 1)[1] if secret.startswith("whsec_") else secret
key = base64.b64decode(key_b64)
body = open(path, "rb").read()
digest = hmac.new(key, f"{msg_id}.{ts}.".encode() + body, hashlib.sha256).digest()
print(base64.b64encode(digest).decode())
PYEOF
)
    sign_headers=(-H "webhook-id: $msg_id" -H "webhook-timestamp: $ts" -H "webhook-signature: v1,$sig")
  fi
  curl -sS -H 'content-type: application/json' ${sign_headers[@]+"${sign_headers[@]}"} --data-binary @/tmp/liner-deploy-webhook.json "${WEBHOOK_URL}?with_components=true" >/dev/null 2>&1 \
    || echo "discord webhook post failed (non-fatal)" >&2
  rm -f /tmp/liner-deploy-webhook.json
}

# non-zero exit anywhere (missing build, upload error, poll timeout) → announce
trap 'code=$?; if [ $code -ne 0 ] && [ "${ANNOUNCED:-0}" -eq 0 ]; then
  D=${D:-unknown} notify_discord "FAILED" "deploy script exited with code $code"
fi' EXIT

# 0) build guard
[ -f "$ROOT/.next/standalone/server.js" ] || { echo "no .next/standalone — run: npm run build" >&2; exit 1; }

# 1) service: reuse or create "tryliner-web" (renamed on the platform; the
#    generated URL liner-web-liner-bot-f3eq.running.sh still uses the slug)
P=prj_qlg6u7iilas32ilkbv4j
E=env_zw22hwmnsgk42ukvscmn
S=$(rs "$API/projects/$P/canvas?environmentId=$E" | jq -r '.data.services[]? | select(.name=="tryliner-web") | .id' | head -1)
if [ -z "${S:-}" ]; then
  S=svc_vkzivjf5qsvnv3sivtbn   # known id — never create a duplicate
  echo "canvas lookup missed; using known service id $S"
fi
echo "service: $S"

# 2) container settings
rs -X PATCH "$API/services/$S" \
  -d '{"port":3000,"healthcheckPath":"/api/health","healthcheckTimeoutSeconds":600,"sleepAfterSeconds":1800}' \
  | jq -c '{port: .data.port, healthcheck: .data.healthcheckPath, healthcheckTimeout: .data.healthcheckTimeoutSeconds}'

# 3) variables — only keys actually present in .env (secrets lost in the
#    2026-11-16 workspace rebuild stay ABSENT so the runtime degrades exactly
#    as designed, never on empty strings); DATABASE_URL points at the
#    container path (the sandbox path is what .env carries locally)
python3 - "$ROOT/.env" > /tmp/liner-web-vars.json << 'PYEOF'
import json, re, sys
env = {}
for line in open(sys.argv[1]):
    m = re.match(r"^([A-Z_]+)=(.*)$", line.strip())
    if m:
        env[m.group(1)] = m.group(2).strip().strip('"')
keys = ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "DB_MIRROR_EXPORT_KEY",
        "LINER_UPSTREAM_BASE",
        "LINER_SERVICE_EMAIL", "LINER_SERVICE_PASS", "SMTP_USER", "SMTP_PASS",
        # evi.wtf session cookie (aural_session) for the lyrics-sync engine
        "EVI_SESSION",
        # admin-gate bootstrap secret (announcements/moderation on this host
        # cannot verify Liner tokens — the upstream WAF blocks datacenter
        # egress; the owner pastes this value once in the announcement tab)
        "ADMIN_GATE_SECRET"]
out = {k: env[k] for k in keys if env.get(k)}
out["DATABASE_URL"] = "file:/app/db/custom.db"
# The z.ai relay (liner-music.space-z.ai) is retired — the owner dropped that
# path. The platform still carries the old AI_TRANSLATE_RELAY_URL value, so
# the deploy writes an EMPTY string over it: the route treats an empty relay
# URL as absent and stops wasting a failing hop on every romanize/translate.
out["AI_TRANSLATE_RELAY_URL"] = ""
print(json.dumps({"set": out}))
PYEOF
echo "variables set (names only):"
rs -X PATCH "$API/services/$S/variables?environmentId=$E" --data-binary @/tmp/liner-web-vars.json \
  | jq -r '(.data[]?.name) // .'
rm -f /tmp/liner-web-vars.json

# 4) staging: standalone bundle WITHOUT .env (secrets), current DB, Dockerfile
rm -rf "$STG" && mkdir -p "$STG/db"
cp -r "$ROOT/.next/standalone" "$STG/standalone"
rm -f "$STG/standalone/.env"
# the AI-translate route powers /api/ai-translate via z-ai-web-dev-sdk, which
# resolves its credentials from .z-ai-config (project dir / home / /etc).
# running.sh has none, so ship the sandbox's config into the standalone root
# (server cwd) — stays out of git, ships only inside the deploy tarball.
# MISSING CONFIG = /api/ai-translate 502s in production (the 2026-11-20
# incident: /etc/.z-ai-config mounted after the tarball was cut), so this is
# a hard guard, and the staged file is verified inside the tarball below.
if [ ! -r /etc/.z-ai-config ]; then
  echo "FATAL: /etc/.z-ai-config missing — /api/ai-translate would 502. Deploy aborted." >&2
  exit 1
fi
# rm first: a previously staged copy carries /etc's read-only 444 mode and
# cp would refuse to overwrite it
rm -f "$STG/standalone/.z-ai-config"
cp /etc/.z-ai-config "$STG/standalone/.z-ai-config"
chmod 644 "$STG/standalone/.z-ai-config"
# the migration announcement is only for space-z.ai visitors — never ship it
# to running.sh (loader tag in index.html + the JS file itself)
sed -i '/INJECT:liner-migration-announcement-v/d; /liner-announcement\.js/d' \
  "$STG/standalone/public/liner/index.html" 2>/dev/null || true
rm -f "$STG/standalone/public/liner/liner-announcement.js"
# the closure notice ("LINER HAS BEEN CLOSED...") is likewise space-z.ai only
# — owner order: never deploy it to running.sh until they say so (loader tag
# in index.html + the JS file itself; liner-closed.js is also hostname-gated)
sed -i '/INJECT:liner-closed-notice-v/d; /liner-closed\.js/d' \
  "$STG/standalone/public/liner/index.html" 2>/dev/null || true
rm -f "$STG/standalone/public/liner/liner-closed.js"

# version.json — the manifest the shell's updater polls. Written into the
# staged bundle at deploy time so it always describes EXACTLY this
# deployment: the changelog version (same extractor as the Discord announce
# and the shell's baked client version), the shell BUILD id (same helper the
# shell build baked into the updater — lets same-version rebuilds greet, the
# git SHA could never: it does not exist yet when the shell is built) and
# the asset list the client pre-downloads with a progress bar before the
# update applies. No version.json → clients never see an update splash.
DEPLOY_VER=$(node "$ROOT/scripts/last_changelog_json.cjs" 2>/dev/null | jq -r '.version' 2>/dev/null || true)
[ -n "$DEPLOY_VER" ] || { echo "FATAL: no changelog version — the updater needs version.json (is liner-app/node_modules/typescript present?)" >&2; exit 1; }
PUBLINER="$STG/standalone/public/liner"
DEPLOY_BUILD_ID=$(bash "$ROOT/scripts/liner_build_id.sh" \
  "$PUBLINER"/shim-*.js \
  "$PUBLINER"/fan-features-*.js \
  "$ROOT/liner-app/web-beta/updater.ts" \
  "$PUBLINER/assets")
python3 - "$PUBLINER" "$DEPLOY_VER" "$DEPLOY_BUILD_ID" <<'PYEOF'
import datetime, json, os, sys
pub, version, build = sys.argv[1], sys.argv[2], sys.argv[3]
assets = []
for dirpath, _, filenames in os.walk(pub):
    for fn in sorted(filenames):
        full = os.path.join(dirpath, fn)
        rel = os.path.relpath(full, pub).replace(os.sep, "/")
        assets.append({"path": "/liner/" + rel, "bytes": os.path.getsize(full)})
assets.sort(key=lambda a: -a["bytes"])
now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
manifest = {"version": version, "build": build, "generatedAt": now, "assets": assets}
with open(os.path.join(pub, "version.json"), "w") as fh:
    json.dump(manifest, fh, indent=1)
print(f"version.json: v{version} build {build} — {len(assets)} assets, {sum(a['bytes'] for a in assets)/1e6:.1f} MB")
PYEOF

cp "$ROOT/db/custom.db" "$STG/db/custom.db"
cp "$ROOT/deploy/web/Dockerfile" "$STG/Dockerfile"
tar -czf /tmp/liner-web.tgz -C "$STG" Dockerfile standalone db
echo "tarball: $(du -h /tmp/liner-web.tgz | cut -f1)"
# the credential file must actually be inside the tarball — verify, never hope
# (grep -c, NOT -q: with pipefail, -q's early exit SIGPIPEs tar mid-listing
# and the pipeline reports failure even when the file is present)
if [ "$(tar -tzf /tmp/liner-web.tgz 2>/dev/null | grep -c '\.z-ai-config')" -lt 1 ]; then
  echo "FATAL: tarball lacks standalone/.z-ai-config — /api/ai-translate would 502. Deploy aborted." >&2
  rm -f /tmp/liner-web.tgz
  exit 1
fi

# 5) upload deploy
D=$(curl -sS -H "Authorization: Bearer $TOKEN" -F "source=@/tmp/liner-web.tgz" \
  "$API/services/$S/deployments/upload?environmentId=$E" | jq -r '.data.id')
rm -f /tmp/liner-web.tgz
echo "$S" | tee "$ROOT/scripts/.liner_web_svc_id"
echo "$D" | tee "$ROOT/scripts/.last_web_deploy_id"
echo "deployment: $D  (poll: scripts/running_poll_bot.sh $D <svc> <prj> <env>)"

# 6) wait for the deployment to settle, then announce it in Discord
STATUS=""
for _ in $(seq 1 40); do # 40 × 15s = 10 min ceiling
  STATUS=$(rs "$API/deployments/$D" 2>/dev/null | jq -r '.data.status // "unknown"' 2>/dev/null || echo unknown)
  case "$STATUS" in active | error | failed | canceled) break ;; esac
  sleep 15
done
echo "deployment status: $STATUS"
if [ "$STATUS" = "active" ]; then
  notify_discord "ACTIVE"
  echo "announced in Discord: new update from Liner Website Port (visit $SITE_URL)"
else
  DETAIL=$(rs "$API/deployments/$D/logs" 2>/dev/null | jq -r '.data[]? | "\(.level) \(.message)"' 2>/dev/null | tail -5 | head -c 800 || true)
  notify_discord "FAILED" "final status $STATUS. ${DETAIL:-no deploy logs returned}"
  echo "announced in Discord: deployment $D failed ($STATUS)"
  exit 1
fi
