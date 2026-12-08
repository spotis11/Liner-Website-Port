#!/usr/bin/env python3
"""Prod OTP probe via own-DB register (no upstream credentials needed).

POST /api/auth/register with linersystem22+otpprobe@gmail.com — the gate mints
a 6-digit code and emails it to that address (Gmail plus-addressing → lands in
the owner's linersystem22@gmail.com inbox). Verdict:
  - 200 + otpRequired:true  → code minted AND emailed (old behaviour: 503)
  - 503 CODE_SEND_FAILED    → mail transport still broken
Then pulls runtime logs and prints the last [otp] lines as corroboration.
Prints response KEYS only (vault token never enters the transcript).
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
PROBE_EMAIL = "linersystem22+otpprobe@gmail.com"


def post_json(url: str, payload: dict, headers: dict | None = None) -> tuple[int, dict]:
    body = json.dumps(payload).encode()
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"content-type": "application/json", **(headers or {})},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode())
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, json.loads(exc.read().decode())
        except Exception:
            return exc.code, {}


def main() -> int:
    status, payload = post_json(
        f"{SITE}/api/auth/register",
        {
            "email": PROBE_EMAIL,
            "password": "OtpProbe#2026-12-08",
            "username": "otpprobe",
            "displayName": "OTP probe",
        },
    )
    keys = sorted(payload.keys())
    print(f"register: HTTP {status}, keys={keys}")
    print(f"otpRequired={payload.get('otpRequired')} code={payload.get('code')}")
    if status == 200 and payload.get("otpRequired"):
        print("VERDICT: gate engaged, code minted, SMTP send did NOT fail (was 503 before)")
    elif payload.get("code") == "EMAIL_TAKEN":
        print("probe email already registered — use a different plus-suffix")
        return 3
    elif status == 503:
        print("VERDICT: mail transport still failing")
        return 1
    else:
        print("unexpected response shape — inspect manually")
        return 1

    token = (ROOT / ".secrets" / "running_token").read_text().strip()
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
    print(f"runtime [otp] lines (last 5 of {len(otp_lines)}):")
    for line in otp_lines[-5:]:
        print("  |", line[:200])
    recent_fail = any("CODE_SEND_FAILED" in l or "mail send failed" in l for l in otp_lines[-5:])
    recent_ok = any("sent" in l.lower() or "delivered" in l.lower() or "accepted" in l.lower()
                    for l in otp_lines[-5:])
    print(f"logs: send-success-marker={recent_ok}, recent-failure={recent_fail}")
    return 0 if (status == 200 and payload.get("otpRequired") and not recent_fail) else 1


if __name__ == "__main__":
    sys.exit(main())
