#!/usr/bin/env python3
# Restore the FULL workspace .env from the running.sh platform variables API
# using reveal=1 (values exist platform-side; the default view masks them).
# Values are written straight into .env (chmod 600) and NEVER printed.
import json
import os
import subprocess
import sys

SVC = "svc_vkzivjf5qsvnv3sivtbn"
ENV = "env_zw22hwmnsgk42ukvscmn"
TOKEN = open("/home/z/my-project/.secrets/running_token").read().strip()
ENV_PATH = "/home/z/my-project/.env"

url = f"https://running.sh/api/v1/services/{SVC}/variables?environmentId={ENV}&reveal=1"
raw = subprocess.run(
    ["curl", "-sS", "-H", f"Authorization: Bearer {TOKEN}", url],
    capture_output=True, text=True, timeout=60,
)
if raw.returncode != 0:
    print("curl failed:", raw.stderr[:200])
    sys.exit(1)

try:
    data = json.loads(raw.stdout)["data"]
except Exception as err:
    print("unexpected API shape:", type(err).__name__, raw.stdout[:120])
    sys.exit(1)

# keep local-only keys (DATABASE_URL sandbox path etc.)
local = {}
if os.path.exists(ENV_PATH):
    for line in open(ENV_PATH):
        line = line.strip()
        if line and "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            local[k] = v

lines, got, empty = [], [], []
seen = set()
for item in data:
    name = item.get("name", "")
    value = item.get("value")
    if name == "DATABASE_URL":
        continue  # keep the sandbox-local copy
    if value:
        lines.append(f"{name}={value}")
        seen.add(name)
        got.append(name)
    else:
        empty.append(f"{name}")

for k, v in local.items():
    if k not in seen:
        lines.append(f"{k}={v}")

with open(ENV_PATH, "w") as fh:
    fh.write("\n".join(lines) + "\n")
os.chmod(ENV_PATH, 0o600)
print("restored with values:", ", ".join(got) if got else "NONE")
print("still empty/masked:", ", ".join(empty) if empty else "none")
print("local-only kept:", ", ".join(k for k in local if k not in seen) or "none")
