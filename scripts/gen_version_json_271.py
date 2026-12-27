#!/usr/bin/env python3
"""Generate public/liner/version.json for the v2.7.1 shell deploy."""
import datetime, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pub = os.path.join(ROOT, "public", "liner")
version = "2.7.1"
build = "dd73a9aef3"

assets = []
for dirpath, _, filenames in os.walk(pub):
    for fn in sorted(filenames):
        full = os.path.join(dirpath, fn)
        rel = os.path.relpath(full, pub).replace(os.sep, "/")
        assets.append({"path": "/liner/" + rel, "bytes": os.path.getsize(full)})
assets.sort(key=lambda a: -a["bytes"])
now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
manifest = {"version": version, "build": build, "generatedAt": now, "assets": assets}
with open(os.path.join(pub, "version.json"), "w", encoding="utf-8") as fh:
    json.dump(manifest, fh, indent=1)
print("version.json: v%s build %s — %d assets, %.1f MB" % (
    version, build, len(assets), sum(a["bytes"] for a in assets) / 1e6))
