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
    # /api/ai-translate: hand off to browser-side Google instead of 502
    "_d23ea16d._.js": [
        (
            "return Response.json({error:`Translation failed — ${R??b??\"translators unavailable\"}`},{status:502});",
            "return Response.json({lines:[],browserFallback:!0});",
        ),
    ],
    # /api/ai-translate/align: best-effort all-null maps instead of 502
    "_bd58ed04._.js": [
        (
            'return Response.json({error:"Word alignment unavailable",cause:"none"===(0,n.getZaiConfigOrigin)()?"sdk-config-missing":"model-transport",...t?{detail:t}:{},...i?{relay:i}:{}},{status:502,headers:{"cache-control":"no-store"}})',
            'return Response.json({maps:s.map(()=>null)},{headers:{"cache-control":"no-store"}})',
        ),
    ],
    # /v1/edge/key: upstream removed this route (404); answer empty key locally.
    # /v1/auth/register: account creation disabled on the web port (403); the
    # renderer posts here, so this guard must run before any relay forwarding.
    "node_modules_next_dist_esm_build_templates_app-route_28b14039.js": [
        (
            '"edge/key"===t||t.startsWith("me/radio/")||/^tracks\\/[^/]+\\/playback$/.test(t)?eh(e,`/v1/${t}${r}`,a):ep(e,`/v1/${t}${r}`,a)',
            '"edge/key"===t?g.NextResponse.json({key:""}):t.startsWith("me/radio/")||/^tracks\\/[^/]+\\/playback$/.test(t)?eh(e,`/v1/${t}${r}`,a):ep(e,`/v1/${t}${r}`,a)',
        ),
        (
            'if("health"===n)return g.NextResponse.json({status:"ok",upstream:!0});',
            'if("health"===n)return g.NextResponse.json({status:"ok",upstream:!0});if("auth/register"===n)return g.NextResponse.json({error:"You can\\u2019t create an account here \\u2014 sign up at https://tryliner.fun",code:"SIGNUP_DISABLED"},{status:403});',
        ),
    ],
    # /api/yt/v1/search: Google bot-blocks search from datacenter IPs (403 HTML);
    # answer a well-formed empty search result instead of propagating the 403 loop
    "[root-of-the-server]__31bd63c2._.js": [
        (
            "let E=await i.arrayBuffer().catch(()=>new ArrayBuffer(0)),u=(0,t.passthroughResponseHeaders)(i);",
            'if(403===i.status&&T.replace(/^\\/+/, "").startsWith("v1/search"))return Response.json({responseContext:{visitorData:""},contents:{sectionListRenderer:{contents:[]}}},{headers:{"cache-control":"no-store"}});let E=await i.arrayBuffer().catch(()=>new ArrayBuffer(0)),u=(0,t.passthroughResponseHeaders)(i);',
        ),
    ],
    "[root-of-the-server]__30a9cac2._.js": [
        (
            "let E=await i.arrayBuffer().catch(()=>new ArrayBuffer(0)),u=(0,t.passthroughResponseHeaders)(i);",
            'if(403===i.status&&T.replace(/^\\/+/, "").startsWith("v1/search"))return Response.json({responseContext:{visitorData:""},contents:{sectionListRenderer:{contents:[]}}},{headers:{"cache-control":"no-store"}});let E=await i.arrayBuffer().catch(()=>new ArrayBuffer(0)),u=(0,t.passthroughResponseHeaders)(i);',
        ),
    ],
    # /api/discord/applications: renderer's second RPC engine probes without a token;
    # external-assets is user-token-only, so try user scheme before bot
    "[root-of-the-server]__97cbbc81._.js": [
        (
            'if(!a)return Response.json({message:"Missing token header"},{status:400});',
            'if(!a)return (t??[])[0]==="applications"?Response.json([]):Response.json({message:"Missing token header"},{status:400});',
        ),
        (
            'for(let a of"user"===s?["user","bot"]:["bot","user"])',
            'for(let a of"user"===s||r.endsWith("/external-assets")?["user","bot"]:["bot","user"])',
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
