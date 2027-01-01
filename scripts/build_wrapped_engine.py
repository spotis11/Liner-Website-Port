#!/usr/bin/env python3
"""Vendor the official Liner Wrapped story engine into the web shell.

Downloads packages/wrapped/src/story.generated.js + analyze.js from
tryliner/desktop at the pinned v2.3.0 commit, strips ESM exports, wraps
each in an IIFE that publishes to window.__linerWrappedEngine /
window.__linerWrappedAnalyze, and writes classic-script copies to both
dist trees. The fan layer (liner-app/web-beta/wrapped.ts) loads these on
demand when the Wrapped story opens. GPL provenance: tryliner/desktop.
"""
import os
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMMIT = "c886e2f6508e6920b64de137de129f05ff2f104b"  # v2.3.0
BASE = "https://raw.githubusercontent.com/tryliner/desktop/" + COMMIT
DIRS = [
    os.path.join(ROOT, "public/liner"),
    os.path.join(ROOT, "liner-app/beta-renderer/dist"),
]

HEADER = (
    "/* Vendored from tryliner/desktop v2.3.0 (packages/wrapped), GPL-3.0. "
    "See scripts/build_wrapped_engine.py. Generated file — do not edit. */\n"
)


def fetch(path):
    with urllib.request.urlopen(BASE + "/" + path, timeout=60) as res:
        return res.read().decode("utf-8")


def classic(src, assignment):
    lines = []
    for line in src.split("\n"):
        if line.startswith("export "):
            line = line[len("export "):]
        lines.append(line)
    body = "\n".join(lines)
    return HEADER + "(function(){\n" + body + "\nwindow." + assignment + "\n})();\n"


story = fetch("packages/wrapped/src/story.generated.js")
analyze = fetch("packages/wrapped/src/analyze.js")

story_out = classic(story, "__linerWrappedEngine={CSS:CSS, MARKUP:MARKUP, FONTS:FONTS, createStory:createStory};")
analyze_out = classic(analyze, "__linerWrappedAnalyze={analyse:analyse, choruses:choruses, RATE:RATE};")

for d in DIRS:
    with open(os.path.join(d, "wrapped-engine.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write(story_out)
    with open(os.path.join(d, "wrapped-analyze.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write(analyze_out)
    print("wrapped engine ->", d)
print("story bytes:", len(story_out), "analyze bytes:", len(analyze_out))
