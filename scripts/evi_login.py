#!/usr/bin/env python3
"""Log into evi.wtf with the owner's Discord user token (owner-supplied).

Flow (reverse-engineered from the Evi native client + live probes):
  1. GET evi.wtf/api/auth/login?provider=discord&ticket=<uuid>  -> 302 chain to
     discord.com/oauth2/authorize?client_id=...&state=...
  2. POST discord.com/api/v9/oauth2/authorize (Authorization: <user token>,
     body {authorize: true}) -> {location: "...callback?code=...&state=..."}
  3. GET that location with the same cookie jar -> evi.wtf session cookie
     is set and the ticket completes.
  4. Verify /api/auth/me shows the user, then stage every evi.wtf cookie into
     .env as EVI_SESSION (gitignored) and smoke-test POST /api/lyrics/sync.

Secrets are never printed (masked only).
"""
import json
import re
import sys
import uuid
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urljoin, urlparse

import requests

ROOT = Path("/home/z/my-project")
ENV_PATH = ROOT / ".env"
UA = "EviNative/0.1.0"


def mask(value: str) -> str:
    if len(value) <= 8:
        return "***"
    return value[:4] + "…" + value[-4:]


def read_env() -> dict[str, str]:
    out: dict[str, str] = {}
    for line in ENV_PATH.read_text().splitlines():
        m = re.match(r"^([A-Za-z_]+)=(.*)$", line.strip())
        if m:
            out[m.group(1)] = m.group(2).strip()
    return out


def upsert_env(key: str, value: str, comment: str | None = None) -> None:
    lines = ENV_PATH.read_text().splitlines()
    seen = False
    out: list[str] = []
    for line in lines:
        if re.match(rf"^{key}=", line):
            if seen:
                continue
            out.append(f"{key}={value}")
            seen = True
        else:
            out.append(line)
    if not seen:
        if comment:
            out.append(comment)
        out.append(f"{key}={value}")
    ENV_PATH.write_text("\n".join(out) + "\n")


def manual_follow(session: requests.Session, url: str, max_hops: int = 8):
    """Follow redirects manually so we can stop at the external authorize URL."""
    current = url
    for hop in range(max_hops):
        r = session.get(current, allow_redirects=False, timeout=30)
        print(f"  hop {hop}: {r.status_code} {urlparse(current).netloc}{urlparse(current).path}")
        if r.status_code in (301, 302, 303, 307, 308):
            loc = r.headers.get("Location", "")
            if not loc:
                return r, current
            nxt = urljoin(current, loc)
            if urlparse(nxt).netloc != urlparse(current).netloc and hop > 0:
                # crossing hosts: return the absolute URL to handle separately
                return r, nxt
            current = nxt
            continue
        return r, current
    return None, current


def main() -> int:
    env = read_env()
    token = env.get("DISCORD_USER_TOKEN", "")
    if not token:
        print("DISCORD_USER_TOKEN missing in .env")
        return 3

    s = requests.Session()
    s.headers.update({"user-agent": UA, "accept": "text/html,application/json"})

    ticket = str(uuid.uuid4())
    print(f"[1] ticket: {ticket[:8]}…")
    start = f"https://evi.wtf/api/auth/login?provider=discord&ticket={ticket}"
    r, current = manual_follow(s, start)
    # keep following across hosts manually (evi.wtf -> discord.com)
    host_hops = 0
    while (
        r is not None
        and r.status_code in (301, 302, 303, 307, 308)
        and host_hops < 4
    ):
        host_hops += 1
        r, current = manual_follow(s, current, max_hops=4)

    print(f"[2] landed on: {urlparse(current).netloc}{urlparse(current).path}")
    if "discord.com" not in current and "oauth2/authorize" not in current:
        # some flows render an HTML page with the authorize link inside
        if r is not None and "oauth2/authorize" in r.text:
            m = re.search(r'href="(https://discord\.com/oauth2/authorize[^"]+)"', r.text)
            if m:
                import html as html_mod
                current = html_mod.unescape(m.group(1))
                print(f"    found authorize link in page")
    if "discord.com" not in current:
        print(f"    body head: {(r.text if r is not None else '')[:300]}")
        print("did not reach Discord authorize URL")
        return 1

    q = parse_qs(urlparse(current).query)
    print(f"    client_id={q.get('client_id', ['?'])[0]} scope={q.get('scope', ['?'])[0]} state={'set' if q.get('state') else 'none'} redirect={q.get('redirect_uri', ['?'])[0]}")

    print("[3] POST discord oauth2/authorize (silent consent with user token)")
    api_url = current.replace(
        "https://discord.com/oauth2/authorize",
        "https://discord.com/api/v9/oauth2/authorize",
    ).replace(
        "https://discord.com/api/oauth2/authorize",
        "https://discord.com/api/v9/oauth2/authorize",
    )
    auth_resp = s.post(
        api_url,
        json={"authorize": True, "permissions": "0", "credentials": None},
        headers={"authorization": token, "content-type": "application/json"},
        timeout=30,
    )
    try:
        payload = auth_resp.json()
    except Exception:
        print(f"    non-JSON: {auth_resp.status_code} {auth_resp.text[:200]}")
        return 1
    print(f"    status={auth_resp.status_code} keys={sorted(payload.keys())}")
    location = payload.get("location") or payload.get("redirect")
    code = payload.get("code")
    if not location and not code:
        print(f"    authorize failed: {json.dumps(payload)[:200]}")
        return 1
    if not location and code:
        location = f"{q.get('redirect_uri', ['https://evi.wtf/api/auth/callback/discord'])[0]}?{urlencode({'code': code, 'state': (q.get('state') or [''])[0]})}"

    print("[4] follow callback location into evi.wtf")
    r, final = manual_follow(s, location, max_hops=6)
    evi_cookies = {
        c.name: c.value for c in s.cookies if "evi.wtf" in (c.domain or "")
    }
    print(f"    evi.wtf cookies now: {[(n, mask(v)[:12] + '…') for n, v in evi_cookies.items()]}")

    print("[5] verify /api/auth/me")
    me = s.get("https://evi.wtf/api/auth/me", timeout=30).json()
    user = me.get("user")
    if not user:
        print("    user still null — session not established")
        return 1
    print(f"    signed in as: {user.get('displayName') or user.get('username')} (masked id: {mask(str(user.get('id', '')))[:8]}…)")

    print("[6] stage EVI_SESSION into .env")
    cookie_pair = "; ".join(f"{n}={v}" for n, v in evi_cookies.items())
    upsert_env("EVI_SESSION", cookie_pair, comment="# evi.wtf session (from Discord login dance, 2026-12-08)")
    print(f"    staged {len(evi_cookies)} cookie(s): {sorted(evi_cookies.keys())}")

    print("[7] smoke-test POST /api/lyrics/sync")
    sync = s.post(
        "https://evi.wtf/api/lyrics/sync",
        json={"title": "Pata Pata", "artist": "Dalia Farhana"},
        timeout=60,
    )
    print(f"    HTTP {sync.status_code}: {sync.text[:220]}")
    if sync.status_code == 401:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
