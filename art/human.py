"""Shared core for the people pipeline: invented MakeHuman bodies, one skeleton, numpy mesh helpers.

Used by art/people_clips.py (motion) and art/people.py (characters). Not run on its own.
People are invented from sliders. Never model a real student.
Sources: MakeHuman system assets and MPFB targets/weights (CC0), Quaternius UAL1 motion (CC0).
"""
import json, math, os, pathlib, struct, sys
import addon_utils, bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

ART = pathlib.Path(__file__).resolve().parent
REPO = ART.parent
SRC = pathlib.Path(os.environ.get("ASSETS_SRC") or next((p / "assets-src" for p in REPO.parents if (p / "assets-src").is_dir()), REPO.parent / "assets-src"))
MH = SRC / "mh"
OUT = REPO / "public/world/people"
REST = ART / "people_rest.json"  # canonical limb directions, written by people_clips.py

FINGERS = ("index", "middle", "ring", "pinky", "thumb")


def _bones():
    rows = [("root", None), ("pelvis", "root"), ("spine_01", "pelvis"), ("spine_02", "spine_01"), ("spine_03", "spine_02"),
            ("neck_01", "spine_03"), ("head", "neck_01"), ("jaw", "head"), ("eye_l", "head"), ("eye_r", "head"), ("lid_l", "head"), ("lid_r", "head")]
    for s in "lr":
        rows += [(f"clavicle_{s}", "spine_03"), (f"upperarm_{s}", f"clavicle_{s}"), (f"lowerarm_{s}", f"upperarm_{s}"), (f"hand_{s}", f"lowerarm_{s}")]
        for f in FINGERS:
            rows += [(f"{f}_0{k}_{s}", f"hand_{s}" if k == 1 else f"{f}_0{k - 1}_{s}") for k in (1, 2, 3)]
    rows.append(("prop_r", "hand_r"))
    for s in "lr":
        rows += [(f"thigh_{s}", "pelvis"), (f"calf_{s}", f"thigh_{s}"), (f"foot_{s}", f"calf_{s}"), (f"ball_{s}", f"foot_{s}")]
    return rows


BONES = _bones()  # parents always come before children
NAMES = [b for b, _ in BONES]
INDEX = {b: i for i, b in enumerate(NAMES)}
PARENT = [INDEX[p] if p else -1 for _, p in BONES]

# ---------------------------------------------------------------- quaternions, (..., 4) as w x y z


def qmul(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    w, x, y, z = np.moveaxis(a, -1, 0)
    W, X, Y, Z = np.moveaxis(b, -1, 0)
    return np.stack([w * W - x * X - y * Y - z * Z, w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W], -1)


def qinv(q):
    return np.asarray(q, float) * np.array([1, -1, -1, -1.0])


def qrot(q, v):
    q, v = np.asarray(q, float), np.asarray(v, float)
    u = q[..., 1:]
    t = 2 * np.cross(u, v)
    return v + q[..., :1] * t + np.cross(u, t)


def qaxis(axis, angle):
    """Rotation about an axis; angle in radians, may be an array."""
    axis = np.asarray(axis, float)
    axis = axis / np.linalg.norm(axis, axis=-1, keepdims=True)
    h = np.asarray(angle, float)[..., None] / 2
    return np.concatenate([np.cos(h), np.sin(h) * axis], -1)


def qbetween(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    a = a / np.linalg.norm(a, axis=-1, keepdims=True)
    b = b / np.linalg.norm(b, axis=-1, keepdims=True)
    q = np.concatenate([1 + np.sum(a * b, -1, keepdims=True), np.cross(a, b)], -1)
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def qslerp(a, b, k):
    a, b = np.asarray(a, float), np.asarray(b, float)
    b = np.where(np.sum(a * b, -1, keepdims=True) < 0, -b, b)
    k = np.asarray(k, float)
    k = k[..., None] if k.ndim else k
    q = a * (1 - k) + b * k
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def qmat(m):
    """3x3 matrix with frame columns to quaternion."""
    return np.array(Matrix(np.asarray(m).tolist()).to_quaternion())


def frame(x, y):
    """Right-handed frame from a main direction and a rough second one."""
    x = np.asarray(x, float) / np.linalg.norm(x)
    y = np.asarray(y, float) - x * np.dot(x, y)
    y = y / np.linalg.norm(y)
    return np.stack([x, y, np.cross(x, y)], 1)


# ---------------------------------------------------------------- Blender scene and bodies

LANDMARKS = {"eye_l": "joint-l-eye", "eye_r": "joint-r-eye", "jaw": "joint-mouth"}


def start():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)


def services():
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.targetservice import TargetService
    return HumanService, TargetService


def make_body(macro, targets=()):
    """A MakeHuman body from sliders, with the game rig. Helpers are kept."""
    human, target = services()
    base = dict(gender=1.0, age=0.5, muscle=0.5, weight=0.5, proportions=0.6, height=0.55, cupsize=0.42, firmness=0.6,
                race=dict(asian=0.4, caucasian=0.52, african=0.08))
    base.update(macro)
    body = human.create_human(macro_detail_dict=base)
    folder = pathlib.Path(sys.modules[target.__module__].__file__).parents[1] / "data/targets"
    for name, weight in dict(targets).items():
        # "x-incr" style names; a "*" stands for both the l- and r- files.
        for full in ([name.replace("*", "l"), name.replace("*", "r")] if "*" in name else [name]):
            path = folder / f"{full}.target.gz"
            assert path.exists(), path
            target.load_target(body, str(path), weight=weight, name=full.replace("/", "-"))
    target.bake_targets(body)
    rig = human.add_builtin_rig(body, "game_engine")
    return body, rig


def co(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3).astype(float)


def set_co(ob, a):
    ob.data.vertices.foreach_set("co", np.asarray(a, np.float32).ravel())
    ob.data.update()


def world_co(ob):
    m = np.array(ob.matrix_world)
    return co(ob) @ m[:3, :3].T + m[:3, 3]


def group(ob, name):
    """Vertex indices of a group."""
    g = ob.vertex_groups[name].index
    return np.array([v.index for v in ob.data.vertices if any(x.group == g for x in v.groups)], int)


def weights(ob):
    """(vertices, bones) matrix over the shared skeleton."""
    W = np.zeros((len(ob.data.vertices), len(NAMES)))
    col = {g.index: INDEX.get(g.name.lower(), -1) for g in ob.vertex_groups}
    for v in ob.data.vertices:
        for g in v.groups:
            c = col[g.group]
            if c >= 0:
                W[v.index, c] += g.weight
    return W


def tidy(W, limit=4):
    """At most four influences, summing to one."""
    W = np.where(W < 0.004, 0, W)
    if W.shape[1] > limit:
        cut = np.partition(W, -limit, 1)[:, -limit][:, None]
        W = np.where(W >= np.maximum(cut, 1e-9), W, 0)
    s = W.sum(1, keepdims=True)
    W = np.divide(W, s, out=np.zeros_like(W), where=s > 0)
    W[s[:, 0] <= 0, INDEX["pelvis"]] = 1
    return W


def set_weights(ob, W):
    ob.vertex_groups.clear()
    for i, n in enumerate(NAMES):
        ids = np.nonzero(W[:, i])[0]
        if len(ids):
            g = ob.vertex_groups.new(name=n)
            for v in ids:
                g.add([int(v)], float(W[v, i]), "REPLACE")


def heads(body, rig):
    """World position of every joint of the shared skeleton."""
    P = np.zeros((len(NAMES), 3))
    for b in rig.data.bones:
        P[INDEX[b.name.lower()]] = np.array(rig.matrix_world @ b.head_local)
    V = world_co(body)
    for bone, joint in LANDMARKS.items():
        P[INDEX[bone]] = V[group(body, joint)].mean(0)
    P[INDEX["lid_l"]], P[INDEX["lid_r"]] = P[INDEX["eye_l"]], P[INDEX["eye_r"]]
    P[INDEX["root"]] = 0
    for s in "r":
        palm = P[INDEX[f"middle_01_{s}"]] - P[INDEX[f"hand_{s}"]]
        P[INDEX[f"prop_{s}"]] = P[INDEX[f"hand_{s}"]] + palm * 0.9
    return P


NEXT = {"thigh": "calf", "calf": "foot", "foot": "ball", "upperarm": "lowerarm", "lowerarm": "hand", "clavicle": "upperarm"}


def follow(name):
    """The joint a limb bone points at."""
    stem, _, side = name.rpartition("_")
    if stem in NEXT:
        return f"{NEXT[stem]}_{side}"
    if stem[:-3] in FINGERS and stem[-2:] in ("01", "02"):
        return f"{stem[:-2]}0{int(stem[-1]) + 1}_{side}"
    return None


def palm(P, side):
    """Hand frame: along the fingers, across the knuckles, out of the palm."""
    at = lambda n: P[INDEX[f"{n}_{side}"]]
    return frame(at("middle_01") - at("hand"), at("index_01") - at("pinky_01"))


def align(P, Q):
    """Per-bone world rotation that turns skeleton P's limbs into skeleton Q's directions."""
    out = np.tile([1.0, 0, 0, 0], (len(NAMES), 1))
    for i, n in enumerate(NAMES):
        stem, side, child = n.split("_")[0], n[-1], follow(n)
        if stem == "hand":
            out[i] = qmat(palm(Q, side) @ palm(P, side).T)
        elif stem in FINGERS:
            if n[-4:-2] == "03":
                out[i] = out[INDEX[n.replace("_03_", "_02_")]]
            else:
                start_q = out[INDEX[f"hand_{side}"]]
                a, b = P[INDEX[child]] - P[i], Q[INDEX[child]] - Q[i]
                out[i] = qmul(qbetween(qrot(start_q, a), b), start_q)
        elif stem == "prop":
            out[i] = out[INDEX[f"hand_{side}"]]
        elif stem == "ball":
            out[i] = out[INDEX[f"foot_{side}"]]
        elif stem == "clavicle":
            continue
        elif child:
            out[i] = qbetween(P[INDEX[child]] - P[i], Q[INDEX[child]] - Q[i])
    return out


def fk(P, D, move=None):
    """Joint positions for world rotations D (bones, 4) of a skeleton whose rest rotations are identity."""
    X = np.zeros_like(P)
    for i, p in enumerate(PARENT):
        X[i] = P[i] if p < 0 else X[p] + qrot(D[p], P[i] - P[p])
        if NAMES[i] == "pelvis" and move is not None:
            X[i] = X[i] + move
    return X


def skin(V, W, P, D, X):
    """Linear blend skinning in numpy."""
    out = np.zeros_like(V)
    for b in range(len(NAMES)):
        w = W[:, b:b + 1]
        m = w[:, 0] > 0
        if m.any():
            out[m] += w[m] * (qrot(D[b][None], V[m] - P[b]) + X[b])
    return out


def canonical():
    return np.array(json.loads(REST.read_text())["heads"])


# ---------------------------------------------------------------- GLB (used for the animation file)


def write_glb(path, gltf, blobs):
    """Small GLB writer: `blobs` is a list of (accessor dict, numpy array)."""
    data, views, accessors = b"", [], []
    for acc, arr in blobs:
        raw = arr.tobytes()
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(raw)})
        accessors.append({"bufferView": len(views) - 1, "count": len(arr), **acc})
        data += raw + b"\0" * (-len(raw) % 4)
    gltf = {"asset": {"version": "2.0", "generator": "fast-lahore art/people_clips.py"}, **gltf, "buffers": [{"byteLength": len(data)}], "bufferViews": views, "accessors": accessors}
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(data)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(data), b"BIN\0") + data)


def smooth(x, a=0.0, b=1.0):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def game_axes(v):
    """Blender (x, y, z), facing -Y, to game axes: y up, facing -Z."""
    v = np.asarray(v)
    return np.stack([-v[..., 0], v[..., 2], v[..., 1]], -1)
