#!/bin/bash
# One-shot test: does this INCOMING webhook accept link-button components?
# Posts a minimal embed + 2 link buttons (wait=true), prints only the HTTP
# status and any error code, then deletes the test message (204) so the
# channel stays clean. The webhook URL is never echoed.
set -uo pipefail
W=$(cat /home/z/my-project/.secrets/deploy_webhook_url)
PAYLOAD=$(jq -n \
  --arg site "https://liner-web-liner-bot-f3eq.running.sh" \
  --arg commit "https://github.com/spotis11/Liner-Website-Port/commit/8c6528819a16858a9fecb98a600e3345de2c88da" \
  '{
    content: "component capability test — self-deletes in a moment",
    embeds: [{title: "Button support probe", color: 3066993}],
    components: [{
      type: 1,
      components: [
        {type: 2, style: 5, label: "Open Liner", url: $site},
        {type: 2, style: 5, label: "View commit", url: $commit}
      ]
    }]
  }')
RESP_FILE=/tmp/wh_test_resp.json
HTTP=$(curl -sS -o "$RESP_FILE" -w '%{http_code}' -H 'content-type: application/json' \
  --data-binary "$PAYLOAD" "$W?wait=true")
echo "POST status: $HTTP"
MSG_ID=$(jq -r '.id // empty' "$RESP_FILE" 2>/dev/null)
if [ -n "$MSG_ID" ]; then
  echo "message id: $MSG_ID (buttons accepted)"
  DEL=$(curl -sS -o /dev/null -w '%{http_code}' -X DELETE "$W/messages/$MSG_ID")
  echo "delete status: $DEL"
else
  echo "error body: $(jq -c '{code: .code, message: .message}' "$RESP_FILE" 2>/dev/null || head -c 200 "$RESP_FILE")"
  echo "RESULT: components NOT accepted by this webhook"
fi
rm -f "$RESP_FILE"
