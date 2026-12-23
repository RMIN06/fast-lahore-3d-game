"""Unbranded cars and a small motorbike, each drawn once and placed as instances by src/realism/vehicles.ts.

    blender -b --factory-startup -P art/vehicles.py            writes public/world/vehicles.glb
    SHOT=<png> [CAM=x,y,z,tx,ty,tz] in front                   renders a preview line-up instead

Every body is a set of smooth curves (side line, plan outline, window lines) sampled densely for the near
model and coarsely for the far one, so both share one silhouette. Model space: x forward, y left, z up.
The look sits in the vertices: colour, uv = (roughness, metalness), second uv = (takes the instance paint, -).
"""
import bpy, math, os, pathlib
from mathutils import Matrix, Vector

ROOT = pathlib.Path(__file__).resolve().parents[1]
SHOT = os.environ.get("SHOT")
# name: (linear colour, roughness, metalness, paint share)
MAT = {
    "paint": ((1, 1, 1), 0.2, 0.1, 1), "glass": ((0.075, 0.09, 0.095), 0.05, 0.9, 0),
    "black": ((0.016, 0.016, 0.018), 0.5, 0, 0), "seam": ((0.012, 0.012, 0.012), 0.8, 0, 0),
    "dark": ((0.008, 0.008, 0.008), 0.95, 0, 0), "rubber": ((0.022, 0.022, 0.023), 0.88, 0, 0),
    "rim": ((0.4, 0.41, 0.43), 0.34, 0.6, 0), "chrome": ((0.72, 0.73, 0.75), 0.14, 1, 0),
    "lens": ((0.55, 0.58, 0.6), 0.08, 0.75, 0), "red": ((0.42, 0.008, 0.01), 0.12, 0.1, 0),
    "amber": ((0.75, 0.2, 0.02), 0.15, 0.1, 0), "plate": ((0.72, 0.72, 0.68), 0.5, 0, 0),
    "ink": ((0.3, 0.31, 0.32), 0.6, 0, 0), "steel": ((0.26, 0.26, 0.27), 0.42, 0.8, 0),
    "seat": ((0.018, 0.018, 0.019), 0.6, 0, 0),
}


def curve(pts):
    """Smooth height line through (x, value) points, flat past both ends."""
    pts = sorted(pts)
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    d = [(b - a) / (q - p) for a, b, p, q in zip(ys, ys[1:], xs, xs[1:])]
    m = [d[0]] + [(a + b) / 2 if a * b > 0 else 0 for a, b in zip(d, d[1:])] + [d[-1]]

    def at(x):
        if x <= xs[0]:
            return ys[0]
        if x >= xs[-1]:
            return ys[-1]
        i = max(k for k in range(len(xs) - 1) if xs[k] <= x)
        h = xs[i + 1] - xs[i]
        t = (x - xs[i]) / h
        return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h * m[i]
                + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h * m[i + 1])
    return at


def mix(a, b, t):
    return a + (b - a) * t


class Shape:
    """Collects faces with a material each. Faces turn themselves away from `ref`."""

    def __init__(self):
        self.v, self.f, self.m = [], [], []

    def put(self, verts, faces, mat, ref, mirror=True, inside=False):
        verts = [Vector(p) for p in verts]
        for side in ((1, -1) if mirror else (1,)):
            base = len(self.v)
            self.v += [Vector((p.x, p.y * side, p.z)) for p in verts]
            for k, face in enumerate(faces):
                pts = [verts[i] for i in face]
                n = Vector((0, 0, 0))
                for a, b in zip(pts, pts[1:] + pts[:1]):
                    n += a.cross(b)
                if n.length < 1e-9:
                    continue
                c = sum(pts, Vector((0, 0, 0))) / len(pts)
                r = ref(c) if callable(ref) else Vector(ref)
                order = list(face) if (n.dot(c - r) > 0) != inside else list(face)[::-1]
                if side < 0:
                    order.reverse()
                self.f.append([base + i for i in order])
                self.m.append(mat[k] if isinstance(mat, list) else mat)

    def grid(self, rows, mat, ref, **kw):
        """Quads between rows of points. `mat` is a name or a function of (row, column)."""
        n = len(rows[0])
        faces, mats = [], []
        for i in range(len(rows) - 1):
            for j in range(n - 1):
                faces.append((i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j))
                mats.append(mat(i, j) if callable(mat) else mat)
        self.put([p for r in rows for p in r], faces, mats, ref, **kw)

    def box(self, size, at, mat, m=Matrix(), **kw):
        x, y, z = (s / 2 for s in size)
        v = [m @ Vector((at[0] + a * x, at[1] + b * y, at[2] + c * z)) for c in (-1, 1) for b in (-1, 1) for a in (-1, 1)]
        self.put(v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], mat, m @ Vector(at), **kw)

    def tube(self, path, r, mat, n=6, caps=False, **kw):
        """Round bar along a list of points; `r` is one radius or one per point."""
        path = [Vector(p) for p in path]
        rs = r if isinstance(r, (list, tuple)) else [r] * len(path)
        rows = []
        for i, p in enumerate(path):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            s = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
            t = d.cross(s)
            rows.append([p + (s * math.cos(math.tau * k / n) + t * math.sin(math.tau * k / n)) * rs[i] for k in range(n + 1)])
        for i in range(len(path) - 1):
            mid = (path[i] + path[i + 1]) / 2
            self.grid(rows[i:i + 2], mat, mid, **kw)
        if caps:
            for row, other in ((rows[0], path[1]), (rows[-1], path[-2])):
                self.put(row[:-1], [tuple(range(n))], mat, other, **kw)

    def mesh(self, name, angle=42):
        me = bpy.data.meshes.new(name)
        # Weld per material family so soft surfaces share normals.
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        layer = bm.faces.layers.int.new("mat")
        names = sorted(set(self.m))
        bm.faces.ensure_lookup_table()
        for f, m in zip(bm.faces, self.m):
            f[layer] = names.index(m)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        ids = [names[f[layer]] for f in bm.faces]
        bm.to_mesh(me)
        bm.free()
        col = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        uv0, uv1 = me.uv_layers.new(name="pbr"), me.uv_layers.new(name="mask")
        for p, m in zip(me.polygons, ids):
            c, rough, metal, paint = MAT[m]
            for li in p.loop_indices:
                col.data[li].color = (*c, 1)
                uv0.data[li].uv = (rough, metal)
                uv1.data[li].uv = (paint, 0)
        me.color_attributes.active_color = col
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(angle))
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        print("RESULT", name, "triangles", len(me.polygons))
        return ob


# ---------------------------------------------------------------- cars
FC = 0.9  # share of the half width where the nose stops and the flank starts
RINGS = [(0.952, -0.045, -0.04), (0.988, 0.0, 0.0), (1.0, 0.0, 0.0), (0.996, -0.012, -0.012), (0.968, -0.05, -0.035), (0.93, -0.115, -0.075)]

CARS = {
    "hatch": dict(
        L=3.62, W=1.62, sill=0.19, wheel=0.278, axles=(1.14, -1.2), nose=(0.85, 3.3), tail=(0.6, 3.6), d3=0.19,
        belt=[(-1.81, 0.9), (-1.2, 0.945), (-0.3, 0.915), (0.7, 0.885), (1.25, 0.81), (1.6, 0.7)], crown=(0.035, 0.055, 0.02),
        base=(1.0, 0.27, -1.7, 0.09, 0.735), top=(0.36, 0.13, -1.5, 0.06, 0.575),
        roof=[(0.25, 1.385), (-0.35, 1.45), (-1.0, 1.44), (-1.5, 1.375)], roof_crown=0.045,
        side=[(0, 0, "paint"), (0.055, 0.085, "glass"), (0.27, 0.3, "glass"), (0.475, 0.475, "black"), (0.51, 0.52, "glass"), (0.7, 0.68, "glass"), (0.845, 0.8, "paint"), (1, 1, "")],
        doors=(0.68, -0.18, -0.98), spokes=5, spoiler=True,
        head=[(0.5, 0.56, 0.655), (0.72, 0.565, 0.7), (0.9, 0.59, 0.73), (1.32, 0.68, 0.765)], tail_light=[(-1.42, 0.86, 0.9), (0.9, 0.62, 0.93), (0.72, 0.63, 0.9)],
        grille=(0.46, 0.55, 0.625), intake=(0.66, 0.27, 0.4), plate_rear=0.68),
    "sedan": dict(
        L=4.56, W=1.74, sill=0.2, wheel=0.312, axles=(1.38, -1.3), nose=(1.0, 3.2), tail=(0.95, 3.2), d3=0.2,
        belt=[(-2.28, 0.9), (-1.75, 0.985), (-0.9, 0.955), (0.1, 0.92), (0.85, 0.895), (1.5, 0.81), (2.05, 0.68)], crown=(0.035, 0.07, 0.02),
        base=(1.18, 0.33, -1.62, 0.26, 0.775), top=(0.38, 0.15, -0.88, 0.12, 0.585),
        roof=[(0.25, 1.335), (-0.3, 1.405), (-0.88, 1.355)], roof_crown=0.05,
        side=[(0, 0, "paint"), (0.05, 0.1, "glass"), (0.24, 0.22, "glass"), (0.425, 0.36, "black"), (0.455, 0.41, "glass"), (0.63, 0.68, "glass"), (0.8, 0.93, "paint"), (1, 1, "")],
        doors=(0.8, -0.14, -1.0), spokes=10, spoiler=False,
        head=[(0.46, 0.55, 0.61), (0.7, 0.545, 0.655), (0.9, 0.56, 0.695), (1.62, 0.665, 0.735)], tail_light=[(-1.72, 0.85, 0.885), (0.9, 0.7, 0.875), (0.62, 0.7, 0.835), (0.42, 0.74, 0.82)],
        grille=(0.44, 0.5, 0.615), intake=(0.62, 0.25, 0.38), plate_rear=0.6),
    "van": dict(
        L=3.4, W=1.48, sill=0.19, wheel=0.27, axles=(1.2, -1.24), nose=(0.6, 3.6), tail=(0.42, 4.0), d3=0.2,
        belt=[(-1.7, 0.95), (-0.6, 0.965), (0.6, 0.955), (1.05, 0.93), (1.35, 0.86), (1.52, 0.77)], crown=(0.03, 0.045, 0.015),
        base=(1.33, 0.22, -1.64, 0.05, 0.685), top=(0.8, 0.12, -1.55, 0.04, 0.6),
        roof=[(0.7, 1.6), (0.1, 1.675), (-0.9, 1.68), (-1.55, 1.63)], roof_crown=0.035,
        side=[(0, 0, "paint"), (0.05, 0.05, "glass"), (0.21, 0.15, "glass"), (0.385, 0.285, "black"), (0.42, 0.325, "glass"), (0.68, 0.64, "black"), (0.715, 0.68, "glass"), (0.925, 0.92, "paint"), (1, 1, "")],
        doors=(0.86, 0.06, -0.78), spokes=7, spoiler=True,
        head=[(0.56, 0.58, 0.73), (0.74, 0.57, 0.775), (0.9, 0.58, 0.81), (1.36, 0.64, 0.84)], tail_light=[(-1.52, 0.72, 1.0), (0.9, 0.68, 1.0), (0.8, 0.68, 0.98)],
        grille=(0.5, 0.6, 0.7), intake=(0.66, 0.27, 0.42), plate_rear=0.72),
    "suv": dict(
        L=4.36, W=1.82, sill=0.27, wheel=0.35, axles=(1.32, -1.32), nose=(0.85, 3.6), tail=(0.7, 3.6), d3=0.22,
        belt=[(-2.18, 1.02), (-1.3, 1.07), (-0.2, 1.02), (0.8, 0.99), (1.45, 0.93), (1.92, 0.82)], crown=(0.03, 0.06, 0.02),
        base=(1.1, 0.28, -2.05, 0.12, 0.825), top=(0.46, 0.14, -1.66, 0.07, 0.65),
        roof=[(0.3, 1.53), (-0.35, 1.605), (-1.1, 1.59), (-1.66, 1.505)], roof_crown=0.045,
        side=[(0, 0, "paint"), (0.05, 0.085, "glass"), (0.21, 0.24, "glass"), (0.37, 0.4, "black"), (0.4, 0.44, "glass"), (0.655, 0.72, "black"), (0.68, 0.745, "glass"), (0.83, 0.88, "paint"), (1, 1, "")],
        doors=(0.8, -0.18, -1.08), spokes=5, spoiler=True, cladding=True,
        head=[(0.46, 0.69, 0.75), (0.7, 0.68, 0.785), (0.9, 0.69, 0.82), (1.5, 0.78, 0.86)], tail_light=[(-1.75, 0.9, 0.965), (0.9, 0.79, 1.0), (0.66, 0.81, 0.97), (0.4, 0.86, 0.93)],
        grille=(0.46, 0.56, 0.745), intake=(0.64, 0.33, 0.47), plate_rear=0.66),
}


def wheel(shape, x, y, r, spokes, near):
    """Tyre and alloy disc facing +y; the car mirrors it to the other side."""
    n = 18 if near else 8
    ring = lambda rad, off: [(x + rad * math.cos(math.tau * (k + 0.5) / n), y + off, r + rad * math.sin(math.tau * (k + 0.5) / n)) for k in range(n + 1)]
    axis = lambda c: Vector((x, c.y - 0.03, r))
    hub = (x, y - 0.4, r)
    rim = r * 0.68
    if not near:
        # Only the part of the tread that shows below the body.
        low = [k for k in range(n) if math.sin(math.tau * (k + 1) / n) < 0.3]
        a, b = ring(r, -0.19), ring(r, 0)
        shape.put(a + b, [(k, k + 1, n + 2 + k, n + 1 + k) for k in low], "rubber", (x, y - 0.1, r))
        shape.put(ring(r, 0)[:-1], [tuple(range(n))], "rubber", hub)
        shape.put(ring(rim, 0.006)[::2], [tuple(range(4))], "rim", hub)
        return
    shape.grid([ring(r * 0.985, -0.19), ring(r, -0.165), ring(r, -0.025), ring(r * 0.965, 0), ring(rim * 1.08, 0.004), ring(rim, -0.008)], "rubber", (x, y - 0.12, r))
    shape.grid([ring(rim, -0.008), ring(rim * 0.92, -0.016)], "rim", hub)
    shape.grid([ring(rim * 0.92, -0.016), ring(rim * 0.9, -0.075)], "steel", axis, inside=True)
    shape.put(ring(rim * 0.9, -0.075)[:-1], [tuple(range(n))], "dark", hub)
    wide = 0.085 if spokes < 8 else 0.042
    for k in range(spokes):
        m = Matrix.Translation((x, y, r)) @ Matrix.Rotation(math.tau * k / spokes, 4, "Y")
        a, b = rim * 0.12, rim * 0.94
        front = [(-wide * 0.75, -0.012, a), (wide * 0.75, -0.012, a), (wide * 0.5, -0.02, b), (-wide * 0.5, -0.02, b)]
        back = [(p[0] * 1.15, -0.06, p[2]) for p in front]
        shape.put([m @ Vector(p) for p in front + back], [(0, 1, 2, 3), (1, 2, 6, 5), (0, 3, 7, 4)], "rim", m @ Vector((0, -0.09, rim * 0.5)))
    disc = [(x + rim * 0.2 * math.cos(math.tau * k / 8), y - 0.004, r + rim * 0.2 * math.sin(math.tau * k / 8)) for k in range(8)]
    shape.put(disc, [tuple(range(8))], "rim", hub)


def car(name, near):
    s, out = CARS[name], Shape()
    half, hw = s["L"] / 2, s["W"] / 2
    (af, nf), (ar, nr) = s["nose"], s["tail"]
    belt, roof = curve(s["belt"]), curve(s["roof"])
    cf, ch, cb = s["crown"]
    core = lambda c: Vector((max(-half + 0.75, min(half - 0.75, c.x)), 0, 0.55))

    def nose_x(f):
        return half - af + af * (1 - f ** nf) ** (1 / nf)

    def tail_x(f):
        return -half + ar - ar * (1 - f ** nr) ** (1 / nr)

    def width(x):
        if x > half - af:
            return (1 - min(1, (x - half + af) / af) ** nf) ** (1 / nf)
        if x < ar - half:
            return (1 - min(1, (ar - half - x) / ar) ** nr) ** (1 / nr)
        return 1.0
    xa, xb = nose_x(FC), tail_x(FC)
    arch_r = s["wheel"] + (0.045 if not s.get("cladding") else 0.075)

    def bottom(x):
        for w in s["axles"]:
            if abs(x - w) < arch_r:
                return max(s["sill"], s["wheel"] + math.sqrt(arch_r ** 2 - (x - w) ** 2))
        return s["sill"]

    def in_arch(x):
        return any(abs(x - w) < arch_r - 0.001 for w in s["axles"])

    # Columns round half the body: nose from the middle out, flank front to back, tail back to the middle.
    gf, bf, gr, br, gw = s["base"]
    tf, tbf, tr, tbr, tw = s["top"]
    cowl, boot = gf - bf, gr + br
    fr = [0, 0.3, 0.56, 0.76] if near else [0, 0.7]
    span = math.sqrt(arch_r ** 2 - (s["wheel"] - s["sill"]) ** 2)
    steps = [math.cos(math.pi * k / 8) for k in range(9)] if near else [1, 0.12, -1]
    xs = {xa, xb, cowl, *(w + span * k for w in s["axles"] for k in steps)}
    keep = {xa, xb, cowl}
    if boot > xb + 0.12:
        xs.add(boot)
        keep.add(boot)
    if near:
        xs |= {nose_x(0.965), tail_x(0.965), *s["doors"], -0.55, 0.3}
    flank = []
    for x in sorted(xs, reverse=True):
        if x > xa + 1e-6 or x < xb - 1e-6:
            continue
        if flank and flank[-1] - x < (0.018 if near else 0.1):
            if x in keep:
                flank[-1] = x if flank[-1] not in keep else flank[-1]
            continue
        flank.append(x)
    cols = [(nose_x(f), f, 0) for f in fr] + [(x, width(x), 1) for x in flank] + [(tail_x(f), f, 2) for f in fr[::-1]]
    use = range(6) if near else (0, 3, 5)

    def tops(c):
        x, f, zone = c
        if zone == 0:
            return belt(xa) + cf * (1 - (f / FC) ** 2)
        return belt(xb) + cb * (1 - (f / FC) ** 2) if zone == 2 else belt(x)

    def ring(c, r):
        x, f, zone = c
        wr, df, dr = RINGS[r]
        zt, zb = tops(c), bottom(x) if zone == 1 else s["sill"] + 0.02
        z3 = max(zt - s["d3"], zb + 0.1)
        z = [zb, mix(zb, z3, 0.34), mix(zb, z3, 0.72), z3, zt - 0.035, zt][r]
        push = max(0, (x - half + af) / af) ** 2 * df - max(0, (ar - half - x) / ar) ** 2 * dr
        if zone == 1 and in_arch(x) and r < 3:
            wr = 1.008
        return Vector((x + push, f * hw * wr, z))

    clad = s.get("cladding")
    rings = [[ring(c, r) for c in cols] for r in use]
    out.grid(rings, lambda i, j: "black" if clad and i == 0 else "paint", core)

    # Bonnet and boot lid share their outer edge with the top ring.
    shares = fr + [FC]
    top = rings[-1]
    k0, k1 = len(fr), len(fr) + len(flank)

    def lid(edge, end_x, front):
        """Grid from the nose (or tail) lip to the window base; edge = flank points, outermost first."""
        rows = []
        lip = [top[j] for j in range(k0 + 1)] if front else [top[len(cols) - 1 - j] for j in range(k0 + 1)]
        for e in edge:
            t = (e.x - edge[0].x) / (edge[-1].x - edge[0].x)
            row = []
            for f, l in zip(shares, lip):
                g = f / FC
                rise = mix(cf if front else cb, ch if front else 0.03, t)
                ridge = 0.012 * math.exp(-((g - 0.66) / 0.13) ** 2) * math.sin(math.pi * min(1, t * 1.05)) if front and near else 0
                row.append(Vector((mix(l.x, end_x(g), t) if t > 0 else l.x, g * e.y, e.z + rise * (1 - g * g) + ridge)))
            row[-1] = e
            rows.append(row)
        out.grid(rows, "paint", core)
        if front and near:
            up = Vector((0, 0, 0.0035))
            for j0, j1, a in ((-2, -1, 0.35),):
                out.grid([[q[j0].lerp(q[j1], a) + up, q[j0].lerp(q[j1], a + 0.06) + up] for q in rows[1:]], "seam", core)
            out.grid([[a.lerp(b, 0.96) + up, a.lerp(b, 1.02) + up] for a, b in zip(rows[0][:-1], rows[1][:-1])], "seam", core)
        return rows[-1]
    ic = min(range(len(flank)), key=lambda i: abs(flank[i] - cowl))
    front_edge = lid([top[k0 + i] for i in range(ic + 1)], lambda g: gf - bf * g ** 2.4, True)
    rear_from = k1 - 1
    if boot > xb + 0.12:
        ib = min(range(len(flank)), key=lambda i: abs(flank[i] - boot))
        rear_edge = lid([top[k0 + i] for i in range(len(flank) - 1, ib - 1, -1)], lambda g: gr + br * g ** 2.4, False)
        rear_from = k0 + ib
    # Narrow ledge from the shoulder to the windows (and round the tail of cars without a boot).
    stop = rear_from if boot > xb + 0.12 else len(cols) - 1
    ledge = [top[k0 + ic:stop + 1], [Vector((p.x + (0.1 if k > k1 else 0), p.y * 0.9, p.z - 0.004)) for k, p in enumerate(top[k0 + ic:stop + 1], k0 + ic)]]
    if near:
        out.grid(ledge, "black", (0, 0, 0.3))

    # Cabin: columns round the glass, from the shoulder line up to the roof edge.
    gf_cols = [0, 0.42, 0.78, 0.95] if near else [0, 0.94]
    side = s["side"] if near else [q for i, q in enumerate(s["side"]) if q[2] != "glass" or s["side"][i - 1][2] != "glass"]
    base, high, kind = [], [], []
    for f in gf_cols:
        base.append(Vector((gf - bf * f ** 2.4, gw * f, belt(cowl) + ch * (1 - f * f) - 0.006)))
        high.append(Vector((tf - tbf * f ** 2.4, tw * f, roof(tf - tbf) + s["roof_crown"] * (1 - f ** 2.4) - 0.04)))
        kind.append("glass" if f < gf_cols[-1] else "paint")
    for sb, st, k in side:
        xb_, xt = mix(gf - bf, gr + br, sb), mix(tf - tbf, tr + tbr, st)
        base.append(Vector((xb_, gw * (1 - 0.035 * (2 * sb - 1) ** 2), belt(xb_) - 0.006)))
        high.append(Vector((xt, tw * (1 - 0.03 * (2 * st - 1) ** 2), roof(xt) - 0.04)))
        kind.append(k)
    kind[-1] = "paint"
    for f in gf_cols[::-1]:
        zb_ = belt(gr + br) if boot > xb + 0.12 else belt(xb)
        base.append(Vector((gr + br * f ** 2.4, gw * f * 0.965, zb_ + 0.03 * (1 - f * f) - 0.006)))
        high.append(Vector((tr + tbr * f ** 2.4, tw * f * 0.97, roof(tr + tbr) + s["roof_crown"] * (1 - f ** 2.4) - 0.04)))
        kind.append("glass" if f > 0 else "")
    kind[len(gf_cols) + len(side)] = "glass"
    nf_, ns = len(gf_cols), len(side)

    def level(g):
        row = []
        for i, (b, h) in enumerate(zip(base, high)):
            p, bow = b.lerp(h, g), math.sin(math.pi * g)
            if i < nf_:
                p.x += 0.028 * bow
                p.z += 0.02 * bow
            elif i < nf_ + ns:
                p.y += 0.022 * bow
            else:
                p.x -= 0.02 * bow
            row.append(p)
        return row
    mid = Vector(((tf + tr) / 2, 0, 0))
    edge = []
    for i, h in enumerate(high):
        edge.append(Vector((h.x + (mid.x - h.x) * 0.035, h.y * 0.955, h.z + 0.034)))
    levels = [0, 0.055, 0.5, 1] if near else [0, 1]
    rows = [level(g) for g in levels] + [edge]
    last = len(levels) - 1

    def cabin(i, j):
        k = kind[j]
        if i == last:
            return "paint"
        if near and i == 0:
            return "black" if k != "paint" else "paint"
        return k or "glass"
    out.grid(rows, cabin, lambda c: Vector((max(tr + 0.3, min(tf - 0.3, c.x)), 0, 0.9)))
    # Roof skin.
    cap = []
    for i in range(nf_ - 1, nf_ + ns + 1):
        e = edge[i]
        if i == nf_ - 1:
            cap.append(edge[:nf_])
        elif i == nf_ + ns:
            cap.append(edge[nf_ + ns:][::-1])
        else:
            t = (e.x - edge[nf_].x) / (edge[nf_ + ns - 1].x - edge[nf_].x)
            w = e.y / max(1e-6, gf_cols[-1])
            row = []
            for a, b, f in zip(edge[:nf_], edge[nf_ + ns:][::-1], gf_cols):
                row.append(Vector((mix(a.x, b.x, mix(0.02, 0.98, t)), w * f, e.z + s["roof_crown"] * (1 - f ** 2.4))))
            cap.append(row)
    for r_, i in zip(cap, range(nf_ - 1, nf_ + ns + 1)):
        r_ = list(r_)
        if nf_ <= i < nf_ + ns:
            r_.append(edge[i])
        else:
            r_.append(edge[nf_] if i < nf_ else edge[nf_ + ns - 1])
        cap[i - nf_ + 1] = r_
    out.grid(cap, "paint", (0, 0, 0.5))

    # Wheel housings and the dark floor.
    for w in s["axles"]:
        pts = [p for c, p in zip(cols, rings[0]) if c[2] == 1 and abs(c[0] - w) < span + 0.01]
        if near:
            inner = [Vector((p.x, p.y - 0.27, p.z)) for p in pts]
            lip = [Vector((p.x, p.y - 0.02, p.z - 0.012)) for p in pts]
            under = lambda c, w=w: Vector((w, c.y, s["wheel"] - 0.1))
            out.grid([pts, lip], "black" if clad else "paint", under, inside=True)
            out.grid([lip, inner], "dark", under, inside=True)
            out.put(inner, [tuple(range(len(inner)))], "dark", (w, 0, 0.3))
        else:
            out.put([Vector((p.x, p.y - 0.12, p.z)) for p in pts], [tuple(range(len(pts)))], "dark", (w, 0, 0.3))
        wheel(out, w, hw - 0.055, s["wheel"], s["spokes"], near)
    z = s["sill"] + 0.012
    out.put([(half - 0.3, 0, z), (half - 0.3, hw * 0.8, z), (-half + 0.25, hw * 0.8, z), (-half + 0.25, 0, z)], [(0, 1, 2, 3)], "dark", (0, 0, 1))

    # ------------------------------------------------------------ things laid on the skin
    per = [f / FC for f in fr] + [1 + (xa - x) / (xa - xb) for x in flank] + [3 - f / FC for f in fr[::-1]]
    full = rings

    def at(p, z, off=0.0):
        """Point on the body at perimeter place `p` and height `z`, moved outwards by `off`."""
        i = max(0, min(len(per) - 2, max((k for k in range(len(per)) if per[k] <= p + 1e-9), default=0)))
        t = (p - per[i]) / (per[i + 1] - per[i])

        def climb(k):
            line = [r[k] for r in full]
            for a, b in zip(line, line[1:]):
                if z <= b.z or b is line[-1]:
                    return a.lerp(b, max(0, min(1, (z - a.z) / max(1e-6, b.z - a.z))))
        a, b = climb(i), climb(i + 1)
        n = (b - a).cross(Vector((0, 0, 1)))
        q = a.lerp(b, t)
        n = n.normalized() if n.length > 1e-6 else Vector((1, 0, 0))
        if n.dot(q - core(q)) < 0:
            n = -n
        return q + n * off

    def place(v):
        """0..1 = share of half width at the nose, below -9 marks the tail, otherwise a metre mark on the flank."""
        return v

    F = lambda f: f / FC
    X = lambda x: 1 + (xa - x) / (xa - xb)
    T = lambda f: 3 - f / FC

    def patch_on(points, mat, off=0.005, rows=2):
        """Skin-tight panel. points = (perimeter, low, high); body columns in between are followed."""
        if not near:
            rows = 1
        pts = sorted(points)
        ps = sorted({p[0] for p in pts} | {q for q in per if pts[0][0] < q < pts[-1][0]})
        lines = []
        if rows == "r":
            # Long upright strips bend with the body lines.
            k = min(range(len(per)), key=lambda q: abs(per[q] - ps[0]))
            cuts = sorted(r[k].z for r in full)
            lo, hi = pts[0][1], pts[0][2]
            zs = [lo, *(z for z in cuts if lo + 0.01 < z < hi - 0.01), hi]
            return out.grid([[at(p, z, off) for z in zs] for p in ps], mat, core)
        for p in ps:
            i = max(0, min(len(pts) - 2, max(k for k in range(len(pts)) if pts[k][0] <= p + 1e-9)))
            t = (p - pts[i][0]) / max(1e-6, pts[i + 1][0] - pts[i][0])
            lo, hi = mix(pts[i][1], pts[i + 1][1], t), mix(pts[i][2], pts[i + 1][2], t)
            lines.append([at(p, mix(lo, hi, k / rows), off) for k in range(rows + 1)])
        out.grid(lines, mat, core)

    def nose_or_flank(v):
        return X(v) if v > 1 or v < 0 else F(v)
    head = [(nose_or_flank(a), b, c) for a, b, c in s["head"]]
    tail = [(X(a) if a < 0 else T(a), b, c) for a, b, c in s["tail_light"]]
    gx, g0, g1 = s["grille"]
    ix, i0, i1 = s["intake"]
    zp = s["plate_rear"]
    if not near:
        patch_on([(F(0), g0, g1), (F(gx), g0, g1)], "black", 0.012)
        patch_on([head[0], head[2], head[3]], "lens", 0.014)
        patch_on([tail[0], tail[1], tail[-1]], "red", 0.014)
        x = at(3, zp, 0.02).x
        out.put([(x, 0, zp - 0.06), (x, 0.2, zp - 0.06), (x, 0.2, zp + 0.06), (x, 0, zp + 0.06)], [(0, 1, 2, 3)], "plate", (0, 0, zp))
        return out.mesh(f"{name}_far", 35)

    grow = lambda pts, d: [(p, a - d, b + d) for p, a, b in pts]
    patch_on(grow([(head[0][0] - 0.012, *head[0][1:])] + head[1:-1] + [(head[-1][0] + 0.004, *head[-1][1:])], 0.007), "black", 0.003, 3)
    patch_on(head, "lens", 0.008, 3)
    inner = [(p, mix(a, b, 0.25), mix(a, b, 0.75)) for p, a, b in head[:2]]
    patch_on([(mix(inner[0][0], inner[1][0], 0.45), *inner[0][1:]), (mix(inner[0][0], inner[1][0], 0.95), *inner[1][1:])], "chrome", 0.012, 1)
    patch_on([(head[-2][0], mix(*head[-2][1:], 0.1), mix(*head[-2][1:], 0.5)), (mix(head[-2][0], head[-1][0], 0.6), mix(*head[-1][1:], 0.1), mix(*head[-1][1:], 0.5))], "amber", 0.011, 1)
    patch_on(tail, "red", 0.008, 3)
    k = tail[1]
    patch_on([(k[0] + 0.02, mix(k[1], k[2], 0.4), mix(k[1], k[2], 0.62)), (tail[-1][0], mix(*tail[-1][1:], 0.4), mix(*tail[-1][1:], 0.62))], "lens", 0.012, 1)
    # Grille with bars, lower intake, fog lamps.
    patch_on([(F(0), g0, g1), (F(gx), g0 + 0.01, g1)], "black", 0.004)
    for t in (0.1, 0.5, 0.9):
        zz = mix(g0, g1, t)
        patch_on([(F(0), zz - 0.006, zz + 0.006), (F(gx - 0.01), zz - 0.005, zz + 0.005)], "chrome", 0.011, 1)
    patch_on([(F(0), i0, i1), (F(ix * 0.8), i0, i1), (F(ix), i0 + 0.03, i1 - 0.02)], "black", 0.004)
    patch_on([(F(ix + 0.05), i0 + 0.03, i1 - 0.01), (F(ix + 0.17), i0 + 0.04, i1 - 0.02)], "black", 0.004, 1)
    patch_on([(F(ix + 0.08), i0 + 0.05, i1 - 0.03), (F(ix + 0.14), i0 + 0.055, i1 - 0.035)], "lens", 0.008, 1)
    # Rear bumper insert, lid seams.
    patch_on([(T(0.62), s["sill"] + 0.05, s["sill"] + 0.13), (T(0), s["sill"] + 0.05, s["sill"] + 0.13)], "black", 0.004, 1)
    lid_z = s["sill"] + 0.27
    patch_on([(T(0.74), lid_z, lid_z + 0.008), (T(0), lid_z, lid_z + 0.008)], "seam", 0.002, 1)
    patch_on([(T(0.3), zp + 0.078, zp + 0.1), (T(0), zp + 0.078, zp + 0.1)], "chrome", 0.01, 1)
    # Door gaps, handles, sill strip.
    za, dz = s["sill"] + 0.07, 0.011 / (xa - xb)
    for x in s["doors"]:
        low = max(za, bottom(x) + 0.03)
        patch_on([(X(x), low, belt(x) - 0.004), (X(x) + dz, low, belt(x) - 0.004)], "seam", 0.003, "r")
    patch_on([(X(s["doors"][0]), za, za + 0.008), (X(max(s["doors"][2], s["axles"][1] + span + 0.03)), za, za + 0.008)], "seam", 0.0025, 1)
    for x in s["doors"][1:]:
        q = at(X(x + 0.17), belt(x + 0.17) - 0.115, 0.012)
        out.box((0.17, 0.026, 0.026), q, "chrome" if name == "sedan" else "paint")
    q = at(X(-0.1), s["sill"] + 0.16)
    if not clad:
        patch_on([(X(s["axles"][0] - span - 0.06), s["sill"] + 0.012, s["sill"] + 0.05), (X(s["axles"][1] + span + 0.06), s["sill"] + 0.012, s["sill"] + 0.05)], "black", 0.003, 1)
    # Plates: blank, with a soft grey bar where characters would be.
    for p0, z0, d in ((0.0, (i0 + i1) / 2 + 0.035, 1), (3.0, zp, -1)):
        x = at(p0, z0).x + d * 0.012
        for w0, wd, hg, mat, o in ((0, 0.23, 0.062, "black", 0), (0, 0.222, 0.055, "plate", 0.004), (0.03, 0.17, 0.024, "ink", 0.007)):
            out.put([(x + d * o, w0, z0 - hg), (x + d * o, wd, z0 - hg), (x + d * o, wd, z0 + hg), (x + d * o, w0, z0 + hg)], [(0, 1, 2, 3)], mat, (0, 0, z0))
    # Door mirrors.
    xm = mix(gf - bf, gr + br, 0.1)
    c = Vector((xm, hw * 1.04, belt(xm) + 0.075))
    rings_ = []
    for t, r in ((-1, 0.55), (-0.55, 0.95), (0.35, 0.9), (1, 0.35)):
        rings_.append([c + Vector((t * 0.055, 0.095 * r * math.cos(math.tau * k / 8), 0.062 * r * math.sin(math.tau * k / 8))) for k in range(9)])
    out.grid(rings_, "paint", c)
    out.put(rings_[0][:-1], [tuple(range(8))], "glass", c)
    out.put(rings_[-1][:-1], [tuple(range(8))], "paint", c)
    out.box((0.04, 0.12, 0.03), (xm + 0.01, hw * 0.95, belt(xm) + 0.02), "black")
    # Wipers, aerial, high brake light, spoiler, roof rails.
    for y0, y1 in ((-0.1, 0.42), (-0.52, -0.02)):
        w0, w1 = Vector((gf - 0.02 - 0.05 * abs(y0), y0, belt(cowl) + ch * 0.9)), Vector((gf - 0.085 - 0.2 * y1 * y1, y1, belt(cowl) + ch + 0.055))
        out.tube([w0, w1], 0.008, "black", 3, mirror=False)
    rr = tr + 0.12
    zr = roof(rr) + s["roof_crown"]
    out.tube([(rr, 0, zr - 0.02), (rr - 0.09, 0, zr + 0.1)], [0.007, 0.003], "black", 4, mirror=False)
    if s["spoiler"]:
        z0 = roof(tr) + s["roof_crown"]
        prof = [(tr + 0.16, z0 - 0.004), (tr - 0.05, z0 - 0.012), (tr - 0.075, z0 - 0.03), (tr + 0.02, z0 - 0.055)]
        rows_ = [[Vector((x + (0.05 if y > 0.4 else 0), y, z - s["roof_crown"] * (y / tw) ** 2.4)) for x, z in prof] for y in (0, tw * 0.5, tw * 0.86)]
        out.grid(rows_, "paint", (tr + 0.05, 0, z0 - 0.05))
        out.box((0.01, 0.2, 0.014), (tr - 0.07, 0, z0 - 0.04), "red", mirror=False)
    if clad:
        for x0, x1 in ((0.12, -1.35),):
            y = tw * 0.86
            out.tube([(x0, y, roof(x0) + 0.0), (x0 - 0.1, y, roof(x0) + 0.05), (x1 + 0.1, y, roof(x1) + 0.05), (x1, y, roof(x1))], 0.014, "steel", 5)
        patch_on([(T(0.55), s["sill"] + 0.13, s["sill"] + 0.17), (T(0), s["sill"] + 0.13, s["sill"] + 0.17)], "steel", 0.012, 1)
    return out.mesh(name)


# ---------------------------------------------------------------- 70cc-style motorbike
def bike(near):
    out = Shape()
    n, wb, R = (13 if near else 9), 0.6, 0.285
    one = dict(mirror=False)

    def ring(x, rad, y, count=n):
        return [Vector((x + rad * math.cos(math.tau * k / count), y, R + rad * math.sin(math.tau * k / count))) for k in range(count + 1)]
    for x in (wb, -wb):
        tyre = lambda c, x=x: Vector((x, 0, R)) + (Vector((c.x - x, 0, c.z - R)).normalized() * (R - 0.03))
        if near:
            out.grid([ring(x, R - 0.045, 0.022), ring(x, R - 0.014, 0.03), ring(x, R, 0), ring(x, R - 0.014, -0.03), ring(x, R - 0.045, -0.022)], "rubber", tyre, **one)
            out.grid([ring(x, R - 0.045, 0.022), ring(x, R - 0.06, 0), ring(x, R - 0.045, -0.022)], "chrome", tyre, **one)
            for k in range(9):
                a = Vector((math.cos(math.pi * k / 9), 0, math.sin(math.pi * k / 9)))
                b = Vector((-a.z, 0, a.x)) * 0.0028
                p = [a * (R - 0.055) + b, a * (R - 0.055) - b, -a * (R - 0.055) - b, -a * (R - 0.055) + b]
                out.put([Vector((x, 0.012, R)) + q for q in p], [(0, 1, 2, 3)], "chrome", (x, 0, R))
            out.tube([(x, -0.055, R), (x, 0.055, R)], 0.05, "steel", 6, caps=True, **one)
        else:
            for y in (0.02,):
                out.grid([ring(x, R, y), ring(x, R - 0.06, y)], "rubber", (x, -1, R))
            out.grid([ring(x, R, 0.02), ring(x, R, -0.02)], "rubber", (x, 0, R), **one)
    head, yoke = Vector((0.36, 0, 0.8)), Vector((0.335, 0, 0.88))

    def loft(sections, mat, m=8):
        """Rounded solid from (x, z centre, half width, half height) sections."""
        rows = [[Vector((x, w * math.copysign(abs(math.cos(math.tau * k / m)) ** 0.75, math.cos(math.tau * k / m)), z + h * math.copysign(abs(math.sin(math.tau * k / m)) ** 0.8, math.sin(math.tau * k / m)))) for k in range(m + 1)] for x, z, w, h in sections]
        out.grid(rows, mat, lambda c: Vector((c.x, 0, min(sections, key=lambda q: abs(q[0] - c.x))[1])), **one)
        for row, o in ((rows[0], sections[1]), (rows[-1], sections[-2])):
            out.put(row[:-1], [tuple(range(m))], mat, (o[0], 0, o[1]), **one)

    def guard(x, a0, a1, r, w, mat, steps):
        rows = []
        for i in range(steps + 1):
            a = math.radians(mix(a0, a1, i / steps))
            rows.append([Vector((x + (r - d) * math.cos(a), y, R + (r - d) * math.sin(a))) for y, d in ((-w, 0.03), (-w * 0.6, 0), (w * 0.6, 0), (w, 0.03))])
        out.grid(rows, mat, (x, 0, R), **one)
    if not near:
        loft([(0.32, 0.8, 0.05, 0.05), (0.18, 0.79, 0.12, 0.09), (-0.05, 0.75, 0.08, 0.06)], "paint", 6)
        loft([(0.0, 0.775, 0.09, 0.035), (-0.3, 0.785, 0.115, 0.045), (-0.66, 0.815, 0.1, 0.035)], "seat", 5)
        loft([(0.2, 0.36, 0.09, 0.1), (-0.16, 0.33, 0.1, 0.11)], "steel", 5)
        out.box((0.3, 0.2, 0.16), (-0.2, 0, 0.62), "paint", **one)
        guard(wb, 22, 160, R + 0.035, 0.05, "chrome", 3)
        guard(-wb, 28, 178, R + 0.04, 0.06, "chrome", 3)
        out.tube([(wb, 0.075, R), (0.335, 0.075, 0.95)], 0.022, "chrome", 3)
        out.tube([(-wb, 0.1, R), (-0.46, 0.1, 0.7)], 0.024, "chrome", 3)
        out.tube([(0.33, 0, 0.95), (0.27, 0.22, 1.02), (0.19, 0.37, 0.995)], 0.016, "black", 3)
        out.tube([(-0.5, 0.115, 0.79), (-0.86, 0.1, 0.84)], 0.012, "chrome", 3)
        out.tube([(0.36, 0, 0.87), (0.49, 0, 0.87)], [0.05, 0.088], "paint", 6, **one)
        out.put([(0.49, 0.088 * math.cos(math.tau * k / 6), 0.87 + 0.088 * math.sin(math.tau * k / 6)) for k in range(6)], [tuple(range(6))], "lens", (0.3, 0, 0.87), **one)
        out.tube([(0.2, -0.1, 0.3), (0.1, -0.12, 0.2), (-0.3, -0.135, 0.24), (-0.86, -0.14, 0.33)], [0.016, 0.016, 0.03, 0.042], "chrome", 4, **one)
        out.put([(-0.35, 0.062, 0.74), (-0.86, 0.05, 0.7), (-0.8, 0.062, 0.6), (-0.45, 0.062, 0.6)], [(0, 1, 2, 3)], "paint", (-0.6, 0, 0.65))
        out.box((0.05, 0.1, 0.07), (-0.875, 0, 0.7), "red", **one)
        out.put([(0.285, 0.26, 1.16), (0.285, 0.36, 1.16), (0.285, 0.36, 1.22), (0.285, 0.26, 1.22)], [(0, 1, 2, 3)], "glass", (1, 0.3, 1.19))
        out.put([(0.29, 0.26, 1.16), (0.29, 0.36, 1.16), (0.29, 0.36, 1.22), (0.29, 0.26, 1.22)], [(0, 1, 2, 3)], "black", (-1, 0.3, 1.19))
        out.put([(-0.905, 0, 0.5), (-0.905, 0.095, 0.5), (-0.89, 0.095, 0.63), (-0.89, 0, 0.63)], [(0, 1, 2, 3)], "plate", (-0.5, 0, 0.56))
    else:
        # Fork, shocks, frame, swing arm.
        for y in (0.075,):
            out.tube([(wb, y, R), (0.45, y, 0.62)], 0.022, "steel", 5)
            out.tube([(0.45, y, 0.62), (0.335, y, 0.93)], 0.015, "chrome", 5)
            out.tube([(-wb, y + 0.03, R + 0.02), (-0.52, y + 0.03, 0.5), (-0.46, y + 0.03, 0.68)], [0.018, 0.026, 0.018], "chrome", 5)
            out.tube([(-wb, y, R), (-0.08, y - 0.01, 0.33)], 0.014, "black", 4)
            out.tube([(0.1, y - 0.02, 0.62), (-0.3, y, 0.66), (-0.78, y, 0.74)], 0.013, "black", 4)
        out.tube([head, (0.12, 0, 0.62), (-0.08, 0, 0.3)], 0.02, "black", 5, **one)
        out.tube([head, (0.28, 0, 0.5), (0.2, 0, 0.3)], 0.016, "black", 5, **one)
        # Flat single: crank case and a forward-leaning finned barrel.
        case = [(-0.14, 0.24), (0.02, 0.2), (0.13, 0.25), (0.15, 0.36), (0.05, 0.44), (-0.1, 0.43), (-0.17, 0.34)]
        out.put([(x, y, z) for y in (0.1, -0.1) for x, z in case], [tuple(range(7)), tuple(range(7, 14)), *((i, (i + 1) % 7, 7 + (i + 1) % 7, 7 + i) for i in range(7))], "steel", (0, 0, 0.33), **one)
        disc = [(0.055 * math.cos(math.tau * k / 8) - 0.02, 0.115, 0.055 * math.sin(math.tau * k / 8) + 0.33) for k in range(8)]
        out.put(disc, [tuple(range(8))], "chrome", (0, 0, 0.33))
        lean = Matrix.Translation((0.1, 0, 0.38)) @ Matrix.Rotation(math.radians(62), 4, "Y")
        for i in range(3):
            out.box((0.125, 0.135, 0.018), (0, 0, 0.055 + i * 0.05), "steel", lean, **one)
        out.box((0.1, 0.11, 0.06), (0, 0, 0.2), "steel", lean, **one)
        # Tank, seat, side panels, guards.
        loft([(0.335, 0.8, 0.035, 0.03), (0.28, 0.8, 0.095, 0.075), (0.16, 0.795, 0.12, 0.09), (0.02, 0.77, 0.1, 0.075), (-0.07, 0.745, 0.06, 0.045)], "paint", 8)
        out.tube([(0.17, 0, 0.87), (0.17, 0, 0.9)], 0.028, "chrome", 6, caps=True, **one)
        out.put([(0.27, 0.107, 0.79), (0.07, 0.117, 0.765), (0.07, 0.12, 0.8), (0.26, 0.112, 0.825)], [(0, 1, 2, 3)], "chrome", (0.17, 0, 0.79))
        loft([(0.03, 0.78, 0.07, 0.03), (-0.1, 0.785, 0.105, 0.045), (-0.3, 0.785, 0.115, 0.045), (-0.52, 0.805, 0.115, 0.045), (-0.66, 0.815, 0.1, 0.035)], "seat", 8)
        for q in (1,):
            panel = [(-0.02, 0.68), (-0.3, 0.7), (-0.36, 0.62), (-0.24, 0.5), (-0.06, 0.52)]
            out.put([(x, 0.088, z) for x, z in panel] + [(x * 0.97 - 0.005, 0.105, mix(z, 0.6, 0.12)) for x, z in panel], [(5, 6, 7, 8, 9), *((i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5))], "paint", (-0.2, 0.06, 0.6))
        guard(wb, 22, 168, R + 0.035, 0.05, "chrome", 5)
        guard(-wb, 28, 178, R + 0.04, 0.062, "chrome", 5)
        out.put([(-0.35, 0.062, 0.72), (-0.72, 0.062, 0.73), (-0.86, 0.05, 0.66), (-0.8, 0.062, 0.6), (-0.45, 0.062, 0.6)], [(0, 1, 2, 3, 4)], "paint", (-0.6, 0, 0.65))
        # Bars, grips, mirrors, dials.
        out.tube([(0.33, 0, 0.95), (0.32, 0.12, 0.96), (0.27, 0.22, 1.02), (0.2, 0.34, 1.0)], 0.011, "chrome", 4)
        out.tube([(0.235, 0.27, 1.01), (0.19, 0.37, 0.995)], 0.018, "rubber", 5)
        out.tube([(0.265, 0.22, 1.02), (0.29, 0.29, 1.17)], 0.005, "black", 3)
        c = Vector((0.285, 0.31, 1.19))
        oval = [c + Vector((0, 0.055 * math.cos(math.tau * k / 8), 0.036 * math.sin(math.tau * k / 8))) for k in range(8)]
        out.put(oval, [tuple(range(8))], "glass", c + Vector((0.1, 0, 0)))
        out.put([p + Vector((0.014, 0, 0)) for p in oval], [tuple(range(8))], "black", c - Vector((0.1, 0, 0)))
        out.box((0.06, 0.13, 0.04), (0.35, 0, 0.985), "black", **one)
        # Round lamp in a painted shell, tail lamp, indicators.
        out.tube([(0.36, 0, 0.87), (0.4, 0, 0.87), (0.485, 0, 0.87)], [0.035, 0.078, 0.088], "paint", 9, **one)
        out.tube([(0.485, 0, 0.87), (0.5, 0, 0.87)], [0.09, 0.08], "chrome", 9, **one)
        lamp = [(0.5 + 0.0, 0.08 * math.cos(math.tau * k / 9), 0.87 + 0.08 * math.sin(math.tau * k / 9)) for k in range(9)]
        out.put(lamp + [(0.515, 0, 0.87)], [(k, (k + 1) % 9, 9) for k in range(9)], "lens", (0.3, 0, 0.87), **one)
        out.box((0.05, 0.1, 0.07), (-0.875, 0, 0.7), "red", **one)
        for x, z, y in ((0.4, 0.8, 0.13), (-0.82, 0.68, 0.12)):
            out.box((0.045, 0.05, 0.035), (x, y, z), "amber")
        out.put([(-0.905, 0, 0.5), (-0.905, 0.095, 0.5), (-0.89, 0.095, 0.63), (-0.89, 0, 0.63)], [(0, 1, 2, 3)], "plate", (-0.5, 0, 0.56))
        out.put([(-0.908, 0, 0.55), (-0.908, 0.065, 0.55), (-0.903, 0.065, 0.585), (-0.903, 0, 0.585)], [(0, 1, 2, 3)], "ink", (-0.5, 0, 0.56))
        # Rack behind the seat.
        out.tube([(-0.5, 0.115, 0.79), (-0.66, 0.12, 0.83), (-0.86, 0.1, 0.84), (-0.88, 0, 0.84)], 0.009, "chrome", 4)
        for x in (-0.73, -0.8):
            out.tube([(x, -0.11, 0.838), (x, 0.11, 0.838)], 0.006, "chrome", 3, **one)
        # Exhaust on the right, chain case on the left, pegs, side stand.
        out.tube([(0.24, -0.04, 0.36), (0.27, -0.09, 0.27), (0.15, -0.12, 0.2), (-0.15, -0.13, 0.215), (-0.3, -0.135, 0.24)], 0.016, "chrome", 5, **one)
        out.tube([(-0.28, -0.135, 0.235), (-0.36, -0.138, 0.255), (-0.84, -0.14, 0.33), (-0.88, -0.14, 0.337)], [0.018, 0.038, 0.042, 0.03], "chrome", 8, caps=True, **one)
        out.box((0.5, 0.02, 0.075), (-0.36, 0.085, 0.315), "paint", **one)
        out.tube([(-0.02, -0.2, 0.24), (-0.02, 0.2, 0.24)], 0.014, "rubber", 5, caps=True, **one)
        out.tube([(-0.05, 0.08, 0.23), (-0.02, 0.2, 0.025)], 0.01, "steel", 4, **one)
    ob = out.mesh("bike" if near else "bike_far", 48 if near else 35)
    # Parked: resting on the side stand, bars turned by the rider's side.
    ob.data.transform(Matrix.Rotation(math.radians(-7.5), 4, "X"))
    return ob


bpy.ops.wm.read_factory_settings(use_empty=True)
made = [car(k, near) for k in CARS for near in (True, False)] + [bike(True), bike(False)]
if SHOT:
    scene = bpy.context.scene
    m = bpy.data.materials.new("preview")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = next(x for x in nodes if x.type == "BSDF_PRINCIPLED")
    col = nodes.new("ShaderNodeVertexColor")
    col.layer_name = "Color"
    uv, sep = nodes.new("ShaderNodeUVMap"), nodes.new("ShaderNodeSeparateXYZ")
    uv.uv_map = "pbr"
    links.new(col.outputs[0], bsdf.inputs["Base Color"])
    links.new(uv.outputs[0], sep.inputs[0])
    links.new(sep.outputs[0], bsdf.inputs["Roughness"])
    links.new(sep.outputs[1], bsdf.inputs["Metallic"])
    only = os.environ.get("ONLY", "")
    x = 0
    for ob in made:
        ob.data.materials.append(m)
        if only and not ob.name.startswith(only):
            ob.hide_render = True
            continue
        ob.location = (0, x, 0)
        x -= 2.3
    me = bpy.data.meshes.new("floor")
    me.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)])
    scene.collection.objects.link(bpy.data.objects.new("floor", me))
    cx, cy, cz, tx, ty, tz = (float(v) for v in os.environ.get("CAM", "7,5,2.6,0,-2,0.6").split(","))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera, cam.location, cam.data.lens = cam, (cx, cy, cz), 35
    cam.rotation_euler = (Vector((tx, ty, tz)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 3.5, 0.02, (0.7, 0.3, 0.9)
    scene.collection.objects.link(sun)
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    wn, wl = scene.world.node_tree.nodes, scene.world.node_tree.links
    # A horizon in the reflections shows how the surfaces curve.
    co, sx, ramp = wn.new("ShaderNodeTexCoord"), wn.new("ShaderNodeSeparateXYZ"), wn.new("ShaderNodeValToRGB")
    wl.new(co.outputs["Generated"], sx.inputs[0])
    wl.new(sx.outputs[2], ramp.inputs[0])
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[0].position = (0.1, 0.09, 0.07, 1), 0.0
    ramp.color_ramp.elements[1].color, ramp.color_ramp.elements[1].position = (0.75, 0.85, 1, 1), 0.06
    wl.new(ramp.outputs[0], wn["Background"].inputs[0])
    scene.render.resolution_x, scene.render.resolution_y = 1400, 700
    scene.render.filepath = SHOT
    bpy.ops.render.render(write_still=True)
else:
    path = ROOT / "public/world/vehicles.glb"
    m = bpy.data.materials.new("vehicle")
    for ob in made:
        ob.data.materials.append(m)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True, export_tangents=False,
                              export_vertex_color="ACTIVE", export_draco_mesh_compression_enable=True,
                              export_draco_position_quantization=14, export_draco_color_quantization=12)
    print("RESULT vehicles bytes", path.stat().st_size)
