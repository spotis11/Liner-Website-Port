#!/usr/bin/env python3
"""End-to-end OTP check on the running.sh deployment.

1. POST /v1/auth/login with the service-account credentials (read from .env,
   never printed). The gate engages after upstream accepts; a healthy mail
   transport turns the old 503 CODE_SEND_FAILED into 200 + otpRequired.
2. Fetch the service runtime logs from the running.sh API and show the last
   [otp] lines so the send success/failure is visible.
Prints response KEYS only (the sealed vault token stays out of the transcript).
"""
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path("/home/z/my-project")
SITE = "https://liner-web-liner-bot-f3eq.running.sh"
API = "https://running.sh/api/v1"
SVC = "svc_vkzivjf5qsvnv3sivtbn"
ENV_ID = "env_zw22hwmnsgk42ukvscmn"


def read_kv(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in path.read_text().splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip().strip('"')
    return out


def main() -> int:
    env = read_kv(ROOT / ".env")
    email = env.get("LINER_SERVICE_EMAIL", "")
    password = env.get("LINER_SERVICE_PASS", "")
    if not email or not password:
        print("service credentials missing in .env")
        return 3

    body = json.dumps({"email": email, "password": password}).encode()
    req = urllib.request.Request(
        f"{SITE}/v1/auth/login",
        data=body,
        headers={"content-type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            status = resp.status
            payload = json.loads(resp.read().decode())
    except urllib.error.HTTPError as exc:
        status = exc.code
        try:
            payload = json.loads(exc.read().decode())
        except Exception:
            payload = {}
    except Exception as exc:
        print(f"transport failure reaching prod: {type(exc).__name__}: {str(exc)[:140]}")
        return 2

    keys = sorted(payload.keys())
    otp_required = bool(payload.get("otpRequired") or payload.get("otp"))
    print(f"login: HTTP {status}, keys={keys}, otpRequired={otp_required}")
    if status == 200 and otp_required:
        print("gate verdict: session sealed, OTP path engaged, NO 503")
    elif status == 200:
        print("gate verdict: login released WITHOUT the gate (service account may be exempt) — logs decide")
    else:
        print(f"gate verdict: rejected — code={payload.get('code')}")

    # runtime logs: last non-prisma [otp]-related lines
    token = read_kv(ROOT / ".secrets" / "running_token").get("RUNNING_TOKEN") or \
        (ROOT / ".secrets" / "running_token").read_text().strip()
    req = urllib.request.Request(
        f"{API}/services/{SVC}/logs?environmentId={ENV_ID}",
        headers={"Authorization": f"Bearer {token}"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        rows = json.loads(resp.read().decode()).get("data") or []
    otp_lines = [
        (r.get("message") or "")
        for r in rows
        if r.get("source") == "runtime" and "otp" in (r.get("message") or "").lower()
        and "prisma" not in (r.get("message") or "").lower()
    ]
    print(f"runtime [otp] lines (last 4 of {len(otp_lines)}):")
    for line in otp_lines[-4:]:
        print("  |", line[:200])
    failed = any("CODE_SEND_FAILED" in l or "mail send failed" in l for l in otp_lines[-6:])
    sent = any("sent" in l.lower() for l in otp_lines[-6:])
    print(f"logs verdict: sent-marker={sent}, recent-failure={failed}")
    return 0 if (status == 200 and otp_required and not failed and sent) else 1


if __name__ == "__main__":
    sys.exit(main())
