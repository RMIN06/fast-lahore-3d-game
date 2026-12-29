"""Make the web textures: python art/textures.py <CC0 source dir> [names]. Brick and paving are drawn here from scratch.
With names (e.g. zigzag_pavers) only those drawn sets are made again.
With --fit alone the finished pictures that are bigger than they need to be are made smaller.

Writes public/world/tex/<set>-{c,n,m}.webp : colour, normal, and AO/roughness/metal.
"""
import pathlib, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageFilter

SRC = pathlib.Path(sys.argv[1])
FIT = sys.argv[1] == "--fit"
OUT = pathlib.Path(__file__).resolve().parents[1] / "public/world/tex"
OUT.mkdir(parents=True, exist_ok=True)
# Surfaces seen close up keep more detail.
SIZE = {"red_brick_03": 2048, "leafy_grass": 1024, "brick_pavement_02": 2048}
USED = ["brick_pavement_02", "leafy_grass", "marble_01", "white_plaster_02",
        "concrete_pavers_02", "forrest_ground_01", "bark_brown_02"]

# Gloss changes slowly over a surface, and so do the bumps of earth, bark, plaster and marble: half the size shows no difference.
SOFT = ("white_plaster_02", "forrest_ground_01", "bark_brown_02", "marble_01")


def limit(name, key):
    """The widest a picture of a set needs to be."""
    if key == "m" or (key == "n" and name in SOFT):
        return 512
    return SIZE.get(name, 1024) if key == "c" else 1024


def fit():
    before = after = 0
    for path in sorted(OUT.glob("*-[nm].webp")):
        name, key = path.stem.rsplit("-", 1)
        before += path.stat().st_size
        im = Image.open(path).convert("RGB")
        if name != "leaf" and im.width > limit(name, key):
            im = im.resize((limit(name, key),) * 2, Image.LANCZOS)
            if key == "n":  # directions keep their length
                v = np.asarray(im, np.float32) / 127.5 - 1
                v /= np.linalg.norm(v, axis=2, keepdims=True)
                im = Image.fromarray(np.uint8(np.round((v + 1) * 127.5)))
            im.save(path, quality=86 if key == "n" else 80, method=6)
        after += path.stat().st_size
    print(f"bumps and gloss: {before / 1e6:.2f} -> {after / 1e6:.2f} MB")


def job(item):
    name, file, key, quality = item
    src = SRC / name / file
    if not src.exists():
        return f"missing {src}"
    size = limit(name, key)
    im = Image.open(src).convert("RGB").resize((size, size), Image.LANCZOS)
    im.save(OUT / f"{name}-{key}.webp", quality=quality, method=5)



def save(name, col, height, face, bump=2.2, rough=(0.93, -0.12), sizes=(2048, 1024)):
    """Write colour, normal and AO/roughness maps from a colour image and a height field."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * bump
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * bump
    nor = np.dstack([-dx, dy, np.ones_like(dx)])
    nor /= np.linalg.norm(nor, axis=2, keepdims=True)
    arm = np.dstack([0.55 + 0.45 * face, np.clip(rough[0] + rough[1] * face, 0, 1), np.zeros_like(face)])
    for key, arr, q in (("c", np.clip(col, 0, 255), 80), ("n", (nor * 0.5 + 0.5) * 255, 84), ("m", arm * 255, 78)):
        Image.fromarray(arr.astype(np.uint8)).resize((min(sizes[key != "c"], 512 if key == "m" else 4096),) * 2, Image.LANCZOS).save(OUT / f"{name}-{key}.webp", quality=q, method=5)


def noises(rng, n, *cells):
    """Tileable soft noise images in the range -0.5..0.5."""
    out = []
    for c in cells:
        im = Image.fromarray((rng.random((c, c)) * 255).astype(np.uint8))
        big = Image.new("L", (c * 3, c * 3))
        for i in range(9):
            big.paste(im, (i % 3 * c, i // 3 * c))
        big = big.resize((n * 3, n * 3), Image.BICUBIC if c < 300 else Image.BILINEAR)
        out.append(np.asarray(big.crop((n, n, 2 * n, 2 * n)), np.float32) / 255 - 0.5)
    return out


def paint(rng, ids, palette, weights, spread=0.1):
    """One colour per brick or tile, chosen from a palette, with a little variation."""
    k = int(ids.max()) + 1
    pal = np.array(palette, np.float32)[rng.choice(len(palette), k, p=np.array(weights) / sum(weights))]
    return (pal * rng.uniform(1 - spread, 1 + spread, (k, 1)))[ids]


def campus_brick(n=2048, cols=11, rows=40):
    """Long thin bricks in red-brown, tan and dark, with deep pale joints: 3 m square, running bond."""
    rng = np.random.default_rng(5)
    fine, mid, wide = noises(rng, n, 512, 96, 14)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    wob = mid * 0.0022
    r = np.floor((y + wob) * rows).astype(int) % rows
    u = (x + wob) * cols + (r % 2) * 0.5
    c = np.floor(u).astype(int) % cols
    fu, fv = u % 1, ((y + wob) * rows) % 1
    edge = np.minimum(np.minimum(fu, 1 - fu) * (3 / cols), np.minimum(fv, 1 - fv) * (3 / rows))
    face = np.clip((edge - 0.0055 + mid * 0.003) / 0.004, 0, 1)
    ids = r * cols + c
    col = paint(rng, ids, [[146, 78, 60], [128, 66, 52], [158, 90, 68], [108, 58, 48], [176, 128, 94], [92, 54, 46]], [30, 24, 20, 12, 9, 5])
    col = col * (1 + fine[..., None] * 0.28 + mid[..., None] * 0.24)
    mortar = np.array([150, 136, 120], np.float32) * (1 + fine[..., None] * 0.3 + wide[..., None] * 0.2)
    lift = rng.uniform(-0.15, 0.15, rows * cols)[ids]
    save("campus_brick", mortar * (1 - face[..., None]) + col * face[..., None], face * (0.8 + lift) + fine * 0.1 + mid * 0.16, face)


def blocks(n, metres, tiles, joint):
    """Label each pixel with the tile it lies in. `tiles` = (x, y, w, h) in grid cells of a repeating square."""
    cells = tiles[0]
    ids, edge = np.zeros((n, n), int), np.full((n, n), 9.0, np.float32)
    px = n / cells
    for i, (tx, ty, w, h) in enumerate(tiles[1]):
        for ox in (-cells, 0, cells):
            for oy in (-cells, 0, cells):
                x0, y0, x1, y1 = (tx + ox) * px, (ty + oy) * px, (tx + ox + w) * px, (ty + oy + h) * px
                a, b, c, d = max(0, int(x0)), max(0, int(y0)), min(n, int(x1)), min(n, int(y1))
                if a >= c or b >= d:
                    continue
                yy, xx = np.mgrid[b:d, a:c].astype(np.float32) + 0.5
                ids[b:d, a:c] = i
                edge[b:d, a:c] = np.minimum(np.minimum(xx - x0, x1 - xx), np.minimum(yy - y0, y1 - yy)) * metres / n
    return ids, np.clip((edge - joint) / joint, 0, 1)


def herringbone(n=2048):
    """Garden path: 2:1 bricks in a double (two-brick) herringbone, worn pink-brown. 1.76 m square."""
    rng = np.random.default_rng(8)
    fine, mid, wide = noises(rng, n, 512, 80, 9)
    tiles = []
    for k in range(-16, 32):       # pairs of bricks stepping along the diagonal
        for j in range(-4, 5):
            x, y = k + j * 4, k - j * 4
            tiles += [(x, y, 4, 1), (x + 4, y - 3, 1, 4)]
    uniq = {((x % 16), (y % 16), w, h) for x, y, w, h in tiles}
    ids, face = blocks(n, 1.76, (16, sorted(uniq)), 0.004)
    col = paint(rng, ids, [[176, 122, 104], [160, 106, 90], [186, 134, 114], [148, 102, 90]], [4, 3, 3, 1], 0.09)
    col = col * (1 + fine[..., None] * 0.3 + mid[..., None] * 0.25 + wide[..., None] * 0.3)
    joint = np.array([112, 92, 78], np.float32) * (1 + fine[..., None] * 0.4)
    save("herringbone", joint * (1 - face[..., None]) + col * face[..., None], face * 0.5 + fine * 0.12 + mid * 0.2, face, 1.8)


def path_tiles(n=2048):
    """CBD path: pink-buff square stone tiles laid diagonally. 2.4 m square."""
    rng = np.random.default_rng(11)
    fine, mid, wide = noises(rng, n, 512, 90, 10)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    a, b = (x + y) * 5, (x - y) * 5
    ia, ib = np.floor(a).astype(int) % 5, np.floor(b).astype(int) % 5
    # Diagonal tiles repeat over the square because both axes wrap by whole tiles.
    ids = (np.floor(a).astype(int) % 10) * 10 + (np.floor(b).astype(int) % 10)
    fa, fb = a % 1, b % 1
    edge = np.minimum(np.minimum(fa, 1 - fa), np.minimum(fb, 1 - fb)) * 0.34
    face = np.clip((edge - 0.004) / 0.004, 0, 1)
    col = paint(rng, ids, [[214, 170, 146], [206, 158, 134], [222, 186, 160], [196, 150, 132], [224, 194, 174]], [4, 4, 3, 2, 2], 0.05)
    col = col * (1 + fine[..., None] * 0.14 + mid[..., None] * 0.14 + wide[..., None] * 0.18)
    joint = np.array([132, 108, 94], np.float32)
    save("path_tiles", joint * (1 - face[..., None]) + col * face[..., None], face * 0.35 + fine * 0.06 + mid * 0.1, face, 1.4, (0.9, -0.25))


def zigzag_pavers(n=2048, rows=20, cols=10):
    """Road and yards: warm grey-brown interlocking zig-zag concrete pavers, as in the owner's photos. 2 m square."""
    rng = np.random.default_rng(14)
    fine, mid, wide = noises(rng, n, 512, 90, 8)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    tri = lambda t: np.abs((t % 1) - 0.5) * 2 - 0.5
    v = y * rows + tri(x * cols) * 0.34
    r = np.floor(v).astype(int) % rows
    u = x * cols + (r % 2) * 0.5 + tri(y * rows / 2) * 0.12
    c = np.floor(u).astype(int) % cols
    fu, fv = u % 1, v % 1
    edge = np.minimum(np.minimum(fu, 1 - fu) * (2 / cols), np.minimum(fv, 1 - fv) * (2 / rows))
    face = np.clip((edge - 0.004) / 0.005, 0, 1)
    col = paint(rng, r * cols + c, [[153, 140, 125], [141, 129, 115], [164, 151, 135], [146, 128, 112]], [4, 3, 2, 1], 0.07)
    col = col * (1 + fine[..., None] * 0.3 + mid[..., None] * 0.16 + wide[..., None] * 0.14)
    joint = np.array([102, 90, 76], np.float32)
    save("zigzag_pavers", joint * (1 - face[..., None]) + col * face[..., None], face * 0.6 + fine * 0.14 + mid * 0.14, face, 1.8)


def brick_rows(n=1024):
    """Straight border of the garden paths and top of the kerbs: bricks lying across it in rows of 0.2 m. 0.8 m square."""
    rng = np.random.default_rng(21)
    fine, mid, wide = noises(rng, n, 400, 60, 6)
    ids, face = blocks(n, 0.8, (44, [(x * 4, y * 11, 4, 11) for x in range(11) for y in range(4)]), 0.0045)
    col = paint(rng, ids, [[156, 108, 88], [141, 94, 77], [167, 120, 98], [128, 87, 73]], [4, 3, 3, 1], 0.1)
    col = col * (1 + fine[..., None] * 0.3 + mid[..., None] * 0.25 + wide[..., None] * 0.2)
    joint = np.array([84, 67, 56], np.float32) * (1 + fine[..., None] * 0.4)
    save("brick_rows", joint * (1 - face[..., None]) + col * face[..., None], face * 0.5 + fine * 0.12 + mid * 0.2, face, 1.8, sizes=(1024, 512))


def path_blocks(n=1536):
    """Garden path as in the owner's photos: blocks of three long bricks, each block at right angles to the next. 1.3 m square."""
    rng = np.random.default_rng(33)
    fine, mid, wide = noises(rng, n, 480, 70, 8)
    tiles = set()  # half-brick-width grid: a block is 9 x 6, the pattern repeats after 36
    for a in range(-8, 9):
        for b in range(-8, 9):
            x, y = a * 6 + b * 9, a * 6 - b * 9
            for i in (0, 2, 4):
                tiles |= {(x % 36, (y + i) % 36, 9, 2), ((x + 9 + i) % 36, (y - 3) % 36, 2, 9)}
    ids, face = blocks(n, 1.3, (36, sorted(tiles)), 0.0035)
    col = paint(rng, ids, [[152, 106, 86], [138, 94, 76], [162, 118, 97], [126, 98, 84], [130, 86, 70]], [4, 3, 3, 2, 1], 0.1)
    col = col * (1 + fine[..., None] * 0.3 + mid[..., None] * 0.25 + wide[..., None] * 0.25)
    joint = np.array([74, 58, 49], np.float32) * (1 + fine[..., None] * 0.4)
    save("path_blocks", joint * (1 - face[..., None]) + col * face[..., None], face * 0.5 + fine * 0.12 + mid * 0.2, face, 1.8, sizes=(1024, 512))


if FIT:
    fit()
    sys.exit()
for make in (campus_brick, herringbone, path_tiles, zigzag_pavers, brick_rows, path_blocks):
    if len(sys.argv) < 3 or make.__name__ in sys.argv[2:]:
        make()
if len(sys.argv) > 2:
    sys.exit()
for old in OUT.glob("red_brick_03-*.webp"):
    old.unlink()
jobs = [(n, f, k, q) for n in USED for f, k, q in
        (("Diffuse.jpg", "c", 82), ("nor_gl.jpg", "n", 86), ("arm.jpg", "m", 80))]
with ThreadPoolExecutor(6) as pool:
    for r in pool.map(job, jobs):
        if r:
            print(r)
files = list(OUT.glob("*.webp"))
print(len(files), "textures,", round(sum(f.stat().st_size for f in files) / 1e6, 1), "MB")
