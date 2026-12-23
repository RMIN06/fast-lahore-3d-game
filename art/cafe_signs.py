"""Draws the cafe boards and the direction board: python art/cafe_signs.py [font file]. Text comes from data/details/cafe.json.

Default font: Inter (SIL Open Font License), shipped with Blender. Only rendered pixels end up in the game.
"""
import json, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[1]
S = json.loads((ROOT / "data/details/cafe.json").read_text(encoding="utf-8"))["signs"]
FONT = sys.argv[1] if len(sys.argv) > 1 else "C:/Program Files/Blender Foundation/Blender 5.3/5.3/datafiles/fonts/Inter.woff2"
im = Image.new("RGB", S["size"], "#777")
d = ImageDraw.Draw(im)


def font(size, weight="Bold"):
    f = ImageFont.truetype(FONT, size)
    try:
        f.set_variation_by_name(weight)
    except OSError:
        pass
    return f


def fit(text, width, size, weight="Bold"):
    while size > 8 and d.textlength(text, font=font(size, weight)) > width:
        size -= 1
    return font(size, weight)


def panel(cell, colour, edge=None):
    x, y, w, h = S["cells"][cell]
    d.rectangle((x, y, x + w, y + h), fill=colour)
    if edge:
        d.rectangle((x + 5, y + 5, x + w - 6, y + h - 6), outline=edge, width=3)
    return x, y, w, h


for name, m in S["menus"].items():
    x, y, w, h = panel(name, m["paper"], m["ink"])
    d.text((x + w / 2, y + 48), m["title"], font=fit(m["title"], w - 50, 44, "Black"), fill=m["ink"], anchor="mm")
    d.line((x + 30, y + 84, x + w - 30, y + 84), fill=m["ink"], width=3)
    for i, (item, price) in enumerate(m["rows"]):
        ty = y + 122 + i * 57
        f = font(27, "SemiBold")
        d.text((x + 28, ty), item, font=f, fill=m["ink"], anchor="lm")
        d.text((x + w - 28, ty), str(price), font=font(28, "Bold"), fill=m["ink"], anchor="rm")
        a, b = x + 36 + d.textlength(item, font=f), x + w - 38 - d.textlength(str(price), font=font(28))
        for q in range(int(a), int(b), 9):
            d.ellipse((q, ty + 8, q + 2, ty + 10), fill=m["ink"])

for name, (text, paper, ink) in S["shops"].items():
    x, y, w, h = panel(name, paper, ink)
    d.text((x + w / 2, y + h / 2), text, font=fit(text, w - 60, 72, "ExtraBold"), fill=ink, anchor="mm")

for name, (head, line) in S["notices"].items():
    x, y, w, h = panel(name, "#f3efe2", "#1f3f7a")
    d.text((x + w / 2, y + 90), head, font=fit(head, w - 50, 46, "Black"), fill="#1f3f7a", anchor="mm")
    d.text((x + w / 2, y + 160), line, font=fit(line, w - 40, 26, "Medium"), fill="#333", anchor="mm")

x, y, w, h = panel("directions", "#6c706f")
D = S["directions"]
d.rectangle((x, y, x + w, y + 128), fill="#4a3230")
d.text((x + w / 2, y + 64), D["head"], font=fit(D["head"], w - 50, 48, "ExtraBold"), fill="#e9e4da", anchor="mm")
step = (h - 140) / len(D["rows"])
for i, (name, note, way) in enumerate(D["rows"]):
    top = y + 140 + i * step
    d.rectangle((x + 8, top + 6, x + w - 8, top + step - 8), fill="#a9b2ae" if i % 2 else "#8f9c98")
    d.text((x + 28, top + step * 0.38), name, font=fit(name, w - 150, 50, "ExtraBold"), fill="#1c2524", anchor="lm")
    d.text((x + 28, top + step * 0.72), note, font=fit(note, w - 150, 25, "Medium"), fill="#26302e", anchor="lm")
    cx, cy, r = x + w - 66, top + step / 2, 30
    turn = {"R": 0, "U": -90, "L": 180, "D": 90}[way]
    arrow = np.array([(r, 0), (0, -r), (0, -r * 0.4), (-r, -r * 0.4), (-r, r * 0.4), (0, r * 0.4), (0, r)])
    t = np.radians(turn)
    arrow = arrow @ np.array([[np.cos(t), np.sin(t)], [-np.sin(t), np.cos(t)]]) + (cx, cy)
    d.polygon([tuple(p) for p in arrow], fill="#1c2524")

# Sun, dust and drips, so the boards do not look freshly printed.
rng = np.random.default_rng(3)
W, H = S["size"]
soft = lambda c, r: np.asarray(Image.fromarray((rng.random((H // c, W // c)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255 - 0.5
wear = 1 + soft(64, 8) * 0.14 + soft(6, 1) * 0.07
streak = np.asarray(Image.fromarray((rng.random((H // 128, W // 5)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255 - 0.5
a = np.asarray(im, np.float32) * (wear + streak * 0.08)[..., None]
a = a * 0.93 + 12
out = ROOT / "public/world/tex/cafe-signs-c.webp"
Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(out, quality=82, method=6)
print(out.name, out.stat().st_size)
