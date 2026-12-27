"""Build one invented person: public/world/people/<id>.glb with three LODs, one atlas and the shared skeleton.

    blender -b --factory-startup -P art/people.py -- <id> [preview prefix]

Run art/people_clips.py once first (it writes the shared rest pose). The vertex colour carries material
data, not colour: R roughness, G skin, B takes the outfit tint. Tinted cloth is baked in neutral grey.
"""
import pathlib, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from human import *
from people_data import PEOPLE, RELAXED
from people_wear import *
from people_thin import collapse, corners, rebuild, settle, thin, triangles
from bpy_extras.mesh_utils import mesh_linked_uv_islands

ID, *REST_ARGS = sys.argv[sys.argv.index("--") + 1:]
P = PEOPLE[ID]
ATLAS = 1024
NEUTRAL = 0.72  # linear grey that tinted cloth is baked in
T0 = time.time()
start()
HUMAN, _ = services()
scene = bpy.context.scene


def lin(c):
    """'#rrggbb' or an sRGB triple to linear."""
    c = np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]) if isinstance(c, str) else np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def say(*a):
    print("RESULT", ID, f"{time.time() - T0:.0f}s", *a, flush=True)


# ---------------------------------------------------------------- small mesh tools


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def keep_faces(ob, mask):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f, k in zip(list(bm.faces), mask) if not k], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def face_info(ob):
    """Per face: centre and mean UV (v counted from the top of the picture)."""
    me = ob.data
    V = co(ob)
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    C = np.array([V[list(p.vertices)].mean(0) for p in me.polygons])
    U = np.array([uv[p.loop_start:p.loop_start + p.loop_total].mean(0) for p in me.polygons])
    U[:, 1] = 1 - U[:, 1]
    return C, U


def split(ob, mask, name):
    """Move the masked faces into a new object."""
    new = ob.copy()
    new.data = ob.data.copy()
    scene.collection.objects.link(new)
    new.name = name
    keep_faces(new, mask)
    keep_faces(ob, ~np.asarray(mask))
    return new


def loose_parts(ob):
    """Face labels by connected piece."""
    n = len(ob.data.vertices)
    root = list(range(n))

    def find(a):
        while root[a] != a:
            root[a] = root[root[a]]
            a = root[a]
        return a

    for e in ob.data.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        root[a] = b
    return np.array([find(p.vertices[0]) for p in ob.data.polygons])


def attribute(ob, name, values):
    a = ob.data.attributes.get(name) or ob.data.attributes.new(name, "FLOAT", "POINT")
    a.data.foreach_set("value", np.asarray(values, np.float32))


def apply_modifier(ob, md):
    bpy.context.view_layer.objects.active = ob
    with bpy.context.temp_override(object=ob, active_object=ob):
        bpy.ops.object.modifier_apply(modifier=md.name)


def decimate(ob, target, protect=None):
    """Collapse to a triangle count; `protect` (0..1 per vertex) keeps detail."""
    now = tris(ob)
    if now <= target:
        return
    for _ in range(8):
        now = tris(ob)
        if now <= target * 1.02:
            break
        md = ob.modifiers.new("dec", "DECIMATE")
        md.ratio = target / now
        md.use_collapse_triangulate = True
        if ob.vertex_groups.get("dec"):
            md.vertex_group = "dec"
            md.vertex_group_factor = 1.0
        apply_modifier(ob, md)


def set_dec(ob, protect):
    g = ob.vertex_groups.get("dec") or ob.vertex_groups.new(name="dec")
    for i, p in enumerate(protect):
        g.add([i], float(1 - p), "REPLACE")


# ---------------------------------------------------------------- textures and bake materials
IMAGES = {}


def picture(path, size=1024, patch=None, colour=True):
    key = (str(path), size)
    if key not in IMAGES:
        im = bpy.data.images.load(str(path), check_existing=False)
        if max(im.size) > size:
            im.scale(size, size)
        if patch:  # paint brand labels over with the cloth next to them (u0, v0, u1, v1 from the top left)
            w, h = im.size
            a = np.empty(w * h * 4, np.float32)
            im.pixels.foreach_get(a)
            a = a.reshape(h, w, 4)[::-1].copy()
            for u0, v0, u1, v1 in patch:
                x0, x1, y0, y1 = int(u0 * w), int(u1 * w), int(v0 * h), int(v1 * h)
                a[y0:y1, x0:x1] = a[y1 + 2:y1 + 2 + (y1 - y0), x0:x1]
            im.pixels.foreach_set(a[::-1].ravel())
        im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        im.pack()
        IMAGES[key] = im
    return IMAGES[key]


def average(path, mask=None):
    """Mean linear colour of a picture (over a uv box, from the top left)."""
    im = picture(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[::-1]
    if mask:
        u0, v0, u1, v1 = mask
        a = a[int(v0 * h):int(v1 * h), int(u0 * w):int(u1 * w)]
    ok = a[..., 3] > 0.5
    return lin(a[ok][:, :3]).mean(0)


class Mat:
    """Node material that can be switched between colour, alpha and normal baking."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.n, self.l = self.m.node_tree.nodes, self.m.node_tree.links
        self.n.clear()
        self.out = self.n.new("ShaderNodeOutputMaterial")
        self.emit = self.n.new("ShaderNodeEmission")
        self.bsdf = self.n.new("ShaderNodeBsdfPrincipled")
        self.uv = self.n.new("ShaderNodeUVMap")
        self.uv.uv_map = "src"
        self.pos = self.n.new("ShaderNodeTexCoord").outputs["Object"]
        self.target = self.n.new("ShaderNodeTexImage")
        self.colour = self.alpha = self.normal = None
        self.card = False  # hair, brows and lashes: pictures on see-through cards

    def image(self, im):
        t = self.n.new("ShaderNodeTexImage")
        t.image = im
        self.l.new(self.uv.outputs[0], t.inputs[0])
        return t

    def value(self, v):
        n = self.n.new("ShaderNodeValue")
        n.outputs[0].default_value = v
        return n.outputs[0]

    def rgb(self, c):
        n = self.n.new("ShaderNodeRGB")
        n.outputs[0].default_value = (*[float(x) for x in c], 1)
        return n.outputs[0]

    def mix(self, a, b, k, mode="MIX"):
        n = self.n.new("ShaderNodeMix")
        n.data_type, n.blend_type, n.clamp_factor = "RGBA", mode, True
        for sock, v in ((n.inputs[0], k), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, (int, float)):
                sock.default_value = v
            elif isinstance(v, (tuple, list, np.ndarray)):
                sock.default_value = (*[float(x) for x in v], 1)
            else:
                self.l.new(v, sock)
        return n.outputs[2]

    def math(self, op, a, b=0.0, c=0.0):
        n = self.n.new("ShaderNodeMath")
        n.operation = op
        for s, v in zip(n.inputs, (a, b, c)):
            if isinstance(v, (int, float)):
                s.default_value = v
            else:
                self.l.new(v, s)
        return n.outputs[0]

    def attr(self, name):
        n = self.n.new("ShaderNodeAttribute")
        n.attribute_name = name
        return n.outputs["Fac"]

    def noise(self, scale, detail=3.0, stretch=(1, 1, 1), warp=0.0):
        mp = self.n.new("ShaderNodeMapping")
        self.l.new(self.pos, mp.inputs[0])
        mp.inputs["Scale"].default_value = stretch
        n = self.n.new("ShaderNodeTexNoise")
        self.l.new(mp.outputs[0], n.inputs["Vector"])
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Distortion"].default_value = scale, detail, warp
        return n.outputs[0]

    def range(self, v, a, b, c=0.0, d=1.0):
        n = self.n.new("ShaderNodeMapRange")
        n.interpolation_type = "SMOOTHSTEP"
        self.l.new(v, n.inputs[0])
        for i, x in enumerate((a, b, c, d)):
            n.inputs[i + 1].default_value = x
        return n.outputs[0]

    def saturate(self, c, s, v=1.0):
        n = self.n.new("ShaderNodeHueSaturation")
        n.inputs["Saturation"].default_value, n.inputs["Value"].default_value = s, v
        self.l.new(c, n.inputs["Color"])
        return n.outputs[0]

    def nmap(self, im, strength=1.0):
        t, m = self.image(im), self.n.new("ShaderNodeNormalMap")
        m.uv_map = "src"
        m.inputs[0].default_value = strength
        self.l.new(t.outputs[0], m.inputs[1])
        return m.outputs[0]

    def bump(self, height, distance, base=None, strength=1.0):
        b = self.n.new("ShaderNodeBump")
        b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = strength, distance
        self.l.new(height, b.inputs["Height"])
        if base is not None:
            self.l.new(base, b.inputs["Normal"])
        return b.outputs[0]

    def ao(self, amount, distance=0.07, lift=None):
        """Soft shade in corners; none where the attribute `lift` is 1."""
        if lift:
            amount = self.math("MULTIPLY", self.math("SUBTRACT", 1.0, self.attr(lift)), amount)
        a = self.n.new("ShaderNodeAmbientOcclusion")
        a.samples = 1
        a.inputs["Distance"].default_value = distance
        self.colour = self.mix(self.colour, self.mix((0.10, 0.07, 0.06), (1, 1, 1), a.outputs["AO"]), amount, "MULTIPLY")

    def mode(self, kind, image):
        self.target.image = image
        self.n.active = self.target
        self.target.select = True
        if kind == "normal":
            if self.normal is not None:
                self.l.new(self.normal, self.bsdf.inputs["Normal"])
            self.l.new(self.bsdf.outputs[0], self.out.inputs[0])
        else:
            if kind == "colour":
                self.l.new(self.colour, self.emit.inputs[0])
            elif kind == "card" or self.alpha is None:
                for k in list(self.emit.inputs[0].links):
                    self.l.remove(k)
                self.emit.inputs[0].default_value = (*[float(kind == "alpha" or self.card)] * 3, 1)
            else:
                self.l.new(self.alpha, self.emit.inputs[0])
            self.l.new(self.emit.outputs[0], self.out.inputs[0])


PARTS = []  # [object, triangle budget, texel weight]


def dress(ob, mat, rough, budget, density, skin=0.0, tint=0.0, alpha=False):
    ob.data.materials.clear()
    ob.data.materials.append(mat.m)
    for p in ob.data.polygons:
        p.material_index = 0
    c = ob.data.color_attributes.get("MASK") or ob.data.color_attributes.new("MASK", "FLOAT_COLOR", "POINT")
    c.data.foreach_set("color", np.tile(np.array([rough, skin, tint, 1.0], np.float32), len(ob.data.vertices)))
    ob.data.uv_layers[0].name = "src"
    ob["mat"] = mat.m.name
    MATS[mat.m.name] = mat
    PARTS.append([ob, budget, density])


MATS = {}


def plain(ob):
    """One flat colour: every face shares the same little square of the atlas."""
    uv = np.concatenate([np.array([(0, 0), (1, 0), (1, 1), (0, 1)] if len(p.vertices) == 4 else [(0, 0), (1, 0), (0, 1)], np.float32) for p in ob.data.polygons])
    ob.data.uv_layers[0].data.foreach_set("uv", uv.ravel())
    ob["plain"] = 1


def cloth(name, colour=None, ao=None, normal=None, strength=1.0, folds=0.0, weave=0.04, vertical=True, base_image=None, gain=None, sat=1.0, occlusion=0.8):
    """Plain woven cloth; `colour` None means neutral, tinted in the game."""
    m = Mat(name)
    if base_image is not None:
        t = m.image(base_image).outputs[0]
        if sat != 1:
            t = m.saturate(t, sat)
        m.colour = m.mix(t, gain if gain is not None else (1, 1, 1), 1.0, "MULTIPLY")
    else:
        m.colour = m.rgb([NEUTRAL] * 3 if colour is None else lin(colour))
    if ao is not None:
        m.colour = m.mix(m.colour, m.image(ao).outputs[0], 0.75, "MULTIPLY")
    if weave:
        n = m.range(m.noise(260, 2.0), 0.3, 0.7, 1 - weave * 2, 1.0)
        big = m.range(m.noise(9, 3.0), 0.3, 0.7, 1 - weave * 2, 1.0)
        for v in (n, big):
            m.colour = m.mix(m.colour, v, 1.0, "MULTIPLY")
    m.normal = None if normal is None else m.nmap(normal, strength)
    if folds:
        h = m.noise(9, 2.5, (3.2, 3.2, 0.55) if vertical else (0.8, 0.8, 3.0), 0.6)
        m.normal = m.bump(h, folds, m.normal)
        if folds > 0.002:  # stiff goods show no soft shading of folds
            shade = m.range(h, 0.25, 0.75, 0.86, 1.05)
            m.colour = m.mix(m.colour, shade, 1.0, "MULTIPLY")
    if P.get("worn") and name in ("top", "panels", "bottom"):
        # Clothes of a working day in the garden: bleached by the sun in places, dust and soil towards the hems and knees.
        xyz = m.n.new("ShaderNodeSeparateXYZ")
        m.l.new(m.pos, xyz.inputs[0])
        patches = m.range(m.noise(5, 5.0, warp=0.8), 0.4, 0.65)
        m.colour = m.mix(m.colour, m.mix((0.88, 0.87, 0.84), (1.08, 1.07, 1.04), patches), 1.0, "MULTIPLY")
        low = m.math("MAXIMUM", m.range(xyz.outputs[2], 0.42, 0.06), m.math("MULTIPLY", 0.55, m.range(m.math("ABSOLUTE", m.math("SUBTRACT", xyz.outputs[2], float(at("calf_l")[2]))), 0.13, 0.02)))
        soil = m.math("MULTIPLY", low, m.range(m.noise(17, 6.0, warp=1.2), 0.36, 0.62))
        m.colour = m.mix(m.colour, m.mix(m.colour, (0.62, 0.49, 0.36), 1.0, "MULTIPLY"), m.math("MULTIPLY", soil, 0.85))
    # Under a long shirt it is dark, but that cloth shows when the shirt moves: it keeps its own colour.
    m.ao(occlusion, 0.07 if occlusion > 0.5 else 0.02, "under" if name == "bottom" else None)
    return m


# ---------------------------------------------------------------- body
body, rig = make_body(P["macro"], {**P.get("targets", {}), **{k: v * P.get("mood", 1.0) for k, v in RELAXED.items()}})


def asset(kind, folder, name=None):
    ob = HUMAN.add_mhclo_asset(str(MH / kind / folder / f"{name or folder}.mhclo"), body, asset_type=kind, subdiv_levels=0)
    return ob


eyes = asset("eyes", "high-poly")
brow = asset("eyebrows", P["brows"])
lash = asset("eyelashes", "eyelashes01" if P["macro"]["gender"] > 0.5 else "eyelashes02")
hair = asset("hair", P["hair"]) if P.get("hair") else None
suit = asset("clothes", P["suit"])
trousers = asset("clothes", "female_casualsuit01") if P.get("bottom") == "women jeans" else asset("clothes", "male_casualsuit03") if P.get("bottom") == "shalwar" and P["suit"] != "male_casualsuit03" else None
shoes = asset("clothes", P["shoes"]) if P.get("shoes") else None
OBS = [o for o in (body, eyes, brow, lash, hair, suit, trousers, shoes) if o]

joints = heads(body, rig)
C = canonical()
Q = align(joints, C)
X = fk(joints, Q)
groups = {n: group(body, n) for n in ("scalp", "lips", "ears")}
hide = set()
for md in body.modifiers:
    if md.type == "MASK" and md.vertex_group.startswith("Delete"):
        hide |= set(group(body, md.vertex_group).tolist())
face_w = json.loads((pathlib.Path(sys.modules[HUMAN.__module__].__file__).parents[1] / "data/rigs/standard/weights.default.json").read_text())["weights"]
for ob in OBS:
    W = weights(ob)
    if ob is body:
        for bone, src in (("jaw", ("jaw", "special04")), ("lid_l", ("orbicularis03.L",)), ("lid_r", ("orbicularis03.R",))):
            for s in src:
                for v, w in face_w.get(s, []):
                    if v < len(W):
                        W[v, INDEX[bone]] += w
                        W[v, INDEX["head"]] = max(0, W[v, INDEX["head"]] - w)
    V = skin(world_co(ob), tidy(W, 8), joints, Q, X)
    ob.parent = None
    ob.matrix_world = Matrix()
    ob.modifiers.clear()
    if ob.data.shape_keys:
        ob.shape_key_clear()
    set_co(ob, V)
    ob["w"] = 1
    set_weights(ob, tidy(W))
# Feet on the floor, with shoe soles.
floor = co(shoes if shoes else suit)[:, 2].min()
for ob in OBS:
    set_co(ob, co(ob) - [0, 0, floor])
X = X - [0, 0, floor]
X[0] = 0
size = P["tall"] / co(body)[:13380, 2].max()
for ob in OBS:
    set_co(ob, co(ob) * size)
X *= size
joints = X
BV, BW = co(body), weights(body)
BF = [tuple(p.vertices) for p in body.data.polygons if max(p.vertices) < 13380]
fit = Fit(BV[:13380], BF, BW[:13380], joints)
at = fit.at
say("body", "height", round(float(BV[:13380, 2].max()), 3), "hip", round(float(at("pelvis")[2]), 3))

# ---------------------------------------------------------------- face paint: scalp shade, brows, beard
eye = at("eye_l")
lips = BV[groups["lips"]]
mouth = np.array([0, lips[:, 1].min(), lips[:, 2].mean()])
half_mouth = lips[:, 0].max()
V0 = BV[:13380]
is_head = BW[:13380][:, [INDEX[n] for n in ("head", "jaw", "lid_l", "lid_r")]].sum(1) > 0.35
chin_z = V0[is_head & (V0[:, 1] < mouth[1] + 0.05)][:, 2].min()
ear = BV[groups["ears"]]
ear_y, ear_z = ear[:, 1].min(), ear[:, 2].mean()  # front edge and middle of the ears
brow_kd = KDTree(len(brow.data.vertices))
for i, v in enumerate(co(brow)):
    brow_kd.insert(v, i)
brow_kd.balance()
near_brow = np.array([1 - smooth(brow_kd.find(v)[2], 0.002, 0.0075) if h else 0 for v, h in zip(V0, is_head)])
x, y, z = np.abs(V0[:, 0]), V0[:, 1], V0[:, 2]
# Beard zone: from the ear line down the jaw, under the cheekbone, around the mouth, onto the throat.
cheek = mouth[2] + 0.006 + (ear_z - mouth[2]) * smooth((y - (mouth[1] + 0.028)) / (ear_y - mouth[1] - 0.03)) ** 1.3
zone = smooth((cheek - z) / 0.012, -0.2, 1) * smooth((ear_y + 0.012 - y) / 0.014) * smooth((z - (chin_z - 0.035)) / 0.03)
front_gap = smooth((x - half_mouth * 1.02) / 0.012) + smooth((mouth[2] - 0.014 - z) / 0.008)
zone = zone * np.clip(front_gap, 0, 1)
stache = smooth((x - half_mouth * 1.22) / -0.008) * smooth((z - mouth[2] - 0.005) / 0.004) * smooth((mouth[2] + 0.0195 - z) / 0.005) * (y < mouth[1] + 0.03)
soul = smooth((0.010 - x) / 0.006) * smooth((mouth[2] - 0.010 - z) / 0.004) * (y < mouth[1] + 0.03)
lip = np.zeros(13380)
lip[groups["lips"]] = 1
allhair = np.clip(np.maximum(np.maximum(zone, stache), soul * 0.8), 0, 1) * (1 - lip) * is_head
beard = np.maximum(allhair * P.get("beard", 0), np.maximum(stache * (1 - lip) * is_head * P.get("moustache", 0), 0))
stubble = allhair * P.get("stubble", 0)
if beard.max() > 0:  # short beards have a little thickness
    n = np.empty(len(body.data.vertices) * 3, np.float32)
    body.data.vertices.foreach_get("normal", n)
    push = n.reshape(-1, 3)[:13380] * (0.0045 * smooth(beard, 0.25, 0.9) * (1 - 0.8 * np.clip(stache, 0, 1)))[:, None]
    BV[:13380] += push
    set_co(body, BV)
scalp = np.zeros(13380)
scalp[groups["scalp"]] = 1
if hair:
    if P.get("trim"):  # leave out the strands that hang in front of an eye
        bm = bmesh.new()
        bm.from_mesh(hair.data)
        bm.verts.ensure_lookup_table()
        seen, gone = set(), []
        for v in bm.verts:
            if v.index in seen:
                continue
            seen.add(v.index)
            strand, todo = [], [v]
            while todo:
                a = todo.pop()
                strand.append(a)
                for e in a.link_edges:
                    b = e.other_vert(a)
                    if b.index not in seen:
                        seen.add(b.index)
                        todo.append(b)
            if any(a.co.y < eye[1] + 0.01 and abs(a.co.z - eye[2]) < 0.022 and abs(a.co.x) < 0.050 for a in strand):
                gone += strand
        say("trimmed", len(gone), "of", len(bm.verts))
        bmesh.ops.delete(bm, geom=gone, context="VERTS")
        bm.to_mesh(hair.data)
        bm.free()
    # Only where hair is really dense above it: look out from the skin and read the hair's own alpha.
    png = next(p for p in (MH / "hair" / P["hair"]).glob("*.png") if "normal" not in p.name)
    im = picture(png)
    w, h = im.size
    A = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(A)
    A = A.reshape(h, w, 4)[..., 3]
    hv, hf = co(hair), [tuple(p.vertices) for p in hair.data.polygons]
    first = [p.loop_start for p in hair.data.polygons]
    huv = np.empty(len(hair.data.loops) * 2, np.float32)
    hair.data.uv_layers[0].data.foreach_get("uv", huv)
    huv = huv.reshape(-1, 2)
    tree = BVHTree.FromPolygons(hv.tolist(), hf)
    vn = np.empty(len(body.data.vertices) * 3, np.float32)
    body.data.vertices.foreach_get("normal", vn)
    vn = vn.reshape(-1, 3)
    for i in np.flatnonzero(is_head):
        o, best = BV[i] + vn[i] * -0.002, 0.0
        for _ in range(5):
            loc, _, f, _ = tree.ray_cast(Vector(o), Vector(vn[i]), 0.07)
            if loc is None:
                break
            d = 1 / (np.linalg.norm(hv[list(hf[f])] - np.array(loc), axis=1) + 1e-5) ** 2
            u, v = (huv[first[f]:first[f] + len(hf[f])] * (d / d.sum())[:, None]).sum(0) % 1
            best = max(best, A[min(int(v * h), h - 1), min(int(u * w), w - 1)])
            o = np.array(loc) + vn[i] * 0.0008
        scalp[i] = max(scalp[i] * 0.0, smooth(best, 0.5, 0.9)) if BV[i][1] < ear_y else max(scalp[i], smooth(best, 0.5, 0.9))
    edges = np.array([e.vertices[:] for e in body.data.edges])
    edges = edges[(edges < 13380).all(1)]
    count = np.bincount(edges.ravel(), minlength=13380).clip(1)
    for _ in range(4):  # one gap between two strands is not a bald spot
        around = (np.bincount(edges[:, 0], scalp[edges[:, 1]], 13380) + np.bincount(edges[:, 1], scalp[edges[:, 0]], 13380)) / count
        scalp = 0.4 * scalp + 0.6 * around
    scalp = smooth(scalp, 0.45, 0.95)
pad = lambda a: np.concatenate([a, np.zeros(len(BV) - 13380)])
for n, a in (("scalp", scalp if P.get("hair") else 0 * scalp), ("beard", beard), ("stubble", stubble), ("brow", near_brow)):
    attribute(body, n, pad(a))

# ---------------------------------------------------------------- clothes
tex = lambda suit_name, kind: MH / "clothes" / suit_name / f"{suit_name}_{kind}.png"
LABEL = {"male_casualsuit03": [(0.575, 0.0, 0.665, 0.05)], "male_casualsuit02": [(0.445, 0.41, 0.535, 0.455)], "male_casualsuit06": [(0.445, 0.41, 0.535, 0.455)], "female_casualsuit01": [(0.47, 0.44, 0.56, 0.48)]}
STAMP = {n: [(0.424, 0.222, 0.4425, 0.2495)] for n in ("shoes01", "shoes04")}  # the maker's stamp under the sole
JEANS = {"jeans": ((0.92, 0.95, 1.0), 0.8), "dark jeans": ((0.30, 0.33, 0.42), 0.75), "black jeans": ((0.17, 0.175, 0.19), 0.25), "women jeans": ((0.42, 0.46, 0.56), 0.8)}


def two_piece(ob):
    """Split a MakeHuman suit into top and trousers (separate shells)."""
    lab = loose_parts(ob)
    Cc, _ = face_info(ob)
    ids = np.unique(lab)
    low = min(ids, key=lambda k: Cc[lab == k][:, 2].min())
    bottom = split(ob, lab == low, "bottom")
    return ob, bottom


def denim(ob, name, suit_name):
    gain, sat = JEANS[P["bottom"]]
    im = picture(tex(suit_name, "diffuse"), 1024, LABEL.get(suit_name))
    m = cloth(name, base_image=im, gain=gain, sat=sat, ao=None, normal=picture(tex(suit_name, "normal"), 1024, None, False), weave=0.02)
    dress(ob, m, 0.86, 1250, 0.62)


top_of_trousers = None
hair_colour = P.get("hair_colour", (0.016, 0.0125, 0.011))
if P["wear"] == "suit":
    Cc, U = face_info(suit)
    im = picture(tex(P["suit"], "diffuse"))
    is_shoe = (U[:, 0] > 0.70) & (U[:, 1] > 0.455) & (U[:, 1] < 0.72)
    u, v = U[:, 0], U[:, 1]  # collar and tie, then the cuffs
    is_shirt = (u > 0.31) & (u < 0.50) & (v < 0.10) | (u > 0.31) & (u < 0.43) & (v < 0.19) | (u > 0.31) & (u < 0.388) & (v < 0.465) | (u > 0.89) & (u < 0.93) & (v > 0.40) & (v < 0.465)
    feet = split(suit, is_shoe, "feet") if is_shoe.any() else None
    is_shirt = is_shirt[~is_shoe]
    collar = split(suit, is_shirt, "collar") if is_shirt.any() else None
    avg = average(tex(P["suit"], "diffuse"), (0.02, 0.2, 0.28, 0.42))
    dress(suit, cloth("suit", base_image=im, gain=NEUTRAL / avg, sat=0.0, folds=0.0012, weave=0.03), 0.8, 4600, 0.66, tint=1.0)
    if collar:
        dress(collar, cloth("collar", base_image=im, gain=(0.95, 0.95, 0.95), weave=0.0), 0.75, 700, 1.0)
    if feet:
        dress(feet, cloth("feet", base_image=im, gain=(1, 1, 1), weave=0.0), 0.4, 700, 0.7)
elif P["wear"] == "uniform":
    Cc, U = face_info(suit)
    is_legs = (U[:, 0] > 0.36) & (U[:, 0] < 0.715)
    is_other = (U[:, 0] < 0.33) & (U[:, 1] < 0.31) | (U[:, 0] > 0.71) & (U[:, 1] < 0.21)
    legs = split(suit, is_legs, "legs")
    is_other = is_other[~is_legs]
    if is_other.any():
        soles_part = split(suit, is_other, "soles")
        bpy.data.objects.remove(soles_part)
    im = picture(tex(P["suit"], "diffuse"))
    nm = picture(tex(P["suit"], "normal"), 1024, None, False)
    a1, a2 = average(tex(P["suit"], "diffuse"), (0.02, 0.4, 0.28, 0.9)), average(tex(P["suit"], "diffuse"), (0.5, 0.1, 0.62, 0.35))
    dress(suit, cloth("shirt", base_image=im, gain=NEUTRAL / a1, sat=0.0, normal=nm, weave=0.03), 0.84, 2600, 0.72, tint=1.0)
    dress(legs, cloth("legs", base_image=im, gain=lin(P["trousers"]) / a2, sat=0.25, normal=nm, weave=0.03), 0.86, 1700, 0.62)
else:
    top, bottom = two_piece(suit)
    if trousers:
        spare, bottom2 = two_piece(trousers)
        bpy.data.objects.remove(spare)
        bpy.data.objects.remove(bottom)
        bottom = bottom2
    source = "female_casualsuit01" if P["bottom"] == "women jeans" else "male_casualsuit03" if trousers else P["suit"]
    long = P["wear"] in ("kameez", "tunic")
    if long:
        loosen(fit, top, 0.006, 0.0025, seed=len(ID), sleeves=P.get("sleeves", 0.004))
        if P.get("straight"):
            straight(fit, top, bottom)
            fit.own = P.get("own_leg", 0.5)
        set_weights(top, tidy(lap_weights(fit, co(top), weights(top))))
        fit.add(co(top), [tuple(p.vertices) for p in top.data.polygons], weights(top))
    if P["bottom"] == "shalwar":
        shalwar(fit, bottom, P.get("ease", 0.034 if P["macro"]["gender"] > 0.5 else 0.028), seed=len(ID) + 3)
        dress(bottom, cloth("bottom", normal=None, folds=0.004), 0.86, 1300, 0.55, tint=1.0)
    else:
        denim(bottom, "bottom", source)
    nm = picture(tex(P["suit"], "normal"), 1024, None, False)
    ao = picture(tex(P["suit"], "ao"), 1024, None, False)
    if long:
        ids, closed = hem_chain(top)
        low = kameez(fit, top, P["length"], P.get("flare", 0.10), seed=len(ID) + ord(ID[-1]), over=bottom, fold=P.get("fold", 0.010), back=0.040 if P.get("straight") else 0.020)
        fit.add(co(low), [tuple(p.vertices) for p in low.data.polygons], weights(low))
    knit = P["suit"] == "male_casualsuit02"
    dress(top, cloth("top", ao=None if long else ao, normal=nm, strength=0.55 if knit else 1.0, folds=0.003 if knit else 0.0015, vertical=False), 0.86, 3000 if long else 2100, 0.72, tint=1.0)
    if long:  # one garment: weld the lower panels to the hem so light runs over the join
        hem = co(low)[:, 2].min()
        dress(low, cloth("panels", folds=0.0045), 0.86, 0, 0.66, tint=1.0)
        PARTS.pop()
        for o in bpy.data.objects:
            o.select_set(o in (top, low))
        bpy.context.view_layer.objects.active = top
        bpy.ops.object.join()
        bm = bmesh.new()
        bm.from_mesh(top.data)
        rim = [v for v in bm.verts if v.is_boundary]
        bmesh.ops.remove_doubles(bm, verts=rim, dist=0.0012)
        bm.to_mesh(top.data)
        bm.free()
        attribute(bottom, "under", under_tunic(fit, bottom, hem, depth=P.get("deep", 0.022), cut=0.04))
    if not long:
        loosen(fit, top, 0.004 if P["wear"] != "hoodie" else 0.012, 0.0015 if P["wear"] != "hoodie" else 0.004, seed=2)
        if P.get("apron"):  # shirt, trousers and apron bend at the hips as one
            set_weights(top, tidy(lap_weights(fit, co(top), weights(top))))
            under_tunic(fit, bottom, fit.at("calf_l")[2] + 0.10, depth=0.006)
        fit.add(co(top), [tuple(p.vertices) for p in top.data.polygons], weights(top))

if shoes:
    Cc, U = face_info(shoes)
    keep_faces(shoes, Cc[:, 2] < 0.125)
    name = P["shoes"]
    nrm = tex(name, "normal")
    im = picture(tex(name, "diffuse"), 1024, STAMP.get(name))
    m = Mat("shoes")
    if P.get("shoe_colour"):  # the same leather, dyed: its light and dark as grey, then the colour
        grey = average(tex(name, "diffuse"), (0.15, 0.4, 0.4, 0.88)).max()
        m.colour = m.mix(m.saturate(m.image(im).outputs[0], 0.0), lin(P["shoe_colour"]) / grey, 1.0, "MULTIPLY")
    else:
        m.colour = m.saturate(m.image(im).outputs[0], 0.6)
    m.normal = m.nmap(picture(nrm, 1024, None, False)) if nrm.exists() else None
    m.ao(0.6)
    dress(shoes, m, 0.55, 950, 0.8)


def add_part(name, data, mat, rough, budget, density, tint=0.0, layer=True):
    V, F, UV, W = data
    ob = from_arrays(name, V, F, np.asarray(UV) / max(1.0, np.asarray(UV).max()), W)
    dress(ob, mat, rough, budget, density, tint=tint)
    if layer:
        fit.add(V, F, W)
    return ob


if P.get("backpack"):
    add_part("backpack", backpack(fit), cloth("backpack", P["backpack"], folds=0.0015, weave=0.02, occlusion=0.5), 0.86, 1000, 0.55)
if P["wear"] == "hoodie":
    add_part("hood", hood(fit), cloth("hood", folds=0.004), 0.9, 760, 0.62, tint=1.0)
if P.get("apron"):
    add_part("apron", apron(fit), cloth("apron", P["apron"], folds=0.003), 0.85, 700, 0.6)
if P.get("hijab"):
    add_part("hijab", hijab(fit, 4, **P.get("wrap", {})), cloth("hijab", P["hijab"], folds=0.002, vertical=False, occlusion=0.3), 0.88, 2300, 0.85)
if P.get("dupatta"):
    add_part("dupatta", dupatta(fit, P["dupatta"], seed=9), cloth("dupatta", P["scarf"], folds=0.001, occlusion=0.45), 0.88, 1050, 0.6)
if P.get("cap"):
    white = P["cap"] == "topi"
    add_part("cap", cap(fit, P["cap"]), cloth("cap", "#e9e4d8" if white else P["cap_colour"], folds=0.0008, weave=0.05), 0.88, 680, 0.8, layer=False)
if P.get("glasses"):
    m = Mat("glasses")
    m.colour = m.rgb(lin("#1a1817"))
    plain(add_part("glasses", glasses(fit), m, 0.35, 640, 0.7, layer=False))
m = Mat("phone")
m.colour = m.rgb(lin("#101114"))
plain(add_part("phone", phone(fit), m, 0.2, 12, 0.3, layer=False))

# ---------------------------------------------------------------- skin, eyes, hair
skin_dir = MH / "skins" / P["texture"]
skin_png = next(skin_dir.glob("*diffuse*.png"))
face_box = (0.80, 0.36, 0.92, 0.62)  # the front of the face in MakeHuman's skin layout
base = average(skin_png, face_box)
goal = lin(P["skin"])
Cc, _ = face_info(body)
polys = body.data.polygons
high_sleeve = P["wear"] == "tee"
keep = []
for p in polys:
    v = list(p.vertices)
    keep.append(max(v) < 13380 and not all(i in hide for i in v))
keep = np.array(keep)
if P.get("hijab"):  # nothing of the ears, neck or scalp shows
    V = BV
    hidden_head = np.array([(not k) or (V[list(p.vertices)].mean(0)[1] > eye[1] + 0.075) or (V[list(p.vertices)].mean(0)[2] < chin_z - 0.03 and abs(V[list(p.vertices)].mean(0)[0]) < 0.2 and V[list(p.vertices)].mean(0)[2] > at("spine_02")[2]) for p, k in zip(polys, keep)])
    keep &= ~hidden_head
# Skin that lies under cloth: drop what is fully covered, tuck the rest in a little.
verts, faces = [], []
for o, _, _ in PARTS:
    if o.name.split(".")[0] not in ("glasses", "phone", "backpack"):
        base_i = len(verts)
        verts += co(o).tolist()
        faces += [tuple(i + base_i for i in p.vertices) for p in o.data.polygons]
wear = BVHTree.FromPolygons(verts, faces)
nrm = np.empty(len(body.data.vertices) * 3, np.float32)
body.data.vertices.foreach_get("normal", nrm)
nrm = nrm.reshape(-1, 3).astype(float)
covered = np.zeros(len(BV))
leg = BW[:, [INDEX[f"{b}_{s}"] for b in ("thigh", "calf") for s in "lr"]].sum(1) > 0.5  # shalwar stand far off the leg
for i in range(13380):
    hit = wear.ray_cast(Vector(BV[i] - nrm[i] * 0.006), Vector(nrm[i]), 0.14 if leg[i] else 0.05)
    covered[i] = hit[0] is not None
covered[:13380][is_head & (BV[:13380, 2] > chin_z)] = 0
solid = covered.copy()
for _ in range(2):  # two rings in from the edge of the cloth
    worst = solid.copy()
    for e in body.data.edges:
        a, b = e.vertices
        worst[a], worst[b] = min(worst[a], solid[b]), min(worst[b], solid[a])
    solid = worst
keep &= np.array([solid[list(p.vertices)].min() < 0.5 for p in polys])
BV = BV - nrm * (0.0045 * covered)[:, None]
set_co(body, BV)
keep_faces(body, keep)
V = co(body)
W = weights(body)
hands = W[:, [INDEX[n] for n in NAMES if n.split("_")[0] in FINGERS or n.startswith("hand")]].sum(1) > 0.4
head_part = W[:, [INDEX[n] for n in ("head", "jaw", "lid_l", "lid_r")]].sum(1) > 0.35
d_eye = np.minimum(np.linalg.norm(V - eye, axis=1), np.linalg.norm(V - eye * [-1, 1, 1], axis=1))
d_mouth = np.linalg.norm((V - mouth) * [0.8, 1, 1.3], axis=1)
nose = np.linalg.norm(V - [0, mouth[1], (mouth[2] + eye[2]) / 2], axis=1)
protect = np.where(head_part, 0.35 * (V[:, 1] < eye[1] + 0.06), np.where(hands, 0.42, 0.0))
protect = np.maximum(protect, np.where(head_part, np.maximum(np.maximum(1 - smooth(d_eye, 0.018, 0.04), 1 - smooth(d_mouth, 0.024, 0.045)), 0.85 * (1 - smooth(nose, 0.02, 0.04))), 0))
d_ear = np.minimum(np.linalg.norm(V - ear.mean(0) * [0, 1, 1] - [np.abs(ear[:, 0]).mean(), 0, 0], axis=1), np.linalg.norm(V - ear.mean(0) * [0, 1, 1] + [np.abs(ear[:, 0]).mean(), 0, 0], axis=1))
protect = np.maximum(protect, np.where(head_part, 0.5 * (1 - smooth(d_ear, 0.034, 0.05)), 0))
# The mouth lining sits just under the cheeks: pull it in so thinning cannot push it through. Eye pockets are never seen.
me = body.data
pocket = np.zeros(len(me.polygons), bool)
lining = np.zeros(len(V))
for isl in mesh_linked_uv_islands(me):
    vs = np.unique([v for f in isl for v in me.polygons[f].vertices])
    c = V[vs].mean(0)
    if head_part[vs].mean() < 0.5 or len(isl) > 400:
        continue
    if min(np.linalg.norm(c - eye), np.linalg.norm(c - eye * [-1, 1, 1])) < 0.022:
        pocket[list(isl)] = True
    elif c[1] > mouth[1] + 0.018 and abs(c[2] - mouth[2]) < 0.045 and np.ptp(V[vs][:, 2]) < 0.1:
        rim = smooth((V[vs, 1] - mouth[1] - 0.010) / 0.010)[:, None]
        mid = np.array([0, mouth[1] + 0.03, mouth[2]])
        V[vs] = V[vs] * (1 - rim) + (mid + (V[vs] - mid) * [0.55, 0.7, 0.55]) * rim
        protect[vs] = 0
        lining[vs] = rim[:, 0]
set_co(body, V)
attribute(body, "lining", lining)
set_dec(body, protect)
keep_faces(body, ~pocket)
V, W = co(body), weights(body)
hands = W[:, [INDEX[n] for n in NAMES if n.split("_")[0] in FINGERS or n.startswith("hand")]].sum(1) > 0.4
head_part = W[:, [INDEX[n] for n in ("head", "jaw", "lid_l", "lid_r")]].sum(1) > 0.35
m = Mat("skin")
m.colour = m.mix(m.image(picture(skin_png, 2048)).outputs[0], goal / base, 1.0, "MULTIPLY")
# Break up the even tone a little: warmer cheeks and nose come from the source picture.
m.colour = m.mix(m.colour, m.range(m.noise(22, 4.0), 0.3, 0.7, 0.93, 1.04), 1.0, "MULTIPLY")
dark = np.array(hair_colour) * 0.9
strand = m.range(m.noise(900, 1.5, (1, 1, 0.3), 0.3), 0.34, 0.62)
crop = m.math("ADD", m.math("MULTIPLY", strand, 0.22), 0.74) if P.get("cap") else 0.88  # the only hair there is, or in the shade of it
m.colour = m.mix(m.colour, m.mix(m.colour, dark, crop), m.attr("scalp"))
bc = np.array(P.get("beard_colour", tuple(np.array(hair_colour) * 0.8)))
density = m.math("MULTIPLY", m.range(m.attr("beard"), 0.05, 0.7), m.math("ADD", m.math("MULTIPLY", strand, 0.26), 0.68))
m.colour = m.mix(m.colour, bc, density)
dots = m.range(m.noise(900, 1.0), 0.42, 0.62)
m.colour = m.mix(m.colour, m.mix(m.colour, bc, 0.55), m.math("MULTIPLY", m.attr("stubble"), m.math("ADD", m.math("MULTIPLY", dots, 0.35), 0.45)))
m.colour = m.mix(m.colour, m.mix(m.colour, bc, 0.75), m.math("MULTIPLY", m.attr("brow"), 0.4))
grey = m.n.new("ShaderNodeRGBToBW")
m.l.new(m.image(picture(skin_png, 2048)).outputs[0], grey.inputs[0])
m.normal = m.bump(m.noise(750, 2.0), 0.0005, m.bump(grey.outputs[0], 0.0022))
m.ao(0.7, 0.05)
dress(body, m, 0.66, 5000, 1.0, skin=1.0)
hairy = np.empty(len(V), np.float32)
total_hair = np.zeros(len(V), np.float32)
for n in ("beard", "scalp"):
    body.data.attributes[n].data.foreach_get("value", hairy)
    total_hair += hairy
hairy = total_hair
body.data.color_attributes["MASK"].data.foreach_set("color", np.stack([0.66 + 0.08 * hands + 0.22 * np.clip(hairy, 0, 1), np.ones(len(V)), np.zeros(len(V)), np.ones(len(V))], 1).astype(np.float32).ravel())

Cc, U = face_info(eyes)
keep_faces(eyes, ~((U[:, 0] > 0.86) & (U[:, 1] > 0.86)))
W = np.zeros((len(eyes.data.vertices), len(NAMES)))
ex = co(eyes)[:, 0]
W[ex > 0, INDEX["eye_l"]], W[ex <= 0, INDEX["eye_r"]] = 1, 1
set_weights(eyes, W)
m = Mat("eyes")
iris = m.image(picture(MH / "eyes/materials/brown_eye.png")).outputs[0]
hsv, lum = m.n.new("ShaderNodeSeparateColor"), m.n.new("ShaderNodeRGBToBW")
hsv.mode = "HSV"
m.l.new(iris, hsv.inputs[0])
m.l.new(iris, lum.inputs[0])
# The source iris is red; turn the coloured part dark brown and leave the white alone.
m.colour = m.mix(m.mix(iris, (0.80, 0.78, 0.75), 1.0, "MULTIPLY"), m.mix(lum.outputs[0], (1.55, 0.92, 0.55), 1.0, "MULTIPLY"), m.range(hsv.outputs[1], 0.35, 0.6))
m.ao(0.45, 0.006)
dress(eyes, m, 0.08, 420, 3.2)


def card(ob, folder, colour, rough, budget, density, sat=0.35):
    png = next(p for p in folder.glob("*.png") if "normal" not in p.name)
    m = Mat(ob.name)
    t = m.image(picture(png))
    avg = average(png)
    m.colour = m.mix(m.saturate(t.outputs[0], sat), np.array(colour) / max(avg.mean(), 0.004), 1.0, "MULTIPLY") if colour is not None else t.outputs[0]
    m.alpha, m.card = t.outputs[1], True
    dress(ob, m, rough, budget, density)
    return m


card(brow, MH / "eyebrows" / P["brows"], np.array(hair_colour) * 0.8, 0.8, 190, 5.5)
lash_dir = MH / "eyelashes" / ("eyelashes01" if P["macro"]["gender"] > 0.5 else "eyelashes02")
Cc, _ = face_info(lash)
keep_faces(lash, np.array([c[2] > at("eye_l")[2] - 0.0015 for c in Cc]))
card(lash, lash_dir, (0.012, 0.010, 0.010), 0.8, 300, 8.0)
LV = co(lash)
W = np.zeros((len(LV), len(NAMES)))
for s, sign in (("l", 1), ("r", -1)):
    m2 = LV[:, 0] * sign > 0
    upper = m2 & (LV[:, 2] > at(f"eye_{s}")[2] - 0.001)
    W[m2, INDEX["head"]] = 1
    W[upper, INDEX["head"]], W[upper, INDEX[f"lid_{s}"]] = 0, 1
set_weights(lash, W)
if hair and P.get("cap"):
    # Cards cut off by a cap leave loose patches at the temples. Under a cap the hair is cropped short: painted
    # on the skin like the beard (see "scalp" above).
    bpy.data.objects.remove(hair)
    hair = None
if hair:
    if P.get("volume"):  # some of the source styles stand far off the head
        HV = co(hair)
        k = smooth((HV[:, 2] - eye[2] - 0.02) / 0.06) * (1 - P["volume"])
        for i, v in enumerate(HV):
            p = np.array(fit.kd.find(v)[0])
            HV[i] = v + (p - v) * k[i]
        set_co(hair, HV)
    m = card(hair, MH / "hair" / P["hair"], hair_colour, 0.68, 2500 if P["hair"] in ("long01", "ponytail01", "bob02") else 1900, 1.35)
    strands = m.n.new("ShaderNodeRGBToBW")
    m.l.new(m.colour, strands.inputs[0])
    m.normal = m.bump(strands.outputs[0], 0.02, strength=0.8)
    W = np.zeros((len(hair.data.vertices), len(NAMES)))
    HV = co(hair)
    low = smooth((at("head")[2] - 0.03 - HV[:, 2]) / 0.10)
    if P["hair"] in ("long01",):
        N = fit.near(HV, 8)
        W = N * low[:, None]
        W[:, INDEX["head"]] += 1 - low
    else:
        W[:, INDEX["head"]] = 1 - low * 0.35
        W[:, INDEX["neck_01"]] = low * 0.35
    set_weights(hair, tidy(W))
    if P.get("bun"):
        # A small knot at the back made from a wound tube of hair, half in the hair: the cards are thin there, further out it floats.
        c = np.array([0, HV[:, 1].max() - 0.006, eye[2] + 0.035])
        a = np.linspace(0, 4 * np.pi, 40)
        k = np.linspace(0, 1, 40)
        rr = 0.017 * (1 - 0.55 * k)
        coil = c + np.stack([rr * np.cos(a), 0.012 * k - 0.004, rr * np.sin(a)], 1)
        V, F, UV = tube(coil, 0.0105, 7)
        W = np.zeros((len(V), len(NAMES)))
        W[:, INDEX["head"]] = 1
        m = Mat("bun")
        s = m.range(m.noise(300, 2.0, (1, 1, 1), 1.0), 0.3, 0.7, 0.5, 1.5)
        m.colour = m.mix(np.array(hair_colour), s, 1.0, "MULTIPLY")
        m.ao(0.7, 0.03)
        ob = from_arrays("bun", V, F, UV / UV.max(), W)
        dress(ob, m, 0.68, 420, 0.6)

# ---------------------------------------------------------------- LOD0: budget, join, atlas
total = sum(min(tris(o), b) for o, b, _ in PARTS)
LIMIT = 11800
squeeze = min(1.0, LIMIT / total)
CLOTH = ("top", "panels", "bottom", "suit", "collar", "shirt", "legs", "hood", "apron", "hijab", "dupatta", "backpack", "cap")
OVER = ("hood", "apron", "hijab", "dupatta", "backpack")  # worn over the rest
for o, b, _ in PARTS:
    if not o.get("plain"):
        goal_tris = int(min(b, tris(o)) * (squeeze if b > 300 else 1))
        if o["mat"] in CLOTH:
            thin(o, goal_tris, W=weights(o))
        else:
            decimate(o, goal_tris)
    if not o.vertex_groups.get("dec"):
        set_dec(o, np.zeros(len(o.data.vertices)))
# Thinner cloth has flatter faces: tuck what is underneath back in, or it shows through in spots.
for over in [o for o, _, _ in PARTS if o["mat"] in OVER]:
    for o in [o for o, _, _ in PARTS if o["mat"] in CLOTH[:7]]:
        a = co(o)
        V = np.vstack([a, co(over)])
        n = settle(V, triangles(o)[0], triangles(over)[0] + len(a))
        set_co(o, V[:len(a)])
        say("tucked", n, "points of", o["mat"], "under", over["mat"])
say("parts", {o.name.split(".")[-1]: tris(o) for o, _, _ in PARTS})

tile = 0  # parts sit far apart before packing, so only true overlaps (mirrored hair cards) are merged
for o, _, density in PARTS:
    me = o.data
    me.uv_layers.active_index = 0
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2).astype(float)
    V = co(o)
    area3, area2 = np.zeros(len(me.polygons)), np.zeros(len(me.polygons))
    for p in me.polygons:
        a = V[list(p.vertices)]
        b = uv[p.loop_start:p.loop_start + p.loop_total]
        for k in range(1, len(a) - 1):
            area3[p.index] += np.linalg.norm(np.cross(a[k] - a[0], a[k + 1] - a[0])) / 2
            area2[p.index] += abs(np.cross(np.append(b[k] - b[0], 0), np.append(b[k + 1] - b[0], 0))[2]) / 2
    new = uv.copy()
    if o is body:
        W = weights(o)
        headish = W[:, [INDEX[n] for n in ("head", "jaw", "lid_l", "lid_r")]].sum(1) > 0.35
        for isl in mesh_linked_uv_islands(me):
            loops = np.concatenate([np.arange(me.polygons[f].loop_start, me.polygons[f].loop_start + me.polygons[f].loop_total) for f in isl])
            vs = [v for f in isl for v in me.polygons[f].vertices]
            c = V[vs].mean(0)
            on_face = headish[vs].mean() > 0.5
            inner = on_face and c[1] > mouth[1] + 0.02 and abs(c[2] - mouth[2]) < 0.04 and len(isl) < 260 and np.ptp(V[vs][:, 2]) < 0.09
            k = 0.35 if inner else 2.1 if on_face else 1.15
            tile += 1
            new[loops] = new[loops] * k * np.sqrt(area3[isl].sum() / max(area2[isl].sum(), 1e-9)) + [tile * 4, 0]
    elif o.get("plain"):
        tile += 1
        new = uv * 0.02 + [tile * 4, 0]  # about 24 pixels
    else:
        slot = np.array([p.material_index for p in me.polygons])
        for k in np.unique(slot):
            loops = np.concatenate([np.arange(p.loop_start, p.loop_start + p.loop_total) for p in me.polygons if p.material_index == k])
            tile += 1
            new[loops] = uv[loops] * density * np.sqrt(area3[slot == k].sum() / max(area2[slot == k].sum(), 1e-9)) + [tile * 4, 0]
    layer = me.uv_layers.new(name="atlas", do_init=True)
    layer.data.foreach_set("uv", new.astype(np.float32).ravel())
    me.uv_layers.active = layer
    layer.active_render = True

for o in bpy.data.objects:
    o.select_set(False)
for o, _, _ in PARTS:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
one = body
one.name = "lod0"
tri = one.modifiers.new("t", "TRIANGULATE")
apply_modifier(one, tri)
one.data.shade_smooth()
one.data.uv_layers.active = one.data.uv_layers["atlas"]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.select_all(action="SELECT")
bpy.ops.uv.pack_islands(udim_source="ACTIVE_UDIM", rotate=True, rotate_method="ANY", scale=True, merge_overlap=True, margin_method="FRACTION", margin=0.0035, shape_method="CONCAVE")
bpy.ops.object.mode_set(mode="OBJECT")
uv = np.empty(len(one.data.loops) * 2, np.float32)
one.data.uv_layers["atlas"].data.foreach_get("uv", uv)
say("lod0", tris(one), "uv range", uv.min().round(3), uv.max().round(3))

# ---------------------------------------------------------------- bake
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.use_denoising = False
scene.render.bake.margin = 5
scene.render.bake.use_clear = True
baked = {}
# Shading takes every face as solid, also the clear parts of hair cards: they left hard brown patches on
# the temples. So the colour is baked twice, without the cards and with the cards alone.
slots = np.array([p.material_index for p in one.data.polygons])
is_card = np.isin(slots, [i for i, m in enumerate(one.data.materials) if MATS[m.name].card])
halves = {}
# A woman who puts her bag down to pray must not keep its shade on the shirt: the bag is baked alone as well.
is_bag = np.isin(slots, [i for i, m in enumerate(one.data.materials) if m.name.split(".")[0] == "backpack"]) & np.full(len(slots), ID.startswith("student_f"))
for name, mask in (("colour", ~is_card & ~is_bag), ("cards", is_card), *((("bag", is_bag),) if is_bag.any() else ())):
    h = one.copy()
    h.data = one.data.copy()
    scene.collection.objects.link(h)
    keep_faces(h, mask)
    halves[name] = h
for kind, samples in (("alpha", 1), ("normal", 4), ("card", 1), ("colour", 28), ("cards", 1), *((("bag", 28),) if is_bag.any() else ())):
    for o in (one, *halves.values()):
        now = o is halves.get(kind, one)
        o.hide_render = not now
        o.select_set(now)
    bpy.context.view_layer.objects.active = halves.get(kind, one)
    im = bpy.data.images.new(kind, ATLAS, ATLAS, alpha=False, float_buffer=True)
    im.colorspace_settings.name = "Non-Color" if kind not in halves else "Linear Rec.709"
    for mt in MATS.values():
        mt.mode("colour" if kind in halves else kind, im)
    scene.cycles.samples = samples
    scene.render.bake.margin = 1 if kind == "bag" else 5
    bpy.ops.object.bake(type="NORMAL" if kind == "normal" else "EMIT", normal_space="TANGENT") if kind == "normal" else bpy.ops.object.bake(type="EMIT")
    a = np.empty(ATLAS * ATLAS * 4, np.float32)
    im.pixels.foreach_get(a)
    baked[kind] = a.reshape(ATLAS, ATLAS, 4)[..., :3].copy()
baked["colour"] = np.where(baked["card"] > 0.5, baked["cards"], baked["colour"])
if is_bag.any():
    baked["colour"] = np.where(baked["bag"].max(-1, keepdims=True) > 1e-4, baked["bag"], baked["colour"])
for h in halves.values():
    bpy.data.objects.remove(h)
one.hide_render = False
one.select_set(True)
bpy.context.view_layer.objects.active = one
say("baked")
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)
alpha = baked["alpha"][..., 0]
touched = baked["normal"].sum(-1) > 0.2  # the alpha itself is zero in the clear parts of hair cards


def fill(a, ok):
    """Fill holes from their surroundings (a pyramid), so edges and small mip levels stay clean."""
    if ok.all() or min(ok.shape) < 2:
        return a
    w = ok.astype(np.float32)[..., None]
    n = a.shape[0] // 2
    pool = lambda x: x.reshape(n, 2, n, 2, -1).sum((1, 3))
    s, k = pool(a * w), pool(w)
    small = fill(s / np.maximum(k, 1e-6), k[..., 0] > 0)
    big = small.repeat(2, 0).repeat(2, 1)
    return np.where(ok[..., None], a, big)


solid_px = touched & (alpha > 0.55)
colour = np.ones((ATLAS, ATLAS, 4), np.float32)
colour[..., :3] = np.clip(srgb(np.clip(fill(baked["colour"], solid_px), 0, 1)), 0, 1)
colour[..., 3] = np.where(alpha > 0.01, np.clip(alpha, 0, 1), 0)
colour[..., 3][~touched] = 1
normal = np.ones((ATLAS, ATLAS, 4), np.float32)
normal[..., :3] = np.where(baked["normal"].sum(-1, keepdims=True) > 0.2, baked["normal"], [0.5, 0.5, 1])


def final_image(name, a, colour_space):
    im = bpy.data.images.new(name, ATLAS, ATLAS, alpha=name == "colour_map")
    im.colorspace_settings.name = colour_space
    im.pixels.foreach_set(a.astype(np.float32).ravel())
    im.pack()
    return im


map_c, map_n = final_image("colour_map", colour, "sRGB"), final_image("normal_map", normal, "Non-Color")
mat = bpy.data.materials.new("person")
mat.use_nodes = True
nt, lk = mat.node_tree.nodes, mat.node_tree.links
bsdf = next(n for n in nt if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Roughness"].default_value = 0.8
tc, tn, nm_node = nt.new("ShaderNodeTexImage"), nt.new("ShaderNodeTexImage"), nt.new("ShaderNodeNormalMap")
tc.image, tn.image = map_c, map_n
lk.new(tc.outputs[0], bsdf.inputs["Base Color"])
lk.new(tc.outputs[1], bsdf.inputs["Alpha"])
lk.new(tn.outputs[0], nm_node.inputs["Color"])
lk.new(nm_node.outputs[0], bsdf.inputs["Normal"])

# Which faces belong to small near-only parts (lashes) before materials merge.
names = [m.name for m in one.data.materials]
lash_ids = [i for i, n in enumerate(names) if "eyelashes" in n]
say("materials", names)
face_mat = np.array([p.material_index for p in one.data.polygons])
one.data.materials.clear()
one.data.materials.append(mat)
for p in one.data.polygons:
    p.material_index = 0
one.data.uv_layers.remove(one.data.uv_layers["src"])
inside = np.empty(len(one.data.vertices), np.float32)
one.data.attributes["lining"].data.foreach_get("value", inside)
for n in ("scalp", "beard", "stubble", "brow", "lining", "under"):
    if one.data.attributes.get(n):
        one.data.attributes.remove(one.data.attributes[n])


part = np.array([n.split(".")[0] if n.split(".")[0] in CLOTH else "hair" if P.get("hair") and P["hair"] in n else "brow" if "eyebrow" in n else n for n in names])[face_mat]
one_normals = np.empty(len(one.data.vertices) * 3, np.float32)
one.data.vertices.foreach_get("normal", one_normals)
one_normals = one_normals.reshape(-1, 3)


def weld(V, F, dist):
    """Corner ids after joining points closer than dist; faces that vanish are masked out."""
    kd = KDTree(len(V))
    used = np.unique(F)
    for i in used:
        kd.insert(V[i], int(i))
    kd.balance()
    to = np.arange(len(V))
    for i in used:
        if to[i] == i:
            for _, j, _ in kd.find_range(V[i], dist):
                if j > i and to[j] == j:
                    to[j] = i
    G = to[F]
    return G, (G[:, 0] != G[:, 1]) & (G[:, 1] != G[:, 2]) & (G[:, 2] != G[:, 0])


def lower(name, target, drop, share, care, gap):
    """A coarser copy. Hair is thinned on its own: only its loose cards may be stuck together, never sleeves or legs."""
    V, UVs = co(one), corners(one)
    F, L, S = triangles(one)
    use = ~np.isin(face_mat[S], drop)
    use &= inside[F].min(1) < 0.5  # nobody sees into a mouth from there, and coarser cheeks would let it through
    F, L, S = F[use], L[use], S[use]
    cloth = np.isin(part[S], CLOTH)
    V[np.unique(F[cloth])] -= one_normals[np.unique(F[cloth])] * 0.002  # this level also casts the shadow: keep it off the fine cloth
    if P.get("hijab"):  # a collar under a hijab is never seen; coarser, it would come through
        h = F[part[S] == "hijab"]
        ids, g = np.unique(h, return_inverse=True)
        tree = BVHTree.FromPolygons(V[ids].tolist(), g.reshape(-1, 3).tolist())
        top, face = np.isin(part[S], CLOTH[:7]), part[S] == "skin"
        middle = V[ids].mean(0)
        hid = np.zeros(len(V), bool)
        for i in np.unique(F[top | face]):
            if V[i, 2] > V[ids, 2].min():
                out = V[i] - [0, middle[1], min(V[i, 2], eye[2])]  # not the normal: the inner side of a collar looks inward
                out /= max(np.linalg.norm(out), 1e-9)
                hid[i] = tree.ray_cast(Vector(V[i] - out * 0.004), Vector(out), 0.09)[0] is not None
                if hid[i]:
                    V[i] -= out * 0.006
        use = ~((top | face) & hid[F].all(1))
        F, L, S = F[use], L[use], S[use]
    W = weights(one)
    dec = one.vertex_groups["dec"].index
    protect = np.array([1 - sum(g.weight for g in v.groups if g.group == dec) for v in one.data.vertices])
    scale = 1 + care * protect ** 2
    scale[F[part[S] == "shoes"]] *= 0.5
    if target < 1000:  # coarse eyeballs would cut through the lids
        V[np.unique(F[part[S] == "eyes"]), 1] += 0.002
    hairy = part[S] == "hair"
    left = [[], [], []]
    if hairy.any():
        goal_hair = int(min(target * share["hair"], hairy.sum() * (0.45 if target > 1000 else 0.1)))
        for dist in (0, 0.004, 0.008, 0.014, 0.022, 0.03):  # many loose cards only thin once they are stuck together
            G, ok = weld(V, F[hairy], dist) if dist else (F[hairy], np.ones(hairy.sum(), bool))
            ids, g, l = collapse(V, G[ok], L[hairy][ok], UVs, goal_hair, W=W, lax=dist > 0)
            if len(ids) <= goal_hair * 1.1:
                break
        left = [[g], [l], [S[hairy][ok][ids]]]
        say(name, "hair", len(ids), "stuck at", dist)
    # The face gets its own share, or the many triangles of the clothes would win against small eyes and lips.
    rest = ~hairy
    turn = 0.25 if target > 1000 else 0.12
    for kind in ("skin", "eyes", "brow", "glasses", "cap", "hijab", "backpack", None):
        m = rest & (part[S] == kind) if kind else rest
        if not m.any():
            continue
        goal_part = int(target * share[kind]) if kind else target - sum(len(x) for x in left[2])
        ids, g, l = collapse(V, F[m], L[m], UVs, goal_part, scale, W, turn)
        for x, y in zip(left, (g, l, S[m][ids])):
            x.append(y)
        rest &= ~m
    G, L2, S2 = np.vstack(left[0]), np.vstack(left[1]), np.concatenate(left[2])
    kind = part[S2]
    under = np.isin(kind, CLOTH[:7])
    settle(V, G[kind == "skin"], G[under], gap / 2, 0.02)
    for over in OVER:
        settle(V, G[under], G[kind == over], gap, 0.03)
    ob = one.copy()
    ob.name = name
    scene.collection.objects.link(ob)
    # Cloth keeps the light of the fine shape. In a face the old normals turn into the eyes and lips and would
    # smear dark over the larger triangles, so there the coarse shape gives its own.
    N, g = one_normals.copy(), G[kind == "skin"]
    own = np.zeros((len(V), 3))
    n = np.cross(V[g[:, 1]] - V[g[:, 0]], V[g[:, 2]] - V[g[:, 0]])
    for k in range(3):
        np.add.at(own, g[:, k], n)
    ids = np.unique(g)
    N[ids] = own[ids] / np.maximum(np.linalg.norm(own[ids], axis=1, keepdims=True), 1e-12)
    rebuild(ob, G, L2, S2, V, N)
    say(name, {str(k): int((kind == k).sum()) for k in np.unique(kind)})
    return ob


lod1 = lower("lod1", 3000, lash_ids, dict(hair=0.16, skin=0.45, eyes=0.02, brow=0.028, glasses=0.045, cap=0.07, hijab=0.14, backpack=0.11), 60.0, 0.005)
lod2 = lower("lod2", P.get("far", 750), [i for i, n in enumerate(names) if any(k in n for k in ("eyelashes", "eyebrow", "glasses", "phone"))], dict(hair=0.13, skin=0.33, eyes=0.018, cap=0.09, hijab=0.15, backpack=0.17), 25.0, 0.007)
LODS = [one, lod1, lod2]
say("lods", [tris(o) for o in LODS])

# ---------------------------------------------------------------- skeleton with identity rest rotations, export
turn180 = np.array([-1.0, -1.0, 1.0])  # the game's people face -Z
arm = bpy.data.armatures.new("rig")
rig2 = bpy.data.objects.new(ID, arm)
scene.collection.objects.link(rig2)
bpy.context.view_layer.objects.active = rig2
for o in bpy.data.objects:
    o.select_set(o is rig2)
bpy.ops.object.mode_set(mode="EDIT")
eb = {}
for i, n in enumerate(NAMES):
    b = arm.edit_bones.new(n)
    b.head = joints[i] * turn180
    b.tail = b.head + Vector((0, 0, 0.05))
    b.roll = 0
    if PARENT[i] >= 0:
        b.parent = eb[NAMES[PARENT[i]]]
    eb[n] = b
bpy.ops.object.mode_set(mode="OBJECT")
for o in LODS:
    g = o.vertex_groups.get("dec")
    if g:
        o.vertex_groups.remove(g)
    set_co(o, co(o) * turn180)
    W = tidy(weights(o))
    set_weights(o, W)
    o.parent = rig2
    md = o.modifiers.new("rig", "ARMATURE")
    md.object = rig2
    o.data.color_attributes.active_color = o.data.color_attributes["MASK"]
    o.data.color_attributes.render_color_index = 0
rig2["height"] = round(float(BV[:13380, 2].max()), 4)
rig2["skin"] = [round(float(v), 4) for v in goal]
rig2["neutral"] = NEUTRAL
rig2["triangles"] = [tris(o) for o in LODS]
for o in list(bpy.data.objects):
    if o not in LODS and o is not rig2:
        bpy.data.objects.remove(o)
OUT.mkdir(parents=True, exist_ok=True)
path = OUT / f"{ID}.glb"
bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_animations=False, export_image_format="WEBP", export_image_quality=92, export_skins=True,
                          export_extras=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                          export_draco_generic_quantization=10, export_draco_color_quantization=8, export_def_bones=False)
say("size", round(path.stat().st_size / 1024), "KB")
# What the game needs to know before the file is loaded.
info = REPO / "src/realism/people.json"
table = json.loads(info.read_text()) if info.exists() else {}
table[ID] = {"height": rig2["height"], "skin": list(rig2["skin"]), "triangles": list(rig2["triangles"]), "bytes": path.stat().st_size, "tint": P["tint"], "arms": P.get("arms", 0)}
info.write_text(json.dumps({k: table[k] for k in PEOPLE if k in table}, indent=2) + "\n")

if REST_ARGS:
    prefix = REST_ARGS[0]
    tint_c = lin(P["top"]) / NEUTRAL
    at_n = nt.new("ShaderNodeVertexColor")
    at_n.layer_name = "MASK"
    sep = nt.new("ShaderNodeSeparateColor")
    lk.new(at_n.outputs[0], sep.inputs[0])
    mx = nt.new("ShaderNodeMix")
    mx.data_type, mx.blend_type = "RGBA", "MULTIPLY"
    lk.new(sep.outputs[2], mx.inputs[0])
    lk.new(tc.outputs[0], mx.inputs[6])
    mx.inputs[7].default_value = (*tint_c, 1)
    lk.new(mx.outputs[2], bsdf.inputs["Base Color"])
    lk.new(sep.outputs[0], bsdf.inputs["Roughness"])
    scene.render.engine = "BLENDER_EEVEE"
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    for e, rot, col in ((3.6, (0.9, 0, math.pi - 0.6), (1, 0.93, 0.84)), (1.4, (1.1, 0, math.pi + 2.2), (0.75, 0.85, 1)), (1.0, (1.2, 0, math.pi + 0.9), (0.9, 0.92, 1))):
        s = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        s.data.energy, s.data.color, s.rotation_euler = e, col, rot
        scene.collection.objects.link(s)
    scene.world = bpy.data.worlds.new("w")
    scene.world.color = (0.75, 0.8, 0.9)
    scene.view_settings.view_transform = "AgX"
    lod1.hide_render = lod2.hide_render = True
    h = float(rig2["height"])
    ez = at("eye_l")[2]
    shots = [("face", (0.30, 0.95, ez + 0.02), (0, 0.06, ez - 0.03), 70, (520, 520)), ("front", (0.9, 4.1, 1.25), (0, 0, h * 0.5), 50, (520, 760)), ("back", (-1.5, -3.9, 1.35), (0, 0, h * 0.5), 50, (520, 760))]
    for tag, a, b, lens, res in shots:
        cam.location, cam.data.lens = a, lens
        cam.rotation_euler = (Vector(b) - Vector(a)).to_track_quat("-Z", "Y").to_euler()
        scene.render.resolution_x, scene.render.resolution_y = res
        scene.render.filepath = f"{prefix}-{tag}.png"
        bpy.ops.render.render(write_still=True)
    say("previews")
