"""The campus cat: white with ginger patches, lean, short fur. Own work, no outside asset.

    blender -b --factory-startup -P art/cat.py          -> public/world/cat.glb
    SHOT=<file.png> blender -b ... -P art/cat.py        a sheet of preview pictures instead

The body is a soft blend of muscle shapes (a distance field), turned into a mesh, thinned out and
given a drawn picture of its fur. Metres; Blender x = forward, y = left, z = up, so in the game
the cat looks along +x and stands on y 0. `src/realism/cat.ts` moves the bones; only their
places and names matter there. The numbers below are the size of a slim grown street cat.
"""
import bpy, bmesh, math, os, pathlib
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "public/world/cat.glb"
SHOT = os.environ.get("SHOT")
PIXELS = 1024
rng = np.random.default_rng(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- bones: name, parent, start, end, thickness
SIDE = [("L", 1), ("R", -1)]
BONES = [
    ("hips", None, (-0.140, 0, 0.204), (-0.075, 0, 0.206), 0.050),
    ("spine1", "hips", (-0.075, 0, 0.206), (-0.005, 0, 0.202), 0.052),
    ("spine2", "spine1", (-0.005, 0, 0.202), (0.055, 0, 0.198), 0.056),
    ("chest", "spine2", (0.055, 0, 0.198), (0.118, 0, 0.196), 0.054),
    ("neck", "chest", (0.118, 0, 0.212), (0.180, 0, 0.254), 0.036),
    ("head", "neck", (0.184, 0, 0.262), (0.245, 0, 0.268), 0.040),
]
for s, k in SIDE:
    BONES += [
        (f"ear{s}", "head", (0.196, k * 0.022, 0.303), (0.196, k * 0.030, 0.345), 0.014),
        (f"scap{s}", "chest", (0.082, k * 0.030, 0.230), (0.130, k * 0.041, 0.170), 0.022),
        (f"arm{s}", f"scap{s}", (0.130, k * 0.041, 0.170), (0.092, k * 0.043, 0.124), 0.021),
        (f"fore{s}", f"arm{s}", (0.092, k * 0.043, 0.124), (0.106, k * 0.036, 0.036), 0.014),
        (f"paw{s}", f"fore{s}", (0.106, k * 0.036, 0.036), (0.126, k * 0.036, 0.010), 0.013),
        (f"thigh{s}", "hips", (-0.146, k * 0.032, 0.200), (-0.098, k * 0.049, 0.137), 0.034),
        (f"shin{s}", f"thigh{s}", (-0.098, k * 0.049, 0.137), (-0.192, k * 0.038, 0.076), 0.018),
        (f"foot{s}", f"shin{s}", (-0.192, k * 0.038, 0.076), (-0.174, k * 0.037, 0.019), 0.011),
        (f"toe{s}", f"foot{s}", (-0.174, k * 0.037, 0.019), (-0.148, k * 0.037, 0.010), 0.013),
    ]
TAIL_AT, TAIL_LONG, TAIL_BONES = np.array((-0.186, 0, 0.222)), 0.262, 7
TAIL_WAY = np.array((-0.985, 0, -0.174))
for i in range(TAIL_BONES):
    a, b = (TAIL_AT + TAIL_WAY * TAIL_LONG * j / TAIL_BONES for j in (i, i + 1))
    BONES.append((f"tail{i + 1}", f"tail{i}" if i else "hips", tuple(a), tuple(b), 0.013))
NAMES = [b[0] for b in BONES]


# ---------------------------------------------------------------- distance field
def length(v):
    return np.sqrt((v * v).sum(-1))


def ell(p, c, r, turn=0.0, yaw=0.0):
    """Ellipsoid; `turn` tips its nose up (about y), `yaw` turns it to the left (about z)."""
    q = p - np.array(c)
    if yaw:
        c_, s_ = math.cos(yaw), math.sin(yaw)
        q = np.stack((q[..., 0] * c_ + q[..., 1] * s_, -q[..., 0] * s_ + q[..., 1] * c_, q[..., 2]), -1)
    if turn:
        c_, s_ = math.cos(turn), math.sin(turn)
        q = np.stack((q[..., 0] * c_ + q[..., 2] * s_, q[..., 1], -q[..., 0] * s_ + q[..., 2] * c_), -1)
    r = np.array(r)
    k0, k1 = length(q / r), length(q / (r * r))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def cone(p, a, b, ra, rb, flat=1.0):
    """Round bar from a to b; `flat` below 1 makes it thinner from side to side."""
    a, b = np.array(a, float), np.array(b, float)
    ba = b - a
    t = np.clip(((p - a) @ ba) / (ba @ ba), 0, 1)
    q = p - (a + t[..., None] * ba)
    q = np.stack((q[..., 0], q[..., 1] / flat, q[..., 2]), -1)
    return (length(q) - (ra + (rb - ra) * t)) * (flat if flat < 1 else 1)


def join(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k / 4


def cut(a, b, k):
    """a without b, with a soft edge."""
    return -join(-a, b, k)


EYE = (0.2315, 0.0180, 0.2800)
EYE_R = 0.0118


OPEN, OPEN_R = (EYE[0] + 0.0108, EYE[1] + 0.0036, EYE[2]), (0.0085, 0.0086, 0.0052)


def slant(m):
    """The outer corners of the eyes sit higher than the inner ones."""
    return np.stack((m[..., 0], m[..., 1], m[..., 2] - (m[..., 1] - OPEN[1]) * 0.26), -1)


def head(p):
    m = np.stack((p[..., 0], np.abs(p[..., 1]), p[..., 2]), -1)  # both sides are alike
    d = ell(p, (0.206, 0, 0.2780), (0.040, 0.0375, 0.0325))
    d = join(d, ell(m, (0.2120, 0.0195, 0.2660), (0.0230, 0.0210, 0.0195)), 0.014)  # cheeks
    d = join(d, ell(p, (0.196, 0, 0.262), (0.032, 0.029, 0.026)), 0.015)  # throat
    d = join(d, cone(p, (0.222, 0, 0.2935), (0.2570, 0, 0.2690), 0.0135, 0.0068), 0.012)  # brow and bridge of the nose
    d = join(d, ell(p, (0.2400, 0, 0.2610), (0.0210, 0.0165, 0.0125), -0.1), 0.010)  # muzzle
    d = join(d, ell(m, (0.2520, 0.0070, 0.2595), (0.0105, 0.0092, 0.0080)), 0.004)  # whisker pads
    d = join(d, ell(p, (0.2455, 0, 0.2500), (0.0110, 0.0085, 0.0062)), 0.004)  # chin
    d = join(d, ell(p, (0.2612, 0, 0.2668), (0.0036, 0.0050, 0.0033), -0.5), 0.003)  # nose
    d = join(d, ell(m, (0.2270, 0.0185, 0.2905), (0.0130, 0.0110, 0.0060), -0.5, 0.5), 0.008)  # brow bone
    return cut(d, ell(slant(m), OPEN, OPEN_R, 0.0, 0.55), 0.004)  # eye openings


def leg_front(p, k):
    a = cone(p, (0.080, k * 0.031, 0.226), (0.130, k * 0.0395, 0.172), 0.0190, 0.0225, 0.62)
    a = join(a, ell(p, (0.112, k * 0.040, 0.166), (0.030, 0.0165, 0.036), 0.5), 0.02)
    a = join(a, cone(p, (0.128, k * 0.040, 0.168), (0.093, k * 0.042, 0.126), 0.0220, 0.0165, 0.8), 0.015)
    a = join(a, cone(p, (0.092, k * 0.042, 0.124), (0.105, k * 0.0365, 0.040), 0.0158, 0.0092), 0.012)
    a = join(a, ell(p, (0.0975, k * 0.0405, 0.100), (0.0145, 0.0128, 0.030), -0.15), 0.010)
    a = join(a, ell(p, (0.0785, k * 0.042, 0.1255), (0.0085, 0.0085, 0.010)), 0.010)  # point of the elbow
    a = join(a, cone(p, (0.105, k * 0.0365, 0.040), (0.1125, k * 0.0365, 0.017), 0.0096, 0.0100), 0.006)
    return paw(p, a, 0.1190, k * 0.0365)


def paw(p, a, x, y):
    a = join(a, ell(p, (x, y, 0.0110), (0.0165, 0.0140, 0.0108)), 0.006)
    for i, (dx, dy) in enumerate(((0.0085, -0.0102), (0.0135, -0.0036), (0.0135, 0.0036), (0.0085, 0.0102))):
        a = join(a, ell(p, (x + dx, y + dy, 0.0078), (0.0078, 0.0040, 0.0070)), 0.0022)
    return a


def leg_back(p, k):
    a = ell(p, (-0.134, k * 0.0325, 0.180), (0.046, 0.0205, 0.050), 0.75)
    a = join(a, cone(p, (-0.150, k * 0.030, 0.196), (-0.100, k * 0.0455, 0.143), 0.0330, 0.0225, 0.62), 0.02)
    a = join(a, ell(p, (-0.158, k * 0.030, 0.160), (0.024, 0.0165, 0.042), 0.35), 0.022)  # back of the thigh
    a = join(a, cone(p, (-0.101, k * 0.0465, 0.139), (-0.184, k * 0.0385, 0.080), 0.0215, 0.0098, 0.85), 0.016)
    a = join(a, ell(p, (-0.140, k * 0.0425, 0.120), (0.032, 0.0130, 0.017), 0.62), 0.014)  # calf
    a = join(a, cone(p, (-0.194, k * 0.038, 0.080), (-0.183, k * 0.0375, 0.048), 0.0082, 0.0084), 0.008)
    a = join(a, cone(p, (-0.186, k * 0.0375, 0.055), (-0.172, k * 0.037, 0.017), 0.0092, 0.0098), 0.006)
    return paw(p, a, -0.1640, k * 0.037)


def trunk(p):
    d = ell(p, (0.056, 0, 0.1810), (0.092, 0.0475, 0.0610), 0.04)  # ribs
    d = join(d, ell(p, (0.107, 0, 0.1820), (0.043, 0.0365, 0.0490), 0.25), 0.03)  # breast
    d = join(d, ell(p, (-0.035, 0, 0.1810), (0.085, 0.0440, 0.0505), 0.05), 0.03)  # belly
    d = join(d, ell(p, (-0.095, 0, 0.1990), (0.065, 0.0385, 0.0430)), 0.03)
    d = join(d, ell(p, (-0.145, 0, 0.2010), (0.055, 0.0385, 0.0445), -0.15), 0.03)
    d = join(d, cone(p, (0.100, 0, 0.2010), (0.182, 0, 0.2560), 0.0460, 0.0350, 0.92), 0.03)  # neck
    return join(d, cone(p, TAIL_AT + (0.03, 0, 0.0), TAIL_AT - (0.012, 0, 0.002), 0.024, 0.0125), 0.02)


def body(p):
    t = join(trunk(p), head(p), 0.016)
    d = None
    for _, k in SIDE:
        one = join(join(t, leg_front(p, k), 0.016), leg_back(p, k), 0.018)
        d = one if d is None else np.minimum(d, one)
    return d


def slope(f, p, e=0.0006):
    g = np.stack([f(p + np.eye(3)[i] * e) - f(p - np.eye(3)[i] * e) for i in range(3)], -1)
    return g / np.maximum(length(g), 1e-9)[..., None]


# ---------------------------------------------------------------- surface of the field
def surface(f, low, high, h):
    axes = [np.arange(a, b, h) for a, b in zip(low, high)]
    grid = np.empty([len(a) for a in axes], np.float32)
    for i, x in enumerate(axes[0]):
        Y, Z = np.meshgrid(axes[1], axes[2], indexing="ij")
        grid[i] = f(np.stack((np.full_like(Y, x), Y, Z), -1))
    n = np.array(grid.shape) - 1
    total, count = np.zeros((*n, 3)), np.zeros(n)
    corner = lambda o: grid[o[0]:o[0] + n[0], o[1]:o[1] + n[1], o[2]:o[2] + n[2]]
    for ax in range(3):
        for u in (0, 1):
            for v in (0, 1):
                o = [0, 0, 0]
                o[(ax + 1) % 3], o[(ax + 2) % 3] = u, v
                o2 = list(o)
                o2[ax] = 1
                a, b = corner(o), corner(o2)
                hit = (a < 0) != (b < 0)
                t = np.where(hit, a / np.where(hit, a - b, 1), 0)
                at = np.zeros((*n, 3))
                at[...] = o
                at[..., ax] = t
                total += at * hit[..., None]
                count += hit
    cells = count > 0
    index = -np.ones(n, int)
    index[cells] = np.arange(cells.sum())
    where = np.argwhere(cells)
    verts = (where + total[cells] / count[cells][:, None]) * h + np.array([a[0] for a in axes])
    faces = []
    for ax in range(3):
        b1, b2 = (ax + 1) % 3, (ax + 2) % 3
        s1 = [slice(1, n[i]) for i in range(3)]
        s1[ax] = slice(0, n[ax])
        s2 = list(s1)
        s2[ax] = slice(1, n[ax] + 1)
        a, b = grid[tuple(s1)] < 0, grid[tuple(s2)] < 0
        for flip in (False, True):
            e = np.argwhere(a & ~b if not flip else ~a & b)
            e += [0 if i == ax else 1 for i in range(3)]
            d1, d2 = np.eye(3, dtype=int)[b1], np.eye(3, dtype=int)[b2]
            quad = [index[tuple((e - s).T)] for s in (0 * d1, d1, d1 + d2, d2)]
            faces.append(np.stack(quad if not flip else quad[::-1], -1))
    return verts, np.concatenate(faces)


def mesh_of(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


verts, faces = surface(body, (-0.235, -0.072, -0.004), (0.275, 0.072, 0.325), 0.0021)
print("field surface", len(verts), len(faces))
ob = mesh_of("cat", verts, faces)
# Thin out part by part: the face and paws keep far more detail than the flanks.
bpy.context.view_layer.objects.active = ob
face_ = lambda c: (c[:, 0] > 0.188) & (c[:, 2] > 0.236)
paws_ = lambda c: c[:, 2] < 0.024
legs_ = lambda c: (c[:, 2] >= 0.024) & (c[:, 2] < 0.105)
for part, left in ((face_, 1080), (paws_, 420), (legs_, 680), (lambda c: ~(face_(c) | paws_(c) | legs_(c)), 1240)):
    inside = part(np.array([p.co for p in ob.data.vertices]))
    now = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    mine = sum(len(p.vertices) - 2 for p in ob.data.polygons if all(inside[i] for i in p.vertices))
    group = ob.vertex_groups.new(name="keep")  # points outside the group stay as they are
    group.add([int(i) for i in np.nonzero(inside)[0]], 1.0, "REPLACE")
    thin = ob.modifiers.new("thin", "DECIMATE")
    thin.ratio, thin.vertex_group, thin.vertex_group_factor = (now - mine + left) / now, "keep", 1.0
    thin.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="thin")
    ob.vertex_groups.clear()
    print("thinned", mine, "to", left, "total", len(ob.data.polygons))
me = ob.data
v = np.array([p.co for p in me.vertices])
for _ in range(3):  # back onto the exact surface
    v -= (slope(body, v) * body(v)[:, None]) * 0.9
f = np.array([p.vertices[:] for p in me.polygons])
n = slope(body, v)
print("body", len(f))

# ---------------------------------------------------------------- other pieces: lists of (verts, normals, faces, kind)
pieces = [("body", v, n, f)]


def grid_faces(rows, cols, wrap=False, flip=False):
    out = []
    for i in range(rows - 1):
        for j in range(cols if wrap else cols - 1):
            a, b = i * cols + j, i * cols + (j + 1) % cols
            c, d = b + cols, a + cols
            out += [(a, b, c), (a, c, d)] if not flip else [(a, c, b), (a, d, c)]
    return np.array(out)


def smooth_normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], c)
    return n / np.maximum(length(n), 1e-12)[:, None]


# Ears: a cupped leaf, front and back.
for s, k in SIDE:
    rows, cols = 7, 7
    base, up = np.array((0.1960, k * 0.0225, 0.2950)), np.array((-0.05, k * 0.36, 0.93))
    up /= np.linalg.norm(up)
    face = np.array((0.80, k * 0.56, 0.05))  # the way the opening looks
    face -= up * (face @ up)
    face /= np.linalg.norm(face)
    wide = np.cross(up, face)
    for back in (0, 1):
        g = []
        for i in range(rows):
            t = i / (rows - 1)
            w = 0.0215 * (1 - t) ** 0.70 * (1 + 0.40 * t) + 0.0008
            for j in range(cols):
                q = j / (cols - 1) * 2 - 1
                cup = 0.0150 * (1 - t) ** 0.7 * abs(q) ** 1.7 - 0.0060 * (1 - t)
                g.append(base + up * (0.0475 * t - 0.004) + wide * (q * w) + face * (cup - 0.0050 * t * t - back * 0.0017 * (1 - abs(q) ** 4) * (1 - 0.7 * t)))
        g = np.array(g)
        fs = grid_faces(rows, cols, flip=(back == 0))
        nn = smooth_normals(g, fs)
        want = -face if back else face
        if (nn.mean(0) @ want) < 0:
            fs, nn = fs[:, ::-1], -nn
        pieces.append((f"ear{s}{'_back' if back else '_in'}", g, nn, fs))

# Eyes: the front half of a ball.
for s, k in SIDE:
    look = np.array((0.86, k * 0.50, 0.06))
    look /= np.linalg.norm(look)
    right = np.cross((0, 0, 1), look)
    right /= np.linalg.norm(right)
    top = np.cross(look, right)
    c = np.array((EYE[0], k * EYE[1], EYE[2]))
    g = [c + look * EYE_R]
    for i in range(1, 4):
        a = i / 3 * 1.35
        g += [c + EYE_R * (look * math.cos(a) + math.sin(a) * (right * math.cos(b) + top * math.sin(b))) for b in np.arange(10) * math.tau / 10]
    g = np.array(g)
    fs = np.concatenate((np.array([(0, 1 + j, 1 + (j + 1) % 10) for j in range(10)]), grid_faces(3, 10, wrap=True, flip=True) + 1))
    if (np.cross(g[fs[0][1]] - g[fs[0][0]], g[fs[0][2]] - g[fs[0][0]]) @ look) < 0:
        fs[:10] = fs[:10, ::-1]
    c2 = np.cross(g[fs[12][1]] - g[fs[12][0]], g[fs[12][2]] - g[fs[12][0]])
    if c2 @ (g[fs[12]].mean(0) - c) < 0:
        fs[10:] = fs[10:, ::-1]
    pieces.append((f"eye{s}", g, (g - c) / EYE_R, fs))

# Tail: a straight tube, bent by the game.
rows, cols = 19, 8
g, gn = [], []
for i in range(rows):
    t = i / (rows - 1)
    r = 0.0128 * (1 - t) + 0.0088 * t + 0.0012 * math.sin(t * math.pi)
    if i == rows - 1:
        r = 0.0012
    elif i == rows - 2:
        r = 0.0066
    along = TAIL_LONG * (t if i < rows - 2 else (0.975 if i == rows - 2 else 1.0))
    side = np.cross(TAIL_WAY, (0, 1, 0))
    for j in range(cols):
        a = math.tau * j / cols
        way = np.array((0, 1, 0)) * math.cos(a) + side * math.sin(a)
        g.append(TAIL_AT + TAIL_WAY * along + way * r)
        gn.append(way + TAIL_WAY * (0.0 if i < rows - 2 else 1.2))
g, gn = np.array(g), np.array(gn)
gn /= length(gn)[:, None]
fs = grid_faces(rows, cols, wrap=True)
if np.cross(g[fs[0][1]] - g[fs[0][0]], g[fs[0][2]] - g[fs[0][0]]) @ gn[0] < 0:
    fs = fs[:, ::-1]
near = np.clip(1 - np.repeat(np.linspace(0, 1, rows), cols) / 0.12, 0, 1)[:, None]
gn = gn * (1 - near) + slope(trunk, g) * near  # no edge where it leaves the body
gn /= length(gn)[:, None]
pieces.append(("tail", g, gn, fs))

# Whiskers: long thin triangles, one bend each.
for s, k in SIDE:
    for i, (up_, back, long_) in enumerate(((0.12, 0.15, 0.050), (0.0, 0.30, 0.056), (-0.12, 0.42, 0.054), (-0.25, 0.5, 0.046), (0.75, -0.15, 0.030))):
        at = np.array((0.2545 - i * 0.0014, k * 0.0135, 0.2620 - i * 0.0018)) if i < 4 else np.array((0.2350, k * 0.0165, 0.2900))
        way = np.array((0.25 - back, k * 0.95, up_))
        way /= np.linalg.norm(way)
        mid, tip = at + way * long_ * 0.5, at + way * long_ + np.array((-0.006, 0, -0.008))
        w = np.array((0.0, 0, 0.00035))
        g = np.array((at - w, at + w, mid - w * 0.8, mid + w * 0.8, tip))
        pieces.append((f"whisker{s}{i}", g, np.tile((0.5, k * 0.6, 0.62), (5, 1)), np.array(((0, 1, 3), (0, 3, 2), (2, 3, 4), (0, 3, 1), (0, 2, 3), (2, 4, 3)))))

V = np.concatenate([p[1] for p in pieces])
EAR = np.zeros((len(V), 2))  # height and place across, for painting the ears
N = np.concatenate([p[2] for p in pieces])
start = np.cumsum([0] + [len(p[1]) for p in pieces])
F = np.concatenate([p[3] + s for p, s in zip(pieces, start)])
KIND = np.concatenate([[p[0]] * len(p[1]) for p in pieces])
FKIND = np.concatenate([[p[0]] * len(p[3]) for p in pieces])
for (name, points, _, _), first in zip(pieces, start):
    if name.startswith("ear"):
        EAR[first:first + len(points)] = [(i / 6, j / 3 - 1) for i in range(7) for j in range(7)]
print("triangles", len(F), "vertices", len(V))


# ---------------------------------------------------------------- how far each bone moves each point
def seg(p, a, b):
    a, b = np.array(a), np.array(b)
    ba = b - a
    t = np.clip(((p - a) @ ba) / (ba @ ba), 0, 1)
    return length(p - (a + t[..., None] * ba))


W = np.zeros((len(V), len(BONES)))
for i, (name, _, a, b, r) in enumerate(BONES):
    if name.startswith(("ear", "tail")):
        continue
    W[:, i] = 1 / ((seg(V, a, b) / r) ** 6 + 0.02)
    if name[-1] in "LR":
        k = 1 if name[-1] == "L" else -1
        W[:, i] *= np.clip((V[:, 1] * k + 0.004) / 0.016, 0, 1)
        if name.startswith(("arm", "scap", "thigh")):  # the flanks follow the ribs, not the leg
            W[:, i] *= np.clip((np.abs(V[:, 1]) - 0.012) / 0.02, 0, 1)
W[:, NAMES.index("neck")] *= V[:, 2] > 0.15
W /= W.sum(1, keepdims=True)
nb = start[1]
edges = np.unique(np.sort(np.concatenate((f[:, :2], f[:, 1:], f[:, ::2])), 1), axis=0)
for _ in range(4):  # soft changes from bone to bone
    total, count = W[:nb].copy(), np.ones(nb)
    for a, b in (edges.T, edges.T[::-1]):
        np.add.at(total, a, W[b])
        np.add.at(count, a, 1)
    W[:nb] = total / count[:, None]
for i in range(start[1], len(V)):
    kind = KIND[i]
    W[i] = 0
    if kind.startswith("ear"):
        t = np.clip((V[i, 2] - 0.300) / 0.014, 0, 1)
        W[i, NAMES.index(kind[:4])], W[i, NAMES.index("head")] = t, 1 - t
    elif kind == "tail":
        along = np.clip((V[i] - TAIL_AT) @ TAIL_WAY / TAIL_LONG, 0, 1) * TAIL_BONES - 0.5
        j = int(np.floor(along))
        q = along - j
        for m, w in ((j, 1 - q), (j + 1, q)):
            W[i, NAMES.index("hips") if m < 0 else NAMES.index(f"tail{min(m, TAIL_BONES - 1) + 1}")] += w
    else:
        W[i, NAMES.index("head")] = 1
order = np.argsort(-W, 1)[:, 4:]
np.put_along_axis(W, order, 0, 1)
W[W < 0.01] = 0
W /= W.sum(1, keepdims=True)

# ---------------------------------------------------------------- final mesh, picture coordinates
bpy.data.objects.remove(ob)
ob = mesh_of("cat", V, F)
me = ob.data
me.shade_smooth()
me.normals_split_custom_set_from_vertices([tuple(x) for x in N])
bpy.context.view_layer.objects.active = ob
ob.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=0.011, area_weight=0.3)
bpy.ops.object.mode_set(mode="OBJECT")
uv = np.empty(len(me.loops) * 2, np.float32)
me.uv_layers.active.data.foreach_get("uv", uv)
uv = uv.reshape(-1, 3, 2)
# The top strip of the picture belongs to the eyes and whiskers; the face gets more room than its size.
uv[..., 1] *= 0.93
for i, kind in enumerate(FKIND):
    if kind.startswith("eye"):
        c = np.array((0.035 if kind == "eyeL" else 0.105, 0.965))
        k = 1 if kind == "eyeL" else -1
        look = np.array((0.86, k * 0.50, 0.06))
        look /= np.linalg.norm(look)
        right = np.cross((0, 0, 1), look)
        right /= np.linalg.norm(right)
        top = np.cross(look, right)
        q = (V[F[i]] - np.array((EYE[0], k * EYE[1], EYE[2]))) / EYE_R
        uv[i] = c + np.stack((q @ right, q @ top), -1) * 0.031
    elif kind.startswith("whisker"):
        uv[i] = (0.20, 0.965)
me.uv_layers.active.data.foreach_set("uv", uv.astype(np.float32).ravel())


# ---------------------------------------------------------------- the picture of the fur
LATTICE = rng.random((64, 64, 64)).astype(np.float32)


def noise(p):
    """Smooth random numbers 0..1 in space, one bump per unit."""
    i = np.floor(p).astype(int)
    f_ = p - i
    f_ = f_ * f_ * (3 - 2 * f_)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = np.abs(1 - dx - f_[..., 0]) * np.abs(1 - dy - f_[..., 1]) * np.abs(1 - dz - f_[..., 2])
                out = out + w * LATTICE[(i[..., 0] + dx) & 63, (i[..., 1] + dy) & 63, (i[..., 2] + dz) & 63]
    return out


def soft(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# The way the hair lies, per bone.
LIE = {"hips": (-0.85, 0, -0.5), "spine": (-0.95, 0, -0.3), "chest": (-0.8, 0, -0.6), "neck": (-0.75, 0, -0.65),
       "head": (-0.95, 0, 0.1), "ear": (0, 0, 1), "scap": (-0.5, 0, -0.85), "arm": (-0.45, 0, -0.9), "fore": (0, 0, -1), "paw": (0.7, 0, -0.7),
       "thigh": (-0.35, 0, -0.93), "shin": (-0.75, 0, -0.65), "foot": (0.2, 0, -0.98), "toe": (0.8, 0, -0.6), "tail": tuple(TAIL_WAY)}
WAYS = np.array([LIE[n.rstrip("LR0123456789")] for n in NAMES], float)
WAYS /= length(WAYS)[:, None]


def srgb(c):
    return np.array(c, float)


WHITE, CREAM, DIRT = srgb((0.93, 0.915, 0.885)), srgb((0.86, 0.80, 0.70)), srgb((0.60, 0.53, 0.44))
GINGER, DEEP, PALE = srgb((0.77, 0.47, 0.27)), srgb((0.58, 0.31, 0.16)), srgb((0.86, 0.66, 0.47))
PINK, SKIN = srgb((0.80, 0.51, 0.47)), srgb((0.86, 0.66, 0.60))


def mix(a, b, t):
    return a + (b - a) * t[..., None]


def paint(p, nrm, w, kind):
    """Colour of the fur at points of the body."""
    way = w @ WAYS
    way /= np.maximum(length(way), 1e-6)[:, None]
    # Hair: noise stretched along the way it lies.
    along = (p * way).sum(-1)[:, None] * way
    q = (p - along) + along * 0.13
    hair = noise(q * 620 + 9) * 0.55 + noise(q * 1150 + 3) * 0.45
    tuft = noise((p - along * 0.55) * 170 + 21)
    wob = np.stack([noise(p * 60 + 31 * i) for i in range(3)], -1) - 0.5
    ragged = p + wob * 0.016 + way * ((noise(q * 420 + 50) - 0.5) * 0.020)[:, None]
    x, y, z = ragged[:, 0], ragged[:, 1], ragged[:, 2]

    def blob(c, r):
        return 1 - length((ragged - np.array(c)) / np.array(r))

    # Ginger: saddle on the back, one on the left haunch, one on the right shoulder, cap and ears, tail.
    g = blob((-0.045, 0.012, 0.243), (0.062, 0.044, 0.036))
    g = np.maximum(g, blob((-0.150, 0.045, 0.212), (0.044, 0.030, 0.040)))
    g = np.maximum(g, blob((0.070, -0.045, 0.205), (0.034, 0.028, 0.030)))
    g = np.maximum(g, blob((-0.185, 0.0, 0.232), (0.035, 0.028, 0.022)))
    cap = blob((0.196, 0, 0.306), (0.052, 0.052, 0.040))
    cap = np.maximum(cap, blob((0.222, 0.032, 0.284), (0.026, 0.021, 0.026)))
    cap = np.maximum(cap, blob((0.216, -0.034, 0.288), (0.027, 0.020, 0.022)))
    blaze = 1 - np.abs(p[:, 1] + 0.002) / (0.0030 + np.clip(0.300 - p[:, 2], 0, 1) * 0.36)  # white wedge up the nose
    cap = np.minimum(cap, 0.55 - 1.1 * soft(-0.1, 0.5, blaze) * soft(0.212, 0.226, p[:, 0]))
    g = np.maximum(g, cap)
    g = soft(-0.03, 0.10, g + (hair - 0.5) * 0.10)
    tail = kind == "tail"
    along_tail = np.clip((p - TAIL_AT) @ TAIL_WAY / TAIL_LONG, 0, 1)
    g = np.where(tail, 1, g)
    g = np.where(np.char.endswith(kind, "_back"), 1, g)
    # Faint tabby bars inside the ginger.
    bars = 0.5 + 0.5 * np.sin((p[:, 0] * 1.0 + np.abs(p[:, 1]) * 0.5) * 330 + wob[:, 0] * 5)
    bars = np.where(p[:, 0] > 0.17, 0.5 + 0.5 * np.sin(p[:, 1] * 620 + wob[:, 1] * 3), bars)
    bars = np.where(tail, 0.5 + 0.5 * np.sin(along_tail * 52 + wob[:, 0] * 3), bars)
    red = mix(PALE, GINGER, soft(0.25, 0.75, hair * 0.6 + tuft * 0.4))
    red = mix(red, DEEP, soft(0.45, 1.0, bars) * 0.45)
    red = mix(red, DEEP, np.where(tail, soft(0.80, 0.97, along_tail) * 0.5, 0))
    pale = mix(WHITE, CREAM, soft(0.45, 0.9, tuft) * 0.35 + 0.30 * soft(0.16, 0.12, p[:, 2]))
    pale = mix(pale, CREAM * 0.95, soft(0.0, -0.9, nrm[:, 2]) * 0.4)
    c = mix(pale, red, g)
    c = c * (0.84 + 0.24 * hair)[:, None]
    # Street dust on the feet and hocks.
    low = soft(0.030, 0.004, p[:, 2]) * 0.40 + soft(0.09, 0.03, p[:, 2]) * 0.12
    return mix(c, DIRT, low * (0.5 + 0.7 * tuft)), hair


def shade(p, nrm):
    """Less light in folds: how much of the space in front of the fur is free."""
    s = 0
    for d, w in ((0.004, 0.35), (0.011, 0.35), (0.026, 0.30)):
        s = s + w * np.clip(body(p + nrm * d) / d, 0, 1)
    return s


def face(c, p, kind):
    m = np.stack((p[:, 0], np.abs(p[:, 1]), p[:, 2]), -1)
    on = (kind == "body") & (p[:, 0] > 0.19) & (p[:, 2] > 0.235)
    # Lids: dark line round each eye, a pale ring outside it.
    q = (slant(m) - np.array(OPEN)) / (np.array(OPEN_R) + 0.0014)
    e = length(q)
    c = mix(c, WHITE * 0.96, np.where(on, soft(1.75, 1.35, e) * 0.55, 0))
    c = mix(c, srgb((0.20, 0.12, 0.09)), np.where(on, soft(1.16, 0.98, e) * 0.92, 0))
    # Inner corner runs down beside the nose.
    c = mix(c, srgb((0.45, 0.28, 0.21)), np.where(on, soft(0.0030, 0.0008, seg(m, (0.2475, 0.0095, 0.2765), (0.2520, 0.0068, 0.2705))) * 0.55, 0))
    # Nose leather, nostrils, the line under it and the mouth.
    nose = 1 - length((p - np.array((0.2645, 0, 0.2668))) / np.array((0.0056, 0.0056, 0.0040)))
    c = mix(c, PINK, np.where(on, soft(-0.05, 0.25, nose), 0))
    c = mix(c, srgb((0.33, 0.15, 0.14)), np.where(on, soft(0.0016, 0.0006, length(m - np.array((0.2645, 0.0033, 0.2656)))) * 0.9, 0))
    line = np.minimum(seg(m, (0.2640, 0, 0.2632), (0.2610, 0, 0.2555)), seg(m, (0.2610, 0, 0.2555), (0.2480, 0.0135, 0.2520)))
    c = mix(c, srgb((0.42, 0.22, 0.19)), np.where(on, soft(0.0013, 0.0004, line) * 0.75, 0))
    # Roots of the whiskers.
    for i in range(3):
        for j in range(4):
            d = length(m - np.array((0.2590 - j * 0.0028, 0.0085 + j * 0.0019, 0.2625 - i * 0.0026 - j * 0.0002)))
            c = mix(c, srgb((0.50, 0.38, 0.30)), np.where(on, soft(0.0008, 0.0003, d) * 0.5, 0))
    return c


picture = np.zeros((PIXELS, PIXELS, 3))
picture[:] = WHITE * 0.9
done = np.zeros((PIXELS, PIXELS), bool)
rows_, bary_, tri_ = [], [], []
px = uv * PIXELS - 0.5
for i in range(len(F)):
    if FKIND[i].startswith(("eye", "whisker")):
        continue
    a, b, c = px[i]
    low, high = np.floor(px[i].min(0) - 0.7).astype(int), np.ceil(px[i].max(0) + 0.7).astype(int)
    X, Y = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
    det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(det) < 1e-9:
        continue
    l1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / det
    l2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / det
    l0 = 1 - l1 - l2
    e = 0.6 * max(np.linalg.norm(b - a), np.linalg.norm(c - a), np.linalg.norm(b - c)) / abs(det)  # half a pixel over the edge
    ok = (np.minimum(np.minimum(l0, l1), l2) > -e) & (X >= 0) & (X < PIXELS) & (Y >= 0) & (Y < PIXELS)
    rows_.append(np.stack((Y[ok], X[ok]), -1))
    bary_.append(np.stack((l0[ok], l1[ok], l2[ok]), -1))
    tri_.append(np.full(ok.sum(), i))
rows_, bary_, tri_ = map(np.concatenate, (rows_, bary_, tri_))
blend = lambda A: (A[F[tri_]] * bary_[..., None]).sum(1)
P, NN, WW = blend(V), blend(N), blend(W)
NN /= length(NN)[:, None]
kinds = FKIND[tri_]
colour, hair = paint(P, NN, WW, kinds)
dark = np.where(kinds == "body", shade(P, NN), 1)
colour *= (0.52 + 0.48 * dark)[:, None]
colour = face(colour, P, kinds)
# Inside of the ears: skin, darker deep down, pale hairs at the front edge.
inner = np.char.endswith(kinds, "_in")
t, q = blend(EAR).T
skin = mix(PINK * 0.60, SKIN * 1.02, soft(0.05, 0.75, t)) * (0.88 + 0.18 * hair)[:, None]
comb = noise(np.stack((q * 13 + 40, t * 1.6, P[:, 1] * 0 + 0.5), -1))  # long pale hairs from the front edge
front = np.where(P[:, 1] > 0, -q, q)
skin = mix(skin, WHITE * 0.96, soft(0.42, 0.62, comb) * soft(-0.15, 0.55, front + 0.25 * comb) * soft(0.92, 0.45, t) * 0.9)
rim = np.maximum(np.abs(q) + (comb - 0.5) * 0.20, 1.06 * t ** 3)
skin = mix(skin, mix(PALE, WHITE, soft(0.35, 0.65, comb)) * (0.80 + 0.2 * hair)[:, None], soft(0.66, 0.90, rim))
colour = np.where(inner[:, None], skin, colour)
picture[rows_[:, 0], rows_[:, 1]] = colour
done[rows_[:, 0], rows_[:, 1]] = True
for _ in range(16):  # colours run over the edges of each piece
    grow, count = np.zeros_like(picture), np.zeros((PIXELS, PIXELS))
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        m = np.roll(done, (dy, dx), (0, 1))
        grow += np.roll(picture, (dy, dx), (0, 1)) * m[..., None]
        count += m
    new = ~done & (count > 0)
    picture[new] = grow[new] / count[new][:, None]
    done |= new
# Eyes: amber-green, a narrow daylight pupil, dark rim.
Y, X = np.mgrid[0:PIXELS, 0:PIXELS]
for cx in (0.035, 0.105):
    qx, qy = ((X + 0.5) / PIXELS - cx) / 0.031, ((Y + 0.5) / PIXELS - 0.965) / 0.031
    r, a = np.hypot(qx, qy), np.arctan2(qy, qx)
    fibre = noise(np.stack((np.cos(a) * 9 + 20, np.sin(a) * 9 + 20, r * 2.5), -1))
    iris = mix(srgb((0.66, 0.53, 0.20)), srgb((0.45, 0.45, 0.18)), soft(0.25, 0.75, r + (fibre - 0.5) * 0.4)) * (0.75 + 0.5 * fibre)[..., None]
    iris = mix(iris, srgb((0.10, 0.07, 0.04)), soft(0.74, 0.90, r))
    iris = mix(iris, srgb((0.015, 0.012, 0.012)), soft(1.15, 0.9, np.hypot(qx / 0.17, qy / 0.66)))
    iris *= (0.62 + 0.38 * soft(0.62, -0.1, qy))[..., None]  # shade of the upper lid
    picture = np.where((r < 1.10)[..., None], iris, picture)
picture[(Y > PIXELS * 0.94) & (X > PIXELS * 0.17) & (X < PIXELS * 0.23)] = 0.95

image = bpy.data.images.new("cat_fur", PIXELS, PIXELS)
image.pixels.foreach_set(np.concatenate((np.clip(picture, 0, 1), np.ones((PIXELS, PIXELS, 1))), -1).astype(np.float32).ravel())
image.file_format = "WEBP"
image.pack()

mat = bpy.data.materials.new("cat")
mat.use_nodes = True
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = next(x for x in nodes if x.type == "BSDF_PRINCIPLED")
bsdf.inputs["Roughness"].default_value, bsdf.inputs["Metallic"].default_value = 0.85, 0
tex = nodes.new("ShaderNodeTexImage")
tex.image = image
links.new(tex.outputs[0], bsdf.inputs["Base Color"])
me.materials.append(mat)

arm = bpy.data.objects.new("bones", bpy.data.armatures.new("bones"))
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for name, parent, a, b, _ in BONES:
    e = arm.data.edit_bones.new(name)
    e.head, e.tail = a, b
    if parent:
        e.parent = arm.data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
for i, name in enumerate(NAMES):
    vg = ob.vertex_groups.new(name=name)
    for j in np.nonzero(W[:, i])[0]:
        vg.add([int(j)], float(W[j, i]), "REPLACE")
ob.modifiers.new("bones", "ARMATURE").object = arm
ob.parent = arm

if SHOT:
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 24, False
    scene.render.resolution_x, scene.render.resolution_y = 760, 560
    scene.view_settings.view_transform = "Standard"
    world = scene.world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.62, 0.72, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    bpy.ops.mesh.primitive_plane_add(size=6)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 2.6, 0.03, (0.75, 0.25, 0.7)
    scene.collection.objects.link(sun)
    cam = scene.camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    from mathutils import Vector
    for name, at, to, lens in (("side", (0.0, 1.5, 0.28), (0.0, 0, 0.17), 75), ("quarter", (1.0, 0.9, 0.42), (0.03, 0, 0.18), 80), ("front", (1.5, 0.05, 0.26), (0.1, 0, 0.19), 110), ("face", (0.62, 0.20, 0.31), (0.215, 0, 0.282), 110), ("back", (-1.1, -0.75, 0.5), (-0.03, 0, 0.16), 75), ("faceside", (0.24, 0.6, 0.29), (0.215, 0, 0.282), 100)):
        cam.location, cam.data.lens = at, lens
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = f"{SHOT}-{name}.png"
        bpy.ops.render.render(write_still=True)
else:
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_image_format="WEBP", export_image_quality=72,
                              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_draco_position_quantization=13,
                              export_draco_normal_quantization=9, export_draco_texcoord_quantization=12, export_animations=False, export_skins=True,
                              export_yup=True, export_tangents=False)
    print("cat.glb", OUT.stat().st_size, "bytes,", len(F), "triangles")
