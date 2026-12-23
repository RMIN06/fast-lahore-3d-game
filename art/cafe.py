"""Open cafe with its paved yard, the three badminton courts and the small lawns beside the block signed BLOCK B.
Positions live in data/details/cafe.json."""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cbd import *

D = details("cafe")
S = Site(D["frame"])
LV, ATLAS, WALL = D["levels"], D["signs"], D["wall"]
GY = LV["ground"]
deg = math.radians
GOODS = ["maroon", "blue", "canopy", "cloth", "terracotta", "white", "line_red", "cream"]

# ---------------------------------------------------------------- ground
S.pave([("path", D["paths"]["rects"], LV["path"]), ("band", D["bands"], GY), ("concrete", D["ground"], GY)], D["beds"])
for r in D["beds"]:
    S.flat("soil", r, 0.03)
for r in D["lawns"]:
    S.lawn(r, radius=0.5)
for r in D["bare"]:
    S.bare(*r)

W = Site({"origin": D["frame"]["origin"], "axis": list(S.v)})  # same place, turned: a' = b, b' = -a
W.out = S.out
W.terrace(D["plinth"], LV["terrace"], GY)


def disc(mat, a, b, r, y, n=20):
    S.shape(mat, [(a + r * math.cos(math.tau * i / n), b + r * math.sin(math.tau * i / n)) for i in range(n)], y)


for a, b in D["pits"]:  # round tree pits with a raised brick ring
    n, r0, r1, h = 20, 0.72, 0.95, GY + 0.1
    disc("soil", a, b, r0 + 0.02, GY + 0.05)
    ring_at = lambda r, i: (a + r * math.cos(math.tau * i / n), -(b + r * math.sin(math.tau * i / n)))
    for i in range(n):
        s0, s1 = i * 0.26, (i + 1) * 0.26
        p, q, u, v = ring_at(r0, i), ring_at(r1, i), ring_at(r1, i + 1), ring_at(r0, i + 1)
        add("edging", [(*p, h), (*q, h), (*u, h), (*v, h)], [(3, 2, 1, 0)], S.m, [(0, s0), (1, s0), (1, s1), (0, s1)])
        add("edging", [(*q, h), (*q, GY), (*u, GY), (*u, h)], [(3, 2, 1, 0)], S.m, [(0.2, s0), (0.8, s0), (0.8, s1), (0.2, s1)])
        add("edging", [(*p, h), (*p, GY), (*v, GY), (*v, h)], [(0, 1, 2, 3)], S.m, [(0.2, s0), (0.8, s0), (0.8, s1), (0.2, s1)])  # inner side
    S.solid(a, b, 0.5, 0.5, 2.5)


# ---------------------------------------------------------------- badminton
def court(c):
    w, l = D["courts"]["size"]
    a, b, t, y = c["a"], c["b"], 0.05, GY + 0.014
    S.flat("court_green", (a - w / 2 - 0.05, b - l / 2 - 0.05, a + w / 2 + 0.05, b + l / 2 + 0.05), GY + 0.008)
    lines = [(-w / 2, -l / 2, w / 2, -l / 2 + t), (-w / 2, l / 2 - t, w / 2, l / 2), (-w / 2, -l / 2, -w / 2 + t, l / 2), (w / 2 - t, -l / 2, w / 2, l / 2),
             (-w / 2 + 0.46, -l / 2, -w / 2 + 0.46 + t, l / 2), (w / 2 - 0.46 - t, -l / 2, w / 2 - 0.46, l / 2)]
    for s in (-1, 1):
        lo, hi = sorted((s * 1.98, s * l / 2))
        lines += [(-w / 2, s * 1.98 - t / 2, w / 2, s * 1.98 + t / 2), (-w / 2, s * (l / 2 - 0.76) - t / 2, w / 2, s * (l / 2 - 0.76) + t / 2), (-t / 2, lo, t / 2, hi)]
    for k, (a0, b0, a1, b1) in enumerate(lines):
        # On the red court the side lines and near back line are red, the cross lines white, as on the real one.
        S.flat(c["lines"] if 1 <= k <= 5 else "line", (a + a0, b + b0, a + a1, b + b1), y + (k % 2) * 0.002)
    m = S.at(a, b, GY)
    for s in (-1, 1):  # blue posts on crossed wooden feet
        x = s * (w / 2 + 0.22)
        pipe("blue", [(x, 0, 0.1), (x, 0, 1.58)], 0.026, 7, m)
        for yaw in (0.5, 0.5 + math.pi / 2):
            box("wood", (0.72, 0.11, 0.09), (0, 0, 0.05 if yaw < 1 else 0.12), m @ Matrix.Translation((x, 0, 0)) @ Matrix.Rotation(yaw, 4, "Z"))
        S.solid(a + x, b, 0.5, 0.5, 1.6)
    # Net: one see-through sheet with a green tape and an orange rope below, sagging a little between the posts (set3-25).
    sag = lambda x: 1.53 - 0.03 * (1 - (2 * x / (w + 0.44)) ** 2)
    xs = [(i / 8 - 0.5) * (w + 0.4) for i in range(9)]
    for x0, x1 in zip(xs, xs[1:]):
        q = [(x0, 0, sag(x0) - 0.76), (x1, 0, sag(x1) - 0.76), (x1, 0, sag(x1)), (x0, 0, sag(x0))]
        add("goal_net", q, [(0, 1, 2, 3)], m, [(p[0] * 2, p[2] * 2) for p in q])
        for y, f in ((-0.004, (0, 1, 2, 3)), (0.004, (3, 2, 1, 0))):
            add("net_green", [(x0, y, sag(x0) - 0.035), (x1, y, sag(x1) - 0.035), (x1, y, sag(x1) + 0.035), (x0, y, sag(x0) + 0.035)], [f], m)
            add("net_orange", [(x0, y, sag(x0) - 0.775), (x1, y, sag(x1) - 0.775), (x1, y, sag(x1) - 0.752), (x0, y, sag(x0) - 0.752)], [f], m)


for r in D["courts"]["surround"]:
    S.flat("court_blue", r, GY + 0.003)
for c in D["courts"]["list"]:
    court(c)


# ---------------------------------------------------------------- the single-storey building
def canopy(m, x, z, w, out=1.05, h=0.62):
    """Green quarter-barrel awning on a bent steel frame, as on the cafe side of the yard."""
    n = 7
    prof = [(-out * math.sin(math.pi / 2 * i / n), z + h * math.cos(math.pi / 2 * i / n)) for i in range(n + 1)] + [(-out, z - 0.13)]
    v = [(x + s * w / 2, y, q) for y, q in prof for s in (-1, 1)]
    f = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(prof) - 1)]
    add("canopy", v, f, m)
    add("canopy", [(a, b + 0.012, c - 0.012) for a, b, c in v], [q[::-1] for q in f], m)
    for s in (-1, 1):
        side = [(x + s * w / 2, 0.0, z)] + [(x + s * w / 2, y, q) for y, q in prof[:-1]]
        idx = tuple(range(len(side)))
        add("canopy", side, [idx if s < 0 else idx[::-1]], m)
        add("canopy", [(a - s * 0.012, b, c) for a, b, c in side], [idx[::-1] if s < 0 else idx], m)
        pipe("frame", [(x + s * (w / 2 - 0.03), 0, z - 0.03), (x + s * (w / 2 - 0.03), -out + 0.02, z - 0.03)], 0.014, 5, m)
    ribs = max(2, round(w / 0.8))
    for i in range(1, ribs):  # ribs pressing through the sheet
        cx = x - w / 2 + i * w / ribs
        for (y0, z0), (y1, z1) in zip(prof[:-1], prof[1:]):
            add("canopy", [(cx - 0.02, y0, z0 + 0.012), (cx - 0.02, y1 - 0.012, z1), (cx + 0.02, y1 - 0.012, z1), (cx + 0.02, y0, z0 + 0.012)], [(0, 1, 2, 3)], m)


def ac_unit(m):
    """Outdoor air conditioner on two feet, front to -y."""
    box("white", (0.86, 0.32, 0.64), (0, 0, 0.44), m)
    for s in (-1, 1):
        box("rust", (0.06, 0.42, 0.1), (s * 0.3, 0, 0.06), m)
    front = m @ Matrix.Translation((-0.12, -0.162, 0.44)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    lathe("rubber", [(0.265, 0), (0.265, 0.004), (0, 0.004)], 20, front)
    for r in (0.09, 0.15, 0.21, 0.265):
        lathe("white", [(r + 0.012, 0.004), (r + 0.008, 0.016), (r - 0.008, 0.016), (r - 0.012, 0.004)], 20, front)
    for i in range(4):
        box("white", (0.53, 0.012, 0.012), (0, 0, 0.018), front @ Matrix.Rotation(math.pi * i / 4, 4, "Z"))
    for k in range(5):
        box("metal", (0.012, 0.004, 0.5), (0.2 + k * 0.045, -0.161, 0.44), m)
    pipe("cloth", [(0.44, 0.05, 0.25), (0.56, 0.08, 0.3), (0.58, 0.17, 0.7), (0.58, 0.2, 1.7)], 0.022, 5, m)


def room(m, x, z0, w, h, deep):
    """Shallow lit interior behind an opening: five faces looking out."""
    a, b, y0, y1, zt = x - w / 2, x + w / 2, 0.15, 0.15 + deep, z0 + h
    p = [(a, y0, z0), (b, y0, z0), (b, y0, zt), (a, y0, zt), (a, y1, z0), (b, y1, z0), (b, y1, zt), (a, y1, zt)]
    add("cream", p, [(4, 5, 6, 7), (0, 4, 7, 3), (5, 1, 2, 6)], m)
    add("cement", p, [(0, 1, 5, 4)], m)
    add("white", p, [(7, 6, 2, 3)], m)


def shelves(m, x, z, w, y, rows, gap, seed):
    """Rows of plain coloured packets and jars on boards."""
    r = random.Random(seed)
    for k in range(rows):
        zz = z + k * gap
        box("wood", (w, 0.24, 0.025), (x, y, zz), m)
        at = x - w / 2 + 0.05
        while at < x + w / 2 - 0.12:
            b, h, mat = r.uniform(0.07, 0.19), r.uniform(0.1, gap - 0.09), r.choice(GOODS)
            if r.random() < 0.8:
                box(mat, (b, 0.15, h), (at + b / 2, y - 0.02, zz + 0.013 + h / 2), m)
            at += b + r.uniform(0.01, 0.06)


def counter(m, x, bay, i):
    z, w, h = 1.0, 2.55, 1.32
    room(m, x, z, w, h, 1.5)
    shelves(m, x, z + 0.32, w - 0.3, 1.45, 3, 0.31, i + 3)
    box("lamp", (w * 0.5, 0.06, 0.04), (x, 0.7, z + h - 0.05), m)
    box("terrace", (w + 0.24, 0.62, 0.06), (x, -0.13, z), m)
    box("metal", (w + 0.1, 0.1, 0.16), (x, 0.06, z + h - 0.08), m)  # rolled-up shutter
    # Glass snack case, steel pots and a stack of cups on the slab.
    box("glass", (0.72, 0.36, 0.34), (x - 0.7, -0.06, z + 0.2), m)
    box("white", (0.76, 0.4, 0.03), (x - 0.7, -0.06, z + 0.385), m)
    for k, (dx, r, hh) in enumerate(((0.05, 0.15, 0.24), (0.42, 0.12, 0.2), (0.78, 0.05, 0.22), (0.92, 0.045, 0.17))):
        lathe("metal" if k < 2 else GOODS[(i * 3 + k) % 8], [(r, 0), (r * 1.02, hh * 0.8), (r * 0.94, hh), (0, hh * 1.05)], 12, m @ Matrix.Translation((x + dx, -0.1, z + 0.03)))
    canopy(m, x, 2.5, w + 0.55)
    sign(S, bay["sign"], 2.5, 0.403, m @ Matrix.Translation((x, -0.2, 3.36)), ATLAS)
    box("frame", (2.56, 0.04, 0.46), (x, -0.17, 3.36), m)
    sign(S, bay["menu"], 0.54, 0.732, m @ Matrix.Translation((x + w / 2 + 0.36, -0.185, 1.62)), ATLAS)
    box("frame", (0.58, 0.03, 0.772), (x + w / 2 + 0.36, -0.166, 1.62), m)
    p = m @ Vector((x, -0.6, 2.42))
    S.out["lamps"].append([round(p.x, 2), round(p.z, 2), round(-p.y, 2)])


def door(m, x, bay, i):
    w, h = 1.3, 2.25
    box("glass", (w, 0.03, h), (x, 0.18, h / 2), m)
    for dx in (-w / 2 + 0.04, 0, w / 2 - 0.04):
        box("frame", (0.07, 0.07, h), (x + dx, 0.1, h / 2), m)
    for z in (0.05, h - 0.04):
        box("frame", (w, 0.07, 0.08), (x, 0.1, z), m)
    for side in (-1, 1):  # folding lattice gate
        for k in range(8):
            for s in (-1, 1):
                q = m @ Matrix.Translation((x + side * w / 4, 0.07 + 0.01 * s, 0.22 + k * 0.26)) @ Matrix.Rotation(s * 0.42, 4, "Y")
                box("frame", (w / 2 / math.cos(0.42), 0.01, 0.022), (0, 0, 0), q)
    canopy(m, x, 2.42, w + 0.7)
    box("terrace", (w + 0.7, 0.62, 0.05), (x, -0.42, 0.02), m)
    if bay.get("notice"):
        sign(S, bay["notice"], 0.5, 0.333, m @ Matrix.Translation((x + 1.05, -0.17, 1.6)), ATLAS)
    if bay.get("ac"):
        ac_unit(m @ Matrix.Translation((x + 1.35, -0.42, 0)))
        ac_unit(m @ Matrix.Translation((x + 1.35, -0.42, 0.78)))


def window(m, x, bay, i):
    w, h, z = 1.7, 1.15, 1.05
    box("glass", (w, 0.03, h), (x, 0.17, z + h / 2), m)
    for dx in (-w / 2 + 0.03, -w / 6, w / 6, w / 2 - 0.03):
        box("window", (0.055, 0.06, h), (x + dx, 0.1, z + h / 2), m)
    for q in (0.03, h - 0.03):
        box("window", (w, 0.06, 0.06), (x, 0.1, z + q), m)
    box("terrace", (w + 0.2, 0.3, 0.05), (x, -0.08, z - 0.02), m)
    canopy(m, x, 2.45, w + 0.5)


KINDS = {"counter": (counter, 2.55, 1.0, 1.32), "door": (door, 1.3, 0.0, 2.25), "window": (window, 1.7, 1.05, 1.15)}


def wing(w):
    H, L, n = WALL["height"], w["length"], len(w["bays"])
    bay = L / n
    m = S.at(*w["origin"], GY, deg(w["turn"]))
    top, holes = [(0, 0), (L, 0), (L, H)], []
    for i in reversed(range(n)):  # stepped and pitched parapet
        c = (i + 0.5) * bay
        if w["bays"][i].get("gable"):
            top += [(c + bay * 0.44, H), (c + bay * 0.44, H + 0.22), (c, H + WALL["gable"]), (c - bay * 0.44, H + 0.22), (c - bay * 0.44, H)]
    top += [(0, H)]
    for i, b in enumerate(w["bays"]):
        fn, bw, z, h = KINDS[b["kind"]]
        holes.append(rect((i + 0.5) * bay, z or 0.001, bw, h))
    curve_slab("brick", top, holes, 0.3, m)
    for i, b in enumerate(w["bays"]):
        c = (i + 0.5) * bay
        fn, bw, z, h = KINDS[b["kind"]]
        fn(m, c, b, i + int(w["turn"]))
        box("brick_dark", (bw + 0.34, 0.06, 0.2), (c, -0.17, z + h + 0.1), m)
        # Turquoise line and dark foot between the openings, coping along the top.
        for a0, a1 in ((i * bay + 0.26, c - bw / 2), (c + bw / 2, (i + 1) * bay - 0.26)):
            box("tile_band", (a1 - a0, 0.03, 0.2), ((a0 + a1) / 2, -0.16, WALL["band"]), m)
            box("brick_dark", (a1 - a0, 0.08, 0.42), ((a0 + a1) / 2, -0.17, 0.21), m)
        cop = [(i * bay, H), (c - bay * 0.44, H), (c - bay * 0.44, H + 0.22), (c, H + WALL["gable"]), (c + bay * 0.44, H + 0.22), (c + bay * 0.44, H), ((i + 1) * bay, H)] if b.get("gable") else [(i * bay, H), ((i + 1) * bay, H)]
        for (x0, z0), (x1, z1) in zip(cop, cop[1:]):
            if abs(x1 - x0) < 0.01:
                continue
            d = Vector((x1 - x0, 0, z1 - z0))
            box("brick_dark", (d.length + 0.05, 0.42, 0.09), (0, 0, 0.045), m @ Matrix.Translation(((x0 + x1) / 2, 0, (z0 + z1) / 2)) @ Matrix.Rotation(-math.atan2(d.z, d.x), 4, "Y"))
    for i in range(n + 1):  # double-stepped piers rise above the wall
        x = min(max(i * bay, 0.27), L - 0.27)
        for ww, out in ((0.54, 0.1), (0.32, 0.2)):
            box("brick", (ww, out, H + 0.32), (x, -0.15 - out / 2, (H + 0.32) / 2), m)
            box("tile_band", (ww + 0.012, 0.02, 0.2), (x, -0.155 - out, WALL["band"]), m)
        box("brick_dark", (0.66, 0.62, 0.1), (x, -0.08, H + 0.37), m)
    # Ends, back and flat roof.
    dp = w["depth"]
    for x, s, show in ((0, -1, w["ends"][0]), (L, 1, w["ends"][1])):
        if not show:
            continue
        e = m @ Matrix.Translation((x, 0, 0)) @ Matrix.Rotation(s * math.pi / 2, 4, "Z")
        # Local x runs along the end wall, -y looks out of it.
        lo, hi = (-dp, 0.15) if s < 0 else (-0.15, dp)
        mid, ln = (lo + hi) / 2, hi - lo
        box("brick", (ln, 0.3, H), (mid, 0.15, H / 2), e)
        box("brick_dark", (ln, 0.42, 0.1), (mid, 0.15, H + 0.05), e)
        box("brick_dark", (ln, 0.08, 0.42), (mid, -0.02, 0.21), e)
        box("tile_band", (ln, 0.03, 0.2), (mid, -0.012, WALL["band"]), e)
        for x0 in (lo + 0.3, mid, hi - 0.3):
            for ww, out in ((0.54, 0.1), (0.32, 0.2)):
                box("brick", (ww, out, H + 0.2), (x0, -out / 2, (H + 0.2) / 2), e)
                box("tile_band", (ww + 0.012, 0.02, 0.2), (x0, -out - 0.005, WALL["band"]), e)
    add("brick", [(L, dp, 0), (0, dp, 0), (0, dp, H), (L, dp, H)], [(0, 1, 2, 3)], m)
    add("cement", [(0, 0.1, H - 0.3), (L, 0.1, H - 0.3), (L, dp, H - 0.3), (0, dp, H - 0.3)], [(0, 1, 2, 3)], m)
    c = m @ Vector((L / 2, dp / 2, 0))
    S.out["solids"].append(solid(c.x, -c.y, L, dp + 0.4, H, S.r + deg(w["turn"])))
    return m


wings = {w["id"]: wing(w) for w in D["wings"]}
for x, y in D["tanks"]:  # plastic water tanks on the roof of the counters
    lathe("blue", [(0.55, 0), (0.58, 0.1), (0.58, 0.3), (0.55, 0.33), (0.58, 0.37), (0.58, 0.95), (0.5, 1.15), (0.2, 1.24), (0.2, 1.3), (0, 1.3)], 16, wings["counters"] @ Matrix.Translation((x, y, WALL["height"] - 0.3)))


# ---------------------------------------------------------------- tables, umbrellas, shelter
def chair(m, mat):
    """Light garden chair: slatted curved back, four splayed legs."""
    box(mat, (0.42, 0.42, 0.03), (0, 0, 0.44), m)
    for sx in (-1, 1):
        pipe(mat, [(sx * 0.18, -0.17, 0.43), (sx * 0.215, -0.23, 0.0)], [0.018, 0.013], 4, m)
        pipe(mat, [(sx * 0.215, 0.27, 0.0), (sx * 0.19, 0.19, 0.44), (sx * 0.19, 0.27, 0.86)], [0.013, 0.018, 0.016], 4, m)
        pipe(mat, [(sx * 0.19, 0.22, 0.64), (sx * 0.225, 0.0, 0.65), (sx * 0.2, -0.18, 0.62), (sx * 0.18, -0.19, 0.44)], 0.014, 4, m)
        box(mat, (0.055, 0.014, 0.42), (0, 0, 0), m @ Matrix.Translation((sx * 0.065, 0.235, 0.66)) @ Matrix.Rotation(-0.19, 4, "X"))
    pipe(mat, [(-0.19, 0.27, 0.86), (-0.09, 0.3, 0.875), (0.09, 0.3, 0.875), (0.19, 0.27, 0.86)], 0.02, 5, m)


def table(a, b, yaw, k):
    m = S.at(a, b, GY, yaw)
    if k % 3 != 1:
        lathe("cement", [(0.27, 0), (0.27, 0.05), (0.09, 0.1), (0.07, 0.35), (0.1, 0.68), (0.24, 0.71)], 12, m)
        lathe("marble", [(0.44, 0.71), (0.46, 0.725), (0.46, 0.745), (0.44, 0.755), (0, 0.755)], 20, m)
    else:
        box("white", (0.86, 0.86, 0.035), (0, 0, 0.735), m)
        box("maroon", (0.9, 0.9, 0.02), (0, 0, 0.712), m)
        for sx in (-1, 1):
            for sy in (-1, 1):
                pipe("metal", [(sx * 0.36, sy * 0.36, 0.7), (sx * 0.4, sy * 0.4, 0)], 0.018, 5, m)
    r = random.Random(k)
    for i in range(4):
        t = math.pi / 2 * i + r.uniform(-0.25, 0.25)
        chair(m @ Matrix.Rotation(t, 4, "Z") @ Matrix.Translation((r.uniform(-0.06, 0.06), r.uniform(0.62, 0.86), 0)) @ Matrix.Rotation(r.uniform(-0.3, 0.3), 4, "Z"), ("white", "maroon", "bench")[k % 3])
    for i in range(r.choice((1, 2, 3))):  # tea cups and a bottle
        q = m @ Matrix.Translation((r.uniform(-0.25, 0.25), r.uniform(-0.25, 0.25), 0.754))
        if i == 2:
            lathe("canopy", [(0.032, 0), (0.034, 0.14), (0.014, 0.19), (0.014, 0.23), (0, 0.235)], 8, q)
        else:
            lathe("white", [(0.07, 0), (0.09, 0.012), (0.03, 0.012), (0.026, 0.02), (0.042, 0.075), (0.036, 0.075), (0, 0.03)], 10, q)
    S.solid(a, b, 1.0, 1.0, 0.8, yaw)


def umbrella(a, b, mat):
    m, n = S.at(a, b, GY, 0.2), 8
    pipe("metal", [(0, 0, 0), (0, 0, 2.75)], 0.022, 7, m)
    rows = [(1.38, 2.08), (1.4, 2.24), (0.75, 2.55), (0.0, 2.74)]
    rim = lambda r, z, i: (r * math.cos(math.tau * i / n), r * math.sin(math.tau * i / n), z)
    for i in range(n):
        for (r0, z0), (r1, z1) in zip(rows, rows[1:]):
            q = [rim(r0, z0, i), rim(r0, z0, i + 1), rim(r1, z1, i + 1), rim(r1, z1, i)][: 3 if r1 == 0 else 4]
            add(mat, q, [tuple(range(len(q)))], m)
            add(mat, [(x * 0.995, y * 0.995, z - 0.012) for x, y, z in q], [tuple(range(len(q)))[::-1]], m)
        pipe("metal", [rim(0.03, 2.2, i), rim(0.72, 2.53, i)], 0.007, 3, m)
    S.solid(a, b, 0.4, 0.4, 2.0)


for k, (a, b, yaw) in enumerate(D["tables"]):
    table(a, b, yaw, k)
for u in D["umbrellas"]:
    umbrella(*u)

sh = D["shelter"]  # six-sided green shelter with benches under it
m, R = S.at(*sh["at"], GY), sh["radius"]
for i in range(6):
    t0, t1 = math.tau * i / 6, math.tau * (i + 1) / 6
    px, py = 0.86 * R * math.cos(t0), 0.86 * R * math.sin(t0)
    pipe("bench", [(px, py, 0), (px, py, 2.5)], 0.045, 8, m)
    a, b = (R * math.cos(t0), R * math.sin(t0)), (R * math.cos(t1), R * math.sin(t1))
    k = 6
    for j in range(k):  # corrugated sheets
        p0, p1 = [(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for f in (j / k, (j + 1) / k)]
        fm = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)
        for q in ([(*p0, 2.42), (*fm, 2.46), (0, 0, 3.3)], [(*fm, 2.46), (*p1, 2.42), (0, 0, 3.3)]):
            add("canopy", q, [(0, 1, 2)], m)
            add("canopy", [(x, y, z - 0.01) for x, y, z in q], [(2, 1, 0)], m)
    q = [(*a, 2.24), (*b, 2.24), (*b, 2.43), (*a, 2.43)]
    add("canopy", q, [(0, 1, 2, 3)], m)
    add("canopy", [(x * 0.99, y * 0.99, z) for x, y, z in q], [(3, 2, 1, 0)], m)
    S.solid(sh["at"][0] + px, sh["at"][1] - py, 0.12, 0.12, 2.4)
lathe("canopy", [(0.12, 3.24), (0.08, 3.36), (0, 3.42)], 8, m)

# ---------------------------------------------------------------- small things
for b in D["benches"]:
    S.bench(*b["at"], deg(b["yaw"]), GY)
for a, b in D["acs"]:
    ac_unit(S.at(a, b, GY, deg(-90)))
    S.solid(a, b, 0.4, 0.95, 0.8)

for p in D["poles"]:
    (a, b), h, (la, lb) = p["at"], p["h"], p["lean"]
    m = S.at(a, b, GY)
    top = (la * h, -lb * h, h)
    pipe("metal", [(0, 0, 0), (la * h * 0.5, -lb * h * 0.5, h * 0.5), top], [0.055, 0.048, 0.036], 8, m)
    lathe("cement", [(0.16, 0), (0.16, 0.06), (0.07, 0.1)], 10, m)
    if p.get("flood"):
        pipe("metal", [(top[0] - 0.55, top[1], h - 0.15), (top[0] + 0.55, top[1], h - 0.15)], 0.022, 6, m)
        for s in (-1, 1):
            q = m @ Matrix.Translation((top[0] + s * 0.42, top[1] - 0.12, h - 0.1)) @ Matrix.Rotation(-0.7, 4, "X")
            box("frame", (0.36, 0.1, 0.27), (0, 0, 0), q)
            box("lamp", (0.3, 0.01, 0.21), (0, -0.055, 0), q)
        for spot in p["lights"]:  # where the beam falls: the shader has round pools only, so they hang lower, over the courts
            w = S.p(*spot)
            S.out["lamps"].append([w[0], 4.4, w[1]])
    S.solid(a, b, 0.3, 0.3, 3.0)


def hang(p, q, sag, n):
    p, q = Vector((p[0], -p[2], p[1])), Vector((q[0], -q[2], q[1]))
    return [p.lerp(q, i / n) - Vector((0, 0, sag * 4 * (i / n) * (1 - i / n))) for i in range(n + 1)]


for s in D["strings"]:  # festoon lights over the yard
    pts = hang(s["from"], s["to"], 0.45, 10)
    pipe("rubber", pts, 0.007, 3, S.m)
    n = round(sum((q - p).length for p, q in zip(pts, pts[1:])) / 0.62)
    for i in range(1, n):
        t = i / n * 10
        k = min(9, int(t))
        c = pts[k].lerp(pts[k + 1], t - k)
        box("frame", (0.03, 0.03, 0.05), (c.x, c.y, c.z - 0.03), S.m)
        v = [(0, 0, -0.045), (0.036, 0, 0), (0, 0.036, 0), (-0.036, 0, 0), (0, -0.036, 0), (0, 0, 0.04)]
        add("lamp", v, [(0, 2, 1), (0, 3, 2), (0, 4, 3), (0, 1, 4), (5, 1, 2), (5, 2, 3), (5, 3, 4), (5, 4, 1)], S.m @ Matrix.Translation((c.x, c.y, c.z - 0.09)))
    mid = S.m @ pts[5]
    S.out["lamps"].append([round(mid.x, 2), round(mid.z - 0.1, 2), round(-mid.y, 2)])
for s in D["cables"]:
    pipe("rubber", hang(s["from"], s["to"], 0.55, 8), 0.011, 3, S.m)

for a, b, yaw in D["bins"]:
    m = S.at(a, b, GY, deg(yaw))
    v = [(sx * w, sy * d, z) for z, w, d in ((0.1, 0.2, 0.2), (0.86, 0.27, 0.29)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    add("blue", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
    prism("blue", [(-0.36, 0.86), (-0.36, 0.9), (-0.1, 0.965), (0.3, 0.94), (0.33, 0.86)], -0.3, 0.3, m)
    for s in (-1, 1):
        lathe("rubber", [(0, 0), (0.1, 0), (0.1, 0.05), (0, 0.05)], 12, m @ Matrix.Translation((s * 0.22 - 0.025, 0.22, 0.1)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    pipe("rubber", [(-0.22, 0.34, 0.85), (0.22, 0.34, 0.85)], 0.016, 5, m)
    S.solid(a, b, 0.62, 0.72, 1.0, deg(yaw))

for k, f in enumerate(D["fridges"]):  # upright drinks coolers with plain bodies
    m = S.at(*f["at"], GY, deg(f["yaw"]))
    hw, dp, H = 0.36, 0.33, 1.95
    v = [(sx * hw, sy * dp, z) for z in (0.06, H) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    add(f["mat"], v, [(1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], m)
    box(f["mat"], (0.72, 0.05, 0.28), (0, -dp, H - 0.14), m)
    box(f["mat"], (0.72, 0.05, 0.22), (0, -dp, 0.17), m)
    add("white", [(-0.33, 0.2, 0.28), (0.33, 0.2, 0.28), (0.33, 0.2, 1.68), (-0.33, 0.2, 1.68), (-0.33, -dp, 0.28), (0.33, -dp, 0.28), (0.33, -dp, 1.68), (-0.33, -dp, 1.68)],
        [(0, 1, 2, 3), (4, 0, 3, 7), (1, 5, 6, 2), (3, 2, 6, 7), (4, 5, 1, 0)], m)
    for s in (-1, 1):
        box("metal", (0.045, 0.03, 1.42), (s * 0.335, -dp - 0.005, 0.98), m)
    for row in range(5):
        z = 0.3 + row * 0.28
        box("metal", (0.64, 0.4, 0.012), (0, -0.05, z), m)
        for i in range(8):
            lathe(GOODS[(row * 2 + k + i // 3) % 8], [(0.03, 0), (0.032, 0.13), (0.012, 0.175), (0.012, 0.21), (0, 0.21)], 5, m @ Matrix.Translation((-0.28 + i * 0.08, -0.16, z + 0.006)))
    S.solid(*f["at"], 0.75, 0.7, 1.95, deg(f["yaw"]))

for b in D["boards"]:  # A-frame menu boards standing in the yard
    m = S.at(*b["at"], GY, deg(b["yaw"]))
    for turn in (0, math.pi):
        q = m @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Translation((0, -0.2, 0.52)) @ Matrix.Rotation(-0.24, 4, "X")
        box("wood", (0.66, 0.03, 1.02), (0, 0.02, 0), q)
        sign(S, b["menu"], 0.6, 0.813, q @ Matrix.Translation((0, 0.0, 0.05)), ATLAS)
    S.solid(*b["at"], 0.7, 0.6, 1.0, deg(b["yaw"]))

S.plants(D["planting"])
merge_plain()
finish("cafe", S.out)
