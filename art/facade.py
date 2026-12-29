"""Walls, windows, portals, domes and roofs shared by the six block builders.

Everything is made of single outward faces (nothing nobody can see) and lands in
few materials, because each material of a block is one draw call:
  block_brick  campus brick, vertex colour = baked shade in recesses (less blue = edge bricks, see `Wall.quoin`)
  paint        every plain coloured part, colour in the vertices
  pattern      tiles, lattices and blinds drawn by the shader (src/realism/facade-materials.ts);
               vertex colour = (pattern id / 16, shade, variant), UV in metres
               window grilles (GRILLE, LACE): (id and a random number, width / 4, height / 4), UV from the middle of the sill
  door         door leaves, vertex colour = (width / 4, height / 4, 0 glass or 1 wood)
  glass, glass_lit, window, marble, dome_stone
  brick_f, wall_f, steel_f, glass_green  block F only: brighter brick (data as block_brick), cream plaster (colour in
               the vertices), handrails, glazing with UV in panes
Local axes of a Wall: x along it, y into the building (so -y faces the viewer), z up.
"""
import pathlib, random, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from kit import *

OUTER, STEP, PANEL = -0.30, -0.15, 0.0   # wall plane, step of the recess, recess panel
BAND_H = 0.2
HEADER = 2.9 / 22                          # half a brick: height of a course of bricks standing up
UVTILE = {"block_brick": (2.9, 3.6), "marble": (1.5, 1.5)}  # metres per texture, along and up
BAND, AQUA, MOSAIC, STAR, CHECK, COBALT, LATTICE, STEEL, JALI, SOLAR, BLIND, TURQ, GRILLE, LACE = range(14)
TAN = lambda v: (v, v, v * 0.35)           # brick colour for a course of mostly tan bricks (sills, string courses)
TOOTH = lambda v: (v, v, v * 0.6)          # the same for an edge where about every second brick is tan
QUOIN = 0.12                               # width of one step of a brick frame: the end of a brick
B = "block_brick"


def lin(code):
    c = [int(code[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


PAINT = {k: lin(v) for k, v in {
    "white": "eceae3", "trim": "f3f1ea", "cream": "e9dfcd", "panel": "a7aca0", "dark": "1d1b1a", "steel": "a9adb0", "grey": "7f8386",
    "navy": "1a1a70", "yellow": "e6c61c", "pipe": "8a4033", "pvc": "c9c8c2", "rail": "5b251c", "roof": "b7ada0", "concrete": "a9a49a",
    "sand": "b5654e", "tank": "e2e5e6", "tankblue": "2c5a94", "inlay": "2c3338", "coping": "8e5a48", "frame": "2a2522",
    "pink": "bd7f6c", "lintel": "c79a85",
    "cream_f": "e1cca7", "plaster_f": "ac9a7d", "teal_f": "1d5350", "skirt_f": "26221f", "maroon_f": "5a2a26",
    "brown_f": "5c3a2b", "band_f": "77726a", "tile_f": "b3a58d"}.items()}   # *_f: block F only
SPEC["brick_f"] = SPEC["block_brick"]                        # orange-red brick of block F, see finish_modern
SPEC["wall_f"] = (None, 1, (0.8, 0.68, 0.48), 0.85, 0.0)     # painted plaster of block F
SPEC["steel_f"] = (None, 1, (0.6, 0.6, 0.6), 0.3, 1.0)       # its polished handrails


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
        if mat in ("block_brick", "brick_f", "paint", "pattern", "door", "wall_f"):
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

    def quoin(self, x0, x1, z0, z1, y, col=1.0):
        """Edge of a brick frame, one brick end wide. The shader (block_brick) makes some of these bricks tan, as in
        the photos; the texture is shifted so that no upright joint falls inside."""
        if x1 - x0 > 1e-3 and z1 - z0 > 1e-3:
            lo, hi = col if isinstance(col, list) else (col, col)
            (t, h), k = UVTILE[B], 0.006
            c = [(v, v, v * 0.6) for v in (lo, lo, hi, hi)]
            put(B, self.m, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], (0, -1, 0), c,
                [(k / t, z0 / h), ((k + x1 - x0) / t, z0 / h), ((k + x1 - x0) / t, z1 / h), (k / t, z1 / h)])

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

    def grille(self, kind, cx, z0, W, H, y, blank=False):
        """Metal grille in front of a window: mesh, bars, arch and the room behind are all drawn by the shader."""
        put("pattern", self.m, [(cx - W / 2, y, z0), (cx + W / 2, y, z0), (cx + W / 2, y, z0 + H), (cx - W / 2, y, z0 + H)], (0, -1, 0),
            ((kind + RNG.uniform(-0.4, 0.4)) / 16, W / 4 + (0.5 if blank else 0), H / 4), [(-W / 2, 0), (W / 2, 0), (W / 2, H), (-W / 2, H)])

    def band(self, x0, x1, z, y):
        self.tiles(BAND, x0, x1, z - BAND_H / 2, z + BAND_H / 2, y - 0.012, origin=(math.floor(x0 / 0.2) * 0.2, z - BAND_H / 2))

    def band_side(self, x, y0, y1, z, d):
        self.tiles_side(BAND, x + d * 0.012, y0 - 0.012, y1, z - BAND_H / 2, z + BAND_H / 2, d, var=1)  # var: duller, or these slivers mirror the sky white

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


def run_ledge(w, a, b, z0, z1, off, mat=B, col=1.0, inner=0.30, header=None, under=0.55, top=True):
    """`Wall.ledge` for a part of a wall: mitred only where it reaches the end of the wall."""
    ends = lambda o: (-o * w.t0 if a <= 0 else a, w.L + o * w.t1 if b >= w.L else b)
    (x0, x1), (i0, i1) = ends(off), ends(inner)
    dark = tuple(c * under for c in col) if isinstance(col, tuple) else col * under
    w.front(mat, x0, x1, z0, z1, -off, col, header)
    put(mat, w.m, [(x0, -off, z0), (x1, -off, z0), (i1, -inner, z0), (i0, -inner, z0)], (0, 0, -1), dark)
    if top:
        put(mat, w.m, [(x0, -off, z1), (x1, -off, z1), (i1, -inner, z1), (i0, -inner, z1)], (0, 0, 1), col)
    for x, i, on, d in ((x0, i0, a > 0, -1), (x1, i1, b < w.L, 1)):
        if on:
            w.side(mat, x, -off, -inner, z0, z1, d, col)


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


def spandrel(w, mat, x0, x1, z1, pts, y, shade=None, kind=None, back=False, origin=None):
    """Fill between an arch line and the rectangle around its head. origin = where the tiles of `kind` start."""
    zs, n, cx = pts[0][1], len(pts) // 2, (pts[0][0] + pts[-1][0]) / 2
    shade = shade or (lambda x, z: 1.0)
    for half, corner, foot in ((pts[: n + 1], (x1, z1), (x1, zs)), (pts[n:][::-1], (x0, z1), (x0, zs))):
        fan = [(foot, half[0]), *zip(half, half[1:]), (half[-1], (cx, z1))]
        for a, b in fan:
            tri = [corner, a, b]
            if kind is not None:
                w.tile_poly(kind, tri, y, origin=origin or (cx, 0))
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
LIT = 0.44  # share of the windows behind which somebody has left the light on in the evening (a guess)


def pane(w, pts, y, lit=LIT, mat="glass"):
    put("glass_lit" if RNG.random() < lit else mat, w.m, [(x, y, z) for x, z in pts], (0, -1, 0))


def cloth(v, on):
    """Colour of the blinds (0, 0.5 or 1) and whether a light burns behind them at night, in one number for the shader."""
    return v * 0.88 + (0.12 if on else 0.0)


def frame_bar(w, x0, x1, z0, z1, y, dark):
    """Piece of a window frame: brown aluminium, or nearly black where the photos show that."""
    w.front("paint" if dark else "window", x0, x1, z0, z1, y, tint("frame") if dark else 1.0)


def rect_window(w, cx, sill, W, head, y, blinds=0.4, dark=False):
    """Glass (some with blinds) in an aluminium frame: a fixed light above two sliding ones."""
    x0, x1, mid = cx - W / 2, cx + W / 2, sill + (head - sill) * 0.7
    if RNG.random() < blinds:
        v, on = RNG.choice((0.0, 0.0, 0.5, 1.0)), RNG.random() < LIT
        w.tiles(BLIND, x0, x1, sill, mid, y, var=cloth(v, on))
        pane(w, rect(cx, mid, W, head - mid), y, 2.0 if on else -1.0)
    else:
        pane(w, rect(cx, sill, W, head - sill), y)
    f = y - 0.03
    for a, b in ((x0, x0 + 0.05), (cx - 0.03, cx + 0.03), (x1 - 0.05, x1)):
        frame_bar(w, a, b, sill, head if a != cx - 0.03 else mid, f, dark)
    for a, b in ((sill, sill + 0.05), (mid - 0.03, mid + 0.03), (head - 0.05, head)):
        frame_bar(w, x0 + 0.05, x1 - 0.05, a, b, f + 0.004, dark)


def arch_window(w, pts, sill, y, blinds=0.35, bars=True, dark=False):
    r, cx, zs = (pts[0][0] - pts[-1][0]) / 2, (pts[0][0] + pts[-1][0]) / 2, pts[0][1]
    if RNG.random() < blinds:
        v, on = RNG.choice((0.5, 0.5, 1.0, 0.0)), RNG.random() < LIT
        w.tiles(BLIND, cx - r, cx + r, sill, zs, y, var=cloth(v, on))
        pane(w, pts, y, 2.0 if on else -1.0)
    else:
        pane(w, [(cx - r, sill), (cx + r, sill), *pts], y)
    f = y - 0.03
    mat, col = ("paint", tint("frame")) if dark else ("window", 1.0)
    strip(w, mat, grow(pts, -0.05), pts, f, col)
    for a, b in ((cx - r, cx - r + 0.05), (cx - 0.03, cx + 0.03), (cx + r - 0.05, cx + r)):
        w.front(mat, a, b, sill, zs, f, col)
    w.front(mat, cx - r, cx + r, sill, sill + 0.05, f + 0.004, col)
    w.front(mat, cx - r + 0.05, cx + r - 0.05, zs - 0.03, zs + 0.03, f + 0.004, col)
    if bars:
        tracery(w, mat, pts, [0.0], f, 0.018, col)


def sill_course(w, cx, W, z, y0, y1):
    a, b = cx - W / 2 - 0.05, cx + W / 2 + 0.05
    w.box(B, a, b, y0, y1, z - 0.09, z, TAN(0.95), skip="KBF")
    w.front(B, a, b, z - 0.09, z, y0, TAN(1.0), header=z - 0.09)


# ---------------------------------------------------------------- repeating bays
def register(w, xs, n, pitch, reg, bands, lit=LIT, low_arch=False):
    """One row of recessed bays from z0 to z1 between xs and xs + n * pitch."""
    z0, z1 = reg["z"]
    hw, s1 = reg["recess"] / 2, QUOIN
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
            w.quoin(min(x, x2), max(x, x2), z0, z1, STEP, [1.0, 0.78])
            w.side(B, x2, STEP, yp, z0, zi, s, [0.78, 0.56])
            for z in bands:
                w.band_side(x, OUTER, STEP, z, s)
                w.band(min(x, x2), max(x, x2), z, STEP)
                w.band_side(x2, STEP, yp, z, s)
        a2, b2 = a + s1, b - s1
        w.front(B, a2, b2, zi, z1, STEP, (0.8, 0.8, 0.48), header=zi)
        w.flat(B, a, b, OUTER, STEP, z1, -1, 0.62)
        w.flat(B, a2, b2, STEP, yp, zi, -1, 0.58)
        bay_panel(w, a2, b2, z0, zi, yp, reg["rows"], cx, bands, lit, low_arch)


def bay_panel(w, a, b, z0, z1, y, rows, cx, bands, lit, low_arch):
    base = 0.88
    top = lambda z: base if z < z1 - 0.9 else base - 0.34 * (z - z1 + 0.9) / 0.9
    prev = z0
    for r in rows:
        W, sill, head = r["w"], r["sill"], r["head"]
        x0, x1, g = cx - W / 2, cx + W / 2, y + 0.17
        kind = "arch" if low_arch and r["kind"] == "rect" else r["kind"]
        dark = r.get("frame") == "dark"
        w.front(B, a, b, prev, sill, y, [top(prev), top(sill)])
        if kind == "grille":
            g = y + 0.08
            grille_window(w, a, b, cx, W, sill, head, y, g, LACE, base)
            prev = head
        elif kind == "rect":
            w.front(B, a, x0, sill, head, y, base); w.front(B, x1, b, sill, head, y, base)
            w.side(B, x0, y, g, sill, head, 1, 0.6); w.side(B, x1, y, g, sill, head, -1, 0.6)
            w.flat(B, x0, x1, y, g, head, -1, 0.4)
            w.front(B, a, b, head, head + HEADER, y - 0.012, 0.9, header=head)
            rect_window(w, cx, sill, W, head, g, r.get("blinds", 0.4), dark)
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
            arch_window(w, pts, sill, g, r.get("blinds", 0.35), dark=dark)
            prev = cap
        sill_course(w, cx, W, sill, y - 0.07, g)
        for z in bands:
            if sill < z < prev:
                h = W / 2
                if kind == "arch" and z > zs:
                    h = max(0, min(abs(p[0] - cx) for p in pts if p[1] <= z)) + HEADER
                w.band(a, cx - h, z, y); w.band(cx + h, b, z, y)
    w.front(B, a, b, prev, z1, y, [top(prev), top(z1)])
    for z in bands:
        if not any(r["sill"] < z < r["head"] + r.get("rise", 0) for r in rows):
            w.band(a, b, z, y)


def grille_window(w, a, b, cx, W, sill, head, y, g, kind, shade, z1=None):
    """Brick between a and b with a grilled opening under a pale concrete lintel."""
    x0, x1 = cx - W / 2, cx + W / 2
    lo, hi = shade if isinstance(shade, list) else (shade, shade)
    w.front(B, a, x0, sill, head, y, [lo, hi]); w.front(B, x1, b, sill, head, y, [lo, hi])
    w.side(B, x0, y, g, sill, head, 1, 0.55); w.side(B, x1, y, g, sill, head, -1, 0.55)
    w.flat("paint", x0, x1, y - 0.025, g, head, -1, tint("lintel", 0.45))
    w.front("paint", x0 - 0.06, x1 + 0.06, head, head + 0.11, y - 0.025, tint("lintel", 0.85 if hi > 0.8 else 0.7))
    w.grille(kind, cx, sill, W, head - sill, g)


STRING, PINK = 0.11, 0.28                    # heights of the tan string course and of the pink concrete band


def pink_band(w, a, b, z, recess=None):
    """Concrete ring beam in two steps, lying over the recessed top storey between the x of `recess`."""
    c = tint("pink")
    run_ledge(w, a, b, z, z + PINK, 0.38, "paint", c, 0.32)
    run_ledge(w, a, b, z - 0.1, z, 0.32, "paint", tint("pink", 0.72), 0.30, top=False)
    if recess:
        w.flat("paint", *recess, OUTER, PANEL, z - 0.1, -1, tint("pink", 0.75))


def grille_row(w, x0, x1, reg, bands, pitch, e0, e1):
    """Top storey of block D (photo set3-17): wide grilled windows on a string course between stepped pilasters,
    under the pink band. e0, e1 = plain brick at the ends."""
    r, (z0, z1) = reg["rows"][0], reg["z"]
    a0, a1 = (-0.30 * w.t0 if x0 <= 0 else x0), (w.L + 0.30 * w.t1 if x1 >= w.L else x1)
    xa, xb, zt, k = x0 + e0, x1 - e1, z1 - 0.1, 2
    n = max(1, round((xb - xa) / (pitch * reg["every"])))
    P, dy = (xb - xa) / n, (PANEL - OUTER) / (k + 1)
    bands = [z for z in bands if z0 < z < z1]
    g, prev = PANEL + 0.09, a0
    for i in range(n + 1):
        cx = xa + (i + 0.5) * P
        half = (P - reg["pier"]) / 2
        end = a1 if i == n else cx - half
        w.front(B, prev, end, z0, zt, OUTER, [1.0, 0.86])
        for z in bands:
            w.band(prev, end, z, OUTER)
        if i == n:
            break
        prev = cx + half
        for s, x in ((1, cx - half), (-1, cx + half)):
            for j in range(k + 1):               # steps from the pilaster back to the wall panel
                y, f = OUTER + j * dy, 1 - 0.07 * j
                w.side(B, x, y, y + dy, z0, zt, s, [0.84 * f, 0.5 * f])
                for z in bands:
                    w.band_side(x, y, y + dy, z, s)
                if j < k:
                    lo, hi = sorted((x, x + s * QUOIN))
                    w.quoin(lo, hi, z0, zt, y + dy, [f, 0.66 * f])
                    for z in bands:
                        w.band(lo, hi, z, y + dy)
                    x += s * QUOIN
        a, b = cx - half + k * QUOIN, cx + half - k * QUOIN
        W, head = min(r["w"], b - a - 0.3), r["head"]
        shade = lambda z: 0.86 - 0.3 * max(0.0, z - zt + 1.3) / 1.3
        grille_window(w, a, b, cx, W, z0, head, PANEL, g, GRILLE, [shade(z0), shade(head)])
        w.front(B, a, b, head, zt, PANEL, [shade(head), shade(zt)])
        for z in bands:
            w.band(a, cx - W / 2, z, PANEL); w.band(cx + W / 2, b, z, PANEL)
    run_ledge(w, x0, x1, z0 - STRING, z0, 0.37, B, TAN(1.0), 0.30, header=z0 - STRING)
    w.flat(B, xa, xb, OUTER, g, z0, 1, 0.85)
    pink_band(w, x0 if e0 < 0.8 else xa, x1 if e1 < 0.8 else xb, z1, (xa, xb))
    for a, b, e in ((a0, xa, e0), (xb, a1, e1)):  # beside a portal the band stops at the plain brick
        if e >= 0.8:
            w.front(B, a, b, zt, z1 + PINK, OUTER)


def tall_grille(w, cx, a, b, z0, z1, bands):
    """Brick pier with a grille over two storeys, seen beside the portal of block C (video still)."""
    hw, zb, zh, k = 0.66, 4.75, 10.5, QUOIN
    w.front(B, a, b, zh + 2 * HEADER, z1, OUTER); w.front(B, a, b, zh, zh + 2 * HEADER, OUTER, 0.97, header=zh)
    w.front(B, a, cx - hw, z0, zh, OUTER); w.front(B, cx + hw, b, z0, zh, OUTER)
    for z in bands:
        for q in ((a, cx - hw), (cx + hw, b)) if zb < z < zh else ((a, b),):
            w.band(*q, z, OUTER)
    for s, x in ((1, cx - hw), (-1, cx + hw)):
        w.side(B, x, OUTER, STEP, zb, zh, s, [0.84, 0.6]); w.side(B, x + s * k, STEP, PANEL, zb, zh - HEADER, s, [0.76, 0.5])
        w.quoin(*sorted((x, x + s * k)), zb, zh, STEP, [1.0, 0.74])
        for z in bands:
            if zb < z < zh:
                w.band_side(x, OUTER, STEP, z, s); w.band(*sorted((x, x + s * k)), z, STEP)
    w.front(B, cx - hw + k, cx + hw - k, zh - HEADER, zh, STEP, 0.7, header=zh - HEADER)
    w.flat(B, cx - hw, cx + hw, OUTER, STEP, zh, -1, 0.42); w.flat(B, cx - hw + k, cx + hw - k, STEP, PANEL, zh - HEADER, -1, 0.38)
    w.flat(B, cx - hw, cx + hw, OUTER, PANEL, zb, 1, 0.85)
    q, W = hw - k, 2 * (hw - k) - 0.06
    for lo, hi, blank in ((zb + 0.02, 6.55, False), (6.55, 8.35, True), (8.35, 10.05, False)):
        w.grille(LACE, cx, lo, W, hi - lo, PANEL - 0.03, blank)
    w.front(B, cx - q, cx + q, 10.05, zh - HEADER, PANEL, [0.7, 0.55]); w.front(B, cx - q, cx + q, zb, 10.05, PANEL, 0.6)
    # Two small openings with a diamond hole above each, near the ground.
    s0, s1, x, r = 2.75, 3.45, 0.3, 0.12
    w.front(B, cx - hw, cx + hw, z0, s0, OUTER); w.front(B, cx - hw, cx + hw, s1, zb, OUTER)
    for lo, hi in ((-hw, -x - r), (-x + r, x - r), (x + r, hw)):
        w.front(B, cx + lo, cx + hi, s0, s1, OUTER)
    for c in (cx - x, cx + x):
        w.side(B, c - r, OUTER, OUTER + 0.14, s0, s1, 1, 0.55); w.side(B, c + r, OUTER, OUTER + 0.14, s0, s1, -1, 0.55)
        w.flat(B, c - r, c + r, OUTER, OUTER + 0.14, s0, 1, 0.8); w.flat(B, c - r, c + r, OUTER, OUTER + 0.14, s1, -1, 0.4)
        pane(w, rect(c, s0, 2 * r, s1 - s0), OUTER + 0.14, 0.15)
        put("paint", w.m, [(c - r, OUTER - 0.012, s1 + 0.32), (c, OUTER - 0.012, s1 + 0.32 - r), (c + r, OUTER - 0.012, s1 + 0.32), (c, OUTER - 0.012, s1 + 0.32 + r)], (0, -1, 0), tint("dark"))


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
    for a in (-0.33 * W, 0.33 * W):  # two small feet
        f.box("paint", a - 0.04, a + 0.04, 0.02, D - 0.02, 0, 0.12, tint("dark"), skip="TB")
    # Fan behind a round grille of thin rings with a light hub.
    cx, cz, r, n = -0.1 * s, 0.12 + H / 2, 0.27 * s, 14
    P = lambda q, k, y: (cx + q * math.cos(math.tau * k / n), y, cz + q * math.sin(math.tau * k / n))
    put("paint", f.m, [P(r, k, -0.012) for k in range(n)], (0, -1, 0), tint("grey", 0.3))
    put("paint", f.m, [P(0.24 * r, k, -0.022) for k in range(0, n, 2)], (0, -1, 0), tint("white", 0.7))
    for q in (0.97, 0.73, 0.49):
        for k in range(n):
            put("paint", f.m, [P(q * r, k, -0.018), P(q * r, k + 1, -0.018), P(q * r - 0.012, k + 1, -0.018), P(q * r - 0.012, k, -0.018)], (0, -1, 0), tint("white", 0.55))


def pipe(w, x, z0, z1, y=OUTER, r=0.045, col="pipe"):
    for k in range(6):
        a, b = math.tau * k / 6, math.tau * (k + 1) / 6
        if math.sin((a + b) / 2) > 0.6:
            continue  # the side against the wall
        put("paint", w.m, [(x + r * math.cos(a), y - r + r * math.sin(a), z0), (x + r * math.cos(b), y - r + r * math.sin(b), z0),
                           (x + r * math.cos(b), y - r + r * math.sin(b), z1), (x + r * math.cos(a), y - r + r * math.sin(a), z1)],
            (math.cos((a + b) / 2), math.sin((a + b) / 2), 0), tint(col))


def cable(w, pts, r=0.012, col="dark"):
    """Thin loose cable through points (x, y, z) of the wall: three sides are enough."""
    for a, b in zip(pts, pts[1:]):
        d = (Vector(b) - Vector(a)).normalized()
        u = d.cross(Vector((0, 1, 0)))
        u = u.normalized() if u.length > 1e-3 else Vector((1, 0, 0))
        v = d.cross(u)
        ring = [u * math.cos(t) + v * math.sin(t) for t in (0.5, 2.6, 4.7)]
        for k in range(3):
            p, q = ring[k] * r, ring[(k + 1) % 3] * r
            put("paint", w.m, [Vector(a) + p, Vector(a) + q, Vector(b) + q, Vector(b) + p], tuple(p + q), tint(col))


def wall_box(w, x, z, y, s=0.09, col="trim"):
    """Small junction box."""
    w.box("paint", x - s, x + s, y - 0.06, y, z - s * 1.2, z + s * 1.2, tint(col, 0.9), skip="K")


def fitting(w, f, x, L, flip):
    """Pipes, cables, boxes and lamps screwed on a wall after it was built (`fittings` in blocks.json). x = place on the wall."""
    kind, y = f["kind"], OUTER
    z0, z1 = f.get("z", (0.0, 0.0))
    if kind == "conduit":
        pipe(w, x, z0, z1, y, f.get("r", 0.03), f.get("col", "steel"))
        for k in range(1, int((z1 - z0) / 1.6) + 1):  # clips
            z = z0 + k * 1.6
            w.box("paint", x - 0.055, x + 0.055, y - 0.02, y, z, z + 0.04, tint("grey", 0.7), skip="KTB")
    elif kind == "sag":  # hangs from x to x + span
        span, n = f["span"] * (-1 if flip else 1), 9
        cable(w, [(x + span * k / n, y - 0.03, z0 + (z1 - z0) * k / n - f["sag"] * 4 * (k / n) * (1 - k / n)) for k in range(n + 1)])
    elif kind == "bundle":  # loose cables down a corner
        for j in range(f["n"]):
            wob = [0.05 * math.sin(k * 1.7 + j * 2.1) + 0.035 * j for k in range(9)]
            cable(w, [(x + wob[k], y - 0.03 - 0.012 * (j % 2), z1 + (z0 - z1) * k / 8) for k in range(9)], 0.011, ("dark", "grey", "dark")[j % 3])
    elif kind == "box":
        wall_box(w, x, z0, y)
    elif kind == "cctv":
        cctv(w, x, z0, y)
    elif kind == "post":  # small lamp on a steel stub at the lip of a cornice that leans `out` metres over the wall
        w.box("paint", x - 0.09, x + 0.09, -f["out"], 0.18 - f["out"], z0, z0 + 0.03, tint("steel", 0.6), skip="B")
        w.box("paint", x - 0.025, x + 0.025, 0.065 - f["out"], 0.115 - f["out"], z0, z0 + 0.34, tint("steel", 0.7), skip="B")
        floodlight(w, x, z0 + 0.34, 0.1 - f["out"])
    elif kind == "flood":  # on a short arm over the parapet
        w.box("paint", x - 0.03, x + 0.03, y - 0.05, y, z0 - 0.5, z0, tint("steel", 0.7), skip="K")
        floodlight(w, x, z0, y - 0.1)
    elif kind == "ac":  # outdoor unit on two brackets, with its pipe up to the window
        for a in (-0.3, 0.3):
            w.box("paint", x + a - 0.02, x + a + 0.02, y - 0.42, y, z0 + 0.06, z0 + 0.1, tint("dark"), skip="K")
        ac_unit(w, x, y - 0.04, z0, 0.95)
        cable(w, [(x + 0.4, y - 0.1, z0 + 0.4), (x + 0.6, y - 0.03, z0 + 0.55), (x + 0.6, y - 0.03, z0 + 1.3)], 0.022, "trim")
    else:
        raise ValueError(f"fitting {kind}")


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
    lathe(w.at(x, y, z), "marble", prof, 12, 0.92, g)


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
    ring = top - R * 0.77                                   # where the facets start (shape measured on set3-13)
    n = 12 if coarse else 24
    prof = [(R, base), (R, ring - R * 0.18), (R * 0.95, ring - R * 0.16), (R * 0.93, ring)]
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
    r2, z2, r3 = R * 0.8, ring + R * 0.43, R * 0.36
    for k in range(6):
        a, b, c = at(R * 0.93, 2 * k, 12, ring), at(R * 0.93, 2 * k + 1, 12, ring), at(R * 0.93, 2 * k + 2, 12, ring)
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
