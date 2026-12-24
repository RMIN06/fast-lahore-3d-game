"""South part: cricket ground, futsal and basketball courts, car park, bike lines and the land round F Block.

Positions come from campus.json and data/details/south.json. Vehicles are only listed in the manifest
(`vehicles`); art/vehicles.py makes the models and src/realism/vehicles.ts places them.
"""
import pathlib, random, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from kit import *
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

D = details("south")
O = Vector(D["frame"]["origin"])
UX = Vector(D["frame"]["u"]).normalized()
VX = Vector((-UX.y, UX.x))
lawns, plants, lamps, solids, walk, vehicles = [], [], [], [], [], []


def W(p):
    """Car park frame (u, v) to campus (x, z)."""
    return O + UX * p[0] + VX * p[1]


def pts_of(e):
    return [Vector(p) for p in e["campus"]] if "campus" in e else [W(p) for p in e["uv"]]


def yaw_of(d):
    """three.js rotation.y (same number as the Blender z turn) that points local +x along campus direction d."""
    return math.atan2(-d.y, d.x)


def place(p, yaw=0.0, y=0.0):
    return Matrix.Translation((p[0], -p[1], y)) @ Matrix.Rotation(yaw, 4, "Z")


def flat(mat, pts, y, scale=None, hole=None):
    """Horizontal surface. `scale` = metres along the car park's u and v that one texture tile covers. `hole`: one or more loops."""
    pts = [Vector(p) for p in pts]
    area = sum(a.x * b.y - b.x * a.y for a, b in zip(pts, pts[1:] + pts[:1]))
    if area > 0:  # campus z runs down in Blender's top view
        pts.reverse()
    faces = [tuple(range(len(pts)))]
    if hole:
        holes = hole if isinstance(hole[0], list) else [hole]
        loops = [[Vector((p.x, -p.y, 0)) for p in loop] for loop in (pts, *holes)]
        pts = pts + [p for h in holes for p in h]
        up = lambda f: (pts[f[1]] - pts[f[0]]).cross(pts[f[2]] - pts[f[0]]) < 0
        faces = [tuple(f) if up(f) else tuple(f)[::-1] for f in tessellate_polygon(loops)]
    uv = [((p - O).dot(UX) / scale[0], (p - O).dot(VX) / scale[1]) for p in pts] if scale else None
    add(mat, [(p.x, -p.y, y) for p in pts], faces, uv=uv)


def letters(mat, text, size, m):
    """Flat sign lettering, centred, in the local x-y plane of `m`."""
    cu = bpy.data.curves.new("t", "FONT")
    cu.body, cu.size, cu.align_x, cu.resolution_u = text, size, "CENTER", 3
    ob = bpy.data.objects.new("t", cu)
    scene.collection.objects.link(ob)
    me = ob.to_mesh()
    add(mat, [v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons], m)
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)


def inside(p, poly_):
    hit = False
    for a, b in zip(poly_, poly_[1:] + poly_[:1]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]:
            hit = not hit
    return hit


def grown(pts, d):
    """Offset a simple polygon outwards by d (inwards when negative)."""
    pts = [Vector(p) for p in pts]
    area = sum(a.x * b.y - b.x * a.y for a, b in zip(pts, pts[1:] + pts[:1]))
    s, n, out = (1 if area > 0 else -1), len(pts), []
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        e, f = (b - a).normalized(), (c - b).normalized()
        n1, n2 = Vector((e.y, -e.x)) * s, Vector((f.y, -f.x)) * s
        m = (n1 + n2).normalized()
        out.append(b + m * d / max(0.35, m.dot(n1)))
    return out


def grass(pts, y=0.17, skirt=0.3, manifest=True):
    """Raised lawn whose edge slopes down to the soil."""
    pts = [Vector(p) for p in pts]
    flat("grass_dry", pts, y)
    low = grown(pts, skirt)
    n = len(pts)
    v = [(p.x, -p.y, y) for p in pts] + [(p.x, -p.y, 0.0) for p in low]
    area = sum(a.x * b.y - b.x * a.y for a, b in zip(pts, pts[1:] + pts[:1]))
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    add("grass_dry", v, [q[::-1] for q in f] if area < 0 else f)
    if manifest:
        lawns.append([[round(p.x, 2), round(p.y, 2)] for p in pts])


def bar(mat, a, b, w, z0, z1):
    """Upright slab between two campus points."""
    a, b = Vector(a), Vector(b)
    c, d = (a + b) / 2, b - a
    box(mat, (d.length, w, z1 - z0), (0, 0, (z0 + z1) / 2), place(c, yaw_of(d)))


def wall_solid(a, b, w, h, y=0.0):
    a, b = Vector(a), Vector(b)
    c = (a + b) / 2
    solids.append(solid(c.x, c.y, (b - a).length, w, h, yaw_of(b - a), y))


def stripe(mat, a, b, w, y):
    """Painted line on the ground."""
    a, b = Vector(a), Vector(b)
    n = Vector((-(b - a).y, (b - a).x)).normalized() * w / 2
    flat(mat, [a + n, b + n, b - n, a - n], y)


def arc_line(mat, c, r, a0, a1, w, y, n, ax=Vector((1, 0)), ay=Vector((0, 1))):
    v = []
    for i in range(n + 1):
        t = a0 + (a1 - a0) * i / n
        for q in (r - w / 2, r + w / 2):
            p = c + ax * (q * math.cos(t)) + ay * (q * math.sin(t))
            v.append((p.x, -p.y, y))
    up = (Vector(v[2]) - Vector(v[0])).cross(Vector(v[1]) - Vector(v[0])).z > 0
    f = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)]
    add(mat, v, f if up else [q[::-1] for q in f])


# ---------------------------------------------------------------- fences
def fence(pts, spec, closed=False, door=None):
    """Chain-link between steel posts with rails, on a low concrete curb. door = (segment, 0..1, width)."""
    pts = [Vector(p) for p in pts] + ([Vector(pts[0])] if closed else [])
    h, curb, r = spec["h"], spec["curb"], 0.038 if spec["h"] > 4 else 0.03
    for k, (a, b) in enumerate(zip(pts, pts[1:])):
        d, length = (b - a).normalized(), (b - a).length
        spans = [(0, length)]
        if door and door[0] == k:
            m = length * door[1]
            spans = [(0, m - door[2] / 2), (m + door[2] / 2, length)]
            for s in (-1, 1):  # taller frame round the opening
                p = a + d * (m + s * door[2] / 2)
                tube("galv", (p.x, -p.y, 0), (p.x, -p.y, min(h, 2.6)), 0.045, 6)
            q0, q1 = a + d * (m - door[2] / 2), a + d * (m + door[2] / 2)
            tube("galv", (q0.x, -q0.y, min(h, 2.35)), (q1.x, -q1.y, min(h, 2.35)), 0.035, 6)
            if h > 2.7:
                add("fence", [(q0.x, -q0.y, 2.35), (q1.x, -q1.y, 2.35), (q1.x, -q1.y, h), (q0.x, -q0.y, h)], [(0, 1, 2, 3)], uv=[(0, 2.35), (door[2], 2.35), (door[2], h), (0, h)])
                tube("galv", (q0.x, -q0.y, h), (q1.x, -q1.y, h), r * 0.85, 5)
        for s0, s1 in spans:
            if s1 - s0 < 0.4:
                continue
            p0, p1 = a + d * s0, a + d * s1
            bar("cement", p0, p1, 0.24, 0, curb)
            wall_solid(p0, p1, 0.24, h)
            n = max(1, round((s1 - s0) / spec["post"]))
            for i in range(n + 1):
                p = p0.lerp(p1, i / n)
                tube("galv", (p.x, -p.y, curb - 0.05), (p.x, -p.y, h + 0.03), r, 6)
            for z in (*spec["rails"], h, curb + 0.08):
                tube("galv", (p0.x, -p0.y, z), (p1.x, -p1.y, z), r * (0.85 if z == h else 0.6), 5)
            add("fence", [(p0.x, -p0.y, curb), (p1.x, -p1.y, curb), (p1.x, -p1.y, h), (p0.x, -p0.y, h)], [(0, 1, 2, 3)], uv=[(s0, curb), (s1, curb), (s1, h), (s0, h)])


def area_frame(name):
    """Traced quad as (origin, along, across, length, width) with its long side first; origin is the north-west corner."""
    q = sorted((Vector(p) for p in AREAS[name]), key=lambda p: p.y)
    nw, ne = sorted(q[:2], key=lambda p: p.x)
    sw, se = sorted(q[2:], key=lambda p: p.x)
    along, down = ((ne - nw) + (se - sw)) / 2, ((sw - nw) + (se - ne)) / 2
    return nw, along, down, (nw, ne, se, sw)


def shelter(p, yaw):
    """Blue team bench under a curved roof; the open side looks along local -y."""
    m = place(p, yaw, 0.08)
    w, prof = 3.6, []
    for i in range(9):
        t = math.radians(-8 + 118 * i / 8)
        prof.append((0.62 - 1.25 * math.sin(max(0, t)) * 1.02 if t > 0 else 0.62, 1.35 + 0.98 * (1 - math.cos(max(0, t))) if i else 0.95))
    prof = [(0.62, 0.95), (0.62, 1.5), (0.58, 1.8), (0.46, 2.06), (0.26, 2.25), (0.0, 2.36), (-0.3, 2.41), (-0.62, 2.4), (-0.86, 2.36)]
    v = [(x, y, z) for x in (-w / 2, w / 2) for y, z in prof]
    n = len(prof)
    f = [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
    add("sign", v, f, m)
    add("sign", [(x, y - 0.012, z - 0.012) for x, y, z in v], [q[::-1] for q in f], m)
    for x in (-w / 2, 0, w / 2):
        pipe("blue", [(x, y - 0.02, z - 0.02) for y, z in prof], 0.022, 5, m)
        tube("blue", m @ Vector((x, 0.62, 0)), m @ Vector((x, 0.62, 1.0)), 0.03, 6)
        tube("blue", m @ Vector((x, -0.1, 0)), m @ Vector((x, -0.1, 0.45)), 0.022, 5)
        tube("blue", m @ Vector((x, 0.62, 0.42)), m @ Vector((x, -0.1, 0.42)), 0.02, 5)
    for k in range(3):
        box("blue", (w, 0.17, 0.035), (0, 0.0 + k * 0.2, 0.46), m)
    c = m @ Vector((0, 0.25, 0))
    solids.append(solid(c.x, -c.y, w, 0.9, 2.4, yaw))


def striped_post(p, h, r, bands, m=None):
    for i in range(bands):
        a, b = Vector((p[0], p[1], p[2] + h * i / bands)), Vector((p[0], p[1], p[2] + h * (i + 1) / bands))
        if m:
            a, b = m @ a, m @ b
        tube("white" if i % 2 else "frame", a, b, r, 8)


def ground_quad(o, a, b, u0, v0, u1, v1):
    return [o + a * u0 + b * v0, o + a * u1 + b * v0, o + a * u1 + b * v1, o + a * u0 + b * v1]


def on_side(quad, side, t):
    """Point at share t along one side of a (nw, ne, se, sw) quad, with the direction into the quad."""
    nw, ne, se, sw = quad
    a, b = {"n": (nw, ne), "s": (sw, se), "w": (nw, sw), "e": (ne, se)}[side]
    c = (nw + ne + se + sw) / 4
    p = a.lerp(b, t)
    d = (b - a).normalized()
    n = Vector((-d.y, d.x))
    return p, d, n if n.dot(c - p) > 0 else -n


SIDE = {"n": 0, "e": 1, "s": 2, "w": 3}


def court_fence(quad, spec):
    s, door = spec["fence"], spec["door"]
    t = door["at"] if door["side"] in "ne" else 1 - door["at"]
    fence(quad, s, True, (SIDE[door["side"]], t, door["w"]))


def court_shelters(quad, spec):
    for side, t in spec["shelters"]:
        p, d, n = on_side(quad, side, t)
        q = p + n * 0.95
        shelter(q, yaw_of(d) if place((0, 0), yaw_of(d)).to_3x3() @ Vector((0, -1, 0)) @ Vector((n.x, -n.y, 0)) > 0 else yaw_of(-d))


# ---------------------------------------------------------------- 0. where the curved car ramp opens the ground (built in 12)
CR = D["car_ramp"]
RC, RR, RL = W(CR["uv"]), CR["radius"], CR["levels"]


def ramp_at(r, s):
    """Campus point r metres from the middle of the light well. The place along the ramp, s, counts metres before the
    turn while it is negative, then degrees round the well, starting in the west and going over south."""
    a = math.radians(max(s, 0))
    return RC + (VX * math.sin(a) - UX * math.cos(a)) * r + VX * min(s, 0)


EDGE = RR["outer"] + 0.2, RR["inner"] - 0.4  # the ground stops under the copings
MOUTH = 360 - math.degrees(math.acos(EDGE[1] / EDGE[0]))  # where the circle meets the inner side of the way in
ramp_hole = [ramp_at(EDGE[0], s) for s in (-CR["approach"], *range(0, int(MOUTH), 5), MOUTH)] + [ramp_at(EDGE[1], -CR["approach"])]
assert all(inside(p, CR["soil_hole"]) for p in ramp_hole), "car_ramp.soil_hole (used by art/north.py) is smaller than the ramp"

# ---------------------------------------------------------------- 1. open ground, pavers, lawns
indoors = [Vector(p) for p in D["base"]["indoors"]["F"]]  # the stairs of F Block go down through the ground
flat("grass_dry", D["base"]["campus"], D["base"]["y"], hole=[ramp_hole, indoors, [Vector(p) for p in details("extras")["gym"]["soil_hole"]]])  # and the steps down to the gym
for e in D["pavers"]["areas"]:
    flat("carpark", pts_of(e), e.get("y", D["pavers"]["y"]), (1, 1), ramp_hole if e["id"] == "car-park" else None)
for u0, v0, u1, v1 in D["pavers"]["bands"]["uv"]:  # reddish rows that divide the yard
    flat("zigzag_red", [W(p) for p in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))], D["pavers"]["y"] + 0.012, (1, 1))
for e in D["concrete"]["areas"]:
    flat("concrete_pale", pts_of(e), D["concrete"]["y"])
for e in D["lawns"]["list"]:
    grass(pts_of(e))


def slope_at_gate(e):
    """Small concrete slope one goes up behind a gate: rows of (metres from the wall line into the campus, height)."""
    g = next(g for g in campus["gates"] if g["id"] == e["gate"])
    h = math.radians(g["heading"])
    n, c = Vector((math.sin(h), -math.cos(h))), Vector(g["position"])
    r, w = Vector((-n.y, n.x)), e["w"] / 2
    at_ = lambda s, d: c + r * s + n * d
    rows = [(d, y, [at_(s, d) for s in (-w, w)]) for d, y in e["rows"]]
    for (d0, y0, (a, b)), (d1, y1, (f, q)) in zip(rows, rows[1:]):
        v = [(p.x, -p.y, y) for p, y in ((a, y0), (b, y0), (q, y1), (f, y1))] + [(p.x, -p.y, -0.03) for p in (a, b, q, f)]
        add("concrete_pale", v, [(3, 2, 1, 0) if (Vector(v[1]) - Vector(v[0])).cross(Vector(v[3]) - Vector(v[0])).z < 0 else (0, 1, 2, 3)])
        add("concrete_pale", v, [(5, 6, 2, 1), (7, 4, 0, 3)])
        k = max(1, math.ceil(abs(y1 - y0) / 0.02))
        for i in range(k):  # flat strips to walk on, each as high as its middle
            d, f_ = d0 + (d1 - d0) * i / k, d0 + (d1 - d0) * (i + 1) / k
            if f_ > 0:
                walk.append({"polygon": [[round(p.x, 2), round(p.y, 2)] for p in (at_(-w, d), at_(w, d), at_(w, f_), at_(-w, f_))], "y": round(y0 + (y1 - y0) * (i + 0.5) / k, 3)})


slope_at_gate(D["slope"])


def zigzag_walk(a, b, grey, red, y):
    """Two-colour walk. The joint follows whole pavers of the texture (0.2 x 0.1 m, every second course shifted by half)."""
    d = (b - a).normalized()
    n = Vector((-d.y, d.x))  # west of a walk that runs south
    for j in range(int((b - a).length / 0.1)):
        t = 0.2 * (0, 0, 1, 1, 1, 0)[j % 6] - 0.1 * (j % 2 == 0)
        for mat, t0, t1 in (("zigzag", -grey, t), ("zigzag_red", t, red)):
            q = [(s, w) for s, w in ((j * 0.1, t0), (j * 0.1, t1), (j * 0.1 + 0.1, t1), (j * 0.1 + 0.1, t0))]
            p = [a + d * s + n * w for s, w in q]
            add(mat, [(c.x, -c.y, y) for c in p], [(0, 1, 2, 3)], uv=[(w, s) for s, w in q])


for e in D["zigzag_walks"]["list"]:
    zigzag_walk(*(W(p) for p in e["joint"]), e["grey"], e["red"], D["zigzag_walks"]["y"])


def kerb(a, b, painted=False):
    a, b = Vector(a), Vector(b)
    w, top = D["kerbs"]["w"], D["kerbs"]["top"]
    if painted:
        n = max(1, round((b - a).length / 0.6))
        for i in range(n):
            bar("yellow" if i % 2 else "frame", a.lerp(b, i / n), a.lerp(b, (i + 1) / n), w, 0, top)
    else:
        bar("cement", a, b, w, 0, top)
    s = Vector((-(b - a).y, (b - a).x)).normalized() * w / 2
    walk.append({"polygon": [[round(p.x, 2), round(p.y, 2)] for p in (a + s, b + s, b - s, a - s)], "y": top})


for line in [[W(p) for p in q] for q in D["kerbs"]["uv"]] + [[Vector(p) for p in q] for q in D["kerbs"]["campus"]]:
    for a, b in zip(line, line[1:]):
        kerb(a, b)
for a, b in D["kerbs"]["painted"]:
    kerb(W(a), W(b), True)

# ---------------------------------------------------------------- 2. cricket ground
C = D["cricket"]
field = [W(p) for p in D["lawns"]["cricket"]["uv"]]
grass(field, 0.17, D["lawns"]["cricket"]["skirt"], manifest=False)
PT = C["pitch"]
pl, pw, py = PT["length"] / 2, PT["width"] / 2, math.radians(PT["yaw"])
PX, PY = UX * math.cos(py) - VX * math.sin(py), VX * math.cos(py) + UX * math.sin(py)  # along the pitch, across it
pyaw = yaw_of(PX)


def on_pitch(a, b):
    """Metres from the middle of the slab along the pitch (towards its north-east end) and across it, to campus (x, z).
    The same steps as cricketCourt in src/minigames/sports/courts.ts."""
    return W(PT["uv"]) + PX * a + PY * b


def clipped(pts, n, d):
    """The part of a convex polygon where n.p <= d."""
    out = []
    for a, b in zip(pts, pts[1:] + pts[:1]):
        da, db = a.dot(n) - d, b.dot(n) - d
        if da <= 0:
            out.append(a)
        if da * db < 0:
            out.append(a.lerp(b, da / (da - db)))
    return out


half, mid_ = PT["stumps"] / 2, PT["shift"]
# Blades grow round the slab and the worn ground up to the bowler's wicket: four pieces that share their edges.
p0, a0, a1_ = W(PT["uv"]), -pl, max(pl, mid_ + half + 1.4)
strip = clipped(clipped(field, PY, p0.dot(PY) + pw), -PY, pw - p0.dot(PY))
for piece in (clipped(field, PY, p0.dot(PY) - pw), clipped(field, -PY, -p0.dot(PY) - pw),
              clipped(strip, PX, p0.dot(PX) + a0), clipped(strip, -PX, -p0.dot(PX) - a1_)):
    if len(piece) > 2 and abs(sum(a.x * b.y - b.x * a.y for a, b in zip(piece, piece[1:] + piece[:1]))) > 1:
        lawns.append([[round(c, 2) for c in p] for p in piece])
rng = random.Random(3)
ragged = [(s * pl * (i / 9) if t else s * pl, t * (pw + rng.uniform(-0.06, 0.1))) for s, t, ks in ((-1, -1, range(9, 0, -1)), (1, -1, range(0, 10)), (1, 1, range(9, 0, -1)), (-1, 1, range(0, 10))) for i in ks]
flat("concrete_pale", [on_pitch(*p) for p in ragged], 0.182)
walk.append({"polygon": [[round(c, 2) for c in on_pitch(*p)] for p in ((-pl, -pw), (pl, -pw), (pl, pw), (-pl, pw))], "y": 0.18})
for s in (-1, 1):
    x = mid_ + s * half
    for a, b in (((x, -1.32), (x, 1.32)), ((x - s * 1.22, -1.45), (x - s * 1.22, 1.45)),
                 ((x + s * (1.0 if abs(x + s) < pl else 0.45), -1.32), (x - s * 1.22, -1.32)), ((x + s * (1.0 if abs(x + s) < pl else 0.45), 1.32), (x - s * 1.22, 1.32))):
        stripe("line", on_pitch(*a), on_pitch(*b), 0.05, 0.187)
    if s == C["block"]["end"]:
        # A concrete block is the wicket here. The mini-game leaves block and stumps out of the picture while it
        # shows its own (src/minigames/cricket/game.ts cuts "cream" and "cement"): keep it within 0.24 m of (x, 0).
        bw, bd, bh = C["block"]["size"]
        box("cement", (bw, bd, bh), (0, 0, 0.16 + bh / 2), place(on_pitch(x, 0), pyaw + 0.06))
        solids.append(solid(*on_pitch(x, 0), bw, bd, bh, pyaw, 0.17))
        continue
    for k in (-1, 0, 1):
        p = on_pitch(x, k * 0.1)
        tube("cream", (p.x, -p.y, 0.17), (p.x, -p.y, 0.88), 0.019, 6)
    bar("cream", on_pitch(x, -0.11), on_pitch(x, 0.11), 0.022, 0.878, 0.9)
    solids.append(solid(*on_pitch(x, 0), 0.12, 0.26, 0.9, pyaw, 0.17))
for i, (u, v, ru, rv, *turn) in enumerate(C["bare"] + D["lawns"]["worn"]):  # turn: degrees from u towards north
    n, k = 16, 1.4
    c = W((u, v))
    ring_ = [(math.cos(math.tau * j / n) * k, math.sin(math.tau * j / n) * k) for j in range(n)]
    w = math.radians(turn[0] if turn else 0)
    ru_, rv_ = UX * math.cos(w) - VX * math.sin(w), VX * math.cos(w) + UX * math.sin(w)
    q = [c + ru_ * (ru * a) + rv_ * (rv * b) for a, b in ring_]
    y = 0.176 + 0.0006 * (i % 4)
    add("bare", [(p.x, -p.y, y) for p in q][::-1], [tuple(range(n))], uv=ring_[::-1])
# Worn white boundary line, only where there is grass: behind the block the fences of the courts are the boundary.
loop = [W(p) for p in C["boundary"]["uv"]]
rim_ = grown(field, -0.4)
for a, b in zip(loop, loop[1:] + loop[:1]):
    n = max(1, round((b - a).length / 1.5))
    for i in range(n):
        p, q = a.lerp(b, i / n), a.lerp(b, (i + 1) / n)
        if inside(p, rim_) and inside(q, rim_):
            stripe("line", p, q, C["boundary"]["width"], 0.18)
for u, v, a in C["bricks"]:
    box("terracotta", (0.23, 0.11, 0.075), (0, 0, 0.21), place(W((u, v)), math.radians(a)))
for g in C["rusty_goals"]:
    m, w, h, d = place(W(g["uv"]), yaw_of(UX) + math.radians(g["yaw"]), 0.17), g["w"], g["h"], g["d"]
    bars = [((-w / 2, 0, 0), (-w / 2, 0, h)), ((w / 2, 0, 0), (w / 2, 0, h)), ((-w / 2, 0, h), (w / 2, 0, h))]
    if d:
        bars += [((s * w / 2, 0, h), (s * w / 2, d, 0.03)) for s in (-1, 1)] + [((s * w / 2, 0, 0.03), (s * w / 2, d, 0.03)) for s in (-1, 1)]
        bars += [((-w / 2, d, 0.03), (w / 2, d, 0.03)), ((-w / 2, d * 0.5, h * 0.5), (w / 2, d * 0.5, h * 0.5)), ((0, 0, h), (0, d, 0.03))]
    for a, b in bars:
        tube("rust", m @ Vector(a), m @ Vector(b), 0.03, 6)
    for s in (-1, 1):
        q = m @ Vector((s * w / 2, d / 2, 0))
        solids.append(solid(q.x, -q.y, 0.12, max(0.12, d), h, yaw_of(UX) + math.radians(g["yaw"]), 0.17))
vb = C["volleyball"]
m = place(W(vb["uv"]), yaw_of(UX), 0.17)
for s in (-1, 1):
    tube("rust", m @ Vector((s * vb["w"] / 2, 0, 0)), m @ Vector((s * vb["w"] / 2, 0, vb["h"] + 0.1)), 0.04, 7)
    q = m @ Vector((s * vb["w"] / 2, 0, 0))
    solids.append(solid(q.x, -q.y, 0.15, 0.15, 2.4, 0, 0.17))
sag = [(-0.5 + i / 6) for i in range(7)]
v = [(t * vb["w"], 0, vb["h"] - top - 0.12 * (1 - 4 * t * t)) for top in (0.95, 0) for t in sag]
add("goal_net", v, [(i, i + 1, 8 + i, 7 + i) for i in range(6)], m, uv=[(q[0], q[2]) for q in v])
pipe("white", [(t * vb["w"], 0, vb["h"] - 0.12 * (1 - 4 * t * t)) for t in sag], 0.022, 4, m)

# ---------------------------------------------------------------- 3. futsal court
F = D["futsal"]
nw, along, down, quad = area_frame(F["area"])
a1, d1, L, Wd = along.normalized(), down.normalized(), along.length, down.length
ap = F["apron"]
apron = (nw - a1 * ap["w"] - d1 * ap["n"], quad[1] + a1 * ap["e"] - d1 * ap["n"], quad[2] + a1 * ap["e"] + d1 * ap["s"], quad[3] - a1 * ap["w"] + d1 * ap["s"])
flat("concrete_pale", apron, 0.075)
n = F["stripes"]
for i in range(n):
    flat("turf_dark" if i % 2 else "turf_light", ground_quad(nw, along, down, i / n, 0, (i + 1) / n, 1), 0.088)
lw, y = F["line"], 0.094
o = nw + a1 * 0.45 + d1 * 0.45
pl_, pw_ = L - 0.9, Wd - 0.9
at_ = lambda x, z: o + a1 * x + d1 * z
for a, b in (((0, 0), (pl_, 0)), ((pl_, 0), (pl_, pw_)), ((pl_, pw_), (0, pw_)), ((0, pw_), (0, 0)), ((pl_ / 2, 0), (pl_ / 2, pw_))):
    stripe("line", at_(*a), at_(*b), lw, y)
arc_line("line", at_(pl_ / 2, pw_ / 2), 2.6, 0, math.tau, lw, y + 0.001, 40, a1, d1)
g = F["goal"]
for x, s in ((0, 1), (pl_, -1)):
    r = 4.6
    for z, k in ((pw_ / 2 - g["w"] / 2, -1), (pw_ / 2 + g["w"] / 2, 1)):
        arc_line("line", at_(x, z), r, 0, math.pi / 2, lw, y + 0.001, 14, a1 * s, d1 * k)
    stripe("line", at_(x + s * r, pw_ / 2 - g["w"] / 2), at_(x + s * r, pw_ / 2 + g["w"] / 2), lw, y + 0.001)
    stripe("line", at_(x + s * 7.2, pw_ / 2 - 0.1), at_(x + s * 7.2, pw_ / 2 + 0.1), 0.2, y + 0.001)
    # Striped goal: posts, bar, ground frame and nets.
    m = place(at_(x, pw_ / 2), yaw_of(a1 * -s), 0.088)
    w, h, d = g["w"] / 2, g["h"], g["d"]
    for q in (-1, 1):
        striped_post((0, q * w, 0), h, 0.045, 8, m)
        pipe("galv", [(0.03, q * w, h), (0.35, q * w, h - 0.02), (d, q * w, 0.04), (0, q * w, 0.04)], 0.018, 5, m)
        add("goal_net", [(0, q * w, 0), (0, q * w, h), (0.35, q * w, h), (d, q * w, 0)], [(0, 1, 2, 3)], m, uv=[(0, 0), (0, h), (0.35, h), (d, 0)])
        p = m @ Vector((d / 2, q * w, 0))
        solids.append(solid(p.x, -p.y, d, 0.1, h, yaw_of(a1 * -s)))
    for i in range(12):
        tube("white" if i % 2 else "frame", m @ Vector((0, -w + 2 * w * i / 12, h)), m @ Vector((0, -w + 2 * w * (i + 1) / 12, h)), 0.045, 8)
    tube("galv", m @ Vector((d, -w, 0.04)), m @ Vector((d, w, 0.04)), 0.02, 5)
    add("goal_net", [(0, -w, h), (0, w, h), (0.35, w, h), (0.35, -w, h), (d, w, 0), (d, -w, 0)], [(0, 1, 2, 3), (3, 2, 4, 5)], m, uv=[(-w, 0), (w, 0), (w, 0.35), (-w, 0.35), (w, 2.5), (-w, 2.5)])
    p = m @ Vector((d, 0, 0))
    solids.append(solid(p.x, -p.y, 0.1, 2 * w, h, yaw_of(a1 * -s)))
court_fence(apron, F)
court_shelters(apron, F)

# ---------------------------------------------------------------- 4. basketball court
B = D["basketball"]
_, _, _, quad = area_frame(B["area"])
quad = [Vector(p) for p in quad]
quad = tuple(grown(quad, -B["inset"]))
flat("concrete_pale", quad, 0.075)
nw, ne, se, sw = quad
top, bottom = (nw + ne) / 2, (sw + se) / 2
c = (top + bottom) / 2
lng, crs = (bottom - top).normalized(), None
crs = Vector((-lng.y, lng.x))
hw, hl = B["court"][0] / 2, B["court"][1] / 2
at_ = lambda x, z: c + crs * x + lng * z
lw, y = B["line"], 0.082
for a, b in (((-hw, -hl), (hw, -hl)), ((hw, -hl), (hw, hl)), ((hw, hl), (-hw, hl)), ((-hw, hl), (-hw, -hl)), ((-hw, 0), (hw, 0))):
    stripe("line", at_(*a), at_(*b), lw, y)
arc_line("line", c, 1.8, 0, math.tau, lw, y + 0.001, 32, crs, lng)
flat("court", [c + crs * (1.77 * math.cos(math.tau * i / 24)) + lng * (1.77 * math.sin(math.tau * i / 24)) for i in range(24)], 0.079)
for s in (-1, 1):
    key = [at_(-1.83, s * hl), at_(1.83, s * hl), at_(1.83, s * (hl - 5.6)), at_(-1.83, s * (hl - 5.6))]
    flat("court", key, 0.079)
    for a, b in zip(key, key[1:]):
        stripe("line", a, b, lw, y)
    stripe("line", key[3], key[0], lw, y)
    arc_line("line", at_(0, s * (hl - 5.6)), 1.8, 0, math.pi, lw, y + 0.001, 18, crs, lng * -s)
    arc_line("line", at_(0, s * (hl - 1.2)), 6.2, 0.02, math.pi - 0.02, lw, y + 0.001, 26, crs, lng * -s)
    # Hoop: padded striped post outside the line, arm, clear board, orange ring and net.
    m = place(at_(0, s * (hl + 0.75)), yaw_of(lng * -s), 0.075)
    for i in range(6):
        box("frame" if i % 2 else "white", (0.3, 0.3, 0.36), (0, 0, 0.18 + i * 0.36), m)
    tube("galv", m @ Vector((0, 0, 2.1)), m @ Vector((0, 0, 3.05)), 0.075, 8)
    for i in range(4):
        tube("frame" if i % 2 else "white", m @ Vector((0.3 * i, 0, 3.02 + 0.03 * i)), m @ Vector((0.3 * (i + 1), 0, 3.05 + 0.03 * i)), 0.085, 8)
    tube("galv", m @ Vector((0, 0, 2.5)), m @ Vector((1.1, 0, 2.95)), 0.03, 6)
    box("white", (0.02, 1.8, 1.05), (1.23, 0, 3.42), m)
    for y0, z0, y1, z1 in ((-0.9, 2.9, 0.9, 2.95), (-0.9, 3.9, 0.9, 3.95), (-0.9, 2.9, -0.85, 3.95), (0.85, 2.9, 0.9, 3.95), (-0.3, 3.05, 0.3, 3.09), (-0.3, 3.47, 0.3, 3.51), (-0.3, 3.05, -0.26, 3.51), (0.26, 3.05, 0.3, 3.51)):
        box("maroon", (0.034, y1 - y0, z1 - z0), (1.23, (y0 + y1) / 2, (z0 + z1) / 2), m)
    hoop = [(1.24 + 0.15 + 0.225 + 0.23 * math.cos(math.tau * i / 14), 0.23 * math.sin(math.tau * i / 14), 3.05) for i in range(15)]
    pipe("terracotta", hoop, 0.011, 5, m)
    box("terracotta", (0.16, 0.12, 0.03), (1.32, 0, 3.04), m)
    low = [(1.615 + (p[0] - 1.615) * 0.6, p[1] * 0.6, 2.62) for p in hoop]
    add("goal_net", hoop + low, [(i, i + 1, 16 + i, 15 + i) for i in range(14)], m, uv=[(i * 0.103, 0) for i in range(15)] + [(i * 0.103, 0.43) for i in range(15)])
    p = m @ Vector((0, 0, 0))
    solids.append(solid(p.x, -p.y, 0.32, 0.32, 3, yaw_of(lng * -s)))
court_fence(quad, B)
court_shelters(quad, B)

# ---------------------------------------------------------------- 5. bike yard with its shade
Y = D["bike_yard"]
_, _, _, quad = area_frame(Y["area"])
quad = tuple(grown([Vector(p) for p in quad], -Y["inset"]))
flat("carpark", quad, 0.05, (2.3, 1.25))
court_fence(quad, Y)
nw, ne, se, sw = quad


def in_yard(s, t):
    return nw.lerp(ne, s).lerp(sw.lerp(se, s), t)


S = Y["shade"]
a, b = in_yard(*S["from"]), in_yard(*S["to"])
m, length = place((a + b) / 2, yaw_of(b - a), 0.05), (b - a).length
deep, h = S["deep"] / 2, S["h"]
n = 7
for i in range(n):
    x = -length / 2 + length * i / (n - 1)
    tube("galv", m @ Vector((x, 0, 0)), m @ Vector((x, 0, h + 0.12)), 0.05, 7)
    tube("galv", m @ Vector((x, -deep, h + 0.02)), m @ Vector((x, deep, h + 0.42)), 0.03, 5)
    tube("galv", m @ Vector((x, 0, h - 0.55)), m @ Vector((x, -deep * 0.6, h + 0.06)), 0.02, 5)
    tube("galv", m @ Vector((x, 0, h - 0.55)), m @ Vector((x, deep * 0.6, h + 0.3)), 0.02, 5)
    p = m @ Vector((x, 0, 0))
    solids.append(solid(p.x, -p.y, 0.12, 0.12, h, 0))
for t in (-0.92, 0, 0.92):
    tube("galv", m @ Vector((-length / 2 - 0.2, t * deep, h + 0.25 + 0.2 * t)), m @ Vector((length / 2 + 0.2, t * deep, h + 0.25 + 0.2 * t)), 0.025, 5)
for t in S["lights"]:  # small lights under the middle pipe
    x = -length / 2 + length * t
    box("frame", (0.62, 0.14, 0.06), (x, 0, h + 0.2), m)
    box("lamp", (0.54, 0.09, 0.04), (x, 0, h + 0.155), m)
    p = m @ Vector((x, 0.5, 0))
    lamps.append([round(p.x, 2), h, round(-p.y, 2)])
ribs = int(length / 0.36)
rows = [[(-length / 2 - 0.3 + (length + 0.6) * i / ribs, t * (deep + 0.15), h + 0.3 + 0.2 * t + (0.022 if i % 2 else 0)) for i in range(ribs + 1)] for t in (-1, 1)]
k = ribs + 1
f = [(i, i + 1, k + i + 1, k + i) for i in range(ribs)]
add("canopy", rows[0] + rows[1], f, m)
add("canopy", [(x, y, z - 0.012) for x, y, z in rows[0] + rows[1]], [q[::-1] for q in f], m)

# ---------------------------------------------------------------- 6. free-standing fences and the swing gate
for r in D["fences"]["runs"]:
    fence([W(p) for p in r["uv"]], r)
G = D["fences"]["gate"]
for (u, v), angle, s in zip(G["hinges"], G["open"], (1, -1)):
    h, w = G["h"], G["leaf"]
    # Leaves start closed across the lane and swing towards the car park.
    d = (VX * s * math.cos(math.radians(angle)) + UX * math.sin(math.radians(angle))).normalized()
    a, b = W((u, v)), W((u, v)) + d * w
    P = lambda p, z: (p.x, -p.y, z)
    tube("galv", P(a, 0), P(a, h + 0.25), 0.07, 8)
    q = a + d * 0.12
    for p, z0, z1 in ((q, 0.12, h), (b, 0.12, h), (q.lerp(b, 0.5), 0.12, h)):
        tube("galv", P(p, z0), P(p, z1), 0.032, 6)
    for z in (0.12, h * 0.36, h * 0.68, h):
        tube("galv", P(q, z), P(b, z), 0.03, 6)
    tube("galv", P(q, 0.12), P(b, h * 0.36), 0.02, 5)
    add("fence", [P(q, 0.12), P(b, 0.12), P(b, h), P(q, h)], [(0, 1, 2, 3)], uv=[(0, 0), (w, 0), (w, h), (0, h)])
    wall_solid(a, b, 0.12, h)
    box("cement", (0.42, 0.42, 0.6), (0, 0, 0.3), place(a, yaw_of(UX)))

# ---------------------------------------------------------------- 6b. concrete lane along the south side of block D
LD = D["lane_d"]
wall_ = [Vector(p) for p in LD["wall"]]
LX = (wall_[1] - wall_[0]).normalized()  # along the wall, away from the road
LN = Vector((-LX.y, LX.x)) * (1 if Vector((-LX.y, LX.x)).y > 0 else -1)  # away from the wall
lane = lambda t, out: wall_[0] + LX * t + LN * out
end = (wall_[-1] - wall_[0]).dot(LX)
rim = [lane(end, LD["wide"]), lane(0, LD["wide"])]
flat("concrete_pale", [*wall_, *rim], LD["y"])
for a, b in ((rim[0], rim[1]), (wall_[-1], rim[0]), (rim[1], wall_[0])):
    bar("cement", a, b, 0.12, 0, LD["y"] + 0.012)
walk.append({"polygon": [[round(p.x, 3), round(p.y, 3)] for p in [*wall_, *rim]], "y": LD["y"]})
FE, FR = LD["fence"], LD["frame"]
for t0, t1 in FE["runs"]:
    fence([lane(t0, FE["at"]), lane(t1, FE["at"])], FE)
    n = max(1, round((t1 - t0) / FR["post"]))
    posts = [lane(t0 + (t1 - t0) * i / n, FR["at"]) for i in range(n + 1)]
    for p in posts:
        tube("pipe_teal", (p.x, -p.y, 0), (p.x, -p.y, FR["h"]), 0.034, 7)
    tube("pipe_teal", (posts[0].x, -posts[0].y, FR["h"]), (posts[-1].x, -posts[-1].y, FR["h"]), 0.034, 7)
for t in LD["lights"]:  # small lights under the top pipe of the frame: the lane is black at night without them
    p = lane(t, FR["at"] - 0.05)
    m = place(p, yaw_of(LX), FR["h"])
    box("frame", (0.5, 0.14, 0.05), (0, 0, -0.055), m)
    box("lamp", (0.42, 0.08, 0.04), (0, 0, -0.1), m)
    p = lane(t, FR["at"] - 0.7)
    lamps.append([round(p.x, 2), FR["h"], round(p.y, 2)])
for t in LD["acs"]:
    FU_ = lane(t, 0.36)
    D["furniture"]["ac_units"].append({"campus": [FU_.x, FU_.y], "yaw": math.degrees(yaw_of(-LX) - yaw_of(UX))})
lane_plants = []
for kind, t, out, s in LD["pits"]:
    p = lane(t, out)
    flat("soil", [p + Vector((math.cos(math.tau * k / 14), math.sin(math.tau * k / 14))) * (0.62 if kind == "mango" else 0.55 * s) for k in range(14)], LD["y"] + 0.006)
    for k in range(1 if kind == "mango" else 3):  # a round bush is three balls grown together
        q = p + (LX * (0.34 * (k - 1)) + LN * (0.12 if k == 1 else -0.1)) * s if kind != "mango" else p
        lane_plants.append({"kind": "mango" if kind == "mango" else "ball", "x": round(q.x, 2), "z": round(q.y, 2), "y": round(LD["y"] - (0 if kind == "mango" else 0.22), 2), "s": round(s * (1 if k != 1 else 1.12), 2), "r": round(t * 1.7 + k * 2.1, 2)})
    if kind != "mango":
        solids.append(solid(p.x, p.y, 1.1 * s, 0.8 * s, 1.2, yaw_of(LX), 0))
plants += lane_plants

# ---------------------------------------------------------------- 7. floodlights, bins, AC units, benches, kerb blocks
FU = D["furniture"]
for e in FU["floodlights"]:
    p = Vector(e["campus"]) if "campus" in e else W(e["uv"])
    m, h = place(p, math.radians(e["yaw"])), FU["floodlight_h"]
    box("cement", (0.62, 0.62, 0.42), (0, 0, 0.21), m)
    pipe("galv", [(0, 0, 0.3), (0, 0, h * 0.5), (0, 0, h)], [0.105, 0.08, 0.055], 8, m)
    box("galv", (0.06, 1.25, 0.06), (0, 0, h - 0.55), m)
    box("galv", (0.06, 1.25, 0.06), (0, 0, h), m)
    box("cement", (0.22, 0.3, 0.42), (0.0, 0.2, 1.25), m)
    for z in (h - 0.42, h + 0.13):
        for y_ in (-0.38, 0.38):
            t = m @ Matrix.Translation((0.14, y_, z)) @ Matrix.Rotation(math.radians(38), 4, "Y")
            box("frame", (0.2, 0.52, 0.38), (0, 0, 0), t)
            v = [(0.105, a * 0.23, b * 0.16) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            add("lamp", v, [(0, 1, 2, 3)], t)
    q = m @ Vector((1.6, 0, FU["floodlight_light"]))  # in the beam, not at the head: from 9 m nothing would reach the grass
    lamps.append([round(q.x, 2), round(q.z, 2), round(-q.y, 2)])
    solids.append(solid(p.x, p.y, 0.6, 0.6, 3, math.radians(e["yaw"])))


def somewhere(e):
    return Vector(e["campus"]) if "campus" in e else W(e["uv"])


for e in FU["bins"]:
    p, yaw = somewhere(e), yaw_of(UX) + math.radians(e["yaw"])
    m = place(p, yaw, 0.05)
    lo, hi = (0.21, 0.23, 0.12), (0.27, 0.32, 0.95)
    v = [(a * s[0], b * s[1], s[2]) for s in (lo, hi) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    add("blue", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
    v = [(a * 0.29, b * 0.34, z + (0.05 if b > 0 else 0)) for z in (0.95, 1.01) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    add("blue", v, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
    tube("blue", m @ Vector((-0.27, 0.38, 0.98)), m @ Vector((0.27, 0.38, 0.98)), 0.018, 5)
    for s in (-1, 1):
        tube("rubber", m @ Vector((s * 0.24, 0.2, 0.1)), m @ Vector((s * 0.29, 0.2, 0.1)), 0.1, 10)
    solids.append(solid(p.x, p.y, 0.6, 0.7, 1.0, yaw))
for e in FU["ac_units"]:
    p, yaw = somewhere(e), yaw_of(UX) + math.radians(e["yaw"])
    m = place(p, yaw, 0.08)
    box("cement", (0.95, 0.42, 0.1), (0, 0, 0.05), m)
    box("white", (0.86, 0.32, 0.6), (0, 0, 0.42), m)
    lathe("frame", [(0.23, 0), (0.23, 0.012), (0, 0.012)], 16, m @ Matrix.Translation((-0.12, -0.16, 0.42)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    for r in (0.08, 0.15, 0.22):
        pipe("white", [(-0.12 + r * math.cos(math.tau * i / 12), -0.178, 0.42 + r * math.sin(math.tau * i / 12)) for i in range(13)], 0.005, 3, m)
    for k_ in range(5):
        box("frame", (0.14, 0.008, 0.012), (0.3, -0.162, 0.26 + k_ * 0.08), m)
    solids.append(solid(p.x, p.y, 0.95, 0.42, 0.8, yaw))
for e in FU["benches"]:
    p, yaw = somewhere(e), yaw_of(UX) + math.radians(e["yaw"])
    bench(p.x, p.y, yaw)
    solids.append(solid(p.x, p.y, 1.5, 0.6, 0.9, yaw, 0.17))
for u, v, a in FU["yellow_blocks"]:
    m = place(W((u, v)), yaw_of(UX) + math.radians(a), 0.05)
    for i in range(4):
        box("yellow" if i % 2 else "frame", (0.45, 0.2, 0.22), (-0.675 + 0.45 * i, 0, 0.11), m)
    solids.append(solid(*W((u, v)), 1.8, 0.2, 0.25, yaw_of(UX) + math.radians(a)))

# ---------------------------------------------------------------- 7b. rope line between car park and lawn, lanterns on the lawn
RP = D["rope_line"]
for a, b in RP["runs"]:
    a, b = W(a), W(b)
    n = max(1, round((b - a).length / RP["post"]))
    posts = [a.lerp(b, i / n) for i in range(n + 1)]
    for p in posts:
        lathe("cement", [(0.19, 0), (0.19, 0.05), (0.12, 0.11), (0.03, 0.13)], 10, place(p, 0, 0.05))
        for z0, z1, mat in ((0.12, 0.62, "frame"), (0.62, RP["h"], "yellow")):
            tube(mat, (p.x, -p.y, z0 + 0.05), (p.x, -p.y, z1 + 0.05), 0.024, 7)
    for p, q in zip(posts, posts[1:]):
        for h in RP["ropes"]:
            pipe("cream", [(p.x + (q.x - p.x) * t, -(p.y + (q.y - p.y) * t), 0.05 + h - RP["sag"] * 4 * t * (1 - t)) for t in (k / 6 for k in range(7))], 0.013, 4)
    d = (b - a).normalized() * 0.15
    wall_solid(a - d, b + d, 0.3, RP["h"])
LT = D["lanterns"]
for e in LT["uv"]:  # the same post as the kerb lanterns of the main road (art/north.py)
    p = W(e)
    m = place(p, 0, LT["y"])
    lathe("iron", [(0, 0), (.17, 0), (.17, .1), (.12, .14), (.11, .42), (.075, .5), (.06, .56), (.045, .62), (.04, 1.5), (.055, 1.52), (.055, 1.56), (.036, 1.6), (.032, 2.72), (.055, 2.75), (.055, 2.8), (.03, 2.84)], 8, m)
    lathe("lamp", [(0, 2.84), (.075, 2.85), (.125, 2.98), (.135, 3.12), (.1, 3.24), (0, 3.25)], 10, m)
    lathe("iron", [(.15, 3.2), (.15, 3.23), (.07, 3.32), (.025, 3.36), (.02, 3.44), (0, 3.46)], 10, m)
    lamps.append([round(p.x, 2), round(LT["y"] + 3.05, 2), round(p.y, 2)])
    solids.append(solid(p.x, p.y, 0.34, 0.34, 3.2, 0, LT["y"]))

# ---------------------------------------------------------------- 8. book and photocopy shop
K = D["kiosk"]
k0, k1, k2, k3 = (Vector(p) for p in sorted(AREAS[K["area"]], key=lambda p: p[1]))
front = sorted((k0, k1), key=lambda p: p.x)       # north side, towards the Gate-3 road
back = sorted((k2, k3), key=lambda p: p.x)
c = (k0 + k1 + k2 + k3) / 4
w, d = (front[1] - front[0]).length, (back[0] - front[0]).length
m, h = place(c, yaw_of(front[1] - front[0])), K["h"]  # local +y looks north, at the customer
fy = d / 2
# Front wall with the counter opening and a door; the other three walls plain with a brick foot.
ox0, ox1, dx0, dx1 = -w / 2 + 0.5, 0.7, 1.35, 2.3
for x0, x1, z0, z1 in ((-w / 2, ox0, 0, h), (ox1, dx0, 0, h), (dx1, w / 2, 0, h), (ox0, ox1, 0, 1.0), (ox0, ox1, 2.3, h), (dx0, dx1, 2.15, h)):
    box("plaster", (x1 - x0, 0.2, z1 - z0), ((x0 + x1) / 2, fy - 0.1, (z0 + z1) / 2), m)
for size, at in (((w, 0.2, h), (0, -fy + 0.1, h / 2)), ((0.2, d, h), (-w / 2 + 0.1, 0, h / 2)), ((0.2, d, h), (w / 2 - 0.1, 0, h / 2))):
    box("plaster", size, at, m)
    box("brick", (size[0] + 0.05, size[1] + 0.05, 0.7), (at[0], at[1], 0.35), m)
for x0, x1 in ((-w / 2 - 0.02, dx0), (dx1, w / 2 + 0.02)):
    box("brick", (x1 - x0, 0.25, 0.7), ((x0 + x1) / 2, fy - 0.1, 0.35), m)
box("cement", (w + 0.7, d + 1.0, 0.16), (0, 0.25, h + 0.08), m)
box("cement", (w + 0.7, 0.14, 0.4), (0, fy + 0.68, h + 0.12), m)
box("wood", (ox1 - ox0 + 0.2, 0.55, 0.05), ((ox0 + ox1) / 2, fy + 0.05, 1.02), m)
box("galv", (ox1 - ox0, 0.22, 0.26), ((ox0 + ox1) / 2, fy + 0.02, 2.4), m)
box("wood", (dx1 - dx0, 0.05, 2.1), ((dx0 + dx1) / 2, fy - 0.14, 1.09), m)
box("frame", (ox1 - ox0, 0.05, 1.32), ((ox0 + ox1) / 2, fy - 1.6, 1.66), m)
stock = random.Random(9)
for row in range(3):
    x = ox0 + 0.1
    while x < ox1 - 0.2:
        wd = stock.uniform(0.08, 0.3)
        hh = stock.uniform(0.2, 0.33)
        box(stock.choice(["white", "cream", "maroon", "blue", "canopy", "cloth", "yellow"]), (wd, 0.2, hh), (x + wd / 2, fy - 1.45, 1.12 + row * 0.42 + hh / 2), m)
        x += wd + 0.02
    box("wood", (ox1 - ox0, 0.28, 0.03), ((ox0 + ox1) / 2, fy - 1.45, 1.1 + row * 0.42), m)
box("white", (0.62, 0.5, 0.42), (ox0 + 0.6, fy - 0.42, 1.24), m)
box("frame", (0.62, 0.46, 0.05), (ox0 + 0.6, fy - 0.42, 1.48), m)
box("sign", (w - 0.5, 0.06, 0.6), (0, fy + 0.02, 2.85), m)
letters("white", K["sign"], 0.34, m @ Matrix.Translation((0, fy + 0.06, 2.73)) @ Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"))
box("cement", (w + 0.4, 1.1, 0.14), (0, fy + 0.55, 0.07), m)
q = [m @ Vector(p) for p in ((-w / 2 - 0.2, fy, 0), (w / 2 + 0.2, fy, 0), (w / 2 + 0.2, fy + 1.1, 0), (-w / 2 - 0.2, fy + 1.1, 0))]
walk.append({"polygon": [[round(p.x, 2), round(-p.y, 2)] for p in q], "y": 0.14})
solids.append(solid(c.x, c.y, w, d, h, yaw_of(front[1] - front[0])))
q = m @ Vector((0, fy + 0.4, h - 0.2))
lamps.append([round(q.x, 2), round(q.z, 2), round(-q.y, 2)])

# ---------------------------------------------------------------- 8b. juice corner and tuck shop
SH = D["shops"]


def fruit_(mat, at_, r, m):
    lathe(mat, [(0, -r), (r * 0.75, -r * 0.66), (r, 0), (r * 0.75, r * 0.66), (0, r)], 8, m @ Matrix.Translation(at_))


for e in SH["list"]:
    P_ = [Vector(p) for p in AREAS[e["area"]]]
    m = place(sum(P_, Vector((0, 0))) / 4, yaw_of(P_[1] - P_[0]))  # local +y looks at the customer, whose right hand is at -x
    w, d, h, up, fl = (P_[1] - P_[0]).length, (P_[2] - P_[1]).length, SH["h"], SH["opening"], SH["floor"]
    fy, half = d / 2, w / 2 - SH["pier"]
    cy, iw = fy - SH["counter"], w - 0.36  # front of the counter, width between the side walls
    rr = random.Random(e["seed"])
    facing = lambda x, y, z: m @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")

    # Rendered walls, floor with a worn lip, shutter rails and the rolled-up shutter, a thin roof that gives shade.
    box("plaster", (w, 0.18, h), (0, -fy + 0.09, h / 2), m)
    for s in (-1, 1):
        box("plaster", (0.18, d - 0.2, h), (s * (w / 2 - 0.09), -0.1, h / 2), m)
        box("cement", (SH["pier"], 0.2, h), (s * (w / 2 - SH["pier"] / 2), fy - 0.1, h / 2), m)
        box("frame", (0.09, 0.1, up), (s * (half - 0.045), fy - 0.03, up / 2 + 0.02), m)
    box("cement", (2 * half, 0.2, h - up), (0, fy - 0.1, (h + up) / 2), m)
    box("frame", (2 * half, 0.2, 0.17), (0, fy - 0.26, up - 0.06), m)
    box("galv", (2 * half - 0.18, 0.03, 0.12), (0, fy - 0.08, up - 0.05), m)
    box("clay", (iw, d - 0.3, 0.02), (0, 0, 0.05), m)
    box("clay", (iw, SH["counter"] - 0.2, fl), (0, (cy + fy - 0.2) / 2, fl / 2), m)
    box("cement", (2 * half, 0.22, fl), (0, fy - 0.1, fl / 2), m)
    box("cement", (w, d + 1.0, 0.1), (0, 0.5, h + 0.05), m)
    for x in (-w / 2 + 0.2, 0, w / 2 - 0.2):
        box("frame", (0.06, 1.0, 0.06), (x, fy + 0.5, h - 0.03), m)
    box("lamp", (1.2, 0.09, 0.05), (0, fy - 0.75, h - 0.06), m)
    q = m @ Vector((0, fy + 0.35, up + 0.15))
    lamps.append([round(q.x, 2), round(q.z, 2), round(-q.y, 2)])
    box(e["board"], (w - 0.08, 0.08, 0.62), (0, fy + 0.05, 2.98), m)
    for z in (2.66, 3.3):
        box(e["text"], (w - 0.08, 0.09, 0.03), (0, fy + 0.05, z), m)
    letters(e["text"], e["sign"], 0.44, facing(0, fy + 0.096, 2.83))

    # Counter over the whole width with a dark top; its front carries the list.
    top = fl + 0.98
    box(e["board"], (iw, 0.4, top), (0, cy - 0.2, top / 2), m)
    box("stone_dark", (iw, 0.5, 0.04), (0, cy - 0.22, top + 0.02), m)
    cols = max(len(r) for r in e["rows"])
    juice = e["stock"] == "juice"
    x0, wide = iw / 2 - 0.12, iw - (0.95 if juice else 0.24)  # the list begins at the customer's left
    for r, row in enumerate(e["rows"]):
        for c_, word in enumerate(row):
            x, z = x0 - wide * (c_ + 0.5) / cols, fl + 0.5 - r * 0.15
            if juice:
                box("maroon", (wide / cols - 0.05, 0.012, 0.115), (x, cy + 0.004, z), m)
            letters("white", word, 0.062 if juice else 0.13, facing(x, cy + 0.013, z - (0.022 if juice else 0.05)))
    shelves = (1.55, 1.95, 2.35)
    for z in shelves:
        box("wood" if not juice else "galv", (iw - 0.5, 0.26, 0.03), (0, -fy + 0.33, z), m)
    T = m @ Matrix.Translation((0, cy - 0.22, top + 0.04))
    if juice:
        letters("maroon", e["sign"], 0.22, facing(x0 - wide / 2, cy + 0.006, fl + 0.7))
        # Drinks painted on the front at the customer's right.
        box("maroon", (0.72, 0.012, 0.8), (-iw / 2 + 0.44, cy + 0.004, fl + 0.48), m)
        for i, mat in enumerate(("net_orange", "white", "turf_light", "yellow", "net_orange", "white")):
            x, z = -iw / 2 + 0.22 + 0.22 * (i % 3), fl + 0.27 + 0.38 * (i // 3)
            add(mat, [(x + a, cy + 0.012, z + b) for a, b in ((-0.05, -0.12), (0.05, -0.12), (0.075, 0.12), (-0.075, 0.12))], [(3, 2, 1, 0)], m)
            box("white", (0.012, 0.004, 0.14), (x + 0.02, cy + 0.013, z + 0.17), m)
        # Fruit in steel baskets, the machine, glasses.
        for x, fruit in ((-iw / 2 + 0.45, ("net_orange", "yellow")), (-iw / 2 + 0.95, ("net_green", "maroon"))):
            for t, mat in enumerate(fruit):
                z, r = 0.05 + t * 0.32, 0.2 - 0.05 * t
                ring("galv", (x, 0, z), r - 0.012, r, 0, 0.03, 12, T)
                lathe("galv", [(0, z), (r * 0.8, z + 0.005), (r, z + 0.03)], 12, T @ Matrix.Translation((x, 0, 0)))
                for i in range(9 - 3 * t):
                    a = math.tau * i / max(1, 6 - 2 * t)
                    k = i < 6 - 2 * t
                    fruit_(mat, (x + math.cos(a) * r * 0.66 * k + rr.uniform(-0.02, 0.02) + (0 if k else 0.05 * math.cos(i * 2.1)), math.sin(a) * r * 0.66 * k + (0 if k else 0.05 * math.sin(i * 2.1)), z + (0.055 if k else 0.12)), 0.046, T)
            tube("galv", T @ Vector((x, 0, 0)), T @ Vector((x, 0, 0.62)), 0.008, 5)
        lathe("white", [(0.11, 0), (0.11, 0.2), (0.06, 0.24)], 10, T @ Matrix.Translation((0.7, 0, 0)))
        lathe("galv", [(0.065, 0.24), (0.09, 0.5), (0.09, 0.53), (0, 0.55)], 10, T @ Matrix.Translation((0.7, 0, 0)))
        box("galv", (0.3, 0.28, 0.36), (1.25, 0, 0.18), T)
        fruit_("net_orange", (1.25, 0, 0.42), 0.05, T)
        for i in range(6):
            lathe("dome", [(0.028, 0), (0.036, 0.13), (0.03, 0.13)], 7, T @ Matrix.Translation((0.05 + 0.09 * (i % 3), -0.08 + 0.1 * (i // 3), 0)))
        for z in shelves:
            x = -iw / 2 + 0.4
            while x < iw / 2 - 0.4:
                mat = rr.choice(("stone_dark", "stone_dark", "maroon", "net_green", "net_orange"))
                lathe(mat, [(0.036, 0), (0.036, 0.16), (0.014, 0.21), (0.014, 0.26), (0, 0.26)], 6, m @ Matrix.Translation((x, -fy + 0.33, z + 0.015)))
                x += rr.choice((0.1, 0.1, 0.1, 0.34))
    else:
        packs = ("maroon", "net_orange", "net_green", "blue", "yellow", "white", "turf_light")
        for z in shelves:  # biscuits and boxes
            x = -iw / 2 + 0.3
            while x < iw / 2 - 1.15:
                wd, hh = rr.uniform(0.12, 0.26), rr.uniform(0.16, 0.3)
                box(rr.choice(packs), (wd, 0.18, hh), (x + wd / 2, -fy + 0.34, z + 0.015 + hh / 2), m)
                x += wd + 0.015
        for k in range(8):  # strips of chips packets that hang from the top of the opening
            x, mat = half - 0.35 - k * (2 * half - 0.7) / 7, packs[(k * 3) % 7]
            if 2 < k < 5:
                continue  # room to see the keeper
            for i in range(4):
                t = m @ Matrix.Translation((x, cy - 0.1, up - 0.18 - 0.2 * i)) @ Matrix.Rotation(rr.uniform(-0.2, 0.2), 4, "Z")
                lathe(mat, [(0, -0.09), (0.05, -0.085), (0.075, 0), (0.05, 0.085), (0, 0.09)], 6, t @ Matrix.Diagonal((1, 0.4, 1, 1)))
        for i in range(5):  # jars with sweets, a tray
            t = T @ Matrix.Translation((iw / 2 - 0.35 - i * 0.24, 0.05, 0))
            lathe(packs[i], [(0.08, 0.01), (0.08, 0.17), (0, 0.17)], 9, t)
            lathe("dome", [(0.09, 0), (0.09, 0.03)], 9, t)
            lathe(packs[(i + 2) % 7], [(0.085, 0.17), (0.085, 0.22), (0, 0.22)], 9, t)
        box("galv", (0.5, 0.3, 0.04), (-0.9, 0.02, 0.02), T)
        for i in range(8):
            box(packs[i % 5], (0.09, 0.12, 0.05), (-1.09 + 0.12 * (i % 4), -0.05 + 0.14 * (i // 4), 0.065), T)
        # Fridge with cold drinks behind the counter at the customer's right.
        x = -iw / 2 + 0.42
        box("blue", (0.7, 0.5, 0.3), (x, -fy + 0.45, 1.95), m)
        box("white", (0.7, 0.06, 1.8), (x, -fy + 0.23, 0.95), m)
        for s in (-1, 1):
            box("blue", (0.04, 0.5, 1.8), (x + s * 0.33, -fy + 0.45, 0.95), m)
        for z in (0.95, 1.28, 1.6):
            box("galv", (0.62, 0.4, 0.02), (x, -fy + 0.45, z), m)
            for i in range(6):
                lathe(packs[(i // 2 + int(z * 3)) % 4], [(0.035, 0), (0.035, 0.15), (0.015, 0.2), (0.015, 0.24), (0, 0.24)], 6, m @ Matrix.Translation((x - 0.25 + 0.1 * i, -fy + 0.6, z + 0.01)))
        box("lamp", (0.6, 0.03, 0.03), (x, -fy + 0.68, 1.79), m)
    # Beside the opening, before the pier at the customer's right: a steel cupboard on legs, or crates.
    x, y = -w / 2 + 0.3, fy + 0.3
    if juice:
        box("galv", (0.56, 0.46, 0.5), (x, y, 0.86), m)
        box("glass", (0.48, 0.01, 0.4), (x, y + 0.235, 0.87), m)
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            box("frame", (0.03, 0.03, 0.62), (x + a * 0.25, y + b * 0.2, 0.31), m)
    else:
        for i, mat in enumerate(("maroon", "blue", "maroon", "net_orange")):
            box(mat, (0.52, 0.36, 0.25), (x, y, 0.18 + 0.27 * i), m)
            box("stone_dark", (0.46, 0.3, 0.012), (x, y, 0.309 + 0.27 * i), m)
    q = m @ Vector((x, y, 0))
    solids.append(solid(q.x, -q.y, 0.6, 0.5, 1.15, yaw_of(P_[1] - P_[0])))

    # Walls, piers and counter stop people; the floor before the counter is a step up.
    for x, y, sx, sy, hh in ((0, -fy + 0.09, w, 0.18, h), (-w / 2 + 0.09, 0, 0.18, d, h), (w / 2 - 0.09, 0, 0.18, d, h),
                             (-w / 2 + SH["pier"] / 2, fy - 0.1, SH["pier"], 0.2, h), (w / 2 - SH["pier"] / 2, fy - 0.1, SH["pier"], 0.2, h), (0, cy - 0.22, iw, 0.5, top)):
        q = m @ Vector((x, y, 0))
        solids.append(solid(q.x, -q.y, sx, sy, hh, yaw_of(P_[1] - P_[0])))
    q = [m @ Vector(p) for p in ((-half, cy, 0), (half, cy, 0), (half, fy, 0), (-half, fy, 0))]
    walk.append({"polygon": [[round(p.x, 2), round(-p.y, 2)] for p in q], "y": fl})

# ---------------------------------------------------------------- 9. minaret of a mosque outside the wall
N = D["minaret"]
m, h = place(N["campus"], math.radians(N["yaw"])) @ Matrix.Diagonal((1.3, 1.3, 1, 1)), N["h"]
shaft = h * 0.68
for z0, z1, r0, r1 in ((0, shaft * 0.33, 1.75, 1.62), (shaft * 0.33, shaft * 0.66, 1.6, 1.48), (shaft * 0.66, shaft, 1.46, 1.36)):
    v = [(a * r, b * r, z) for r, z in ((r0, z0), (r1, z1)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    add("dome", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
    box("dome", (r1 * 2 + 0.5, r1 * 2 + 0.5, 0.28), (0, 0, z1 + 0.0), m)
    for k_ in range(4):
        t = m @ Matrix.Rotation(math.pi / 2 * k_, 4, "Z")
        zc = z0 + (z1 - z0) * 0.2
        out = [(x, -(r0 + (r1 - r0) * 0.35) - 0.015, z) for x, z in arch(0, zc, 0.62, (z1 - z0) * 0.5, 0.6, 5)]
        add("wood", out, [tuple(range(len(out)))], t)
lathe("dome", [(1.3, shaft), (1.24, h * 0.86), (1.75, h * 0.875), (1.75, h * 0.89), (1.15, h * 0.89)], 8, m)
for k_ in range(8):
    t = m @ Matrix.Rotation(math.tau * k_ / 8, 4, "Z")
    out = [(x, -1.2, z) for x, z in arch(0, shaft + 0.6, 0.62, h * 0.86 - shaft - 1.0, 0.7, 4)]
    add("wood", out, [tuple(range(len(out)))], t)
lathe("solar", [(1.3, h * 0.89), (1.42, h * 0.905), (1.1, h * 0.94), (0.35, h * 0.985), (0.09, h), (0.05, h + 0.5), (0.16, h + 0.75), (0.05, h + 1.0), (0.02, h + 1.9), (0, h + 1.9)], 8, m)

# ---------------------------------------------------------------- 10. trees
P = D["plants"]
pr = random.Random(P["seed"])
trunks, first = [], {}
for g in P["groups"]:
    first[g["id"]] = len(plants)
    spots = pts_of(g)
    if "clump" in g:  # several small plants grown together: one in the middle, the rest round it
        n, r = g["clump"]
        spots = [p + (Vector((math.cos(math.tau * k / (n - 1)), math.sin(math.tau * k / (n - 1)))) * r if k else Vector((0, 0))) for p in spots for k in range(n)]
    for i, p in enumerate(spots):
        plants.append({"kind": g["kind"], "x": round(p.x, 2), "z": round(p.y, 2), "s": round(pr.uniform(*g["s"]), 2), "r": round(pr.uniform(0, 6.28), 2), **({"y": g["y"]} if "y" in g else {})})
        if "clump" in g and i % g["clump"][0] == 0:
            plants[-1]["s"] = round(g["s"][1] * 1.2, 2)
            solids.append(solid(p.x, p.y, 0.6, 0.6, 1.2, 0, 0.17))
        if "solid" in g:  # a dense shrub: [width, height] of the box nobody walks through
            solids.append(solid(p.x, p.y, g["solid"][0], g["solid"][0], g["solid"][1], 0, max(g.get("y", 0), 0)))
        trunks.append(p)
        if g.get("pit"):
            # Small kerbed pit in the pavers.
            e = [p + UX * a * 0.62 + VX * b * 0.62 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            flat("soil", e, 0.075)
            for a, b in zip(e, e[1:] + e[:1]):
                bar("cement", a, b, 0.1, 0, 0.1)
# A plant takes the place of another in the list. This draws no random number and keeps number and order,
# so every other plant, here and in the browser, stays as it was.
for e in P["swaps"]["list"]:
    p = W(e["uv"])
    plants[first[e["group"]] + e["nth"]] = {"kind": e["kind"], "x": round(p.x, 2), "z": round(p.y, 2), "s": e["s"], "r": e["r"], "y": e["y"]}
# Corner with pots in rows, like a nursery. It has random numbers of its own and stands last in the list, for the same reason.
NU = D["nursery"]
nr, (ph, pr_) = random.Random(NU["seed"]), (NU["pot"]["h"], NU["pot"]["r"])
for row in NU["rows"]:
    a, b = Vector(row["from"]), Vector(row["to"])
    n = round((b - a).length / NU["step"])
    halves = {}
    for i in range(n + 1):
        q = a.lerp(b, i / n)
        if NU["gap"][0] < q.x < NU["gap"][1]:
            continue
        halves.setdefault(q.x > NU["gap"][1], []).append(q)
        kind = row["kinds"][i % len(row["kinds"])]
        p, own = W(q) + UX * nr.uniform(-0.05, 0.05) + VX * nr.uniform(-0.07, 0.07), kind == "pot"  # that kind brings its own pot
        k = nr.uniform(0.92, 1.12)
        plants.append({"kind": kind, "x": round(p.x, 2), "z": round(p.y, 2), "y": round(NU["y"] + (0 if own else ph * k - 0.03), 2),
                       "s": round(NU["scale"][kind] * nr.uniform(0.92, 1.1), 2), "r": round(nr.uniform(0, 6.28), 2)})
        if not own:
            m = place(p, nr.uniform(0, 1), NU["y"])
            lathe("terracotta", [(pr_ * 0.62 * k, 0), (pr_ * 0.95 * k, ph * 0.8 * k), (pr_ * 1.1 * k, ph * 0.8 * k), (pr_ * 1.1 * k, ph * k), (pr_ * 0.92 * k, ph * k)], 10, m)
            lathe("soil", [(pr_ * 0.95 * k, ph * 0.93 * k), (0, ph * 0.93 * k)], 10, m)
    for part_ in halves.values():
        wall_solid(W(part_[0]) - UX * 0.25, W(part_[-1]) + UX * 0.25, 0.5, 0.8, NU["y"])
for e in NU["trees"]:
    p = W(e["uv"])
    plants.append({"kind": e["kind"], "x": round(p.x, 2), "z": round(p.y, 2), "s": e["s"], "r": round(nr.uniform(0, 6.28), 2)})
    trunks.append(p)
    e_ = [p + UX * a * 0.62 + VX * b * 0.62 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    flat("soil", e_, 0.075)
    for a, b in zip(e_, e_[1:] + e_[:1]):
        bar("cement", a, b, 0.1, 0, 0.1)
for e in P["hedges"]:
    a, b = Vector(e["a"]), Vector(e["b"])
    n = int((b - a).length / 0.95)
    for i in range(n + 1):
        p = a.lerp(b, i / n)
        plants.append({"kind": "hedge", "x": round(p.x, 2), "z": round(p.y, 2), "y": 0.17, "s": round(pr.uniform(0.95, 1.08), 2), "r": round(yaw_of(b - a), 3)})
    wall_solid(a, b, 0.6, 0.7)

# ---------------------------------------------------------------- 11. parked cars and motorbikes
SIZE = {"hatch": (3.62, 1.62, 1.5), "sedan": (4.56, 1.74, 1.46), "van": (3.4, 1.48, 1.72), "suv": (4.36, 1.82, 1.66)}
NOSE = {"n": -VX, "s": VX, "e": UX, "w": -UX}
cr = random.Random(D["cars"]["seed"])
pick = lambda table: cr.choices(list(table), list(table.values()))[0]


def park(kind, colour, p, yaw, y):
    v = {"kind": kind, "x": round(p.x, 2), "z": round(p.y, 2), "r": round(yaw, 3), "colour": colour}
    if y != 0.05:
        v["y"] = y
    vehicles.append(v)
    if kind != "bike":
        l, w, h = SIZE[kind]
        solids.append(solid(p.x, p.y, l, w, h, yaw, y))


for row in D["cars"]["rows"]:
    a, b = row["from"], row["to"]
    pa, pb = W(a), W(b)
    n = max(1, int((pb - pa).length / D["cars"]["step"]))
    for i in range(n + 1):
        t = i / n
        u = a[0] + (b[0] - a[0]) * t
        if cr.random() > row["fill"] or any(k[0] - 1.2 < u < k[1] + 1.2 for k in row.get("keep", ())):
            continue
        kind, colour = pick(D["cars"]["kinds"]), pick(D["cars"]["colours"])
        nose = NOSE[row["nose"]] * (1 if cr.random() > 0.14 else -1)  # a few people park backwards
        p = pa.lerp(pb, t) + (pb - pa).normalized() * cr.uniform(-0.16, 0.16) + NOSE[row["nose"]] * cr.uniform(-0.35, 0.25)
        l, w, _ = SIZE[kind]
        side = Vector((-nose.y, nose.x))
        if any(abs((q - p).dot(nose)) < l / 2 + 0.5 and abs((q - p).dot(side)) < w / 2 + 0.45 for q in trunks):
            continue
        park(kind, colour, p, yaw_of(nose) + cr.uniform(-0.05, 0.05), row.get("y", 0.05))
for e in D["cars"]["single"]:
    park(e["kind"], e["colour"], W(e["uv"]), yaw_of(UX) + math.radians(e["yaw"]), 0.05)
for row in D["bikes"]["rows"]:
    if "area" in row:
        pa, pb = in_yard(*row["from"]), in_yard(*row["to"])
        across = (sw - nw).normalized()
    else:
        pa, pb = W(row["from"]), W(row["to"])
        across = VX
    nose = across * (-1 if row["nose"] == "n" else 1)
    n = int((pb - pa).length / D["bikes"]["step"])
    run = []
    slant = cr.uniform(-0.12, 0.12)
    for i in range(n + 1):
        p = pa.lerp(pb, i / n)
        if cr.random() < row["fill"]:
            q = p + (pb - pa).normalized() * cr.uniform(-0.07, 0.07) + nose * cr.uniform(-0.14, 0.14)
            park("bike", pick(D["bikes"]["colours"]), q, yaw_of(nose) + slant + cr.gauss(0, 0.06), 0.05)
            run.append(p)
    # One box per stretch of the line keeps the collider count low.
    for k in range(0, len(run), 14):
        part = run[k:k + 14]
        s = (pb - pa).normalized() * 0.3
        wall_solid(part[0] - s, part[-1] + s, 1.85, 1.1)

lr = random.Random(LD.get("seed", 4))
for t0, t1 in LD["bikes"]:  # noses to the wall of block D, leaning the same way
    n = int((t1 - t0) / 0.72)
    for i in range(n + 1):
        if lr.random() < 0.86:
            park("bike", lr.choices(list(D["bikes"]["colours"]), list(D["bikes"]["colours"].values()))[0], lane(t0 + (t1 - t0) * i / n, 1.12 + lr.uniform(-0.1, 0.1)), yaw_of(-LN) + 0.3 + lr.gauss(0, 0.06), LD["y"])
    wall_solid(lane(t0 - 0.3, 1.12), lane(t1 + 0.3, 1.12), 1.85, 1.1)

# ---------------------------------------------------------------- 12. curved car ramp to the basements of block F
# Walls, decks and copings carry baked light in their vertices: sky light that finds its way down, plus the warm lamps of
# the lower turn. The materials are the ones block F uses (src/realism/facade-materials.ts).
SPEC["wall_f"] = (None, 1, (0.7, 0.6, 0.46), 0.86, 0.0)
SPEC["steel_f"] = (None, 1, (0.6, 0.6, 0.6), 0.3, 1.0)
SMOOTH.add("steel_f")
STAGE = {}  # material -> [verts, faces, uv per vert, own colour per vert]
R_IN, R_OUT, SLAB, BEAM, LEDGE = RR["inner"], RR["outer"], 0.42, 1.3, 0.42


def lin(code):
    c = [int(code[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return Vector([v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c])


CREAM_, LEDGE_, COPING_, KERB_, FLOOR_, SOFFIT_ = (lin(c) for c in ("d6c9b3", "9a9284", "b5ac9c", "dfdbcd", "a59d8b", "cfc4ae"))


def grain(x, y, seed=0):
    """Smooth value noise, 0..1."""
    def h(i, j):
        n = math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453
        return n - math.floor(n)
    i, j = math.floor(x), math.floor(y)
    f, g = x - i, y - j
    f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g)
    return (h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g


def stains(x, y, seed=0):
    return sum(grain(x * k, y * k, seed + k) * w for k, w in ((0.55, 0.45), (1.6, 0.3), (4.3, 0.25)))


def lane_colour(p, off):
    """Trowelled concrete, green-grey: soft stains, darker where wheels run and oil drips. off = metres from the studs."""
    k = stains(p.x, p.y, 1)
    c = lin("6c675a").lerp(lin("979080"), min(1, max(0, (k - 0.3) * 2.2)))
    wheels = max(math.exp(-((abs(abs(off) - 1.35) - 0.72) / 0.2) ** 2) * 0.2, math.exp(-((abs(off) - 1.35) / 0.3) ** 2) * 0.12)
    dust = max(0, abs(off) - 2.2) * 0.35  # swept to both sides
    return (c * (1 - wheels * (0.5 + grain(p.x * 0.4, p.y * 0.4, 7)))).lerp(lin("a8a294"), min(0.5, dust))


def sheet(mat, rows, colour, uv, flip=False):
    """Grid of Blender points that shades smoothly. colour and uv: one value or a function of (row, column)."""
    v, f, t, c = STAGE.setdefault(mat, [[], [], [], []])
    base, n = len(v), len(rows[0])
    for i, row in enumerate(rows):
        for j, p in enumerate(row):
            v.append(Vector(p))
            t.append(uv(i, j))
            c.append(colour(i, j) if callable(colour) else colour)
    for i in range(len(rows) - 1):
        for j in range(n - 1):
            q = [base + i * n + j, base + i * n + j + 1, base + (i + 1) * n + j + 1, base + (i + 1) * n + j]
            f.append(q[::-1] if flip else q)


GRADE = (RL["b1"] - RL["b2"]) / (math.tau * (R_IN + R_OUT) / 2)  # one turn = one basement storey
BEND = 2 * (-CR["barrier"] - (RL["start"] - RL["turn"]) / GRADE)  # metres from level ground to the full slope


def ramp_y(s):
    if s < 0:
        t = max(0, s - CR["barrier"])
        return RL["start"] - GRADE * (t * t / 2 / BEND if t < BEND else t - BEND / 2)
    return max(RL["b2"], RL["turn"] - (RL["b1"] - RL["b2"]) * s / 360)


ramp_in = lambda s: R_IN - CR["taper"] * min(1, max(0, s - 180) / 180)
ledge_at = lambda s: 0.75 - 0.25 * min(1, max(0, s - 180) / 180)
run = lambda s: s if s < 0 else math.radians(s) * (R_IN + R_OUT) / 2  # metres along the middle of the lanes
at3 = lambda r, s, y: Vector((ramp_at(r, s).x, -ramp_at(r, s).y, y))


def stops(s0, s1, fine=1):
    """Cross-sections between two places: every 0.8 m on the straight, every 5 degrees in the turn (or `fine` times as many)."""
    out = [s0]
    if s0 < 0:
        end = min(s1, 0)
        k = max(1, round((end - s0) / 0.8 * fine))
        out += [s0 + (end - s0) * i / k for i in range(1, k + 1)]
    if s1 > 0:
        a = max(s0, 0)
        k = max(1, math.ceil((s1 - a) / 5 * fine - 1e-6))
        out += [a + (s1 - a) * i / k for i in range(1, k + 1)]
    return out


def sweep(s0, s1, profile, looks):
    """Pulls a cross-section along the ramp. profile(s) lists (radius, height); looking along the line drawn, the solid lies
    to its right. looks: (material, colour) per piece, None leaves it open."""
    places = stops(s0, s1)
    lines = [profile(s) for s in places]
    along = 0.0
    for k, look in enumerate(looks):
        size = max(math.dist(l[k], l[k + 1]) for l in lines)
        if look:
            n = max(1, math.ceil(size / (0.28 if size < 1.1 else 0.7)))
            rows = [[at3(l[k][0] + (l[k + 1][0] - l[k][0]) * j / n, s, l[k][1] + (l[k + 1][1] - l[k][1]) * j / n) for j in range(n + 1)] for s, l in zip(places, lines)]
            mat, colour = look  # rough render: strokes along the fall of the wall
            sheet(mat, rows, colour, lambda i, j: (run(places[i]) * lines[i][k][0] / 8.7, (along + size * j / n) * 0.42))
        along += size


W_ = "wall_f"
TOP = CR["wall"]


def edge_beam(s):
    """Inner edge of a deck: beam, ledge and coping, drawn from below up to the lane."""
    r, y, d = ramp_in(s), ramp_y(s), ledge_at(s)
    return [(r - 0.5 - LEDGE, y - d), (r - 0.5, y - d), (r - 0.5, y + 0.05), (r - 0.54, y + 0.05), (r - 0.54, y + 0.12), (r, y + 0.12), (r, y)]


EDGE_LOOK = [(W_, LEDGE_), (W_, CREAM_), (W_, COPING_), (W_, COPING_), (W_, COPING_), (W_, COPING_)]
under = lambda s: [(R_OUT, ramp_y(s) - SLAB), (ramp_in(s) - 0.4, ramp_y(s) - SLAB), (ramp_in(s) - 0.4, ramp_y(s) - BEAM), (ramp_in(s) - 0.5 - LEDGE, ramp_y(s) - BEAM)]
G0, WELL = CR["gallery"], RL["well"]
sweep(CR["barrier"], G0, lambda s: under(s) + edge_beam(s), [(W_, SOFFIT_), (W_, SOFFIT_), (W_, SOFFIT_), (W_, CREAM_), *EDGE_LOOK])
sweep(-CR["approach"], CR["barrier"], edge_beam, EDGE_LOOK)
down = lambda s: [(ramp_in(s) - 0.5 - LEDGE, WELL)] + edge_beam(s)
sweep(G0, 360, down, [(W_, CREAM_), *EDGE_LOOK])


def lanes(s0, s1, fine):
    """The two lanes with a casting joint across them every 4.5 m."""
    places, mid = stops(s0, s1, fine), (R_IN + R_OUT) / 2
    n = 9 * fine
    r_at = lambda s, j: ramp_in(s) + (R_OUT - ramp_in(s)) * j / n
    rows = [[at3(r_at(s, j), s, ramp_y(s)) for j in range(n + 1)] for s in places]
    sheet(W_, rows, lambda i, j: lane_colour(rows[i][j], r_at(places[i], j) - mid), lambda i, j: rows[i][j].xy)
    for k in range(int(run(s0) // 4.5) + 1, int(run(s1) // 4.5) + 1):
        s = k * 4.5 if k < 0 else math.degrees(k * 4.5 / mid)
        t = s + (0.014 if s < 0 else math.degrees(0.014 / mid))
        sheet(W_, [[at3(r_at(q, j), q, ramp_y(q) + 0.006) for j in range(n + 1)] for q in (s, t)], lin("57534a"), lambda i, j: (i, j))


lanes(-CR["approach"], 360, 2)

# Outer wall with a painted kerb at its foot; above ground it ends in a low parapet. Open where the ramp passes B1.
half = math.degrees(math.asin(CR["door"]["w"] / 2 / R_OUT))
kerb_ = lambda s: [(R_OUT - 0.18, ramp_y(s)), (R_OUT - 0.18, ramp_y(s) + 0.07), (R_OUT, ramp_y(s) + 0.07)]
KERB_LOOK = [(W_, KERB_), (W_, KERB_)]
parapet = [(R_OUT, TOP - 0.08), (R_OUT - 0.03, TOP - 0.08), (R_OUT - 0.03, TOP), (R_OUT + 0.38, TOP), (R_OUT + 0.38, TOP - 0.08), (R_OUT + 0.34, TOP - 0.08), (R_OUT + 0.34, 0)]
PARAPET_LOOK = [(W_, COPING_)] * 5 + [(W_, CREAM_)]
for a, b in ((-CR["approach"], 180 - half), (180 + half, MOUTH)):
    sweep(a, b, lambda s: kerb_(s) + parapet, [*KERB_LOOK, (W_, CREAM_), *PARAPET_LOOK])
head = CR["door"]["head"]
sweep(180 - half, 180 + half, lambda s: [(R_OUT + 0.3, head), (R_OUT, head)] + parapet, [(W_, SOFFIT_), (W_, CREAM_), *PARAPET_LOOK])
bridge = lambda s: ramp_y(min(0, max(-CR["approach"], R_OUT * math.sin(math.radians(s))))) - SLAB
sweep(MOUTH, 360, lambda s: kerb_(s) + [(R_OUT, bridge(s))], [*KERB_LOOK, (W_, CREAM_)])

# Lower turn: under the first one down to B2, then level behind the well.
END = 360 + G0
sweep(360, END, lambda s: down(s) + [(R_OUT, ramp_y(s)), (R_OUT, ramp_y(s - 360) - SLAB)], [(W_, CREAM_), *EDGE_LOOK, None, (W_, SOFFIT_)])
lanes(360, END, 1)
zs = [RL["b2"] + (ramp_y(G0) - SLAB - RL["b2"]) * j / 3 for j in range(4)]
rs = [ramp_in(END) - 0.5 + (R_OUT - ramp_in(END) + 0.5) * i / 8 for i in range(9)]
sheet(W_, [[at3(r, G0, z) for z in zs] for r in rs], SOFFIT_, lambda i, j: (rs[i], zs[j] * 0.42), True)

# Way into B1: a short tunnel under the paving with a roller shutter at its end.
DR = CR["door"]
qs = [-DR["w"] / 2 + DR["w"] * i / 6 for i in range(7)]


def tunnel(q, d, y=None):
    """d metres behind the outer wall, q metres to the side. Without y: a point of the floor."""
    a = 180 - math.degrees(math.asin(q / R_OUT))
    out = -R_OUT * math.cos(math.radians(a))
    p = RC + UX * (out + d * (R_OUT + DR["deep"] - out) / DR["deep"]) + VX * q
    return Vector((p.x, -p.y, y if y is not None else ramp_y(a) + (RL["b1"] - ramp_y(a)) * min(1, d / 2)))


ds = [DR["deep"] * i / 5 for i in range(6)]
sheet(W_, [[tunnel(q, d) for d in ds] for q in qs], FLOOR_, lambda i, j: (qs[i], ds[j]), True)
sheet(W_, [[tunnel(q, d, head) for d in ds] for q in qs], SOFFIT_, lambda i, j: (qs[i], ds[j]))
for q, side in ((qs[0], False), (qs[-1], True)):
    sheet(W_, [[tunnel(q, d).lerp(tunnel(q, d, head), k / 3) for k in range(4)] for d in ds], CREAM_, lambda i, j: (ds[i], j * 0.29), side)
rib = [(RL["b1"] + (head - RL["b1"]) * k / 26, 0.03 * (k % 2)) for k in range(27)]
sheet(W_, [[tunnel(q, DR["deep"] - 0.15 - o, z) for z, o in rib] for q in (qs[0], 0, qs[-1])], lin("8b9094"), lambda i, j: (i, j), True)

# Concrete fins that lean into the well, from the coping of the first turn down to its floor.
FN = CR["fins"]
foot = RR["well"] - 0.35
fin_places = [FN["first"] + FN["every"] * i for i in range(int(360 / FN["every"]))]
for s in fin_places:
    y1, r1 = ramp_y(s) + 0.115, ramp_in(s) - 0.54
    a = math.radians(s)
    out, side = VX * math.sin(a) - UX * math.cos(a), VX * math.cos(a) + UX * math.sin(a)
    P3 = lambda r, w, y: Vector(((RC + out * r + side * w).x, -(RC + out * r + side * w).y, y))
    n = 8
    front = lambda t: foot + (r1 - FN["d"] - foot) * t
    back = lambda t: RR["well"] + 0.12 + (r1 + 0.02 - RR["well"] - 0.12) * t
    high = [WELL + (y1 - WELL) * k / n for k in range(n + 1)]
    w = FN["w"] / 2
    sheet(W_, [[P3(front(k / n), q, high[k]) for q in (-w, 0, w)] for k in range(n + 1)], CREAM_, lambda i, j: (s + j * 0.45, high[i] * 0.42), True)
    sheet(W_, [[P3(back(k / n), q, high[k]) for q in (-w, w)] for k in range(n + 1)], SOFFIT_, lambda i, j: (s + j * 0.9, high[i] * 0.42))
    for q, turned in ((-w, False), (w, True)):
        sheet(W_, [[P3(f(k / n), q, high[k]) for f in (front, back)] for k in range(n + 1)], CREAM_, lambda i, j: (s + j * 0.55, high[i] * 0.42), turned)
    sheet(W_, [[P3(f(1), q, y1) for f in (front, back)] for q in (-w, w)], LEDGE_, lambda i, j: (i, j))

# Floor of the light well: old damp concrete with pale scum, and a white line round its edge.
cells = [RR["well"] * 1.05 * (i / 20 - 1) for i in range(41)]


def well_colour(i, j):
    x, y = cells[i], cells[j]
    k = stains(x * 2.1 + 9, y * 2.1, 3) * 0.75 + 0.25 * grain(x * 5, y * 5, 4)
    pale = min(1, max(0, (k - 0.4) * 4.5))
    rim = min(1, max(0, math.hypot(x, y) / RR["well"] - 0.78) * 4.5)  # dirt gathers along the wall
    return lin("7a756a").lerp(lin("b4ae9f"), pale) * (1 - 0.35 * rim * (0.4 + 0.6 * grain(x * 2, y * 2, 6)))


sheet(W_, [[Vector((RC.x + x, -RC.y + y, WELL)) for y in cells] for x in cells], well_colour, lambda i, j: (cells[i], cells[j]), True)
sheet(W_, [[at3(r, j * 5, WELL + 0.012) for j in range(73)] for r in (RR["well"] - 0.07, RR["well"] + 0.05)], lin("e4e2da"), lambda i, j: (i, j), True)

# Light: rays towards the sky and to the warm lamps under the first turn.
BELOW = [(at3(8.4, s, ramp_y(s) - SLAB - 0.12), 1.0) for s in range(8, G0, 24)]
BELOW += [(tunnel(0, DR["deep"] - 1.2, head - 0.1), 0.5)]
tree_v, tree_f = [], []
for v, f, _, _ in STAGE.values():
    tree_f += [[i + len(tree_v) for i in q] for q in f]
    tree_v += v
k = len(tree_v)
tree_v += [Vector((p.x, -p.y, 0.05)) for p in ramp_hole] + [Vector((p.x, -p.y, 0.05)) for p in grown(ramp_hole, 9)]
m = len(ramp_hole)
tree_f += [[k + i, k + (i + 1) % m, k + m + (i + 1) % m, k + m + i] for i in range(m)]
tree = BVHTree.FromPolygons(tree_v, tree_f)
RAYS = []
for i in range(56):  # evenly spread over a half sphere, more towards the normal
    r, a = math.sqrt((i + 0.5) / 56), i * 2.399963
    RAYS.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))


def bake(v, f, own):
    normals = [Vector() for _ in v]
    for q in f:
        n = (v[q[1]] - v[q[0]]).cross(v[q[2]] - v[q[0]]) + (v[q[2]] - v[q[0]]).cross(v[q[3]] - v[q[0]])
        for i in q:
            normals[i] += n
    out = []
    for p, n, c in zip(v, normals, own):
        n = n.normalized()
        x = n.orthogonal().normalized()
        y, o = n.cross(x), p + n * 0.03
        sky = near = 0.0
        for a, b, h in RAYS:
            d = x * a + y * b + n * h
            hit = tree.ray_cast(o, d, 30)
            if hit[0] is None:
                sky += 1 if d.z > -0.05 else 0.35
            else:
                near += min(1, hit[3] / 5)  # light that comes back from walls
        light = 0.1 + 0.9 * ((sky + 0.38 * near) / len(RAYS)) ** 0.85
        warm = 0.0
        for q, power in BELOW:
            d = q - o
            far = d.length
            if far < 9 and d.dot(n) > 0 and tree.ray_cast(o, d / far, far - 0.1)[0] is None:
                warm += power * d.dot(n) / far / (far * far + 0.8)
        warm = min(2.2, warm * 9)
        out.append((min(1, c.x * (light + warm)), min(1, c.y * (light + warm * 0.7)), min(1, c.z * (light + warm * 0.22))))
    return out


for name, (v, f, t, own) in STAGE.items():
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in v], [], f)
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", [c for q in me.loops for c in t[q.vertex_index]])
    light = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    light.data.foreach_set("color", [c for q in bake(v, f, own) for c in (*q, 1.0)])
    look = material(name)
    nodes = look.node_tree.nodes  # the exporter keeps vertex colours that a material uses
    read = nodes.new("ShaderNodeVertexColor")
    read.layer_name = "Color"
    look.node_tree.links.new(read.outputs[0], next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    me.shade_smooth()
    me.materials.append(look)
    scene.collection.objects.link(bpy.data.objects.new(name, me))


# Steel rails: along the inner coping all the way down, and on the parapet round the opening.
def rail(s0, s1, radius, base):
    RA = CR["rail"]
    line = stops(s0, s1)
    for h, r, n in ((RA["h"], 0.026, 6), *((b, 0.0085, 4) for b in RA["bars"])):
        pipe("steel_f", [at3(radius(s), s, base(s) + h) for s in line], r, n)
    s = s0 + 0.05
    while s < s1:
        p = at3(radius(s), s, base(s))
        tube("steel_f", p, p + Vector((0, 0, RA["h"])), 0.021, 6)
        ring("steel_f", p, 0, 0.055, 0, 0.018, 8)
        left = RA["post"] - (min(RA["post"], -s) if s < 0 else 0)
        s = (s + RA["post"] if s < 0 and not left else max(s, 0) + math.degrees(left / radius(s)))


rail(-CR["approach"] + 0.35, END - 3, lambda s: ramp_in(s) - 0.25, lambda s: ramp_y(s) + 0.12)
rail(-CR["approach"] + 0.35, MOUTH - 1, lambda s: R_OUT + 0.17, lambda s: TOP)


# Paint and studs on the lanes.
def on_lane(mat, shape, s, r, y=0.012):
    """Paint given in metres (along the ramp, to the outside) round one place."""
    turn = lambda a: s + (a if s < 0 else math.degrees(a / r))
    add(mat, [at3(r + b, turn(a), ramp_y(turn(a)) + y) for a, b in shape], [tuple(range(len(shape)))])


MID = (R_IN + R_OUT) / 2
s = CR["barrier"] + 0.9
while s < 330:
    f = CR["studs"] if s < 0 else math.degrees(CR["studs"] / MID)
    a = math.radians(max(0, s))
    p, m = at3(MID, s, ramp_y(s)), Matrix.Rotation(-math.atan2((VX * math.cos(a) + UX * math.sin(a)).y, (VX * math.cos(a) + UX * math.sin(a)).x), 4, "Z")
    v = [(x * k, y * k, z) for z, k in ((0, 1), (0.026, 0.6)) for x, y in ((-0.055, -0.06), (0.055, -0.06), (0.055, 0.06), (-0.055, 0.06))]
    add("yellow", v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], Matrix.Translation(p) @ m)
    s += f
for s in CR["arrows"]:
    for k in range(4):
        on_lane("yellow", [(-1.2 + k * 0.36, -0.1), (-1.2 + k * 0.36, 0.1), (-0.84 + k * 0.36, 0.1), (-0.84 + k * 0.36, -0.1)], s, (R_IN + MID) / 2)
    on_lane("yellow", [(0.24, -0.34), (0.24, 0.34), (1.1, 0.0)], s, (R_IN + MID) / 2)
on_lane("line", [(-0.12, -2.5), (-0.12, 2.5), (0.12, 2.5), (0.12, -2.5)], CR["barrier"] - 0.6, MID)


# Way in: striped piers, a lowered barrier, a sign and a height bar over the door to B1.
def on_ramp(r, s, y, turn=0.0):
    p = at3(r, s, y)
    return Matrix.Translation(p) @ Matrix.Rotation(yaw_of(UX) + turn, 4, "Z")


for r in (R_IN - 0.25, R_OUT + 0.17):
    m = on_ramp(r, -CR["approach"], 0)
    for k in range(5):
        box("yellow" if k % 2 else "frame", (0.44, 0.44, 0.16), (0, 0, 0.08 + 0.16 * k), m)
    box("cream", (0.44, 0.44, 0.46), (0, 0, 1.03), m)
    box("galv", (0.54, 0.54, 0.07), (0, 0, 1.295), m)
gate = CR["barrier"]
m = on_ramp(R_OUT - 0.36, gate, ramp_y(gate))
box("yellow", (0.34, 0.4, 0.98), (0, 0, 0.49), m)
box("frame", (0.38, 0.44, 0.06), (0, 0, 1.01), m)
box("frame", (0.3, 0.012, 0.3), (0, 0.205, 0.62), m)
length = R_OUT - 0.36 - R_IN - 0.18
for k in range(9):
    box("maroon" if k % 2 == 0 else "white", (length / 9, 0.05, 0.1), (0.2 + length * (k + 0.5) / 9, 0.27, 0.86), m)
box("frame", (0.5, 0.05, 0.2), (-0.12, 0.27, 0.86), m)
for k in (0.33, 0.66):  # hanging reflectors under the boom
    box("white", (0.05, 0.02, 0.42), (0.2 + length * k, 0.27, 0.62), m)
tube("galv", m @ Vector((length + 0.12, 0.27, 0)), m @ Vector((length + 0.12, 0.27, 0.82)), 0.035, 7)
m = on_ramp(R_OUT + 0.9, -CR["approach"] - 0.1, 0)
for x in (-0.55, 0.55):
    tube("galv", m @ Vector((x, 0, 0)), m @ Vector((x, 0, 2.5)), 0.035, 7)
box("sign", (1.5, 0.05, 0.86), (0, 0.05, 2.05), m)
turned = m @ Matrix.Translation((0, 0.08, 0)) @ Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
letters("white", "P", 0.62, turned @ Matrix.Translation((0, 2.02, 0)))
letters("white", CR["sign"], 0.15, turned @ Matrix.Translation((0, 1.74, 0)))
box("frame", (1.3, 0.24, 0.05), (0, 0.12, 2.62), m)  # light over the sign: without it the way in is black at night
box("lamp", (1.1, 0.1, 0.05), (0, 0.17, 2.575), m)
q = m @ Vector((0, 0.9, 2.75))
lamps.append([round(q.x, 2), round(q.z, 2), round(-q.y, 2)])
for k in range(10):
    p, q = (at3(R_OUT - 0.1, 180 + half * (0.2 * (k + d) - 1) * 0.96, head - 0.12) for d in (0, 1))
    tube("yellow" if k % 2 else "frame", p, q, 0.05, 7)

# Lamps: battens under the first turn, small wall lights along the upper lane.
for q, power in BELOW:
    a = yaw_of(VX) if power < 1 else math.atan2(-(RC - Vector((q.x, -q.y))).y, (RC - Vector((q.x, -q.y))).x) + math.pi / 2
    box("lamp", (1.2, 0.11, 0.06), (0, 0, 0.05), Matrix.Translation(q) @ Matrix.Rotation(a, 4, "Z"))
for s in (20, 62, 104, 146, 214, 256):
    a = math.radians(s)
    m = Matrix.Translation(at3(R_OUT - 0.05, s, -0.12)) @ Matrix.Rotation(yaw_of(VX * math.sin(a) - UX * math.cos(a)), 4, "Z")
    box("frame", (0.1, 0.3, 0.16), (0, 0, 0), m)
    box("lamp", (0.03, 0.24, 0.1), (-0.06, 0, 0), m)
lamps += [[round(p.x, 2), round(p.z, 2), round(-p.y, 2)] for p in
          [at3(8, s + 360, ramp_y(s) - SLAB - 0.5) for s in CR["lamps"]["below"]] + [at3(R_OUT - 0.6, s, -0.15) for s in CR["lamps"]["above"]]]

# Nobody walks in or falls in: boxes fill the whole opening (ten strips through the middle make a round shape).
far = R_OUT + 0.42
for k in range(10):
    solids.append(solid(RC.x, RC.y, 2 * far, 2 * far * math.tan(math.pi / 20), 2.3, yaw_of(UX) + math.pi * k / 10))
wide = R_IN - 0.55
c = ramp_at((far + wide) / 2, gate / 2)
solids.append(solid(c.x, c.y, far - wide, -gate, 2.3, yaw_of(UX)))
for r in (R_IN - 0.25, R_OUT + 0.17):
    wall_solid(ramp_at(r, -CR["approach"] - 0.25), ramp_at(r, gate), 0.54, 1.35)
c = ramp_at(R_OUT + 0.9, -CR["approach"] - 0.1)
solids.append(solid(c.x, c.y, 1.3, 0.2, 2.5, yaw_of(UX)))
print("RESULT ramp", sum(len(f) * 2 for _, f, _, _ in STAGE.values()), "triangles in walls and decks; middle", round(RC.x, 2), round(RC.y, 2), "opening", [[round(p.x, 1), round(p.y, 1)] for p in ramp_hole[::6]])

bikes = sum(v["kind"] == "bike" for v in vehicles)
print("RESULT vehicles", len(vehicles) - bikes, "cars", bikes, "bikes", len(plants), "plants", len(solids), "solids", len(walk), "walk")
finish("south", {"lawns": lawns, "plants": plants, "lamps": lamps, "solids": solids, "walk": walk, "vehicles": vehicles})
