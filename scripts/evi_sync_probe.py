#!/usr/bin/env python3
"""Probe evi.wtf /api/search + /api/lyrics/sync shapes with the staged session."""
import json
import sys
from pathlib import Path

import requests

ROOT = Path("/home/z/my-project")


def read_env() -> dict[str, str]:
    out: dict[str, str] = {}
    for line in (ROOT / ".env").read_text().splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def main() -> int:
    env = read_env()
    cookie = env.get("EVI_SESSION", "")
    if not cookie:
        print("EVI_SESSION not staged")
        return 3
    s = requests.Session()
    s.headers.update({"user-agent": "EviNative/0.1.0"})
    s.headers["cookie"] = cookie

    me = s.get("https://evi.wtf/api/auth/me", timeout=30).json()
    print("me.user:", "signed in" if me.get("user") else "null")

    r = s.get("https://evi.wtf/api/search", params={"q": "Pata Pata", "limit": 3}, timeout=30).json()
    results = r.get("results") or []
    print(f"search: {len(results)} results; first:")
    if results:
        print(" ", json.dumps(results[0])[:500])

    bodies = [
        {"title": "Pata Pata", "artist": "Dalia Farhana", "durationSec": 210},
        {"title": "Pata Pata", "artist": "Dalia Farhana", "durationMs": 210000},
        {"id": (results[0].get("id") if results else None)},
        {"songId": (results[0].get("id") if results else None)},
    ]
    for body in bodies:
        if body.get("id") is None and ("id" in body or "songId" in body):
            continue
        r = s.post("https://evi.wtf/api/lyrics/sync", json=body, timeout=60)
        print(f"sync {json.dumps(body)[:110]} -> HTTP {r.status_code}: {r.text[:200]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
