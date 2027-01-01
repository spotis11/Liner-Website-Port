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
        # /v1/playlist-covers: server-side custom-cover store (fan layer sync).
        # Owner = validated website account (E.verifyAccessToken) or upstream
        # user proven via the signed GET /v1/me hop (same pattern as eu());
        # b.db raw SQL creates/uses the PlaylistCover table. Mirrors the TS
        # playlistCovers() in src/app/v1/[[...path]]/route.ts.
        (
            'let i=e.headers.get("authorization")?.replace(/^Bearer\\s+/i,"")??null,l=await eo(e);if("auth/refresh"===n&&!i&&l&&l.byteLength>0)',
            'let i=e.headers.get("authorization")?.replace(/^Bearer\\s+/i,"")??null,l=await eo(e);'
            'if("playlist-covers"===n||n.startsWith("playlist-covers/")){'
            'let cpk=null,cpw=await E.verifyAccessToken(i).catch(()=>null);'
            'if(cpw)cpk="account:"+cpw.accountId;'
            'else if(i){try{let h=ei(e),sg=(0,C.signUpstreamRequest)("GET","/v1/me");'
            'h.set("x-liner-signature",sg["x-liner-signature"]),h.set("x-liner-timestamp",sg["x-liner-timestamp"]),h.set("x-liner-nonce",sg["x-liner-nonce"]);'
            'let vr=await fetch(`${Y}/v1/me`,{method:"GET",headers:h,redirect:"manual"});'
            'if(vr.ok){let vu=JSON.parse(new TextDecoder().decode(await vr.arrayBuffer())),uu=vu?.user??vu;uu&&typeof uu.id==="string"&&(cpk="upstream:"+uu.id)}}catch{}}'
            'if(!cpk)return g.NextResponse.json({error:"Not signed in."},{status:401});'
            'try{await (0,b.ensureDbReady)().catch(()=>{});'
            'await b.db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "PlaylistCover" ("id" TEXT NOT NULL PRIMARY KEY,"ownerKey" TEXT NOT NULL,"playlistId" TEXT NOT NULL,"dataUrl" TEXT NOT NULL,"contentType" TEXT NOT NULL DEFAULT \'image/jpeg\',"updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`);'
            'await b.db.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "PlaylistCover_ownerKey_playlistId_key" ON "PlaylistCover"("ownerKey","playlistId")`)}catch{}'
            'let cpid=n.split("/")[1]||"";'
            'try{try{cpid=decodeURIComponent(cpid)}catch{}'
            'if("GET"===e.method&&!cpid){let rows=await b.db.$queryRawUnsafe(`SELECT "playlistId","dataUrl","updatedAt" FROM "PlaylistCover" WHERE "ownerKey"=?`,cpk),covers={};'
            'for(let r of rows)covers[r.playlistId]={dataUrl:r.dataUrl,updatedAt:r.updatedAt instanceof Date?r.updatedAt.getTime():Date.parse(String(r.updatedAt))||0};'
            'return g.NextResponse.json({covers})}'
            'if("PUT"===e.method&&cpid){'
            'if(!l||0===l.byteLength)return g.NextResponse.json({error:"Empty cover."},{status:400});'
            'if(l.byteLength>3145728)return g.NextResponse.json({error:"Cover too large."},{status:413});'
            'let ct=(e.headers.get("content-type")||"image/jpeg").split(";")[0].trim();ct.startsWith("image/")||(ct="image/jpeg");'
            'let du=`data:${ct};base64,${Buffer.from(new Uint8Array(l)).toString("base64")}`;'
            'await b.db.$executeRawUnsafe(`INSERT INTO "PlaylistCover" ("id","ownerKey","playlistId","dataUrl","contentType","updatedAt") VALUES (?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT("ownerKey","playlistId") DO UPDATE SET "dataUrl"=excluded."dataUrl","contentType"=excluded."contentType","updatedAt"=CURRENT_TIMESTAMP`,cpk+":"+cpid,cpk,cpid,du,ct);'
            'try{(0,b.scheduleDbMirror)()}catch{}'
            'return g.NextResponse.json({ok:!0,playlistId:cpid})}'
            'if("DELETE"===e.method&&cpid){await b.db.$executeRawUnsafe(`DELETE FROM "PlaylistCover" WHERE "ownerKey"=? AND "playlistId"=?`,cpk,cpid);'
            'try{(0,b.scheduleDbMirror)()}catch{}'
            'return g.NextResponse.json({ok:!0})}'
            'return g.NextResponse.json({error:"Method not allowed."},{status:405})}catch{return g.NextResponse.json({error:"Cover store failed."},{status:500})}}'
            'if("auth/refresh"===n&&!i&&l&&l.byteLength>0)',
        ),
        # /v1/me/wrapped for WEBSITE sessions: report computed from PlayHistory
        # (upstream sessions fall through to the relay). Mirrors
        # websiteWrappedReport() in src/app/v1/[[...path]]/route.ts.
        (
            'if("auth/refresh"===n&&!i&&l&&l.byteLength>0)',
            'if("me/wrapped"===n){let wi=await E.verifyAccessToken(i).catch(()=>null);if(wi){try{'
            'await (0,b.ensureDbReady)().catch(()=>{});'
            'let rows=await b.db.playHistory.findMany({where:{username:wi.username},orderBy:{playedAt:"asc"}}).catch(()=>[]),'
            'year=new Date().getFullYear(),'
            'tk=r=>({id:r.trackId,title:r.title,artists:[{name:r.artist}],cover:r.artwork?{url:r.artwork,width:512,height:512}:null,durationMs:(r.duration||0)*1000}),'
            'bt=new Map,ba=new Map,bd=new Map,hours=Array.from({length:24},()=>0),mins=0;'
            'for(let r of rows){let d=new Date(r.playedAt);hours[d.getHours()]++;mins+=(r.duration||0)/60;'
            'let te=bt.get(r.trackId)||{track:tk(r),plays:0};te.plays++;bt.set(r.trackId,te);'
            'let ae=ba.get(r.artist)||{name:r.artist,minutes:0,track:tk(r)};ae.minutes+=(r.duration||0)/60;ba.set(r.artist,ae);'
            'let dk=d.toISOString().slice(0,10);bd.set(dk,(bd.get(dk)||0)+(r.duration||0)/60)}'
            'let tracks=[...bt.values()].sort((x,y)=>y.plays-x.plays).slice(0,5),'
            'artists=[...ba.values()].sort((x,y)=>y.minutes-x.minutes).slice(0,5).map(a=>({name:a.name,minutes:Math.round(a.minutes),track:a.track}));'
            'let bestDay=null;for(let [dk,m2] of bd)if(!bestDay||m2>bestDay.minutes)bestDay={date:dk,minutes:Math.round(m2)};'
            'let acct=await b.db.account.findUnique({where:{id:wi.accountId},select:{createdAt:true}}).catch(()=>null),'
            'first=rows[0]?new Date(rows[0].playedAt):new Date(),top=tracks[0]||null;'
            'return g.NextResponse.json({available:rows.length>0,year:year,since:first.toISOString().slice(0,10),until:year+"-12-31",joined:acct?acct.createdAt.toISOString():first.toISOString(),minutes:Math.round(mins),opener:rows[0]?tk(rows[0]):null,artists:artists,tracks:tracks,'
            'facts:{day:bestDay||{date:first.toISOString().slice(0,10),minutes:0},hours:hours,loyal:top?{track:top.track,plays:top.plays}:{track:null,plays:0},romance:top?{track:top.track,plays:top.plays,days:bd.size,from:first.toISOString().slice(0,10),silent:0}:{track:null,plays:0,days:0,from:null,silent:0},skips:{count:0,seconds:0}},'
            'screens:[{id:"intro",chapter:0},{id:"since",chapter:0},{id:"rank",chapter:0},{id:"minutes",chapter:0},{id:"journey",chapter:0},{id:"scratch",chapter:1},{id:"podium",chapter:1},{id:"skips",chapter:2},{id:"loyal",chapter:2},{id:"romance",chapter:2},{id:"hour",chapter:3},{id:"daytitle",chapter:3},{id:"date",chapter:3},{id:"unpack",chapter:5},{id:"tracks",chapter:5},{id:"summary",chapter:6}],ask:"hour"})}catch{return g.NextResponse.json({available:false,year:new Date().getFullYear(),tracks:[],artists:[],facts:{},screens:[]})}}}'
            'if("auth/refresh"===n&&!i&&l&&l.byteLength>0)',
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
