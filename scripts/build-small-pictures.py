"""Small first versions of the surface pictures: half the width and height, about a quarter of the bytes.

The campus opens with them; the full pictures follow and take their place (src/realism/pictures.ts).
Run it again after changing a picture:  python scripts/build-small-pictures.py
"""
from pathlib import Path
from PIL import Image

TEX = Path(__file__).parent.parent / "public/world/tex"
OUT = TEX / "small"
OUT.mkdir(exist_ok=True)
for old in OUT.glob("*.webp"):
    old.unlink()
total = 0
for path in [*sorted(TEX.glob("*-c.webp")), *sorted(TEX.glob("room-*.webp")), TEX / "leaf-a.webp"]:
    picture = Image.open(path).convert("RGB")
    size = (picture.width // 2, picture.height // 2)
    picture.resize(size, Image.LANCZOS).save(OUT / path.name, "WEBP", quality=75, method=6)
    total += (OUT / path.name).stat().st_size
print(f"{total / 1000:.0f} kB")
