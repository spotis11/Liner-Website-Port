#!/usr/bin/env python3
"""v2.7.0 client patch — Custom (OpenAI) thinking level + model auto-detect.

The 0.2.20 beta renderer is shipped as committed minified chunks, so this
patch applies the feature to the compiled player chunk (the same pipeline as
patch_v2_6_9_client.py) and renames content-hashed bundles + cross references.

Custom provider gets a "Thinking level" control:
  - Disabled (auto) : sends NO reasoning parameter — works with any model,
                      auto-detects reasoning models to drop `temperature`
                      (o1/o3/o4/gpt-5 and -thinking/-r1 families reject it)
  - Low / High / Max: sets `reasoning_effort` (max -> xhigh for gpt-5 on
                      api.openai.com, max elsewhere) for fast, accurate lyrics.
"""
import base64
import hashlib
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]
APPLIED = []


def patch(src, tag, old, new, count=1):
    found = src.count(old)
    assert found == count, "%s: anchor found %d times (expected %d)\n%s" % (tag, found, count, old[:160])
    APPLIED.append(tag)
    return src.replace(old, new)


def patch_player(src):
    src = src.replace("\r\n", "\n")

    # 1) store: customThinking field, setter, persistence
    src = patch(src, "store default",
        "customBaseUrl:``,cache:{}",
        "customBaseUrl:``,customThinking:`disabled`,cache:{}")
    src = patch(src, "store setter",
        "setCustomBaseUrl:t=>e({customBaseUrl:t})",
        "setCustomBaseUrl:t=>e({customBaseUrl:t}),setCustomThinking:t=>e({customThinking:t})")
    src = patch(src, "store persist",
        "ollamaUrl:e.ollamaUrl,customBaseUrl:e.customBaseUrl,cache:e.cache",
        "ollamaUrl:e.ollamaUrl,customBaseUrl:e.customBaseUrl,customThinking:e.customThinking,cache:e.cache")
    src = patch(src, "config builder",
        "customBaseUrl:e.customBaseUrl}",
        "customBaseUrl:e.customBaseUrl,customThinking:e.customThinking}")
    src = patch(src, "test config",
        "apiKey:t.apiKeys[t.provider],model:Lf(t.provider,t.models),",
        "apiKey:t.apiKeys[t.provider],model:Lf(t.provider,t.models),")
    # the test button uses getConfigFromState too — same object, already covered

    # 2) translator: model auto-detect + thinking level
    OLD_WQ = (
        "async function Wq({config:e,lines:t}){"
        "let n=(e.model||``).trim();"
        "if(!n)throw new Bf(`Enter a model ID for the custom provider — e.g. gpt-6.3-astra.`);"
        "let r=(e.customBaseUrl||``).trim().replace(/\\/+$/,``);"
        "if(!r)throw new Bf(`Enter your provider base URL — e.g. https://api.openai.com/v1.`);"
        "let i={model:n,messages:[{role:`system`,content:tp},"
        "{role:`user`,content:ap(t,e.targetLang)}],temperature:.2},"
        "a=(e.apiKey??``).trim()?{authorization:`Bearer ${(e.apiKey??``).trim()}`}:{},s;"
    )
    NEW_WQ = (
        "async function Wq({config:e,lines:t}){"
        "let n=(e.model||``).trim();"
        "if(!n)throw new Bf(`Enter a model ID for the custom provider — e.g. gpt-6.3-astra.`);"
        "let r=(e.customBaseUrl||``).trim().replace(/\\/+$/,``);"
        "if(!r)throw new Bf(`Enter your provider base URL — e.g. https://api.openai.com/v1.`);"
        # auto-detect reasoning models: they reject temperature on strict endpoints
        "let d=/^(?:o[134](?:-|\\b)|gpt-5|gemini-[234]|.*(?:-thinking|thinking-|-r1|hydrogen|qwq))/i.test(n);"
        "let g=/gemini-[234]|hydrogen|nexrouter/i.test(n);"
        "let i={model:n,messages:[{role:`system`,content:tp},"
        "{role:`user`,content:ap(t,e.targetLang)}]};"
        "d||(i.temperature=.2);"
        "let v=e.customThinking||`disabled`;"
        "if(v===`low`||v===`high`||v===`max`){"
        "g&&(i.include_reasoning=!0);"
        "i.reasoning_effort=v===`max`?(g||/gpt-5/i.test(n)?`xhigh`:r.includes(`api.openai.com`)?`high`:`max`):v}"
        "let a=(e.apiKey??``).trim()?{authorization:`Bearer ${(e.apiKey??``).trim()}`}:{},s;"
    )
    src = patch(src, "custom translator", OLD_WQ, NEW_WQ)

    # 3) settings UI: thinking level select next to Base URL
    OLD_HOOK = "s=Rf(e=>e.ollamaUrl),w=Rf(e=>e.customBaseUrl),c=Rf(e=>Object.keys(e.cache).length)"
    NEW_HOOK = (
        "s=Rf(e=>e.ollamaUrl),w=Rf(e=>e.customBaseUrl),"
        "k=Rf(e=>e.customThinking||`disabled`),c=Rf(e=>Object.keys(e.cache).length)"
    )
    src = patch(src, "ui store hook", OLD_HOOK, NEW_HOOK)

    OLD_BLOCK = (
        "(0,X.jsx)(`p`,{className:`m-0 text-[11.5px] leading-[1.45] text-text-tertiary`,"
        "children:`OpenAI-compatible endpoint — /chat/completions is added automatically.`})]})"
    )
    NEW_BLOCK = (
        OLD_BLOCK
        + ",r===`custom`&&(0,X.jsxs)(`div`,{className:`flex flex-col gap-[6px]`,children:["
        "(0,X.jsx)(`label`,{className:`text-[12.5px] font-[600] text-text-secondary`,children:`Thinking level`}),"
        "(0,X.jsx)(`select`,{value:k,onChange:e=>u.setCustomThinking(e.target.value),"
        "className:`h-[36px] w-full rounded-lg border border-border-alpha-14 bg-black/[0.055] "
        "px-[12px] text-[13px] text-text-primary outline-none transition-colors "
        "focus:border-border-alpha-33 dark:bg-white/[0.06]`},"
        "[`disabled`,`low`,`high`,`max`].map(e=>(0,X.jsx)(`option`,{value:e,children:"
        "e===`disabled`?`Disabled (auto — any model)`:e===`low`?`Low — fast, light reasoning`:"
        "e===`high`?`High — best quality`:`Max — deepest reasoning`},e))),"
        "(0,X.jsx)(`p`,{className:`m-0 text-[11.5px] leading-[1.45] text-text-tertiary`,"
        "children:`Disabled sends no reasoning parameter and auto-detects reasoning models. "
        "Low / High / Max set reasoning_effort for fast, accurate translations.`})]})"
    )
    src = patch(src, "ui thinking level", OLD_BLOCK, NEW_BLOCK)

    assert "setCustomThinking" in src and "reasoning_effort" in src
    return src


# ------------------------------------------------------------------ apply
new_player_bytes = None
old_player_name = None
new_player_name = None
for dist in DIRS:
    assets = os.path.join(dist, "assets")
    players = [f for f in os.listdir(assets) if f.startswith("player-") and f.endswith(".js")]
    assert len(players) == 1, "expected one player chunk in %s: %s" % (assets, players)
    old_player_name = players[0]
    path = os.path.join(assets, old_player_name)
    src = patch_player(open(path, encoding="utf-8").read())
    data = src.encode("utf-8")
    h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
    prefix = old_player_name.rsplit("-", 1)[0]
    new_player_name = "%s-%s.js" % (prefix, h[:8])
    assert new_player_name != old_player_name, "player chunk name unchanged"
    open(os.path.join(assets, new_player_name), "wb").write(data)
    os.remove(path)
    print("patched %s: %s -> %s" % (dist, old_player_name, new_player_name))

# rewrite cross-bundle references in every JS asset + index.html (both trees)
for dist in DIRS:
    assets = os.path.join(dist, "assets")
    targets = [os.path.join(assets, f) for f in os.listdir(assets) if f.endswith(".js")]
    targets.append(os.path.join(dist, "index.html"))
    for path in targets:
        text = open(path, encoding="utf-8", newline="").read()
        if old_player_name in text:
            open(path, "w", encoding="utf-8", newline="").write(text.replace(old_player_name, new_player_name))

print("v2.7.0 client patch applied (%d patches)" % len(APPLIED))
