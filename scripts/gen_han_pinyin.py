# Generate a compact Han character -> toneless pinyin table for the server-side
# romanize fallback (src/lib/hanPinyin.ts). Every char in U+4E00-U+9FFF that
# pypinyin can read becomes "char+pinyin" with no separators; the consumer
# parses pairs with a regex. Unknown chars are skipped.
from pypinyin import lazy_pinyin, Style

pairs = []
for cp in range(0x4E00, 0xA000):
    ch = chr(cp)
    py = lazy_pinyin(ch, style=Style.NORMAL, errors=lambda x: "")
    s = "".join(py).strip()
    if s and s.isascii() and s.isalpha():
        pairs.append(ch + s)

body = "".join(pairs)
out = (
    "// GENERATED FILE — do not edit by hand. Regenerate with\n"
    "// scripts/gen_han_pinyin.py (pypinyin). One 'char+pinyin' pair per\n"
    "// character, no separators: the consumer scans /([\\u4e00-\\u9fff])([a-z]+)/gu.\n"
    "// Toneless (the canvas romanize row never carries tone marks).\n"
    f'export const HAN_PINYIN = "{body}";\n'
)
with open("/home/z/my-project/src/lib/hanPinyin.ts", "w", encoding="utf-8") as fh:
    fh.write(out)
print("chars:", len(pairs), "bytes:", len(out))
