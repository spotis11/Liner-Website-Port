#!/usr/bin/env bash
# Restore the workspace .env from the running.sh service variables — the
# sandbox recycle wiped the local .env but the platform still holds every
# value. Values are written to .env (chmod 600) and NEVER printed.
set -euo pipefail
TOKEN=$(cat /home/z/my-project/.secrets/running_token)
SVC=svc_vkzivjf5qsvnv3sivtbn
ENV=env_zw22hwmnsgk42ukvscmn

curl -sS -H "Authorization: Bearer $TOKEN" \
  "https://running.sh/api/v1/services/$SVC/variables?environmentId=$ENV" \
  > /tmp/liner-vars.json

# keep the local DATABASE_URL (sandbox path) — the service copy points at the
# container path and would break local prisma/dev
python3 - <<'PYEOF'
import json, os

data = json.load(open("/tmp/liner-vars.json"))["data"]
local_env = {}
if os.path.exists("/home/z/my-project/.env"):
    for line in open("/home/z/my-project/.env"):
        if "=" in line and not line.strip().startswith("#"):
            k, v = line.strip().split("=", 1)
            local_env[k] = v

lines = []
restored, skipped = [], []
for item in data:
    name = item.get("name", "")
    value = item.get("value")
    masked = item.get("masked", False)
    if name == "DATABASE_URL":
        skipped.append(name)
        continue
    if value is None or value == "" or masked:
        skipped.append(f"{name} (no value)")
        continue
    lines.append(f"{name}={value}")
    restored.append(name)

# preserve any existing local-only keys (DATABASE_URL first)
for k, v in local_env.items():
    if k not in [l.split("=", 1)[0] for l in lines]:
        lines.append(f"{k}={v}")

with open("/home/z/my-project/.env", "w") as f:
    f.write("\n".join(lines) + "\n")
os.chmod("/home/z/my-project/.env", 0o600)
print("restored keys:", ", ".join(restored))
print("skipped:", ", ".join(skipped) if skipped else "none")
PYEOF
rm -f /tmp/liner-vars.json
