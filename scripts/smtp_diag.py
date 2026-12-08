#!/usr/bin/env python3
"""Diagnose the Gmail AUTH path from the sandbox: 465 implicit TLS and 587 STARTTLS.

Reads SMTP creds from /home/z/my-project/.env (never printed). Prints the SMTP
conversation transcript (password is not part of the transcript — smtplib masks
it in debug output).
"""
import smtplib
import sys
from pathlib import Path

ENV = {}
for line in Path("/home/z/my-project/.env").read_text().splitlines():
    if "=" in line and line.split("=", 1)[0].strip().isidentifier():
        k, v = line.split("=", 1)
        ENV[k.strip()] = v.strip()

USER, PASS = ENV["SMTP_USER"], ENV["SMTP_PASS"]


def try_465() -> int:
    print("--- smtp.gmail.com:465 (implicit TLS) ---")
    try:
        s = smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30)
        s.set_debuglevel(1)
        s.ehlo("liner-website-port")
        code, _ = s.login(USER, PASS)
        s.noop()
        s.quit()
        print(f"RESULT 465: AUTH {code}")
        return 0 if code == 235 else 1
    except smtplib.SMTPAuthenticationError as exc:
        print(f"RESULT 465: REJECTED {exc.smtp_code}: {exc.smtp_error.decode(errors='replace')[:150]}")
        return 1
    except Exception as exc:
        print(f"RESULT 465: {type(exc).__name__}: {str(exc)[:200]}")
        return 2


def try_587() -> int:
    print("--- smtp.gmail.com:587 (STARTTLS) ---")
    try:
        s = smtplib.SMTP("smtp.gmail.com", 587, timeout=30)
        s.set_debuglevel(1)
        s.ehlo("liner-website-port")
        s.starttls()
        s.ehlo("liner-website-port")
        code, _ = s.login(USER, PASS)
        s.noop()
        s.quit()
        print(f"RESULT 587: AUTH {code}")
        return 0 if code == 235 else 1
    except smtplib.SMTPAuthenticationError as exc:
        print(f"RESULT 587: REJECTED {exc.smtp_code}: {exc.smtp_error.decode(errors='replace')[:150]}")
        return 1
    except Exception as exc:
        print(f"RESULT 587: {type(exc).__name__}: {str(exc)[:200]}")
        return 2


if __name__ == "__main__":
    r1 = try_465()
    r2 = try_587() if r1 != 0 else 0
    sys.exit(min(r1, r2) if r1 == 0 or r2 == 0 else max(r1, r2))
