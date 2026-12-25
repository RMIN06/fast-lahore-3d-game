"""Shared Blender kit for every campus part (run inside Blender 5.3).

    blender -b --factory-startup -P art/<part>.py -- [args]

Campus metres: x east, z south, y up. In Blender that is (x, -z, y), so a
footprint point (x, z) becomes Vector((x, -z, height)).

A part script fills GROUPS with add/box/curve_slab/poly..., then calls
finish("<part>", manifest). That writes public/world/<part>.glb (one mesh per
material, world-scale UVs) and public/world/<part>.json (see docs/REALISM.md).
Set SHOT=<file.png> and CAM=x,y,z,tx,ty,tz (campus metres, y up) to render a
quick Blender preview instead of exporting.
"""
import bpy, json, math, os, pathlib
from mathutils import Matrix, Vector

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "public/world"
TEX = ROOT / "public/world/tex"
SHOT = os.environ.get("SHOT")
campus = json.loads((ROOT / "data/campus.json").read_text(encoding="utf-8"))
BUILDINGS = {b["id"]: b for b in campus["buildings"]}
AREAS = {a["id"]: [tuple(p) for p in a["polygon"]] for a in campus["areas"] if a.get("polygon")}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def details(name):
    """Hand-measured extras for one part: data/details/<name>.json."""
    return json.loads((ROOT / f"data/details/{name}.json").read_text(encoding="utf-8"))


# ---------------------------------------------------------------- materials
# name: (texture folder or None, metres per tile, base colour, roughness, metallic)
SPEC = {
    "brick": ("campus_brick", 3.0, (1, 1, 1), 1, 0),
    "brick_dark": ("campus_brick", 3.0, (0.72, 0.66, 0.64), 1, 0),
    "plaster": ("white_plaster_02", 3.0, (0.93, 0.92, 0.89), 1, 0),
    "marble": ("marble_01", 1.5, (0.97, 0.96, 0.94), 1, 0),
    "paving": ("brick_pavement_02", 2.4, (1.0, 0.80, 0.74), 1, 0),
    "grass": ("leafy_grass", 3.0, (0.72, 0.95, 0.50), 1, 0),
    "soil": ("forrest_ground_01", 2.5, (0.8, 0.7, 0.6), 1, 0),
    "stone": ("concrete_pavers_02", 2.0, (0.9, 0.86, 0.8), 1, 0),
    "glass": (None, 1, (0.035, 0.05, 0.06), 0.08, 0.0),
    "frame": (None, 1, (0.055, 0.045, 0.04), 0.45, 0.3),
    "tile_blue": (None, 1, (0.03, 0.28, 0.45), 0.2, 0.0),
    "tile_band": (None, 0.24, (0.02, 0.42, 0.55), 0.25, 0.0),
    "window": (None, 1, (0.16, 0.115, 0.07), 0.4, 0.5),
    "sign": (None, 1, (0.02, 0.02, 0.16), 0.4, 0.0),
    "white": (None, 1, (0.85, 0.85, 0.83), 0.45, 0.0),
    "bench": (None, 1, (0.07, 0.24, 0.23), 0.55, 0.0),
    "dome": (None, 1, (0.86, 0.86, 0.84), 0.6, 0.0),
    "stone_dark": (None, 1, (0.13, 0.12, 0.11), 0.5, 0.0),
    "paver": ("concrete_pavers_02", 2.0, (0.62, 0.62, 0.60), 1, 0),
    "path": ("herringbone", 2.0, (1, 1, 1), 1, 0),
    "tile_path": ("path_tiles", 2.4, (1, 1, 1), 1, 0),
    "zigzag": ("zigzag_pavers", 2.0, (1, 1, 1), 1, 0),
    "zigzag_red": ("zigzag_pavers", 2.0, (1.0, 0.55, 0.52), 1, 0),
    "mosaic": (None, 0.3, (0.30, 0.34, 0.40), 0.5, 0.0),
    "tile_check": (None, 0.3, (0.10, 0.45, 0.50), 0.3, 0.0),
    "tile_cobalt": (None, 0.3, (0.02, 0.06, 0.32), 0.25, 0.0),
    "turf_light": (None, 1, (0.30, 0.42, 0.04), 0.95, 0.0),
    "turf_dark": (None, 1, (0.06, 0.15, 0.05), 0.95, 0.0),
    "solar": (None, 1, (0.55, 0.58, 0.60), 0.35, 0.2),
    "blue": (None, 1, (0.02, 0.13, 0.55), 0.5, 0.0),
    "maroon": (None, 1, (0.20, 0.03, 0.04), 0.6, 0.0),
    "terracotta": (None, 1, (0.50, 0.20, 0.11), 0.8, 0.0),
    "court": (None, 1, (0.03, 0.16, 0.10), 0.55, 0.0),
    "line": (None, 1, (0.86, 0.86, 0.82), 0.6, 0.0),
    "metal": (None, 1, (0.32, 0.33, 0.34), 0.4, 0.8),
    "rust": (None, 1, (0.26, 0.12, 0.06), 0.8, 0.3),
    "cream": (None, 1, (0.80, 0.76, 0.66), 0.7, 0.0),
    "canopy": (None, 1, (0.04, 0.24, 0.17), 0.6, 0.0),
    "cloth": (None, 1, (0.75, 0.70, 0.60), 0.9, 0.0),
    "rubber": (None, 1, (0.02, 0.02, 0.022), 0.85, 0.0),
    "asphalt": (None, 1, (0.10, 0.10, 0.105), 0.95, 0.0),
    "wood": (None, 1, (0.20, 0.10, 0.05), 0.5, 0.0),
    "net": (None, 1, (0.8, 0.8, 0.78), 0.8, 0.0),
    "lamp": (None, 1, (1.0, 0.85, 0.6), 0.4, 0.0),
    # Block exteriors (art/facade.py): shade, colour or pattern sits in the vertex colours.
    "block_brick": ("campus_brick", 3.0, (1, 1, 1), 1, 0),
    "paint": (None, 1, (0.8, 0.8, 0.8), 0.6, 0.0),
    "pattern": (None, 1, (0.3, 0.4, 0.4), 0.4, 0.0),
    "door": (None, 1, (0.04, 0.045, 0.05), 0.2, 0.0),
    "doorway": (None, 1, (0.01, 0.01, 0.01), 1.0, 0.0),
    "doorway_up": (None, 1, (0.01, 0.01, 0.01), 1.0, 0.0),
    "dome_stone": (None, 1, (0.72, 0.66, 0.54), 0.75, 0.0),
    "glass_lit": (None, 1, (0.035, 0.05, 0.06), 0.08, 0.0),
    "glass_green": (None, 1, (0.01, 0.05, 0.04), 0.08, 0.0),
    # Courtyard and cafe ground. "edging" and "bare" need their own UVs (see add).
    "edging": (None, 1, (0.36, 0.13, 0.09), 0.85, 0.0),
    "terrace": ("white_plaster_02", 1.0, (0.93, 0.86, 0.74), 1, 0),
    "concrete": ("white_plaster_02", 3.0, (0.52, 0.50, 0.46), 1, 0),
    "bare": ("forrest_ground_01", 1.0, (0.95, 0.85, 0.70), 1, 0),
    "court_green": (None, 1, (0.07, 0.20, 0.13), 0.8, 0.0),
    "court_blue": (None, 1, (0.13, 0.22, 0.42), 0.8, 0.0),
    "pool_floor": (None, 1, (0.30, 0.42, 0.75), 0.25, 0.0),
    "signs": (None, 1, (0.5, 0.5, 0.5), 0.5, 0.0),
    "line_red": (None, 1, (0.45, 0.06, 0.05), 0.6, 0.0),
    "path_edge": ("brick_rows", 0.8, (1, 1, 1), 1, 0),  # straight brick border: one row of bricks per 0.4 m, along u
    "path_blocks": ("path_blocks", 1.0, (1, 1, 1), 1, 0),  # garden path: blocks of three bricks at right angles
    "old_wall": ("white_plaster_02", 3.0, (0.5, 0.48, 0.44), 1, 0),  # the grey boundary wall, black along the top
    "cement": ("white_plaster_02", 3.0, (0.62, 0.60, 0.56), 1, 0),
    "deadwood": ("bark_brown_02", 0.9, (0.72, 0.62, 0.50), 1, 0),
    "bark": ("bark_brown_02", 1.2, (1, 1, 1), 1, 0),
    "iron": (None, 1, (0.012, 0.012, 0.013), 0.32, 0.3),
    # South ground. "fence" and "goal_net" are see-through wire patterns drawn in the shader, uv in metres.
    "fence": (None, 1, (0.45, 0.46, 0.47), 0.5, 0.6),
    "goal_net": (None, 1, (0.85, 0.85, 0.83), 0.8, 0.0),
    "net_green": (None, 1, (0.02, 0.45, 0.13), 0.7, 0.0),
    "net_orange": (None, 1, (0.75, 0.25, 0.03), 0.8, 0.0),
    "grass_dry": ("forrest_ground_01", 2.6, (0.80, 0.86, 0.52), 1, 0),
    "carpark": ("zigzag_pavers", 2.0, (1, 1, 1), 1, 0),  # uv from south.py: zigzag pavers in the car park's own frame
    "concrete_pale": ("white_plaster_02", 3.0, (0.86, 0.82, 0.74), 1, 0),
    "clay": ("white_plaster_02", 3.0, (0.78, 0.66, 0.50), 1, 0),
    "galv": (None, 1, (0.46, 0.48, 0.49), 0.5, 0.35),
    "pipe_teal": (None, 1, (0.03, 0.27, 0.25), 0.55, 0.1),
    "yellow": (None, 1, (0.75, 0.48, 0.03), 0.6, 0.0),
}
# Materials the dome, lamps and round things should shade smoothly.
SMOOTH = {"plaster", "lamp", "metal", "rubber", "white", "terracotta", "stone_dark", "iron", "bark"}
MATS = {}


def material(name):
    if name in MATS:
        return MATS[name]
    folder, _, tint, rough, metal = SPEC[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Base Color"].default_value = (*tint, 1)
    # The game matches materials by name and applies the shared texture sets,
    # so the .glb stays small. Textures are wired here only for previews.
    if folder and SHOT:
        def image(file, colour):
            n = nodes.new("ShaderNodeTexImage")
            n.image = bpy.data.images.load(str(TEX / f"{folder}-{file}.webp"), check_existing=True)
            n.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
            return n
        mix = nodes.new("ShaderNodeMixRGB")
        mix.blend_type, mix.inputs[0].default_value, mix.inputs[2].default_value = "MULTIPLY", 1, (*tint, 1)
        links.new(image("c", True).outputs[0], mix.inputs[1])
        links.new(mix.outputs[0], bsdf.inputs["Base Color"])
        bump = nodes.new("ShaderNodeNormalMap")
        links.new(image("n", False).outputs[0], bump.inputs["Color"])
        links.new(bump.outputs[0], bsdf.inputs["Normal"])
    MATS[name] = m
    return m


# ---------------------------------------------------------------- mesh helpers
GROUPS = {}  # material name -> list of (verts, faces)
UVS = {}  # material name -> {index in GROUPS[name]: own UV per vertex}, filled by add(uv=...)


def add(mat, verts, faces, matrix=Matrix(), uv=None):
    """`uv`: optional (u, v) per vertex, divided by the material's tile size like the automatic ones."""
    parts = GROUPS.setdefault(mat, [])
    if uv:
        UVS.setdefault(mat, {})[len(parts)] = uv
    parts.append(([matrix @ Vector(v) for v in verts], faces))


def box(mat, size, at, matrix=Matrix()):
    x, y, z = (s / 2 for s in size)
    v = [(at[0] + a * x, at[1] + b * y, at[2] + c * z) for c in (-1, 1) for b in (-1, 1) for a in (-1, 1)]
    add(mat, v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], matrix)


def curve_slab(mat, outer, holes, depth, matrix):
    """A flat slab with real holes in it: outer loop and holes in local (x, z), thickness along y."""
    cu = bpy.data.curves.new("slab", "CURVE")
    cu.dimensions, cu.fill_mode, cu.extrude = "2D", "BOTH", depth / 2
    for loop in (outer, *holes):
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for p, (x, z) in zip(sp.points, loop):
            p.co = (x, z, 0, 1)
        sp.use_cyclic_u = True
    ob = bpy.data.objects.new("slab", cu)
    scene.collection.objects.link(ob)
    me = ob.to_mesh()
    stand = matrix @ Matrix.Rotation(math.pi / 2, 4, "X")
    add(mat, [v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons], stand)
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)


def arch(x, z, w, h, pointed=0.0, n=9):
    """Window outline: straight sides, then a round (0) to pointed (1) arch. (x, z) = bottom centre."""
    r = w / 2
    rise = r * (1 + 0.45 * pointed)
    spring = z + h - rise
    pts = [(x - r, z), (x + r, z)]
    for i in range(n * 2 + 1):
        t = i / (n * 2)
        a = math.pi * t
        px = r * math.cos(a)
        # Blend a semicircle with a sharper profile that meets at a point.
        pz = rise * ((1 - pointed) * math.sin(a) + pointed * (1 - abs(math.cos(a)) ** 1.55))
        pts.append((x + px, spring + pz))
    return pts


def rect(x, z, w, h):
    return [(x - w / 2, z), (x + w / 2, z), (x + w / 2, z + h), (x - w / 2, z + h)]


def poly(mat, pts, z, thickness=0.0):
    v = [(x, -y, z) for x, y in pts]
    area = sum(v[i][0] * v[(i + 1) % len(v)][1] - v[(i + 1) % len(v)][0] * v[i][1] for i in range(len(v)))
    if area < 0:
        v.reverse()
    n = len(v)
    faces = [tuple(range(n))]
    if thickness:
        v += [(x, y, z - thickness) for x, y, z in v]
        faces += [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    add(mat, v, faces)


def clip(pts, origin, normal, dist):
    """Keep the part of a polygon where (p - origin) . normal > dist."""
    out = []
    for p, q in zip(pts, pts[1:] + pts[:1]):
        dp, dq = (Vector(p) - origin).dot(normal) - dist, (Vector(q) - origin).dot(normal) - dist
        if dp > 0:
            out.append(tuple(p))
        if dp * dq < 0:
            out.append(tuple(Vector(p).lerp(Vector(q), dp / (dp - dq))))
    return out



def ball(mat, at, r, m):
    v = [(at[0], at[1], at[2] - r), (at[0], at[1], at[2] + r)]
    for i in range(1, 7):
        a = math.pi * i / 7 - math.pi / 2
        v += [(at[0] + r * math.cos(a) * math.cos(math.tau * k / 12), at[1] + r * math.cos(a) * math.sin(math.tau * k / 12), at[2] + r * math.sin(a)) for k in range(12)]
    f = [(0, 2 + (k + 1) % 12, 2 + k) for k in range(12)] + [(1, 62 + k, 62 + (k + 1) % 12) for k in range(12)]
    f += [(2 + i * 12 + k, 2 + i * 12 + (k + 1) % 12, 14 + i * 12 + (k + 1) % 12, 14 + i * 12 + k) for i in range(5) for k in range(12)]
    add(mat, v, f, m)


def ring(mat, at, r0, r1, z0, z1, n=8, m=Matrix()):
    """Flat-topped ring (or disc when r0 is 0) centred on Blender point `at`."""
    v, f = [], []
    for r, z in ((r1, z0), (r1, z1), (r0, z1), (r0, z0)):
        v += [(at[0] + r * math.cos(math.tau * (i + .5) / n), at[1] + r * math.sin(math.tau * (i + .5) / n), at[2] + z) for i in range(n)]
    for k in range(3):
        f += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
    add(mat, v, f, m)


def tube(mat, a, b, r, n=8):
    """Cylinder between two Blender points."""
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
    m, h = Matrix.Translation(a) @ q, (b - a).length
    v = [(r * math.cos(math.tau * i / n), r * math.sin(math.tau * i / n), z) for z in (0, h) for i in range(n)]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    add(mat, v, f, m)


def lathe(mat, prof, n=8, m=Matrix()):
    """Turned shape: (radius, height) pairs from the bottom outside to the top, spun round the local z axis."""
    v, f, rows = [], [], []
    for r, z in prof:
        if r < 1e-4:
            rows.append([len(v)] * n)
            v.append((0, 0, z))
        else:
            rows.append(list(range(len(v), len(v) + n)))
            v += [(r * math.cos(math.tau * (i + .5) / n), r * math.sin(math.tau * (i + .5) / n), z) for i in range(n)]
    for lo, hi in zip(rows, rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            f.append(tuple(dict.fromkeys((lo[i], lo[j], hi[j], hi[i]))))
    add(mat, v, [q for q in f if len(q) > 2], m)


def pipe(mat, pts, r, n=6, m=Matrix()):
    """Round bar swept along Blender points. `r` is one radius or one per point."""
    pts = [Vector(p) for p in pts]
    rad = r if isinstance(r, (list, tuple)) else [r] * len(pts)
    v, f, last = [], [], len(pts) - 1
    side = None
    for k, p in enumerate(pts):
        d = (pts[min(k + 1, last)] - pts[max(k - 1, 0)]).normalized()
        side = side if side is not None else d.orthogonal()
        side = (side - d * side.dot(d)).normalized()
        up = d.cross(side)
        v += [p + (side * math.cos(math.tau * i / n) + up * math.sin(math.tau * i / n)) * rad[k] for i in range(n)]
    for k in range(last):
        f += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
    add(mat, v, f + [tuple(range(n))[::-1], tuple(last * n + i for i in range(n))], m)


# Cast lamp post, measured off a photo: octagonal foot, collars, hub with a turned finial.
LAMP_POST = [(.175, 0), (.175, .05), (.15, .08), (.105, .5), (.125, .53), (.125, .57), (.07, .61), (.05, .7), (.045, 1.16),
             (.058, 1.18), (.058, 1.22), (.04, 1.25), (.038, 1.8), (.05, 1.82), (.05, 1.85), (.036, 1.88), (.034, 2.98),
             (.05, 3.0), (.05, 3.04), (.036, 3.07), (.04, 3.14), (.078, 3.18), (.078, 3.34), (.045, 3.39), (.028, 3.45),
             (.05, 3.49), (.05, 3.53), (.02, 3.58), (.014, 3.72), (0, 3.75)]
LAMP_SHADE = [(.11, 2.985), (.168, 2.98), (.165, 2.99), (.115, 3.02), (.098, 3.07), (.062, 3.13), (.03, 3.155), (.036, 3.185), (.018, 3.21)]
LAMP_GLASS = [(0, 2.84), (.05, 2.85), (.092, 2.885), (.112, 2.94), (.112, 2.985)]


def lamp_post(x, z, yaw=0.0, base=0.0):
    """Black cast twin-lamp garden post. Returns its two light points for the manifest."""
    at = Matrix.Translation((x, -z, base)) @ Matrix.Rotation(yaw, 4, "Z")
    lathe("iron", LAMP_POST, 8, at)
    lights = []
    for s in (-1, 1):
        arm = [(.06, 3.2), (.13, 3.2), (.175, 3.26), (.225, 3.345), (.3, 3.39), (.37, 3.365), (.412, 3.29), (.42, 3.2)]
        pipe("iron", [(s * a, 0, h) for a, h in arm], 0.015, 6, at)
        for cx, cz, r, a0, a1 in ((.13, 3.155, .042, 1.5, -3.6), (.365, 3.275, .036, .4, -3.9)):  # curled scrolls
            curl = [(a0 + (a1 - a0) * i / 6, r * (1 - .09 * i)) for i in range(7)]
            pipe("iron", [(s * (cx + q * math.cos(a)), 0, cz + q * math.sin(a)) for a, q in curl], 0.009, 4, at)
        head = at @ Matrix.Translation((s * 0.42, 0, 0))
        lathe("iron", LAMP_SHADE, 12, head)
        lathe("lamp", LAMP_GLASS, 12, head)
        p = at @ Vector((s * 0.42, 0, 2.98))
        lights.append([round(p.x, 2), round(p.z, 2), round(-p.y, 2)])
    return lights


def solid(x, z, w, d, h, r=0.0, y=0.0):
    """Manifest entry for something people cannot walk through (w along x before turning by r)."""
    return {"x": round(x, 2), "z": round(z, 2), "w": round(w, 2), "d": round(d, 2), "h": round(h, 2), "r": round(r, 4), "y": round(y, 2)}


def bench(x, z, yaw):
    """Teal slatted bench on concrete legs."""
    m = Matrix.Translation((x, -z, 0.17)) @ Matrix.Rotation(yaw, 4, "Z")
    for k in range(3):
        box("bench", (1.5, 0.12, 0.045), (0, -0.05 - k * 0.14, 0.43), m)
    for k in range(3):
        box("bench", (1.5, 0.045, 0.12), (0, 0.07 + k * 0.035, 0.56 + k * 0.14), m)
    for s in (-0.55, 0.55):
        box("stone", (0.09, 0.07, 0.86), (s, 0.1, 0.43), m)
        box("stone", (0.09, 0.07, 0.42), (s, -0.32, 0.21), m)
        box("stone", (0.09, 0.42, 0.07), (s, -0.12, 0.38), m)


# ---------------------------------------------------------------- finish
def finish(part, manifest=None):
    """Merge by material, unwrap at world scale, then export (or render SHOT)."""
    for mat, parts in GROUPS.items():
        verts, faces, base, own = [], [], 0, {}
        for k, (v, f) in enumerate(parts):
            own.update({base + i: w for i, w in enumerate(UVS.get(mat, {}).get(k, ()))})
            verts += v
            faces += [tuple(i + base for i in face) for face in f]
            base += len(v)
        me = bpy.data.meshes.new(mat)
        me.from_pydata([tuple(v) for v in verts], [], faces)
        me.validate()
        uv, tile = me.uv_layers.new(name="UVMap").data, SPEC[mat][1]
        for p in me.polygons:
            n = p.normal
            flat = Vector((n.x, n.y))  # wall-aligned axis keeps bricks straight on angled walls
            for li in p.loop_indices:
                c = me.vertices[me.loops[li].vertex_index].co
                w = own.get(me.loops[li].vertex_index)
                if w:
                    uv[li].uv = (w[0] / tile, w[1] / tile)
                elif abs(n.z) > 0.7 or flat.length < 1e-4:
                    uv[li].uv = (c.x / tile, c.y / tile)
                else:
                    h = flat.normalized()
                    uv[li].uv = ((-h.y * c.x + h.x * c.y) / tile, c.z / tile)
        ob = bpy.data.objects.new(mat, me)
        ob.data.materials.append(material(mat))
        scene.collection.objects.link(ob)
        if mat in SMOOTH:
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(35))
    tris = sum(len(p.vertices) - 2 for o in scene.objects if o.type == "MESH" for p in o.data.polygons)
    print("RESULT", part, "triangles", tris, "materials", len(GROUPS))
    if SHOT:
        return _shot()
    OUT.mkdir(parents=True, exist_ok=True)
    data = {"part": part, "lawns": [], "plants": [], "pools": [], "lamps": [], "solids": [], **(manifest or {})}
    text = json.dumps(data, separators=(",", ":"), default=list)
    (OUT / f"{part}.json").write_text(text, encoding="utf-8")
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{part}.glb"), export_format="GLB", export_yup=True,
                              export_materials="EXPORT", export_tangents=False,
                              export_draco_mesh_compression_enable=True, export_draco_position_quantization=16,
                              export_draco_texcoord_quantization=14)
    print("RESULT", part, "bytes", (OUT / f"{part}.glb").stat().st_size)


def _shot():
    x, y, z, tx, ty, tz = (float(v) for v in os.environ["CAM"].split(","))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens, cam.data.clip_end = 26, 900
    cam.location = (x, -z, y)
    cam.rotation_euler = (Vector((tx, -tz, ty)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 4, 0.02, (0.9, 0, 0.7)
    scene.collection.objects.link(sun)
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.7, 0.95, 1)
    scene.render.resolution_x, scene.render.resolution_y = 1100, 640
    scene.render.filepath = SHOT
    bpy.ops.render.render(write_still=True)
