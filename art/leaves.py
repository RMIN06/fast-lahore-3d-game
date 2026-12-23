"""Draws every leaf, flower and bark tile of the campus plants from scratch: python art/leaves.py [preview.png]

Own work, except that the brown bark tile reuses the CC0 set bark_brown_02 already in public/world/tex.
Writes public/world/tex/leaf-c.webp (colour), leaf-a.webp (alpha), leaf-n.webp (normal, half size) as sheets of
4 x 8 tiles, and src/realism/plants-layers.json (tile order, mip coverage factors, average colour).
"""
import json, math, pathlib, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "public/world/tex"
T, SS, COLS = 512, 3, 4
S = T * SS
TAU = math.tau
UP, DOWN = math.pi / 2, -math.pi / 2


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Tile:
    """A small painter: leaves are laid back to front, each with veins, a fold and a soft contact shadow."""

    def __init__(self, seed, ground=None, wrap=False):
        self.r = np.random.default_rng(seed)
        self.rgb = np.zeros((S, S, 3), np.float32)
        self.a = np.zeros((S, S), np.float32)
        self.n = np.zeros((S, S, 2), np.float32)
        self.wrap = wrap
        if ground is not None:
            self.rgb[:] = np.array(ground, np.float32)
            self.a[:] = 1

    def u(self, a, b):
        return float(self.r.uniform(a, b))

    def vary(self, col, hue=0.08, light=0.14):
        """Another leaf of the same plant: a bit more yellow or blue, a bit lighter or darker."""
        k = 1 + self.r.normal(0, light)
        h = self.r.normal(0, hue)
        c = np.array(col, np.float32) * k
        return np.clip(c * np.array([1 + 1.6 * h, 1 + 0.5 * h, 1 - 1.4 * h]), 2, 250)

    def _box(self, x0, y0, x1, y1):
        for ox in ((-S, 0, S) if self.wrap else (0,)):
            for oy in ((-S, 0, S) if self.wrap else (0,)):
                a, b = max(0, int(x0 + ox)), min(S, int(x1 + ox) + 2)
                c, d = max(0, int(y0 + oy)), min(S, int(y1 + oy) + 2)
                if a < b and c < d:
                    yy, xx = np.mgrid[c:d, a:b].astype(np.float32)
                    yield slice(c, d), slice(a, b), xx - ox, yy - oy

    def leaf(self, x, y, ang, length, width, col, peak=0.42, tip=1.0, bend=0.0, tilt=0.0, roll=0.0, fold=0.35,
             rib=0.35, veins=9, slant=0.5, wave=0.0, shadow=0.45, light=1.0, gloss=0.0, edge=None, ribw=0.05):
        """x, y in tile units (0..1, y up); ang from the x axis; peak = where it is widest; tip > 1 = long thin tip."""
        x, y, L, W = x * S, (1 - y) * S, length * S, width * S * 0.5
        L *= max(0.25, math.cos(tilt))
        W *= max(0.3, math.cos(roll))
        dx, dy = math.cos(ang), -math.sin(ang)
        ex, ey = x + dx * L, y + dy * L
        pad = W * 1.8 + abs(bend) * L + 3
        p = math.log(0.5) / math.log(peak)
        for sy, sx, xx, yy in self._box(min(x, ex) - pad, min(y, ey) - pad, max(x, ex) + pad, max(y, ey) + pad):
            u = (xx - x) * dx + (yy - y) * dy
            v = (xx - x) * dy - (yy - y) * dx  # positive on the left of the leaf
            t = np.clip(u / L, 0, 1)
            prof = np.clip(np.sin(np.pi * t ** p), 0, 1) ** tip
            if wave:
                prof = prof * (1 + wave * np.sin(t * 34 + x))
            c = v - bend * L * t * t
            half = np.maximum(W * prof, 1e-3)
            s = c / half
            body = (u > 0) & (u < L)
            inside = body & (np.abs(s) < 1)
            if shadow:
                d = np.maximum(np.abs(c + W * 0.15) - half, 0) / (W * 0.7 + 2)
                k = np.where(body, shadow * np.clip(1 - d, 0, 1), 0)
                self.rgb[sy, sx] *= (1 - k)[..., None]
            if not inside.any():
                continue
            tone = light * (1 + 0.10 * np.sign(s) * np.sign(roll or 1) * (fold > 0) - 0.12 * np.abs(s) ** 3 + 0.10 * (t - 0.4))
            if veins:
                f = np.abs(((t * veins - np.abs(s) * slant) % 1) - 0.5) * 2
                tone = tone * (1 + 0.10 * smooth(0.82, 1.0, f) - 0.05 * smooth(0.6, 0.0, f))
            px = np.asarray(col, np.float32)[None, None] * tone[..., None]
            if edge is not None:
                k = smooth(0.45, 0.95, np.abs(s))[..., None]
                px = px * (1 - k) + np.asarray(edge, np.float32) * tone[..., None] * k
            if rib:
                k = (rib * np.exp(-(c / max(W * ribw, 0.8)) ** 2) * (1 - 0.6 * t))[..., None]
                px = px * (1 - k) + np.array([190, 200, 120], np.float32) * light * k
            along = math.sin(tilt) + (t - 0.4) * 0.5
            across = math.sin(roll) + fold * np.tanh(s * 5) * 0.8 - 0.2 * s
            nx = along * dx + across * dy
            ny = -(along * dy - across * dx)
            m = inside
            self.rgb[sy, sx][m] = px[m]
            self.a[sy, sx][m] = 1
            self.n[sy, sx][m] = np.stack([nx, ny], -1)[m]

    def stem(self, pts, w0, w1, col, light=1.0):
        """A round twig through points in tile units."""
        for (x0, y0), (x1, y1), k in zip(pts, pts[1:], range(len(pts))):
            f0 = w0 + (w1 - w0) * k / max(1, len(pts) - 1)
            ang, ln = math.atan2(y1 - y0, x1 - x0), math.hypot(x1 - x0, y1 - y0)
            self.leaf(x0 - math.cos(ang) * f0 * 0.3, y0 - math.sin(ang) * f0 * 0.3, ang, ln + f0 * 0.8, f0, col, peak=0.5, tip=0.18, fold=0, rib=0, veins=0, shadow=0.25, light=light)

    def dab(self, x, y, rx, ry, ang, col, n=(0, 0), shadow=0.2, light=1.0):
        """A petal or berry: a shaded ellipse."""
        x, y, rx, ry = x * S, (1 - y) * S, rx * S, ry * S
        r = max(rx, ry) * 1.4 + 2
        ca, sa = math.cos(ang), -math.sin(ang)
        for sy, sx, xx, yy in self._box(x - r, y - r, x + r, y + r):
            u, v = (xx - x) * ca + (yy - y) * sa, (xx - x) * sa - (yy - y) * ca
            d = np.sqrt((u / rx) ** 2 + (v / ry) ** 2)
            if shadow:
                self.rgb[sy, sx] *= (1 - shadow * np.clip(2.2 - 1.8 * d, 0, 1) * (d < 1.35))[..., None]
            m = d < 1
            if m.any():
                tone = light * (0.86 + 0.26 * d)
                self.rgb[sy, sx][m] = (np.asarray(col, np.float32) * tone[..., None])[m]
                self.a[sy, sx][m] = 1
                nx = n[0] + 0.5 * u / rx * ca + 0.5 * v / ry * sa
                ny = n[1] - (0.5 * u / rx * sa - 0.5 * v / ry * ca)
                self.n[sy, sx][m] = np.stack([nx, ny], -1)[m]

    def done(self, bleed=True):
        """Down to tile size, with the leaf colour spread into the empty parts so edges never go dark."""
        def box(im):
            return im.reshape(T, SS, T, SS, -1).mean((1, 3))
        a = box(self.a[..., None])[..., 0]
        lin = np.clip(self.rgb / 255, 0, 1) ** 2.2
        c = box(lin * self.a[..., None])
        n = box(self.n * self.a[..., None])
        if bleed and a.min() < 0.99:
            w, cc, nn = a.copy(), c.copy(), n.copy()
            mode = "wrap" if self.wrap else "constant"
            for sig in (1.2, 3, 8, 24, 80):
                gw = ndimage.gaussian_filter(a, sig, mode=mode)
                gc = np.stack([ndimage.gaussian_filter(c[..., i], sig, mode=mode) for i in range(3)], -1)
                gn = np.stack([ndimage.gaussian_filter(n[..., i], sig, mode=mode) for i in range(2)], -1)
                miss = np.clip(1 - w, 0, 1)
                k = miss * np.clip(gw * 40, 0, 1)
                g = np.maximum(gw, 1e-6)[..., None]
                cc += gc / g * k[..., None]
                nn += gn / g * k[..., None]
                w += k
            mean = c.sum((0, 1)) / max(a.sum(), 1e-6)
            miss = np.clip(1 - w, 0, 1)[..., None]
            c, n = cc + mean * miss, nn
        else:
            g = np.maximum(a, 1e-6)[..., None]
            c, n = c / g, n / g
        return np.clip(c, 0, 1) ** (1 / 2.2) * 255, a, n


# ---------------------------------------------------------------- trees

def disc(t, k=1.0):
    a, r = t.u(0, TAU), math.sqrt(t.u(0, 1)) * k
    return math.cos(a) * r, math.sin(a) * r


def whorl(seed=1):
    """Alstonia: umbrellas of 6 to 8 blunt leaves, tier above tier."""
    t, N = Tile(seed), 38
    spots = sorted([(0.5 + 0.38 * a, 0.54 + 0.36 * b) for a, b in (disc(t) for _ in range(N))], key=lambda p: p[1] + t.u(-0.3, 0.3))
    for x, y in spots:
        t.stem([(0.5 + (x - 0.5) * 0.4, 0.42 + (y - 0.5) * 0.3), (x, y)], 0.010, 0.006, (92, 88, 58), 0.6)
    for i, (x, y) in enumerate(spots):
        f = i / N
        n, spin, squash = int(t.r.integers(6, 9)), t.u(0, TAU), t.u(0.35, 0.95)
        base = t.vary((74, 108, 40) if t.u(0, 1) > 0.2 else (86, 120, 46), 0.05, 0.10)
        order = sorted(range(n), key=lambda k: -math.sin(spin + k / n * TAU))
        for k in order:
            a = spin + k / n * TAU + t.u(-0.15, 0.15)
            ax, ay = math.cos(a), math.sin(a) * squash - 0.12
            ln = math.hypot(ax, ay)
            t.leaf(x, y, math.atan2(ay, ax), t.u(0.125, 0.165) * max(ln, 0.45), t.u(0.040, 0.050), t.vary(base, 0.03, 0.07), peak=0.62, tip=0.75,
                   bend=t.u(-0.08, 0.08), tilt=0.2, roll=t.u(-0.6, 0.6), rib=0.45, veins=16, slant=0.9, light=0.5 + 0.55 * f, shadow=0.35)
        t.dab(x, y, 0.006, 0.006, 0, (120, 140, 70), light=0.6 + 0.5 * f)
    return t.done()


def mango(seed=2):
    """Mango: rosettes of long leathery leaves that hang."""
    t, N = Tile(seed), 21
    spots = sorted([(0.5 + 0.33 * a, 0.60 + 0.28 * b) for a, b in (disc(t) for _ in range(N))], key=lambda p: -p[1] + t.u(-0.3, 0.3))
    for i, (x, y) in enumerate(spots):
        f = i / N
        t.stem([(0.5 + (x - 0.5) * 0.3, 0.66), (x, y)], 0.012, 0.007, (80, 74, 52), 0.55)
        young = t.u(0, 1) < 0.14
        n = int(t.r.integers(8, 13))
        for k in range(n):
            a = UP + (k / n - 0.5) * TAU * 0.98 + t.u(-0.2, 0.2)
            ax, ay = math.cos(a), math.sin(a) * 0.72 - 0.42
            col = (118, 128, 52) if young else (47, 74, 36)
            if t.u(0, 1) < 0.02:
                col = (112, 104, 52)
            t.leaf(x, y, math.atan2(ay, ax), t.u(0.17, 0.23) * max(0.6, math.hypot(ax, ay)), t.u(0.036, 0.046), t.vary(col, 0.05, 0.13), peak=0.46, tip=1.15,
                   bend=t.u(-0.14, 0.14) - 0.1 * math.copysign(1, ax), tilt=t.u(-0.3, 0.5), roll=t.u(-0.8, 0.8), rib=0.55, veins=17, slant=0.7, wave=0.03,
                   light=0.45 + 0.62 * f, shadow=0.4)
    return t.done()


def needles(seed=3):
    """Chir pine: one brush of long needles, spreading and then drooping."""
    t = Tile(seed)
    t.stem([(0.5, 1.0), (0.5, 0.80), (0.5, 0.52)], 0.030, 0.018, (112, 78, 50), 0.8)
    N = 300
    for i in range(N):
        f = i / N
        k = t.u(0, 1)
        y = 0.86 - 0.36 * k
        side = t.u(-1, 1)
        a = DOWN + side * (2.25 - 0.75 * k) + t.u(-0.12, 0.12)
        col = t.vary((92, 116, 50) if t.u(0, 1) > 0.12 else (146, 132, 66), 0.06, 0.16)
        t.leaf(0.5 + side * 0.008, y, a, t.u(0.28, 0.50), t.u(0.0085, 0.0125), col, peak=0.35, tip=0.45, bend=-math.copysign(t.u(0.10, 0.34), side) * min(1, abs(side) * 2) * (1 if abs(side) > 0.04 else 0),
               fold=0, rib=0, veins=0, shadow=0.10, light=0.42 + 0.75 * f, roll=side * 0.7, tilt=-0.2)
    return t.done()


def ashoka(seed=4):
    """Mast tree: glossy wavy leaves, all hanging straight down."""
    t, N = Tile(seed), 130
    for i in range(7):
        x = 0.14 + i * 0.12
        t.stem([(0.5, 0.99), (x, 0.8), (x + t.u(-0.05, 0.05), 0.35)], 0.010, 0.005, (84, 86, 46), 0.6)
    for i in range(N):
        f = i / N
        a, b = disc(t)
        x, y = 0.5 + 0.40 * a, 0.62 + 0.34 * b
        side = math.copysign(1, t.u(-1, 1))
        col = (58, 92, 36) if t.u(0, 1) > 0.18 else (104, 134, 50)
        t.leaf(x, y, DOWN + side * t.u(0.05, 0.55), t.u(0.20, 0.27), t.u(0.034, 0.044), t.vary(col, 0.05, 0.12), peak=0.36, tip=1.1, wave=0.10,
               bend=-side * t.u(0.0, 0.16), roll=t.u(-0.8, 0.8), tilt=t.u(-0.3, 0.3), rib=0.6, veins=20, slant=0.6, light=0.45 + 0.62 * f, shadow=0.38)
    return t.done()


def eucalyptus(seed=5):
    """River gum: thin sickle leaves on drooping twigs, plenty of sky between."""
    t = Tile(seed)
    for i in range(26):
        f = i / 26
        x0, y0 = 0.5 + t.u(-0.16, 0.16), t.u(0.62, 0.92)
        dx = t.u(-0.36, 0.36)
        pts = [(x0, y0), (x0 + dx * 0.5, y0 - 0.06), (x0 + dx * 0.85, y0 - 0.22), (x0 + dx, y0 - t.u(0.32, 0.52))]
        t.stem(pts, 0.006, 0.003, (128, 96, 66), 0.75)
        for k in range(15):
            g = 0.15 + 0.85 * k / 15 * (len(pts) - 1) * 0.99 / (len(pts) - 1)
            j = min(int(g * 3), 2)
            q = g * 3 - j
            x, y = pts[j][0] * (1 - q) + pts[j + 1][0] * q, pts[j][1] * (1 - q) + pts[j + 1][1] * q
            side = 1 if k % 2 else -1
            col = (98, 116, 66) if t.u(0, 1) > 0.10 else (150, 122, 74)
            t.leaf(x, y, DOWN + side * t.u(0.1, 1.0), t.u(0.10, 0.155), t.u(0.014, 0.020), t.vary(col, 0.05, 0.12), peak=0.35, tip=1.1, bend=-side * t.u(0.05, 0.3),
                   roll=t.u(-0.7, 0.7), rib=0.3, veins=0, light=0.6 + 0.45 * f, shadow=0.2)
    return t.done()


def weep(seed=6):
    """Weeping tree: thin green strands with fine leaves."""
    t = Tile(seed)
    for i in range(30):
        f = i / 30
        x, y, pts = 0.5 + 0.45 * t.u(-1, 1), 1.0, []
        end, drift = t.u(0.02, 0.45), t.u(-0.05, 0.05)
        for k in range(8):
            pts.append((x + drift * k / 7 + 0.006 * math.sin(k * 1.7 + i), y + (end - y) * k / 7))
        t.stem(pts, 0.0045, 0.0025, (122, 118, 58), 0.6 + 0.4 * f)
        for k in range(64):
            g = k / 64 * 6.98
            j, q = int(g), g - int(g)
            px, py = pts[j][0] * (1 - q) + pts[j + 1][0] * q, pts[j][1] * (1 - q) + pts[j + 1][1] * q
            side = 1 if k % 2 else -1
            t.leaf(px, py, DOWN + side * t.u(0.15, 0.6), t.u(0.035, 0.065), 0.0065, t.vary((122, 138, 56), 0.07, 0.14), peak=0.4, fold=0, rib=0, veins=0, shadow=0.08, light=0.55 + 0.5 * f, roll=t.u(-0.6, 0.6))
    return t.done()


def pinnate(seed=7):
    """Feathery leaves of the pink-flowered tree: many small paired leaflets."""
    t = Tile(seed)
    for i in range(30):
        f = i / 30
        a, r = t.u(0, TAU), t.u(-0.10, 0.14)
        x, y = 0.5 + math.cos(a) * r, 0.52 + math.sin(a) * r
        d = a + t.u(-0.5, 0.5)
        ln, sag = t.u(0.26, 0.36), t.u(0.1, 0.35)
        col = t.vary((92, 126, 52), 0.05, 0.10)
        at = lambda q: (x + math.cos(d) * ln * q, y + math.sin(d) * ln * q - sag * ln * q * q)
        t.stem([at(q / 4) for q in range(5)], 0.005, 0.003, (120, 130, 70), 0.6 + 0.4 * f)
        for k in range(13):
            q = 0.16 + 0.84 * k / 13
            px, py = at(q)
            dd = math.atan2(math.sin(d) - 2 * sag * q, math.cos(d))
            for side in (1, -1):
                t.leaf(px, py, dd + side * t.u(0.95, 1.25), 0.075 * (1.1 - 0.5 * q), 0.023, t.vary(col, 0.03, 0.08), peak=0.5, tip=0.6, roll=side * t.u(0.0, 0.6), rib=0.35, veins=0,
                       light=0.52 + 0.55 * f, shadow=0.22)
    return t.done()


def pink(seed=8):
    """Loose heads of pink blossom with a few leaflets."""
    t = Tile(seed)
    for i in range(26):
        a = t.u(0, TAU)
        t.leaf(0.5, 0.5, a, t.u(0.25, 0.42), 0.05, t.vary((92, 122, 52)), peak=0.6, light=0.6, rib=0.3)
    for i in range(330):
        f = i / 330
        a, b = disc(t, 0.40)
        x, y = 0.5 + a, 0.5 + b * 0.9
        spin = t.u(0, TAU)
        col = [(226, 116, 150), (236, 158, 178), (206, 82, 126), (240, 190, 200)][int(t.r.integers(0, 4))]
        for k in range(5):
            q = spin + k / 5 * TAU
            t.dab(x + math.cos(q) * 0.013, y + math.sin(q) * 0.013, 0.014, 0.0095, q, t.vary(col, 0.02, 0.06), (math.cos(q) * 0.3, math.sin(q) * 0.3), 0.12, 0.62 + 0.42 * f)
        t.dab(x, y, 0.005, 0.005, 0, (214, 176, 70), light=0.7 + 0.4 * f, shadow=0)
    return t.done()


# ---------------------------------------------------------------- palms and big leaves

def feather(seed=9):
    """One side of a palm frond. The rib runs up the left edge; the tile repeats along the frond."""
    t = Tile(seed)
    n = 27
    for ring in (0, 1):  # a darker row behind, then the front row
        for k in range(-14, n + 3):
            y = (k + 0.5 * (1 - ring)) / n
            t.leaf(0.0, y, 0.62 + t.u(-0.07, 0.07), t.u(1.00, 1.14), t.u(0.026, 0.033), t.vary((78, 112, 46) if ring else (54, 82, 36), 0.05, 0.10), peak=0.30, tip=0.62, bend=-t.u(0.06, 0.16),
                   roll=t.u(-0.5, 0.7), rib=0.4, ribw=0.12, veins=0, fold=0.5, light=1.0 if ring else 0.62, shadow=0.35)
    # Leaflets that leave through the top come back in at the bottom.
    c, a, nn = t.done()
    c[:, :10] = c[:, :10] * 0.25 + np.array([150, 160, 84]) * 0.75
    a[:, :10] = 1
    return c, a, nn


def fan(seed=10):
    """A stiff costapalmate fan with split tips."""
    t = Tile(seed)
    n = 46
    cx, cy = 0.5, 0.30
    for k in sorted(range(n), key=lambda k: (k * 7) % n):
        q = k / (n - 1) - 0.5
        a = UP + q * 4.9
        ln = 0.66 - 0.30 * abs(q * 2) ** 1.6
        t.leaf(cx, cy, a + t.u(-0.015, 0.015), ln * t.u(0.93, 1.04), 0.052 * (1.1 - 0.35 * abs(q)), t.vary((124, 144, 96), 0.03, 0.07), peak=0.60, tip=0.72, bend=-q * 0.08 + t.u(-0.02, 0.02),
               fold=0.75, rib=0.5, ribw=0.10, veins=0, shadow=0.30, light=t.u(0.88, 1.06))
    t.dab(cx, cy, 0.022, 0.016, 0, (150, 156, 96))
    return t.done()


def banana(seed=11):
    """One paddle leaf with a pale midrib, fine side veins and wind tears."""
    t = Tile(seed)
    t.leaf(0.5, 0.0, UP, 1.0, 0.98, (104, 146, 54), peak=0.52, tip=0.38, fold=0.18, rib=0.0, veins=64, slant=1.1, shadow=0)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    v, side = 1 - yy, np.abs(xx - 0.5) * 2
    for _ in range(26):
        y0, sgn, start, w = t.u(0.06, 0.9), math.copysign(1, t.u(-1, 1)), t.u(0.15, 0.6), t.u(0.004, 0.020)
        line = v - y0 - side * 0.09
        cut = (np.sign(xx - 0.5) == sgn) & (side > start) & (np.abs(line) < w * (side - start) / (1 - start))
        t.a[cut] = 0
    brown = smooth(0.80, 0.99, side + 0.06 * np.sin(v * 60)) * 0.55
    t.rgb = t.rgb * (1 - brown[..., None]) + np.array([142, 112, 60]) * brown[..., None]
    t.stem([(0.5, q / 12) for q in range(12)], 0.050, 0.010, (176, 188, 108))
    return t.done()


def rhapis(seed=12):
    """Lady palm: hands of blunt glossy fingers."""
    t = Tile(seed)
    hands = [(0.30, 0.64, 2.3), (0.70, 0.66, 0.9), (0.50, 0.80, 1.57), (0.26, 0.36, 3.4), (0.74, 0.36, -0.3), (0.52, 0.48, 1.4)]
    for i, (x, y, d) in enumerate(hands):
        f = i / len(hands)
        t.stem([(0.5, 0.05), (x, y)], 0.009, 0.006, (108, 126, 60), 0.7)
        n = int(t.r.integers(7, 10))
        for k in sorted(range(n), key=lambda k: -abs(k - n / 2)):
            a = d + (k / (n - 1) - 0.5) * 3.7
            t.leaf(x, y, a, t.u(0.23, 0.28), 0.042, t.vary((62, 104, 42), 0.05, 0.10), peak=0.58, tip=0.40, bend=t.u(-0.10, 0.10) - 0.12 * math.cos(a), roll=t.u(-0.5, 0.5), fold=0.5, rib=0.35, veins=0,
                   light=0.62 + 0.42 * f, shadow=0.32)
    return t.done()


def blades(seed=13):
    """Four sword leaves side by side for yucca, dracaena and pot plants."""
    t = Tile(seed)
    for k in range(4):
        x = (k + 0.5) / 4
        t.leaf(x, -0.02, UP, 1.02, 0.21, t.vary((74, 112, 52), 0.06, 0.10), peak=0.34, tip=0.62, fold=0.6, rib=0.35, ribw=0.12, veins=0, shadow=0, edge=(118, 140, 74))
    n = ndimage.gaussian_filter(t.r.normal(0, 1, (S, S)), (60, 1.2)) * 9
    t.rgb *= (1 + 0.10 * np.clip(n, -1.5, 1.5))[..., None]
    return t.done()


# ---------------------------------------------------------------- hedges and shrubs

def wall(seed, colors, size, n, dark, slim=0.5, long=1.0):
    """A seamless clipped leaf wall, one metre wide."""
    t = Tile(seed, dark, wrap=True)
    for i in range(n):
        f = i / n
        col, p = colors[0][0], t.u(0, 1)
        for c, share in colors:
            if p < share:
                col = c
                break
            p -= share
        a = t.u(0, TAU)
        ln = size * t.u(0.75, 1.25) * long
        t.leaf(t.u(0, 1), t.u(0, 1), a, ln, size * slim * t.u(0.85, 1.15), t.vary(col, 0.06, 0.13), peak=0.48, tip=0.8, bend=t.u(-0.15, 0.15), tilt=t.u(-0.7, 0.7), roll=t.u(-0.8, 0.8), rib=0.4,
               veins=6, light=0.22 + 0.85 * f ** 0.8, shadow=0.42)
    return t.done()


GREENS = [((66, 98, 40), 0.62), ((94, 128, 50), 0.25), ((140, 160, 72), 0.10), ((150, 122, 58), 0.03)]
REDS = [((104, 48, 40), 0.42), ((132, 72, 58), 0.24), ((76, 62, 38), 0.16), ((84, 98, 46), 0.10), ((164, 100, 84), 0.08)]


def spray(seed, colors, leaf, slim, twigs=9, per=15, reach=0.42, droop=0.0, peak=0.48, tip=0.8, stemcol=(96, 82, 56), start=(0.5, 0.42), shade=0.5, spread=TAU, aim=0.0, wave=0.0, rib=0.4):
    """Leafy twigs out of one point."""
    t = Tile(seed)
    order = []
    for i in range(twigs):
        a = aim + (i / twigs - 0.5) * spread + t.u(-0.25, 0.25)
        ln = reach * t.u(0.72, 1.08)
        order.append((a, ln))
    t.r.shuffle(order)
    for i, (a, ln) in enumerate(order):
        f = i / twigs
        bendy = t.u(-0.2, 0.2)
        at = lambda q: (start[0] + math.cos(a + bendy * q) * ln * q, start[1] + math.sin(a + bendy * q) * ln * q - droop * ln * q * q)
        t.stem([at(q / 4) for q in range(5)], 0.010, 0.004, stemcol, 0.55 + 0.4 * f)
        for k in range(per):
            q = 0.18 + 0.86 * k / per
            x, y = at(q)
            side = 1 if k % 2 else -1
            col, p = colors[0][0], t.u(0, 1)
            for c, share in colors:
                if p < share:
                    col = c
                    break
                p -= share
            t.leaf(x, y, a + bendy + side * t.u(0.35, 1.15) - droop * q * math.cos(a), leaf * t.u(0.8, 1.2) * (1.12 - 0.35 * q), leaf * slim * t.u(0.9, 1.1), t.vary(col, 0.05, 0.11), peak=peak, tip=tip, wave=wave,
                   bend=t.u(-0.15, 0.15), tilt=t.u(-0.4, 0.4), roll=t.u(-0.7, 0.7), rib=rib, veins=8, light=shade + (1.08 - shade) * f, shadow=0.35)
    return t.done()


def cypress(seed, tile):
    """Clipped cypress: tight upright feathers of scale leaves."""
    t = Tile(seed, (20, 27, 16), wrap=True) if tile else Tile(seed)
    n = 620 if tile else 34
    for i in range(n):
        f = i / n
        if tile:
            x, y, a, ln = t.u(0, 1), t.u(0, 1), UP + t.u(-0.55, 0.55), t.u(0.10, 0.17)
        else:
            a = UP + t.u(-1.0, 1.0)
            x, y, ln = 0.5 + t.u(-0.16, 0.16), t.u(0.08, 0.42), t.u(0.30, 0.50)
        w = ln * 0.055
        col = (58, 78, 40) if t.u(0, 1) > 0.15 else (92, 106, 54)
        for k in range(11):
            q = k / 11
            px, py = x + math.cos(a) * ln * q, y + math.sin(a) * ln * q
            for side in (1, -1):
                t.leaf(px, py, a + side * t.u(0.35, 0.75), ln * 0.30 * (1.05 - 0.7 * q), w * 0.95, t.vary(col, 0.05, 0.13), peak=0.5, tip=0.5, fold=0, rib=0, veins=0, shadow=0.28, light=0.36 + 0.72 * f,
                       roll=side * 0.5)
    return t.done()


# ---------------------------------------------------------------- flowers

def bloom_sheet(seed=20):
    """Four by four flower heads seen from the front (see BLOOMS in plants-kinds.ts for the order)."""
    t = Tile(seed)

    def pompon(cx, cy, r, col, core, rings, petals, slim):
        for k in range(rings, 0, -1):
            rad = r * k / rings
            for i in range(petals):
                a = i / petals * TAU + k * 0.7 + t.u(-0.12, 0.12)
                mix = k / rings
                c = np.array(core) * (1 - mix) + np.array(col) * mix
                t.dab(cx + math.cos(a) * rad * 0.74, cy + math.sin(a) * rad * 0.74, rad * 0.34 + r * 0.06, r * slim * (0.6 + 0.4 * k / rings), a, t.vary(c, 0.02, 0.06), (math.cos(a) * 0.45, math.sin(a) * 0.45), 0.24, 0.78 + 0.26 * mix)

    def rose(cx, cy, r, col, core):
        for k in range(6, 0, -1):
            rad, n = r * k / 6, 5 if k > 2 else 3
            for i in range(n):
                a = i / n * TAU + k * 0.95 + t.u(-0.1, 0.1)
                c = np.array(core) * (1 - k / 6) + np.array(col) * k / 6
                t.dab(cx + math.cos(a) * rad * 0.5, cy + math.sin(a) * rad * 0.5, rad * 0.50, rad * 0.62, a, t.vary(c, 0.015, 0.05), (math.cos(a) * 0.6, math.sin(a) * 0.6), 0.34, 0.80 + 0.24 * k / 6)

    def trumpet(cx, cy, r, col, throat):
        for i in range(5):
            a = i / 5 * TAU + 0.3
            t.dab(cx + math.cos(a) * r * 0.48, cy + math.sin(a) * r * 0.48, r * 0.52, r * 0.46, a, t.vary(col, 0.01, 0.03), (math.cos(a) * 0.4, math.sin(a) * 0.4), 0.10)
        t.dab(cx, cy, r * 0.22, r * 0.22, 0, throat, shadow=0.15)

    g = [(x + 0.5) / 4 for x in range(4)]
    R = 0.110
    at = lambda i: (g[i % 4], 1 - g[i // 4])
    rose(*at(0), R, (178, 20, 34), (96, 6, 16))
    rose(*at(1), R, (232, 118, 140), (206, 72, 100))
    pompon(*at(2), R, (238, 128, 18), (206, 84, 8), 6, 13, 0.19)
    pompon(*at(3), R, (246, 196, 30), (232, 160, 16), 6, 13, 0.19)
    trumpet(*at(4), R, (240, 238, 236), (206, 212, 150))
    trumpet(*at(5), R, (214, 70, 140), (120, 20, 70))
    pompon(*at(6), R, (196, 36, 128), (150, 14, 92), 5, 12, 0.20)
    pompon(*at(7), R, (242, 240, 236), (236, 228, 190), 4, 9, 0.30)
    pompon(*at(8), R, (246, 204, 44), (238, 168, 24), 4, 9, 0.30)
    pompon(*at(9), R, (226, 96, 168), (240, 170, 190), 4, 9, 0.30)
    pompon(*at(10), R, (206, 22, 30), (150, 10, 16), 4, 9, 0.30)
    rose(*at(11), R, (244, 150, 92), (226, 104, 60))
    x, y = at(12)  # velvet cockscomb crest, from above
    for i in range(120):
        a, b = disc(t, R * 0.85)
        t.dab(x + a, y + b, 0.026, 0.017, t.u(0, TAU), t.vary((140, 12, 34), 0.02, 0.16), (a * 5, b * 5), 0.28, 0.66 + 0.5 * i / 120)
    pompon(*at(13), R, (176, 26, 40), (120, 8, 24), 5, 12, 0.20)
    trumpet(*at(14), R, (130, 60, 160), (70, 20, 90))
    rose(*at(15), R, (242, 226, 206), (226, 190, 150))
    return t.done()


def plume(seed=21):
    """Cockscomb: a tall ruffled dark-red crest on a reddish stem."""
    t = Tile(seed)
    t.stem([(0.5, 0.0), (0.5, 0.25), (0.5, 0.5)], 0.040, 0.050, (132, 42, 48))
    for i in range(26):
        y, side = t.u(0.03, 0.42), math.copysign(1, t.u(-1, 1))
        t.leaf(0.5, y, UP - side * t.u(0.5, 1.4), t.u(0.18, 0.32), 0.045, t.vary((96, 84, 46) if t.u(0, 1) > 0.4 else (116, 50, 48)), peak=0.4, bend=-side * 0.15, light=0.8)
    for i in range(1500):
        f = i / 1500
        a, b = disc(t)
        w = 0.40 * (0.55 + 0.45 * (b + 1) / 2)
        x, y = 0.5 + a * w, 0.67 + b * 0.27 + 0.035 * math.sin(a * 11 + 1) * (b > 0)
        t.dab(x, y, t.u(0.020, 0.036), t.u(0.010, 0.016), UP + a * 0.9 + t.u(-0.5, 0.5), t.vary((150, 14, 36) if t.u(0, 1) > 0.2 else (190, 34, 56), 0.02, 0.14), (a * 0.6, b * 0.5), 0.22, 0.42 + 0.7 * f)
    return t.done()


def moss(seed=22):
    """Moss rose: fleshy needle leaves, a dense low mat."""
    t = Tile(seed)
    for i in range(1500):
        f = i / 1500
        a, b = disc(t, 0.44)
        q = math.atan2(b + 0.25, a) + t.u(-0.8, 0.8)
        t.leaf(0.5 + a, 0.48 + b, q, t.u(0.050, 0.085), t.u(0.0085, 0.012), t.vary((96, 134, 50) if t.u(0, 1) > 0.15 else (146, 162, 78), 0.05, 0.12), peak=0.5, tip=0.35, fold=0, rib=0, veins=0, shadow=0.22,
               light=0.32 + 0.78 * f, roll=t.u(-0.6, 0.6), tilt=t.u(-0.4, 0.4))
    return t.done()


def star(seed=23):
    """Poinsettia: red bracts over dark leaves."""
    t = Tile(seed)
    for i in range(16):
        a = i / 16 * TAU + t.u(-0.2, 0.2)
        t.leaf(0.5, 0.5, a, t.u(0.36, 0.47), 0.14, t.vary((58, 92, 42)), peak=0.45, tip=1.0, light=0.72, veins=9, wave=0.06)
    for ring, (ln, w, n) in enumerate([(0.36, 0.13, 9), (0.27, 0.105, 7), (0.16, 0.065, 6)]):
        for i in range(n):
            a = i / n * TAU + ring * 0.4 + t.u(-0.12, 0.12)
            t.leaf(0.5, 0.5, a, ln * t.u(0.9, 1.08), w, t.vary((204, 28, 36), 0.02, 0.08), peak=0.48, tip=1.0, light=0.86 + 0.08 * ring, veins=8, rib=0.12, roll=t.u(-0.4, 0.4), shadow=0.4)
    for i in range(9):
        a, b = disc(t, 0.03)
        t.dab(0.5 + a, 0.5 + b, 0.010, 0.010, 0, (206, 190, 60))
    return t.done()


# ---------------------------------------------------------------- bark and plain

def noise(r, sy, sx, wrap=True):
    n = ndimage.gaussian_filter(r.normal(0, 1, (T, T)), (sy, sx), mode="wrap" if wrap else "nearest")
    return n / max(n.std(), 1e-6)


def relief(h, k=2.0):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    return np.stack([-dx, dy], -1)


def bark(seed=30):
    im = np.asarray(Image.open(OUT / "bark_brown_02-c.webp").convert("RGB").resize((T, T), Image.LANCZOS), np.float32)
    grey = im.mean(2, keepdims=True)
    c = (im * 0.45 + grey * 0.55) * np.array([1.0, 0.95, 0.88]) * 0.92
    return np.clip(c, 0, 255), np.ones((T, T)), relief(ndimage.gaussian_filter(grey[..., 0], 1, mode="wrap") / 60)


def cells(r, nx, ny):
    """Distance to the edge of stretched random plates (seamless)."""
    pts = np.stack([(np.arange(nx * ny) % nx + r.uniform(0.1, 0.9, nx * ny)) / nx, (np.arange(nx * ny) // nx + r.uniform(0.1, 0.9, nx * ny)) / ny], -1)
    yy, xx = np.mgrid[0:T, 0:T] / T
    best = np.full((2, T, T), 9.0)
    who = np.zeros((T, T), int)
    for i, (px, py) in enumerate(pts):
        d = np.hypot(((xx - px + 0.5) % 1 - 0.5) * nx, ((yy - py + 0.5) % 1 - 0.5) * ny)
        new = d < best[0]
        best[1] = np.where(new, best[0], np.minimum(best[1], d))
        who = np.where(new, i, who)
        best[0] = np.minimum(best[0], d)
    return best[1] - best[0], who


def barkpine(seed=31):
    r = np.random.default_rng(seed)
    d, who = cells(r, 8, 4)
    d2, _ = cells(r, 14, 12)
    d = d + 0.05 * noise(r, 3, 3)
    plate = smooth(0.02, 0.16, d) * (0.75 + 0.25 * smooth(0.0, 0.12, d2))
    tint = r.uniform(0.82, 1.18, who.max() + 1)[who]
    c = np.array([150, 108, 80]) * (tint * (1 + 0.09 * noise(r, 2, 8) + 0.06 * noise(r, 1, 1)))[..., None]
    c = np.array([58, 38, 28]) * (1 - plate[..., None]) + c * plate[..., None]
    return np.clip(c, 0, 255), np.ones((T, T)), relief(ndimage.gaussian_filter(plate, 1.5, mode="wrap") * 3)


def ringtrunk(seed=32):
    """Royal palm trunk: smooth pale grey with thin leaf-scar rings."""
    r = np.random.default_rng(seed)
    y = (np.arange(T)[:, None] / T + 0.006 * noise(r, 20, 60)) * 9
    f = np.abs((y % 1) - 0.5) * 2
    ring = smooth(0.86, 0.98, f)
    c = np.array([176, 168, 154]) * (1 + 0.05 * noise(r, 30, 4) + 0.05 * noise(r, 3, 12) + 0.04 * noise(r, 40, 40))[..., None]
    c = c * (1 - 0.34 * ring[..., None])
    stain = smooth(0.6, 1.8, noise(r, 24, 10))[..., None] * 0.22
    return np.clip(c * (1 - stain) + np.array([110, 112, 90]) * stain, 0, 255), np.ones((T, T)), relief(-ring * 1.2)


def gumbark(seed=33):
    """River gum: cream and grey skin with long peeling strips."""
    r = np.random.default_rng(seed)
    a, b = noise(r, 50, 20), noise(r, 70, 9)
    k1, k2 = smooth(0.1, 0.5, a)[..., None], smooth(1.15, 1.4, b)[..., None]
    c = np.array([206, 196, 174]) * (1 - k1) + np.array([176, 166, 146]) * k1
    c = c * (1 - k2) + np.array([146, 112, 86]) * k2
    edge = smooth(0.12, 0.0, np.abs(a - 0.22))[..., None]
    c = c * (1 - 0.35 * edge) * (1 + 0.05 * noise(r, 30, 1.5))[..., None]
    return np.clip(c, 0, 255), np.ones((T, T)), relief(k1[..., 0] + k2[..., 0], 1.4)


def scales(seed=34):
    """Old leaf bases on cycad and fan palm trunks."""
    t = Tile(seed, (46, 36, 27), wrap=True)
    for row in range(12, -1, -1):
        for k in range(8):
            t.leaf((k + 0.5 * (row % 2)) / 8 + 0.0625, row / 12, UP + t.u(-0.1, 0.1), 0.15, 0.13, t.vary((122, 98, 72), 0.03, 0.14), peak=0.35, tip=0.7, fold=0.3, rib=0, veins=0, light=0.95, shadow=0.55)
    return t.done()


def plain(seed=35):
    """Neutral fine grain for pots, crown shafts, canes and steel; coloured per vertex."""
    r = np.random.default_rng(seed)
    c = np.full((T, T, 3), 205.0) * (1 + 0.03 * noise(r, 10, 10) + 0.015 * noise(r, 40, 3) + 0.02 * noise(r, 1, 1))[..., None]
    return np.clip(c, 0, 255), np.ones((T, T)), relief(noise(r, 2, 2), 0.03)


ROSE = [((72, 96, 56), 0.70), ((104, 118, 66), 0.16), ((112, 66, 52), 0.14)]
TILES = [
    ("whorl", whorl, ()), ("mango", mango, ()), ("needles", needles, ()), ("ashoka", ashoka, ()),
    ("eucalyptus", eucalyptus, ()), ("weep", weep, ()), ("pinnate", pinnate, ()), ("pink", pink, ()),
    ("feather", feather, ()), ("fan", fan, ()), ("banana", banana, ()), ("rhapis", rhapis, ()),
    ("blades", blades, ()), ("hedge", wall, (14, GREENS, 0.060, 2100, (16, 23, 12), 0.52)), ("sprig", spray, (15, GREENS, 0.150, 0.50, 10, 13)), ("redhedge", wall, (16, REDS, 0.066, 1900, (26, 14, 12), 0.62)),
    ("redsprig", spray, (17, REDS, 0.165, 0.62, 9, 11)), ("cypresswall", cypress, (18, True)), ("cypress", cypress, (19, False)), ("rose", spray, (24, ROSE, 0.140, 0.58, 7, 11, 0.42, 0.0, 0.45, 0.8, (98, 92, 58))),
    ("blooms", bloom_sheet, ()), ("plume", plume, ()), ("moss", moss, ()), ("star", star, ()),
    ("ferny", spray, (25, [((66, 104, 42), 0.8), ((98, 132, 56), 0.2)], 0.120, 0.20, 12, 22, 0.44, 0.0, 0.4, 0.9, (90, 104, 56), (0.5, 0.40))),
    ("soft", spray, (26, [((78, 116, 50), 0.75), ((112, 142, 66), 0.25)], 0.180, 0.40, 9, 11, 0.40, 0.1, 0.45, 0.8, (104, 112, 62), (0.5, 0.42))),
    ("bark", bark, ()), ("barkpine", barkpine, ()), ("ringtrunk", ringtrunk, ()), ("gumbark", gumbark, ()), ("scales", scales, ()), ("plain", plain, ()),
]


def coverage(a, cut=0.4):
    """Alpha factor per mip level 1 to 4 that keeps the share of visible pixels: far leaves neither vanish nor clot."""
    want, out, m = float((a > cut).mean()), [], a
    if want > 0.97:
        return [1, 1, 1, 1]
    for _ in range(4):
        m = m.reshape(m.shape[0] // 2, 2, m.shape[1] // 2, 2).mean((1, 3))
        ks = np.geomspace(0.42, 4, 120)
        got = np.array([(m * k > cut).mean() for k in ks])
        out.append(round(float(ks[int(np.argmin(np.abs(got - want)))]), 3))
    return out


def run(job):
    name, fn, args = job
    return name, fn(*args)


def recount():
    """python art/leaves.py --cover : only refresh the coverage factors from the written sheet."""
    path = ROOT / "src/realism/plants-layers.json"
    info, alp = json.loads(path.read_text(encoding="utf-8")), np.asarray(Image.open(OUT / "leaf-a.webp").convert("L"), np.float32) / 255
    info["cover"] = [coverage(alp[i // COLS * T:, i % COLS * T:][:T, :T]) for i in range(len(info["names"]))]
    path.write_text(json.dumps(info), encoding="utf-8")
    print(dict(zip(info["names"], info["cover"])))


def main():
    rows = math.ceil(len(TILES) / COLS)
    col = np.zeros((rows * T, COLS * T, 3), np.uint8)
    alp = np.zeros((rows * T, COLS * T), np.uint8)
    nor = np.full((rows * T, COLS * T, 3), 128, np.uint8)
    info = {"names": [], "cover": [], "mean": []}
    with ProcessPoolExecutor(6) as pool:
        for i, (name, (c, a, n)) in enumerate(pool.map(run, TILES)):
            y, x = i // COLS * T, i % COLS * T
            col[y:y + T, x:x + T] = np.clip(c, 0, 255)
            alp[y:y + T, x:x + T] = np.clip(a * 255, 0, 255)
            nor[y:y + T, x:x + T, :2] = np.clip(n * 0.5 + 0.5, 0, 1) * 255
            lin = (c / 255) ** 2.2
            info["names"].append(name)
            info["cover"].append(coverage(a))
            info["mean"].append([round(float(v), 4) for v in (lin * a[..., None]).sum((0, 1)) / a.sum()])
            print(f"{name:12s} filled {a.mean():.2f} cover {info['cover'][-1]} mean {info['mean'][-1]}")
    Image.fromarray(col).save(OUT / "leaf-c.webp", quality=82, method=6)
    Image.fromarray(alp).save(OUT / "leaf-a.webp", quality=80, method=6)
    Image.fromarray(nor).resize((COLS * T // 2, rows * T // 2), Image.LANCZOS).save(OUT / "leaf-n.webp", quality=80, method=6)
    (ROOT / "src/realism/plants-layers.json").write_text(json.dumps(info), encoding="utf-8")
    for f in ("leaf-c", "leaf-a", "leaf-n"):
        print(f, (OUT / f"{f}.webp").stat().st_size)
    if len(sys.argv) > 1:
        k = alp[..., None] / 255
        Image.fromarray((col * k + np.array([150, 170, 200]) * (1 - k)).astype(np.uint8)).save(sys.argv[1])


if __name__ == "__main__":
    recount() if "--cover" in sys.argv else main()
