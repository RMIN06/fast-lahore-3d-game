"""A young woman in a long maxi dress: public/world/people/student_f5.glb, out of the finished student_f1.

    blender -b --factory-startup -P art/people_maxi.py -- [--write]

Head scarf, sleeves and bodice stay. Below the waist the kameez with its side slits is taken off and a wide
closed skirt is sewn on that falls to the shoes. Each side of it goes with its own leg, so no step can come
through. The shalwar stays underneath, drawn in. Same picture, same 59 bones. Own work, as art/people.py.
"""
import json, math, pathlib, sys
import bmesh, bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

REPO = pathlib.Path(__file__).resolve().parent.parent
OUT = REPO / "public/world/people"
ID, FROM = "student_f5", "student_f1"
TINT = ["#1f3a4d", "#5c1a30", "#3d4a3a", "#4d3b49", "#7f8a96"]
WAIST, HEM = 0.96, 0.075  # where the skirt begins and ends (m)
WIDE = (0.285, 0.275, 0.21)  # half the width of the hem, and its depth behind and in front (m)
ROWS, FOLDS, DEEP = (13, 6, 4), 11, 0.011
HIDDEN = (0.33, 0.3, 0.3)  # this share of the triangles of the shalwar stays: nobody sees it
CLOTH = (0.475, 0.685, 0.715, 0.85)  # a piece of plain cloth in the picture whose folds run up and down

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(OUT / f"{FROM}.glb"))
for o in [o for o in bpy.data.objects if o.name.startswith("Icosphere")]:
    bpy.data.objects.remove(o)
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
lods = sorted((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: o.name)
ease = lambda t: (lambda t: t * t * (3 - 2 * t))(min(max(t, 0.0), 1.0))
knee = rig.data.bones["calf_l"].head_local.z
counts = []


def mask_of(bm):
    vc = bm.verts.layers.float_color.active or bm.verts.layers.color.active
    lc = bm.loops.layers.float_color.active or bm.loops.layers.color.active
    return lambda v: v[vc] if vc else v.link_loops[0][lc]


def pieces_of(bm):
    """The points of the shalwar and of the kameez."""
    mask = mask_of(bm)
    # Pieces that hang together: the shalwar is the one that reaches the shoes.
    piece, pieces = {}, []
    spot = {}
    for v in bm.verts:
        if mask(v)[2] > 0.5:
            spot.setdefault(tuple(round(c * 5000) for c in v.co), []).append(v)
    for v in bm.verts:
        if mask(v)[2] < 0.5 or v in piece:
            continue
        pieces.append([])
        todo = [v]
        piece[v] = len(pieces) - 1
        while todo:
            a = todo.pop()
            pieces[-1].append(a)
            for b in [e.other_vert(a) for e in a.link_edges] + spot[tuple(round(c * 5000) for c in a.co)]:
                if b not in piece:
                    piece[b] = len(pieces) - 1
                    todo.append(b)
    return ({v for p in pieces if min(v.co.z for v in p) < 0.2 for v in p},
            {v for p in pieces if max(v.co.z for v in p) > 1.2 for v in p})


for level, ob in enumerate(lods):
    me = ob.data
    group = {g.name: g.index for g in ob.vertex_groups}
    arm = {i for n, i in group.items() if n.startswith(("upperarm", "lowerarm", "hand", "clavicle"))}
    keep = KDTree(len(me.loops))
    for p in me.polygons:
        for l in p.loop_indices:  # a little inside the face, so that both sides of a seam keep their own light
            keep.insert(me.vertices[me.loops[l].vertex_index].co.lerp(p.center, 0.02), l)
    keep.balance()
    light = [Vector(n.vector) for n in me.corner_normals]

    bm = bmesh.new()
    bm.from_mesh(me)
    hidden = ob.vertex_groups.new(name="hidden")
    below = pieces_of(bm)[0]
    hidden.add([v.index for v in below], 1.0, "REPLACE")
    share = sum(all(v in below for v in f.verts) for f in bm.faces) / len(bm.faces)
    bm.free()
    bpy.context.view_layer.objects.active = ob
    d = ob.modifiers.new("fewer", "DECIMATE")
    d.ratio, d.vertex_group, d.vertex_group_factor = 1 - share * (1 - HIDDEN[level]), "hidden", 1000
    bpy.ops.object.modifier_move_to_index(modifier="fewer", index=0)
    bpy.ops.object.modifier_apply(modifier="fewer")
    ob.vertex_groups.remove(ob.vertex_groups["hidden"])
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    dl, uv = bm.verts.layers.deform.active, bm.loops.layers.uv.active
    vc = bm.verts.layers.float_color.active or bm.verts.layers.color.active
    lc = bm.loops.layers.float_color.active or bm.loops.layers.color.active
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    mask = mask_of(bm)
    legs, dress = pieces_of(bm)
    body = lambda v: v in dress and sum(w for i, w in v[dl].items() if i in arm) < 0.5
    torso = [f for f in bm.faces if all(body(v) for v in f.verts)]
    inside = [e for e in {e for f in torso for e in f.edges}]
    bmesh.ops.bisect_plane(bm, geom=torso + inside + list({v for f in torso for v in f.verts}), dist=1e-5, plane_co=(0, 0, WAIST), plane_no=(0, 0, 1))
    hips = [f for f in bm.faces if f.calc_center_median().z < WAIST - 1e-5 and mask(f.verts[0])[2] > 0.5 and not any(v in legs for v in f.verts)
            and all(sum(w for i, w in v[dl].items() if i in arm) < 0.5 for v in f.verts)]
    bmesh.ops.delete(bm, geom=hips, context="FACES")
    ring = sorted({v for e in bm.edges if e.is_boundary and all(abs(v.co.z - WAIST) < 1e-4 for v in e.verts) for v in e.verts if v not in legs}, key=lambda v: math.atan2(v.co.y, v.co.x))
    # One seam around, points at the same place only once.
    seam = [v for i, v in enumerate(ring) if (v.co - ring[i - 1].co).length > 2e-4]
    n = len(seam)
    mid = Vector((0, sum(v.co.y for v in seam) / n, 0))
    for v in legs:
        side = "r" if v.co.x > 0 else "l"
        a, b = rig.data.bones[f"calf_{side}"].head_local, rig.data.bones[f"calf_{side}"].tail_local
        t = ease((0.88 - v.co.z) / 0.25) * 0.58
        v.co.x += (a.x + (b.x - a.x) * (a.z - v.co.z) / max(a.z - b.z, 0.1) * (v.co.z < a.z) - v.co.x) * t
        v.co.y += (a.y + (b.y - a.y) * (a.z - v.co.z) / max(a.z - b.z, 0.1) * (v.co.z < a.z) - v.co.y) * t
    grey = mask(seam[0]).copy()
    rows = [seam]
    smooth = {}
    angles = [math.atan2(v.co.y - mid.y, v.co.x) for v in seam]
    for r in range(1, ROWS[level] + 1):
        t = r / ROWS[level]
        z = WAIST + (HEM - WAIST) * t
        row = []
        for v, a in zip(seam, angles):
            g = math.sin(a * FOLDS) * DEEP * ease(t * 1.6) * (level < 2)
            out = Vector((math.cos(a) * (WIDE[0] + g * 2), mid.y + math.sin(a) * ((WIDE[2] if a > 0 else WIDE[1]) + g * 2), z))
            s = t ** 1.35
            # Wide over the hips at once, then straight down.
            hips_ = Vector((math.cos(a) * 0.2, mid.y + math.sin(a) * (0.125 if a > 0 else 0.145), z))
            near = Vector((v.co.x, v.co.y, z)).lerp(hips_, ease(t / 0.22))
            w = bm.verts.new(near.lerp(out, s))
            if vc:
                w[vc] = grey
            x = ease((w.co.x + 0.09) / 0.18)
            down = ease((WAIST - 0.02 - z) / 0.26)
            low = ease((knee + 0.16 - z) / 0.32) * 0.92
            old = v[dl]
            for i, q in old.items():
                w[dl][i] = q * (1 - down)
            for side, share in (("r", x), ("l", 1 - x)):
                for bone, part in (("thigh", 1 - low), ("calf", low)):
                    i = group[f"{bone}_{side}"]
                    w[dl][i] = w[dl].get(i, 0) + share * part * down
            row.append(w)
        rows.append(row)
    u0, u1, v0, v1 = CLOTH
    for r in range(ROWS[level]):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((rows[r][i], rows[r + 1][i], rows[r + 1][j], rows[r][j]))
            f.smooth = True
            for l, (k, q) in zip(f.loops, ((i, r), (i, r + 1), (i + 1, r + 1), (i + 1, r))):
                u = (k / n * 4) % 2 if k < n else 0.0
                u = 2 - u if u > 1 else u
                l[uv].uv = (u0 + (u1 - u0) * u, v1 + (v0 - v1) * q / ROWS[level])
                if lc:
                    l[lc] = grey
    skirt = {v for row in rows[1:] for v in row}
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.normal_update()
    new = [v in skirt for v in bm.verts]
    shade = [v.normal.copy() for v in bm.verts]
    at_seam = [abs(v.co.z - WAIST) < 1e-4 and v in set(seam) for v in bm.verts]
    bm.to_mesh(me)
    bm.free()
    normals = []
    for p in me.polygons:
        for l in p.loop_indices:
            i = me.loops[l].vertex_index
            if new[i] or at_seam[i]:
                normals.append(shade[i])
            else:
                normals.append(light[keep.find(me.vertices[i].co.lerp(p.center, 0.02))[1]])
    me.normals_split_custom_set(normals)
    counts.append(len(me.polygons))
    print("RESULT level", level, "seam", n, "triangles", counts[-1], "lowest", round(min(v.co.z for v in me.vertices), 3))

rig.name = rig.data.name = ID
# The folds need half as many pixels as the colours: both outfits together stay within the size of the game.
for im in bpy.data.images:
    if im.name.startswith("normal_map") and im.size[0]:
        im.scale(im.size[0] // 2, im.size[1] // 2)
bpy.ops.export_scene.gltf(filepath=str(OUT / f"{ID}.glb"), export_format="GLB", export_animations=False, export_image_format="WEBP", export_image_quality=84, export_skins=True,
                          export_extras=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                          export_draco_generic_quantization=10, export_draco_color_quantization=8, export_def_bones=False)
size = (OUT / f"{ID}.glb").stat().st_size
print("RESULT", size)
if "--write" in sys.argv:
    info = REPO / "src/realism/people.json"
    table = json.loads(info.read_text(encoding="utf-8"))
    entry = {**table[FROM], "triangles": counts, "bytes": size, "tint": TINT, "arms": -5}
    out = {}
    for k, v in table.items():
        if k != ID:
            out[k] = v
        if k == "student_f4":
            out[ID] = entry
    info.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
