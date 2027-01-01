"""North part: Love Garden, Gate-5, Highway surface, boundary wall and the street outside.

    blender -b --factory-startup -P art/north.py

Every position comes from data/details/north.json and data/campus.json. Garden points are [u, v] metres
(u along the front of the block signed BLOCK B, v from Gate-5 to its portal); G() turns them into campus x, z.
"""
import pathlib, random, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from kit import *
from mathutils.geometry import delaunay_2d_cdt

D = details("north")
FR = D["frame"]
rng = random.Random(5)
lamps, solids, walks, pools, plants, lawns = [], [], [], [], [], []


# ---------------------------------------------------------------- frames and small geometry
def G(u, v):
    """Garden metres to campus (x, z)."""
    return (FR["origin"][0] + u * FR["u"][0] + v * FR["v"][0], FR["origin"][1] + u * FR["u"][1] + v * FR["v"][1])


def yaw_of(a, b):
    """Turn around the vertical axis that lays local x along a -> b (same sign in Blender and three.js)."""
    return math.atan2(-(b[1] - a[1]), b[0] - a[0])


ACROSS = yaw_of(G(0, 0), G(1, 0))   # local x along u
ALONG = yaw_of(G(0, 0), G(0, 1))    # local x along v
poly_g = lambda pts: [G(*p) for p in pts]
rect_g = lambda u0, v0, u1, v1: poly_g([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
at = lambda x, z, y=0.0, yaw=0.0: Matrix.Translation((x, -z, y)) @ Matrix.Rotation(yaw, 4, "Z")
at_g = lambda u, v, y=0.0, yaw=0.0: at(*G(u, v), y, ACROSS + yaw)


def ccw(pts):
    """Order campus points so they run counter-clockwise seen from above in Blender."""
    a = sum(p[0] * -q[1] + q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))
    return list(pts) if a > 0 else list(pts)[::-1]


def offset(pts, d):
    """Move every edge of a polygon outwards by d (inwards when negative)."""
    p = [Vector((x, -z)) for x, z in ccw(pts)]
    out = []
    for i, c in enumerate(p):
        e0, e1 = (c - p[i - 1]).normalized(), (p[(i + 1) % len(p)] - c).normalized()
        n0, n1 = Vector((e0.y, -e0.x)), Vector((e1.y, -e1.x))
        m = (n0 + n1).normalized()
        q = c + m * d / max(0.35, m.dot(n0))
        out.append((q.x, -q.y))
    return out


def rounded(pts, r, n=4):
    """Round the corners of a polygon."""
    p, out = [Vector(q) for q in ccw(pts)], []
    for i, c in enumerate(p):
        a, b = (p[i - 1] - c), (p[(i + 1) % len(p)] - c)
        k = min(r, a.length * 0.45, b.length * 0.45)
        a, b = c + a.normalized() * k, c + b.normalized() * k
        for t in range(n + 1):
            t /= n
            out.append(tuple(a * (1 - t) ** 2 + c * 2 * t * (1 - t) + b * t * t))
    return out


def inside(p, pts):
    hit = False
    for (x0, z0), (x1, z1) in zip(pts, pts[1:] + pts[:1]):
        if (z0 > p[1]) != (z1 > p[1]) and p[0] < (x1 - x0) * (p[1] - z0) / (z1 - z0) + x0:
            hit = not hit
    return hit


# ---------------------------------------------------------------- paint: one material, colour in the mesh
PAINT = []


def linear(c):
    v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


class colour:
    """with colour("#cc3322"): everything drawn with the "paint" material gets this colour."""
    def __init__(self, c): self.c = linear(c)
    def __enter__(self): self.start = len(GROUPS.get("paint", []))
    def __exit__(self, *_): PAINT.extend([self.c] * (len(GROUPS.get("paint", [])) - self.start))


def paint_mesh():
    parts = GROUPS.pop("paint", [])
    assert len(parts) == len(PAINT), "paint drawn outside colour()"
    verts, faces, cols = [], [], []
    for (v, f), c in zip(parts, PAINT):
        base = len(verts)
        verts += [tuple(q) for q in v]
        faces += [tuple(i + base for i in face) for face in f]
        cols += [(*c, 1.0)] * len(v)
    me = bpy.data.meshes.new("paint")
    me.from_pydata(verts, [], faces)
    layer = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", [x for c in cols for x in c])
    m = material("paint")
    node = m.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Color"
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    m.node_tree.links.new(node.outputs[0], bsdf.inputs["Base Color"])
    me.materials.append(m)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(35))
    scene.collection.objects.link(bpy.data.objects.new("paint", me))


# ---------------------------------------------------------------- ground: a flat jigsaw without overlaps
LAYERS = []  # later ones win. (material or None for a hole, points, height, (origin, turn, tile), side material)
WORLD = lambda mat: ((0, 0), 0.0, SPEC[mat][1])


def ground(mat, pts, y=0.0, frame=None, side=None):
    LAYERS.append((mat, [Vector((x, -z)) for x, z in ccw(pts)], y, frame or (mat and WORLD(mat)), side))


def lay_ground():
    verts, faces = [], []
    for _, pts, *_ in LAYERS:
        faces.append(list(range(len(verts), len(verts) + len(pts))))
        verts += pts
    v, _, tris, _, _, owner = delaunay_2d_cdt(verts, [], faces, 1, 1e-4)
    top = [max(o) if o else None for o in owner]
    meshes, edges = {}, {}
    for t, k in zip(tris, top):
        for a, b in zip(t, t[1:] + t[:1]):
            edges[(a, b)] = k
        if k is None or LAYERS[k][0] is None:
            continue
        mat, _, y, (origin, turn, tile), _ = LAYERS[k]
        c, s = math.cos(-turn) / tile, math.sin(-turn) / tile
        uv = [((v[i].x - origin[0]) * c - (v[i].y - origin[1]) * s, (v[i].x - origin[0]) * s + (v[i].y - origin[1]) * c) for i in t]
        meshes.setdefault(mat, []).append(([(v[i].x, v[i].y, y) for i in t], uv))
    # Little upright faces where two heights meet.
    for (a, b), k in edges.items():
        if k is None or LAYERS[k][0] is None or not LAYERS[k][4]:
            continue
        n = edges.get((b, a))
        low = -0.06 if n is None or LAYERS[n][0] is None else LAYERS[n][2]
        y = LAYERS[k][2]
        if n is not None and LAYERS[n][0] is not None and low < y - 1e-3:
            add(LAYERS[k][4], [(v[a].x, v[a].y, low), (v[b].x, v[b].y, low), (v[b].x, v[b].y, y), (v[a].x, v[a].y, y)], [(0, 1, 2, 3)])
    for mat, parts in meshes.items():
        index, vs, fs, uvs = {}, [], [], []
        for pts, uv in parts:
            f = []
            for p in pts:
                key = tuple(round(q, 4) for q in p)
                if key not in index:
                    index[key] = len(vs)
                    vs.append(p)
                f.append(index[key])
            fs.append(f)
            uvs += uv
        me = bpy.data.meshes.new(f"{mat}-ground")
        me.from_pydata(vs, [], fs)
        layer = me.uv_layers.new(name="UVMap").data
        for i, q in enumerate(uvs):
            layer[i].uv = q
        me.materials.append(material(mat))
        scene.collection.objects.link(bpy.data.objects.new(f"{mat}-ground", me))
    print("GROUND", {m: len(p) for m, p in meshes.items()})


def strip(a, b, n, w0, w1, y, side=None):
    """Brick border along a -> b, between w0 and w1 metres to the side `n`. Bricks lie across it."""
    a, b, n = Vector(a), Vector(b), Vector(n)
    o = a + n * w0
    ground("path_edge", [tuple(o), tuple(b + n * w0), tuple(b + n * w1), tuple(a + n * w1)], y,
           ((o.x, -o.y), yaw_of(a, b), SPEC["path_edge"][1]), side)


def prism(mat, pts, y0, y1, top=None):
    """Upright block over a campus outline; `top` puts another material on its upper face."""
    p = [(x, -z) for x, z in ccw(pts)]
    n = len(p)
    v = [(x, y, h) for h in (y0, y1) for x, y in p]
    add(mat, v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + ([] if top else [tuple(range(n, 2 * n))]))
    if top:
        add(top, v[n:], [tuple(range(n))])


def smooth_line(pts, k=5):
    """Catmull-Rom curve through campus points."""
    p = [Vector(q) for q in pts]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(k):
            t = i / k
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-2]]


# ---------------------------------------------------------------- 1. soil, street, beds
boundary = [tuple(p) for p in campus["boundary"]["polygon"]]
gates = {g["id"]: g for g in campus["gates"]}
O = D["outside"]
ground("soil", offset(boundary, O["reach"]), -0.04)
MW = O["masjid_way"]  # paved strip from the street to the Masjid, laid before the street, which cuts its slanted end
a, b = MW["polygon"][0], MW["polygon"][3]
ground("zigzag", [tuple(q) for q in MW["polygon"]], -0.02, ((a[0], -a[1]), yaw_of(a, b), 2.0))
ground("asphalt", offset(boundary, O["street"][1]), -0.02)
ground("soil", offset(boundary, O["street"][0]), -0.04)
ground("soil", D["ground"]["campus"], 0.0)
for g in gates.values():  # crossing from the street to each gate
    h = math.radians(g["heading"])
    n, d = Vector((math.sin(h), -math.cos(h))), Vector((math.cos(h), math.sin(h)))
    p, w = Vector(g["position"]), campus["meta"]["defaults"]["gateWidth"] / 2 + 0.4
    ground("zigzag", [tuple(p + d * s * w - n * k) for s, k in ((-1, -2.2), (1, -2.2), (1, 6.5), (-1, 6.5))], 0.0, ((p.x, -p.y), yaw_of((0, 0), d), 2.0))
for b in D["beds"]["list"]:
    ground("soil", rect_g(*b["rect"]), D["beds"]["y"])

# ---------------------------------------------------------------- 2. paths
SC = D["shortcut"]  # laid first, so the garden paths lie over it where they meet
SHORT = smooth_line([G(*p) for p in SC["line"]], 6)
sides = [[], []]
for i, q in enumerate(SHORT):
    d = (SHORT[min(i + 1, len(SHORT) - 1)] - SHORT[max(i - 1, 0)]).normalized()
    for k, s in enumerate((1, -1)):
        sides[k].append(tuple(q + Vector((-d.y, d.x)) * s * SC["w"] / 2))
for a, b, c, d in zip(sides[0], sides[0][1:], sides[1][1:], sides[1]):
    ground("path", [a, b, c, d], SC["y"], ((0, 0), 0.6, 1.3))
P = D["paths"]
PY, BW = P["y"], P["border"]
BRICK = ((0, 0), ACROSS + math.pi / 4, P["tile"])
inner = []
for r in P["fills"]["rects"]:  # under the borders and lawns that meet there
    ground("path_blocks", rect_g(*r), PY, BRICK, "brick")
for line in P["lines"]:
    a, b = Vector(G(*line["a"])), Vector(G(*line["b"]))
    d = (b - a).normalized()
    n, w = Vector((-d.y, d.x)), line["w"] / 2
    strip(a, b, -n, w, w - BW, PY, "brick")
    strip(a, b, n, w, w - BW, PY, "brick")
    inner.append([tuple(a + n * (w - BW)), tuple(b + n * (w - BW)), tuple(b - n * (w - BW)), tuple(a - n * (w - BW))])


def pad(rect, mat="path_blocks", frame=BRICK, y=PY):
    """Paved rectangle with the same brick border."""
    u0, v0, u1, v1 = rect
    c = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    for (p, q), n in zip(zip(c, c[1:] + c[:1]), ((0, 1), (-1, 0), (0, -1), (1, 0))):
        o, t = G(*p), G(p[0] + n[0], p[1] + n[1])
        strip(o, G(*q), (t[0] - o[0], t[1] - o[1]), 0, BW, y, "brick")
    inner.append((mat, rect_g(u0 + BW, v0 + BW, u1 - BW, v1 - BW), frame))


ZIG = ((0, 0), ACROSS, SPEC["zigzag"][1])
pad(P["plaza"])
pad(P["portal_pad"])
for e in P["extra_pads"]:
    pad(e["rect"])
f = D["forecourt"]["polygon"]
ground("path_edge", poly_g(f), PY, ((G(*f[0])[0], -G(*f[0])[1]), ACROSS, 0.8), "brick")
inner.append(("zigzag", [tuple(q) for q in offset(poly_g(f), -BW)], ZIG))
m = P["road_mouth"]
ground("path_edge", rect_g(*m), PY, ((G(m[0], m[1])[0], -G(m[0], m[1])[1]), ALONG, 0.8))
for item in inner:
    mat, pts, frame = item if isinstance(item, tuple) else ("path_blocks", item, BRICK)
    ground(mat, pts, PY, frame, "brick")

# ---------------------------------------------------------------- 3. the Highway
H = D["highway"]
road = AREAS["highway"]
west, east = road[:8], road[8:][::-1]
heading = yaw_of(west[0], west[5])
ground("zigzag", road, H["y"], ((0, 0), heading, 2.0), "brick")
for edge, s in ((west, 1), (east, -1)):
    for a, b in zip(edge, edge[1:]):
        d = (Vector(b) - Vector(a)).normalized()
        strip(a, b, Vector((-d.y, d.x)) * s, 0, H["line"], H["y"], "brick")
kerb_v = [(H["kerb_gaps"][i - 1][1] if i else H["kerb_from"], H["kerb_gaps"][i][0] if i < len(H["kerb_gaps"]) else H["kerb_to"]) for i in range(len(H["kerb_gaps"]) + 1)]
det = FR["u"][0] * FR["v"][1] - FR["u"][1] * FR["v"][0]
to_v = lambda p: (FR["u"][0] * (p[1] - FR["origin"][1]) - FR["u"][1] * (p[0] - FR["origin"][0])) / det
for a, b in zip(west, west[1:]):
    va, vb = to_v(a), to_v(b)
    for lo, hi in kerb_v:
        lo, hi = max(lo, va), min(hi, vb)
        if hi - lo > 0.3:
            p, q = (Vector(a).lerp(Vector(b), (t - va) / (vb - va)) for t in (lo, hi))
            n = Vector((-(q - p).y, (q - p).x)).normalized() * 0.2
            prism("brick", [tuple(p), tuple(q), tuple(q - n), tuple(p - n)], 0, H["y"] + H["kerb"])

# ---------------------------------------------------------------- 3b. raised walkways beside the Highway
WW = D["walkways"]
WY, KW = WW["y"], WW["kerb"]
EDGES = {"west": [Vector(p) for p in west], "east": [Vector(p) for p in east]}


def edge_at(side, z):
    """Point of the road edge at campus z."""
    line = EDGES[side]
    for a, b in zip(line, line[1:]):
        if z <= b.y:
            break
    return a.lerp(b, (z - a.y) / (b.y - a.y))


def beside(side, z, out):
    """Point `out` metres away from the road, measured across it, and the direction away from the road."""
    d = (edge_at(side, z + 2.5) - edge_at(side, z - 2.5)).normalized()
    n = Vector((-d.y, d.x)) * (1 if side == "west" else -1)
    return edge_at(side, z) + n * out, n


def flat_up(mat, pts, y, uv=None):
    """Face that looks up, whatever the order of its campus points."""
    if sum(p[0] * -q[1] + q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1])) < 0:
        pts, uv = pts[::-1], uv and uv[::-1]
    add(mat, [(x, -z, y) for x, z in pts], [tuple(range(len(pts)))], uv=uv)


def outside(pts, hole):
    """What is left of a convex polygon outside a convex hole, in convex pieces."""
    left, mid = [Vector(p) for p in pts], sum((Vector(p) for p in hole), Vector((0, 0))) / len(hole)
    for a, b in zip(hole, hole[1:] + hole[:1]):
        a, d = Vector(a), Vector(b) - Vector(a)
        s = 1 if d.cross(mid - a) > 0 else -1

        def side(keep):
            out = []
            for p, q in zip(left, left[1:] + left[:1]):
                h, k = keep * s * d.cross(p - a), keep * s * d.cross(q - a)
                if h >= 0:
                    out.append(p)
                if h * k < 0:
                    out.append(p.lerp(q, h / (h - k)))
            return out
        rest, left = side(-1), side(1)
        if len(rest) > 2:
            yield rest
        if len(left) < 3:
            return


def upright(mat, a, b, y0, y1, out):
    """Vertical face from a to b that looks towards campus direction `out`."""
    if (b[0] - a[0]) * -out[1] - -(b[1] - a[1]) * out[0] > 0:
        a, b = b, a
    add(mat, [(a[0], -a[1], y0), (b[0], -b[1], y0), (b[0], -b[1], y1), (a[0], -a[1], y1)], [(0, 1, 2, 3)])


for r in WW["runs"]:
    side, (z0, z1), (w0, w1) = r["side"], r["z"], r["w"]
    cuts = sorted({z0, z1, *(p.y for p in EDGES[side] if z0 + 1 < p.y < z1 - 1), *(z0 + (z1 - z0) * i / 6 for i in range(7))})
    rows, run = [], 0.0
    for z in cuts:
        w = w0 + (w1 - w0) * (z - z0) / (z1 - z0)
        a, n = beside(side, z, 0)
        run += (a - rows[-1][0]).length if rows else 0
        rows.append((a, a + n * KW, a + n * w, n, run, w))
    for (a, b, c, n, s0, wa), (a1, b1, c1, n1, s1, wb) in zip(rows, rows[1:]):
        upright("brick", a, a1, 0, WY, -n)
        flat_up("path_edge", [a, a1, b1, b], WY, [(s0, 0), (s1, 0), (s1, KW), (s0, KW)])
        flat_up("concrete_pale", [b, b1, c1, c], WY, [(s0, KW), (s1, KW), (s1, wb), (s0, wa)])
        upright("cement", c, c1, 0, WY, n)
        walks.append({"polygon": [[round(q.x, 3), round(q.y, 3)] for q in (a, a1, c1, c)], "y": WY})
    for (a, _, c, n, *_), s in ((rows[0], -1), (rows[-1], 1)):
        upright("brick", a, c, 0, WY, Vector((-n.y, n.x)) * s * (-1 if side == "west" else 1))
for e in WW["soil"]:  # trodden earth and fallen leaves under the trees behind the walkway
    zs = [e["z"][0] + (e["z"][1] - e["z"][0]) * i / 8 for i in range(9)]
    for za, zb in zip(zs, zs[1:]):
        strip_ = [beside(e["side"], z, o)[0] for z, o in ((za, e["out"][0]), (zb, e["out"][0]), (zb, e["out"][1]), (za, e["out"][1]))]
        for piece in outside(strip_, details("extras")["gym"]["soil_hole"]):  # the steps down to the gym stay open
            flat_up("soil", piece, 0.045)


def stations(e):
    """Even spacing between both ends of a row."""
    n = max(1, round((e["z"][1] - e["z"][0]) / e["step"]))
    return [e["z"][0] + (e["z"][1] - e["z"][0]) * i / n for i in range(n + 1)]


POST = [(0, 0), (.17, 0), (.17, .1), (.12, .14), (.11, .42), (.075, .5), (.06, .56), (.045, .62), (.04, 1.5), (.055, 1.52), (.055, 1.56), (.036, 1.6), (.032, 2.72), (.055, 2.75), (.055, 2.8), (.03, 2.84)]


def lantern(x, z, y):
    """Single lantern on a black cast post."""
    q = at(x, z, y)
    lathe("iron", POST, 8, q)
    lathe("lamp", [(0, 2.84), (.075, 2.85), (.125, 2.98), (.135, 3.12), (.1, 3.24), (0, 3.25)], 10, q)
    lathe("iron", [(.15, 3.2), (.15, 3.23), (.07, 3.32), (.025, 3.36), (.02, 3.44), (0, 3.46)], 10, q)
    lamps.append([round(x, 2), round(y + 3.05, 2), round(z, 2)])
    solids.append(solid(x, z, 0.34, 0.34, 3.2))


for e in WW["lamps"]:  # close to the kerb
    for z in stations(e):
        p, n = beside(e["side"], z, 0.52)
        lantern(p.x, p.y, WY)
for g in SC["lamps"]:  # the shortcut is pitch dark at night without them
    lantern(*G(*g), 0.0)
for side, z in WW["pots"]["at"]:
    p, n = beside(side, z, WW["pots"]["out"])
    lathe("terracotta", [(.2, 0), (.29, .46), (.33, .47), (.33, .56), (.28, .56), (.27, .5), (0, .5)], 12, at(p.x, p.y, WY))
    solids.append(solid(p.x, p.y, 0.6, 0.6, 0.9))
for e in WW["benches"]:
    p, n = beside(e["side"], e["z"], e["out"])
    turn = math.atan2(n.x, n.y)  # back away from the road
    start = len(GROUPS.get("stone", []))
    bench(p.x, p.y, turn + math.pi)
    GROUPS.setdefault("cement", []).extend(GROUPS["stone"][start:])
    del GROUPS["stone"][start:]
    solids.append(solid(p.x, p.y, 1.55, 0.6, 0.9, turn))
for side, z, out in WW["bins"]:  # round grey-blue bin with a dome lid
    p, n = beside(side, z, out)
    q = at(p.x, p.y, WY)
    with colour("#3a4a5c"):
        lathe("paint", [(0, .02), (.2, .02), (.25, .74), (.27, .76), (.27, .8), (.25, .82), (.22, .96), (.12, 1.04), (0, 1.06)], 14, q)
    solids.append(solid(p.x, p.y, 0.55, 0.55, 1.0))
def canopy(C):
    """Scalloped round roof on four poles beside the road."""
    p, n = beside(C["side"], C["z"], sum(C["out"]) / 2)
    q = at(p.x, p.y, WY, math.atan2(n.x, n.y))  # local x along the road, y across it
    half_w, half_l = (C["out"][1] - C["out"][0]) / 2, C["length"] / 2
    curve = [(-half_w * math.cos(math.pi * i / 10), C["eave"] + C["rise"] * math.sin(math.pi * i / 10)) for i in range(11)]
    with colour(C["colour"]):
        for (y0, h0), (y1, h1) in zip(curve, curve[1:]):
            v = [(-half_l, y0, h0), (half_l, y0, h0), (half_l, y1, h1), (-half_l, y1, h1)]
            add("paint", v, [(0, 1, 2, 3)], q)
            add("paint", [(a, b, c - 0.012) for a, b, c in v], [(3, 2, 1, 0)], q)
        for s in (-1, 1):  # scalloped edge all round
            count = round(C["length"] / 0.3)
            for i in range(count):
                x0, x1 = -half_l + C["length"] * i / count, -half_l + C["length"] * (i + 1) / count
                tip = [(x1 + (x0 - x1) * k / 4, s * half_w, C["eave"] - 0.1 - 0.12 * math.sin(math.pi * k / 4)) for k in range(5)]
                v = [(x0, s * half_w, C["eave"] + 0.02), (x1, s * half_w, C["eave"] + 0.02), *tip]
                add("paint", v, [tuple(range(7))], q)
                add("paint", v, [tuple(range(7))[::-1]], q)
            end = [(s * half_l, y, h) for y, h in curve]
            for (a, b) in zip(end, end[1:]):
                m_ = ((a[1] + b[1]) / 2, (a[2] + b[2]) / 2 - 0.26)
                v = [a, b, (s * half_l, b[1], b[2] - 0.16), (s * half_l, *m_), (s * half_l, a[1], a[2] - 0.16)]
                add("paint", v, [tuple(range(5))], q)
                add("paint", v, [tuple(range(5))[::-1]], q)
            for t in (-1, 1):
                tube("paint", q @ Vector((s * (half_l - 0.12), t * (half_w - 0.06), 0)), q @ Vector((s * (half_l - 0.12), t * (half_w - 0.06), C["eave"] + 0.1)), 0.035, 8)
                foot = q @ Vector((s * (half_l - 0.12), t * (half_w - 0.06), 0))
                solids.append(solid(foot.x, -foot.y, 0.14, 0.14, 2.4))


canopy(WW["canopy"])
K = WW["coolers"]
canopy(K["canopy"])
for i in range(K["n"]):  # steel water coolers in a row, backs to the wall: dark tap niche, drain tray, short legs
    p, n = beside(K["side"], K["z"] + (i - (K["n"] - 1) / 2) * K["step"], K["out"])
    q = at(p.x, p.y, WY, math.atan2(n.x, n.y))
    w, d, h = K["size"]
    with colour(K["colour"]):
        box("paint", (w, d, h - 0.58), (0, 0, 0.08 + (h - 0.58) / 2), q)
        box("paint", (w, d, 0.14), (0, 0, h - 0.07), q)
        box("paint", (w, d * 0.6, 0.38), (0, -d * 0.2, h - 0.32), q)
        for s in (-1, 1):
            box("paint", (0.04, d * 0.4, 0.38), (s * (w / 2 - 0.02), d * 0.3, h - 0.32), q)
    for s in (-1, 1):
        box("iron", (0.05, 0.08, 0.05), (s * w * 0.18, d * 0.14, h - 0.26), q)
        for t in (-1, 1):
            box("iron", (0.05, 0.05, 0.1), (s * (w / 2 - 0.06), t * (d / 2 - 0.06), 0.04), q)
    solids.append(solid(p.x, p.y, w, d, h, math.atan2(n.x, n.y)))

# ---------------------------------------------------------------- 4. lawns
for lawn in D["lawns"]["list"]:
    out = rounded(poly_g(lawn["polygon"]), lawn["round"])
    ground(None, out)
    top = offset(out, -0.1)
    n = len(out)
    v = [(x, -z, h) for pts, h in ((out, -0.02), (out, 0.1), (top, 0.17)) for x, z in pts]
    add("grass", v, [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in (0, 1) for i in range(n)] + [tuple(range(2 * n, 3 * n))])
    lawns.append([[round(x, 2), round(z, 2)] for x, z in top])

# ---------------------------------------------------------------- 5. sunken blue pools
W = D["pools"]


def pool(u0, v0, u1, v1, jets):
    r, bottom = W["rim"], -W["depth"]
    c = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    for (p, q), n in zip(zip(c, c[1:] + c[:1]), ((0, -1), (1, 0), (0, 1), (-1, 0))):
        o, t = G(*p), G(p[0] + n[0], p[1] + n[1])
        strip(o, G(*q), (t[0] - o[0], t[1] - o[1]), 0, r, PY + 0.01, "brick")
    for a, b in ((-r, -r), (r, -r), (r, r), (-r, r)):
        cu, cv = (u0 if a < 0 else u1), (v0 if b < 0 else v1)
        ground("path_edge", rect_g(min(cu, cu + a), min(cv, cv + b), max(cu, cu + a), max(cv, cv + b)), PY + 0.01,
               ((G(cu, cv)[0], -G(cu, cv)[1]), ACROSS, SPEC["path_edge"][1]), "brick")
    hole = rect_g(u0, v0, u1, v1)
    ground(None, hole)
    p = [(x, -z) for x, z in ccw(hole)]
    v = [(x, y, h) for h in (bottom, PY + 0.01) for x, y in p]
    add("tile_blue", v[:4], [(0, 1, 2, 3)])
    add("blue", v, [((i + 1) % 4, i, 4 + i, 4 + (i + 1) % 4) for i in range(4)])
    pools.append({"polygon": [[round(x, 3), round(z, 3)] for x, z in hole], "y": W["water"], "jets": jets})
    cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
    solids.append(solid(*G(cu, cv), u1 - u0 + 0.1, v1 - v0 + 0.1, 0.5, ACROSS))


def nozzle(u, v, h):
    x, z = G(u, v)
    lathe("iron", [(0.03, -W["depth"]), (0.016, -W["depth"] + 0.04), (0.014, 0.0), (0.0, 0.01)], 5, at(x, z))
    return [round(x, 2), round(z, 2), h]


C = W["centre"]
r0, r1 = C["ring"]
k = C["half"]
centre = at(*G(0, 0))
# Raised round basin, blue all over: a rim, then a lower ledge that carries small nozzles and lights.
lip, ledge = r1 - 0.13, C["top"] - 0.09
lathe("blue", [(r1, -W["depth"]), (r1, C["top"]), (lip, C["top"]), (lip, ledge), (r0, ledge), (r0, -W["depth"])], 32, centre)
jets = []
for i in range(C["jets"]):
    a, r = math.tau * (i + 0.5) / C["jets"], (lip + r0) / 2
    x, z = G(r * math.cos(a), r * math.sin(a))
    lathe("iron", [(0.028, ledge), (0.028, ledge + 0.03), (0.014, ledge + 0.04), (0.012, ledge + 0.12), (0, ledge + 0.12)], 6, at(x, z))
    lx, lz = G(r * math.cos(a + 0.14), r * math.sin(a + 0.14))
    lathe("metal", [(0.03, ledge), (0.045, ledge + 0.05), (0.04, ledge + 0.075), (0, ledge + 0.075)], 8, at(lx, lz))
    jets.append([round(x, 2), round(z, 2), C["plume"] * 0.7])
pool(-k, -k, k, k, jets + [nozzle(0, 0, C["plume"] * 1.5)])
A = W["arms"]
for du, dv in ((1, 0), (-1, 0), (0, 1), (0, -1)):
    lo, hi, h = A["from"], A["to"], A["half"]
    js = [nozzle(*((du * t, dv * t)), A["plume"]) for t in (lo + (hi - lo) * (i + 0.5) / A["jets"] for i in range(A["jets"]))]
    u = sorted((du * lo, du * hi)) if du else (-h, h)
    v = sorted((dv * lo, dv * hi)) if dv else (-h, h)
    pool(u[0], v[0], u[1], v[1], js)

# ---------------------------------------------------------------- 6. low landing at the road, ivy arches
S = D["steps"]
top, tread, half, (l0, l1) = S["top"], S["tread"], S["half"], S["landing"]


def stand(u0, u1, y):
    """People stand on this rectangle across both arches at height y."""
    walks.append({"polygon": [[round(q, 3) for q in p] for p in rect_g(u0, -half, u1, half)], "y": round(y, 3)})


low = round((l0 - S["garden_edge"]) / tread)  # low steps on the garden side; from the road it is one kerb
for i in range(low):
    u0, y = S["garden_edge"] + i * tread, PY + (top - PY) * (i + 1) / (low + 1)
    prism("brick", rect_g(u0, -half, u0 + tread, half), 0, y - 0.045)
    prism("path_edge", rect_g(u0 - 0.03, -half, u0 + tread, half), y - 0.045, y)
    stand(u0, u0 + tread, y)
prism("brick", rect_g(l0, -half, l1, half), 0, top - 0.045)
prism("path_edge", rect_g(l0 - 0.03, -half, l1, half), top - 0.045, top, "zigzag")
prism("brick", rect_g(l1, -half, S["road_edge"], half), 0, top, "path_edge")  # the kerb along the road, level with the landing
stand(l0, S["road_edge"], top)
for s in (-1, 1):  # low brick walls at both ends
    ck = S["cheek"]
    v0, v1 = sorted((s * half, s * (half + ck)))
    prism("brick", rect_g(S["garden_edge"], v0, S["road_edge"], v1), 0, top + 0.12, "path_edge")
    solids.append(solid(*G((S["garden_edge"] + S["road_edge"]) / 2, s * (half + ck / 2)), S["road_edge"] - S["garden_edge"], ck, 0.9, ACROSS))

AR = D["arches"]
for u, v in AR["at"]:
    q = at_g(u, v, top, ALONG - ACROSS)  # local x across the opening
    r = AR["span"] / 2
    for s in (-1, 1):  # the plant model brings its own steel hoops; only the feet block the way
        p = q @ Vector((s * r, 0, 0))
        solids.append(solid(p.x, -p.y, 0.15, AR["depth"], 2.0, ALONG))
    x, z = G(u, v)
    plants.append({"kind": "ivyarch", "x": round(x, 2), "z": round(z, 2), "y": top, "s": 1, "r": round(ALONG, 4)})

# ---------------------------------------------------------------- 7. boundary wall and gates
WALL = D["wall"]
hgt, wide = campus["meta"]["defaults"]["boundaryWallHeight"], campus["meta"]["defaults"]["gateWidth"]
GA = D["gates"]


def text(line, size, m):
    cu = bpy.data.curves.new("t", "FONT")
    cu.body, cu.size, cu.align_x, cu.resolution_u = line, size, "CENTER", 2
    ob = bpy.data.objects.new("t", cu)
    scene.collection.objects.link(ob)
    me = ob.to_mesh()
    add("white", [v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons], m @ Matrix.Rotation(math.pi / 2, 4, "X"))
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)


def pier(p, yaw, w, h):
    q = at(p[0], p[1], 0, yaw)
    box("brick", (w, w, h + 0.1), (0, 0, h / 2 - 0.05), q)
    box("cement", (w + 0.12, w + 0.12, 0.09), (0, 0, h + 0.045), q)


def wall_run(a, b):
    a, b = Vector(a), Vector(b)
    length, yaw, c = (b - a).length, yaw_of(a, b), (a + b) / 2
    if length < 0.2:
        return
    q, t = at(c.x, c.y, 0, yaw), WALL["thickness"] / 2
    courts = any((Vector(p) - c).length < 6 for p in WALL["wires"]["on"])
    foot = "cement" if courts else "brick"  # behind the courts plinth and posts are grey plaster like the wall
    for s in (-1, 1):
        x = length / 2 * s
        add("old_wall", [(-x, -t * s, 0.35), (x, -t * s, 0.35), (x, -t * s, hgt), (-x, -t * s, hgt)], [(0, 1, 2, 3)], q)
        add(foot, [(-x, -t * s * 1.35, -0.1), (x, -t * s * 1.35, -0.1), (x, -t * s * 1.35, 0.38), (-x, -t * s * 1.35, 0.38)], [(0, 1, 2, 3)], q)
        add(foot, [(-x, -t * s * 1.35, 0.38), (x, -t * s * 1.35, 0.38), (x, -t * s, 0.38), (-x, -t * s, 0.38)], [(0, 1, 2, 3)], q)
    box("cement", (length, WALL["thickness"] + 0.12, 0.08), (0, 0, hgt + 0.04), q)
    n = max(1, round(length / WALL["pier_every"]))
    for i in range(n + 1):
        x = -length / 2 + length * i / n
        for s in (-1, 1):  # only the two faces that stand proud of the wall
            y = s * (t + 0.07)
            # The grey posts go black along the top with the wall: old_wall does that by height.
            for mat, h0, h1 in (("cement", -0.1, 1.8), ("old_wall", 1.8, hgt)) if courts else (("brick", -0.1, hgt),):
                add(mat, [(x + e * 0.19, d, h) for h in (h0, h1) for e, d in ((-s, s * t), (-s, y), (s, y), (s, s * t))],
                    [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], q)
    solids.append(solid(c.x, c.y, length, 0.4, hgt, yaw))
    if courts:  # cables hung from pier to pier on the campus side
        side = 1 if inside(tuple(c + Vector((-(b - a).y, (b - a).x)).normalized() * 2), boundary) else -1
        for k, z in enumerate(WALL["wires"]["heights"]):
            line = [(-length / 2 + length * i / (n * 4), -side * (t + 0.16 + 0.03 * k), z - 0.17 * (1 + 0.6 * math.sin(i * 1.7 + k)) * math.sin(math.pi * (i % 4) / 4)) for i in range(n * 4 + 1)]
            pipe("iron", line, 0.011, 3, q)


MOVING = {}  # gate id -> leaf name -> (hinge, parts by material, open angle)
LIFT = 0.1


def leaf(q, lw, lh):
    """One steel gate leaf: local x from the hinge line to the free edge."""
    for x in (0.04, lw - 0.04):
        box("iron", (0.08, 0.06, lh), (x, 0, lh / 2), q)
    for z in (0.05, 0.95, lh - 0.45, lh - 0.04):
        box("iron", (lw, 0.05, 0.07), (lw / 2, 0, z), q)
    box("iron", (lw - 0.1, 0.012, 0.84), (lw / 2, 0, 0.5), q)
    n = round(lw / 0.15)
    for i in range(1, n):
        x = lw * i / n
        box("iron", (0.022, 0.022, lh - 0.92), (x, 0, 0.95 + (lh - 0.92) / 2), q)
        add("iron", [(x - .03, 0, lh), (x + .03, 0, lh), (x, 0, lh + .13), (x, .012, lh + .05), (x, -.012, lh + .05)], [(0, 1, 3), (1, 2, 3), (2, 0, 3), (1, 0, 4), (2, 1, 4), (0, 2, 4)], q)
    box("metal", (0.16, 0.1, 0.05), (lw - 0.1, 0, 1.1), q)


def export_gate(gid, leaves):
    """public/world/gate-<id>.glb: nodes leaf_l and leaf_r, origin on the hinge line at ground level."""
    for ob in list(scene.objects):
        bpy.data.objects.remove(ob)
    for name, (hinge, parts, _) in leaves.items():
        me = bpy.data.meshes.new(name)
        verts, faces, slots = [], [], []
        for slot, (mat, items) in enumerate(parts.items()):
            me.materials.append(material(mat))
            for v, f in items:
                base = len(verts)
                verts += [tuple(p) for p in v]
                faces += [tuple(i + base for i in face) for face in f]
                slots += [slot] * len(f)
        me.from_pydata(verts, [], faces)
        me.polygons.foreach_set("material_index", slots)
        ob = bpy.data.objects.new(name, me)
        ob.location = (hinge.x, -hinge.y, 0)
        scene.collection.objects.link(ob)
        print("GATE", gid, name, "hinge", round(hinge.x, 3), round(hinge.y, 3), "triangles", sum(len(p.vertices) - 2 for p in me.polygons))
    path = OUT / f"gate-{gid}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True, export_materials="EXPORT", export_tangents=False,
                              export_draco_mesh_compression_enable=True, export_draco_position_quantization=16)
    print("RESULT gate", gid, "bytes", path.stat().st_size)


def gate(g, a, b):
    """Steel leaves between two brick piers, with a plain name board on a gantry. a -> b runs along the wall."""
    a, b = Vector(a), Vector(b)
    c, yaw, w = (a + b) / 2, yaw_of(a, b), GA["pier"]
    inward = Vector((math.sin(math.radians(g["heading"])), -math.cos(math.radians(g["heading"]))))
    d = (b - a).normalized()
    ends = (a + d * w / 2, b - d * w / 2)
    clear = (b - a).length - 2 * w
    for p in ends:
        pier(p, yaw, w, GA["pier_height"])
        ball("lamp", (p.x, -p.y, GA["pier_height"] + 0.24), 0.15, Matrix())
        lamps.append([round(p.x, 2), GA["pier_height"] + 0.24, round(p.y, 2)])
        solids.append(solid(p.x, p.y, w, w, 3.3, yaw))
    gap, lh = GA["hinge_gap"], GA["leaf_height"]
    lw = clear / 2 - gap - 0.02
    opened = g["id"] in GA["open"]
    into = yaw_of((0, 0), -inward if opened else inward)  # a gate with a barrier has its leaves out of the way, on the street side
    for s in (-1, 1):
        hinge = c - d * s * (clear / 2 - gap)
        shut = yaw if s > 0 else yaw + math.pi
        for z in (0.45, 2.3):  # pins that hold the leaf clear of the pier
            box("iron", (gap + 0.06, 0.05, 0.07), (-gap / 2, 0, z), at(hinge.x, hinge.y, 0, shut))
        if g["id"] in GA["moving"]["ids"]:
            # Kept out of north.glb: drawn closed round its own hinge line, for the game to turn.
            had = {m: len(p) for m, p in GROUPS.items()}
            leaf(at(0, 0, LIFT, shut), lw, lh)
            turn = (into - shut + math.pi) % math.tau - math.pi
            name = "leaf_l" if turn > 0 else "leaf_r"
            parts = {}
            for m in list(GROUPS):
                parts[m] = GROUPS[m][had.get(m, 0):]
                del GROUPS[m][had.get(m, 0):]
            MOVING.setdefault(g["id"], {})[name] = (hinge, {m: p for m, p in parts.items() if p}, math.copysign(math.radians(GA["moving"]["degrees"]), turn))
        else:
            leaf(at(hinge.x, hinge.y, LIFT, into if opened else shut), lw, lh)
    if opened:  # striped barrier instead: motor post on the right of who comes in, fork on the left
        r = Vector((-inward.y, inward.x))
        p0, p1 = c + r * (clear / 2 - 0.35), c - r * (clear / 2 - 0.3)
        turn = yaw_of(p0, p1)
        q = at(p0.x, p0.y, 0, turn)
        with colour("#d9a21b"):
            box("paint", (0.34, 0.36, 0.98), (0, 0, 0.51), q)
        box("iron", (0.4, 0.42, 0.05), (0, 0, 1.02), q)
        box("cement", (0.6, 0.6, 0.06), (0, 0, 0.02), q)
        box("iron", (0.34, 0.1, 0.24), (-0.42, 0.24, 0.92), q)  # weight behind the hinge
        long = (p1 - p0).length
        for i in range(12):
            x0, x1 = -0.3 + (long + 0.3) * i / 12, -0.3 + (long + 0.3) * (i + 1) / 12
            with colour("#e8e6df" if i % 2 else "#b3271e"):
                box("paint", (x1 - x0, 0.045, 0.11), ((x0 + x1) / 2, 0.24, 0.94), q)
        q = at(p1.x, p1.y, 0, turn)
        box("iron", (0.08, 0.08, 0.86), (0, 0.24, 0.43), q)
        for y in (0.19, 0.29):
            box("iron", (0.08, 0.02, 0.16), (0, y, 0.93), q)
    # No solid across the opening: the game has its own collider `gate:<id>` there.
    name = GA["signs"].get(g["id"])
    if name:
        face = yaw if inward.dot(Vector((-d.y, d.x))) < 0 else yaw + math.pi
        q = at(c.x, c.y, 0, face)
        for s in (-1, 1):
            box("iron", (0.1, 0.1, 1.5), (s * (clear / 2 + 0.2), 0, GA["pier_height"] + 0.75), q)
        for z in (0.55, 1.45):
            box("iron", (clear + 0.5, 0.07, 0.07), (0, 0, GA["pier_height"] + z), q)
        box("sign", (3.6, 0.09, 0.82), (0, 0, GA["pier_height"] + 1.0), q)
        for turn in (0, math.pi):
            text(name, 0.56, q @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Translation((0, -0.055, GA["pier_height"] + 0.8)))


for a, b in zip(boundary, boundary[1:] + boundary[:1]):
    a, b = Vector(a), Vector(b)
    d, L = (b - a).normalized(), (b - a).length
    cuts = []
    for g in gates.values():
        p = Vector(g["position"])
        t = (p - a).dot(d)
        if 0 < t < L and (a + d * t - p).length < 3:
            cuts.append((t, g))
    start = 0.0
    for t, g in sorted(cuts, key=lambda c: c[0]):
        w = wide / 2 + GA["pier"]
        wall_run(a + d * start, a + d * (t - w))
        gate(g, a + d * (t - w), a + d * (t + w))
        start = t + w
    wall_run(a + d * start, b)


def cabin(x, z, size, turn, lamp=False):
    """Guard cabin: brick, a flat slab roof, glass on three sides; the door on its local -y."""
    w, dep, h = size
    q = at(x, z, 0, turn)
    for z0, z1 in ((0, 0.95), (2.1, h)):
        box("brick", (w, dep, z1 - z0), (0, 0, (z0 + z1) / 2), q)
    for x in (-1, 1):
        for y in (-1, 1):
            box("brick", (0.32, 0.32, 1.2), (x * (w / 2 - 0.16), y * (dep / 2 - 0.16), 1.5), q)
    box("glass", (w - 0.2, dep - 0.2, 1.16), (0, 0, 1.52), q)
    for y in (-1, 1):
        for x in (-0.44, 0, 0.44):
            box("window", (0.05, 0.05, 1.15), (x * 1.6, y * (dep / 2 - 0.09), 1.52), q)
    for x in (-1, 1):
        box("window", (0.05, 0.05, 1.15), (x * (w / 2 - 0.09), 0, 1.52), q)
    box("cement", (w + 0.7, dep + 0.7, 0.14), (0, 0, h + 0.07), q)
    box("tile_band", (w + 0.02, dep + 0.02, 0.2), (0, 0, 2.32), q)
    box("cement", (w + 0.16, dep + 0.16, 0.06), (0, 0, 0.98), q)
    box("wood", (0.85, 0.04, 2.0), (-0.5, -dep / 2 - 0.02, 1.02), q)
    if lamp:  # small light under the roof, on the side of the door
        box("lamp", (0.5, 0.1, 0.05), (0, -dep / 2 - 0.2, h - 0.03), q)
        p = q @ Vector((0, -dep / 2 - 0.5, h - 0.25))
        lamps.append([round(p.x, 2), round(p.z, 2), round(-p.y, 2)])
    solids.append(solid(x, z, w, dep, h, turn))


cabin(*G(*GA["cabin"]["at"]), GA["cabin"]["size"], ALONG)
for e in GA["booths"]:
    g = gates[e["gate"]]
    n = Vector((math.sin(math.radians(g["heading"])), -math.cos(math.radians(g["heading"]))))
    p = Vector(g["position"]) + Vector((-n.y, n.x)) * e["along"] + n * e["in"]
    cabin(p.x, p.y, e["size"], yaw_of((0, 0), -n), True)  # its door looks at the road

# ---------------------------------------------------------------- 8. garden furniture
F = D["furniture"]
LAWN_TOPS = [[tuple(p) for p in l] for l in lawns]
level = lambda x, z: 0.17 if any(inside((x, z), l) for l in LAWN_TOPS) else PY
for u, v, along in F["lamps"]:
    x, z = G(u, v)
    lamps += lamp_post(x, z, ALONG if along else ACROSS, level(x, z) - 0.01)
    solids.append(solid(x, z, 0.36, 0.36, 3.2))
x, z = G(*F["arch_lamp"])
lamps += lamp_post(x, z, ALONG, top)
solids.append(solid(x, z, 0.36, 0.36, 3.6))
for u, v, turn in [*F["benches"], *SC["benches"]]:
    x, z = G(u, v)
    bench(x, z, ACROSS + math.radians(turn))
    legs = GROUPS["stone"]  # concrete legs, as in the garden photos
    GROUPS.setdefault("cement", []).extend(legs[-6:])
    del legs[-6:]
    solids.append(solid(x, z, 1.55, 0.6, 0.9, ACROSS + math.radians(turn)))
if not GROUPS.get("stone", True):
    del GROUPS["stone"]
u, v, turn = F["stone_bench"]  # really a split log on two stumps, as the owner's garden photos show
LB = F["log_bench"]
q = at_g(u, v, 0.17, math.radians(turn))
lr = random.Random(LB["seed"])  # its own numbers, so the scattered trees stay where they are
n, (length, depth, thick), top = 9, LB["size"], LB["top"]
rows = []
for i in range(n):
    t = i / (n - 1)
    x, y = (t - 0.5) * length, 0.03 * math.sin(t * 5.0 + 0.6)
    w, h = depth / 2 * lr.uniform(0.9, 1.08), thick * lr.uniform(0.85, 1.12) * (1.18 if t < 0.2 else 1)
    z = top + 0.022 * math.sin(t * 4.4 + 0.4) + lr.uniform(-0.007, 0.007)
    # split face on top, rounded bark side below
    rows.append([(x, y + a * w, z + b * h) for a, b in ((-0.93, 0), (-0.3, 0.07), (0.35, -0.03), (0.92, 0.02), (1.0, -0.4), (0.7, -0.86), (0, -1.0), (-0.7, -0.88), (-1.0, -0.42))])
k = len(rows[0])
add("bark", [p for row in rows for p in row], [(i * k + j, (i + 1) * k + j, (i + 1) * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n - 1) for j in range(k)], q)
with colour(LB["cut"]):
    for row, s in ((rows[0], -1), (rows[-1], 1)):  # sawn ends
        add("paint", [(x + s * 0.002, y, z) for x, y, z in row], [tuple(range(k))[::s]], q)
for s in (-1, 1):
    lathe("bark", [(0.125, -0.03), (0.112, 0.06), (0.105, 0.2), (0.11, top - thick * 0.7), (0, top - thick * 0.7)], 9,
          q @ Matrix.Translation((s * length * 0.34, 0, 0)) @ Matrix.Rotation(1.3 * s, 4, "Z"))
solids.append(solid(*G(u, v), length, depth + 0.05, 0.6, ACROSS + math.radians(turn)))


B = F["pool_posts"]
for u, v, turn in B["at"]:  # two flat bars, black below and yellow above, on a round black foot
    q = at_g(u, v, PY, math.radians(turn))
    lathe("iron", [(B["foot"], 0), (B["foot"], 0.09), (B["foot"] * 0.8, 0.14), (0, 0.15)], 12, q)
    for tint, z0, z1 in ((B["low"], 0.13, B["split"]), (B["high"], B["split"], B["height"])):
        with colour(tint):
            for s in (-1, 1):
                box("paint", (0.03, 0.022, z1 - z0), (s * 0.03, 0, (z0 + z1) / 2), q)
            box("paint", (0.09, 0.016, 0.03), (0, 0, z1 - 0.03), q)
    solids.append(solid(*G(u, v), B["foot"] * 2, B["foot"] * 2, B["height"], ACROSS))


def bin_(u, v, turn):
    """Blue two-wheel bin."""
    q = at_g(u, v, level(*G(u, v)), math.radians(turn))
    with colour("#1d5fc4"):
        b, t = (0.21, 0.25), (0.28, 0.35)
        pts = [(sx * w, sy * d, z) for (w, d), z in ((b, 0.06), (t, 0.92)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        add("paint", pts, [(3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], q)
        lid = [(-.3, -.4, .92), (.3, -.4, .92), (.3, .38, .97), (-.3, .38, .97), (-.27, -.38, .98), (.27, -.38, .98), (.27, .36, 1.07), (-.27, .36, 1.07)]
        add("paint", lid, [(3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], q)
        tube("paint", q @ Vector((-.24, .43, .95)), q @ Vector((.24, .43, .95)), 0.018, 5)
    for s in (-1, 1):
        tube("rubber", q @ Vector((s * .2, .3, .1)), q @ Vector((s * .27, .3, .1)), 0.1, 10)
    solids.append(solid(*G(u, v), 0.6, 0.75, 1.0, ACROSS + math.radians(turn)))


for b in F["bins"]:
    bin_(*b)
for u, v, turn in F["floodlights"]:
    q = at_g(u, v, 0, math.radians(turn))
    lathe("metal", [(.16, 0), (.16, .04), (.075, .05), (.045, 8.2), (0, 8.2)], 8, q)
    box("metal", (1.3, 0.07, 0.07), (0, 0, 8.1), q)
    for s in (-1, 1):
        head = q @ Matrix.Translation((s * 0.45, 0, 8.3)) @ Matrix.Rotation(math.radians(-38), 4, "X")
        box("metal", (0.5, 0.14, 0.38), (0, 0, 0), head)
        box("white", (0.44, 0.02, 0.32), (0, -0.075, 0), head)
    solids.append(solid(*G(u, v), 0.25, 0.25, 4))


def flag(u, v, c):
    """White pole with a plain flag hanging almost still."""
    x, z = G(u, v)
    lathe("white", [(.16, .1), (.16, .3), (.055, .32), (.032, 8.4), (.05, 8.42), (.05, 8.5), (0, 8.54)], 8, at(x, z))
    q = at(x, z, 8.2, ACROSS + 0.5)
    nx, ny, pts = 7, 8, []
    for j in range(ny + 1):
        for i in range(nx + 1):
            s, t = j / ny, i / nx
            fold = math.sin(t * 9 + s * 2.2) * 0.075 * t + math.sin(t * 4 - s) * 0.05 * t
            pts.append((0.04 + t * (0.62 - 0.2 * s), fold, -s * 1.15 - 0.95 * t ** 1.25 * (1 - 0.15 * s)))
    n = nx + 1
    f = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(ny) for i in range(nx)]
    with colour(c):
        add("paint", pts, f, q)
        add("paint", [(a, b + 0.004, d) for a, b, d in pts], [t[::-1] for t in f], q)
    solids.append(solid(x, z, 0.35, 0.35, 4))


for f in F["flagpoles"]:
    flag(*f)
for i, (u, v) in enumerate(F["pots"]):
    x, z = G(u, v)
    y = top if S["garden_edge"] < u < S["road_edge"] and abs(v) < half else level(x, z)
    with colour("#7d2f33"):  # maroon with a pale rim, as beside the steps in blockb-portal-day-path
        lathe("paint", [(.17, 0), (.24, .38)], 14, at(x, z, y))
        lathe("paint", [(.22, .4), (0, .4)], 14, at(x, z, y))
    with colour("#d9d2c6"):
        lathe("paint", [(.24, .38), (.27, .38), (.27, .45), (.23, .45), (.22, .4)], 14, at(x, z, y))
    plants.append({"kind": "ladypalm" if i % 2 else "cycad", "x": round(x, 2), "z": round(z, 2), "y": round(y + .38, 2), "s": 0.55})
    solids.append(solid(x, z, 0.5, 0.5, 0.8))


HOSE = "#2f62ad"
for hose in F["hoses"]:
    line = smooth_line([G(*p) for p in hose["at"]], 6)
    with colour(HOSE):
        pipe("paint", [(p.x, -p.y, level(p.x, p.y) + 0.02) for p in line], 0.016, 5)

# ---------------------------------------------------------------- 9. birdhouse tree
B = D["birdhouse_tree"]
tree = at_g(*B["at"], 0.17) @ Matrix.Diagonal((1.06, 1.1, 1.2, 1))           # x along u, -y towards the building; the viewer stands at +y
limb = lambda pts, r0, r1: pipe("deadwood", pts, [r0 + (r1 - r0) * i / (len(pts) - 1) for i in range(len(pts))], 8 if r0 > .08 else 5, tree)
trunk = [(-.12, 0, -.1), (-.07, .02, .35), (.0, 0, .75), (.08, .02, 1.15), (.1, 0, 1.35)]
left = [(.1, 0, 1.3), (.32, -.05, 1.9), (.62, .02, 2.6), (1.0, .1, 3.25), (1.45, .05, 3.85), (2.0, .15, 4.3), (2.9, .2, 4.75)]
mid_ = [(.06, 0, 1.3), (-.02, -.12, 1.95), (-.25, -.2, 2.7), (-.45, -.25, 3.5), (-.62, -.2, 4.35)]
right = [(.02, 0, 1.25), (-.25, .1, 1.75), (-.7, .2, 2.2), (-1.35, .25, 2.6), (-1.75, .2, 3.1), (-2.05, .3, 3.8), (-2.5, .25, 4.3)]
limb(trunk, .19, .15)
limb(left, .125, .032)
limb(mid_, .1, .036)
limb(right, .13, .034)
twigs = [[(1.25, .1, 3.6), (1.2, .3, 4.3), (1.45, .4, 5.0), (1.4, .3, 5.6)], [(1.0, .1, 3.25), (.6, -.1, 3.8), (.1, -.2, 4.45), (-.7, -.1, 4.75)],
         [(1.45, .05, 3.85), (1.55, -.3, 4.6), (1.95, -.4, 5.4)], [(-.62, -.2, 4.35), (-.9, 0, 4.7), (-1.3, .1, 4.8)], [(-.62, -.2, 4.35), (-.5, -.4, 4.9), (-.3, -.4, 5.3)],
         [(-1.55, .22, 2.85), (-1.95, .4, 3.05), (-2.3, .5, 3.35)], [(-2.05, .3, 3.8), (-1.9, .5, 4.4), (-2.05, .6, 4.9)], [(2.0, .15, 4.3), (2.3, 0, 4.9), (2.25, -.1, 5.5)]]
for t in twigs:
    limb(t, .034, .011)


def on(path, t):
    i = min(int(t * (len(path) - 1)), len(path) - 2)
    return Vector(path[i]).lerp(Vector(path[i + 1]), t * (len(path) - 1) - i)


with colour("#c9ccce"):  # white cord wound round trunk and limbs
    turns = 11
    helix = [on(trunk, min(1, k / (turns * 6) + .012 * math.sin(k * .7))) + Vector((math.cos(math.tau * k / 6), math.sin(math.tau * k / 6), .03 * math.sin(k * .43))) * (.207 - .04 * k / (turns * 6)) for k in range(turns * 6 + 1)]
    pipe("paint", helix, 0.008, 3, tree)
    for path, r in ((left, .1), (mid_, .08), (right, .1)):
        cord = [on(path, k / 30) + Vector((math.cos(k * 1.1), math.sin(k * 1.1), .3 * math.sin(k * 1.1))) * (r * (1 - .7 * k / 30) + .012) for k in range(31)]
        pipe("paint", cord, 0.007, 3, tree)

HOUSES = [(left, .38, "#2c62b8"), (left, .58, "#1f8a5a"), (left, .8, "#d8344a"), (twigs[1], .3, "#f2c521"), (mid_, .72, "#1fa39a"), (mid_, .5, "#ea5a3c"),
          (right, .22, "#f2c521"), (right, .46, "#f2c521"), (right, .6, "#1fa39a"), (right, .84, "#2c62b8"), (twigs[0], .6, "#d8344a"), (twigs[6], .5, "#e9812a")]
POTS = [(left, .72, "#2f9a63"), (left, .64, "#ee7a22"), (left, .46, "#3a7fc6"), (mid_, .55, "#f0cb2a"), (mid_, .2, "#d8433e"), (right, .56, "#cf6d9c"), (twigs[1], .7, "#1fa39a"), (left, .9, "#f0cb2a")]
for k, (path, t, c) in enumerate(HOUSES):
    p = tree @ (on(path, t) + Vector((0, .05, .1)))
    q = Matrix.Translation(p) @ Matrix.Rotation(ACROSS + math.pi + (k * 1.7 % 1.2 - .6), 4, "Z") @ Matrix.Rotation((k * .9 % .5) - .25, 4, "Y")
    with colour(c):
        box("paint", (.17, .16, .17), (0, 0, .06), q)
        for s in (-1, 1):
            box("paint", (.15, .24, .018), (s * .058, 0, .175), q @ Matrix.Translation((s * .058, 0, .175)) @ Matrix.Rotation(s * .62, 4, "Y") @ Matrix.Translation((-s * .058, 0, -.175)))
        tube("paint", q @ Vector((0, -.08, 0)), q @ Vector((0, -.14, 0)), .008, 4)
    with colour("#1a1410"):
        add("paint", [(.035 * math.cos(math.tau * i / 8), -.082, .07 + .035 * math.sin(math.tau * i / 8)) for i in range(8)], [tuple(range(8))], q)
for k, (path, t, c) in enumerate(POTS):
    p = tree @ on(path, t)
    drop = .55 + .12 * (k % 3)
    q = Matrix.Translation(p - Vector((0, 0, drop)))
    with colour(c):
        lathe("paint", [(.04, -.14), (.12, -.1), (.165, -.02), (.175, .04), (.155, .04), (0, .02)], 10, q)
    with colour("#e6e8ea"):
        for i in range(3):
            a = math.tau * i / 3
            pipe("paint", [q @ Vector((.165 * math.cos(a), .165 * math.sin(a), .04)), p], .004, 3)
    with colour("#7f9a4c"):
        for i in range(12):
            a, r = i * 2.4, .05 + .008 * i
            x, y = r * math.cos(a), r * math.sin(a)
            add("paint", [(x - .012, y, .02), (x + .012, y, .02), (x * 1.7, y * 1.7, .17 + .03 * (i % 3))], [(0, 1, 2), (2, 1, 0)], q)
solids.append(solid(*G(*B["at"]), 0.4, 0.4, 2))
# Tap on a concrete block, and the hose running to its coil.
q = at_g(*B["tap"], 0.17)
box("cement", (.55, .45, .24), (0, 0, .1), q)
lathe("white", [(.065, .2), (.065, .52), (.05, .52), (.05, .56), (0, .57)], 10, q)
tube("metal", q @ Vector((0, 0, .5)), q @ Vector((.2, .02, .5)), .022, 6)
box("metal", (.12, .02, .02), (.05, 0, .6), q)
solids.append(solid(*G(*B["tap"]), 0.55, 0.45, 0.6, ACROSS))
u, v = B["coil"]
with colour(HOSE):
    loops, seg, coil = 7, 16, []
    for k in range(loops * seg + 1):
        a, r = math.tau * k / seg, .52 + .09 * math.sin(k * .37) - .02 * (k // seg)
        x, z = G(u + r * math.cos(a) * 1.15, v + r * math.sin(a))
        coil.append((x, -z, .19 + .028 * (k / seg)))
    pipe("paint", coil, .017, 5)
    lead = smooth_line([G(B["tap"][0] + .2, B["tap"][1]), G(B["tap"][0] + .6, B["tap"][1] + .12), G(B["tap"][0] + 1.1, B["tap"][1] + .2), G(u - .55, v + .3)], 5)
    pipe("paint", [(p.x, -p.y, .48 * max(0, 1 - i / 6) ** 1.6 + .19) for i, p in enumerate(lead)], .017, 5)

# ---------------------------------------------------------------- 10. masts
M = D["masts"]


def lattice(q, n, w0, w1, h, step, r, mat="metal"):
    """Three- or four-legged braced tower."""
    c = lambda z, i: Vector(((w0 + (w1 - w0) * z / h) * math.cos(math.tau * i / n), (w0 + (w1 - w0) * z / h) * math.sin(math.tau * i / n), z))
    levels = round(h / step)
    for i in range(n):
        pipe(mat, [c(0, i), c(h, i)], r, 4, q)
        for k in range(levels):
            z0, z1 = h * k / levels, h * (k + 1) / levels
            a, b = (i, i + 1) if k % 2 else (i + 1, i)
            pipe(mat, [c(z0, a), c(z1, b)], r * 0.6, 3, q)


g = M["guyed"]
q = at(*g["campus"])
lattice(q, 3, .34, .34, g["height"], 1.5, .05)
for fx, fz, fy in g["feet"]:
    foot = Vector((fx - g["campus"][0], g["campus"][1] - fz, fy))
    out = Vector((foot.x, foot.y, 0)).normalized() * .2
    for k in (.42, .68, .95):
        pipe("metal", [out + Vector((0, 0, g["height"] * k)), foot], .014, 3, q)
lathe("white", [(.0, g["height"]), (.3, g["height"] + .1), (.3, g["height"] + .5), (0, g["height"] + .7)], 8, q)
solids.append(solid(*g["campus"], .7, .7, 3))
g = M["tower"]
q = at(*g["campus"])
lattice(q, 4, 1.9, .6, g["height"], 2.6, .07)
for z in (.82, .93):
    for i in range(6):
        a = math.tau * i / 6
        box("white", (.18, .32, 2.2), (0, 0, 0), q @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((1.35, 0, g["height"] * z)))

# ---------------------------------------------------------------- 11. outside: houses, kiosk, mosque
kiosk = [(x + O["kiosk_shift"][0], z + O["kiosk_shift"][1]) for x, z in AREAS["fresh-friez"]]
keep = [offset(AREAS["masjid"], 5), offset(kiosk, 4)]
hr = random.Random(O["houses"]["seed"])
WALLS = ["#d9cdb6", "#c9b79a", "#e3ddd0", "#b9ab97", "#cfc3b4", "#d8b99a", "#a9a49b", "#c98f6e", "#dcd6c4"]


def house(q, w, d, floors):
    """Plain plastered town house: slabs, windows, balcony, stair hut, water tank and front wall."""
    h, c = floors * 3.3, hr.choice(WALLS)
    dark, trim = "#23282b", hr.choice(["#efeae0", "#7c5b45", "#8f8a80", "#b9ab97"])
    def shell(x0, y0, x1, y1, z0, z1):
        v = [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        add("paint", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], q)
    with colour(c):
        shell(-w / 2, -d / 2, w / 2, d / 2, -.1, h + .8)
        shell(w * .1, -d * .1, w * .42, d * .3, h + .8, h + 3)
    with colour(trim):
        for k in range(1, floors + 1):
            shell(-w / 2 - .25, -d / 2 - (1.2 if k < floors else .3), w / 2 + .25, d / 2 + .25, k * 3.3 - .12, k * 3.3 + .08)
        shell(-w / 2, -d / 2 - 4.2, w / 2, -d / 2 - 4.0, -.1, 1.9)
    with colour(dark):
        for k in range(floors):
            z = k * 3.3 + .95
            for s, (a, b) in ((-1, (-d / 2, 1)), (1, (d / 2, -1))):
                for t in (-.31, .02, .33):
                    x, ww, hh = t * w, .75, 1.45
                    y = a - .02 * b
                    v = [(x - ww, y, z), (x + ww, y, z), (x + ww, y, z + hh), (x - ww, y, z + hh)]
                    add("paint", v, [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], q)
            for s in (-1, 1):
                x = s * (w / 2 + .02)
                v = [(x, -.8 - d * .2, z), (x, .5 - d * .2, z), (x, .5 - d * .2, z + 1.4), (x, -.8 - d * .2, z + 1.4)]
                add("paint", v, [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], q)
    with colour(hr.choice(["#20242a", "#3e6fb0", "#d9d9d4"])):
        lathe("paint", [(.6, h + .8), (.62, h + 2.0), (.3, h + 2.25), (0, h + 2.25)], 9, q @ Matrix.Translation((-w * .3, d * .28, 0)))
    with colour(hr.choice(["#4c3a30", "#2d3b34", "#6d6f72"])):
        shell(-w * .1, -d / 2 - 4.26, w * .28, -d / 2 - 3.96, 0, 2.2)


ring_ = boundary if ccw(boundary) == boundary else boundary[::-1]
mouths = [Vector(g["position"]) for g in gates.values()]
for a, b in zip(ring_, ring_[1:] + ring_[:1]):
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    out = Vector((d.y, -d.x))
    if inside(tuple((a + b) / 2 + out), boundary):
        out = -out
    n = int((b - a).length / O["houses"]["step"])
    for i in range(n):
        if hr.random() > O["houses"]["chance"]:
            continue
        p = a.lerp(b, (i + .5) / n) + out * hr.uniform(*O["houses"]["offset"])
        if any(inside(tuple(p), k) for k in keep) or min((p - m).length for m in mouths) < 16 or (p - Vector(M["tower"]["campus"])).length < 14 or (p - Vector(gates["G5"]["position"])).length < 24:
            continue
        face = yaw_of((0, 0), out) - math.pi / 2  # front (-y) looks at the campus
        house(at(p.x, p.y, 0, face), hr.uniform(9.5, 13.5), hr.uniform(10, 14), hr.choice([2, 2, 2, 3]))

FLOOR = 3.3


def near_house(q, e):
    """Invented house seen from close by: stepped parts, white window frames, railings and, with "check", a checked front.

    Local x runs along its front, which looks along -y. Nothing stands out more than 25 cm: trees grow right in front."""
    (w, d), floors, nr = e["size"], e["floors"], random.Random(e["seed"])
    trim, left, front = e["trim"], -w / 2, -d / 2
    cut, back, low = w / 2 - w * e["tower"], front + e["setback"], (floors - 1) * FLOOR  # tower | terrace in front of the top floor
    top = floors * FLOOR

    def shell(tint, x0, y0, x1, y1, z0, z1):
        with colour(tint):
            v = [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
            add("paint", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], q)

    def sheet(tint, a, b, z0, z1, out, both=False):
        """Upright rectangle from a to b (left to right for who looks at it), `out` metres in front of that line."""
        a, b = Vector(a), Vector(b)
        t = (b - a).normalized()
        n = Vector((t.y, -t.x)) * out
        v = [(*(a + n), z0), (*(b + n), z0), (*(b + n), z1), (*(a + n), z1)]
        with colour(tint):
            add("paint", v, [(0, 1, 2, 3)] + ([(3, 2, 1, 0)] if both else []), q)

    def window(a, t, wide, z, tall):
        """Two panes in a white frame with a sill. `a` is the middle of its foot on the wall, `t` the direction along the wall."""
        a, t = Vector(a), Vector(t)
        sheet(trim, a - t * (wide / 2 + 0.1), a + t * (wide / 2 + 0.1), z - 0.1, z + tall + 0.1, 0.03)
        for s in (-1, 1):
            m = a + t * s * (wide / 4 + 0.02)
            drawn = nr.random() < 0.35  # curtain
            sheet("#c9c3b4" if drawn else e["glass"], m - t * (wide / 4 - 0.03), m + t * (wide / 4 - 0.03), z, z + tall, 0.05)
        sheet(trim, a - t * (wide / 2 + 0.16), a + t * (wide / 2 + 0.16), z - 0.2, z - 0.1, 0.07)

    def railing(a, b, z, out):
        """Bars with a hand rail, one metre high."""
        a, b = Vector(a), Vector(b)
        n = max(2, round((b - a).length / 0.18))
        t = (b - a).normalized()
        for i in range(n + 1):
            p = a.lerp(b, i / n)
            sheet(e["rail"], p - t * 0.018, p + t * 0.018, z + 0.08, z + 0.95, out, True)
        for h0, h1 in ((0.06, 0.12), (0.95, 1.03)):
            sheet(e["rail"], a - t * 0.02, b + t * 0.02, z + h0, z + h1, out + 0.01, True)

    def checks(x0, x1, z0, z1, y):
        """Squares of half a metre in the second colour, chessboard fashion."""
        nx, nz = round((x1 - x0) / 0.5), round((z1 - z0) / 0.5)
        sx, sz = (x1 - x0) / nx, (z1 - z0) / nz
        for i in range(nx):
            for j in range(nz):
                if (i + j) % 2:
                    sheet(e["check"], (x0 + i * sx, y), (x0 + (i + 1) * sx, y), z0 + j * sz, z0 + (j + 1) * sz, 0.012)

    # Walls: storeys below, a tower over one end, the top floor stepped back behind a terrace beside it.
    shell(e["colour"], left, front, w / 2, d / 2, -0.1, low)
    shell(e["second"], cut, front, w / 2, d / 2, low, top + 0.8)
    shell(e["colour"], left, back, cut, d / 2, low, top + 0.4)
    for k in range(1, floors):
        shell(trim, left - 0.12, front - 0.12, w / 2 + 0.12, d / 2 + 0.12, k * FLOOR - 0.14, k * FLOOR + 0.05)
    shell(trim, cut - 0.12, front - 0.15, w / 2 + 0.15, d / 2 + 0.15, top + 0.8, top + 0.92)
    shell(trim, left - 0.12, back - 0.5, cut, d / 2 + 0.12, top + 0.4, top + 0.52)
    if "check" in e:
        for k in range(1, floors - 1):
            checks(left, w / 2, k * FLOOR + 0.05, (k + 1) * FLOOR - 0.14, front)
        checks(cut, w / 2, low + 0.05, top + 0.8, front)
        checks(left, cut, low + 0.05, top + 0.4, back)
    along, middle = (1, 0), (cut + w / 2) / 2
    for k in range(floors):
        z = k * FLOOR + 0.95
        if k < floors - 1:
            window((middle, front), along, 1.6, z, 1.5)
            for t in (0.27, 0.73):
                window((left + (cut - left) * t, front), along, 1.5, z, 1.5)
        else:  # tall glazed door behind a railing in the tower, door and window on the terrace
            window((middle, front), along, 1.9, low + 0.25, 2.2)
            window((left + (cut - left) * 0.3, back), along, 1.1, low + 0.25, 2.1)
            window((left + (cut - left) * 0.7, back), along, 1.6, z, 1.4)
        for s in (-1, 1):  # both ends of the house
            window((s * w / 2, d * 0.12), (0, s), 1.3, z, 1.4)
    shell(trim, middle - 1.25, front - 0.25, middle + 1.25, front, low - 0.1, low + 0.06)
    railing((middle - 1.15, front), (middle + 1.15, front), low + 0.05, 0.2)
    railing((left + 0.05, front), (cut - 0.05, front), low + 0.05, -0.04)
    railing((left, back), (left, front + 0.05), low + 0.05, -0.04)
    with colour(e["tank"]):
        lathe("paint", [(0.6, top + 0.5), (0.62, top + 1.7), (0.3, top + 1.95), (0, top + 1.95)], 9, q @ Matrix.Translation((left + 1.3, d * 0.25, 0)))


for e in O["near_houses"]["list"]:  # bright houses right behind the wall at the badminton courts
    p = Vector(e["at"])
    # `yaw` was measured for a street front that looks away from the campus; what is seen from the courts is the other side.
    near_house(at(p.x, p.y, 0, math.radians(e["yaw"]) + math.pi), {**O["near_houses"]["look"], **e})
    solids.append(solid(p.x, p.y, e["size"][0], e["size"][1], 9, math.radians(e["yaw"])))

a, b = Vector(kiosk[0]), Vector(kiosk[1])
c = sum((Vector(p) for p in kiosk), Vector((0, 0))) / 4
q = at(c.x, c.y, 0, yaw_of(b, a))
w, d = (b - a).length, (Vector(kiosk[2]) - b).length
with colour("#d8cfbd"):
    box("paint", (w, d, 3.0), (0, 0, 1.5), q)
with colour("#b5332a"):
    box("paint", (w + .3, .12, .6), (0, -d / 2 - .06, 2.75), q)
    add("paint", [(-w / 2, -d / 2, 2.4), (w / 2, -d / 2, 2.4), (w / 2, -d / 2 - 1.3, 1.95), (-w / 2, -d / 2 - 1.3, 1.95)], [(0, 1, 2, 3), (3, 2, 1, 0)], q)
with colour("#2a2724"):
    box("paint", (w * .6, .06, 1.1), (-w * .12, -d / 2 - .02, 1.5), q)
    box("paint", (.9, .06, 2.0), (w * .36, -d / 2 - .02, 1.0), q)
with colour("#8d8f91"):
    box("paint", (w * .64, .5, .06), (-w * .12, -d / 2 - .2, .95), q)
solids.append(solid(c.x, c.y, w, d, 3, yaw_of(b, a)))

mosque = AREAS["masjid"]
c = sum((Vector(p) for p in mosque), Vector((0, 0))) / len(mosque)
core = [tuple(c.lerp(Vector(p), .72)) for p in mosque]
mh = O["masjid"]["height"]
with colour("#e9e6dc"):
    prism("paint", core, -.1, mh)
    r = O["masjid"]["dome"]
    dome = [(r, 0), (r, 1.1)] + [(r * (math.cos(t) + .06 * math.sin(2 * t)), 1.1 + r * .98 * math.sin(t)) for t in (math.pi / 2 * i / 9 for i in range(1, 9))] + [(.12, 1.1 + r * 1.02), (.08, 1.8 + r * 1.02), (0, 2.3 + r)]
    lathe("paint", dome, 24, at(c.x, c.y, mh))
    p = core[1]
    t = O["masjid"]["minaret"]
    lathe("paint", [(1.0, 0), (1.0, 5.4), (.8, 5.6), (.72, t * .62), (1.15, t * .64), (1.15, t * .68), (.62, t * .69), (.56, t * .84), (.85, t * .85), (.85, t * .87), (.5, t * .88), (.62, t * .91), (.4, t * .97), (.05, t), (0, t + 1)], 8, at(*p))
for a, b in zip(core, core[1:] + core[:1]):
    a, b = Vector(a), Vector(b)
    n = int((b - a).length / 3)
    q = at(a.x, a.y, 0, yaw_of(a, b))
    mid2 = (a + b) / 2
    left_n = Vector(((b - a).y, -(b - a).x)).normalized()
    sgn = 1 if (mid2 + left_n - c).length > (mid2 - left_n - c).length else -1
    with colour("#3c4a49"):
        for i in range(n):
            pts = [(x, .03 * sgn, z) for x, z in arch((i + .5) * (b - a).length / n, 1.0, 1.25, 2.9, .7, 3)]
            add("paint", pts, [tuple(range(len(pts))), tuple(range(len(pts)))[::-1]], q)
    with colour("#3f7a5c"):
        box("paint", ((b - a).length + .2, .3, .3), ((b - a).length / 2, 0, mh + .15), q)

# ---------------------------------------------------------------- 12. plants
PL = D["plants"]
BED = D["beds"]["y"]
FOOT = [[tuple(p) for p in b["footprint"]] for b in BUILDINGS.values()]


def plant(kind, x, z, s, y=BED, r=None):
    e = {"kind": kind, "x": round(x, 2), "z": round(z, 2), "y": y, "s": round(s, 2)}
    e["r"] = round(r if r is not None else rng.uniform(0, math.tau), 3)
    plants.append(e)


for row in PL["rows"]:
    a, b = Vector(row["a"]), Vector(row["b"])
    n = max(1, round((b - a).length / row["step"]))
    hedge = row["kind"] in ("hedge", "redhedge")
    turn, wob = yaw_of(G(*a), G(*b)), row.get("wobble", 0)
    own = random.Random(row["seed"]) if "seed" in row else rng
    for _ in range(row.get("held", 0)):  # numbers an older row used here: later plants stay where they are
        rng.random()
    for i in range(n + (not hedge)):
        p = a.lerp(b, (i + (.5 if hedge else 0)) / n) + Vector((own.uniform(-wob, wob), own.uniform(-wob, wob)))
        plant(row["kind"], *G(*p), own.uniform(*row["s"]), row.get("y", BED), turn if hedge or row["kind"] == "column" else own.uniform(0, math.tau))
    if "solid" in row:
        w, h = row["solid"]
        ga, gb = Vector(G(*a)), Vector(G(*b))
        solids.append(solid(*((ga + gb) / 2), (gb - ga).length, w, h, turn))
for s in PL["spots"]:
    plant(s["kind"], *G(*s["at"]), s["s"], s.get("y", BED), s.get("r"))
for r in PL["rings"]:
    for i in range(r["count"]):
        a = math.tau * i / r["count"]
        plant(r["kinds"][i % len(r["kinds"])], *G(r["at"][0] + r["r"] * math.cos(a), r["at"][1] + r["r"] * math.sin(a)), rng.uniform(*r["s"]), r["y"])
for t in PL["mats"]:
    u0, v0, u1, v1 = t["rect"]
    nu, nv = round((u1 - u0) / t["step"]), round((v1 - v0) / t["step"])
    for i in range(nu):
        for j in range(nv):
            plant(t["kind"], *G(u0 + (i + .5) * (u1 - u0) / nu, v0 + (j + .5) * (v1 - v0) / nv), rng.uniform(.95, 1.1), BED)


def scatter(s, conv):
    pts = [conv(*p) for p in s["polygon"]]
    xs, zs = [p[0] for p in pts], [p[1] for p in pts]
    kinds, weights = zip(*s["kinds"].items())
    placed = []
    for _ in range(4000):
        if len(placed) == s["count"]:
            break
        p = Vector((rng.uniform(min(xs), max(xs)), rng.uniform(min(zs), max(zs))))
        if inside(p, pts) and inside(p, boundary) and not any(inside(p, f) for f in FOOT) and all((p - q).length > s["gap"] for q in placed):
            placed.append(p)
            plant(rng.choices(kinds, weights)[0], p.x, p.y, rng.uniform(*s["s"]), s.get("y", 0))
    print("SCATTER", s["id"], len(placed), "of", s["count"])


for s in PL["scatter"]:
    scatter(s, G)
for s in PL["campus_scatter"]:
    scatter(s, lambda x, z: (x, z))
def between_houses(p, along):
    """A tree that would stand in one of the near houses moves along the wall into the closest gap between them."""
    def free(q, gap):
        for e in O["near_houses"]["list"]:
            t = q - Vector(e["at"])
            c, k = math.cos(math.radians(e["yaw"])), math.sin(math.radians(e["yaw"]))
            if abs(t.x * c - t.y * k) < e["size"][0] / 2 + gap and abs(t.x * k + t.y * c) < e["size"][1] / 2 + gap:
                return False
        return True
    if free(p, 0.3):  # the roof edge reaches 25 cm over the wall
        return p
    q = next(q for k in range(1, 400) for q in (p + along * k * 0.05, p - along * k * 0.05) if free(q, 0.9))
    print("IN A HOUSE", (round(p.x, 2), round(p.y, 2)), "->", (round(q.x, 2), round(q.y, 2)))
    return q


for s in PL["outside"]:
    lo, hi = s["offset"]
    line = offset(boundary, (lo + hi) / 2)
    kinds, weights = zip(*s["kinds"].items())
    for a, b in zip(line, line[1:] + line[:1]):
        a, b = Vector(a), Vector(b)
        n = round((b - a).length / s["step"])
        for i in range(n):
            side = Vector((-(b - a).y, (b - a).x)).normalized() * rng.uniform(-(hi - lo) / 2, (hi - lo) / 2)
            p = a.lerp(b, (i + rng.uniform(.2, .8)) / n) + side
            if any(inside(p, k) for k in keep) or min((p - m).length for m in mouths) < 7 or (p - Vector(M["tower"]["campus"])).length < 6:
                continue
            p = between_houses(p, (b - a).normalized())  # draws no random number, so all later plants stay as they were
            plant(rng.choices(kinds, weights)[0], p.x, p.y, rng.uniform(*s["s"]), -.03)

# Trees, shrubs and pots of the walkways; their own numbers, so the rest of the garden stays as it was.
wr = random.Random(WW["seed"])
for e in WW["trees"]:
    for i, z in enumerate(stations(e)):
        p, n = beside(e["side"], z + wr.uniform(-0.5, 0.5), e["out"] + wr.uniform(-0.15, 0.2))
        if any(inside(p, f) for f in FOOT):
            continue
        y = WY if e.get("pit") else 0.03
        if e.get("pit"):
            flat_up("soil", [(p.x + 0.55 * math.cos(math.tau * k / 12), p.y + 0.55 * math.sin(math.tau * k / 12)) for k in range(12)], WY + 0.02)
        kind = e["kinds"][i % len(e["kinds"])]
        # `tall`: a high bare stem, because the lanterns stand right beside it.
        plant("avenue" if e.get("tall") else kind, p.x, p.y, wr.uniform(*e["s"]), round(y, 2), wr.uniform(0, math.tau))
        if e.get("tall") and kind == "mango":
            plants[-1]["trunk"] = 0.24  # blocks the way exactly as before
WALLS_NEAR = [offset(f, 0.5) for f in FOOT] + [[tuple(p) for p in k] for k in D["keep_out"]["polygons"]]
for e in WW["shrubs"]:
    for z in stations(e):
        p, n = beside(e["side"], z + wr.uniform(-0.6, 0.6), wr.uniform(*e["out"]))
        kind, s, turn = wr.choice(e["kinds"]), wr.uniform(*e["s"]), wr.uniform(0, math.tau)
        if not any(inside(p, f) for f in WALLS_NEAR):  # the strip gets narrow at the library
            plant(kind, p.x, p.y, s, 0.03, turn)
for i, (side, z) in enumerate(WW["pots"]["at"]):
    p, n = beside(side, z, WW["pots"]["out"])
    plant("ladypalm" if i % 3 else "cycad", p.x, p.y, 0.7, round(WY + 0.48, 2), wr.uniform(0, math.tau))

# The shortcut: plants that stood in its way move aside, then trees and wild plants line both edges.
sr = random.Random(SC["seed"])
TREES = ("shade", "avenue", "mango", "eucalyptus", "ashoka", "palm", "pine", "blossom")


def from_short(p):
    """Distance to the shortcut's middle line and the direction away from it."""
    best = None
    for a, b in zip(SHORT, SHORT[1:]):
        t = max(0, min(1, (p - a).dot(b - a) / (b - a).length_squared))
        v = p - a.lerp(b, t)
        if best is None or v.length < best[0]:
            n = Vector((-(b - a).y, (b - a).x)).normalized()
            best = (v.length, v.normalized() if v.length > 0.05 else n)
    return best


for e in plants:
    p = Vector((e["x"], e["z"]))
    if not inside(p, boundary) or e["kind"] in ("hedge", "column"):
        continue
    (dist, n), need = from_short(p), SC["w"] / 2 + (0.7 if e["kind"] in TREES else 0.55 * e["s"])
    if dist < need:
        q = p + n * (need - dist)
        if not inside(q, offset(boundary, -0.8)):  # no room at the wall: over to the garden side
            q = p - n * (need + dist)
        e["x"], e["z"] = round(q.x, 2), round(q.y, 2)
PAVED = [q[1] if isinstance(q[0], str) else q for q in inner]
HEDGES = [Vector((e["x"], e["z"])) for e in plants if e["kind"] in ("hedge", "column")]


def tree_fits(p, others):
    """A trunk stands clear of every path, wall, hedge and other trunk."""
    return (inside(p, offset(boundary, -0.6)) and from_short(p)[0] >= SC["w"] / 2 + 0.6 and not any(inside(p, k) for k in WALLS_NEAR)
            and not any(inside(p, k) for k in TRUNK_FREE) and min((p - q).length for q in HEDGES) > 0.8 and min((p - q).length for q in others) > 1.8)


TRUNK_FREE = [offset(q, BW + 0.35) for q in PAVED] + [[tuple(p) for p in l] for l in LAWN_TOPS]
for e in [e for e in plants if e["kind"] in TREES and e["y"] == 0 and any(inside((e["x"], e["z"]), offset(q, BW + 0.1)) for q in PAVED)]:
    p, others = Vector((e["x"], e["z"])), [Vector((o["x"], o["z"])) for o in plants if o["kind"] in TREES and o is not e]
    spots = (p + Vector((math.cos(math.tau * k / 16), math.sin(math.tau * k / 16))) * r * 0.25 for r in range(1, 17) for k in range(16))
    q = next((q for q in spots if tree_fits(q, others)), None)
    print("ON A PATH", e["kind"], e["x"], e["z"], "->", q and (round(q.x, 2), round(q.y, 2)))
    if q:
        e["x"], e["z"] = round(q.x, 2), round(q.y, 2)
    else:
        plants.remove(e)
SHORT_KEEP = [(Vector(G(*g)), 0.9) for g in SC["lamps"]] + [(Vector(G(u, v)), 1.35) for u, v, _ in SC["benches"]]  # nothing grows through a lamp or a bench


def beside_seats(p, tree):
    return all((p - q).length > r + (0.4 if tree else 0) for q, r in SHORT_KEEP)


plants = [e for e in plants if e["kind"] in ("hedge", "column") or beside_seats(Vector((e["x"], e["z"])), e["kind"] in TREES)]
SHRUB_FREE = [offset(q, BW) for q in PAVED]
taken = [Vector((e["x"], e["z"])) for e in plants if e["kind"] in TREES]
for spec, clear in ((SC["trees"], True), (SC["shrubs"], False)):
    length = sum((b - a).length for a, b in zip(SHORT, SHORT[1:]))
    for i in range(int(length / spec["step"]) * 2):
        want, k = (i // 2 + (0.5 if i % 2 else 0.1) + sr.uniform(-0.2, 0.2)) * spec["step"], 0
        while k < len(SHORT) - 2 and want > (SHORT[k + 1] - SHORT[k]).length:
            want -= (SHORT[k + 1] - SHORT[k]).length
            k += 1
        d = (SHORT[k + 1] - SHORT[k]).normalized()
        p = SHORT[k] + d * want + Vector((-d.y, d.x)) * (1 if i % 2 else -1) * sr.uniform(*spec["out"])
        kind, s = spec["kinds"][sr.randrange(len(spec["kinds"]))], sr.uniform(*spec["s"])
        room = min(math.hypot(*(p - q)) for q in taken) > (spec["gap"] if clear else 0.7)
        inner_ground = inside(p, offset(boundary, -0.5)) and not any(inside(p, f) for f in FOOT) and not any(inside(p, k) for k in WALLS_NEAR[len(FOOT):])
        on_path = any(inside(p, k) for k in (TRUNK_FREE if clear else SHRUB_FREE)) or inside(p, poly_g(D["forecourt"]["polygon"]))
        room = room and beside_seats(p, clear)
        if room and inner_ground and not on_path and from_short(p)[0] > SC["w"] / 2 + 0.3:
            plant(kind, p.x, p.y, s, 0.0, sr.uniform(0, math.tau))
            if clear:
                taken.append(p)

# Nothing grows where a moving gate leaf swings.
SWEEP = [(hinge, campus["meta"]["defaults"]["gateWidth"] / 2 + 0.6) for leaves in MOVING.values() for hinge, *_ in leaves.values()]
# Nor on the way that people walk from the gate to the middle of the Masjid (navMeshInput in src/systems/navmesh.ts).
way0, way1 = Vector(gates["G-MASJID"]["position"]), sum((Vector(p) for p in AREAS["masjid"]), Vector((0, 0))) / len(AREAS["masjid"])


def off_way(p):
    t = max(0, min(1, (p - way0).dot(way1 - way0) / (way1 - way0).length_squared))
    return (p - way0.lerp(way1, t)).length


cut = [p for p in plants if any((Vector((p["x"], p["z"])) - h).length < r for h, r in SWEEP) or off_way(Vector((p["x"], p["z"]))) < MW["clear"]]
cut += [p for p in plants if p not in cut and inside((p["x"], p["z"]), details("extras")["gym"]["clear"])]  # nor on the way to the gym
plants = [p for p in plants if p not in cut]
print("SWING cleared", [(p["kind"], p["x"], p["z"]) for p in cut])

# ---------------------------------------------------------------- finish
for f in FOOT:  # nothing under the blocks: basements and stairs stay open
    ground(None, f)
for p in json.loads((ROOT / "public/world/courtyard.json").read_text(encoding="utf-8"))["low"]:  # the CBD garden with its pool lies below ground
    ground(None, [tuple(q) for q in p["polygon"]])
ground(None, [tuple(q) for q in details("south")["car_ramp"]["soil_hole"]])  # so is the car ramp of block F (art/south.py)
GYM = details("extras")["gym"]
ground(None, [tuple(q) for q in GYM["soil_hole"]])  # and the steps down to the faculty gym (art/extras.py)
lay_ground()
paint_mesh()
count = {}
for p in plants:
    count[p["kind"]] = count.get(p["kind"], 0) + 1
print("PLANTS", len(plants), count)
print("COUNTS lamps", len(lamps), "solids", len(solids), "walk", len(walks), "lawns", len(lawns), "pools", len(pools))
swing = [{"id": gid, "open": [round(leaves[n][2], 4) for n in ("leaf_l", "leaf_r")]} for gid, leaves in MOVING.items()]
print("SWING", swing)
finish("north", {"lawns": lawns, "plants": plants, "pools": pools, "lamps": lamps, "solids": solids, "walk": walks, "gates": swing})
if not SHOT:
    for gid, leaves in MOVING.items():
        export_gate(gid, leaves)
