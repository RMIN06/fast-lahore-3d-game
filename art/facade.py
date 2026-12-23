"""Walls, windows, portals, domes and roofs shared by the six block builders.

Everything is made of single outward faces (nothing nobody can see) and lands in
few materials, because each material of a block is one draw call:
  block_brick  campus brick, vertex colour = baked shade in recesses
  paint        every plain coloured part, colour in the vertices
  pattern      tiles, lattices and blinds drawn by the shader (src/realism/facade-materials.ts);
               vertex colour = (pattern id / 16, shade, variant), UV in metres
  door         door leaves, vertex colour = (width / 4, height / 4, 0 glass or 1 wood)
  glass, glass_lit, window, marble, dome_stone
Local axes of a Wall: x along it, y into the building (so -y faces the viewer), z up.
"""
import pathlib, random, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from kit import *

OUTER, STEP, PANEL = -0.30, -0.15, 0.0   # wall plane, step of the recess, recess panel
BAND_H = 0.2
HEADER = 2.9 / 22                          # half a brick: height of a course of bricks standing up
UVTILE = {"block_brick": (2.9, 3.6), "marble": (1.5, 1.5)}  # metres per texture, along and up
BAND, AQUA, MOSAIC, STAR, CHECK, COBALT, LATTICE, STEEL, JALI, SOLAR, BLIND, TURQ = range(12)
B = "block_brick"


def lin(code):
    c = [int(code[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


PAINT = {k: lin(v) for k, v in {
    "white": "eceae3", "trim": "f3f1ea", "cream": "e9dfcd", "panel": "c6cbbf", "dark": "1d1b1a", "steel": "a9adb0", "grey": "7f8386",
    "navy": "1a1a70", "yellow": "e6c61c", "pipe": "8a4033", "pvc": "c9c8c2", "rail": "5b251c", "roof": "b7ada0", "concrete": "a9a49a",
    "sand": "b5654e", "tank": "e2e5e6", "tankblue": "2c5a94", "inlay": "2c3338", "coping": "8e5a48", "frame": "2a2522"}.items()}


def tint(name, k=1.0):
    return tuple(c * k for c in PAINT[name])


# ---------------------------------------------------------------- mesh store
STORE = {}
RNG = random.Random(7)


def newell(p):
    n = Vector((0, 0, 0))
    for a, b in zip(p, p[1:] + p[:1]):
        n += Vector(((a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])))
    return n


class Store:
    def __init__(self):
        self.index, self.verts, self.faces, self.uvs, self.cols, self.smooth = {}, [], [], [], [], []

    def vert(self, p, group):
        key = (round(p[0], 4), round(p[1], 4), round(p[2], 4), group)
        i = self.index.get(key)
        if i is None:
            i = self.index[key] = len(self.verts)
            self.verts.append(key[:3])
        return i


def put(mat, m, pts, n=None, col=1.0, uv=None, header=None, smooth=0):
    """One polygon. n = side it must face (local). col = shade, colour, or one of those per corner.
    header = local height where a course of upright bricks starts (turns the brick texture)."""
    pts = [tuple(p) for p in pts]
    per = isinstance(col, list)
    cols = [c if isinstance(c, tuple) else (c, c, c) for c in (col if per else [col] * len(pts))]
    normal = newell(pts)
    if n is not None and normal.dot(Vector(n)) < 0:
        pts.reverse(); cols.reverse(); normal = -normal
        if uv:
            uv = uv[::-1]
    if uv is None:
        t, h = UVTILE.get(mat, (1.0, 1.0))
        ax, ay, az = (abs(v) for v in normal.normalized()) if normal.length > 1e-12 else (0, 1, 0)
        k = (0, 1) if az > 0.7 else (0, 2) if ay >= ax else (1, 2)
        uv = [(p[k[0]] / t, p[k[1]] / h) for p in pts]
        if header is not None:
            uv = [((p[k[1]] - header) / t, p[k[0]] / h) for p in pts]
    s = STORE.setdefault(mat, Store())
    ids = [s.vert(m @ Vector(p), smooth) for p in pts]
    clean = [i for i in range(len(ids)) if ids[i] != ids[i - 1]]
    if len({ids[i] for i in clean}) < 3:
        return
    s.faces.append([ids[i] for i in clean])
    s.uvs += [uv[i] for i in clean]
    s.cols += [cols[i] for i in clean]
    s.smooth.append(bool(smooth))


GROUP = [0]


def smooth_group():
    GROUP[0] += 1
    return GROUP[0]


def tris():
    return sum(len(f) - 2 for s in STORE.values() for f in s.faces)


def export(part, manifest=None):
    """Write public/world/<part>.glb (one mesh per material) and its .json unless manifest is None."""
    for ob in list(scene.objects):
        bpy.data.objects.remove(ob)
    for mat, s in STORE.items():
        me = bpy.data.meshes.new(mat)
        me.from_pydata(s.verts, [], s.faces)
        me.uv_layers.new(name="UVMap").data.foreach_set("uv", [c for uv in s.uvs for c in uv])
        if mat in ("block_brick", "paint", "pattern", "door"):
            layer = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
            layer.data.foreach_set("color", [c for col in s.cols for c in (*col, 1.0)])
            me.color_attributes.active_color = layer
        me.polygons.foreach_set("use_smooth", s.smooth)
        me.update()
        ob = bpy.data.objects.new(mat, me)
        me.materials.append(material(mat))
        scene.collection.objects.link(ob)
    n = tris()
    OUT.mkdir(parents=True, exist_ok=True)
    if manifest is not None:
        data = {"part": part, "lawns": [], "plants": [], "pools": [], "lamps": [], "solids": [], "walk": [], **manifest}
        (OUT / f"{part}.json").write_text(json.dumps(data, separators=(",", ":"), default=list), encoding="utf-8")
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{part}.glb"), export_format="GLB", export_yup=True, export_materials="EXPORT",
                              export_tangents=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                              export_draco_position_quantization=16, export_draco_texcoord_quantization=14)
    print("RESULT", part, "triangles", n, "materials", len(STORE), "bytes", (OUT / f"{part}.glb").stat().st_size)
    STORE.clear()


# ---------------------------------------------------------------- walls
class Wall:
    def __init__(self, m, length, t0=0.0, t1=0.0):
        self.m, self.L, self.t0, self.t1 = m, length, t0, t1

    def at(self, x=0, y=0, z=0, turn=0.0):
        return Wall(self.m @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z"), self.L)

    def world(self, x, y, z=0):
        """Campus (x, z) of a local point."""
        p = self.m @ Vector((x, y, z))
        return p.x, -p.y

    def quad(self, mat, pts, n, col=1.0, uv=None, header=None):
        put(mat, self.m, pts, n, col, uv, header)

    def front(self, mat, x0, x1, z0, z1, y, col=1.0, header=None, back=False):
        """col may be [bottom, top]."""
        if x1 - x0 > 1e-3 and z1 - z0 > 1e-3:
            c = [col[0], col[0], col[1], col[1]] if isinstance(col, list) else col
            put(mat, self.m, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], (0, 1 if back else -1, 0), c, None, header)

    def side(self, mat, x, y0, y1, z0, z1, d, col=1.0, header=None):
        if y1 - y0 > 1e-3 and z1 - z0 > 1e-3:
            c = [col[0], col[0], col[1], col[1]] if isinstance(col, list) else col
            put(mat, self.m, [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)], (d, 0, 0), c, None, header)

    def flat(self, mat, x0, x1, y0, y1, z, d=1, col=1.0):
        put(mat, self.m, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (0, 0, d), col)

    def box(self, mat, x0, x1, y0, y1, z0, z1, col=1.0, skip="", header=None):
        """Faces F front, K back, L left, R right, T top, B bottom."""
        if "F" not in skip: self.front(mat, x0, x1, z0, z1, y0, col, header)
        if "K" not in skip: self.front(mat, x0, x1, z0, z1, y1, col, header, back=True)
        if "L" not in skip: self.side(mat, x0, y0, y1, z0, z1, -1, col, header)
        if "R" not in skip: self.side(mat, x1, y0, y1, z0, z1, 1, col, header)
        flat = col[1] if isinstance(col, list) else col
        if "T" not in skip: self.flat(mat, x0, x1, y0, y1, z1, 1, flat)
        if "B" not in skip: self.flat(mat, x0, x1, y0, y1, z0, -1, flat)

    # -------- patterns
    def tiles(self, kind, x0, x1, z0, z1, y, ao=1.0, var=0.0, origin=None):
        if x1 - x0 < 1e-3 or z1 - z0 < 1e-3:
            return
        ox, oz = origin or (x0, z0)
        put("pattern", self.m, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], (0, -1, 0), (kind / 16, ao, var),
            [(x0 - ox, z0 - oz), (x1 - ox, z0 - oz), (x1 - ox, z1 - oz), (x0 - ox, z1 - oz)])

    def tiles_side(self, kind, x, y0, y1, z0, z1, d, ao=1.0, var=0.0):
        put("pattern", self.m, [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)], (d, 0, 0), (kind / 16, ao, var),
            [(y0, z0 - z0), (y1, 0), (y1, z1 - z0), (y0, z1 - z0)])

    def tile_poly(self, kind, pts, y, ao=1.0, var=0.0, origin=(0, 0)):
        put("pattern", self.m, [(x, y, z) for x, z in pts], (0, -1, 0), (kind / 16, ao, var), [(x - origin[0], z - origin[1]) for x, z in pts])

    def band(self, x0, x1, z, y):
        self.tiles(BAND, x0, x1, z - BAND_H / 2, z + BAND_H / 2, y - 0.012, origin=(math.floor(x0 / 0.2) * 0.2, z - BAND_H / 2))

    def band_side(self, x, y0, y1, z, d):
        self.tiles_side(BAND, x + d * 0.012, y0 - 0.012, y1, z - BAND_H / 2, z + BAND_H / 2, d)

    # -------- full-length strips that meet the neighbour walls at the corners
    def full(self, z0, z1, off=0.30, mat=B, col=1.0, header=None):
        self.front(mat, -off * self.t0, self.L + off * self.t1, z0, z1, -off, col, header)

    def ledge(self, z0, z1, off, mat=B, col=1.0, inner=0.30, header=True, under=0.6, top=True):
        x0, x1 = -off * self.t0, self.L + off * self.t1
        self.front(mat, x0, x1, z0, z1, -off, col, z0 if header else None)
        a0, a1 = -inner * self.t0, self.L + inner * self.t1
        k = under if not isinstance(col, tuple) else tuple(c * under for c in col)
        put(mat, self.m, [(x0, -off, z0), (x1, -off, z0), (a1, -inner, z0), (a0, -inner, z0)], (0, 0, -1), k)
        if top:
            put(mat, self.m, [(x0, -off, z1), (x1, -off, z1), (a1, -inner, z1), (a0, -inner, z1)], (0, 0, 1), col)


def wall_matrix(p0, p1):
    a, b = Vector((p0[0], -p0[1], 0)), Vector((p1[0], -p1[1], 0))
    d = (b - a).normalized()
    return Matrix.Translation(a) @ Matrix(((d.x, -d.y, 0, 0), (d.y, d.x, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))), (b - a).length


# ---------------------------------------------------------------- arches
def arc(cx, zs, r, rise, n=5, kink=0.28):
    """Mughal pointed arch from the right springing over the top to the left one."""
    out = []
    for i in range(2 * n + 1):
        t = math.cos(math.pi * i / (2 * n))
        s = abs(t)
        out.append((cx + r * t, zs + rise * ((1 - kink) * max(0.0, 1 - s ** 2.3) ** 0.52 + kink * (1 - s))))
    return out


def grow(pts, d):
    """Offset an arch line outwards (inwards when d is negative)."""
    out = []
    for i, p in enumerate(pts):
        ns = []
        for a, b in ((i - 1, i), (i, i + 1)):
            if a >= 0 and b < len(pts):
                v = Vector((pts[b][0] - pts[a][0], pts[b][1] - pts[a][1]))
                if v.length > 1e-9:
                    ns.append(Vector((v.y, -v.x)).normalized())
        if i in (0, len(pts) - 1):
            n = Vector((1 if i == 0 else -1, 0))
        else:
            n = (ns[0] + ns[-1]).normalized()
            n = n / max(0.6, n.dot(ns[0]))
        out.append((p[0] + n.x * d, p[1] + n.y * d))
    return out


def spandrel(w, mat, x0, x1, z1, pts, y, shade=None, kind=None, back=False):
    """Fill between an arch line and the rectangle around its head."""
    zs, n, cx = pts[0][1], len(pts) // 2, (pts[0][0] + pts[-1][0]) / 2
    shade = shade or (lambda x, z: 1.0)
    for half, corner, foot in ((pts[: n + 1], (x1, z1), (x1, zs)), (pts[n:][::-1], (x0, z1), (x0, zs))):
        fan = [(foot, half[0]), *zip(half, half[1:]), (half[-1], (cx, z1))]
        for a, b in fan:
            tri = [corner, a, b]
            if kind is not None:
                w.tile_poly(kind, tri, y, origin=(cx, 0))
            else:
                put(mat, w.m, [(x, y, z) for x, z in tri], (0, 1 if back else -1, 0), [shade(x, z) for x, z in tri])


def reveal(w, mat, pts, y0, y1, col=0.62):
    """Inner side of an arch between two depths."""
    cx, zs = (pts[0][0] + pts[-1][0]) / 2, pts[0][1]
    run = 0.0
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b)
        t = UVTILE.get(mat, (1.0, 1.0))[1]
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        put(mat, w.m, [(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], (cx - mid[0], 0, zs - 0.3 - mid[1]), col,
            [(y0 / t, run / t), (y0 / t, (run + L) / t), (y1 / t, (run + L) / t), (y1 / t, run / t)])
        run += L


def strip(w, mat, inner, outer, y, col=1.0, kind=None):
    """Flat ring between two arch lines; bricks (or tiles) follow the curve."""
    run, (t0, t) = 0.0, UVTILE.get(mat, (1.0, 1.0))
    thick = math.dist(inner[0], outer[0])
    for i in range(len(inner) - 1):
        a, b, c, d = inner[i], inner[i + 1], outer[i + 1], outer[i]
        L = math.dist(d, c)
        uv = [(0, run / t), (0, (run + L) / t), (thick / t0, (run + L) / t), (thick / t0, run / t)]
        if kind is not None:
            uv = [(v, u) for u, v in uv]
            put("pattern", w.m, [(p[0], y, p[1]) for p in (a, b, c, d)], (0, -1, 0), (kind / 16, 1, 0), uv)
        else:
            put(mat, w.m, [(p[0], y, p[1]) for p in (a, b, c, d)], (0, -1, 0), col, uv)
        run += L


def inside(pts, x):
    """Height of an arch line above local x."""
    for a, b in zip(pts, pts[1:]):
        if b[0] <= x <= a[0]:
            return a[1] + (b[1] - a[1]) * (a[0] - x) / max(1e-9, a[0] - b[0])
    return pts[0][1]


def tracery(w, mat, pts, xs, y, t, col=1.0):
    """Every upright bar splits at the springing and runs on both ways parallel to the arch."""
    n = len(pts) // 2
    cx = (pts[0][0] + pts[-1][0]) / 2
    left = [(p[0] - pts[-1][0], p[1]) for p in pts[n:][::-1]]          # from the springing up to the point
    for x0 in xs:
        for s in (-1, 1):
            line = []
            for dx, z in left:
                x = cx + x0 + s * dx
                if abs(x - cx) > pts[0][0] - cx or z > inside(pts, x) - 0.01:
                    if line:  # stop exactly on the arch
                        lo, hi, q = 0.0, 1.0, line[-1]
                        for _ in range(12):
                            k = (lo + hi) / 2
                            px, pz = q[0] + (x - q[0]) * k, q[1] + (z - q[1]) * k
                            lo, hi = (k, hi) if abs(px - cx) < pts[0][0] - cx and pz < inside(pts, px) else (lo, k)
                        line.append((q[0] + (x - q[0]) * lo, q[1] + (z - q[1]) * lo))
                    break
                line.append((x, z))
            for a, b in zip(line, line[1:]):
                d = Vector((b[0] - a[0], b[1] - a[1]))
                if d.length > 1e-4:
                    d = d.normalized() * t
                    put(mat, w.m, [(a[0] - d.y, y, a[1] + d.x), (a[0] + d.y, y, a[1] - d.x), (b[0] + d.y, y, b[1] - d.x), (b[0] - d.y, y, b[1] + d.x)], (0, -1, 0), col)


# ---------------------------------------------------------------- windows
def pane(w, pts, y, lit=0.3, mat="glass"):
    put("glass_lit" if RNG.random() < lit else mat, w.m, [(x, y, z) for x, z in pts], (0, -1, 0))


def rect_window(w, cx, sill, W, head, y, blinds=0.4):
    """Glass (some with blinds) in a brown aluminium frame."""
    x0, x1, mid = cx - W / 2, cx + W / 2, sill + (head - sill) * 0.7
    if RNG.random() < blinds:
        w.tiles(BLIND, x0, x1, sill, mid, y, var=RNG.choice((0.0, 0.0, 0.5, 1.0)))
        pane(w, rect(cx, mid, W, head - mid), y)
    else:
        pane(w, rect(cx, sill, W, head - sill), y)
    f = y - 0.03
    for a, b in ((x0, x0 + 0.05), (cx - 0.03, cx + 0.03), (x1 - 0.05, x1)):
        w.front("window", a, b, sill, head, f)
    for a, b in ((sill, sill + 0.05), (mid - 0.03, mid + 0.03), (head - 0.05, head)):
        w.front("window", x0 + 0.05, x1 - 0.05, a, b, f + 0.004)


def arch_window(w, pts, sill, y, blinds=0.35, bars=True):
    r, cx, zs = (pts[0][0] - pts[-1][0]) / 2, (pts[0][0] + pts[-1][0]) / 2, pts[0][1]
    if RNG.random() < blinds:
        w.tiles(BLIND, cx - r, cx + r, sill, zs, y, var=RNG.choice((0.5, 0.5, 1.0, 0.0)))
        pane(w, pts, y)
    else:
        pane(w, [(cx - r, sill), (cx + r, sill), *pts], y)
    f = y - 0.03
    strip(w, "window", grow(pts, -0.05), pts, f)
    for a, b in ((cx - r, cx - r + 0.05), (cx - 0.03, cx + 0.03), (cx + r - 0.05, cx + r)):
        w.front("window", a, b, sill, zs, f)
    w.front("window", cx - r, cx + r, sill, sill + 0.05, f + 0.004)
    w.front("window", cx - r + 0.05, cx + r - 0.05, zs - 0.03, zs + 0.03, f + 0.004)
    if bars:
        tracery(w, "window", pts, [0.0], f, 0.018)


def sill_course(w, cx, W, z, y0, y1):
    a, b = cx - W / 2 - 0.05, cx + W / 2 + 0.05
    w.box(B, a, b, y0, y1, z - 0.08, z, 0.95, skip="KB")


# ---------------------------------------------------------------- repeating bays
def register(w, xs, n, pitch, reg, bands, lit=0.3, low_arch=False):
    """One row of recessed bays from z0 to z1 between xs and xs + n * pitch."""
    z0, z1 = reg["z"]
    hw, s1 = reg["recess"] / 2, 0.10
    zi = z1 - HEADER
    bands = [z for z in bands if z0 < z < z1]
    deep = 0.16 if reg.get("group") else 0.0
    yp = PANEL + deep
    prev = xs
    for i in range(n + 1):
        cx = xs + (i + 0.5) * pitch
        xa = xs + n * pitch if i == n else cx - hw
        w.front(B, prev, xa, z0, z1, OUTER)
        for z in bands:
            w.band(prev, xa, z, OUTER)
        if i == n:
            break
        prev = cx + hw
        a, b = cx - hw, cx + hw
        for s, x in ((1, a), (-1, b)):            # double-stepped sides
            w.side(B, x, OUTER, STEP, z0, z1, s, [0.86, 0.66])
            x2 = x + s * s1
            w.front(B, min(x, x2), max(x, x2), z0, z1, STEP, [0.95, 0.74])
            w.side(B, x2, STEP, yp, z0, zi, s, [0.78, 0.56])
            for z in bands:
                w.band_side(x, OUTER, STEP, z, s)
                w.band(min(x, x2), max(x, x2), z, STEP)
                w.band_side(x2, STEP, yp, z, s)
        a2, b2 = a + s1, b - s1
        w.front(B, a2, b2, zi, z1, STEP, 0.72, header=zi)
        w.flat(B, a, b, OUTER, STEP, z1, -1, 0.42)
        w.flat(B, a2, b2, STEP, yp, zi, -1, 0.38)
        bay_panel(w, a2, b2, z0, zi, yp, reg["rows"], cx, bands, lit, low_arch)


def bay_panel(w, a, b, z0, z1, y, rows, cx, bands, lit, low_arch):
    base = 0.88
    top = lambda z: base if z < z1 - 0.9 else base - 0.34 * (z - z1 + 0.9) / 0.9
    prev = z0
    for r in rows:
        W, sill, head = r["w"], r["sill"], r["head"]
        x0, x1, g = cx - W / 2, cx + W / 2, y + 0.17
        kind = "arch" if low_arch and r["kind"] == "rect" else r["kind"]
        if kind == "jali":  # steel lattice behind, small pointed window in front of it
            w.tiles(STEEL, a, b, z0, z1, y, ao=0.8)
            pts = arc(cx, head, W / 2, r["rise"], 4)
            arch_window(w, pts, sill, y - 0.04, 0.0, bars=False)
            for z in bands:
                w.band(a, x0, z, y - 0.03); w.band(x1, b, z, y - 0.03)
            return
        w.front(B, a, b, prev, sill, y, [top(prev), top(sill)])
        if kind == "rect":
            w.front(B, a, x0, sill, head, y, base); w.front(B, x1, b, sill, head, y, base)
            w.side(B, x0, y, g, sill, head, 1, 0.6); w.side(B, x1, y, g, sill, head, -1, 0.6)
            w.flat(B, x0, x1, y, g, head, -1, 0.4)
            w.front(B, a, b, head, head + HEADER, y - 0.012, 0.9, header=head)
            rect_window(w, cx, sill, W, head, g)
            prev = head
        else:
            rise = r.get("rise", W * 0.55)
            zs = head if r["kind"] == "arch" else head - rise
            pts = arc(cx, zs, W / 2, rise, 5)
            cap = zs + rise + 0.02
            w.front(B, a, x0, sill, zs, y, base); w.front(B, x1, b, sill, zs, y, base)
            w.side(B, x0, y, g, sill, zs, 1, 0.6); w.side(B, x1, y, g, sill, zs, -1, 0.6)
            spandrel(w, B, a, b, cap, pts, y, lambda x, z: top(z))
            reveal(w, B, pts, y, g, 0.5)
            strip(w, B, pts, grow(pts, HEADER), y - 0.012, 0.96)
            arch_window(w, pts, sill, g)
            prev = cap
        sill_course(w, cx, W, sill, y - 0.07, g)
        for z in bands:
            if sill < z < prev:
                h = W / 2
                if kind != "rect" and z > zs:
                    h = max(0, min(abs(p[0] - cx) for p in pts if p[1] <= z)) + HEADER
                w.band(a, cx - h, z, y); w.band(cx + h, b, z, y)
    w.front(B, a, b, prev, z1, y, [top(prev), top(z1)])
    for z in bands:
        if not any(r["sill"] < z < r["head"] + r.get("rise", 0) for r in rows):
            w.band(a, b, z, y)


def plain_zone(w, x0, x1, z0, z1, bands, slit=None, vent=True):
    """Flat brick between corner and bays, with an optional tall slit window."""
    if slit is None:
        w.front(B, x0, x1, z0, z1, OUTER)
        for z in bands:
            w.band(x0, x1, z, OUTER)
        return
    a, b, s0, s1, g = slit - 0.13, slit + 0.13, z0 + 0.35, z1 - 1.15, OUTER + 0.2
    w.front(B, x0, x1, z0, s0, OUTER); w.front(B, x0, a, s0, s1, OUTER); w.front(B, b, x1, s0, s1, OUTER); w.front(B, x0, x1, s1, z1, OUTER)
    w.side(B, a, OUTER, g, s0, s1, 1, 0.55); w.side(B, b, OUTER, g, s0, s1, -1, 0.55)
    w.flat(B, a, b, OUTER, g, s1, -1, 0.4); w.flat(B, a, b, OUTER, g, s0, 1, 0.8)
    pane(w, rect(slit, s0, b - a, s1 - s0), g, 0.15)
    for k in range(1, 5):
        z = s0 + (s1 - s0) * k / 5
        w.front("window", a, b, z - 0.03, z + 0.03, g - 0.02)
    for z in bands:
        w.band(x0, a, z, OUTER); w.band(b, x1, z, OUTER)
    if vent:
        z, r = s1 + 0.42, 0.13
        put("paint", w.m, [(slit - r, OUTER - 0.012, z), (slit, OUTER - 0.012, z - r), (slit + r, OUTER - 0.012, z), (slit, OUTER - 0.012, z + r)], (0, -1, 0), tint("dark"))


def scallops(w, x0, x1, z, pitch, y0=OUTER, y1=-0.04, n=8, step=0.0):
    """Touching half-circle merlons, each filled with a pierced lattice drawn by the shader."""
    count = max(1, round((x1 - x0) / pitch))
    p = (x1 - x0) / count
    R, stilt, ring = p / 2, 0.22, 0.14
    for i in range(count):
        cx = x0 + (i + 0.5) * p
        out = [(cx + R * math.cos(math.pi * k / n), z + stilt + R * 0.98 * math.sin(math.pi * k / n)) for k in range(n + 1)]
        inn = [(cx + (R - ring) * math.cos(math.pi * k / n), z + stilt + (R - ring) * math.sin(math.pi * k / n)) for k in range(n + 1)]
        strip(w, B, inn, out, y0)
        w.front(B, cx + R - ring, cx + R, z, z + stilt, y0); w.front(B, cx - R, cx - R + ring, z, z + stilt, y0)
        k = (R - ring / 2) / (R - ring)  # the lattice runs on behind the ring, so no light shows between them
        hole = [(cx - (R - ring / 2), z), (cx + R - ring / 2, z), *[(cx + (q[0] - cx) * k, z + stilt + (q[1] - z - stilt) * k) for q in inn]]
        w.tile_poly(LATTICE, hole, y0 + 0.04, origin=(cx, z))
        for a, b in zip(out, out[1:]):
            put(B, w.m, [(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], (a[0] + b[0] - 2 * cx, 0, a[1] + b[1] - 2 * z), 0.9)
        put(B, w.m, [(x, y1, zz) for x, zz in [(cx - R, z), (cx + R, z), *out]], (0, 1, 0), 0.85)


def turret(w, x, y, z, s=1.02, h=1.2, sides=4):
    """Square brick turret with a white-framed lattice window on each face and a small white cap."""
    for k in range(sides):
        f = w.at(x, y, z, k * math.pi / 2).at(-s / 2, -s / 2)
        f.front(B, 0, s, 0, h, 0)
        a, b, zb, y1 = s / 2 - 0.27, s / 2 + 0.27, 0.16, -0.05
        zt = zb + 0.84
        pts = arc(s / 2, zb + 0.5, 0.14, 0.18, 3)
        white = tint("trim")
        f.front("paint", a, s / 2 - 0.14, zb, zb + 0.5, y1, white); f.front("paint", s / 2 + 0.14, b, zb, zb + 0.5, y1, white)
        f.front("paint", s / 2 - 0.14, s / 2 + 0.14, zb, zb + 0.12, y1, white)
        spandrel(f, "paint", a, b, zt, pts, y1, lambda *_: white)
        f.side("paint", a, y1, 0, zb, zt, -1, tint("trim", 0.8)); f.side("paint", b, y1, 0, zb, zt, 1, tint("trim", 0.8))
        f.tile_poly(LATTICE, [(s / 2 - 0.14, zb + 0.12), (s / 2 + 0.14, zb + 0.12), *pts], -0.012, 0.8, origin=(s / 2, 0))
    c = w.at(x, y, z)
    for grow_, z0, z1 in ((0.05, h - 0.02, h + 0.1), (-0.06, h + 0.1, h + 0.22)):
        q = s / 2 + grow_
        c.box(B, -q, q, -q, q, z0, z1, 0.95, skip="" if grow_ > 0 else "B", header=z0)
    rings = [(0.36, h + 0.22), (0.36, h + 0.32), (0.28, h + 0.52), (0.13, h + 0.66)]
    n = 8
    for (r0, a0), (r1, a1) in zip(rings, rings[1:]):
        for k in range(n):
            t0, t1 = math.tau * k / n, math.tau * (k + 1) / n
            put("paint", c.m, [(r0 * math.cos(t0), r0 * math.sin(t0), a0), (r0 * math.cos(t1), r0 * math.sin(t1), a0),
                               (r1 * math.cos(t1), r1 * math.sin(t1), a1), (r1 * math.cos(t0), r1 * math.sin(t0), a1)],
                (math.cos((t0 + t1) / 2), math.sin((t0 + t1) / 2), 0.3), tint("trim"))
    put("paint", c.m, [(0.13 * math.cos(math.tau * k / n), 0.13 * math.sin(math.tau * k / n), h + 0.66) for k in range(n)], (0, 0, 1), tint("trim"))


# ---------------------------------------------------------------- small things on walls
def ac_unit(w, x, y, z=0.0, s=1.0):
    """Outdoor air conditioner on a low stand; y = its back."""
    W, D, H = 0.9 * s, 0.34 * s, 0.7 * s
    f = w.at(x, y - D, z)
    f.box("paint", -W / 2, W / 2, 0, D, 0.12, 0.12 + H, tint("white", 0.92), skip="B")
    f.box("paint", -W / 2 + 0.05, W / 2 - 0.05, 0.04, D - 0.04, 0, 0.12, tint("dark"), skip="TB")
    cx, cz, r = -0.1 * s, 0.12 + H / 2, 0.27 * s
    put("paint", f.m, [(cx + r * math.cos(math.tau * k / 14), -0.012, cz + r * math.sin(math.tau * k / 14)) for k in range(14)], (0, -1, 0), tint("grey", 0.35))
    for k in range(3):
        a = math.pi * k / 3
        dx, dz, q = r * math.cos(a), r * math.sin(a), 0.012
        put("paint", f.m, [(cx - dx - dz * q / r, -0.02, cz - dz + dx * q / r), (cx + dx - dz * q / r, -0.02, cz + dz + dx * q / r),
                           (cx + dx + dz * q / r, -0.02, cz + dz - dx * q / r), (cx - dx + dz * q / r, -0.02, cz - dz - dx * q / r)], (0, -1, 0), tint("white", 0.6))


def pipe(w, x, z0, z1, y=OUTER, r=0.045, col="pipe"):
    for k in range(6):
        a, b = math.tau * k / 6, math.tau * (k + 1) / 6
        if math.sin((a + b) / 2) > 0.6:
            continue  # the side against the wall
        put("paint", w.m, [(x + r * math.cos(a), y - r + r * math.sin(a), z0), (x + r * math.cos(b), y - r + r * math.sin(b), z0),
                           (x + r * math.cos(b), y - r + r * math.sin(b), z1), (x + r * math.cos(a), y - r + r * math.sin(a), z1)],
            (math.cos((a + b) / 2), math.sin((a + b) / 2), 0), tint(col))


FONT_CACHE = {}


def letters(w, text, x, y, z, size, col, depth=0.0):
    """Flat lettering, centred on x, base line at z."""
    if text not in FONT_CACHE:
        cu = bpy.data.curves.new("t", "FONT")
        cu.body, cu.size, cu.align_x, cu.resolution_u, cu.offset = text, 1.0, "CENTER", 3, 0.018
        ob = bpy.data.objects.new("t", cu)
        scene.collection.objects.link(ob)
        me = ob.to_mesh()
        FONT_CACHE[text] = ([tuple(v.co) for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
        ob.to_mesh_clear()
        bpy.data.objects.remove(ob)
    v, faces = FONT_CACHE[text]
    for f in faces:
        put("paint", w.m, [(x + v[i][0] * size, y, z + v[i][1] * size) for i in f], (0, -1, 0), col)


def block_sign(w, x, z, y, text):
    a, b = text.split()
    w.box("paint", x - 0.36, x + 0.36, y - 0.03, y, z - 0.23, z + 0.23, tint("navy"), skip="K")
    letters(w, a, x, y - 0.04, z + 0.03, 0.2, tint("white"))
    letters(w, b, x, y - 0.04, z - 0.17, 0.2, tint("white"))


def camera_notice(w, x, z, y):
    w.box("paint", x - 0.17, x + 0.17, y - 0.015, y, z - 0.17, z + 0.17, tint("yellow"), skip="K")
    w.front("paint", x - 0.1, x + 0.08, z + 0.0, z + 0.08, y - 0.022, tint("dark"))
    w.front("paint", x - 0.12, x + 0.12, z - 0.12, z - 0.06, y - 0.022, tint("dark"))


def lantern(w, x, z, y):
    w.box("paint", x - 0.02, x + 0.02, y - 0.16, y, z + 0.16, z + 0.2, tint("dark"), skip="K")
    w.box("paint", x - 0.09, x + 0.09, y - 0.25, y - 0.07, z + 0.12, z + 0.18, tint("dark"))
    w.box("paint", x - 0.07, x + 0.07, y - 0.23, y - 0.09, z - 0.16, z - 0.13, tint("dark"))
    for d in (-1, 1):
        w.front("glass_lit", x - 0.06, x + 0.06, z - 0.13, z + 0.12, y - 0.22 if d < 0 else y - 0.10, back=d > 0)
        w.side("glass_lit", x + d * 0.06, y - 0.22, y - 0.10, z - 0.13, z + 0.12, d)
    lx, lz = w.world(x, y - 0.3)
    return [round(lx, 2), round(z, 2), round(lz, 2)]


def cctv(w, x, z, y):
    w.box("paint", x - 0.03, x + 0.03, y - 0.22, y, z, z + 0.06, tint("white"), skip="K")
    w.box("paint", x - 0.08, x + 0.08, y - 0.3, y - 0.14, z - 0.12, z, tint("white"))
    w.box("paint", x - 0.06, x + 0.06, y - 0.28, y - 0.16, z - 0.2, z - 0.12, tint("dark"), skip="T")


def floodlight(w, x, z, y):
    w.box("paint", x - 0.17, x + 0.17, y - 0.1, y + 0.06, z, z + 0.24, tint("dark"), skip="B")
    w.front("glass_lit", x - 0.14, x + 0.14, z + 0.03, z + 0.21, y - 0.11)


def door_leaf(w, x0, x1, z0, z1, y, wood=False, flip=False):
    W, H = x1 - x0, z1 - z0
    uv = [(0, 0), (W, 0), (W, H), (0, H)]
    if flip:
        uv = [(W - u, v) for u, v in uv]
    put("door", w.m, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], (0, -1, 0), (W / 4, H / 4, 1.0 if wood else 0.0), uv)


def double_door(w, cx, z0, W, H, y, wood=False):
    """Two leaves meeting in the middle, in a frame."""
    door_leaf(w, cx - W / 2, cx, z0, z0 + H, y, wood)
    door_leaf(w, cx, cx + W / 2, z0, z0 + H, y, wood, flip=True)
    for a, b in ((cx - W / 2 - 0.07, cx - W / 2), (cx + W / 2, cx + W / 2 + 0.07)):
        w.box("window", a, b, y - 0.05, y, z0, z0 + H + 0.07, skip="KB")
    w.box("window", cx - W / 2, cx + W / 2, y - 0.05, y, z0 + H, z0 + H + 0.07, skip="KLR")


def urn(w, x, y, z):
    """White marble urn on a foot."""
    g = smooth_group()
    prof = [(0.2, 0), (0.2, 0.07), (0.09, 0.13), (0.08, 0.2), (0.2, 0.32), (0.29, 0.5), (0.31, 0.72), (0.36, 0.8), (0.36, 0.84), (0.28, 0.84), (0.26, 0.76)]
    lathe(w.at(x, y, z), "paint", prof, 12, tint("white", 0.9), g)


def lathe(w, mat, prof, n, col, g):
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        for k in range(n):
            a, b = math.tau * k / n, math.tau * (k + 1) / n
            mid = (a + b) / 2
            outward = (math.cos(mid) * (z1 - z0), math.sin(mid) * (z1 - z0), r0 - r1)
            put(mat, w.m, [(r0 * math.cos(a), r0 * math.sin(a), z0), (r0 * math.cos(b), r0 * math.sin(b), z0),
                           (r1 * math.cos(b), r1 * math.sin(b), z1), (r1 * math.cos(a), r1 * math.sin(a), z1)], outward, col, smooth=g)


# ---------------------------------------------------------------- domes
def dome(x, z, base, R, top, coarse=False):
    """Stone-clad dome: round drum of flat courses, then large flat facets with a flat top."""
    m = Matrix.Translation((x, -z, 0)) @ Matrix.Rotation(0.2, 4, "Z")
    H = top - base
    ring = top - R * 0.86                                   # where the facets start
    n = 12 if coarse else 24
    prof = [(R, base), (R, ring - R * 0.6), (R * 0.97, ring - R * 0.3), (R * 0.9, ring)]
    if coarse:
        prof = [prof[0], prof[1], prof[3]]

    def slab(pts, u0, v0):
        nrm = newell(pts).normalized()
        up = (Vector((0, 0, 1)) - nrm * nrm.z)
        up = up.normalized() if up.length > 1e-3 else Vector((0, 1, 0))
        side = up.cross(nrm)
        o = Vector(pts[0])
        put("dome_stone", m, pts, tuple(nrm), 1.0, [(u0 + (Vector(p) - o).dot(side), v0 + (Vector(p) - o).dot(up)) for p in pts])

    def at(r, k, count, zz, shift=0.0):
        a = math.tau * (k + shift) / count
        return (r * math.cos(a), r * math.sin(a), zz)
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        for k in range(n):
            slab([at(r0, k, n, z0), at(r0, k + 1, n, z0), at(r1, k + 1, n, z1), at(r1, k, n, z1)], math.tau * R * k / n, z0)
    r2, z2, r3 = R * 0.72, ring + R * 0.5, R * 0.34
    for k in range(6):
        a, b, c = at(R * 0.9, 2 * k, 12, ring), at(R * 0.9, 2 * k + 1, 12, ring), at(R * 0.9, 2 * k + 2, 12, ring)
        p, q = at(r2, k, 6, z2, 0.5), at(r2, k + 1, 6, z2, 0.5)
        t0, t1 = at(r3, k, 6, top), at(r3, k + 1, 6, top)
        for tri in ((a, b, p), (b, c, p), (c, q, p), (t0, p, t1), (p, q, t1)):
            nrm = newell(list(tri))
            slab(list(tri) if nrm.z > 0 else list(tri)[::-1], k * 1.7, z2)
    slab([at(r3, k, 6, top) for k in range(6)], 0, 0)


# ---------------------------------------------------------------- roofs
def tank(x, z, base, col="tank"):
    w = Wall(Matrix.Translation((x, -z, base)), 0)
    for a in (-0.5, 0.5):
        w.box("paint", a - 0.1, a + 0.1, -0.7, 0.7, 0, 0.35, tint("concrete"), skip="B")
    lathe(w.at(z=0.35), "paint", [(0.75, 0), (0.75, 1.35), (0.68, 1.5), (0.25, 1.72), (0.25, 1.82), (0.0, 1.82)], 12, tint(col), smooth_group())


def hut(at, size, base, yaw):
    """Stair head on the roof."""
    w = Wall(Matrix.Translation((at[0], -at[1], base)) @ Matrix.Rotation(yaw, 4, "Z"), 0)
    a, b, h = size[0] / 2, size[1] / 2, size[2]
    w.box(B, -a, a, -b, b, 0, h, skip="B")
    w.box("paint", -a - 0.2, a + 0.2, -b - 0.2, b + 0.2, h, h + 0.15, tint("roof"), skip="")
    w.front("paint", -0.5, 0.5, 0, 2.0, -b - 0.012, tint("grey", 0.5))


def canopy(a, b, width, base):
    """Long mono-pitch solar roof on a steel frame."""
    m, L = wall_matrix(a, b)
    w = Wall(m, L)
    lo, hi, h = base + 1.7, base + 2.9, width / 2
    top = [(0, -h, lo), (L, -h, lo), (L, h, hi), (0, h, hi)]
    put("pattern", m, [(x, y, z + 0.08) for x, y, z in top], (0, 0, 1), (SOLAR / 16, 1, 0), [(0, 0), (L, 0), (L, width), (0, width)])
    put("paint", m, top, (0, 0, -1), tint("steel", 0.75))
    for x0, x1, y, z in ((0, L, -h, lo), (0, L, h, hi)):
        w.front("paint", x0, x1, z, z + 0.08, y, tint("steel"), back=y > 0)
    n = max(2, round(L / 4.2))
    for i in range(n + 1):
        x = 0.15 + (L - 0.3) * i / n
        for y, z in ((-h + 0.4, lo + 0.06), (0, (lo + hi) / 2), (h - 0.4, hi - 0.06)):
            w.box("paint", x - 0.05, x + 0.05, y - 0.05, y + 0.05, base, z, tint("grey"), skip="TB")
        put("paint", m, [(x - 0.04, -h, lo - 0.1), (x - 0.04, h, hi - 0.1), (x - 0.04, h, hi), (x - 0.04, -h, lo)], (-1, 0, 0), tint("grey"))
        put("paint", m, [(x + 0.04, -h, lo - 0.1), (x + 0.04, h, hi - 0.1), (x + 0.04, h, hi), (x + 0.04, -h, lo)], (1, 0, 0), tint("grey"))
