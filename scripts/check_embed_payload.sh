#!/bin/bash
# Validates the webhook payload construction in running_deploy_web.sh WITHOUT
# posting anything: extracts the jq -n program verbatim from the script,
# renders it with the real git HEAD values, and asserts the shape
# (exactly one changelog field, exactly two link buttons, no "Open" field).
set -euo pipefail
ROOT=/home/z/my-project
SCRIPT=$ROOT/scripts/running_deploy_web.sh

PROG=$(python3 - "$SCRIPT" <<'PYEOF'
import sys
lines = open(sys.argv[1]).read().splitlines()
start = next(i for i, l in enumerate(lines) if l.lstrip().startswith("'{username:"))
end = next(i for i, l in enumerate(lines) if i > start and l.rstrip().endswith("|| return 0"))
block = lines[start:end + 1]
block[0] = block[0].lstrip().lstrip("'")
block[-1] = block[-1].split("> /tmp/")[0].rstrip()
block[-1] = block[-1].rstrip("'").rstrip()
print("\n".join(block))
PYEOF
)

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
  --arg deployment "dep_testdummy — ACTIVE · service tryliner-web" \
  --arg detail "" \
  --arg commit_url "$commit_url" \
  --arg commit_hash "$commit_hash" \
  --arg commit_subject "$commit_subject" \
  --arg commit_author "$commit_author" \
  --arg changelog "$changelog" \
  --arg site "https://liner-web-liner-bot-f3eq.running.sh" \
  --arg forum "https://running.sh" \
  --arg ts "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  --arg color "3066993" \
  "$PROG" > /tmp/liner-payload-check.json

echo "payload valid JSON, shape:"
jq '{field_names: [.embeds[0].fields[].name],
     changelog_first_line: (.embeds[0].fields[] | select(.name=="Latest changelog").value | split("\n")[0]),
     buttons: [.components[0].components[] | {label, style, url}]}' /tmp/liner-payload-check.json
N_FIELDS=$(jq '.embeds[0].fields | length' /tmp/liner-payload-check.json)
N_BUTTONS=$(jq '[.components[0].components[]?] | length' /tmp/liner-payload-check.json)
OPEN_FIELD=$(jq '[.embeds[0].fields[] | select(.name=="Open")] | length' /tmp/liner-payload-check.json)
echo "checks: fields=$N_FIELDS buttons=$N_BUTTONS open_field=$OPEN_FIELD"
[ "$N_FIELDS" -eq 3 ] && [ "$N_BUTTONS" -eq 2 ] && [ "$OPEN_FIELD" -eq 0 ] \
  && echo "PAYLOAD OK: one changelog, two buttons, no Open field" \
  || { echo "PAYLOAD SHAPE WRONG"; exit 1; }
rm -f /tmp/liner-payload-check.json
