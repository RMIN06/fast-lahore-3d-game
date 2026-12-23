"""Turns the pictures from materials.py (and the title capture) into small .webp files.

python src/ui/assets/pack.py <folder with the materials .png> [<title .png> <title depth .png>]
"""
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageEnhance, ImageFilter

here = Path(__file__).parent
src = Path(sys.argv[1])
QUALITY = {'portal': 84, 'phone': 88}
# The turquoise carries dark lettering, so it needs a little more light.
LIGHTER = {'tile-turquoise': 1.28}
for f in sorted(src.glob('*.png')):
    im = Image.open(f).convert('RGBA')
    if f.stem in LIGHTER:
        alpha = im.getchannel('A')
        im = ImageEnhance.Brightness(im.convert('RGB')).enhance(LIGHTER[f.stem])
        im.putalpha(alpha)
    if f.stem == 'letters':
        # A few faces of the L catch no light at all: give them the side colour.
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if a > 60 and max(r, g, b) < 60:
                    px[x, y] = (84, 82, 140, a)
    out = here.parent / 'title' if f.stem == 'letters' else here
    im.save(out / f'{f.stem}.webp', quality=QUALITY.get(f.stem, 90), method=6)
    print(f.stem, im.size, (out / f'{f.stem}.webp').stat().st_size // 1024, 'KB')

if len(sys.argv) > 3:
    im = Image.open(sys.argv[2]).convert('RGB').resize((1920, 1080), Image.LANCZOS)
    depth = Image.open(sys.argv[3]).convert('L').resize((960, 540), Image.LANCZOS)
    # Lens glow round the lamps, a little more contrast and colour.
    bright = im.point(lambda v: max(0, v - 205) * 5)
    warm = ImageChops.darker(*[c.convert('L') for c in (bright.getchannel('R'), bright.getchannel('G'))])
    low = depth.resize(im.size).point(lambda v: 255 if v > 60 else 0)  # not the sky
    warm = ImageChops.multiply(warm, low)
    for radius, tint in ((10, (255, 190, 110)), (46, (255, 150, 80)), (110, (180, 90, 50))):
        soft = warm.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: min(255, int(v * 2.2)))
        glow = Image.merge('RGB', [soft.point(lambda v, t=t: v * t // 255) for t in tint])
        im = ImageChops.screen(im, glow)
    im = ImageEnhance.Contrast(im).enhance(1.1)
    im = ImageEnhance.Color(im).enhance(1.12)
    out = here.parent / 'title'
    im.save(out / 'view.webp', quality=82, method=6)
    depth.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.8)).save(out / 'depth.webp', quality=80, method=6)
    for n in ('view', 'depth'):
        print(n, (out / f'{n}.webp').stat().st_size // 1024, 'KB')
