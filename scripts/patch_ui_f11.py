#!/usr/bin/env python3
"""Patch the compiled beta UI chunk so F11 works natively on the web port.

The compiled `useWindowState` F11 handler calls preventDefault whenever
`window.linerElectron` exists — and the web shim defines that bridge with
platform "web", so browser F11 was swallowed. Only desktop Electron should
intercept F11; on the web port let the browser fullscreen natively.
"""
import base64, hashlib, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "public/liner/assets")
OLD = "fV=e=>{e.key===`F11`&&window.linerElectron&&(e.preventDefault(),e.repeat||window.linerElectron?.platform===`linux`&&window.linerElectron.toggleFullScreen?.())}"
NEW = "fV=e=>{e.key===`F11`&&window.linerElectron?.platform&&window.linerElectron.platform!==`web`&&(e.preventDefault(),e.repeat||window.linerElectron?.platform===`linux`&&window.linerElectron.toggleFullScreen?.())}"

ui = [f for f in os.listdir(ASSETS) if f.startswith("ui-") and f.endswith(".js")]
assert len(ui) == 1, "expected one active ui chunk: %s" % ui
old_name = ui[0]
old_path = os.path.join(ASSETS, old_name)
src = open(old_path, encoding="utf-8", newline="").read().replace("\r\n", "\n")
assert src.count(OLD) == 1, "F11 anchor found %d times" % src.count(OLD)
data = src.replace(OLD, NEW).encode("utf-8")
h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
new_name = "ui-%s.js" % h[:8]
assert new_name != old_name
open(os.path.join(ASSETS, new_name), "wb").write(data)
os.remove(old_path)
# rewrite cross-bundle references everywhere (both dist trees)
for path in [os.path.join(ASSETS, f) for f in os.listdir(ASSETS) if f.endswith(".js")] + [
    os.path.join(ROOT, "public/liner/index.html"),
    os.path.join(ROOT, "liner-app/beta-renderer/dist/index.html"),
]:
    if not os.path.isfile(path): continue
    text = open(path, encoding="utf-8", newline="").read()
    if old_name in text:
        open(path, "w", encoding="utf-8", newline="").write(text.replace(old_name, new_name))
# keep lin-app/beta-renderer/dist/assets in sync
beta_assets = os.path.join(ROOT, "liner-app/beta-renderer/dist/assets")
beta_old = os.path.join(beta_assets, old_name)
if os.path.isfile(beta_old): os.remove(beta_old)
open(os.path.join(beta_assets, new_name), "wb").write(data)
for f in os.listdir(beta_assets):
    if not f.endswith(".js"): continue
    p = os.path.join(beta_assets, f)
    text = open(p, encoding="utf-8", newline="").read()
    if old_name in text:
        open(p, "w", encoding="utf-8", newline="").write(text.replace(old_name, new_name))
print("F11 patched: %s -> %s" % (old_name, new_name))
