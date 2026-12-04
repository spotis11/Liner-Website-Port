#!/usr/bin/env python3
"""Regenerate the PWA icon set (192/512 + maskable variants) from the Liner
icon — the set went missing in an earlier cleanup and the manifest's icon
references 404'd, which blocks PWA installability (manifest icons are
mandatory for the install prompt)."""
from PIL import Image

SRC = "/home/z/my-project/public/liner/icon.png"
OUT = "/home/z/my-project/public/liner"
OUT2 = "/home/z/my-project/liner-app/public"

src = Image.open(SRC).convert("RGBA")

def save(size: int, name: str, pad_ratio: float = 0.0) -> None:
    if pad_ratio > 0:
        # maskable: the safe zone is the inner 80% — pad the art on a solid
        # dark tile so the mask can crop any edge without losing the glyph
        inner = round(size * (1 - pad_ratio))
        art = src.resize((inner, inner), Image.LANCZOS)
        canvas = Image.new("RGBA", (size, size), (13, 13, 16, 255))
        off = (size - inner) // 2
        canvas.paste(art, (off, off), art)
        im = canvas
    else:
        im = src.resize((size, size), Image.LANCZOS)
    for d in (OUT, OUT2):
        im.save(f"{d}/{name}", "PNG", optimize=True)
        print(f"{d}/{name}: {size}x{size}")

save(192, "icon-192.png")
save(512, "icon-512.png")
save(192, "icon-maskable-192.png", pad_ratio=0.18)
save(512, "icon-maskable-512.png", pad_ratio=0.18)
print("icon set regenerated")
