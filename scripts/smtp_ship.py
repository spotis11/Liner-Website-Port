#!/usr/bin/env python3
"""Ship the Gmail SMTP identity into local .env and live-verify it.

- Writes SMTP_HOST / SMTP_PORT / SMTP_USER into .env (gitignored); SMTP_PASS is
  staged in .env by the owner flow and is READ here, never hardcoded, so this
  script carries no secret and is safe to commit.
- Then verifies AUTH against Gmail with retries across 465 (implicit TLS) and
  587 (STARTTLS) — the sandbox↔Gmail link drops sessions intermittently.
Prints masked results only.
"""
import re
import smtplib
import sys
import time
from pathlib import Path

ENV_PATH = Path("/home/z/my-project/.env")

SMTP_USER = "linersystem22@gmail.com"  # corrected identity (was ...2026, wrong)
SMTP_HOST = "smtp.gmail.com"
SMTP_PORT = "465"


def mask(value: str) -> str:
    if len(value) <= 4:
        return "***"
    return value[:2] + "…" + value[-2:]


def read_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in ENV_PATH.read_text().splitlines():
        m = re.match(r"^([A-Z_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip()
    return env


def update_env(env: dict[str, str]) -> None:
    wanted = {"SMTP_HOST": SMTP_HOST, "SMTP_PORT": SMTP_PORT, "SMTP_USER": SMTP_USER}
    lines = ENV_PATH.read_text().splitlines()
    seen: set[str] = set()
    out: list[str] = []
    for line in lines:
        m = re.match(r"^([A-Z_]+)=", line)
        if m and m.group(1) in wanted:
            if m.group(1) in seen:
                continue
            key = m.group(1)
            out.append(f"{key}={wanted[key]}")
            seen.add(key)
            continue
        out.append(line)
    missing = [k for k in wanted if k not in seen]
    if missing:
        out.append("")
        out.append("# Gmail app-password identity for the OTP mailer (owner-provided 2026-12-08)")
        out.extend(f"{k}={wanted[k]}" for k in missing)
    ENV_PATH.write_text("\n".join(out) + "\n")
    user_now = read_env().get("SMTP_USER", "")
    print(f".env identity: SMTP_USER={user_now}, SMTP_HOST/PORT pinned, pass {mask(env.get('SMTP_PASS', ''))}")


def auth_once(user: str, passwd: str, port: int) -> tuple[int, str]:
    """One AUTH attempt. Returns (code_or_0, detail)."""
    try:
        if port == 465:
            s = smtplib.SMTP_SSL(SMTP_HOST, 465, timeout=30)
        else:
            s = smtplib.SMTP(SMTP_HOST, 587, timeout=30)
            s.ehlo("liner-website-port")
            s.starttls()
        s.ehlo("liner-website-port")
        code, _ = s.login(user, passwd)
        s.noop()
        s.quit()
        return code, "accepted"
    except smtplib.SMTPAuthenticationError as exc:
        return int(exc.smtp_code), exc.smtp_error.decode(errors="replace")[:110]
    except Exception as exc:
        return 0, f"{type(exc).__name__}: {str(exc)[:110]}"


def verify(user: str, passwd: str) -> int:
    plan = [465, 587, 465, 587]
    for i, port in enumerate(plan, 1):
        code, detail = auth_once(user, passwd, port)
        if code == 235:
            print(f"AUTH OK via {port} (attempt {i}): 235 accepted (user {mask(user)}, pass {mask(passwd)})")
            return 0
        if code == 535:
            # Google answered definitively — retries cannot change BadCredentials
            print(f"AUTH REJECTED via {port} (attempt {i}): 535 {detail}")
            return 1
        print(f"transport drop via {port} (attempt {i}): {detail} — retrying…")
        time.sleep(2)
    print("AUTH UNVERIFIED: all attempts dropped by the transport")
    return 2


if __name__ == "__main__":
    env = read_env()
    update_env(env)
    user, passwd = SMTP_USER, env.get("SMTP_PASS", "")
    if not passwd:
        print("no SMTP_PASS staged in .env — nothing to verify")
        sys.exit(3)
    sys.exit(verify(user, passwd))
