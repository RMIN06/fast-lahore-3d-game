"""Draws the mown lawn ground (own work): python art/lawn.py. Writes public/world/tex/lawn-{c,n,m}.webp, 3 m wide."""
import pathlib
import numpy as np
from PIL import Image
from scipy import ndimage

OUT = pathlib.Path(__file__).resolve().parents[1] / "public/world/tex"
N, SS = 1024, 2
S = N * SS
r = np.random.default_rng(5)


def noise(s):
    n = ndimage.gaussian_filter(r.normal(0, 1, (S // 4, S // 4)), s / 4, mode="wrap")
    return np.kron(n / n.std(), np.ones((4, 4)))


# Thatch and soil under the blades.
col = np.array([92, 88, 46.0]) * (1 + 0.10 * noise(6) + 0.08 * noise(40))[..., None]
high = np.zeros((S, S), np.float32)
for layer, (count, light) in enumerate([(120_000, 0.62), (120_000, 0.82), (110_000, 1.0), (60_000, 1.12)]):
    x, y = r.uniform(0, S, count), r.uniform(0, S, count)
    a = r.uniform(0, 2 * np.pi, count)
    ln, bend = r.uniform(14, 34, count), r.normal(0, 0.012, count)
    # Mostly fresh green, some lime, some straw.
    p = r.uniform(0, 1, count)
    base = np.where(p[:, None] < 0.66, [[88, 124, 38]], np.where(p[:, None] < 0.90, [[122, 152, 52]], [[166, 154, 88]])) * r.normal(1, 0.11, (count, 1)) * light
    for t in np.linspace(0, 1, 26):
        u = t * ln
        cx, cy = x + np.cos(a) * u - np.sin(a) * bend * u * u, y + np.sin(a) * u + np.cos(a) * bend * u * u
        shade = 0.68 + 0.5 * t
        for off in (-1, 0, 1) if t < 0.8 else (0,):
            ix, iy = (cx - np.sin(a) * off).astype(int) % S, (cy + np.cos(a) * off).astype(int) % S
            col[iy, ix] = base * (shade * (1 - 0.10 * abs(off)))[:, None] if np.ndim(shade) else base * shade * (1 - 0.10 * abs(off))
            high[iy, ix] = layer * 0.22 + t * 0.4 - 0.12 * abs(off)


def small(im):
    return im.reshape(N, SS, N, SS, -1).mean((1, 3))


lin = small(np.clip(col / 255, 0, 1) ** 2.2)
print("mean before", lin.mean((0, 1)))
lin *= np.array([0.118, 0.163, 0.036]) / lin.mean((0, 1))
h = small(high[..., None])[..., 0]
dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 1.1, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 1.1
n = np.dstack([-dx, dy, np.ones_like(h)])
n /= np.linalg.norm(n, axis=2, keepdims=True)
m = np.dstack([np.clip(0.55 + 0.5 * h, 0, 1), np.full_like(h, 0.9), np.zeros_like(h)])
for key, arr, q in (("c", np.clip(lin, 0, 1) ** (1 / 2.2), 74), ("n", n * 0.5 + 0.5, 70), ("m", m, 60)):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8))
    (im if key == "c" else im.resize((512, 512), Image.LANCZOS)).save(OUT / f"lawn-{key}.webp", quality=q, method=6)
    print(key, (OUT / f"lawn-{key}.webp").stat().st_size)
