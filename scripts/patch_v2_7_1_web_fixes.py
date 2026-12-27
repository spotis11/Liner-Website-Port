#!/usr/bin/env python3
"""v2.7.1 web fixes for the shipped 0.2.20 beta renderer bundles.

Applies to the deployed bundles (after patch_v2_6_9_client.py and
patch_v2_7_0_thinking.py) and renames content-hashed chunks + cross refs:

  F11       — let the browser fullscreen natively on the web (no preventDefault)
  SIGN-UP   — restore the "You can't create an account here" card with a direct
              tryliner.fun link on the web login screen (as in v2.2.6)
  THINKING  — auto-detect Gemini 4 / NexRouter / hydrogen reasoning models,
              send include_reasoning, map Max -> xhigh where supported, and
              show a "Reasoning model detected" hint in Settings
"""
import base64
import hashlib
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRS = [os.path.join(ROOT, "liner-app/beta-renderer/dist"), os.path.join(ROOT, "public/liner")]


def patch(src, tag, old, new, count=1):
    found = src.count(old)
    assert found == count, "%s: anchor found %d times (expected %d)\n%s" % (tag, found, count, old[:180])
    print("  %s ok" % tag)
    return src.replace(old, new)


OLD_DETECT = (
    'let d=/^(?:o[134](?:-|\\b)|gpt-5|.*(?:-thinking|thinking-|-r1|qwq))/i.test(n);'
    'let i={model:n,messages:[{role:`system`,content:tp},'
    '{role:`user`,content:ap(t,e.targetLang)}]};'
    'd||(i.temperature=.2);'
    'let v=e.customThinking||`disabled`;'
    'if(v===`low`||v===`high`||v===`max`){'
    'i.reasoning_effort=v===`max`?(r.includes(`api.openai.com`)?(/gpt-5/i.test(n)?`xhigh`:`high`):`max`):v}'
)
NEW_DETECT = (
    'let d=/^(?:o[134](?:-|\\b)|gpt-5|gemini-[234]|.*(?:-thinking|thinking-|-r1|hydrogen|qwq))/i.test(n);'
    'let g=/gemini-[234]|hydrogen|nexrouter/i.test(n);'
    'let i={model:n,messages:[{role:`system`,content:tp},'
    '{role:`user`,content:ap(t,e.targetLang)}]};'
    'd||(i.temperature=.2);'
    'let v=e.customThinking||`disabled`;'
    'if(v===`low`||v===`high`||v===`max`){'
    'g&&(i.include_reasoning=!0);'
    'i.reasoning_effort=v===`max`?(g||/gpt-5/i.test(n)?`xhigh`:r.includes(`api.openai.com`)?`high`:`max`):v}'
)

OLD_HINT = 'children:`Disabled sends no reasoning parameter and auto-detects reasoning models. Low / High / Max set reasoning_effort for fast, accurate translations.`'
NEW_HINT = (
    'children:/^(?:o[134](?:-|\\b)|gpt-5|gemini-[234]|.*(?:-thinking|thinking-|-r1|hydrogen|qwq))/i.test((o[r]||``).trim())'
    '?`Reasoning model detected — temperature omitted. Max uses xhigh (or high where xhigh is unsupported); Low / High / Max set reasoning_effort.`'
    ':`Disabled sends no reasoning parameter and auto-detects reasoning models. Low / High / Max set reasoning_effort for fast, accurate translations.`'
)

OLD_FORM = '(0,X.jsxs)(`form`,{noValidate:!0,onSubmit:ne,className:`flex flex-col`,children:['
NEW_FORM = (
    '!window.linerElectron&&a===`register`?(0,X.jsxs)(`div`,{'
    'className:`flex items-start gap-[12px] rounded-item border border-amber-500/25 bg-amber-500/[0.08] px-[14px] py-[12px]`,'
    'children:[(0,X.jsx)(`span`,{className:`mt-[2px] shrink-0 text-[18px] leading-none text-amber-500`,children:`⚠`}),'
    '(0,X.jsxs)(`div`,{className:`flex min-w-0 flex-col gap-[6px]`,children:['
    '(0,X.jsx)(`span`,{className:`text-[13px] font-[600] leading-[1.5] text-text-primary`,children:i(`login.web_signup_title`)}),'
    '(0,X.jsx)(`span`,{className:`text-[12.5px] leading-[1.5] text-text-secondary`,children:i(`login.web_signup_body`)}),'
    '(0,X.jsx)(`a`,{href:`https://tryliner.fun`,target:`_blank`,rel:`noreferrer`,'
    'className:`w-fit cursor-pointer rounded-xs text-[13px] font-[600] text-accent-primary underline underline-offset-2 hover:opacity-90`,'
    'children:i(`login.web_signup_cta`)})]})]}):'
    + OLD_FORM
)

OLD_TITLE = 'l===1?`login.auth_title_register`:`login.profile_setup_title`'
NEW_TITLE = '!window.linerElectron&&a===`register`?`login.web_signup_title`:l===1?`login.auth_title_register`:`login.profile_setup_title`'

OLD_F11 = 'fV=e=>{e.key===`F11`&&(e.preventDefault(),e.repeat||window.linerElectron?.platform===`linux`&&window.linerElectron.toggleFullScreen?.())}'
NEW_F11 = 'fV=e=>{e.key===`F11`&&window.linerElectron&&(e.preventDefault(),e.repeat||window.linerElectron?.platform===`linux`&&window.linerElectron.toggleFullScreen?.())}'


def updated_src(path):
    src = open(path, encoding="utf-8", newline="").read().replace("\r\n", "\n")
    name = os.path.basename(path)
    if name.startswith("player-"):
        src = patch(src, "reasoning detect", OLD_DETECT, NEW_DETECT)
        src = patch(src, "reasoning hint", OLD_HINT, NEW_HINT)
        src = patch(src, "signup card", OLD_FORM, NEW_FORM)
        src = patch(src, "signup title", OLD_TITLE, NEW_TITLE)
    elif name.startswith("ui-"):
        src = patch(src, "F11 web fullscreen", OLD_F11, NEW_F11)
    return src


for dist in DIRS:
    assets = os.path.join(dist, "assets")
    mapping = {}
    for fn in sorted(os.listdir(assets)):
        if not fn.endswith(".js"):
            continue
        path = os.path.join(assets, fn)
        text = open(path, encoding="utf-8", newline="").read().replace("\r\n", "\n")
        if fn.startswith("player-") or fn.startswith("ui-"):
            text = updated_src(path)
            data = text.encode("utf-8")
            open(path, "wb").write(data)
            h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
            prefix = fn.rsplit("-", 1)[0]
            new_name = "%s-%s.js" % (prefix, h[:8])
            assert new_name != fn
            os.rename(path, os.path.join(assets, new_name))
            mapping[fn] = new_name
            print("  renamed %s -> %s" % (fn, new_name))
    # rewrite references in all JS assets
    for fn in os.listdir(assets):
        if not fn.endswith(".js"):
            continue
        path = os.path.join(assets, fn)
        text = open(path, encoding="utf-8", newline="").read()
        for old, new in mapping.items():
            if old in text:
                text = text.replace(old, new)
        open(path, "w", encoding="utf-8", newline="").write(text)

print("v2.7.1 web fixes applied")
