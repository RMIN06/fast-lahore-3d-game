"""Courtyard between Blocks B, C, D and E (the CBD): twin tiled paths with a planted strip on both axes, stepped
pool with a three-bowl fountain, marble terraces, lawns, hedges. Positions live in data/details/courtyard.json."""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cbd import *

D = details("courtyard")
S = Site(D["frame"])
LV, PO = D["levels"], D["pool"]
ATLAS = details("cafe")["signs"]

# ---------------------------------------------------------------- ground and paving
grown = [[r[0] - 0.1, r[1] - 0.1, r[2] + 0.1, r[3] + 0.1] for r in PO["rects"]]
S.ground("soil", D["ground"], LV["soil"], grown)
covers = [r for t in D["terraces"].values() for r in t["rects"]]
steps = []
for t in D["terraces"].values():
    f = t["front"]
    far = f["b"] + f["dir"] * f["tread"] * (f["risers"] - 1)
    steps.append([f["a0"], min(f["b"], far), f["a1"], max(f["b"], far)])
S.pave([("zigzag", [m["rect"] for m in D["mouths"]], LV["path"]), ("tile_path", D["tiles"], LV["path"]), ("concrete", D["aprons"], LV["apron"])],
       [*D["beds"], *D["strips"], *D["roadside"]], [*covers, *steps], PO["rects"], D["path"]["edge"], D["path"]["line"])
for r in D["strips"]:
    S.flat("soil", r, LV["path"] - 0.02)

for t in D["terraces"].values():
    S.terrace(t, LV["terrace"], LV["path"])

# Library steps follow the rounded wall.
E = D["terraceE"]
S.shape("terrace", E["outline"], LV["terrace"])
rise = (LV["terrace"] - E["low"]) / E["risers"]
for k in range(E["risers"]):
    a, y = E["edge"] - k * E["tread"], LV["terrace"] - k * rise
    if k:
        S.flat("terrace", (a, E["b0"], a + E["tread"], E["b1"]), y)
        S.walk((a, E["b0"], a + E["tread"], E["b1"]), y)
    add("terrace", [(a, -E["b0"], y), (a, -E["b1"], y), (a, -E["b1"], y - rise), (a, -E["b0"], y - rise)], [(0, 1, 2, 3)], S.m,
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

# ---------------------------------------------------------------- lawns and plants
for r in D["lawns"]:
    S.lawn(r)
for r in D["bare"]:
    S.bare(*r)
S.plants(D["planting"])

merge_plain()
finish("courtyard", S.out)
