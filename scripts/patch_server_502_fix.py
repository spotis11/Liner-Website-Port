#!/usr/bin/env python3
"""Apply the low-concurrency + retry fix for the /api/ai-translate 502s
to the compiled Next standalone server chunks.

Source of truth: src/app/api/ai-translate/route.ts and
src/app/api/ai-translate/align/route.ts (same constants and retry logic).
running.sh's egress resets concurrent connections to the platform LLM gateway;
8 parallel chunks + a 10-minute cooldown turned one ECONNRESET into a
session-long 502 storm. 2 chunks at a time, one retry, 25s timeout, 30s cooldown.

usage: python3 scripts/patch_server_502_fix.py <standalone-dir>
"""
import os
import sys

root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "liner-app/beta-renderer/dist",
)
chunks = os.path.join(root, ".next/server/chunks")

PATCHES = {
    "_d23ea16d._.js": [
        ("Math.min(8,n.length)", "Math.min(2,n.length)"),
        ("c=Date.now()+6e5", "c=Date.now()+3e4"),
        ('15e3)})]),o=e.choices', '25e3)})]),o=e.choices'),
        (
            'p=async n=>{let i=await f(n);if("misaligned"!==i',
            'p=async n=>{let i=await f(n);if("failed"===i)i=await f(n);if("misaligned"!==i',
        ),
    ],
    "_bd58ed04._.js": [
        ("for(let e=0;e<o.length;e+=8)", "for(let e=0;e<o.length;e+=2)"),
        ('15e3)})]),o=i.choices', '25e3)})]),o=i.choices'),
        (
            'async function l(e){let t=await o(e);if("misaligned"!==t.status',
            'async function l(e){let t=await o(e);if("failed"===t.status)t=await o(e);if("misaligned"!==t.status',
        ),
    ],
    # /api/media: presigned R2 avatar uploads use PUT/PATCH — Next.js returned 405
    "[root-of-the-server]__b8851fc0._.js": [
        (
            'e.s(["GET",()=>f,"HEAD",()=>U,"OPTIONS",()=>S,"POST",()=>R,',
            'e.s(["GET",()=>f,"HEAD",()=>U,"OPTIONS",()=>S,"POST",()=>R,"PUT",()=>R,"PATCH",()=>R,',
        ),
        (
            '"access-control-allow-methods":"GET, HEAD, POST, OPTIONS"',
            '"access-control-allow-methods":"GET, HEAD, POST, PUT, PATCH, OPTIONS"',
        ),
    ],
    # /api/auth/register: no account creation on the web port (notice-only sign-up)
    "[root-of-the-server]__47f623fd._.js": [
        (
            "async function C(e){try{let t=await e.json().catch(()=>null);",
            'async function C(e){return v.NextResponse.json({error:"You can\\u2019t create an account here \\u2014 sign up at https://tryliner.fun",code:"SIGNUP_DISABLED"},{status:403});}async function C0(e){try{let t=await e.json().catch(()=>null);',
        ),
    ],
}

for name, pairs in PATCHES.items():
    path = os.path.join(chunks, name)
    if not os.path.isfile(path):
        print("skip (not found):", path)
        continue
    src = open(path, encoding="utf-8").read()
    for old, new in pairs:
        count = src.count(old)
        assert count <= 1, "%s: %r found %d times" % (name, old[:60], count)
        if count == 0:
            assert src.count(new) == 1, "%s: neither old nor new anchor for %r" % (name, old[:60])
            continue  # already applied in an earlier deploy
        src = src.replace(old, new)
    open(path, "w", encoding="utf-8", newline="").write(src)
    print("patched", path, len(pairs), "replacements")
