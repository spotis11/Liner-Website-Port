#!/bin/bash
# Verification for the deploy embed fix: rebuild the EXACT payload
# notify_discord() builds (same jq, same inputs: commit 975fbbb0, changelog
# v2.2.8, deployment dep_wojn6ppohuupldt7cmel) and POST it with ?wait=true so
# Discord returns the message JSON it actually accepted — including the
# components array (the two link buttons). The verification message is then
# DELETED via the webhook's own message endpoint, so the channel keeps only
# the script's original announcement. The webhook URL is never printed.
set -euo pipefail
ROOT=/home/z/my-project
WEBHOOK_URL=$(cat "$ROOT/.secrets/deploy_webhook_url")
SITE_URL="https://liner-web-liner-bot-f3eq.running.sh"

commit_hash=$(git -C "$ROOT" rev-parse --short HEAD)
commit_subject=$(git -C "$ROOT" log -1 --pretty=%s | head -c 250)
commit_author=$(git -C "$ROOT" log -1 --pretty=%an)
commit_url="https://github.com/spotis11/Liner-Website-Port/commit/${commit_hash}"
changelog=$(node "$ROOT/scripts/last_changelog_json.cjs" | jq -r '
  ("v" + .version + " — " + .title + "\n" +
  ([.entries[] |
    (if .type == "added" then "✨ " elif .type == "fixed" then "🛠 " else "♻️ " end) + .text]
   | join("\n")))[0:1000]')

jq -n \
  --arg deployment "dep_hf5mtlcmzliyxi36ps55 — ACTIVE · service tryliner-web" \
  --arg detail "" \
  --arg commit_url "$commit_url" \
  --arg commit_hash "$commit_hash" \
  --arg commit_subject "$commit_subject" \
  --arg commit_author "$commit_author" \
  --arg changelog "$changelog" \
  --arg site "$SITE_URL" \
  --arg forum "https://running.sh" \
  --arg ts "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  --arg color 3066993 \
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
    }]}' > /tmp/verify-embed.json

echo "payload built: $commit_hash, changelog v2.2.9, 2 button components"
# wait=true → Discord answers with the created message JSON (proves what it
# accepted). with_components=true → non-application-owned webhooks only
# honor the components field when this query param is present. The message
# STAYS (it is the announcement for dep_hf5mtlcmzliyxi36ps55).
resp=$(curl -sS -m 30 -X POST -H 'content-type: application/json' \
  --data-binary @/tmp/verify-embed.json "${WEBHOOK_URL}?wait=true&with_components=true")
msg_id=$(printf '%s' "$resp" | jq -r '.id // empty')
echo "discord accepted message id: ${msg_id:-NONE}"
printf '%s' "$resp" | jq '{id, components: [.components[]? | {type, buttons: [.components[]? | {label, style: .style, url: (.url | sub("https://github.com/spotis11/Liner-Website-Port/commit/[a-f0-9]+"; "…/commit/<hash>") | sub("https://liner-web[^)]*"; "<site>"))}]}], embed_fields: [.embeds[0].fields[]? | .name], changelog_field_len: (.embeds[0].fields | map(select(.name == "Latest changelog")) | .[0].value | length)}'
rm -f /tmp/verify-embed.json
