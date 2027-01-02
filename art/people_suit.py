"""A young man in a two-piece suit: public/world/people/student_m6.glb, out of two finished people.

    blender -b --factory-startup -P art/people_suit.py -- [preview.png]

The suit, shirt, tie and shoes of the teacher; head, hair and hands of student_m1, moved to the teacher's
joints. Both bodies have the same 59 bones. One picture 2048 x 1024: the teacher's on the left, the
student's on the right, and only what is worn is kept in either. All own work on the sources of art/people.py.
"""
import json, pathlib, sys
import bpy
import numpy as np

REPO = pathlib.Path(__file__).resolve().parent.parent
OUT = REPO / "public/world/people"
ID, SUIT, HEAD = "student_m6", "teacher", "student_m1"
TINT = ["#26344f", "#3a3d44", "#5a4c3e", "#2f4a3c"]

bpy.ops.wm.read_factory_settings(use_empty=True)


def load(name):
    before, pics = set(bpy.data.objects), set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=str(OUT / f"{name}.glb"))
    new = set(bpy.data.objects) - before
    extra = {o for o in new if o.name.startswith("Icosphere")}
    new -= extra
    for o in extra:
        bpy.data.objects.remove(o)
    rig = next(o for o in new if o.type == "ARMATURE")
    lods = sorted((o for o in new if o.type == "MESH"), key=lambda o: o.name)
    images = {("normal" if "normal" in i.name else "colour"): i for i in set(bpy.data.images) - pics if i.size[0] > 8}
    return rig, lods, images


def arrays(ob):
    me = ob.data
    n = len(me.vertices)
    V, N = np.empty(n * 3), np.empty(n * 3)
    me.vertices.foreach_get("co", V)
    me.vertices.foreach_get("normal", N)
    F = np.array([p.vertices[:] for p in me.polygons])
    names = [g.name for g in ob.vertex_groups]
    W = np.zeros((n, len(names)))
    for v in me.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    loops = np.empty(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get("uv", loops)
    corners = np.empty(len(me.corner_normals) * 3)
    me.corner_normals.foreach_get("vector", corners)
    c = me.color_attributes[0]
    M = np.empty(len(c.data) * 4)
    c.data.foreach_get("color", M)
    M = M.reshape(-1, 4)
    L = np.array([p.loop_indices[:] for p in me.polygons])
    if c.domain == "POINT":
        M = M[F.ravel()].reshape(len(F), 3, 4)
    else:
        M = M[L]
    return dict(V=V.reshape(-1, 3), F=F, W=W, names=names, UV=loops.reshape(-1, 2)[L], N=corners.reshape(-1, 3)[L], M=M)


def joints(rig):
    return {b.name: np.array(rig.matrix_world @ b.head_local) for b in rig.data.bones}


def part(a, of):
    return sum(a["W"][:, i] for i, n in enumerate(a["names"]) if of(n))


rig, suit, pic_a = load(SUIT)
rig_b, head, pic_b = load(HEAD)
A, B = joints(rig), joints(rig_b)
is_head = lambda n: n in ("head", "jaw", "eye_l", "eye_r", "lid_l", "lid_r")
is_hand = lambda n: n.startswith("hand") or n.split("_")[0] in ("index", "middle", "ring", "pinky", "thumb")

parts = []
# Two heads' worth of detail is too much for one person: the cloth of the nearest level gets a little coarser.
me = suit[0].data
cloth = {me.loops[l].vertex_index for p in me.polygons for l in p.loop_indices
         if me.color_attributes[0].data[me.loops[l].vertex_index if me.color_attributes[0].domain == "POINT" else l].color[2] > 0.5}
suit[0].vertex_groups.new(name="cloth").add(list(cloth), 1.0, "REPLACE")
bpy.context.view_layer.objects.active = suit[0]
d = suit[0].modifiers.new("fewer", "DECIMATE")
d.ratio, d.vertex_group, d.vertex_group_factor = 0.90, "cloth", 1000
bpy.ops.object.modifier_move_to_index(modifier="fewer", index=0)
bpy.ops.object.modifier_apply(modifier="fewer")
suit[0].vertex_groups.remove(suit[0].vertex_groups["cloth"])

for oa, ob in zip(suit, head):
    a, b = arrays(oa), arrays(ob)
    # Off the teacher: everything of the head (hair, eyes, glasses and moustache as well), and all skin.
    f = a["F"]
    up = part(a, is_head)[f].mean(1) > 0.5
    a["use"] = ~(up | (a["M"][..., 1].mean(1) > 0.5))
    # On from the student: the head, and the skin of neck and hands.
    g = b["F"]
    skin = b["M"][..., 1].mean(1) > 0.5
    up = part(b, is_head)[g].mean(1) > 0.5
    # The neck below the collar is under the shirt.
    deep = b["V"][g][..., 2].mean(1) < B["neck_01"][2] - 0.075
    b["use"] = (up | skin) & ~(deep & (part(b, is_hand)[g].mean(1) < 0.5) & (np.abs(b["V"][g][..., 0]).mean(1) < 0.25))
    move = sum(b["W"][:, i:i + 1] * (A[n] - B[n]) for i, n in enumerate(b["names"]))
    b["V"] = b["V"] + move
    # The neck goes down inside the collar.
    neck = part(b, lambda n: n.startswith(("neck", "spine", "clavicle")))
    mid = A["neck_01"]
    low = np.clip((A["head"][2] - b["V"][:, 2]) / (A["head"][2] - mid[2]), 0, 1)[:, None] * (neck[:, None] > 0.02) * (np.abs(b["V"][:, :1]) < 0.12)
    b["V"][:, :2] -= (b["V"][:, :2] - mid[:2]) * 0.06 * low
    parts.append((oa, a, b))

# ---------------------------------------------------------------- one picture for both

SIZE = 1024


def pixels(image):
    p = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(p)
    return p.reshape(image.size[1], image.size[0], 4)


def worn(k):
    """Which parts of the old picture are still used, with a margin."""
    m = np.zeros((SIZE, SIZE), bool)
    for p in parts:
        d = p[k]
        for t in d["UV"][d["use"]] * SIZE:
            lo, hi = np.floor(t.min(0)).astype(int) - 5, np.ceil(t.max(0)).astype(int) + 5
            m[max(lo[1], 0):hi[1], max(lo[0], 0):hi[0]] = True
    return m


mask = np.hstack([worn(1), worn(2)])
made = {}
for kind, flat in (("colour", (0.5, 0.5, 0.5, 1)), ("normal", (0.5, 0.5, 1, 1))):
    both = np.hstack([pixels(pic_a[kind]), pixels(pic_b[kind])])
    both[~mask] = flat
    im = bpy.data.images.new(f"{kind}_map_suit", SIZE * 2, SIZE, alpha=True, is_data=kind == "normal")
    im.pixels.foreach_set(both.ravel())
    im.file_format = "PNG"
    im.pack()
    made[kind] = im
material = suit[0].data.materials[0]
for node in material.node_tree.nodes:
    if node.type == "TEX_IMAGE":
        node.image = made["normal" if "normal" in node.image.name else "colour"]

# ---------------------------------------------------------------- one mesh of each level

counts, top = [], 0
for ob, a, b in parts:
    names = a["names"]
    order = [names.index(n) for n in b["names"]]
    wb = np.zeros((len(b["V"]), len(names)))
    wb[:, order] = b["W"]
    V = np.vstack([a["V"], b["V"]])
    W = np.vstack([a["W"], wb])
    F = np.vstack([a["F"][a["use"]], b["F"][b["use"]] + len(a["V"])])
    UV = np.vstack([a["UV"][a["use"]] * [0.5, 1], b["UV"][b["use"]] * [0.5, 1] + [0.5, 0]])
    N = np.vstack([a["N"][a["use"]], b["N"][b["use"]]])
    M = np.vstack([a["M"][a["use"]], b["M"][b["use"]]])
    ids, F = np.unique(F, return_inverse=True)
    F = F.reshape(-1, 3)
    V, W = V[ids], W[ids]
    me = bpy.data.meshes.new(ob.data.name)
    me.from_pydata(V.tolist(), [], F.tolist())
    me.materials.append(material)
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", UV.reshape(-1))
    c = me.color_attributes.new("MASK", "FLOAT_COLOR", "CORNER")
    c.data.foreach_set("color", M.reshape(-1))
    me.color_attributes.active_color = c
    me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
    me.normals_split_custom_set(N.reshape(-1, 3).tolist())
    ob.data = me
    ob.vertex_groups.clear()
    for i, n in enumerate(names):
        g = ob.vertex_groups.new(name=n)
        for v in np.nonzero(W[:, i] > 0.002)[0]:
            g.add([int(v)], float(W[v, i]), "REPLACE")
    counts.append(len(F))
    top = max(top, float(V[:, 2].max()))

for o in [rig_b, *head]:
    bpy.data.objects.remove(o)
rig.name = rig.data.name = ID
# The folds need half as many pixels as the colours: both outfits together stay within the size of the game.
for im in bpy.data.images:
    if im.name.startswith("normal_map") and im.size[0]:
        im.scale(im.size[0] // 2, im.size[1] // 2)
bpy.ops.export_scene.gltf(filepath=str(OUT / f"{ID}.glb"), export_format="GLB", export_animations=False, export_image_format="WEBP", export_image_quality=84, export_skins=True,
                          export_extras=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                          export_draco_generic_quantization=10, export_draco_color_quantization=8, export_def_bones=False)
size = (OUT / f"{ID}.glb").stat().st_size
info = REPO / "src/realism/people.json"
table = json.loads(info.read_text(encoding="utf-8"))
was = table[HEAD]
entry = {"height": table[SUIT]["height"], "skin": was["skin"], "triangles": counts, "bytes": size, "tint": TINT, "arms": table[SUIT]["arms"]}
print("RESULT", counts, size, "top", round(top, 3), "head moved", (A["head"] - B["head"]).round(4).tolist(), "eyes", (A["eye_l"] - B["eye_l"]).round(4).tolist())
if "--write" in sys.argv:
    out = {}
    for k, v in table.items():
        if k != ID:
            out[k] = v
        if k == "student_m5":
            out[ID] = entry
    info.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
