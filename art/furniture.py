"""Furniture and fixtures for every room, as one file of named models.

    blender -b --factory-startup -P art/furniture.py            -> public/world/furniture.glb
    SHEET=0 SHOT=C:/.../sheet.png blender ... (LOD=far, ONLY=chair_bent,carrel)  -> contact sheet

Each model is a node `<kind>` (near) and `<kind>_far` (cheap version). Local frame in
Blender: the user faces +Y, right is +X, up is +Z, origin on the floor where a sitter's
feet and hips are (ceiling things hang from the origin, wall things have the wall at y = 0).
In the game that is: faces -Z, like every fixture. Colours come from data/details/furniture.json;
ambient occlusion is baked into the vertex colours, so there are no textures.
"""
import math, os, pathlib, random, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import kit
import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

DATA = kit.details("furniture")
SURF, TINTS = DATA["surfaces"], DATA["tints"]
FAR = False
PARTS = []
RND = random.Random(7)
I = Matrix()
tau, pi, sin, cos = math.tau, math.pi, math.sin, math.cos


# ---------------------------------------------------------------- toolkit
def T(x=0, y=0, z=0, rx=0, ry=0, rz=0):
    return Matrix.Translation((x, y, z)) @ Euler([math.radians(a) for a in (rx, ry, rz)]).to_matrix().to_4x4()


# Local x to the left, y up, z towards the sitter's front: for backs, boards and screens facing +Y.
UPR = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def up(x, y, z, tilt=0, turn=0):
    return T(x, y, z, 0, 0, turn) @ T(rx=tilt) @ UPR


def col(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def emit(mat, V, F, N=None, UV=None, m=I, c=None, ao=True):
    """Add a part. Without normals it is flat shaded with metre UVs, grain along the longest side."""
    assert mat in SURF, mat
    if N is None:
        v2, f2, n2, uv2 = [], [], [], []
        shift = RND.random() * 3
        for f in F:
            p = [Vector(V[i]) for i in f]
            n = Vector((0, 0, 0))
            for i in range(1, len(p) - 1):
                n += (p[i] - p[0]).cross(p[i + 1] - p[0])
            if n.length < 1e-12:
                continue
            n.normalize()
            e = max(((p[(i + 1) % len(p)] - p[i]) for i in range(len(p))), key=lambda q: q.length).normalized()
            g = n.cross(e)
            f2.append(tuple(range(len(v2), len(v2) + len(p))))
            v2 += p
            n2 += [n] * len(p)
            uv2 += [(q.dot(e) + shift, q.dot(g) + shift) for q in p]
        V, F, N = v2, f2, n2
        UV = UV if UV and len(UV) == len(V) else uv2
    r = m.to_3x3()
    PARTS.append((mat, [m @ Vector(v) for v in V], F, [(r @ Vector(n)).normalized() for n in N], UV, c or (1, 1, 1), ao))


def box(mat, size, at=(0, 0, 0), m=I, c=None, drop=""):
    """Plain box. `drop` leaves out faces nobody sees: any of l r f b t d (left right front back top down)."""
    x, y, z = (s / 2 for s in size)
    v = [(at[0] + a * x, at[1] + b * y, at[2] + e * z) for e in (-1, 1) for b in (-1, 1) for a in (-1, 1)]
    faces = {"d": (0, 2, 3, 1), "t": (4, 5, 7, 6), "b": (0, 1, 5, 4), "f": (2, 6, 7, 3), "l": (0, 4, 6, 2), "r": (1, 3, 7, 5)}
    emit(mat, v, [f for k, f in faces.items() if k not in drop], m=m, c=c)


def rbox(mat, size, at=(0, 0, 0), r=0.006, m=I, c=None):
    """Box with bevelled edges that catch the light: every corner normal follows its big face."""
    if FAR:
        if max(size) > 0.09:
            box(mat, size, at, m, c, "d" if at[2] - size[2] / 2 < 0.05 else "")
        return
    h = [s / 2 for s in size]
    r = min(r, 0.42 * min(size))
    V, N, UV, ids = [], [], [], {}
    shift = RND.random() * 3
    for a in range(3):
        o = sorted((i for i in range(3) if i != a), key=lambda i: -size[i])
        for s in [(i, j, k) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]:
            p = [s[i] * (h[i] if i == a else h[i] - r) for i in range(3)]
            ids[(a, s)] = len(V)
            V.append(Vector(p) + Vector(at))
            N.append(Vector([s[i] if i == a else 0 for i in range(3)]))
            UV.append((p[o[0]] + shift, p[o[1]] + shift))
    F = []

    def face(keys):
        f = [ids[k] for k in keys]
        p = [V[i] - Vector(at) for i in f]
        n = (p[1] - p[0]).cross(p[2] - p[0])
        F.append(tuple(f) if n.dot(p[0] + p[1] + p[2]) > 0 else tuple(reversed(f)))

    for a in range(3):
        b, d = [i for i in range(3) if i != a]
        for s in (-1, 1):
            def k(sb, sd):
                q = [0, 0, 0]
                q[a], q[b], q[d] = s, sb, sd
                return (a, tuple(q))
            face([k(-1, -1), k(1, -1), k(1, 1), k(-1, 1)])
    for a, b, d in ((0, 1, 2), (0, 2, 1), (1, 2, 0)):
        for sa in (-1, 1):
            for sb in (-1, 1):
                def k(axis, sd):
                    q = [0, 0, 0]
                    q[a], q[b], q[d] = sa, sb, sd
                    return (axis, tuple(q))
                face([k(a, -1), k(a, 1), k(b, 1), k(b, -1)])
    for s in [(i, j, k) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]:
        face([(0, s), (1, s), (2, s)])
    emit(mat, V, F, N, UV, m, c)


def rnd(pts, r=0.05, seg=3):
    """Round the inner corners of a polyline."""
    pts = [Vector(p) for p in pts]
    if FAR:
        return pts
    out = [pts[0]]
    for a, b, d in zip(pts, pts[1:], pts[2:]):
        k = min(r, (a - b).length * 0.45, (d - b).length * 0.45)
        p, q = b + (a - b).normalized() * k, b + (d - b).normalized() * k
        out += [p.lerp(b, t).lerp(b.lerp(q, t), t) for t in (i / seg for i in range(seg + 1))]
    return out + [pts[-1]]


def sweep(mat, path, prof, m=I, side=None, caps=True, c=None):
    """Sweep a closed profile [(x, y, nx, ny)] along a path; `side` fixes the profile's x direction."""
    P = [Vector(p) for p in path]
    if FAR and len(P) > 2:
        keep, last = [P[0]], (P[1] - P[0]).normalized()
        for a, b in zip(P[1:-1], P[2:]):
            d = (b - a).normalized()
            if last.angle(d, 0) > 0.6:
                keep.append(a)
                last = d
        P = keep + [P[-1]]
    n, V, N, UV, F, run = len(prof), [], [], [], [], 0.0
    size = max(abs(q[0]) + abs(q[1]) for q in prof)
    x = Vector(side) if side else None
    for i, p in enumerate(P):
        t = ((P[min(i + 1, len(P) - 1)] - P[i]).normalized() + (P[i] - P[max(i - 1, 0)]).normalized()).normalized()
        if x is None:
            x = t.orthogonal()
        x = (x - t * x.dot(t)).normalized()
        y = t.cross(x)
        run += (p - P[i - 1]).length if i else 0
        around = 0.0
        for k, (a, b, na, nb) in enumerate(prof):
            V.append(p + x * a + y * b)
            N.append(x * na + y * nb)
            UV.append((run, around))
            around += size * 6 / n
    for i in range(len(P) - 1):
        for k in range(n):
            if prof[k][:2] != prof[(k + 1) % n][:2]:
                F.append((i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k))
    emit(mat, V, F, N, UV, m, c)
    if caps and not FAR:
        e = len(V) - n
        emit(mat, V[:n] + V[e:], [tuple(range(n))[::-1], tuple(range(n, 2 * n))], m=m, c=c)


def tube(mat, path, r, m=I, n=6, caps=False, c=None):
    if FAR:
        n = 3
        r *= 1.15
    sweep(mat, path, [(r * cos(tau * i / n), r * sin(tau * i / n), cos(tau * i / n), sin(tau * i / n)) for i in range(n)], m, None, caps, c)


def strip(mat, path, w, t, m=I, side=(1, 0, 0), c=None, b=0.004):
    """Flat bar (bentwood, brackets, sheet metal): `w` along `side`, `t` thick."""
    if FAR or t < 0.012:
        q = [(-w / 2, -t / 2), (w / 2, -t / 2), (w / 2, t / 2), (-w / 2, t / 2)]
        prof = []
        for i, (a, d) in enumerate(q):
            e = q[(i + 1) % 4]
            k = Vector((e[1] - d, a - e[0])).normalized()
            prof += [(a, d, k.x, k.y), (e[0], e[1], k.x, k.y)]
    else:
        x, y = w / 2, t / 2
        prof = [(-x + b, -y, 0, -1), (x - b, -y, 0, -1), (x, -y + b, 1, 0), (x, y - b, 1, 0),
                (x - b, y, 0, 1), (-x + b, y, 0, 1), (-x, y - b, -1, 0), (-x, -y + b, -1, 0)]
    sweep(mat, path, prof, m, side, True, c)


def lathe(mat, prof, n=16, m=I, c=None):
    """Turned shape from [(radius, height)] going up the outside."""
    if FAR:
        n = 6
        keep = [prof[0]]
        for a, b in zip(prof[1:-1], prof[2:]):
            u, v = Vector(a) - Vector(keep[-1]), Vector(b) - Vector(a)
            if u.length > 0.03 and u.angle(v, 0) > 0.35:
                keep.append(a)
        prof = keep + [prof[-1]]
    rings = []
    seg = [Vector((b[1] - a[1], a[0] - b[0])).normalized() for a, b in zip(prof, prof[1:])]
    run = 0.0
    for i, p in enumerate(prof):
        run += (Vector(p) - Vector(prof[i - 1])).length if i else 0
        if 0 < i < len(prof) - 1 and seg[i - 1].angle(seg[i], 0) > 0.7:
            rings += [(p, seg[i - 1], run), (p, seg[i], run)]
        else:
            rings.append((p, (seg[max(i - 1, 0)] + seg[min(i, len(seg) - 1)]).normalized(), run))
    V, N, UV, F = [], [], [], []
    for (r, z), k, u in rings:
        for i in range(n + 1):
            a = tau * i / n
            V.append((r * cos(a), r * sin(a), z))
            N.append((k.x * cos(a), k.x * sin(a), k.y))
            UV.append((u, i / n * max(0.1, tau * max(q[0] for q in prof))))
    w = n + 1
    for j in range(len(rings) - 1):
        if rings[j][0] == rings[j + 1][0]:
            continue
        for i in range(n):
            q = [j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i]
            if rings[j][0][0] < 1e-5:
                q = [q[0], q[2], q[3]]
            elif rings[j + 1][0][0] < 1e-5:
                q = q[:3]
            F.append(tuple(q))
    emit(mat, V, F, N, UV, m, c)


def cushion(mat, w, h, t, m=I, rc=0.06, crown=0.012, bend=0.0, bow=0.0, seg=3, c=None):
    """Soft padded slab: w x h, t thick (centred), rounded corners, domed front (+z). bend and bow curl x and y."""
    def curl(x, y, z):
        return (x, y, z + bend * (2 * x / w) ** 2 + bow * (2 * y / h) ** 2)
    if FAR:
        k = 0.96
        v = [(sx * w / 2 * k, sy * h / 2 * k, z) for z in (-t / 2, t / 2 + crown * 0.5) for sy in (-1, 1) for sx in (-1, 1)]
        emit(mat, v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], m=m, c=c)
        return
    rc = min(rc, w * 0.49, h * 0.49)
    out = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            out.append((cx * (w / 2 - rc), cy * (h / 2 - rc), cos(a), sin(a)))
        # Extra points along the straight sides let the slab bend.
        if cy == 1 and cx == 1 or cy == -1 and cx == -1:
            for k in (1, -1):
                out.append((k * cx * w / 6, cy * (h / 2 - rc), 0, cy))
    b = min(t * 0.42, 0.018)
    rings = [(-b * 1.2, -t / 2), (0, -t / 2 + b), (0, t / 2 - b), (-b * 0.35, t / 2 - b * 0.35), (-b * 1.6, t / 2 + crown * 0.25)]
    rings += [(-min(w, h) * 0.24, t / 2 + crown * 0.85)]
    V, n = [], len(out)
    for d, z in rings:
        # The innermost ring is the outline scaled down, so its corner points never fall together.
        k, r = (1 + d / (min(w, h) / 2), rc) if rc + d <= 0 else (1, rc + d)
        V += [curl((x + r * a) * k, (y + r * e) * k, z) for x, y, a, e in out]
    V += [curl(0, 0, -t / 2), curl(0, 0, t / 2 + crown)]
    F = [(len(V) - 2, (i + 1) % n, i) for i in range(n)]
    for j in range(len(rings) - 1):
        F += [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for i in range(n)]
    j = (len(rings) - 1) * n
    F += [(len(V) - 1, j + i, j + (i + 1) % n) for i in range(n)]
    # The wide faces get the normals of the curved sheet, so their few triangles do not show.
    known = {}
    def sheet_normal(k, side, lean=0.0, a=0.0, e=0.0):
        x, y = V[k][0], V[k][1]
        dome = crown * side
        known[k] = Vector((lean * a - side * (8 * bend - 4 * dome * side) * x / w ** 2, lean * e - side * (8 * bow - 4 * dome * side) * y / h ** 2, side)).normalized()
    for i, (_, _, a, e) in enumerate(out):
        sheet_normal(i, -1, 0.3, a, e)
        sheet_normal((len(rings) - 2) * n + i, 1, 0.3, a, e)
        sheet_normal((len(rings) - 1) * n + i, 1)
    sheet_normal(len(V) - 2, -1)
    sheet_normal(len(V) - 1, 1)
    smooth(mat, V, F, [(v[0], v[1]) for v in V], m, c, known)


def smooth(mat, V, F, UV, m=I, c=None, known={}):
    V = [Vector(v) for v in V]
    N = [Vector((0, 0, 0)) for _ in V]
    for f in F:
        n = Vector((0, 0, 0))
        for i in range(1, len(f) - 1):
            n += (V[f[i]] - V[f[0]]).cross(V[f[i + 1]] - V[f[0]])
        for i in f:
            N[i] += n
    emit(mat, V, F, [known.get(i) or (n.normalized() if n.length else Vector((0, 0, 1))) for i, n in enumerate(N)], UV, m, c)


def arc(cx, cy, r, a0, a1, n=8):
    n = max(2, n // 3) if FAR else n
    return [(cx + r * cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def rpoly(pts, r, seg=3):
    """Closed outline with rounded corners."""
    if FAR:
        return pts
    p = [Vector((*q, 0)) for q in pts]
    out = []
    for i, b in enumerate(p):
        a, d = p[i - 1], p[(i + 1) % len(p)]
        k = min(r, (a - b).length * 0.45, (d - b).length * 0.45)
        s, e = b + (a - b).normalized() * k, b + (d - b).normalized() * k
        out += [tuple(s.lerp(b, t).lerp(b.lerp(e, t), t))[:2] for t in (j / seg for j in range(seg + 1))]
    return out


def plate(mat, outline, thick, m=I, holes=(), c=None, back=True):
    """Flat panel cut from a sheet, with real holes; local x, y outline, thickness along z."""
    def area(q):
        return sum(q[i][0] * q[(i + 1) % len(q)][1] - q[(i + 1) % len(q)][0] * q[i][1] for i in range(len(q)))
    loops = [list(outline) if area(outline) > 0 else list(reversed(outline))]
    loops += [list(reversed(h)) if area(h) > 0 else list(h) for h in holes]
    flat = [p for q in loops for p in q]
    tris = tessellate_polygon([[Vector((*p, 0)) for p in q] for q in loops])
    long = 0 if max(p[0] for p in flat) - min(p[0] for p in flat) > max(p[1] for p in flat) - min(p[1] for p in flat) else 1
    uv = [(p[long], p[1 - long]) for p in flat]
    ccw = []
    for t in tris:
        a, b, d = (flat[i] for i in t)
        s = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])
        if abs(s) > 1e-10:
            ccw.append(tuple(t) if s > 0 else (t[0], t[2], t[1]))
    z = thick / 2
    emit(mat, [(*p, z) for p in flat], ccw, [(0, 0, 1)] * len(flat), uv, m, c)
    if back:
        emit(mat, [(*p, -z) for p in flat], [(a, d, b) for a, b, d in ccw], [(0, 0, -1)] * len(flat), uv, m, c)
    for q in loops:
        V, F, N, UV, run = [], [], [], [], 0
        k = len(q)
        nor = [Vector((q[(i + 1) % k][1] - q[i][1], q[i][0] - q[(i + 1) % k][0], 0)).normalized() for i in range(k)]
        for i in range(k):
            j = (i + 1) % k
            na = (nor[i - 1] + nor[i]).normalized() if nor[i - 1].angle(nor[i], 0) < 0.7 else nor[i]
            nb = (nor[j] + nor[i]).normalized() if nor[j].angle(nor[i], 0) < 0.7 else nor[i]
            b = len(V)
            V += [(*q[i], -z), (*q[j], -z), (*q[j], z), (*q[i], z)]
            N += [na, nb, nb, na]
            e = run + math.dist(q[i], q[j])
            UV += [(run, 0), (e, 0), (e, thick), (run, thick)]
            run = e
            F.append((b, b + 1, b + 2, b + 3))
        emit(mat, V, F, N, UV, m, c)


def card(mat, w, h, m=I, c=None, uv01=False):
    """One flat face looking along +z."""
    v = [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)]
    uv = [(0, 0), (1, 0), (1, 1), (0, 1)] if uv01 else [(a, b) for a, b, _ in v]
    emit(mat, v, [(0, 1, 2, 3)], [(0, 0, 1)] * 4, uv, m, c, False)


# ---------------------------------------------------------------- models
MODELS = {}


def model(f):
    MODELS[f.__name__] = f
    return f


def seat_frame(mat="grey_paint", w=0.19):
    """Round steel tube frame of a stacking classroom chair."""
    for s in (-1, 1):
        tube(mat, rnd([(s * (w + .02), .235, .012), (s * w, .19, .43), (s * w, -.19, .43), (s * (w + .02), -.27, .012)], .05), .0115)
        tube(mat, rnd([(s * (w - .02), -.12, .432), (s * (w - .02), -.215, .45), (s * (w - .022), -.262, .80)], .05), .0105)
        if not FAR:
            for y in (.235, -.27):
                lathe("rubber", [(.016, 0), (.016, .03), (.009, .032)], 6, T(s * (w + .02), y, 0))
    if not FAR:
        for y in (.13, -.15):
            tube(mat, [(-w, y, .43), (w, y, .43)], .009, n=6)


@model
def chair_shell():
    seat_frame()
    cushion("plastic", .44, .42, .014, T(0, .02, .449, 3), .08, .004, .012, .006)
    cushion("plastic", .43, .29, .014, up(0, -.245, .705, 8), .07, .003, .035)


@model
def chair_tablet():
    chair_shell()
    tube("grey_paint", rnd([(.19, .06, .43), (.30, .07, .44), (.305, .10, .69)], .05), .0115)
    plate("laminate", rpoly([(.37, -.13), (.37, .47), (.02, .47), (.02, .25), (.23, .15), (.23, -.13)], .06, 4), .017, T(0, 0, .705))
    if not FAR:
        tube("grey_paint", [(.305, .10, .69), (.20, .36, .69)], .008, n=5)
        for y in (-.1, 0, .1):
            tube("grey_paint", rnd([(-.19, y, .42), (-.17, y, .27), (.17, y, .27), (.19, y, .42)], .04, 2), .003, n=4)
        tube("grey_paint", [(-.17, -.13, .27), (-.17, .13, .27)], .003, n=4)
        tube("grey_paint", [(.17, -.13, .27), (.17, .13, .27)], .003, n=4)


@model
def desk_two():
    """Two-seat brown wooden desk on a steel frame (origin = middle of the desk)."""
    rbox("wood", (1.24, .44, .03), (0, 0, .745), .007)
    box("wood", (1.12, .02, .34), (0, .19, .53), drop="td")
    for s in (-1, 1):
        for y in (-.17, .17):
            rbox("grey_paint", (.03, .03, .72), (s * .56, y, .37), .004)
        rbox("grey_paint", (.03, .40, .03), (s * .56, 0, .03), .004)
        if not FAR:
            rbox("grey_paint", (.025, .34, .025), (s * .56, 0, .70), .004)
    if not FAR:
        rbox("wood", (1.10, .26, .016), (0, .05, .60), .003)
        rbox("grey_paint", (1.10, .025, .025), (0, .17, .22), .004)


@model
def desk_teacher():
    rbox("wood", (1.5, .75, .032), (0, 0, .755), .008)
    rbox("wood", (.026, .70, .73), (-.71, 0, .37), .004)
    rbox("wood", (1.40, .02, .46), (0, .31, .49), .004)
    rbox("wood", (.42, .66, .68), (.50, -.01, .39), .004)
    if not FAR:
        for i, z in enumerate((.62, .42, .17)):
            h = (.17, .20, .26)[i]
            rbox("wood", (.38, .018, h), (.50, -.345, z), .005)
            tube("steel", rnd([(.44, -.352, z + .03), (.44, -.375, z + .03), (.56, -.375, z + .03), (.56, -.352, z + .03)], .012, 2), .005, n=6)
        rbox("black", (.40, .62, .05), (.50, -.01, .025), .003)
        rbox("paper", (.21, .29, .012), (-.2, -.05, .777), .002, T(rz=8), col("#ece8dc"))
        rbox("cloth", (.23, .31, .018), (-.45, .02, .78), .003, T(rz=-14), col("#7a1f24"))


@model
def rostrum():
    """Lectern: brown wood with a sloped top; the speaker stands at -Y."""
    rbox("wood", (.62, .44, .05), (0, 0, .025), .008)
    rbox("wood", (.54, .36, 1.0), (0, 0, .55), .008)
    if not FAR:
        plate("wood_dark", [(-.2, -.36), (.2, -.36), (.2, .36), (-.2, .36)], .016, up(0, .185, .56), [[(-.17, -.33), (.17, -.33), (.17, .33), (-.17, .33)]], back=False)
        rbox("wood_dark", (.58, .40, .03), (0, 0, 1.045), .008)
    m = T(0, -.02, 1.14, 14)
    rbox("wood", (.64, .48, .028), (0, 0, 0), .008, m)
    if not FAR:
        for s in (-1, 1):
            rbox("wood", (.022, .46, .05), (s * .309, 0, .02), .006, m)
        rbox("wood", (.60, .02, .035), (0, -.225, .028), .006, m)
        box("wood", (.54, .36, .10), (0, 0, 1.09), drop="td")
        rbox("paper", (.21, .28, .006), (-.06, -.03, .018), .001, m, col("#f4f1e8"))
        tube("black", rnd([(.2, .16, 1.16), (.2, .17, 1.34), (.13, .02, 1.42)], .1, 5), .006, n=6)
        lathe("black", [(0, 0), (.013, .004), (.016, .03), (.012, .05), (0, .055)], 8, T(.13, .02, 1.42, 62, 0, -28))
        lathe("black", [(.03, 0), (.03, .012), (.008, .016)], 10, T(.2, .16, 1.15))


@model
def whiteboard():
    """3 m board on the wall (wall at y = 0, looking +Y)."""
    card("board", 2.96, 1.16, up(0, .024, 1.5))
    for z in (.905, 2.095):
        rbox("steel", (3.04, .032, .035), (0, .016, z), .005)
    for s in (-1, 1):
        rbox("steel", (.035, .032, 1.2), (s * 1.5, .016, 1.5), .005)
    if not FAR:
        rbox("steel", (1.2, .085, .014), (0, .06, .885), .004)
        for i, k in enumerate(("#1b3f9c", "#a81c1c", "#17181a")):
            tube("plastic", [(-.3 + i * .16, .06, .9), (-.17 + i * .16, .066, .9)], .008, n=6, caps=True, c=col(k))
        rbox("cloth", (.14, .05, .035), (.32, .055, .91), .006, c=col("#2b3f66"))


@model
def screen_pull():
    """Roll-down projector screen; origin at the ceiling on the wall."""
    rbox("painted", (2.3, .085, .09), (0, .07, -.12), .012)
    box("black", (2.12, .003, 1.42), (0, .07, -.86), drop="lrtd")
    card("projection", 2.02, 1.26, up(0, .0735, -.86))
    rbox("black", (2.14, .02, .02), (0, .07, -1.58), .005)
    if not FAR:
        for s in (-1, 1):
            rbox("steel", (.03, .08, .12), (s * 1.0, .04, -.06), .004)


@model
def projector():
    """Hangs from the ceiling; throws towards +Y."""
    tube("painted", [(0, 0, 0), (0, 0, -.42)], .018, n=8)
    lathe("painted", [(.06, 0), (.06, -.02), (.02, -.03)][::-1], 10)
    rbox("painted", (.34, .27, .10), (0, 0, -.48), .018)
    if not FAR:
        lathe("black", [(.0, .0), (.034, 0), (.038, .03), (.030, .035), (.026, .02), (0, .02)], 12, T(-.08, .13, -.485, -90))
        for i in range(5):
            box("black", (.005, .16, .006), (.171, 0, -.45 - i * .014), drop="b")
        rbox("grey_paint", (.2, .2, .012), (0, 0, -.424), .003)


@model
def fan_ceiling():
    """Three-blade ceiling fan; everything but the rod spins in the game's shader."""
    tube("painted", [(0, 0, 0), (0, 0, -.36)], .013, n=8)
    lathe("painted", [(.0, -.055), (.05, -.05), (.058, 0)], 12)
    lathe("painted", [(0, -.47), (.07, -.465), (.115, -.435), (.12, -.40), (.08, -.375), (.02, -.355)], 16)
    for k in range(3):
        m = T(rz=k * 120) @ T(0, 0, -.415, 0, 9)
        plate("painted", [(-.055, .19), (.055, .19), (.078, .68), (-.065, .70)] if FAR else rpoly([(-.055, .19), (.055, .19), (.078, .68), (-.065, .70)], .03, 2), .005, m)
        if not FAR:
            rbox("steel", (.035, .14, .008), (0, .15, .0), .003, m)


def monitor(m, s=1.0, back="black", c=None):
    """Computer screen looking -Y (at a sitter who looks +Y)."""
    rbox("black", (.54 * s, .020, .325 * s), (0, -.004, .30), .006, m)
    box(back, (.536 * s, .014, .32 * s), (0, .012, .30), m, c=c, drop="f" if back == "black" else "")
    card("screen", .515 * s, .295 * s, m @ T(0, -.0147, .303, 90), uv01=True)
    if FAR:
        return
    rbox(back, (.30 * s, .03, .2 * s), (0, .02, .30), .01, m, c)
    strip(back, [(0, .035, .30), (0, .045, .012)], .055, .018, m, c=c)
    rbox(back, (.24, .18, .014), (0, .03, .007), .006, m, c)


def keyboard(m):
    if FAR:
        return
    rbox("black", (.44, .135, .018), (0, 0, .009), .005, m)
    card("keys", .425, .118, m @ T(0, 0, .0186), uv01=True)


def mouse(m):
    if FAR:
        return
    lathe("black", [(.031, .0), (.031, .012), (.022, .027), (0, .032)], 10, m @ Matrix.Diagonal((.95, 1.6, 1, 1)))


def tower(m, k="black"):
    rbox(k, (.18, .42, .40), (0, 0, .20), .006, m)
    if FAR:
        return
    rbox("grey_paint", (.165, .012, .37), (0, -.213, .20), .005, m)
    for z in (.345, .30):
        rbox("black", (.148, .008, .036), (0, -.219, z), .002, m)
    lathe("chrome", [(0, .004), (.009, .003), (.010, 0)][::-1], 8, m @ T(0, -.219, .24, 90))
    for i in range(6):
        box("black", (.11, .004, .006), (0, -.2195, .16 - i * .018), m=m, drop="lrftd")


@model
def lab_bench():
    """One computer place, 1.2 m wide; the sitter is at the origin."""
    y = .62
    rbox("laminate", (1.198, .66, .028), (0, y, .746), .006)
    for s in (-1, 1):
        rbox("grey_paint", (.03, .56, .04), (s * .575, y, .02), .005)
        rbox("grey_paint", (.03, .05, .70), (s * .575, y + .20, .38), .005)
        rbox("grey_paint", (.03, .05, .70), (s * .575, y - .20, .38), .005)
    rbox("laminate", (1.12, .018, .40), (0, y + .23, .53), .003)
    monitor(T(-.04, y + .10, .76))
    keyboard(T(-.04, y - .17, .76))
    mouse(T(.30, y - .16, .76))
    tower(T(.43, y + .02, .0))
    if not FAR:
        rbox("cloth", (.23, .19, .003), (.31, y - .16, .7615), .001, c=col("#20242c"))
        tube("black", rnd([(-.04, y + .16, .80), (.02, y + .30, .765), (.05, y + .325, .70), (.35, y + .25, .28)], .06), .004, n=4)


def swivel_base(dark="black"):
    for i in range(5):
        a = i * 72 + 18
        m = T(rz=a)
        if FAR:
            tube(dark, [(0, 0, .10), (.29, 0, .05)], .022, m)
            continue
        strip(dark, [(.02, 0, .115), (.17, 0, .102), (.29, 0, .062)], .042, .026, m, (0, 1, 0))
        lathe("rubber", [(0, 0), (.020, 0), (.026, .006), (.026, .034), (.020, .04), (0, .04)], 8, m @ T(.285, -.02, .027, -90))
    lathe(dark, [(.045, .085), (.045, .13), (.03, .15), (.028, .30), (.019, .305), (.019, .40)], 12)


@model
def chair_swivel():
    """Red cloth typist chair, black five-star base (library-conference-room)."""
    swivel_base()
    rbox("black", (.20, .24, .035), (0, -.01, .405), .01)
    cushion("cloth", .48, .46, .065, T(0, .02, .455, 1), .15, .014, -.006, -.008, 4)
    strip("black", rnd([(0, -.06, .41), (0, -.27, .405), (0, -.325, .56), (0, -.29, .83)], .09, 4), .058, .026)
    cushion("cloth", .43, .43, .045, up(0, -.262, .80, 5), .17, .012, .028, -.012, 4)
    if not FAR:
        rbox("black", (.13, .035, .12), (0, -.295, .80), .012)
        tube("black", [(.09, .02, .395), (.22, .05, .375)], .006, n=6)
        rbox("black", (.045, .03, .012), (.235, .052, .372), .005)


@model
def chair_office():
    """High-backed staff chair with arms."""
    swivel_base()
    cushion("cloth", .50, .48, .08, T(0, .02, .46), .10, .016)
    cushion("cloth", .48, .68, .07, up(0, -.27, .86, 9), .12, .02, .03, -.02)
    for s in (-1, 1):
        strip("black", rnd([(s * .22, .02, .43), (s * .29, .02, .45), (s * .29, .0, .66)], .05), .05, .016, side=(0, 1, 0))
        rbox("black", (.06, .27, .028), (s * .29, -.01, .67), .012)


@model
def table_library():
    """1.8 m reading table with a dark glass top on a cream steel frame (library-reading-hall)."""
    rbox("oak", (1.8, .94, .022), (0, 0, .735), .004)
    rbox("glass_top", (1.77, .91, .01), (0, 0, .752), .003)
    for sx in (-1, 1):
        for sy in (-1, 1):
            rbox("painted", (.055, .055, .715), (sx * .85, sy * .40, .365), .006)
            if not FAR:
                rbox("black", (.06, .06, .012), (sx * .85, sy * .40, .006), .002)
                plate("painted", [(0, 0), (.13, 0), (0, -.13)], .02, Matrix(((sx * -1, 0, 0, sx * .823), (0, 0, 1, sy * .40), (0, 1, 0, .69), (0, 0, 0, 1))) if sx < 0 else T(.823, sy * .40, .69) @ Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    for sy in (-1, 1):
        rbox("painted", (1.66, .03, .06), (0, sy * .40, .69), .005)
    for sx in (-1, 1):
        rbox("painted", (.03, .76, .06), (sx * .85, 0, .69), .005)


@model
def chair_bent():
    """Bentwood reading chair with green cushions (library-reading-hall)."""
    for s in (-1, 1):
        x = s * .245
        # Front leg bends over into the arm and runs back to the upright.
        strip("oak", rnd([(x, .275, 0), (x, .255, .20), (x, .262, .47), (x, .05, .505), (x, -.235, .60)], .10, 3), .036, .022, side=(1, 0, 0))
        # Back leg and upright in one curved piece.
        strip("oak", rnd([(x, -.315, 0), (x, -.235, .24), (x, -.225, .46), (x, -.33, .87)], .16, 3), .036, .026, side=(1, 0, 0))
    if not FAR:
        for y in (.225, -.20):
            rbox("oak", (.455, .022, .05), (0, y, .405), .004)
        for s in (-1, 1):
            rbox("oak", (.02, .42, .045), (s * .222, .01, .405), .004)
            for y, z in ((-.226, .50), (-.292, .74)):
                lathe("black", [(0, .003), (.008, .002), (.009, 0)][::-1], 7, T(s * .2645, y, z, 0, s * 90))
    cushion("cloth", .455, .46, .055, T(0, .015, .452, 2.5), .05, .012)
    cushion("cloth", .445, .31, .042, up(0, -.268, .725, 13), .035, .008, .03)


@model
def carrel():
    """Light oak study carrel: round-topped sides with a quarter-round window (library-reading-hall).
    The reader sits at the origin; the desk is in front."""
    w = .98
    def side_outline():
        r = .33
        return [(-r, 0), (r, 0), (r, .94)] + arc(0, .94, r, 12, 168, 14) + [(-r, .94)]
    win = [(-.02, .86)] + arc(-.02, .86, .235, 0, 90, 8)
    win2 = [(-.06, .86), (-.06, 1.095)] + arc(-.06, .86, .2, 98, 180, 5)
    for s in (-1, 1):
        # Panel in the y-z plane; its outline x runs along depth.
        m = Matrix(((0, 0, 1, s * w / 2), (1, 0, 0, .50), (0, 1, 0, .03), (0, 0, 0, 1)))
        plate("oak", side_outline(), .028, m, [] if FAR else [win, win2])
        rbox("black", (.026, .62, .035), (s * w / 2, .50, .017), .002)
        if not FAR:
            for dy in (-.05, .02):
                lathe("rubber", [(0, .003), (.02, .003), (.024, 0)][::-1], 10, T(s * (w / 2 + .014), .30 + dy, .70, 0, s * 90))
    rbox("oak", (w - .03, .54, .028), (0, .47, .745), .005)
    rbox("oak", (w - .03, .02, .43), (0, .75, .955), .004)
    rbox("oak", (w - .03, .018, .5), (0, .66, .48), .004)
    rbox("oak", (w - .03, .22, .022), (0, .64, 1.10), .004)
    if not FAR:
        rbox("paper", (.20, .003, .14), (.18, .738, .95), .0008, c=col("#f1efe6"))
        rbox("painted", (.09, .02, .09), (-.32, .738, .92), .004)


BOOKS = ["#6b1f22", "#1e3a5c", "#2f5138", "#7c5a2a", "#26262a", "#8f8a7c", "#a33a1e", "#3f2a55", "#b59a5c", "#1f6068", "#c9c2ae", "#53301f", "#274b8a", "#8a2648", "#42574a"]


def book_row(x0, x1, z, depth, hmax, y0):
    """A shelf of spines looking +Y, with gaps and a few leaning books."""
    x, rng = x0, RND
    run = 0
    while x < x1 - .02:
        if run <= 0:
            run = rng.randint(4, 12)
            tone, h0, w0 = rng.choice(BOOKS), rng.uniform(.62, .95) * hmax, rng.uniform(.022, .052)
            if rng.random() < .16:
                x += rng.uniform(.04, .16)
                continue
        same = rng.random() < .55
        k = col(tone if same else rng.choice(BOOKS))
        k = tuple(v * rng.uniform(.8, 1.25) for v in k)
        w = w0 * rng.uniform(.75, 1.3)
        h = min(hmax, h0 * rng.uniform(.92, 1.06))
        y = y0 - rng.uniform(0, .025)
        w = min(w, x1 - x)
        a, b = x, x + w - .0015
        sk = rng.uniform(-.004, .004)
        # Normals fan out across the spine so it shades as if rounded; u picks the label style.
        top, s = z + h, rng.random()
        V = [(b, y, z), (a, y, z), (a + sk, y, top), (b + sk, y, top)]
        emit("book", V, [(0, 1, 2, 3)], [(.6, .8, 0), (-.6, .8, 0), (-.6, .8, 0), (.6, .8, 0)], [(s, 0), (s, 0), (s, 1), (s, 1)], c=k)
        emit("paper", [(a + sk, y, top), (b + sk, y, top), (b + sk, y - depth, top), (a + sk, y - depth, top)], [(0, 1, 2, 3)], c=(.55, .5, .42))
        x += w
        run -= 1


@model
def bookshelf():
    """2.2 m library shelf, 2.1 m high, books looking +Y."""
    w, h, d = 2.2, 2.1, .38
    for s in (-1, 1):
        rbox("oak", (.028, d, h), (s * (w / 2 - .014), 0, h / 2), .004)
    rbox("oak", (.024, d - .02, h - .1), (0, -.005, h / 2), .003)
    box("oak", (w - .04, .012, h - .1), (0, -d / 2 + .012, h / 2), drop="lrtd")
    rbox("oak", (w + .01, d + .02, .035), (0, 0, h - .012), .006)
    box("wood_dark", (w - .05, .02, .09), (0, d / 2 - .04, .045), drop="lrbtd")
    zs = [.10, .49, .88, 1.27, 1.66]
    for z in zs:
        rbox("oak", (w - .05, d - .02, .024), (0, 0, z), .003)
        for x0, x1 in ((-w / 2 + .04, -.02), (.02, w / 2 - .04)):
            if FAR:
                V = [(x1, .13, z + .012), (x0, .13, z + .012), (x0, .13, z + .30), (x1, .13, z + .30)]
                emit("book_row", V, [(0, 1, 2, 3)], [(0, 1, 0)] * 4, [(x0 + z * 7, 0), (x1 + z * 7, 0), (x1 + z * 7, 1), (x0 + z * 7, 1)])
            else:
                book_row(x0, x1, z + .012, .2, .31, .155)
    if not FAR:
        rbox("painted", (.30, .012, .11), (-w / 4, d / 2 + .006, h - .10), .003)
        rbox("painted", (.30, .012, .11), (w / 4, d / 2 + .006, h - .10), .003)


def sofa(w, seats, mat="cloth", wood="oak"):
    for s in (-1, 1):
        rbox(wood, (.05, .78, .60), (s * (w / 2 - .025), -.02, .32), .012)
        rbox(wood, (.10, .80, .03), (s * (w / 2 - .035), -.02, .635), .01)
    rbox(wood, (w - .1, .70, .10), (0, -.02, .16), .006)
    rbox(mat, (w - .1, .08, .62), (0, -.40, .52), .02, T(rx=0))
    k = (w - .11) / seats
    for i in range(seats):
        x = -w / 2 + .055 + k * (i + .5)
        cushion(mat, k - .008, .66, .17, T(x, .03, .315), .035, .03, seg=2)
        cushion(mat, k - .008, .46, .15, up(x, -.30, .63, 13), .05, .035, seg=2)


@model
def sofa_two():
    """Dark green two-seat sofa with oak sides (library-reading-hall)."""
    sofa(1.5, 2)


@model
def sofa_one():
    sofa(.86, 1)


@model
def sofa_cream():
    """Common-room three-seater."""
    sofa(2.05, 3, "cloth", "wood")


@model
def table_coffee():
    rbox("wood", (1.0, .55, .03), (0, 0, .42), .008)
    rbox("glass_top", (.80, .38, .006), (0, 0, .438), .002)
    rbox("wood", (.88, .44, .018), (0, 0, .16), .004)
    for sx in (-1, 1):
        for sy in (-1, 1):
            rbox("wood", (.05, .05, .405), (sx * .44, sy * .22, .203), .006)
    if not FAR:
        for i, k in enumerate(("#a33a1e", "#1e3a5c", "#d8d2c0")):
            rbox("paper", (.21, .28, .006), (-.2, .03, .444 + i * .006), .001, T(rz=i * 9 - 6), col(k))


@model
def counter_library():
    """Orange-wood issue desk; readers stand at +Y, staff at -Y."""
    w = 3.0
    rbox("oak", (w, .05, 1.02), (0, .32, .53), .006)
    for s in (-1, 1):
        rbox("oak", (.05, .74, 1.02), (s * (w / 2 - .025), -.02, .53), .006)
    rbox("oak", (w + .06, .34, .04), (0, .27, 1.06), .01)
    rbox("laminate", (w - .1, .62, .03), (0, -.04, .76), .005)
    box("black", (w - .02, .7, .06), (0, 0, .03), drop="td")
    if not FAR:
        for i in range(4):
            x = -w / 2 + w * (i + .5) / 4
            plate("wood", [(-.31, -.38), (.31, -.38), (.31, .38), (-.31, .38)], .02, up(x, .348, .54), [[(-.27, -.34), (.27, -.34), (.27, .34), (-.27, .34)]], back=False)
        for i in range(3):
            rbox("book", (.17, .24, .04), (.95 + .012 * i, .26, 1.10 + i * .041), .003, c=col(BOOKS[i * 2]))
        monitor(T(-.55, .0, .775, rz=0))
        keyboard(T(-.55, -.24, .775))
        rbox("painted", (.30, .22, .1), (.3, .0, .825), .015)
        rbox("glass_dark", (.10, .004, .05), (.3, -.111, .84), .001)
    else:
        monitor(T(-.55, .0, .775))


@model
def reception():
    """Dark carved wooden reception (blockb-hall-dome); visitors at +Y."""
    w = 2.4
    rbox("wood_dark", (w, .05, 1.04), (0, .33, .54), .006)
    for s in (-1, 1):
        rbox("wood_dark", (.05, .76, 1.04), (s * (w / 2 - .025), -.02, .54), .006)
    rbox("wood_dark", (w + .1, .36, .045), (0, .27, 1.085), .014)
    rbox("wood_dark", (w - .1, .62, .03), (0, -.05, .76), .005)
    rbox("wood_dark", (w + .05, .80, .09), (0, -.01, .045), .012)
    if not FAR:
        for i in range(4):
            x = -w / 2 + w * (i + .5) / 4
            rbox("wood_dark", (w / 4 - .10, .025, .62), (x, .36, .56), .012)
            rbox("wood_dark", (w / 4 - .20, .025, .50), (x, .372, .56), .012)
        for i in range(5):
            x = -w / 2 + .03 + (w - .06) * i / 4
            rbox("wood_dark", (.05, .04, .92), (x, .365, .57), .012)
        monitor(T(.5, .0, .775))
        keyboard(T(.5, -.24, .775))
        rbox("black", (.16, .2, .05), (-.35, .0, .80), .012)
        tube("black", rnd([(-.42, .08, .86), (-.42, -.08, .86)], .02), .014, caps=True)
        rbox("paper", (.32, .24, .025), (-.8, .27, 1.12), .003, c=col("#7a1f24"))


@model
def counter_office():
    """Plain office service counter, 2.4 m; visitors at +Y."""
    w = 2.4
    rbox("laminate", (w, .04, 1.0), (0, .28, .53), .005)
    for s in (-1, 1):
        rbox("wood", (.04, .62, 1.0), (s * (w / 2 - .02), -.01, .53), .006)
    rbox("wood", (w + .06, .42, .04), (0, .20, 1.05), .009)
    rbox("laminate", (w - .1, .5, .028), (0, -.04, .76), .005)
    box("black", (w - .02, .6, .06), (0, 0, .03), drop="td")
    if not FAR:
        for i in range(1, 4):
            box("wood", (.012, .01, .95), (-w / 2 + w * i / 4, .303, .53), drop="btd")
        box("wood", (w - .06, .01, .05), (0, .303, .11), drop="btd")
        monitor(T(-.4, .0, .775))
        keyboard(T(-.4, -.24, .775))
        rbox("steel", (.26, .34, .02), (.7, .2, 1.08), .004)
        rbox("paper", (.21, .297, .02), (.7, .2, 1.097), .002, c=col("#eee9dc"))
        lathe("black", [(.035, 0), (.038, .09), (.034, .09), (.032, .01)], 10, T(.35, .24, 1.07))
        for i in range(4):
            tube("plastic", [(.35 + .01 * i - .015, .24, 1.08), (.35 + .03 * i - .045, .25 + .01 * i, 1.22)], .004, n=5, c=col(("#1b3f9c", "#a81c1c", "#17181a", "#1b3f9c")[i]))


@model
def counter_cafe():
    """Cafe serving counter: steel top, glass display, tiled front; customers at +Y."""
    w = 3.6
    rbox("marble_top", (w, .06, .86), (0, .34, .47), .006)
    for s in (-1, 1):
        rbox("marble_top", (.06, .76, .86), (s * (w / 2 - .03), 0, .47), .006)
    rbox("steel", (w + .06, .84, .035), (0, 0, .92), .008)
    box("black", (w - .04, .7, .06), (0, 0, .03), drop="td")
    # Hot case with a sloped glass front, trays inside.
    x = -.85
    for s in (-1, 1):
        plate("steel", [(-.30, 0), (.32, 0), (.32, .16), (.12, .46), (-.30, .46)], .016, Matrix(((0, 0, 1, x + s * .75), (1, 0, 0, 0), (0, 1, 0, .94), (0, 0, 0, 1))))
    rbox("steel", (1.52, .44, .025), (x, -.09, 1.41), .006)
    box("black", (1.48, .012, .44), (x, -.30, 1.17), drop="btdlr")
    if not FAR:
        # Only the frame bars and a top rail: clear glass would cost a second pass.
        tube("steel", [(x - .75, .32, 1.10), (x + .75, .32, 1.10)], .008, n=6)
        for i in range(4):
            tx = x - .555 + i * .37
            rbox("steel", (.33, .5, .05), (tx, .02, .965), .008)
            for k in range(7):
                a = RND.random()
                lathe("paper", [(.045, 0), (.05, .02), (.03, .045), (0, .05)], 7, T(tx - .1 + .1 * (k % 3), -.14 + .13 * (k // 3), .985, 0, 0, a * 90), col(("#c98a35", "#a65a22", "#d9b56b", "#8a4a1e")[i]))
        rbox("glow", (1.4, .03, .02), (x, -.05, 1.39), .003)
        rbox("black", (.34, .30, .12), (.55, -.05, 1.0), .015)
        card("screen", .26, .17, T(.55, -.235, 1.16, 78), uv01=True)
        rbox("black", (.29, .02, .20), (.55, -.225, 1.16), .006, T(0, 0, 0))
        lathe("steel", [(.11, 0), (.11, .30), (.10, .33), (.03, .36), (0, .37)], 14, T(1.15, -.05, .94))
        lathe("steel", [(.11, 0), (.11, .30), (.10, .33), (.03, .36), (0, .37)], 14, T(1.45, -.05, .94))
        for i in range(2):
            lathe("paper", [(.034, 0), (.042, .24), (.0, .24)], 10, T(.9, .16 + i * .1, .94), col("#f3efe4"))


@model
def counter_food():
    """3.6 m of the long food counter in the cafe of block F, after the owner's photo: steel body, pans of
    food behind slanted glass, a wide glass shelf where plates wait, three tray rails; customers at +Y."""
    w = 3.6
    # White tiles in front, three rows with dark joints, as in the photo of January.
    box("ceramic", (w, .05, .80), (0, .36, .47), c=col("#f1f2f2"), drop="t")
    if not FAR:
        for z in (.33, .60):
            box("ceramic", (w, .004, .006), (0, .387, z), c=col("#a9acad"), drop="tbd")
        for k in range(1, 6):
            box("ceramic", (.006, .004, .80), (-w / 2 + k * .6, .387, .47), c=col("#a9acad"), drop="tbd")
    for s in (-1, 1):
        rbox("steel", (.05, .76, .80), (s * (w / 2 - .025), 0, .47), .006)
    rbox("steel", (w, .84, .03), (0, 0, .885), .006)
    box("black", (w - .04, .7, .06), (0, 0, .03), drop="td")
    # Posts, the glass shelf on top and the slanted glass towards the customers.
    glass = col("#c9dcd6")
    for k in range(4):
        x = -w / 2 + .05 + k * (w - .1) / 3
        tube("steel", [(x, -.22, .9), (x, -.22, 1.30)], .014, caps=True)
        tube("steel", [(x, .40, .9), (x, .16, 1.30)], .012, caps=True)
    rbox("frosted", (w, .52, .014), (0, -.06, 1.315), .003, c=glass)
    rbox("steel", (w, .02, .02), (0, .405, .935), .004)
    # Tray rails on brackets.
    for i, y in enumerate((.52, .61, .70)):
        tube("chrome", [(-w / 2, y, .83), (w / 2, y, .83)], .016, n=8, caps=True)
    for k in range(4):
        x = -w / 2 + .2 + k * (w - .4) / 3
        rbox("steel", (.03, .36, .03), (x, .55, .79), .004)
    if FAR:
        for i in range(6):
            box("paper", (.50, .46, .02), (-w / 2 + .33 + i * .588, .05, .905), c=col(("#c98a35", "#8a3b1e", "#d9b56b", "#6e7a2e", "#b5622a", "#d8c48a")[i]), drop="d")
        return
    for i in range(6):
        x, food = -w / 2 + .33 + i * .588, col(("#c98a35", "#8a3b1e", "#d9b56b", "#6e7a2e", "#b5622a", "#d8c48a")[i])
        for sx, sy, px, py in ((.52, .02, 0, .27), (.52, .02, 0, -.17), (.02, .44, .26, .05), (.02, .44, -.26, .05)):
            rbox("chrome", (sx, sy, .045), (x + px, .0 + py, .92), .004)
        box("paper", (.50, .42, .012), (x, .05, .912), c=food, drop="d")
        for k in range(9):
            a, r = RND.random() * tau, .06 + .13 * RND.random()
            lathe("paper", [(.05, 0), (.045, .018), (.02, .032), (0, .034)], 7, T(x + r * cos(a), .05 + r * .8 * sin(a), .915), tuple(v * (.75 + .5 * RND.random()) for v in food[:3]))
        tube("steel", [(x + .12, .10, .94), (x + .2, -.26, .985)], .007, n=5)
    # Plates of rice waiting on the shelf, a carton of plastic spoons at one end.
    for i in range(5):
        x = -.95 + i * .34 + .05 * RND.random()
        lathe("ceramic", [(.05, 0), (.11, .012), (.13, .022), (.10, .016), (0, .012)], 16, T(x, -.10, 1.323))
        lathe("paper", [(.085, .012), (.07, .035), (.035, .052), (0, .056)], 9, T(x, -.10, 1.325), col("#e2b84a" if i % 2 else "#e8dcae"))
    rbox("paper", (.24, .18, .20), (1.45, -.10, 1.42), .004, c=col("#b98d5c"))
    for i in range(8):
        tube("paper", [(1.38 + .02 * i, -.14 + .02 * (i % 4), 1.50), (1.36 + .024 * i, -.15 + .03 * (i % 4), 1.60)], .005, n=4, c=col("#eef2f2"))


def facing(mat, x0, x1, z0, z1, y, c):
    """One rectangle looking +Y: labels, tiles."""
    emit(mat, [(x1, y, z0), (x0, y, z0), (x0, y, z1), (x1, y, z1)], [(0, 1, 2, 3)], c=c, ao=False)


def shelf_goods(z):
    """0.7 m of drinks and snacks on a shelf at height z: cans, bottles and boxes with plain made-up labels."""
    pale, foil = col("#e9e4d6"), col("#b9bdc0")
    cans = ("#a3251c", "#a3251c", "#1f6b34", "#c47a17")
    drinks = (("#5a1712", "#c9cfd0"), ("#b9541a", "#f0e2c0"), ("#2d7a3a", "#e6ecd8"))
    boxes = ((.105, .235, "#7c1d47", "#e8cf9a"), (.085, .19, "#c9a45c", "#6d2a1c"))
    for k, c in enumerate(cans):
        x = -.312 + k * .07
        if FAR:
            box("plastic", (.056, .056, .118), (x, .07, z + .059), c=col(c), drop="td")
            facing("plastic", x - .028, x + .028, z + .035, z + .08, .0995, pale)
            continue
        for r in range(2):
            m = T(x, .075 - r * .075, z, 0, 0, 40 * k + 70 * r)
            lathe("plastic", [(.025, 0), (.0325, .009), (.0325, .106)], 9, m, col(c))
            lathe("steel", [(.0325, .106), (.0265, .117), (.0265, .121), (.024, .118), (0, .118)], 9, m)
            if not r:
                lathe("plastic", [(.0329, .034), (.0329, .078)], 9, m, pale)
                lathe("plastic", [(.0332, .05), (.0332, .058)], 9, m, col(c))
    for k, (c, label) in enumerate(drinks):
        x = -.03 + k * .072
        if FAR:
            box("plastic", (.054, .054, .15), (x, .07, z + .075), c=col(c), drop="td")
            box("plastic", (.024, .024, .06), (x, .07, z + .18), c=col(c), drop="td")
            facing("plastic", x - .027, x + .027, z + .06, z + .115, .0985, col(label))
            continue
        for r in range(2):
            m = T(x, .075 - r * .08, z)
            lathe("plastic", [(.027, 0), (.032, .012), (.032, .125), (.029, .152), (.0125, .19), (.0125, .205)], 9, m, col(c))
            lathe("plastic", [(.0155, .204), (.0155, .222), (0, .223)], 7, m, col("#d8d8d2" if k % 3 else "#b3261e"))
            if not r:
                lathe("plastic", [(.0325, .055), (.0325, .112)], 9, m, col(label))
    x = .335
    for w, h, c, label in reversed(boxes):
        x -= w
        mid = x + w / 2
        if FAR:
            box("paper", (w - .006, .22, h), (mid, 0, z + h / 2), c=col(c), drop="td")
        else:
            rbox("paper", (w - .006, .22, h), (mid, 0, z + h / 2), .003, c=col(c))
            facing("paper", mid - w * .36, mid + w * .36, z + h * .12, z + h * .24, .1115, pale)
        facing("paper", mid - w * .36, mid + w * .36, z + h * .42, z + h * .82, .1115, col(label))


@model
def fridge():
    """Glass-door drinks fridge, front at +Y, plain dark blue (no brand). Over it a steel shelf with cans, bottles and
    snack boxes: 0.7 m wide like the distance between two fridges, so a row of them carries one long shelf."""
    w, d, h = .66, .62, 1.92
    for s in (-1, 1):
        rbox("blue_paint", (.045, d, h), (s * (w / 2 - .022), 0, h / 2), .008)
    rbox("painted", (w, d, .10), (0, 0, .06), .008)
    rbox("blue_paint", (w, d, .24), (0, 0, h - .12), .012)
    # The shelf rests on short posts on top of the fridge; nothing stands above it but the goods.
    shelf = h + .2
    box("steel", (.70, .40, .022), (0, -.06, shelf))
    for x in (-.33, .33):
        for y in (-.24, .12):
            box("steel", (.022, .022, .19), (x, y, h + .095), drop="td")
    if not FAR:
        box("steel", (.70, .008, .03), (0, .142, shelf + .012))
    shelf_goods(shelf + .011)
    box("board", (w - .06, .02, h - .3), (0, -d / 2 + .03, h / 2), drop="btdlr")
    zs = (.14, .46, .78, 1.10, 1.40)
    drinks = ("#7a1512", "#c9571a", "#2f7a2e", "#17324f", "#d9c23a")
    for i, z in enumerate(zs):
        rbox("steel", (w - .09, d - .10, .012), (0, -.01, z), .002)
        if FAR:
            box("plastic", (w - .12, .3, .2), (0, .02, z + .11), c=col(drinks[i]), drop="dblr")
            continue
        for k in range(6):
            lathe("plastic", [(.034, 0), (.034, .13), (.013, .19), (.011, .215)], 7, T(-.235 + k * .094, .16, z + .006), col(drinks[(i + k // 3) % 5]))
    if not FAR:
        plate("grey_paint", [(-w / 2 + .01, .12), (w / 2 - .01, .12), (w / 2 - .01, h - .25), (-w / 2 + .01, h - .25)], .03, Matrix(((-1, 0, 0, 0), (0, 0, 1, d / 2 + .012), (0, 1, 0, 0), (0, 0, 0, 1))), [[(-w / 2 + .055, .17), (w / 2 - .055, .17), (w / 2 - .055, h - .30), (-w / 2 + .055, h - .30)]])
        rbox("black", (.02, .035, .5), (w / 2 - .035, d / 2 + .04, 1.05), .006)


@model
def table_cafe():
    """Wooden top on a thick steel post with a flat foot (owner's photo of the F Block cafe)."""
    rbox("oak", (.86, .86, .034), (0, 0, .738), .006)
    lathe("chrome", [(.0, .72), (.048, .715), (.048, .03), (.06, .02)][::-1], 14)
    rbox("steel", (.46, .46, .016), (0, 0, .01), .005)
    if not FAR:
        rbox("steel", (.34, .34, .01), (0, 0, .714), .003)
        rbox("chrome", (.11, .08, .10), (.05, .02, .805), .006)
        rbox("paper", (.10, .02, .05), (.05, .02, .87), .003, c=col("#f6f4ee"))
        for i, k in enumerate(("#b5201d", "#c98f1c")):
            lathe("plastic", [(.022, 0), (.024, .11), (.008, .135), (.006, .165), (0, .165)], 8, T(-.06 + i * .055, .04, .754), col(k))


@model
def chair_cafe():
    """One-piece plastic shell on a bent wire frame that runs along the floor (owner's photo of the F Block cafe)."""
    for s in (-1, 1):
        tube("chrome", rnd([(s * .17, -.02, .425), (s * .19, .17, .42), (s * .24, .26, .012), (s * .24, -.27, .012), (s * .19, -.16, .425), (s * .17, .0, .425)], .04), .0085)
    if not FAR:
        tube("chrome", [(-.24, .245, .012), (.24, .245, .012)], .0085)
    V, UV, nx, prof = [], [], 6 if not FAR else 2, None
    side = [(.225, .425, .40), (.20, .447, .43), (.05, .438, .455), (-.12, .432, .455), (-.19, .46, .45), (-.225, .55, .45), (-.25, .68, .455), (-.275, .80, .43), (-.285, .85, .34)]
    if FAR:
        side = [side[0], side[3], side[5], side[8]]
    for j, (y, z, w) in enumerate(side):
        k = j / (len(side) - 1)
        for i in range(nx + 1):
            t = 2 * i / nx - 1
            lift = .03 * abs(t) ** 3
            V.append((t * w / 2, y + (lift * 1.5 if k > .5 else 0), z + (lift if k <= .5 else -.02 * abs(t) ** 3)))
            UV.append((t * w / 2, j * .1))
    F = [(j * (nx + 1) + i, (j + 1) * (nx + 1) + i, (j + 1) * (nx + 1) + i + 1, j * (nx + 1) + i + 1) for j in range(len(side) - 1) for i in range(nx)]
    smooth("plastic", V, F, UV)
    smooth("plastic", [(x, y - (.012 if z > .5 else 0), z - (.012 if z <= .5 else 0)) for x, y, z in V], [tuple(reversed(f)) for f in F], UV)


@model
def aud_seat():
    """Fixed auditorium seat: cloth front and rolled top, black glossy back (auditorium-from-seats)."""
    m = up(0, -.225, .70, 12)
    cushion("cloth", .535, .64, .085, m, .09, .018, .012, seg=4)
    plate("black_gloss", [(-.225, -.31), (.225, -.31), (.225, .24), (.19, .275), (-.19, .275), (-.225, .24)], .035, m @ T(0, 0, -.045))
    cushion("cloth", .49, .47, .10, T(0, .03, .425, 3), .06, .02, seg=3)
    box("black", (.47, .43, .04), (0, .02, .37))
    for s in (-1, 1):
        rbox("wood", (.03, .34, .032), (s * .279, .0, .645), .007)
        rbox("black", (.026, .30, .60), (s * .280, -.03, .33), .006)
        if not FAR:
            rbox("black", (.028, .36, .03), (s * .280, -.03, .015), .005)
    if not FAR:
        for s in (-1, 1):
            lathe("steel", [(0, .003), (.006, .002), (.007, 0)][::-1], 7, m @ T(s * .19, .235, -.063, 180))


@model
def seat_class():
    """Padded seat of a classroom row (F-203): cloth on both sides of the back, black frame."""
    rbox("cloth", (.56, .085, .50), (0, -.215, .63), .03)
    rbox("cloth", (.54, .42, .10), (0, .02, .41), .025)
    for s in (-1, 1):
        rbox("black", (.03, .05, .40), (s * .25, -.20, .20), .004)
        rbox("black", (.03, .40, .035), (s * .25, 0, .018), .004)
        if not FAR:
            rbox("black", (.03, .05, .34), (s * .25, .14, .19), .004)


@model
def desk_closed():
    """Desk for two before such seats: closed wooden front to the floor, open black frame behind."""
    rbox("wood", (1.198, .40, .03), (0, 0, .745), .005)
    box("wood", (1.198, .02, .70), (0, .185, .38))
    for s in (-1, 1):
        rbox("black", (.035, .035, .73), (s * .575, -.165, .365), .003)
        rbox("black", (.035, .36, .035), (s * .575, 0, .018), .003)
        if not FAR:
            rbox("black", (.035, .34, .03), (s * .575, 0, .715), .003)
    if not FAR:
        rbox("wood", (1.12, .26, .016), (0, .03, .60), .003)


@model
def platform_class():
    """Low platform under blue carpet before the boards; flat enough to walk over."""
    box("carpet", (5.9, 2.05, .04), (0, 0, .02), drop="d")


@model
def floor_well():
    """Opening in the floor of Block F, 8 x 3.6 m: steel grid over the dark, rails all round, light well above."""
    w, d = 8.0, 3.6
    box("rubber", (w, d, .006), (0, 0, .006), drop="d")
    for i in range(1, 27):
        box("steel", (.03, d, .02), (-w / 2 + i * w / 27, 0, .02), drop="dfb")
    for i in range(1, 12):
        box("steel", (w, .03, .02), (0, -d / 2 + i * d / 12, .021), drop="dlr")
    for s in (-1, 1):
        box("laminate", (w + .1, .16, .03), (0, s * d / 2, .015), drop="d")
        box("laminate", (.16, d - .16, .03), (s * w / 2, 0, .015), drop="d")
    n = 5 if FAR else 8
    for z, r in ((1.0, .024), (.84, .011), (.68, .011), (.52, .011), (.36, .011), (.20, .011)):
        for s in (-1, 1):
            tube("steel", [(-w / 2, s * d / 2, z), (w / 2, s * d / 2, z)], r, n=n if r > .02 else 4)
            tube("steel", [(s * w / 2, -d / 2, z), (s * w / 2, d / 2, z)], r, n=n if r > .02 else 4)
    posts = [(-w / 2 + i * w / 6, s * d / 2) for i in range(7) for s in (-1, 1)]
    posts += [(s * w / 2, y) for y in (-d / 6, d / 6) for s in (-1, 1)]
    for x, y in posts:
        end = abs(x) == w / 2 and abs(y) == d / 2
        tube("steel", [(x, y, 0), (x, y, 1.06 if end else 1.0)], .032 if end else .022, n=n)
        if end:
            lathe("steel", [(0, 1.16), (.035, 1.145), (.05, 1.11), (.035, 1.075), (0, 1.06)], n, T(x, y))
    # Skylight over it, set into the tiled ceiling.
    for s in (-1, 1):
        box("painted", (w, .12, .10), (0, s * 1.75, 2.90), drop="t")
        box("painted", (.12, 3.4, .10), (s * 3.94, 0, 2.90), drop="t")
    box("glow", (w - .2, 3.4, .01), (0, 0, 2.94), drop="tlrfb")
    for i in range(1, 6):
        box("painted", (.06, 3.4, .04), (-w / 2 + i * w / 6, 0, 2.92), drop="t")


@model
def column_park():
    """Column of the basement parking in F 3.15 m high: cream, black and yellow corners."""
    box("painted", (.5, .5, 3.15), (0, 0, 1.575), c=col("#e8dfc4"), drop="td")
    for x in (-1, 1):
        for y in (-1, 1):
            for i in range(6):
                c = (1, 1, 1) if i % 2 else col("#e3b51d")
                box("rubber" if i % 2 else "painted", (.07, .07, .15), (x * .225, y * .225, .275 + i * .15), c=c, drop="td")


@model
def beam_park():
    """7.8 m of a beam between two such columns; its top is the ceiling."""
    box("painted", (7.8, .3, .36), (0, 0, 2.97), c=col("#e8dfc4"), drop="t")


@model
def table_stage():
    """Head table under a white cloth that falls in soft folds; audience at +Y."""
    w, d, h = 1.84, .80, .765
    if FAR:
        box("linen", (w, d, h), (0, 0, h / 2), drop="d")
        return
    per = []
    n = {0: 22, 1: 9}
    corners = [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)]
    for e in range(4):
        a, b = Vector(corners[e]), Vector(corners[(e + 1) % 4])
        out = Vector(((b - a).y, -(b - a).x)).normalized()
        k = n[e % 2]
        per += [(a.lerp(b, i / k), out, e, i) for i in range(k)]
    V, UV = [], []
    zs = [(h, -.012, 0), (h - .008, 0, 0), (h - .16, .006, .35), (.40, .014, .8), (.012, .024, 1.25)]
    phase = [RND.uniform(-.5, .5) for _ in per]
    for z, o, k in zs:
        for i, (p, out, e, j) in enumerate(per):
            corner = j == 0
            wave = (.055 if corner else .017 * sin(i * 2.25 + phase[i])) * k
            q = p + out * (o + wave)
            if corner:
                q += (p.normalized() * .02 * k)
            V.append((q.x, q.y, z))
            UV.append((i * .085, z))
    k = len(per)
    F = [(r * k + i, (r + 1) * k + i, (r + 1) * k + (i + 1) % k, r * k + (i + 1) % k) for r in range(len(zs) - 1) for i in range(k)]
    smooth("linen", V, F, UV)
    box("linen", (w - .02, d - .02, .004), (0, 0, h - .002), drop="dlrfb")
    rbox("black", (.10, .08, .025), (.35, -.12, h + .012), .006)
    tube("black", rnd([(.35, -.12, h + .02), (.35, -.12, h + .2), (.35, -.2, h + .3)], .08), .004, n=5)
    lathe("frosted", [(.03, 0), (.032, .15), (.013, .19), (.013, .21), (0, .21)], 10, T(-.3, .1, h), col("#bfe0ee"))
    rbox("paper", (.21, .297, .004), (.0, -.15, h + .003), .001, c=col("#f4f2ec"))


@model
def bench_steel():
    """Perforated steel three-seater (blockb-hall-dome)."""
    path = [(.245, .405), (.225, .43), (.17, .437), (-.13, .412), (-.19, .425), (-.225, .48), (-.31, .82), (-.335, .85)]
    if FAR:
        path = [path[0], path[3], path[6]]
    for i in (-1, 0, 1):
        x = i * .52
        strip("steel_perf", [(x, y, z) for y, z in path], .50, .008)
        if not FAR:
            for s in (-1, 1):
                strip("chrome", [(x + s * .24, y, z - .004) for y, z in path], .02, .014)
    rbox("grey_paint", (1.62, .06, .05), (0, .02, .375), .006)
    for s in (-1, 1):
        tube("chrome", rnd([(s * .56, .30, .025), (s * .56, .02, .06), (s * .56, -.30, .025)], .1), .02)
        tube("chrome", [(s * .56, .02, .05), (s * .56, .02, .37)], .024)
        if not FAR:
            strip("chrome", rnd([(s * .80, .16, .40), (s * .80, .24, .60), (s * .80, -.02, .635), (s * .80, -.24, .60), (s * .80, -.20, .43)], .09, 4), .04, .012)
            tube("chrome", [(s * .56, .02, .375), (s * .80, .02, .40)], .012)
            for y in (.29, -.29):
                lathe("rubber", [(.026, 0), (.026, .014), (.0, .016)], 8, T(s * .56, y, 0))


@model
def notice_board():
    """Green felt board with pinned papers; wall at y = 0."""
    card("felt", 1.44, .94, up(0, .02, 1.55))
    for z in (1.065, 2.035):
        rbox("wood", (1.54, .034, .05), (0, .017, z), .008)
    for s in (-1, 1):
        rbox("wood", (.05, .034, 1.0), (s * .745, .017, 1.55), .008)
    papers = [(-.52, 1.75, .21, .29, "#f3f0e6"), (-.24, 1.78, .21, .29, "#f1e6a8"), (.05, 1.74, .30, .40, "#e9eef4"), (.43, 1.79, .21, .29, "#f3f0e6"),
              (-.48, 1.35, .30, .21, "#d5e6d0"), (-.12, 1.31, .21, .29, "#f3f0e6"), (.20, 1.30, .21, .29, "#f0cfc6"), (.52, 1.36, .24, .34, "#eef0f2")]
    for i, (x, z, w, h, k) in enumerate(papers[::2] if FAR else papers):
        a = RND.uniform(-3, 3)
        card("print", w, h, up(x, .0235 + i * .0004, z) @ T(rz=a), col(k), True)
        if not FAR:
            lathe("plastic", [(0, .007), (.006, .006), (.006, 0)][::-1], 6, T(x, .024, z + h / 2 - .02, -90), col(("#c01a1a", "#1c4fb0", "#e0b020")[i % 3]))


@model
def water_cooler():
    """Stainless-steel electric cooler with two taps and a drain tray; front at +Y."""
    rbox("steel", (.62, .52, 1.16), (0, 0, .70), .012)
    rbox("steel", (.66, .56, .05), (0, 0, 1.30), .012)
    for sx in (-1, 1):
        for sy in (-1, 1):
            rbox("black", (.04, .04, .12), (sx * .27, sy * .22, .06), .004)
    rbox("steel", (.54, .20, .03), (0, .34, .80), .006)
    if not FAR:
        rbox("black", (.50, .16, .006), (0, .34, .817), .002)
        for s in (-1, 1):
            tube("chrome", rnd([(s * .13, .26, 1.02), (s * .13, .34, 1.02), (s * .13, .34, .97)], .02), .011, n=7, caps=True)
            rbox("plastic", (.014, .035, .05), (s * .13, .315, 1.05), .004, c=col("#1b57b0" if s < 0 else "#c01a1a"))
        for i in range(7):
            box("black", (.40, .004, .008), (0, .261, .58 - i * .035), drop="btdlr")
        rbox("painted", (.22, .004, .09), (0, .262, 1.19), .001)
        lathe("frosted", [(.03, 0), (.034, .09), (.03, .09), (.027, .006), (0, .006)], 10, T(.2, 0, 1.325))


@model
def extinguisher():
    """Red extinguisher on a wall bracket; wall at y = 0."""
    lathe("red_paint", [(.0, .62), (.072, .622), (.078, .64), (.078, 1.02), (.066, 1.065), (.03, 1.09), (.0, 1.092)], 14, T(0, .095, 0))
    if FAR:
        return
    rbox("grey_paint", (.05, .02, .30), (0, .010, .86), .004)
    lathe("grey_paint", [(.0795, .74), (.081, .742), (.081, .765), (.0795, .767)], 14, T(0, .095, 0))
    lathe("steel", [(.016, 1.085), (.016, 1.13), (0, 1.13)], 8, T(0, .095, 0))
    rbox("black", (.022, .13, .016), (0, .13, 1.135), .004, T())
    rbox("black", (.022, .11, .014), (0, .125, 1.165), .004)
    tube("rubber", rnd([(.015, .095, 1.11), (.09, .10, 1.10), (.112, .11, .95), (.10, .11, .72)], .06), .010, n=6, caps=True)
    card("print", .09, .14, T(0, .1735, .87) @ UPR, col("#efe9d8"), True)
    rbox("red_paint", (.16, .006, .22), (0, .004, 1.42), .002)
    card("print", .13, .06, up(0, .0075, 1.45), col("#f6f3ea"))


@model
def bin_blue():
    """120 l blue bin (fblock-atrium)."""
    m = T(0, 0, 0)
    def ring(w, d, z):
        return [(-w / 2, -d / 2, z), (w / 2, -d / 2, z), (w / 2, d / 2, z), (-w / 2, d / 2, z)]
    V = ring(.36, .38, .03) + ring(.47, .50, .86)
    emit("blue_plastic", V, [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)], m=m)
    rbox("blue_plastic", (.51, .54, .035), (0, 0, .87), .012)
    rbox("blue_plastic", (.50, .52, .05), (0, 0, .915), .024, T(0, 0, 0))
    if not FAR:
        rbox("blue_plastic", (.30, .025, .03), (0, .275, .90), .01)
        tube("blue_plastic", [(-.2, -.29, .89), (.2, -.29, .89)], .014, caps=True)
        for s in (-1, 1):
            rbox("blue_plastic", (.03, .06, .04), (s * .17, -.265, .89), .008)
            lathe("rubber", [(0, 0), (.09, 0), (.1, .008), (.1, .042), (.09, .05), (0, .05)], 14, T(s * .205 - (.025), -.17, .1, 0, 90))
        for s in (-1, 1):
            rbox("blue_plastic", (.025, .02, .68), (s * .13, .218, .46), .006, T(0, 0, 0, -4))


@model
def bin_small():
    lathe("black", [(.0, .015), (.115, 0), (.145, .30), (.150, .30), (.150, .315), (.138, .315), (.108, .02), (0, .02)], 14)
    if not FAR:
        for i in range(4):
            a = RND.random() * 6
            lathe("paper", [(0, 0), (.035, .012), (.03, .045), (0, .055)], 5, T(.05 * cos(a + i * 1.7), .05 * sin(a + i * 1.7), .22 + .012 * i, 20 * i, 14 * i), col("#e9e5d9"))


# ---- plants
def fan_leaf(at, yaw, reach, rise, size, blades, tone):
    """A palm fan on a long stalk: blades fold along the middle and droop at the tips."""
    base = Vector(at)
    d = Vector((cos(yaw), sin(yaw), 0))
    tip = base + d * reach + Vector((0, 0, rise))
    mid = base.lerp(tip, .5) + Vector((0, 0, rise * .16)) - d * reach * .12
    pts = [base, base.lerp(mid, .6) + Vector((0, 0, .02)), mid.lerp(tip, .35), tip]
    sweep("leaf", pts, [(.0045 * cos(tau * i / 3), .0045 * sin(tau * i / 3), cos(tau * i / 3), sin(tau * i / 3)) for i in range(3)], c=tuple(v * 1.2 for v in tone))
    side = Vector((-d.y, d.x, 0))
    fwd = (d * .72 + Vector((0, 0, .45))).normalized()
    nor = side.cross(fwd).normalized()
    if nor.z < 0:
        nor = -nor
    for b in range(blades):
        a = math.radians(-118 + 236 * b / (blades - 1))
        q = (fwd * cos(a) + side * sin(a)).normalized()
        L = size * (1 - .22 * abs(a) / 2.1) * RND.uniform(.92, 1.06)
        w = q.cross(nor).normalized() * size * .068
        droop = Vector((0, 0, -1)) * L * (.20 + .12 * RND.random())
        p1, p2 = tip + q * L * .5 + nor * L * .03, tip + q * L + droop
        crease = nor * -.012
        V = [tip, p1 + w, p1 + crease, p1 - w, p2]
        shade = tuple(v * RND.uniform(.8, 1.2) for v in tone)
        n1, n2 = (nor * .85 + w.normalized() * .5).normalized(), (nor * .85 - w.normalized() * .5).normalized()
        F = [(0, 2, 1), (0, 3, 2), (1, 2, 4), (2, 3, 4)] if not FAR else [(0, 3, 1), (1, 3, 4)]
        F = [f if (V[f[1]] - V[f[0]]).cross(V[f[2]] - V[f[0]]).dot(nor) > 0 else tuple(reversed(f)) for f in F]
        emit("leaf", V, F, [nor, n1, nor, n2, (nor + q * .3).normalized()], [(0, 0), (0, .5), (.5, .5), (1, .5), (.5, 1)], c=shade)


def palm(z, count, height, size=.34):
    tone = (1.0, 1.05, .9)
    k = 5 if FAR else count
    for i in range(k):
        t = i / k
        a = i * 2.4 + .4
        out = .16 + .34 * t
        fan_leaf((.03 * cos(a), .03 * sin(a), z), a, out, height * (1.0 - .55 * t), size * (1.1 if FAR else 1), 4 if FAR else 9, tuple(v * (1 - .18 * t) for v in tone))


def heart(at, yaw, tilt, s, tone, wide=1.0):
    m = T(*at) @ T(rz=math.degrees(yaw)) @ T(ry=tilt)
    V = [(0, 0, 0), (s * .28, s * .42, -.012), (s * .30, 0, .018), (s * .28, -s * .42, -.012), (s * .72, s * .26, -.02), (s * .72, -s * .26, -.02), (s * 1.12, 0, -.06)]
    V = [(x, y * wide, z) for x, y, z in V]
    F = [(0, 2, 1), (0, 3, 2), (1, 2, 4), (2, 3, 5), (2, 6, 4), (2, 5, 6)] if not FAR else [(0, 3, 1), (1, 3, 6)]
    F = [tuple(reversed(f)) for f in F]
    smooth("leaf", V, F, [(v[1], v[0]) for v in V], m, tone)


def pothos(z, h):
    """Money plant climbing a coir pole."""
    lathe("coir", [(.035, z - .05), (.035, z + h), (0, z + h + .01)], 8)
    n = 14 if FAR else 62
    for i in range(n):
        t = i / n
        a = i * 2.399
        zz = z + .05 + (h - .02) * t
        s = (.21 if FAR else .15) * (1.15 - .35 * t) * RND.uniform(.8, 1.2)
        g = RND.uniform(.85, 1.35)
        tone = (1.25 * g, 1.35 * g, .75 * g) if RND.random() < .3 else (.95 * g, 1.1 * g, .8 * g)
        r = .05 + .06 * RND.random()
        heart((r * cos(a), r * sin(a), zz), a, RND.uniform(18, 62), s, tone)
    if not FAR:
        for i in range(8):
            a = i * .8
            heart((.12 * cos(a), .12 * sin(a), z + .02), a, RND.uniform(-5, 40), .15, (1.0, 1.15, .8))


def pot_maroon(s=1.0):
    lathe("maroon", [(0, 0), (.115 * s, 0), (.155 * s, .24 * s), (.175 * s, .245 * s), (.18 * s, .30 * s), (.165 * s, .305 * s), (.155 * s, .27 * s)], 18)
    lathe("soil", [(.158 * s, .275 * s), (0, .285 * s)], 12)


def pot_drum():
    lathe("steel", [(0, .0), (.165, 0), (.168, .015), (.168, .40), (.174, .405), (.174, .425), (.16, .425), (.158, .39)], 22)
    lathe("soil", [(.16, .385), (0, .395)], 12)


@model
def plant_palm_pot():
    """Lady palm in a maroon pot (atrium-spiral-stair)."""
    pot_maroon(1.05)
    palm(.29, 13, .78)


@model
def plant_pothos_pot():
    pot_maroon(1.05)
    pothos(.29, .95)


@model
def plant_palm_drum():
    """Palm in a brushed steel drum (atrium-spiral-stair, blockb-hall-dome)."""
    pot_drum()
    palm(.39, 12, .72)


@model
def plant_pothos_drum():
    pot_drum()
    pothos(.39, 1.15)


@model
def plant_palm_box():
    """Palm in a black slatted wooden box (atrium-spiral-stair)."""
    s = .46
    for sx in () if FAR else (-1, 1):
        for sy in (-1, 1):
            rbox("wood_dark", (.045, .045, .50), (sx * s / 2, sy * s / 2, .25), .005, c=(.35, .4, .5))
    if FAR:
        box("wood_dark", (s + .07, s + .07, .44), (0, 0, .26), c=(.3, .35, .45), drop="td")
    for i in range(0 if FAR else 7):
        z = .06 + i * .068
        for sy in (-1, 1):
            box("wood_dark", (s + .07, .018, .036), (0, sy * (s / 2 + .025), z), c=(.35, .4, .5))
            box("wood_dark", (.018, s + .07, .036), (sy * (s / 2 + .025), 0, z), c=(.35, .4, .5))
    pot_maroon(1.0)
    palm(.28, 14, .92, .38)


def planter(w, d, h):
    """Brick-red box with a white rim and dark soil."""
    rbox("painted", (w, d, h - .07), (0, 0, (h - .07) / 2), .008, c=col("#6e2026"))
    for s in (-1, 1):
        box("painted", (w + .02, .05, .07), (0, s * (d / 2 - .015), h - .035))
        box("painted", (.05, d - .06, .07), (s * (w / 2 - .015), 0, h - .035))
    box("soil", (w - .06, d - .06, .02), (0, 0, h - .03), drop="dlrfb")


@model
def plant_bamboo_box():
    """Tall thin canes in a red box with a white rim, along the corridors of the block signed B (walking tour of 1 January)."""
    planter(.62, .32, .36)
    for i in range(3 if FAR else 6):
        x, y = (i / (2 if FAR else 5) - .5) * .42, .07 * (-1) ** i
        h = 1.15 + .45 * ((i * 37) % 10) / 10
        lean = .05 * (-1) ** (i // 2)
        tube("painted", [(x, y, .3), (x + lean, y, .3 + h * .6), (x + lean * 2, y, .3 + h)], .009, n=4, c=col("#7d9148"))
        for k in range(7 if FAR else 17):
            t = .25 + .75 * k / (7 if FAR else 17)
            g = RND.uniform(.75, 1.15)
            heart((x + lean * 2 * t, y, .3 + h * t), k * 2.4 + i, RND.uniform(-25, 45), .27 if FAR else .2, (.85 * g, 1.1 * g, .7 * g), .42)


@model
def plant_monstera_box():
    """Big-leaved climber on two trunks in a long red box, beside the openings of the block signed A (walking tour of 1 January)."""
    planter(.95, .38, .38)
    for s in (-1, 1):
        lathe("coir", [(.04, .33), (.035, 1.5), (0, 1.52)], 7, T(s * .22, 0, 0))
        for i in range(9 if FAR else 22):
            t = i / (9 if FAR else 22)
            a = i * 2.399 + s
            g = RND.uniform(.7, 1.1)
            heart((s * .22 + .06 * cos(a), .06 * sin(a), .55 + 1.1 * t), a, RND.uniform(5, 50), (.38 if FAR else .32) * RND.uniform(.8, 1.15), (.75 * g, 1.0 * g, .65 * g))


@model
def cupboard_red():
    """Red steel cupboard on white boards, 0.8 m wide, in the lab with the long tables (photo of 1 January); the wall at +Y."""
    rbox("painted", (1.3, .03, 1.5), (0, -.015, 1.25), .006)
    rbox("red_paint", (.72, .3, 1.1), (0, -.18, 1.2), .01)
    if not FAR:
        box("black", (.006, .004, 1.04), (0, -.332, 1.2))
        for s in (-1, 1):
            rbox("steel", (.02, .02, .1), (s * .04, -.34, 1.2), .004)


# ---- washroom
@model
def basin():
    """0.9 m of marble basin counter against the wall at y = 0; the user stands at +Y."""
    top = [(-.45, 0), (.45, 0), (.45, .56), (-.45, .56)]
    hole = arc(0, .31, .19, 0, 337.5, 15)
    plate("marble_top", top, .035, T(0, 0, .835), [] if FAR else [hole], back=False)
    box("marble_top", (.9, .02, .14), (0, .545, .765), drop="lr")
    box("marble_top", (.9, .02, .12), (0, .012, .91), drop="lrbd")
    lathe("ceramic", [(0, .70), (.10, .705), (.17, .77), (.192, .85), (.205, .856), (.205, .84)][::-1] if not FAR else [(.19, .855), (0, .855)][::1], 18, T(0, .31, 0))
    tube("chrome", rnd([(0, .07, .85), (0, .07, 1.0), (0, .20, 1.01), (0, .205, .96)], .04), .012, caps=True)
    if FAR:
        return
    lathe("chrome", [(.028, .852), (.026, .87), (.014, .88)], 10, T(0, .07, 0))
    rbox("chrome", (.014, .07, .012), (0, .06, 1.03), .004)
    tube("chrome", rnd([(0, .31, .70), (0, .31, .50), (0, .16, .46), (0, .02, .50)], .06), .018)
    rbox("plastic", (.07, .05, .13), (.30, .06, .918), .01, c=col("#e9eef0"))
    for s in (-1, 1):
        rbox("grey_paint", (.03, .40, .03), (s * .43, .24, .80), .004)


@model
def mirror():
    """0.8 x 0.9 m mirror over a basin; wall at y = 0."""
    card("mirror", .78, .86, up(0, .018, 1.52))
    for z in (1.08, 1.96):
        rbox("steel", (.84, .022, .025), (0, .011, z), .004)
    for s in (-1, 1):
        rbox("steel", (.025, .022, .90), (s * .407, .011, 1.52), .004)


@model
def cubicle():
    """1 m toilet cubicle with its back wall at y = 0 and the door at +Y."""
    d = 1.45
    rbox("frosted", (.03, d, 1.9), (-.485, d / 2, 1.09), .004, c=col("#b9c7c9"))
    rbox("frosted", (.03, d, 1.9), (.485, d / 2, 1.09), .004, c=col("#b9c7c9"))
    for s in (-1, 1):
        rbox("frosted", (.15, .032, 1.9), (s * .41, d, 1.09), .004, c=col("#8ea6a9"))
        if not FAR:
            tube("steel", [(s * .44, d, 0), (s * .44, d, .15)], .018, caps=True)
    rbox("frosted", (.655, .03, 1.78), (0, d + .004, 1.07), .005, c=col("#8ea6a9"))
    rbox("steel", (1.0, .04, .035), (0, d, 2.05), .006)
    if not FAR:
        lathe("chrome", [(0, .03), (.02, .028), (.024, .01), (.012, 0)][::-1], 10, T(.27, d + .02, 1.02, -90))
        rbox("chrome", (.05, .012, .07), (.27, d + .022, 1.12), .003)
        for z in (.4, 1.7):
            rbox("chrome", (.02, .012, .08), (-.33, d + .022, z), .003)


def flower_border(x0, x1, mid, y):
    """Tile border looking +Y with a blue wave and flowers, 0.2 m a repeat: like `flowers` in rooms-materials.ts."""
    half, wave, dark, edge = .055, (.30, .47, .76), (.05, .10, .42), (.20, .42, .75)
    facing("ceramic", x0, x1, mid - half, mid + half, y, (.62, .73, .86) if FAR else (.86, .89, .92))
    if FAR:
        return
    for s in (-1, 1):
        facing("ceramic", x0, x1, *sorted((mid + s * half, mid + s * half * .88)), y + .001, edge)
    n = max(3, round((x1 - x0) / .025))
    xs = [x0 + (x1 - x0) * i / n for i in range(n + 1)]
    up = lambda x, k: mid + half * (.45 * sin(tau * (x + .06) / .2) + k * .18)
    V = [(x, y + .001, up(x, k)) for x in xs for k in (-1, 1)]
    emit("ceramic", V, [(2 * i + 2, 2 * i, 2 * i + 1, 2 * i + 3) for i in range(n)], c=wave, ao=False)
    x = math.ceil((x0 - .04) / .2) * .2 + .04
    while x < x1 - .01:
        if x > x0 + .01:
            ring = [(.017 if i % 2 else .009) for i in range(10)]
            V = [(x, y + .002, mid - .005)] + [(x - r * cos(tau * i / 10), y + .002, mid - .005 + r * sin(tau * i / 10)) for i, r in enumerate(ring)]
            emit("ceramic", V, [(0, i + 1, (i + 1) % 10 + 1) for i in range(10)], c=dark, ao=False)
        x += .2


@model
def stall_wood():
    """1 m of the toilet row in block F, after the owner's photo: a tiled front with a brown panel door in its
    frame, finely striped blue-grey tiles below, a wave and flower border over them and along the top, the same
    as on the walls (`flower_tiles` in data/details/interiors.json); back wall at y = 0, door at +Y."""
    d, top, dado = 1.45, 2.42, 1.42
    white, low = col("#eceeec"), col("#a3b2c4")
    # Stripes 1 to 4 cm high from a light to a deep blue-grey; from far away their average.
    stripes, z = [], 0
    while z < dado - .055:
        h = min(RND.uniform(.012, .042), dado - .055 - z)
        t = RND.random()
        stripes.append((z, z + h, [q * (a + (1.45 - a) * t) for q, a in zip(low, (.31, .445, .737))]))
        z += h
    mean = [q * (a + 1.45) / 2 for q, a in zip(low, (.31, .445, .737))]
    for s in (-1, 1):
        box("ceramic", (.03, d, top), (s * .485, d / 2, top / 2), c=white, drop="d" if not FAR else "db")
        # Front beside the door, in three bands.
        box("ceramic", (.12, .05, top - dado), (s * .44, d, (top + dado) / 2), c=white, drop="d")
        box("ceramic", (.12, .05, dado), (s * .44, d, dado / 2), c=mean, drop="dt")
        x0, x1 = sorted((s * .38, s * .5))
        flower_border(x0, x1, dado, d + .0265)
        rbox("wood", (.06, .075, 2.16), (s * .35, d, 1.08), .006)
        if not FAR:
            for z0, z1, c in stripes:
                facing("ceramic", x0, x1, z0, z1, d + .0258, c)
    rbox("wood", (.76, .075, .06), (0, d, 2.17), .006)
    box("ceramic", (.76, .05, top - 2.2), (0, d, (top + 2.2) / 2), c=white, drop="d")
    flower_border(-.5, .5, top - .056, d + .0265)
    rbox("wood", (.64, .04, 2.12), (0, d - .005, 1.08), .004)
    if FAR:
        return
    face = Matrix(((-1, 0, 0, 0), (0, 0, 1, d + .016), (0, 1, 0, 0), (0, 0, 0, 1)))
    # Raised panels: two arched ones above, a wide one in the middle, two below.
    for s in (-1, 1):
        x0, x1 = sorted((s * .04, s * .26))
        arch = [(x0, 1.22), (x1, 1.22), *((x1 + (x0 - x1) * t, (1.86 if s * (x1 + (x0 - x1) * t) > .15 else 1.86) + .07 * (1 - (s * (x1 + (x0 - x1) * t) - .04) / .22)) for t in (0, .25, .5, .75, 1))]
        plate("wood", arch, .016, face, c=(1.12, 1.1, 1.08), back=False)
        plate("wood", [(x0, .16), (x1, .16), (x1, .84), (x0, .84)], .016, face, c=(1.12, 1.1, 1.08), back=False)
    plate("wood", [(-.26, .92), (.26, .92), (.26, 1.13), (-.26, 1.13)], .016, face, c=(1.12, 1.1, 1.08), back=False)
    rbox("steel", (.045, .012, .20), (.27, d + .022, 1.03), .003)
    tube("steel", rnd([(.27, d + .02, 1.06), (.27, d + .065, 1.06), (.16, d + .065, 1.06)], .012, 3), .009, n=8, caps=True)


@model
def screen_wood():
    """1.4 m of the screens round the girls' prayer area in block F, after the owner's video: a plain red-brown
    board between pale posts on small three-cornered feet, open at the bottom; along x at y = 0."""
    w, pale = 1.4, col("#b99a6d")
    rbox("wood", (w - .04, .022, 1.86), (0, 0, 1.05), .003, c=(1.05, .92, .86))
    for s in (-1, 1):
        rbox("paper", (.035, .045, 1.98), (s * (w / 2 - .0175), 0, .99), .003, c=pale)
    for z in (.12, 1.985):
        rbox("paper", (w, .04, .03), (0, 0, z), .003, c=pale)
    if FAR:
        return
    side = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    for s in (-1, 1):
        plate("paper", [(-.24, 0), (.24, 0), (.24, .035), (.025, .26), (-.025, .26), (-.24, .035)], .022, Matrix.Translation((s * (w / 2 - .02), 0, 0)) @ side, c=pale)


@model
def shoes():
    """Three pairs of shoes left beside a prayer mat; toes to +Y."""
    for i, (x, y, turn, c) in enumerate(((-.36, .02, 6, "#1b1b1d"), (0, -.05, -9, "#5a3a24"), (.37, .03, 3, "#2c3440"))):
        for s in (-1, 1):
            m = T(x + s * .058, y + s * .015, 0, 0, 0, turn + s * 4)
            if FAR:
                box("black", (.085, .26, .05), (0, 0, .025), m, col(c), "d")
                continue
            loop = [(-.038, -.125), (.038, -.125), (.044, .02), (.034, .115), (0, .14), (-.034, .115), (-.044, .02)]
            plate("rubber", loop, .016, m @ T(0, 0, .008), c=col("#26262a"), back=False)
            if i == 1:
                strip("paper", rnd([(-.045, .03, .02), (-.03, .035, .062), (.03, .035, .062), (.045, .03, .02)], .02), .055, .006, m, side=(0, 1, 0), c=col(c))
            else:
                lathe("paper", [(.047, .014), (.046, .04), (.036, .062), (0, .07)], 9, m @ Matrix.Translation((0, .055, 0)) @ Matrix.Diagonal((.92, 1.65, .9, 1)), col(c))
                rbox("paper", (.075, .12, .075), (0, -.065, .052), .018, m, c=col(c))


# ---- offices and clinic
@model
def desk_office():
    """Staff desk with a computer; the owner sits at -Y, visitors at +Y."""
    rbox("wood", (1.4, .72, .03), (0, 0, .745), .007)
    rbox("wood", (.026, .66, .72), (-.67, 0, .365), .004)
    rbox("wood", (.40, .62, .70), (.48, -.01, .365), .004)
    rbox("wood", (1.30, .018, .52), (0, .28, .45), .004)
    monitor(T(-.22, .10, .76))
    keyboard(T(-.22, -.18, .76))
    mouse(T(.10, -.17, .76))
    if not FAR:
        for z in (.60, .40, .18):
            rbox("wood", (.36, .016, .18), (.48, -.325, z), .004)
            rbox("steel", (.10, .014, .012), (.48, -.338, z + .04), .003)
        for i in range(4):
            rbox("paper", (.22, .30, .018), (.48, .05, .77 + i * .018), .002, T(rz=i * 3 - 4), col(("#e9e4d5", "#8fae8f", "#e9e4d5", "#b9a36b")[i]))
        lathe("black", [(.034, 0), (.037, .09), (.033, .09), (.03, .01)], 10, T(.22, .2, .76))
        for i in range(3):
            tube("plastic", [(.22 + .01 * i - .01, .2, .78), (.22 + .025 * i - .025, .21, .91)], .004, n=5, c=col(("#1b3f9c", "#a81c1c", "#17181a")[i]))


@model
def panel_office():
    """1.45 m wide, 1.35 m high cubicle screen, along x at y = 0."""
    cloth = "cloth"
    rbox(cloth, (1.40, .045, 1.16), (0, 0, .72), .008)
    rbox("grey_paint", (1.45, .055, .035), (0, 0, 1.32), .008)
    rbox("grey_paint", (1.45, .055, .10), (0, 0, .07), .006)
    for s in (-1, 1):
        rbox("grey_paint", (.03, .055, 1.33), (s * .71, 0, .67), .006)


@model
def cabinet_file():
    """Four-drawer steel filing cabinet, front at +Y."""
    rbox("grey_paint", (.47, .60, 1.32), (0, -.0, .66), .006)
    for i in range(4):
        z = .19 + i * .315
        rbox("grey_paint", (.43, .02, .295), (0, .305, z), .006, c=(1.12, 1.12, 1.12))
        if not FAR:
            rbox("chrome", (.12, .02, .018), (0, .325, z + .06), .005)
            rbox("paper", (.08, .004, .035), (0, .316, z + .10), .001, c=col("#f2eee0"))


@model
def bed_medical():
    """Examination bed: steel frame, padded top, raised head at -Y... lies along Y, head at +Y end."""
    L, w = 1.9, .68
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube("painted", [(sx * .30, sy * .82, .02), (sx * .30, sy * .82, .56)], .018, n=8)
            if not FAR:
                lathe("rubber", [(.0, 0), (.022, 0), (.024, .03), (0, .03)], 8, T(sx * .30, sy * .82, 0))
        tube("painted", [(sx * .30, -.9, .56), (sx * .30, .9, .56)], .018, n=8)
        if not FAR:
            tube("painted", [(sx * .30, -.82, .20), (sx * .30, .82, .20)], .012, n=6)
    cushion("vinyl", w, 1.28, .10, T(0, -.31, .63), .05, .012, seg=2)
    cushion("vinyl", w, .62, .10, T(0, .60, .70, 14), .05, .012, seg=2)
    cushion("linen", .48, .30, .09, T(0, .70, .81, 14), .08, .035, seg=3)
    rbox("linen", (w + .02, .72, .012), (0, -.42, .70), .004)
    if not FAR:
        for s in (-1, 1):
            box("linen", (.004, .72, .16), (s * (w / 2 + .012), -.42, .625))


@model
def cabinet_medical():
    """White steel medicine cabinet with glazed doors, front at +Y."""
    w, h, d = .90, 1.80, .40
    for s in (-1, 1):
        rbox("painted", (.025, d, h), (s * (w / 2 - .012), 0, h / 2 + .06), .004)
    box("painted", (w - .04, .01, h), (0, -d / 2 + .01, h / 2 + .06), drop="btdlr")
    for z in (.10, .72, 1.07, 1.42, h + .05):
        rbox("painted", (w - .02, d - .01, .022), (0, 0, z), .003)
    rbox("painted", (w - .03, .02, .60), (0, d / 2 - .008, .42), .004)
    kinds = ("#7a3a14", "#e8e8e4", "#2a5f8a", "#d9d2b8", "#2f7a4e", "#b23b2a")
    for z in (.731, 1.081, 1.431):
        if FAR:
            box("paper", (w - .2, .1, .14), (0, .02, z + .07), c=(.55, .5, .45), drop="dblr")
            continue
        x = -.38
        while x < .36:
            k = col(RND.choice(kinds))
            if RND.random() < .55:
                r = RND.uniform(.018, .032)
                hh = RND.uniform(.07, .14)
                lathe("plastic", [(r, 0), (r, hh), (r * .5, hh + .012), (r * .5, hh + .03), (0, hh + .03)], 7, T(x + r, .06, z), k)
                x += r * 2 + .014
            else:
                b = RND.uniform(.05, .10)
                box("paper", (b, .07, RND.uniform(.06, .16)), (x + b / 2, .06, z + .05), c=k, drop="db")
                x += b + .012
    if not FAR:
        for s in (-1, 1):
            m = Matrix(((-1, 0, 0, s * w / 4), (0, 0, 1, d / 2), (0, 1, 0, 1.30), (0, 0, 0, 1)))
            plate("painted", [(-.215, -.55), (.215, -.55), (.215, .55), (-.215, .55)], .02, m, [[(-.175, -.51), (.175, -.51), (.175, .51), (-.175, .51)]])
            rbox("chrome", (.012, .02, .10), (s * .03, d / 2 + .02, 1.25), .003)
            rbox("chrome", (.012, .02, .10), (s * .03, d / 2 + .015, .45), .003)
        rbox("red_paint", (.16, .004, .045), (0, d / 2 - .006, 1.79), .001)
        rbox("red_paint", (.045, .004, .16), (0, d / 2 - .006, 1.79), .001)


# ---- games and common room
@model
def table_tennis():
    """2.74 x 1.525 m table, long side along Y, net across the middle."""
    for s in (-1, 1):
        rbox("table_blue", (1.525, 1.365, .022), (0, s * .687, .749), .004)
        if not FAR:
            box("line_paint", (1.525, .02, .0008), (0, s * 1.359, .7606), drop="dlrfb")
            box("line_paint", (.003, 1.36, .0008), (0, s * .687, .7606), drop="dlrfb")
            for e in (-1, 1):
                box("line_paint", (.02, 1.36, .0008), (e * .752, s * .687, .7606), drop="dlrfb")
        if not FAR:
            rbox("black", (1.42, .025, .05), (0, s * 1.22, .715), .004)
            rbox("black", (1.42, .025, .05), (0, s * .18, .715), .004)
        for e in (-1, 1):
            if not FAR:
                rbox("black", (.025, 1.2, .05), (e * .70, s * .69, .715), .004)
            rbox("black", (.035, .035, .70), (e * .60, s * 1.10, .36), .005)
            rbox("black", (.035, .035, .70), (e * .60, s * .22, .36), .005)
            if not FAR:
                tube("black", [(e * .60, s * 1.10, .12), (e * .60, s * .22, .12)], .012, n=6)
                for y in (1.10, .22):
                    lathe("rubber", [(0, 0), (.03, 0), (.03, .02), (0, .02)], 9, T(e * .60 + .01, s * y, .03, 0, 90))
    box("line_paint", (1.80, .006, .014), (0, 0, .905), drop="d")
    if FAR:
        box("felt", (1.80, .003, .13), (0, 0, .835), drop="td", c=(.4, .4, .4))
        return
    for i in range(37):
        box("black", (.003, .002, .135), (-.90 + i * .05, 0, .831), drop="tdlr")
    for i in range(7):
        box("black", (1.80, .002, .0025), (0, 0, .772 + i * .019), drop="tdlr")
    for s in (-1, 1):
        tube("black", [(s * .905, 0, .72), (s * .905, 0, .915)], .008, n=6, caps=True)
        rbox("black", (.09, .06, .03), (s * .84, 0, .735), .004)
    for s, k in ((1, "#b01818"), (-1, "#17181a")):
        m = T(s * .35, s * 1.1, .765, 0, 0, 35 * s)
        plate("plastic", arc(0, 0, .078, 0, 337.5, 15), .012, m, c=col(k))
        rbox("oak", (.026, .10, .02), (0, -.12, 0), .006, m)
    lathe("plastic", [(0, 0), (.014, .006), (.02, .02), (.014, .034), (0, .04)], 8, T(.1, .9, .761), col("#f6a33a"))


@model
def table_games():
    """Plain square table for board games; the boards and pieces come from the mini-games."""
    rbox("wood", (.78, .78, .028), (0, 0, .715), .008)
    for sx in (-1, 1):
        for sy in (-1, 1):
            rbox("wood", (.05, .05, .70), (sx * .33, sy * .33, .35), .006)
    if not FAR:
        for s in (-1, 1):
            rbox("wood", (.62, .022, .07), (0, s * .33, .665), .004)
            rbox("wood", (.022, .62, .07), (s * .33, 0, .665), .004)


@model
def stool_low():
    """Round padded stool for the game tables."""
    lathe("vinyl", [(0, .40), (.15, .40), (.17, .415), (.17, .445), (.15, .462), (0, .468)], 16)
    for k in range(4):
        a = tau * (k + .5) / 4
        tube("chrome", [(.10 * cos(a), .10 * sin(a), .40), (.17 * cos(a), .17 * sin(a), .01)], .011)
    if not FAR:
        tube("chrome", [(.145 * cos(tau * i / 12), .145 * sin(tau * i / 12), .16) for i in range(13)], .007, n=5)


# ---- the civil engineering labs in the basement of Block A (owner's photos of 1 January)
@model
def stool_lab():
    """Black round stool at the lab tables."""
    lathe("black", [(0, .47), (.16, .47), (.17, .485), (.165, .50), (0, .503)], 14)
    for k in range(4):
        a = tau * (k + .5) / 4
        tube("black", [(.11 * cos(a), .11 * sin(a), .47), (.19 * cos(a), .19 * sin(a), .01)], .012)
    if not FAR:
        tube("black", [(.155 * cos(tau * i / 12), .155 * sin(tau * i / 12), .2) for i in range(13)], .008, n=5)


@model
def table_lab():
    """Lab table for two, 1.5 m: brown top with two drawers on a black frame, a tool and papers on it."""
    rbox("wood", (1.5, .72, .035), (0, 0, .765), .005, c=(.7, .55, .5))
    box("wood", (1.42, .62, .11), (0, 0, .69), c=(.6, .42, .36), drop="t")
    for x in (-.71, .71):
        for y in (-.31, .31):
            box("black", (.04, .04, .75), (x, y, .375), drop="td")
        box("black", (.03, .6, .03), (x, 0, .14))
    box("black", (1.4, .03, .03), (0, .31, .14))
    rbox("paper", (.42, .30, .05), (.38, .12, .81), .006, T(rz=0))
    lathe("black", [(.09, .782), (.09, .81), (.02, .82), (.02, 1.08), (0, 1.085)], 10, T(-.45, .12, 0))
    rbox("steel", (.22, .03, .03), (-.38, .12, 1.0), .004)


@model
def bench_lab():
    """3 m of the work bench along a wall: white top on piers, blue tiles over it, drums under it; the wall at +Y."""
    rbox("painted", (3.0, .62, .06), (0, -.31, .85), .006)
    for x in (-1.45, 0, 1.45):
        box("painted", (.1, .56, .82), (x, -.3, .41), drop="td", c=(.9, .9, .86))
    box("ceramic", (3.0, .012, .62), (0, -.006, 1.19), c=col("#7f9fd0"), drop="b")
    for i, x in enumerate((-1.1, -.72, .4, .78, 1.15)):
        lathe("blue_plastic", [(.15, 0), (.165, .2), (.15, .42), (.155, .46), (0, .47)], 10, T(x, -.3, 0))
    rbox("steel", (.34, .3, .28), (-.9, -.3, 1.02), .01)
    lathe("red_paint", [(.1, .88), (.1, 1.0), (.05, 1.04), (.05, 1.2), (0, 1.21)], 10, T(-.1, -.3, 0))
    rbox("grey_paint", (.5, .34, .18), (.85, -.3, .97), .01)
    if not FAR:
        lathe("glass_top", [(.05, .88), (.05, 1.15), (0, 1.15)], 10, T(.35, -.25, 0))
        for x in (-.5, 1.3):
            rbox("paper", (.3, .008, .21), (x, -.016, 1.2), .001)


@model
def press_lab():
    """Testing machines in their low walled pit, 3.4 x 2.4 m: a round dial on a cabinet and a press with four columns."""
    w, d = 3.4, 2.4
    for s in (-1, 1):
        box("painted", (w, .16, .24), (0, s * (d / 2 - .08), .12), c=col("#d8cfae"), drop="d")
        box("painted", (.16, d - .32, .24), (s * (w / 2 - .08), 0, .12), c=col("#d8cfae"), drop="dfb")
    box("concrete", (w - .32, d - .32, .03), (0, 0, .015), drop="dlrfb", c=(.45, .45, .45))
    pale = col("#b9c4dc")
    rbox("painted", (.85, .6, 1.0), (-.95, .1, .52), .015, c=pale)
    for s in (-1, 1):
        box("steel", (.08, .3, 1.2), (-.95 + s * .38, .1, 1.5))
    lathe("steel", [(0, 0), (.44, 0), (.46, .03), (.46, .2), (.42, .22), (0, .22)], 24, T(-.95, .0, 1.72, 90))
    lathe("paper", [(0, 0), (.37, 0), (.37, .01), (0, .01)][::-1], 24, T(-.95, -.235, 1.72, 90))
    box("black", (.02, .006, .3), (-.95, -.25, 1.83), T(0, 0, 0))
    rbox("painted", (.95, .8, .5), (.55, .1, .28), .015, c=pale)
    for x in (.22, .88):
        for y in (-.15, .35):
            tube("steel", [(x, y, .5), (x, y, 2.5)], .045, n=10)
    rbox("painted", (.9, .75, .32), (.55, .1, 2.15), .02, c=pale)
    lathe("steel", [(.17, 1.45), (.17, 2.0), (0, 2.0)], 14, T(.55, .1, 0))
    lathe("steel", [(.2, .5), (.2, .8), (0, .8)], 14, T(.55, .1, 0))
    rbox("painted", (.34, .34, .3), (1.3, -.6, .2), .01, c=col("#3c6a86"))
    if not FAR:
        for i in range(3):
            tube("rubber", rnd([(1.3, -.6, .34), (1.35, -.3, .9 + i * .1), (1.0, .0, 2.1)], .2), .014)


@model
def shaker_lab():
    """Blue vibrating table, 1.7 x 0.95 m, on four springs."""
    blue = col("#1f4fa8")
    for s in (-1, 1):
        box("blue_paint", (1.5, .09, .12), (0, s * .36, .16), c=(1, 1, 1))
        box("blue_paint", (.09, .8, .1), (s * .66, 0, .28))
        box("blue_paint", (1.7, .05, .12), (0, s * .45, .60))
        box("blue_paint", (.05, .86, .12), (s * .825, 0, .60))
        for t in (-1, 1):
            box("blue_paint", (.12, .12, .1), (s * .62, t * .34, .05))
            lathe("black", [(.05, .33), (.06, .36), (.05, .39), (.06, .42), (.05, .45), (.06, .48), (.05, .54)], 10, T(s * .66, t * .34, 0))
    box("steel", (1.62, .86, .03), (0, 0, .57))


@model
def flume_lab():
    """Water bench of the hydraulics lab, 3.2 m: a white board with pipes behind a yellow and grey tank; the wall at +Y."""
    rbox("painted", (2.3, .05, 1.5), (-.3, -.03, 1.15), .01)
    for i in range(4):
        z = .65 + i * .24
        tube("grey_paint", rnd([(-1.2, -.09, z), (.2 + i * .12, -.09, z), (.2 + i * .12, -.09, 1.75)], .08), .018, n=8)
    lathe("steel", [(0, 0), (.11, 0), (.11, .05), (0, .05)], 16, T(-1.2, -.055, 1.72, 90))
    yellow = col("#e6b41c")
    rbox("painted", (1.1, .6, .55), (-.9, -1.0, .83), .02, c=(.5, .52, .54))
    rbox("painted", (.5, .5, .55), (-.9, -1.0, .28), .02, c=yellow)
    box("painted", (2.0, .36, .12), (.6, -1.0, .72), c=yellow)
    for s in (-1, 1):
        box("glass_top", (2.0, .012, .26), (.6, -1.0 + s * .16, .91))
    for x in (-.1, 1.4):
        box("painted", (.1, .36, .66), (x, -1.0, .33), c=col("#3c7f9a"))


@model
def table_round():
    """Round table, 1.3 m, pale top on four steel legs (computer lab of Block A)."""
    lathe("laminate", [(0, .715), (.64, .715), (.65, .725), (.65, .742), (.64, .75), (0, .75)], 32, c=col("#e3d3b0"))
    for k in range(4):
        a = tau * (k + .5) / 4
        tube("steel", [(.5 * cos(a), .5 * sin(a), .715), (.5 * cos(a), .5 * sin(a), .005)], .022, n=8)


@model
def table_reading():
    """Round reading table of the library, 1.3 m: red top with an oak edge on cream legs (owner's photo of 1 January)."""
    lathe("oak", [(0, .70), (.64, .70), (.65, .71), (.65, .74), (0, .74)], 32)
    lathe("laminate", [(.63, .74), (.63, .752), (0, .752)], 32, c=col("#a01626"))
    for k in range(4):
        a = tau * (k + .5) / 4
        rbox("painted", (.05, .05, .70), (.5 * cos(a), .5 * sin(a), .35), .006)


@model
def wall_clock():
    lathe("black", [(.15, 0), (.15, .03), (.138, .036), (.135, .024)], 20, up(0, 0, 2.5))
    lathe("board", [(.136, .022), (0, .0225)], 20, up(0, 0, 2.5))
    if not FAR:
        for i in range(12):
            a = tau * i / 12
            box("black", (.006, .024, .001), (0, .115, .0235), up(0, 0, 2.5) @ T(rz=30 * i), drop="dlrfb")
        box("black", (.009, .075, .001), (0, .03, .0245), up(0, 0, 2.5) @ T(rz=-62), drop="dlrfb")
        box("black", (.006, .11, .001), (0, .045, .025), up(0, 0, 2.5) @ T(rz=48), drop="dlrfb")


# ---- doors and outdoor things
@model
def door_leaf():
    """0.69 m leaf of a double door: hinge at the origin, spans +X, looks the same from both sides."""
    w, h, t = .69, 2.1, .042
    x0, x1, z0, z1 = .20, .49, 1.05, 1.80
    m = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    plate("wood", [(0.003, .008), (w, .008), (w, h - .006), (.003, h - .006)], t, m, [[(x0, z0), (x1, z0), (x1, z1), (x0, z1)]])
    for s in (-1, 1):
        f = m @ T(0, 0, s * (t / 2 + .002)) @ (T(ry=0) if s > 0 else T())
        q = [(x0 - .03, z0 - .03), (x1 + .03, z0 - .03), (x1 + .03, z1 + .03), (x0 - .03, z1 + .03)]
        if not FAR:
            plate("wood_dark", q, .012, f, [[(x0 + .002, z0 + .002), (x1 - .002, z0 + .002), (x1 - .002, z1 - .002), (x0 + .002, z1 - .002)]])
            plate("wood_dark", [(.10, .30), (w - .10, .30), (w - .10, .88), (.10, .88)], .010, f, [[(.125, .325), (w - .125, .325), (w - .125, .855), (.125, .855)]])
            rbox("steel", (w - .06, .20, .003), (w / 2, .13, s * .001), .001, f)
            rbox("steel", (.035, .20, .006), (w - .065, 1.0, s * .002), .002, f)
            y = -s * (t / 2)
            tube("steel", rnd([(w - .065, y, 1.02), (w - .065, y - s * .055, 1.02), (w - .20, y - s * .055, 1.02)], .015, 3), .010, n=8, caps=True)
        else:
            rbox("steel", (w - .06, .20, .003), (w / 2, .13, s * .001), .001, f)
    box("glass_dark", (x1 - x0, .006, z1 - z0), ((x0 + x1) / 2, 0, (z0 + z1) / 2), drop="lrtd")
    if not FAR:
        for z in (.25, 1.05, 1.85):
            tube("steel", [(.003, 0, z - .05), (.003, 0, z + .05)], .009, n=6, caps=True)


@model
def bench_park():
    """Green slatted garden bench with dark cast legs (library-front notes). Legs reach a little below ground."""
    for i in range(4):
        rbox("teal_wood", (1.55, .085, .032), (0, .16 - i * .105, .445 - i * .004), .008)
    for i in range(3):
        m = T(0, -.225 - i * .035, .56 + i * .125, 14)
        rbox("teal_wood", (1.55, .03, .095), (0, 0, 0), .008, m)
    for s in (-1, 1):
        x = s * .62
        strip("black", rnd([(x, .22, -.2), (x, .19, .22), (x, .16, .42), (x, -.20, .41), (x, -.24, .52), (x, -.33, .90)], .07, 4), .05, .032)
        strip("black", rnd([(x, -.30, -.2), (x, -.24, .20), (x, -.17, .41)], .1), .05, .032)
        if not FAR:
            strip("black", rnd([(x, .19, .42), (x, .21, .62), (x, -.02, .645), (x, -.25, .62)], .06, 4), .05, .022)


@model
def bench_wood():
    """Backed wooden bench for halls and seating areas."""
    for i in range(3):
        rbox("wood", (1.6, .125, .03), (0, .135 - i * .135, .445), .007)
    for i in range(2):
        rbox("wood", (1.6, .026, .11), (0, 0, 0), .007, T(0, -.225 - i * .035, .64 + i * .15, 12))
    for s in (-1, 1):
        x = s * .66
        tube("black", rnd([(x, .19, 0), (x, .17, .42), (x, -.20, .42), (x, -.29, .86)], .05), .016, n=8)
        tube("black", [(x, -.29, 0), (x, -.17, .42)], .016, n=8)


@model
def mat_prayer():
    rbox("carpet", (.72, 1.28, .012), (0, .345, .008), .003)
    if not FAR:
        plate("carpet", [(-.26, -.2), (.26, -.2), (.26, .65), (0, .91), (-.26, .65)], .002, T(0, .05, .0148), c=(1.7, 1.6, 1.45), back=False)
        plate("carpet", [(-.22, -.16), (.22, -.16), (.22, .63), (0, .86), (-.22, .63)], .002, T(0, .05, .0162), c=(.75, .75, .75), back=False)


@model
def bay_lines():
    """Painted parking bay, 2.5 x 4.8 m, with a kerb stop at the head."""
    for s in (-1, 1):
        box("line_paint", (.10, 4.8, .004), (s * 1.25, 0, .012), drop="dlrfb")
    rbox("concrete", (1.6, .14, .10), (0, 2.1, .05), .02)
    if not FAR:
        for i in range(4):
            box("plastic", (.2, .142, .102), (-.6 + i * .4, 2.1, .051), c=col("#d9a514"), drop="d")


@model
def rack_bike():
    tube("steel", rnd([(-.38, 0, -.05), (-.38, 0, .78), (.38, 0, .78), (.38, 0, -.05)], .16, 5), .024, n=9)
    for s in (-1, 1):
        lathe("steel", [(.06, 0), (.06, .01), (.026, .014)], 10, T(s * .38, 0, 0))


# ---------------------------------------------------------------- build
DIRS = []
for _i in range(56):
    _z = math.sqrt(1 - (_i + .5) / 56)
    _r = math.sqrt(1 - _z * _z)
    DIRS.append(Vector((_r * cos(_i * 2.399963), _r * sin(_i * 2.399963), _z)))
@model
def lab_desk():
    """One computer place of the full labs in F, 0.78 m wide, after the owner's photos of lab 13: dark
    red-brown wood on a black frame, screens with a silver back; the sitter is at the origin."""
    y, wood = .60, (.62, .40, .34)
    rbox("wood", (.778, .60, .035), (0, y, .743), .006, c=wood)
    box("black", (.776, .012, .03), (0, y + .295, .70), drop="lr")
    box("wood", (.776, .018, .17), (0, y + .285, .60), drop="lr", c=wood)
    for s in (-1, 1):
        for z in (.018, .715):
            rbox("black", (.035, .56, .035), (s * .37, y, z), .003)
        for a in (-.26, .26):
            rbox("black", (.035, .035, .70), (s * .37, y + a, .366), .003)
    box("wood", (.30, .40, .50), (.20, y + .06, .28), drop="td", c=wood)
    monitor(T(-.02, y + .11, .76), .92, "grey_paint", (1.4, 1.4, 1.38))
    keyboard(T(-.05, y - .16, .76))
    mouse(T(.26, y - .15, .76))


@model
def copier():
    """Office photocopier on wheels; the front with panel and trays at +Y."""
    rbox("painted", (.60, .62, .82), (0, 0, .45), .012)
    rbox("grey_paint", (.56, .58, .05), (0, 0, .03), .006)
    for i, z in enumerate((.19, .37, .55)):
        rbox("painted", (.555, .02, .165), (0, .312, z), .006, c=(1.1, 1.1, 1.1))
        if not FAR:
            box("black", (.20, .008, .022), (0, .324, z + .045), drop="b")
    # Slot where the copies come out, then the scanner and its lid.
    rbox("black", (.52, .50, .12), (-.02, .02, .92), .008)
    rbox("painted", (.62, .60, .09), (0, 0, 1.02), .012)
    rbox("black", (.58, .52, .055), (0, -.02, 1.095), .014)
    rbox("grey_paint", (.40, .34, .05), (-.05, -.05, 1.145), .012)
    rbox("black", (.36, .13, .03), (.12, .335, 1.03), .008, T(0, 0, 0))
    if not FAR:
        rbox("screen", (.13, .07, .004), (.06, .335, 1.047), .001)
        rbox("glow", (.02, .02, .006), (.24, .335, 1.048), .002, c=col("#58c46a"))
        rbox("paper", (.21, .30, .02), (-.02, .06, .87), .002)


@model
def counter_books():
    """Glass sales counter of the book shop, 1.7 m: goods on two shelves, stacks of books on top; buyers at +Y."""
    w = 1.7
    rbox("steel", (w, .52, .10), (0, 0, .05), .006)
    box("laminate", (w - .03, .02, .80), (0, -.24, .50), drop="lrtd")
    for z in (.12, .47):
        rbox("laminate", (w - .03, .48, .02), (0, 0, z), .003)
    rbox("glass_top", (w, .54, .014), (0, 0, .90), .003)
    for s in (-1, 1):
        for d in (-1, 1):
            rbox("steel", (.022, .022, .80), (s * (w / 2 - .011), d * .25, .50), .003)
        rbox("steel", (w, .022, .022), (0, s * .25, .885), .003)
    for z, h in ((.13, .27), (.48, .30)):
        if FAR:
            emit("book_row", [(w / 2 - .04, .16, z), (-w / 2 + .04, .16, z), (-w / 2 + .04, .16, z + h), (w / 2 - .04, .16, z + h)], [(0, 1, 2, 3)],
                 [(0, 1, 0)] * 4, [(z * 5, 0), (w + z * 5, 0), (w + z * 5, 1), (z * 5, 1)])
        else:
            book_row(-w / 2 + .04, w / 2 - .04, z, .2, h, .17)
    # Uneven stacks of exercise books and text books.
    for i in (0, 6) if FAR else (0, 1, 2, 4, 5, 6):  # the middle stays free to sell over
        x = -w / 2 + .16 + (w - .32) * i / 6
        z = .907
        for k in range(1 if FAR else RND.randint(2, 6)):
            h = .14 if FAR else RND.uniform(.018, .04)
            rbox("book", (.17, .24, h - .001), (x, -.03 + RND.uniform(-.02, .02), z + h / 2), .003, T(0, 0, 0), col(RND.choice(BOOKS + ["#d8d2c0", "#e9e4d6", "#d8d2c0"])))
            z += h


@model
def freezer_ice():
    """Red chest freezer with sliding glass lids, no name on it; buyers at +Y."""
    w = 1.25
    rbox("red_paint", (w, .62, .76), (0, 0, .47), .02)
    rbox("black", (w - .06, .56, .08), (0, 0, .05), .006)
    rbox("painted", (w + .01, .64, .05), (0, 0, .875), .012)
    rbox("glass_dark", (w - .12, .50, .012), (0, 0, .902), .003)
    if FAR:
        return
    rbox("painted", (.03, .52, .02), (0, 0, .908), .004)
    for s in (-1, 1):
        rbox("steel", (.10, .02, .015), (s * .10, .20, .914), .004)
        for d in (-1, 1):
            lathe("rubber", [(0, 0), (.028, 0), (.03, .04), (0, .04)], 10, T(s * (w / 2 - .1), d * .22, 0))
    # A plain picture of two ice creams on the front.
    for x, t in ((-.22, "#f1e6cf"), (.12, "#5b2f1c")):
        plate("paper", rpoly([(-.07, -.13), (.07, -.13), (.07, .15), (-.07, .15)], .065), .004, up(x, .313, .50, 0, 8), c=col(t), back=False)
        rbox("oak", (.022, .004, .09), (x, .314, .325), .001)


@model
def desk_fastfood():
    """Red and white order desk of the fast food corner; buyers at +Y."""
    w = 1.7
    rbox("red_paint", (w, .05, 1.02), (0, .27, .57), .006)
    for s in (-1, 1):
        rbox("painted", (.04, .56, 1.0), (s * (w / 2 - .02), -.01, .57), .006)
    rbox("painted", (w - .34, .012, .62), (0, .300, .57), .004)
    rbox("wood", (w + .02, .62, .05), (0, 0, .055), .006)
    rbox("red_paint", (w + .02, .20, .035), (0, .21, 1.095), .008)
    rbox("laminate", (w - .1, .5, .026), (0, -.03, .80), .005)
    if not FAR:
        rbox("black", (.30, .22, .06), (.35, -.05, .845), .012)
        rbox("paper", (.21, .297, .012), (-.3, -.05, .82), .001)


HANGS = {"projector", "fan_ceiling", "screen_pull"}


def occlusion(V, F, N, floor):
    """Soft contact darkening per vertex; the floor counts half because it also bounces light."""
    tree = BVHTree.FromPolygons(V, F, all_triangles=False, epsilon=0)
    reach, out, seen = .45, [], {}
    # Sample a little inside each face: panel corners are often buried in the next panel.
    pull = [[Vector((0, 0, 0)), 0] for _ in V]
    for f in F:
        c = sum((V[i] for i in f), Vector((0, 0, 0))) / len(f)
        for i in f:
            pull[i][0] += c
            pull[i][1] += 1
    P = []
    for v, n, (c, k) in zip(V, N, pull):
        d = c / k - v if k else Vector((0, 0, 0))
        # Along the surface only, or domed cushions would shade themselves.
        d -= n * d.dot(n)
        P.append(v + d * min(.35, .07 / max(d.length, 1e-6)))
    for v, n in zip(P, N):
        key = (round(v.x, 4), round(v.y, 4), round(v.z, 4), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in seen:
            out.append(seen[key])
            continue
        q = n.to_track_quat("Z", "Y")
        o, hit = v + n * .004, 0.0
        for d in DIRS:
            w = q @ d
            p = tree.ray_cast(o, w, reach)
            k = (1 - p[3] / reach) ** .8 * (.25 if p[1].dot(w) > 0 else 1) if p[0] is not None else 0
            if floor and w.z < -.02:
                t = o.z / -w.z
                if 0 <= t < reach:
                    k = max(k, .6 * (1 - t / reach))
            hit += k
        seen[key] = 1 - .82 * min(1, hit / len(DIRS) * 1.15)
        out.append(seen[key])
    return out


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    s = SURF[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = s["rough"], s["metal"]
    b.inputs["Base Color"].default_value = (*col(s["color"]), 1)
    m.use_backface_culling = not s.get("leaf")
    if kit.SHOT:
        a = nodes.new("ShaderNodeVertexColor")
        a.layer_name = "Color"
        x = nodes.new("ShaderNodeMixRGB")
        x.blend_type, x.inputs[0].default_value, x.inputs[2].default_value = "MULTIPLY", 1, (*col(s["color"]), 1)
        links.new(a.outputs[0], x.inputs[1])
        links.new(x.outputs[0], b.inputs["Base Color"])
    return m


def build(kind, far):
    """Runs one model function and returns its object, with AO in the vertex colours."""
    global FAR, PARTS, RND
    FAR, PARTS, RND = far, [], random.Random(kind)
    MODELS[kind]()
    V, F, N, UV, C, M, names, flat = [], [], [], [], [], [], [], []
    for mat, v, f, n, uv, c, soft in PARTS:
        if mat not in names:
            names.append(mat)
        b = len(V)
        V += v
        N += n
        UV += uv
        F += [tuple(i + b for i in q) for q in f]
        M += [names.index(mat)] * len(f)
        C += [c] * len(v)
        flat += [not soft] * len(v)
    ao = [1 if q else a for a, q in zip(occlusion(V, F, N, kind not in HANGS), flat)]
    # The file carries only colour x occlusion; tints are added per instance in the game.
    tint = col(TINTS[kind][0]) if kit.SHOT and kind in TINTS else (1, 1, 1)
    me = bpy.data.meshes.new(kind)
    me.from_pydata(V, [], F)
    for name in names:
        me.materials.append(material(name))
    me.polygons.foreach_set("material_index", M)
    layer = me.uv_layers.new(name="UVMap").data
    for p in me.polygons:
        for li in p.loop_indices:
            layer[li].uv = UV[me.loops[li].vertex_index]
    at = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    tinted = [False] * len(V)
    for p, k in zip(F, M):
        if SURF[names[k]].get("tint"):
            for i in p:
                tinted[i] = True
    for i, (c, a) in enumerate(zip(C, ao)):
        t = tint if tinted[i] else (1, 1, 1)
        at.data[i].color = (c[0] * a * t[0], c[1] * a * t[1], c[2] * a * t[2], 1)
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices([tuple(n) for n in N])
    ob = bpy.data.objects.new(kind + ("_far" if far else ""), me)
    kit.scene.collection.objects.link(ob)
    return ob, sum(len(f) - 2 for f in F), len(names)


def sheet():
    """Contact sheet: models in rows on a grey floor, seen from the front right."""
    only = os.environ.get("ONLY")
    kinds = only.split(",") if only else list(MODELS)
    n, per = int(os.environ.get("SHEET", 0)), int(os.environ.get("PER", 12))
    kinds = kinds[n * per:(n + 1) * per]
    far = os.environ.get("LOD") == "far"
    x = z = 0.0
    turn = float(os.environ.get("TURN", 150))
    width = float(os.environ.get("WIDTH", 7.5))
    row, xmax = 0.0, 0.0
    for kind in kinds:
        ob, tris, _ = build(kind, far)
        r = Matrix.Rotation(math.radians(turn), 4, "Z")
        pts = [r @ v.co for v in ob.data.vertices]
        lo, hi = [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]
        if x + hi[0] - lo[0] > width:
            x, z, row = 0.0, z + row + .55, 0.0
        lift = -lo[2] if lo[2] < -.25 else 0
        ob.matrix_world = Matrix.Translation((x - lo[0], z - lo[1], lift)) @ r
        x += hi[0] - lo[0] + .35
        xmax = max(xmax, x)
        row = max(row, hi[1] - lo[1])
        print("RESULT", kind, tris)
    depth = z + row
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    floor = bpy.data.materials.new("floor")
    floor.use_nodes = True
    f = next(q for q in floor.node_tree.nodes if q.type == "BSDF_PRINCIPLED")
    f.inputs["Base Color"].default_value, f.inputs["Roughness"].default_value = (.55, .54, .51, 1), .35
    bpy.context.object.data.materials.append(floor)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    kit.scene.collection.objects.link(cam)
    kit.scene.camera = cam
    cam.data.type = "ORTHO"
    pitch = math.radians(28)
    aspect = 1500 / 1000
    tall = depth * sin(pitch) + 2.1 * cos(pitch)
    cam.data.ortho_scale = max(xmax, tall * aspect) * 1.03
    mid = Vector((xmax / 2 - .15, depth / 2, .75))
    cam.location = mid + Vector((0, -30 * cos(pitch), 30 * sin(pitch)))
    cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
    for loc, e, s in (((-6, -8, 9), 900, 6), ((9, 4, 8), 500, 6)):
        li = bpy.data.objects.new("area", bpy.data.lights.new("area", "AREA"))
        li.data.energy, li.data.size = e, s
        li.location = Vector(loc) + mid
        li.rotation_euler = (mid - li.location).to_track_quat("-Z", "Y").to_euler()
        kit.scene.collection.objects.link(li)
    kit.scene.world = bpy.data.worlds.new("w")
    kit.scene.world.use_nodes = True
    kit.scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.75, .78, .82, 1)
    kit.scene.view_settings.view_transform = "AgX"
    kit.scene.render.resolution_x, kit.scene.render.resolution_y = 1500, 1000
    kit.scene.render.filepath = kit.SHOT
    bpy.ops.render.render(write_still=True)


def export():
    total = [0, 0]
    for kind in MODELS:
        for far in (False, True):
            ob, tris, mats = build(kind, far)
            total[far] += tris
            size = ob.dimensions
            print(f"RESULT {ob.name:24s} tris {tris:5d} mats {mats} size {size.x:.2f} {size.y:.2f} {size.z:.2f}" + ("  OVER" if far and tris > 150 else ""))
    kit.OUT.mkdir(parents=True, exist_ok=True)
    out = kit.OUT / "furniture.glb"
    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_yup=True, export_materials="EXPORT",
                              export_tangents=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_draco_mesh_compression_enable=True, export_draco_position_quantization=14,
                              export_draco_normal_quantization=10, export_draco_texcoord_quantization=12, export_draco_color_quantization=10)
    print("RESULT kinds", len(MODELS), "near", total[0], "far", total[1], "bytes", out.stat().st_size)


sheet() if kit.SHOT else export()
