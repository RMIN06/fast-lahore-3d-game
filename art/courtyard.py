"""Courtyard between Blocks B, C, D and E (the CBD): twin slab paths with a planted strip on both axes, stepped
pool with a three-bowl fountain, marble terraces, lawns, hedges, and the big tree with the prayer strip under it.
Positions live in data/details/courtyard.json."""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cbd import *

D = details("courtyard")


class Court(Site):
    """Remembers where the slab paths are, so that single slabs can be laid on them."""

    slabs = []

    def flat(self, mat, r, y, uv=None):
        if mat == "tile_path":
            self.slabs.append((r, y))
        super().flat(mat, r, y, uv)


S = Court(D["frame"])
LV, PO = D["levels"], D["pool"]
LOW = D["low"]  # the garden is built level with the floors round it and lowered at the end of this script
CUTS = [(min(p[0], q[0]), min(p[1], q[1]), max(p[0], q[0]), max(p[1], q[1])) for p, q in zip(LOW["outline"], LOW["outline"][1:] + LOW["outline"][:1])]
ATLAS = details("cafe")["signs"]

# ---------------------------------------------------------------- ground and paving
grown = [[r[0] - 0.1, r[1] - 0.1, r[2] + 0.1, r[3] + 0.1] for r in PO["rects"]]
S.ground("soil", D["ground"], LV["soil"], grown, CUTS)
covers = [r for t in D["terraces"].values() for r in t["rects"]]
steps = []
for t in D["terraces"].values():
    f = t["front"]
    far = f["b"] + f["dir"] * f["tread"] * (f["risers"] - 1)
    steps.append([f["a0"], min(f["b"], far), f["a1"], max(f["b"], far)])
S.pave([("zigzag", [m["rect"] for m in D["mouths"]], LV["path"]), ("tile_path", D["tiles"], LV["path"]), ("terrace", D["landings"]["rects"], LV["apron"]),
        ("concrete", D["aprons"], LV["apron"])],
       [*D["beds"], *D["strips"], *D["roadside"]], [*covers, *steps], PO["rects"], D["path"]["edge"], D["path"]["line"], CUTS)
for r in D["strips"]:
    S.flat("soil", r, LV["path"] - 0.02)
for r in D["dusty"]["rects"]:  # a worn patch without its ragged rim: every corner is its centre
    S.flat("bare", r, LV["soil"] + 0.015, lambda a, b: (0.0, 0.0))


def cut(pts, r):
    """Part of a convex polygon inside the rectangle r."""
    for k, limit, side in ((0, r[0], 1), (0, r[2], -1), (1, r[1], 1), (1, r[3], -1)):
        out = []
        for p, q in zip(pts, pts[1:] + pts[:1]):
            dp, dq = (p[k] - limit) * side, (q[k] - limit) * side
            if dp >= 0:
                out.append(p)
            if dp * dq < 0:
                t = dp / (dp - dq)
                out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
        pts = out
        if len(pts) < 3:
            return []
    return pts


def weather_slabs(rects, spec):
    """Single slabs gone grey: thin concrete tops on the lattice that the shader of `tile_path` draws."""
    merged = []
    for r, y in sorted(rects, key=lambda q: (q[0][0], q[0][2], q[0][1])):
        last = merged[-1][0] if merged else None
        if last and abs(last[0] - r[0]) < 1e-6 and abs(last[2] - r[2]) < 1e-6 and abs(last[3] - r[1]) < 1e-6:
            merged[-1] = ((*last[:3], r[3]), y)
        else:
            merged.append((r, y))
    k = 0.86 / 2.4 * 5  # slabs per metre along a - b and a + b (uv scale in cbd.py, five slabs per tile)
    e = spec["joint"] / 2 * k * math.sqrt(2)
    for r, y in merged:
        ps = [(a - b) * k for a in (r[0], r[2]) for b in (r[1], r[3])]
        qs = [(a + b) * k for a in (r[0], r[2]) for b in (r[1], r[3])]
        for i in range(math.floor(min(ps)), math.ceil(max(ps))):
            for j in range(math.floor(min(qs)), math.ceil(max(qs))):
                own = random.Random(i * 7919 + j * 104729)
                damp = math.sin(i * 0.53 + 1.3) + math.sin(j * 0.47 + i * 0.19) + math.sin((i + j) * 0.31 + 4)
                if damp < 0.5 or own.random() > spec["grey"]:
                    continue
                c = [(i + e, j + e), (i + 1 - e, j + e), (i + 1 - e, j + 1 - e), (i + e, j + 1 - e)]
                pts = cut([((p + q) / 2 / k, (q - p) / 2 / k) for p, q in c], r)
                area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))
                if abs(area) < 2e-3:
                    continue
                # Every slab shows its own piece of the concrete, clear of the casting joints at whole tiles.
                a0, b0 = (i + j) / 2 / k, (j - i - 1) / 2 / k
                u, w = (3 * (0.1 + 0.15 * own.randrange(5)) for _ in range(2))
                pts = pts[::-1] if area > 0 else pts
                add("concrete", [(a, -b, y + 0.004) for a, b in pts], [tuple(range(len(pts)))], S.m, [(u + a - a0, w + b - b0) for a, b in pts])


weather_slabs(S.slabs, D["slabs"])

# Library steps follow the rounded wall.
E = D["terraceE"]
S.shape("terrace", E["outline"], LV["terrace"])
rise = (LV["terrace"] - E["low"]) / E["risers"]
for k in range(E["risers"]):
    a, y = E["edge"] - k * E["tread"], LV["terrace"] - k * rise
    if k:
        S.flat("terrace", (a, E["b0"], a + E["tread"], E["b1"]), y)
        S.walk((a, E["b0"], a + E["tread"], E["b1"]), y)
    add("terrace", [(a, -E["b0"], y), (a, -E["b1"], y), (a, -E["b1"], y - rise), (a, -E["b0"], y - rise)], [(3, 2, 1, 0)], S.m,
        [(E["b0"], y * 3), (E["b1"], y * 3), (E["b1"], (y - rise) * 3), (E["b0"], (y - rise) * 3)])
for b, flip in ((E["b0"], 1), (E["b1"], -1)):
    for k in range(E["risers"]):
        a0 = E["edge"] - k * E["tread"]
        a1, y = (E["outline"][1][0] if flip > 0 else E["outline"][-2][0]) if k == 0 else a0 + E["tread"], LV["terrace"] - k * rise
        f = (0, 1, 2, 3) if flip > 0 else (3, 2, 1, 0)
        add("terrace", [(a1, -b, y), (a0, -b, y), (a0, -b, 0), (a1, -b, 0)], [f], S.m, [(a1, y), (a0, y), (a0, 0), (a1, 0)])
S.line("stone_dark", [(E["edge"] + 0.3, E["b0"] + 0.25), (E["edge"] + 0.3, E["b1"] - 0.25)], 0.07, LV["terrace"] + 0.004)
for q in E["walk"]:
    S.out["walk"].append({"polygon": [S.p(*p) for p in q], "y": LV["terrace"]})


# Low brick kerb walls at the path mouths, topped with standing bricks.
for kerb in D["kerbs"]:
    pts = [Vector(p) for p in kerb["line"]]
    for p, q in zip(pts, pts[1:]):
        d = q - p
        length = d.length + 0.3
        yaw = math.atan2(-d.y, d.x)
        c = (p + q) / 2
        m = S.at(c.x, c.y, 0, yaw)
        box("brick", (length, 0.3, kerb["h"] - 0.06), (0, 0, (kerb["h"] - 0.06) / 2), m)
        z0, z1, w = kerb["h"] - 0.06, kerb["h"], 0.17
        x = length / 2 + 0.02
        v = [(-x, -w, z1), (x, -w, z1), (x, w, z1), (-x, w, z1), (-x, -w, z0), (x, -w, z0), (x, w, z0), (-x, w, z0)]
        add("edging", v[:4], [(0, 1, 2, 3)], m, [(0, -x), (0, x), (1, x), (1, -x)])
        for i, j in ((0, 1), (1, 2), (2, 3), (3, 0)):
            e = [v[i + 4], v[j + 4], v[j], v[i]]
            add("edging", e, [(0, 1, 2, 3)], m, [(0.2 if k < 2 else 0.8, p[0] + p[1]) for k, p in enumerate(e)])
        S.solid(c.x, c.y, length, 0.34, kerb["h"], yaw)

# ---------------------------------------------------------------- pool and fountain
out = [tuple(p) for p in PO["outline"]]
S.shape("pool_floor", out, PO["floor"])
for p, q in zip(out, out[1:] + out[:1]):
    add("blue", [(p[0], -p[1], -0.03), (q[0], -q[1], -0.03), (q[0], -q[1], PO["floor"]), (p[0], -p[1], PO["floor"])], [(3, 2, 1, 0)], S.m)
S.out["pools"].append({"polygon": [S.p(*p) for p in out], "y": PO["water"], "jets": [[*S.p(a, b), h] for a, b, h in PO["jets"]]})
for r in PO["rects"]:
    S.solid((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, r[2] - r[0], r[3] - r[1], 0.9)


def bowl(z, r, stem, depth):
    """One gadrooned bowl on its stem: (radius, height) from the stem below to the inside of the dish."""
    return [(stem, z - depth - 0.1), (stem * 0.8, z - depth - 0.03), (stem * 1.5, z - depth), (r * 0.55, z - depth * 0.72), (r * 0.86, z - depth * 0.34),
            (r * 0.95, z - 0.05), (r, z - 0.035), (r, z), (r * 0.93, z), (r * 0.88, z - 0.03), (r * 0.5, z - depth * 0.45), (stem, z - depth * 0.5)]


centre = S.at(0, 0)
prof = [(0.36, PO["floor"]), (0.36, -0.3), (0.3, -0.27), (0.2, -0.22), (0.15, -0.1), (0.13, 0.03)]
prof += bowl(0.33, 0.47, 0.13, 0.17) + [(0.09, 0.3), (0.12, 0.36), (0.075, 0.44)]
prof += bowl(0.67, 0.335, 0.09, 0.13) + [(0.065, 0.66), (0.085, 0.71), (0.055, 0.78)]
prof += bowl(0.98, 0.2, 0.065, 0.1) + [(0.045, 0.98), (0.07, 1.04), (0.085, 1.1), (0.06, 1.16), (0.03, 1.2), (0.045, 1.24), (0.02, 1.29), (0, 1.32)]
lathe("stone_dark", prof, 22, centre)
for z, r in ((0.315, 0.43), (0.655, 0.3), (0.965, 0.175)):  # water standing in the bowls
    S.shape("glass", [(r * math.cos(math.tau * i / 16), r * math.sin(math.tau * i / 16)) for i in range(16)], z)
for z, r, n in ((0.24, 0.43, 14), (0.6, 0.31, 12)):  # gadroons under the rims
    for i in range(n):
        t = math.tau * i / n
        pipe("stone_dark", [((r * k) * math.cos(t), (r * k) * math.sin(t), z + dz) for k, dz in ((0.62, -0.055), (0.88, -0.005), (1.03, 0.05))], [0.03, 0.038, 0.02], 4, centre)

# ---------------------------------------------------------------- furniture
for a, b in D["lamps"]:
    S.lamp(a, b, math.pi / 2 if b == 0 else 0.0, LV["path"] - 0.02)
for b in D["benches"]:
    S.bench(*b["at"], b["yaw"], b.get("base", 0.03))

a, b, w = D["stoneBench"]
m = S.at(a, b, 0.05, math.pi / 2)
box("terrace", (w, 0.42, 0.07), (0, 0, 0.44), m)
for s in (-1, 1):
    box("cement", (0.12, 0.34, 0.41), (s * w * 0.36, 0, 0.2), m)
S.solid(a, b, w, 0.42, 0.5, math.pi / 2)


def urn(a, b):
    """Grey marble urn with spiral flutes."""
    m, n, v, f = S.at(a, b, LV["terrace"]), 20, [], []
    box("cement", (0.42, 0.42, 0.1), (0, 0, 0.05), m)
    rows = [(0.17, 0.1, 0), (0.17, 0.13, 0), (0.09, 0.19, 0), (0.075, 0.25, 0), (0.12, 0.3, 0)]
    rows += [(0.12 + 0.17 * math.sin(math.pi / 2 * i / 7) ** 0.8, 0.31 + 0.42 * i / 7, 1) for i in range(1, 8)]
    rows += [(0.27, 0.77, 0), (0.33, 0.8, 0), (0.335, 0.83, 0), (0.29, 0.83, 0), (0.27, 0.76, 0), (0, 0.76, 0)]
    for r, z, flute in rows:
        for i in range(n * 2):
            t = math.tau * (i / (n * 2) + (z * 0.28 if flute else 0.0))
            q = r * (1 - 0.07 * (i % 2) * flute)
            v.append((q * math.cos(t), q * math.sin(t), z))
    k = n * 2
    for j in range(len(rows) - 1):
        f += [(j * k + i, j * k + (i + 1) % k, (j + 1) * k + (i + 1) % k, (j + 1) * k + i) for i in range(k)]
    add("cement", v, f, m)
    S.plant("ladypalm", a, b, 0.62, y=LV["terrace"] + 0.74)
    S.solid(a, b, 0.6, 0.6, 1.0, y=LV["terrace"])


for a, b in D["urns"]:
    urn(a, b)
for a, b in D["pots"]:
    S.plant("pot", a, b, y=LV["terrace"])
    S.solid(a, b, 0.5, 0.5, 0.6, y=LV["terrace"])
for a, b in D["boxes"]:  # little brick valve boxes at the corners of the beds
    box("brick_dark", (0.27, 0.27, 0.26), (0, 0, 0.15), S.at(a, b, 0, 0.1))
    box("cement", (0.31, 0.31, 0.035), (0, 0, 0.297), S.at(a, b, 0, 0.1))

# Direction board by the library door: grey panels between two dark posts.
b = D["board"]
m = S.at(*b["at"], 0, b["yaw"])
for s in (-0.5, 0.5):
    box("stone_dark", (0.07, 0.09, 2.35), (s, 0, 1.175), m)
box("stone_dark", (1.0, 0.05, 1.86), (0, 0.01, 1.38), m)
sign(S, "directions", 0.93, 1.8, m @ Matrix.Translation((0, -0.022, 1.38)), ATLAS)
S.solid(*b["at"], 1.1, 0.2, 2.3, b["yaw"])

# Gardener's wheelbarrow on the lawn.
b = D["barrow"]
m = S.at(*b["at"], 0.17, b["yaw"])
v = [(-0.42, -0.24, 0.32), (0.3, -0.2, 0.3), (0.3, 0.2, 0.3), (-0.42, 0.24, 0.32), (-0.52, -0.34, 0.58), (0.52, -0.3, 0.6), (0.52, 0.3, 0.6), (-0.52, 0.34, 0.58)]
f = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (3, 2, 1, 0)]
add("bench", v, f, m)
add("rust", [(x * 0.97, y * 0.97, z + 0.012) for x, y, z in v], [q[::-1] for q in f], m)
for s in (-1, 1):
    pipe("metal", [(0.66, s * 0.05, 0.19), (0.2, s * 0.2, 0.29), (-0.42, s * 0.25, 0.32), (-1.02, s * 0.27, 0.5)], 0.018, 5, m)
    pipe("metal", [(-0.3, s * 0.24, 0.31), (-0.36, s * 0.25, 0.0), (-0.5, s * 0.25, 0.0)], 0.014, 5, m)
wheel = m @ Matrix.Translation((0.66, 0.045, 0.19)) @ Matrix.Rotation(math.pi / 2, 4, "X")
lathe("rubber", [(0.12, 0.0), (0.185, 0.01), (0.19, 0.045), (0.185, 0.08), (0.12, 0.09)], 14, wheel)
lathe("metal", [(0, 0.02), (0.12, 0.02), (0.12, 0.07), (0, 0.07)], 10, wheel)
S.solid(*b["at"], 1.3, 0.7, 0.7, b["yaw"], 0.17)

# ---------------------------------------------------------------- prayer place under the big tree
P = D["prayerPlace"]
T = P["tree"]
ta, tb = T["at"]


def smooth_path(pts, steps=3):
    """Catmull-Rom curve through (x, y, z, radius) points."""
    p = [Vector(q) for q in (pts[0], *pts, pts[-1])]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(steps):
            t = i / steps
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-1]]


def branch(pts, n, m):
    """Bark tube through (x, y, z, radius) points, the grain running along it."""
    v, uv, along, side = [], [], 0.0, None
    turns = max(1, round(math.tau * pts[0][3] / 1.2))
    for i, q in enumerate(pts):
        c = q.to_3d()
        d = (pts[min(i + 1, len(pts) - 1)].to_3d() - pts[max(i - 1, 0)].to_3d()).normalized()
        side = side or d.orthogonal()
        side = (side - d * side.dot(d)).normalized()
        up = d.cross(side)
        along += (c - pts[i - 1].to_3d()).length if i else 0
        for j in range(n + 1):
            t = math.tau * j / n
            v.append(c + (side * math.cos(t) + up * math.sin(t)) * q[3])
            uv.append((j / n * turns * 1.2, along))
    k = n + 1
    add("bark", v, [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(len(pts) - 1) for j in range(n)], m, uv)


m = S.at(ta, tb, LV["soil"])
grow = random.Random(11)
# Short thick trunk: roots spread at the foot, a swelling where the limbs part.
prof = [(1.75, -0.06), (1.28, 0.12), (1.06, 0.4), (0.96, 0.85), (0.95, 1.3), (1.02, 1.75), (0.98, 2.15), (0.72, 2.6), (0.42, 3.3), (0.2, 4.2)]
v, uv, n = [], [], 22
for r, z in prof:
    for j in range(n + 1):
        t = math.tau * j / n
        lobes = 1 + (0.17 * math.cos(5 * t + 0.6) + 0.08 * math.cos(3 * t + 2)) * max(0.35, 1 - z / 1.1)
        v.append((r * T["trunk"] * lobes * math.cos(t), r * T["trunk"] * lobes * math.sin(t), z))
        uv.append((j / n * 3.6, z))
add("bark", v, [(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for i in range(len(prof) - 1) for j in range(n)], m, uv)
crown = T["crown"][0]


def inside(p):
    """False where a branch reaches the outer leaves (mango in plants-kinds.ts: middle 4.9 up, radii 4.7 and 3.7)."""
    s = crown["s"]
    level = (p.z - 4.9 * s - crown["y"]) / (3.7 * s)
    return math.hypot(p.x, p.y) < 0.72 * 4.7 * s * math.sqrt(max(0.4, 1 - level * level))


for deg, length, height in T["limbs"]:  # low limbs, almost level, with smaller branches climbing into the leaves
    t = math.radians(deg)
    out, across = Vector((math.cos(t), math.sin(t), 0)), Vector((-math.sin(t), math.cos(t), 0))
    r0 = 0.2 + 0.018 * length
    bend = [grow.uniform(-0.35, 0.35) for _ in range(4)]
    spine = [(0.1, 1.45, r0 * 1.25), (0.75, 1.95, r0 * 1.12), (0.3 * length, height, r0), (0.55 * length, height + 0.12, r0 * 0.74), (0.74 * length, height + 0.45, r0 * 0.44), (0.86 * length, height + 0.8, 0.03)]
    pts = [(*(out * d + across * (bend[max(0, i - 2)] if i > 1 else 0) + Vector((0, 0, z))), r) for i, (d, z, r) in enumerate(spine)]
    path = smooth_path(pts)
    branch(path, 9, m)
    for k, share in enumerate((0.42, 0.58, 0.74)):
        q = path[round(share * (len(path) - 1))]
        s = (1 if (k + int(deg)) % 2 else -1) * grow.uniform(0.5, 1.0)
        d = (out * 0.8 + across * s + Vector((0, 0, grow.uniform(0.7, 1.3)))).normalized()
        l = grow.uniform(1.9, 2.9) * (0.6 if k == 2 else 1)
        p0 = q.to_3d()
        while l > 1.2 and not inside(p0 + d * l):  # the tip stays behind the leaves instead of showing as a loose stick
            l *= 0.95
        if l <= 1.2:
            continue
        twig = [(*(p0 + d * l * x + Vector((0, 0, -0.25 * l * x * (1 - x)))), q[3] * 0.62 * (1 - 0.85 * x)) for x in (0, 0.35, 0.7, 1)]
        branch(smooth_path(twig, 2), 5, m)
    if deg == P.get("light", {}).get("limb"):  # small bulb in a dark cap under this limb
        q = path[9]
        hook = m @ Matrix.Translation(q.to_3d() - Vector((0, 0, q[3])))
        lathe("iron", [(0.012, 0.04), (0.012, -0.1), (0.05, -0.12), (0.1, -0.17), (0.105, -0.2), (0.07, -0.2)], 10, hook)
        lathe("lamp", [(0.068, -0.2), (0.075, -0.24), (0.055, -0.29), (0, -0.31)], 10, hook)
        w = hook @ Vector((0, 0, -0.25))
        S.out["lamps"].append([round(w.x, 2), round(w.z, 2), round(-w.y, 2)])
for c in T["crown"]:
    S.plant(c["kind"], ta + c["off"][0], tb + c["off"][1], c["s"], c["r"], c["y"])
S.solid(ta, tb, T["solid"], T["solid"], 2.4)

# Paved strip with long mats; the head of each mat points to `faces` (compass degrees).
R = P["strip"]
turn = -math.radians(R["faces"]) - S.r
m = S.at(*R["at"], 0, turn)
L, W, top = R["size"][0], R["size"][1], LV["apron"]
c = [(-L / 2, -W / 2), (L / 2, -W / 2), (L / 2, W / 2), (-L / 2, W / 2)]
add("concrete", [(x, y, top) for x, y in c], [(0, 1, 2, 3)], m, [(x + 6.4, y + 1.5) for x, y in c])
for p, q in zip(c, c[1:] + c[:1]):
    add("concrete", [(*p, top), (*p, 0), (*q, 0), (*q, top)], [(0, 1, 2, 3)], m, [(0.3, 0.5), (0.3, 0.6), (0.6, 0.6), (0.6, 0.5)])


def patch_of(mat, pts, z, m):
    add(mat, [(x, y, z) for x, y in pts], [tuple(range(len(pts)))], m)


for q in P["mats"]:
    depth, z = P["matDepth"], top + 0.012
    x0, x1 = q["from"], q["from"] + q["places"] * P["place"]
    mm = m @ Matrix.Translation(((x0 + x1) / 2, W / 2 - 0.12 - depth / 2, 0)) @ Matrix.Rotation(q.get("skew", 0), 4, "Z")
    hx, hy = (x1 - x0) / 2, depth / 2
    box(q["edge"], (hx * 2, depth, 0.012), (0, 0, z - 0.006), mm)
    ring4 = lambda dx, dy: [(-hx + dx, -hy + dy), (hx - dx, -hy + dy), (hx - dx, hy - dy), (-hx + dx, hy - dy)]
    patch_of(q["field"], ring4(0.05, 0.05), z + 0.002, mm)
    for i in range(q["places"]):  # one plain pointed niche per person
        cx, s = -hx + (i + 0.5) * P["place"], P["place"] / 2 - 0.05
        arch4 = [(-s, -hy + 0.1), (s, -hy + 0.1), (s, hy - 0.38), (s * 0.55, hy - 0.22), (0, hy - 0.1), (-s * 0.55, hy - 0.22), (-s, hy - 0.38)]
        patch_of(q["line"], [(cx + x, y) for x, y in arch4], z + 0.004, mm)
        patch_of(q["field"], [(cx + x * 0.86, -0.02 + y * 0.93) for x, y in arch4], z + 0.006, mm)

# Dry leaves on the bare earth, thickest near the trunk.
E = P["earth"]
back = Matrix.Rotation(-turn, 2)
for i in range(E["leaves"]):
    t, d = grow.uniform(0, math.tau), 1.0 + (E["radius"] - 1.0) * grow.random() ** 0.8
    a, b = ta + d * math.cos(t), tb + d * math.sin(t)
    if not (E["within"][0] < a < E["within"][2] and E["within"][1] < b < E["within"][3]):
        continue
    x, y = back @ Vector((a - R["at"][0], R["at"][1] - b))
    if abs(x) < L / 2 + 0.05 and abs(y) < W / 2 + 0.05 and i % 5:
        continue  # the strip is swept
    z = (top + 0.02 if abs(x) < L / 2 and abs(y) < W / 2 else LV["soil"]) + 0.008
    l, w, up = grow.uniform(0.045, 0.08), grow.uniform(0.02, 0.034), grow.uniform(0.006, 0.025)
    f = [(0, 1, 2), (0, 2, 3)]
    add(("leaf_tan", "leaf_brown", "leaf_olive", "leaf_tan")[i % 4], [(-l, 0, 0), (0, -w, up), (l, 0, 0.002), (0, w, up)], f, S.at(a, b, z, grow.uniform(0, 6.28)))

# ---------------------------------------------------------------- lawns and plants
for r in D["lawns"]:
    S.lawn(r)


def lawn_shape(pts, y=0.17, rim=0.3):
    """Lawn with a free, rounded outline (same turning sense as `Site.lawn`: a towards b) and a sloping rim."""
    loop = [Vector(q) for q in pts]
    pts = []
    for i, b in enumerate(loop):  # two pieces of a smooth curve per corner
        a, c, d = loop[i - 1], loop[(i + 1) % len(loop)], loop[(i + 2) % len(loop)]
        pts += [tuple(b), tuple((9 * (b + c) - a - d) / 16)]
    n, v = len(pts), []
    p = [Vector(q) for q in pts]
    for i, q in enumerate(p):
        d0, d1 = (q - p[i - 1]).normalized(), (p[(i + 1) % n] - q).normalized()
        a, b = Vector((-d0.y, d0.x)), Vector((-d1.y, d1.x))
        mit = (a + b).normalized()
        v.append(q + mit * rim / max(0.5, mit.dot(a)))
    top = [(q.x, -q.y, y) for q in v] + [(q.x, -q.y, 0.0) for q in p]
    add("grass", top, [tuple(range(n))[::-1]] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], S.m, [(q[0], q[1]) for q in top])
    S.out["lawns"].append([S.p(*q) for q in pts])


for pts in D["lawnShapes"]:
    lawn_shape(pts)
for r in D["bare"]:
    S.bare(*r)
S.plants(D["planting"])
# A tree or pot takes the list place of one flower of a dense row (`row`, `nth`): number and order of the plants stay,
# so every other plant keeps its size, turn and shade in the browser.
for e in D["planting"]["swaps"]["list"]:
    S.plant(e["kind"], *e["at"], e["s"], e["r"], e.get("y", 0.0))
    tree = S.out["plants"].pop()
    if "c" in e:
        tree["c"] = e["c"]
    S.out["plants"][S.rows[e["row"]] + e["nth"]] = tree
    if "solid" in e:
        S.solid(*e["at"], *e["solid"], y=e.get("y", 0.0))
for h in D["planting"]["curves"]:  # clipped hedges that follow a bend
    for p, q in zip(h["line"], h["line"][1:]):
        S.hedge(h["kind"], p, q, h["s"], h=h.get("h", 0.9))
for b in D["planting"]["roundBeds"]:  # low clipped ring round a palm
    (a, c), r, n = b["at"], b["radius"], b["pieces"]
    for i in range(n):
        t = math.tau * i / n
        S.plant(b["ring"], a + r * math.cos(t), c + r * math.sin(t), b["s"], -t + math.pi / 2, 0.02)
    for i, q in enumerate(b["inside"]):
        t = math.tau * i / len(b["inside"]) + 0.5
        S.plant(q, a + r * 0.6 * math.cos(t), c + r * 0.6 * math.sin(t), b["fill"], y=0.03)
    S.plant(b["middle"], a, c, b["middleSize"])
    S.solid(a, c, r * 1.8, r * 1.8, 0.6)

# ---------------------------------------------------------------- the garden lies lower than the floors round it
S.sink(LOW["outline"], LOW["depth"])
foot, floor = LV["path"] - LOW["depth"], -LOW["depth"]
for t in D["terraces"].values():
    S.terrace(t, LV["terrace"], foot, floor)
for f in LOW["flights"]:
    S.flight(f["from"], f["to"], f["down"], LV["apron"] + 0.004, foot, f["risers"], f["tread"], floor)
ring = LOW["outline"]
turned = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(ring, ring[1:] + ring[:1])) < 0
for p, q in zip(ring, ring[1:] + ring[:1]):  # low brick wall that holds the higher ground, seen from the garden
    a, b = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
    if any(r[0] <= a <= r[2] and r[1] <= b <= r[3] for t in D["terraces"].values() for r in t["walk"]):
        continue  # the terraces have marble sides of their own
    add("brick", [(a, -b, h) for (a, b), h in ((p, floor), (q, floor), (q, LV["path"]), (p, LV["path"]))], [(3, 2, 1, 0) if turned else (0, 1, 2, 3)], S.m)
for a0, b0, a1, b1 in LOW["caps"]["rects"]:
    box("brick", (a1 - a0, b1 - b0, LOW["caps"]["h"]), (0, 0, LOW["caps"]["h"] / 2), S.at((a0 + a1) / 2, (b0 + b1) / 2))


def slope(r, high, low, floor):
    """Paved ramp, up towards the larger b. Walking uses flat strips of it, brick walls close its sides."""
    a0, b0, a1, b1 = r
    add("zigzag", [(a0, -b0, low), (a0, -b1, high), (a1, -b1, high), (a1, -b0, low)], [(0, 1, 2, 3)], S.m, [(a0, -b0), (a0, -b1), (a1, -b1), (a1, -b0)])
    for a, f in ((a0, (3, 2, 1, 0)), (a1, (0, 1, 2, 3))):
        add("brick", [(a, -b0, low), (a, -b1, high), (a, -b1, floor), (a, -b0, floor)], [f], S.m)
    parts = max(1, math.ceil((high - low) / 0.05))
    for i in range(parts):
        S.walk((a0, b0 + (b1 - b0) * i / parts, a1, b0 + (b1 - b0) * (i + 1) / parts), low + (high - low) * (i + 0.5) / parts)


slope(LOW["ramp"]["rect"], LV["path"], foot, floor)

merge_plain()
finish("courtyard", S.out)
