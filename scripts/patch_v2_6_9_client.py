#!/usr/bin/env python3
"""v2.6.9 client patch for the 0.2.20 beta renderer (beta shell pipeline).

Three fixes, one feature — all reported live by the owner:

  DISCORD — the settings UI talked to a status nobody fed:
    1. The "Discord app" row polled window.linerElectron.getDiscordStatus —
       the SHIM's standing-down bridge, which is always {connected:!1} on the
       web. Meanwhile the app's own web-RPC engine (GC) WAS connected with
       username + avatarUrl straight from the gateway READY frame. So the row
       read "Rich Presence is on, waiting for the Discord app" forever, with
       no avatar, no username. rw() now polls GC directly (subscribe +
       getStatus), the same store the "Connect with Discord" card reads.
    2. The "Connect with Discord" card showed only the "Connected as <name>"
       text — the avatar rode along in GC status but was never rendered. Now
       the card shows the 20px round avatar next to the name.
    3. THE STATUS LINE BUG: GC's presence settings (this.settings) initialized
       to the DEFAULTS (statusDisplayType:"artist") and NOTHING ever called
       GC.updateSettings — the settings-sync effect and every store setter
       (KC) only talked to the shim bridge. So choosing "Liner" in Settings →
       Discord RPC → Status line kept showing the ARTIST name on Discord: the
       engine never heard about it. Now KC forwards every settings change into
       GC.updateSettings, updateSettings MERGES partial payloads instead of
       replacing the whole settings object, and the player mount effect feeds
       GC the full persisted settings once at boot.

  AI TRANSLATE — custom OpenAI-compatible provider:
    4. New provider tile "Custom (OpenAI)" in the Mf provider table: needs an
       API token, a model ID (e.g. gpt-6.3-astra) and a BASE URL (e.g.
       https://api.openai.com/v1). The translator POSTs <base>/chat/completions
       directly from the browser (the user's own network + token; same shape
       as the Ollama provider, which is also a direct browser call), with one
       /api/fetch-proxied retry when the browser blocks the call (CORS) and
       the host happens to be on the shell proxy allowlist. Config rides the
       existing ai-translate persist store as customBaseUrl, so the token and
       URL stay on the device.
    5. The built-in Liner AI route is unchanged — its server hops are another
       story (running.sh egress); the custom provider is the user's own way
       out, which is exactly what was asked for.

  Then renames every bundle (content hash -> base64url name, vite-style) and
  rewrites every cross-bundle reference so browsers and service workers can
  never serve a stale cached chunk (same machinery as patch_v2_6_8_client.py).
"""
import base64
import hashlib
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "liner-app/beta-renderer/dist/assets")
INDEX_HTML = os.path.join(ROOT, "liner-app/beta-renderer/dist/index.html")

# find the player chunk (it carries the Discord settings UI + the translate engine)
players = [f for f in os.listdir(ASSETS) if f.startswith("player-") and f.endswith(".js")]
assert len(players) == 1, "expected exactly one player chunk: %s" % players
PLAYER = os.path.join(ASSETS, players[0])
src = open(PLAYER, encoding="utf-8").read()

APPLIED = []


def patch(tag, old, new, count=1):
    global src
    found = src.count(old)
    assert found == count, "%s: anchor found %d times (expected %d)" % (tag, found, count)
    src = src.replace(old, new)
    APPLIED.append(tag)
    print("  %s ok" % tag)


def free_ident(name):
    assert src.count(name) == 0, "identifier %s already used %d times" % (name, src.count(name))


# ---------------------------------------------------------------------------
# Discord fix 1 — the "Discord app" row reads the app's own web-RPC engine
# ---------------------------------------------------------------------------
OLD_RW = (
    'function rw(){let[e,t]=(0,Y.useState)({connected:!1}),[n,r]=(0,Y.useState)(!0);'
    'return(0,Y.useEffect)(()=>{let e=!1,n=()=>{let n=window.linerElectron?.getDiscordStatus;'
    'n?n().then(n=>{!e&&n&&t(n)}).finally(()=>{e||r(!1)}):r(!1)};n();'
    'let i=setInterval(n,nw);return()=>{e=!0,clearInterval(i)}},[]),{status:e,loading:n}}'
)
NEW_RW = (
    'function rw(){let[e,t]=(0,Y.useState)(GC.getStatus()),[n,r]=(0,Y.useState)(!0);'
    'return(0,Y.useEffect)(()=>{let e=!1,n=GC.subscribe(n=>{!e&&n&&(t(n),r(!1))}),'
    'i=setTimeout(()=>{e||r(!1)},1200);return()=>{e=!0,clearTimeout(i),n&&n()}},[]),'
    '{status:e,loading:n}}'
)
patch("rw->GC", OLD_RW, NEW_RW)

# ---------------------------------------------------------------------------
# Discord fix 2 — avatar in the "Connect with Discord" card
# ---------------------------------------------------------------------------
OLD_CARD = (
    "(0,X.jsx)(`p`,{className:`m-0 text-[12.5px] leading-[1.45] text-text-secondary`,children:u})"
)
NEW_CARD = (
    "t.connected&&t.avatarUrl?(0,X.jsxs)(`p`,{className:"
    "`m-0 text-[12.5px] leading-[1.45] text-text-secondary flex items-center gap-[8px]`,"
    "children:[(0,X.jsx)(`img`,{src:t.avatarUrl,alt:``,"
    "className:`h-[20px] w-[20px] shrink-0 rounded-full object-cover`}),u]}):"
    + OLD_CARD
)
patch("card avatar", OLD_CARD, NEW_CARD)

# ---------------------------------------------------------------------------
# Discord fix 3a — every settings change also reaches the engine (KC helper)
# ---------------------------------------------------------------------------
OLD_KC = (
    "function KC(e){typeof window<`u`&&window.linerElectron?.discordUpdateSettings"
    "&&window.linerElectron.discordUpdateSettings(e)}"
)
NEW_KC = (
    "function KC(e){typeof window<`u`&&window.linerElectron?.discordUpdateSettings"
    "&&window.linerElectron.discordUpdateSettings(e),GC.updateSettings(e)}"
)
patch("KC->GC", OLD_KC, NEW_KC)

# ---------------------------------------------------------------------------
# Discord fix 3b — updateSettings MERGES partial payloads (KC sends one field
# at a time; a plain replace would wipe the rest of the settings object)
# ---------------------------------------------------------------------------
OLD_UPD = (
    "updateSettings(e){let t=this.settings.enabled;this.settings={...e},"
    "(t!==e.enabled&&!e.enabled||this.status.connected)&&this.scheduleSync(0)}"
)
NEW_UPD = (
    "updateSettings(e){let t=this.settings.enabled;this.settings={...this.settings,...e},"
    "(t!==e.enabled&&!e.enabled||this.status.connected)&&this.scheduleSync(0)}"
)
patch("updateSettings merge", OLD_UPD, NEW_UPD)

# ---------------------------------------------------------------------------
# Discord fix 3c — feed the engine the FULL persisted settings once at mount
# (setters only fire on user changes; without this the engine keeps its
# statusDisplayType:"artist" default until the user touches the dropdown again)
# ---------------------------------------------------------------------------
OLD_MOUNT = (
    "(0,Y.useEffect)(()=>{let e=JC.getState();"
    "window.linerElectron?.discordUpdateSettings?.({enabled:e.enabled,"
    "statusDisplayType:e.statusDisplayType,showArtwork:e.showArtwork,"
    "showArtistSmallImage:e.showArtistSmallImage,showTime:e.showTime,"
    "showPaused:e.showPaused,showButton:e.showButton,"
    "showDownloadButton:e.showDownloadButton})},[])"
)
NEW_MOUNT = (
    "(0,Y.useEffect)(()=>{let e=JC.getState(),n={enabled:e.enabled,"
    "statusDisplayType:e.statusDisplayType,showArtwork:e.showArtwork,"
    "showArtistSmallImage:e.showArtistSmallImage,showTime:e.showTime,"
    "showPaused:e.showPaused,showButton:e.showButton,"
    "showDownloadButton:e.showDownloadButton};"
    "window.linerElectron?.discordUpdateSettings?.(n),GC.updateSettings(n),"
    "window.__linerDiscordRpc=GC},[])"
)
patch("mount->GC settings", OLD_MOUNT, NEW_MOUNT)

# sanity: the engine + its API must exist in this bundle for all of the above
for probe in ["var GC=new class{", "GC.getStatus", "GC.subscribe", "GC.updateSettings"]:
    assert probe in src, "engine probe missing: %s" % probe

# ---------------------------------------------------------------------------
# AI Translate — custom OpenAI-compatible provider
# ---------------------------------------------------------------------------
free_ident("async function Zq(")
free_ident("async function Wq(")

# 4a) provider tile: appended to the Mf table (after the Ollama entry)
OLD_DEF = "{svg:kf,size:e,className:t}),free:!1}];"
GEAR_SVG = (
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' "
    "stroke='currentColor' stroke-width='1.8' stroke-linecap='round' "
    "stroke-linejoin='round'><path d='M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'/>"
    "<path d='M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06"
    "a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 "
    "1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06"
    "a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 "
    "1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06"
    "a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 "
    "1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06"
    "a1.65 1.65 0 0 0-.33 1.82V9c.2.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.74 0-1.31.4-1.51 1z'/></svg>"
)
NEW_DEF = (
    "{svg:kf,size:e,className:t}),free:!1},"
    "{id:`custom`,label:`Custom (OpenAI)`,keyHint:`Paste your API token`,"
    "needsKey:!0,needsModel:!0,defaultModel:``,baseUrlHint:`https://api.openai.com/v1`,"
    "Logo:({size:e,className:t})=>(0,X.jsx)(jf,{svg:`" + GEAR_SVG + "`,size:e,className:t}),free:!1}];"
)
patch("provider tile", OLD_DEF, NEW_DEF)

# 4b) store: default, setter, persistence
OLD_STORE_DEF = "models:{},ollamaUrl:`http://localhost:11434`,cache:{}"
NEW_STORE_DEF = "models:{},ollamaUrl:`http://localhost:11434`,customBaseUrl:``,cache:{}"
patch("store default", OLD_STORE_DEF, NEW_STORE_DEF)

OLD_SETTER = "setOllamaUrl:t=>e({ollamaUrl:t})"
NEW_SETTER = "setOllamaUrl:t=>e({ollamaUrl:t}),setCustomBaseUrl:t=>e({customBaseUrl:t})"
patch("store setter", OLD_SETTER, NEW_SETTER)

OLD_PART = "ollamaUrl:e.ollamaUrl,cache:e.cache"
NEW_PART = "ollamaUrl:e.ollamaUrl,customBaseUrl:e.customBaseUrl,cache:e.cache"
patch("store persist", OLD_PART, NEW_PART)

# 4c) config builders: the real translation path (zf) and the settings Test button
OLD_ZF = "model:Lf(e.provider,e.models),ollamaUrl:e.ollamaUrl}"
NEW_ZF = "model:Lf(e.provider,e.models),ollamaUrl:e.ollamaUrl,customBaseUrl:e.customBaseUrl}"
patch("config builder", OLD_ZF, NEW_ZF)

OLD_TEST = "apiKey:t.apiKeys[t.provider],model:Lf(t.provider,t.models),ollamaUrl:t.ollamaUrl}"
NEW_TEST = (
    "apiKey:t.apiKeys[t.provider],model:Lf(t.provider,t.models),"
    "ollamaUrl:t.ollamaUrl,customBaseUrl:t.customBaseUrl}"
)
patch("test config", OLD_TEST, NEW_TEST)

# 4d) translator: direct browser call first, proxied retry when the browser
# blocks the call (CORS) and the host is on the shell proxy allowlist
TRANSLATOR = (
    "async function Zq(e){let t=await fetch(e.url,{method:`POST`,"
    'headers:{"content-type":`application/json`,...e.headers},'
    "body:JSON.stringify(e.body),signal:AbortSignal.timeout(45e3)});"
    "if(!t.ok){let o=``;try{let r=await t.json();"
    "o=r?.error?.message??r?.error??``,typeof o!=`string`&&"
    '(o=JSON.stringify(r).slice(0,200))}catch{}'
    "throw new Bf(`HTTP ${t.status}${o?` — ${o}`:``}`)}"
    "let n=await t.json();return typeof n==`string`?n:JSON.stringify(n)}"
    "async function Wq({config:e,lines:t}){"
    "let n=(e.model||``).trim();"
    "if(!n)throw new Bf(`Enter a model ID for the custom provider — e.g. gpt-6.3-astra.`);"
    "let r=(e.customBaseUrl||``).trim().replace(/\\/+$/,``);"
    "if(!r)throw new Bf(`Enter your provider base URL — e.g. https://api.openai.com/v1.`);"
    "let i={model:n,messages:[{role:`system`,content:tp},"
    "{role:`user`,content:ap(t,e.targetLang)}],temperature:.2},"
    "a=(e.apiKey??``).trim()?{authorization:`Bearer ${(e.apiKey??``).trim()}`}:{},s;"
    "try{s=await Zq({url:`${r}/chat/completions`,headers:a,body:i})}"
    "catch(l){if(l instanceof Bf)throw l;"
    "s=await op(`${r}/chat/completions`,a,i)}"
    "let c=JSON.parse(s)?.choices?.[0]?.message?.content;"
    "return ip(typeof c==`string`?np(c):null,t,`Custom provider`)}"
)
OLD_DISPATCH = "var fp={liner:ep,openrouter:sp,gemini:cp,openai:lp,claude:up,ollama:dp};"
NEW_DISPATCH = (
    TRANSLATOR
    + "var fp={liner:ep,openrouter:sp,gemini:cp,openai:lp,claude:up,ollama:dp,custom:Wq};"
)
patch("custom translator", OLD_DISPATCH, NEW_DISPATCH)

# 4e) settings UI: Base URL field for the custom provider + the store hook
OLD_HOOK = "s=Rf(e=>e.ollamaUrl),c=Rf(e=>Object.keys(e.cache).length)"
NEW_HOOK = "s=Rf(e=>e.ollamaUrl),w=Rf(e=>e.customBaseUrl),c=Rf(e=>Object.keys(e.cache).length)"
patch("ui store hook", OLD_HOOK, NEW_HOOK)

OLD_OLLAMA_BLOCK = "children:e(`settings.ai_translate.ollama_hint`)})]}),"
NEW_CUSTOM_BLOCK = (
    OLD_OLLAMA_BLOCK
    + "r===`custom`&&(0,X.jsxs)(`div`,{className:`flex flex-col gap-[6px]`,children:["
    "(0,X.jsx)(`label`,{className:`text-[12.5px] font-[600] text-text-secondary`,"
    "children:`Base URL`}),"
    "(0,X.jsx)(`input`,{type:`text`,value:w,onChange:e=>u.setCustomBaseUrl(e.target.value),"
    "placeholder:`https://api.openai.com/v1`,spellCheck:!1,"
    "className:`h-[36px] w-full rounded-lg border border-border-alpha-14 bg-black/[0.055] "
    "px-[12px] text-[13px] text-text-primary outline-none transition-colors "
    "focus:border-border-alpha-33 dark:bg-white/[0.06]`}),"
    "(0,X.jsx)(`p`,{className:`m-0 text-[11.5px] leading-[1.45] text-text-tertiary`,"
    "children:`OpenAI-compatible endpoint — /chat/completions is added automatically.`})]}),"
)
patch("ui base-url field", OLD_OLLAMA_BLOCK, NEW_CUSTOM_BLOCK)

# sanity: the translate engine pieces the custom translator relies on
for probe in ["function op(", "function ip(", "function np(", "function ap(", "var tp=", "var Bf="]:
    assert probe in src, "translate engine probe missing: %s" % probe
assert src.count("`custom`") >= 4, "custom provider wiring incomplete"

open(PLAYER, "w", encoding="utf-8").write(src)
print("patched %s: %d patches (%d chars)" % (players[0], len(APPLIED), len(src)))

# ---------------------------------------------------------------- rename
js_files = sorted(f for f in os.listdir(ASSETS) if f.endswith(".js"))
mapping = {}
for name in js_files:
    data = open(os.path.join(ASSETS, name), "rb").read()
    h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
    stem, _ = os.path.splitext(name)
    prefix = stem.rsplit("-", 1)[0] if "-" in stem else stem
    new_name = "%s-%s.js" % (prefix, h[:8])
    mapping[name] = new_name

changed = {k: v for k, v in mapping.items() if k != v}
print("rename map (%d files, %d changed):" % (len(mapping), len(changed)))
for k, v in mapping.items():
    print("  %s -> %s" % (k, v))

# rewrite references inside every bundle + the shell index.html; a vite hash
# name is unique across the whole asset set, so a plain replace is safe
targets = [os.path.join(ASSETS, f) for f in js_files] + [INDEX_HTML]
for old, new in changed.items():
    for path in targets:
        text = open(path, encoding="utf-8").read()
        if old in text:
            open(path, "w", encoding="utf-8").write(text.replace(old, new))

for old, new in changed.items():
    src_path = os.path.join(ASSETS, old)
    if os.path.exists(src_path):
        os.rename(src_path, os.path.join(ASSETS, new))
print("bundles renamed + all references rewritten (bundles + index.html)")
sys.exit(0)
