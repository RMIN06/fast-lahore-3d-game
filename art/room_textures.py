"""Interior textures, drawn from scratch (own work, no photo input): python art/room_textures.py

Writes public/world/tex/room-*.webp:
  room-terrazzo  colour, 1.6 m tile: cream cement with stone chips
  room-ceiling   grey, 1.2 m tile = 2 x 2 mineral-fibre ceiling tiles (the T-grid is drawn in the shader)
  room-wood      grey grain along x, 1.0 x 0.5 m, tinted in the shader
  room-grunge    R fine plaster stipple, G soft clouds, B scuffs and scratches
"""
import pathlib
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

OUT = pathlib.Path(__file__).resolve().parents[1] / "public/world/tex"
OUT.mkdir(parents=True, exist_ok=True)


def save(name, arr, quality):
    path = OUT / f"room-{name}.webp"
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(path, quality=quality, method=6)
    print(path.name, arr.shape, path.stat().st_size // 1024, "KB")


def soft(rng, n, cells, sx=None):
    """Tileable smooth noise, zero mean, unit deviation."""
    sigma = n / cells / 2
    f = gaussian_filter(rng.standard_normal((n, n)), (sigma, sx if sx is not None else sigma), mode="wrap")
    return (f - f.mean()) / f.std()


def chips(rng, n, count):
    """Tileable Voronoi cells: cell id and how far inside its cell each pixel is, in pixels."""
    p = rng.random((count, 2)) * n
    tree = cKDTree(p, boxsize=n)
    y, x = np.mgrid[0:n, 0:n]
    d, i = tree.query(np.stack([y, x], -1).reshape(-1, 2) % n, k=2, workers=-1)
    return i[:, 0].reshape(n, n), ((d[:, 1] - d[:, 0]) / 2).reshape(n, n)


def terrazzo(n=1024):
    rng = np.random.default_rng(11)
    base = np.array([203, 195, 178], float) + soft(rng, n, 9)[..., None] * 2.5 + soft(rng, n, 200)[..., None] * 2
    pal = np.array([[226, 221, 208], [171, 160, 141], [141, 125, 106], [116, 112, 106], [184, 168, 146], [92, 84, 76]], float)
    out = base.copy()
    # Big chips first, small ones between them.
    for count, share, gap in ((9000, 0.34, 1.6), (32000, 0.42, 0.9)):
        ids, inside = chips(rng, n, count)
        k = ids.max() + 1
        size = rng.uniform(0.2, 2.4, k)[ids]
        shown = (rng.random(k) < share)[ids]
        tone = pal[rng.choice(len(pal), k, p=[0.33, 0.24, 0.14, 0.1, 0.13, 0.06])] * rng.uniform(0.94, 1.06, (k, 1))
        a = np.clip(inside - gap - size + 1.2, 0, 1) * shown * 0.82
        out = out * (1 - a[..., None]) + tone[ids] * a[..., None]
    save("terrazzo", out, 74)


def ceiling(n=768):
    rng = np.random.default_rng(5)
    g = 236 + soft(rng, n, 60) * 1.4
    # Short worm-shaped fissures and pinholes pressed into the fibre.
    pits = np.zeros((n, n))
    for _ in range(3000):
        x, y, a = rng.random() * n, rng.random() * n, rng.random() * np.pi * 2
        depth = rng.uniform(0.35, 1)
        for _ in range(rng.integers(2, 11)):
            pits[int(y) % n, int(x) % n] = max(pits[int(y) % n, int(x) % n], depth)
            a += rng.normal(0, 0.7)
            x, y = x + np.cos(a), y + np.sin(a)
    holes = rng.random((n, n)) > 0.988
    pits = np.maximum(pits, holes * rng.uniform(0.2, 0.7, (n, n)))
    g -= gaussian_filter(pits, 0.62, mode="wrap") * 175
    save("ceiling", g, 70)


def wood(w=1024, h=512):
    rng = np.random.default_rng(23)
    y, x = np.mgrid[0:h, 0:w]
    f = lambda cy, cx: (lambda q: (q - q.mean()) / q.std())(gaussian_filter(rng.standard_normal((h, w)), (h / cy / 2, w / cx / 2), mode="wrap"))
    bend = f(5, 3) * 9 + f(14, 5) * 2.5
    rings = np.sin((y + bend) * 2 * np.pi * 14 / h + f(3, 2) * 1.2)
    grain = f(256, 7) * 0.55 + f(150, 16) * 0.35
    pores = np.clip(f(300, 26) - 1.5, 0, 1)
    g = 172 + rings * 11 + grain * 12 - pores * 44 + f(6, 2) * 7
    save("wood", g, 76)


def grunge(n=1024):
    rng = np.random.default_rng(37)
    fine = 128 + soft(rng, n, 230) * 20 + soft(rng, n, 90) * 13
    cloud = 128 + soft(rng, n, 4) * 26 + soft(rng, n, 11) * 17 + soft(rng, n, 34) * 8
    marks = np.zeros((n, n))
    for _ in range(420):
        x, y, a = rng.random() * n, rng.random() * n, rng.normal(0, 0.5)
        depth, bend = rng.uniform(0.2, 1) ** 2, rng.normal(0, 0.012)
        for s in range(int(rng.uniform(20, 170))):
            marks[int(y) % n, int(x) % n] = max(marks[int(y) % n, int(x) % n], depth)
            a += bend
            x, y = x + np.cos(a), y + np.sin(a)
    smear = np.clip(soft(rng, n, 26, sx=26) - 1.15, 0, 1.5)
    scuff = gaussian_filter(marks, 0.8, mode="wrap") * 230 + smear * 70
    save("grunge", np.dstack([fine, cloud, scuff]), 78)


for draw in (terrazzo, ceiling, wood, grunge):
    draw()
