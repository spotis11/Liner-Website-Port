#!/usr/bin/env python3
"""Ship the Gmail SMTP identity into local .env and live-verify it.

- Writes SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS into /home/z/my-project/.env
  (file is gitignored; values are never printed).
- Then opens smtp.gmail.com:465 over implicit TLS and performs AUTH to prove the
  app password is accepted BEFORE anything is deployed.
Prints masked results only.
"""
import re
import smtplib
import sys
from pathlib import Path

ENV_PATH = Path("/home/z/my-project/.env")

APP_PASSWORD_SPACED = "yepb fuwn dzvg gnpv"  # owner-provided Gmail app password
SMTP_USER = "linersystem2026@gmail.com"
SMTP_HOST = "smtp.gmail.com"
SMTP_PORT = "465"
SMTP_PASS = APP_PASSWORD_SPACED.replace(" ", "")  # Gmail accepts the bare 16 chars


def mask(value: str) -> str:
    if len(value) <= 4:
        return "***"
    return value[:2] + "…" + value[-2:]


def update_env() -> None:
    lines = ENV_PATH.read_text().splitlines()
    wanted = {
        "SMTP_HOST": SMTP_HOST,
        "SMTP_PORT": SMTP_PORT,
        "SMTP_USER": SMTP_USER,
        "SMTP_PASS": SMTP_PASS,
    }
    seen: set[str] = set()
    out: list[str] = []
    for line in lines:
        m = re.match(r"^([A-Z_]+)=", line)
        if m and m.group(1) in wanted:
            if m.group(1) in seen:
                continue  # drop duplicates
            key = m.group(1)
            out.append(f"{key}={wanted[key]}")
            seen.add(key)
            continue
        out.append(line)
    missing = [k for k in wanted if k not in seen]
    if missing:
        # append a labelled block so the next deploy ships the identity
        out.append("")
        out.append("# Gmail app-password identity for the OTP mailer (owner-provided 2026-12-08)")
        out.extend(f"{k}={wanted[k]}" for k in missing)
    ENV_PATH.write_text("\n".join(out) + "\n")
    print(f".env updated: {', '.join(sorted(wanted))} set (values masked: {mask(SMTP_PASS)})")


def verify() -> int:
    try:
        with smtplib.SMTP_SSL(SMTP_HOST, int(SMTP_PORT), timeout=30) as smtp:
            smtp.ehlo("liner-website-port")
            code, msg = smtp.login(SMTP_USER, SMTP_PASS)[0], b"ok"
            smtp.noop()
        print(f"AUTH result: {code} (user {mask(SMTP_USER)}, pass {mask(SMTP_PASS)})")
        return 0 if code == 235 else 1
    except smtplib.SMTPAuthenticationError as exc:
        print(f"AUTH REJECTED: SMTP {exc.smtp_code}: {exc.smtp_error.decode(errors='replace')[:120]}")
        return 1
    except Exception as exc:  # network/TLS failure
        print(f"TRANSPORT FAILURE: {type(exc).__name__}: {str(exc)[:160]}")
        return 2


if __name__ == "__main__":
    update_env()
    sys.exit(verify())
