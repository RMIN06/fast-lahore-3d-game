"""Builds public/world/people/clips.glb: every motion clip for the shared 59-bone people skeleton.

    blender -b --factory-startup -P art/people_clips.py [-- preview.png Clip,Clip]

Walk, run, sit, talk and jump are retargeted from Quaternius UAL1 (CC0). Idle variants, phone, turn,
kick and swing are written here (own work). All rest rotations are identity, so one file fits all people.
"""
import json, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from human import *

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
N = len(NAMES)
I = INDEX
UP, FWD, LEFT = np.array([0, 0, 1.0]), np.array([0, -1.0, 0]), np.array([1.0, 0, 0])

start()
body, rig = make_body({})
REF = heads(body, rig)
REF[:, :] = np.round(REF, 6)
REST.write_text(json.dumps({"bones": NAMES, "heads": REF.tolist()}, separators=(",", ":")))
HIP = REF[I["pelvis"], 2]
BODY_V, BODY_W = world_co(body)[:13380], tidy(weights(body)[:13380])
BODY_F = [tuple(p.vertices) for p in body.data.polygons if max(p.vertices) < 13380]

have = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(SRC / "ual1/UAL1_Standard.glb"))
src = next(o for o in bpy.data.objects if o not in have and o.type == "ARMATURE")
for t in list(src.animation_data.nla_tracks):
    src.animation_data.nla_tracks.remove(t)
theirs = {b.name.lower(): b for b in src.data.bones}
SRC_P = REF.copy()
for n, b in theirs.items():
    if n in I:
        SRC_P[I[n]] = np.array(src.matrix_world @ b.head_local)
src_rest = {n: np.array((src.matrix_world @ b.matrix_local).to_quaternion()) for n, b in theirs.items() if n in I}
A = align(REF, SRC_P)
ratio = HIP / SRC_P[I["pelvis"], 2]


class Clip:
    def __init__(self, D, move, fps=30, loop=True):
        self.D, self.move, self.fps, self.loop = D, move, fps, loop

    def __len__(self):
        return len(self.D)

    def copy(self):
        return Clip(self.D.copy(), self.move.copy(), self.fps, self.loop)

    def joints(self):
        return np.stack([fk(REF, d, m) for d, m in zip(self.D, self.move)])


def take(name, loop=True):
    """Retarget one UAL1 action as world rotation deltas from the shared rest pose."""
    act = next(a for a in bpy.data.actions if a.name == name or a.name.startswith(name + "_Armature"))
    src.animation_data.action = act
    if act.slots:
        src.animation_data.action_slot = act.slots[0]
    f0, f1 = act.frame_range
    count = int(round(f1 - f0))
    D, move = np.zeros((count + 1, N, 4)), np.zeros((count + 1, 3))
    for k in range(count + 1):
        f = f0 + (f1 - f0) * k / count
        bpy.context.scene.frame_set(int(f), subframe=f % 1)
        for i, n in enumerate(NAMES):
            if n in src_rest and n != "root":
                q = np.array((src.matrix_world @ src.pose.bones[theirs[n].name].matrix).to_quaternion())
                D[k, i] = qmul(qmul(q, qinv(src_rest[n])), A[i])
            else:
                D[k, i] = D[k, PARENT[i]] if PARENT[i] >= 0 else [1, 0, 0, 0]
        p = src.matrix_world @ src.pose.bones["pelvis"].head
        move[k] = (np.array(p) - SRC_P[I["pelvis"]]) * ratio
    if loop:  # exact loop
        D[-1], move[-1] = D[0], move[0]
    return Clip(D, move, 30, loop)


def branch(name):
    """A bone and everything below it."""
    out = [I[name]]
    for i, p in enumerate(PARENT):
        if p in out:
            out.append(i)
    return out


def turn(c, bone, q):
    """Rotate a whole branch in world space; q is one quaternion or one per frame."""
    q = np.broadcast_to(np.asarray(q, float), (len(c), 4))
    ids = branch(bone)
    c.D[:, ids] = qmul(q[:, None], c.D[:, ids])


def relax_hands(c, k=0.6, curl=0.0):
    """UAL hands are fists: open them toward the natural MakeHuman rest curl."""
    for s in "lr":
        hand = c.D[:, I[f"hand_{s}"]]
        across = qrot(hand, palm(REF, s)[:, 1])
        for f in FINGERS:
            total = np.zeros(len(c))
            for j in (1, 2, 3):
                b = I[f"{f}_0{j}_{s}"]
                total = total + (0 if f == "thumb" else curl)
                open_q = qmul(qaxis(across, total * (-1 if s == "r" else 1)), hand)
                c.D[:, b] = qslerp(c.D[:, b], open_q, k)


def hang(c, upper=9.0, lower=5.0):
    """UAL's mannequin is bulky: let the arms hang closer, with this mean angle away from the body."""
    for s, sign in (("l", 1), ("r", -1)):
        for bone, child, want in ((f"upperarm_{s}", f"lowerarm_{s}", upper), (f"lowerarm_{s}", f"hand_{s}", lower)):
            d = qrot(c.D[:, I[bone]], REF[I[child]] - REF[I[bone]])
            now = np.arctan2(sign * d[:, 0], np.hypot(d[:, 1], d[:, 2])).mean()
            turn(c, bone, qaxis(FWD, sign * (np.radians(want) - now)))


def calm(c, k, bones, mean=None):
    """Scale how far bones swing around their average pose."""
    for b in bones:
        i = I[b]
        q = c.D[:-1, i]
        q = np.where(np.sum(q * q[:1], 1, keepdims=True) < 0, -q, q)
        m = q.mean(0)
        c.D[:, i] = qslerp(np.broadcast_to(m / np.linalg.norm(m), c.D[:, i].shape), c.D[:, i], k)


def low_steps(c, k):
    """Lift the feet less while they swing."""
    for s in "lr":
        X = c.joints()
        a = X[:, I[f"foot_{s}"]].copy()
        rest = REF[I[f"foot_{s}"], 2]
        a[:, 2] = np.where(a[:, 2] > rest, rest + (a[:, 2] - rest) * k, a[:, 2])
        leg_ik(c, s, a, X)


SOLE = {s: (np.array([REF[I[f"foot_{s}"], 0], REF[I[f"foot_{s}"], 1] + 0.045, 0.0]),
            np.array([REF[I[f"ball_{s}"], 0], REF[I[f"ball_{s}"], 1] - 0.05, 0.0])) for s in "lr"}


def soles(c, X=None):
    """Heel and toe ground points per foot: (frames, 2 feet, heel/toe, 3)."""
    X = c.joints() if X is None else X
    out = np.zeros((len(c), 2, 2, 3))
    for k, s in enumerate("lr"):
        for j, bone in enumerate(("foot", "ball")):
            b = I[f"{bone}_{s}"]
            out[:, k, j] = X[:, b] + qrot(c.D[:, b], (SOLE[s][j] - REF[b])[None])
    return out


def leg_ik(c, side, target, X=None, knee_to=None):
    """Move the ankle to `target` (frames, 3), keeping the foot rotation and the knee plane."""
    X = c.joints() if X is None else X
    t, k, f = (I[f"{b}_{side}"] for b in ("thigh", "calf", "foot"))
    H, K = X[:, t], X[:, k]
    la, lb = np.linalg.norm(REF[k] - REF[t]), np.linalg.norm(REF[f] - REF[k])
    to = target - H
    d = np.linalg.norm(to, axis=1, keepdims=True)
    d_ok = np.minimum(d, (la + lb) * 0.9993)
    n = to / d
    pole = K - H if knee_to is None else np.broadcast_to(np.asarray(knee_to, float), n.shape)
    pole = pole - n * np.sum(pole * n, 1, keepdims=True) + FWD * 1e-4
    pole = pole / np.linalg.norm(pole, axis=1, keepdims=True)
    x = (la * la - lb * lb + d_ok * d_ok) / (2 * d_ok)
    y = np.sqrt(np.maximum(la * la - x * x, 0))
    knee = H + n * x + pole * y
    ankle = H + n * d_ok
    c.D[:, t] = qmul(qbetween(qrot(c.D[:, t], REF[k] - REF[t]), knee - H), c.D[:, t])
    c.D[:, k] = qmul(qbetween(qrot(c.D[:, k], REF[f] - REF[k]), ankle - knee), c.D[:, k])


def ground(c, flight=False):
    """Put the lowest sole on the floor, every frame (or only out of the floor while running)."""
    low = soles(c)[..., 2].min((1, 2))
    if flight:
        low = np.where(low < 0, low, 0) if low.min() < 0 else np.full(len(c), low.min())
    if c.loop:
        pad = np.concatenate([low[-4:-1], low, low[1:4]])
        low = np.convolve(pad, [0.05, 0.25, 0.4, 0.25, 0.05], "same")[3:-3]
    c.move[:, 2] -= low


def lock_feet(c, height=0.022):
    """Loops only: planted feet move back at one constant speed. Returns that speed (m/s)."""
    n = len(c) - 1
    P = soles(c)[:-1]
    low = P[..., 2].argmin(2)  # heel or toe carries the weight
    H = P[..., 2].min(2)
    v = []
    for k in (0, 1):
        for f in range(n):
            g = (f + 1) % n
            j = low[f, k]
            if H[f, k] < height and P[g, k, j, 2] < height:
                v.append((P[g, k, j, 1] - P[f, k, j, 1]) * c.fps)
    v = float(np.median(v))
    for _ in range(3):
        X = c.joints()
        P = soles(c, X)[:-1]
        for k, s in enumerate("lr"):
            on = H[:, k] < height
            delta = np.zeros((n, 3))
            # Walk each contact run and compare with an ideal straight track.
            starts = [f for f in range(n) if on[f] and not on[f - 1]]
            for f0 in starts:
                run = []
                f = f0
                while on[f % n] and len(run) < n:
                    run.append(f)
                    f += 1
                # Follow the weight point; when it moves from heel to toe, carry the offset over.
                track, base = [], 0.0
                for q, f in enumerate(run):
                    j = low[f % n, k]
                    if q and j != low[(f - 1) % n, k]:
                        base += P[(f - 1) % n, k, low[(f - 1) % n, k], 1] + v / c.fps - P[f % n, k, j, 1]
                    track.append(P[f % n, k, j, 1] + base - v * (f - f0) / c.fps)
                want = np.mean(track)
                for f, y in zip(run, track):
                    delta[f % n, 1] = want - y
                    delta[f % n, 2] = -P[f % n, k, low[f % n, k], 2]
            # Spread the correction smoothly through the swing.
            known = np.nonzero(on)[0]
            for f in range(n):
                if not on[f]:
                    a = min(((f - g) % n, g) for g in known)
                    b = min(((g - f) % n, g) for g in known)
                    w = smooth(a[0] / (a[0] + b[0]))
                    delta[f] = delta[a[1]] * (1 - w) + delta[b[1]] * w
            pad = np.concatenate([delta[-3:], delta, delta[:3]])
            delta = np.stack([np.convolve(pad[:, a], [0.2, 0.6, 0.2], "same")[3:-3] for a in range(3)], 1)
            delta = np.vstack([delta, delta[:1]])
            leg_ik(c, s, X[:, I[f"foot_{s}"]] + delta, X)
    return v


def left_first(c):
    """Start every gait where the left foot is furthest forward, so gaits share one phase."""
    P = soles(c)[:-1, 0, :, 1].mean(1)
    k = int(P.argmin())
    ids = [(k + f) % (len(c) - 1) for f in range(len(c))]
    c.D, c.move = c.D[ids].copy(), c.move[ids].copy()


def stretch(c, seconds):
    """Repeat a loop to a new length."""
    n = len(c) - 1
    times = max(1, round(seconds * c.fps / n))
    ids = list(range(n)) * times + [0]
    return Clip(c.D[ids].copy(), c.move[ids].copy(), c.fps, True)


def thin(c, fps):
    """Resample slow clips to fewer frames."""
    n = max(2, round((len(c) - 1) * fps / c.fps))
    at = np.linspace(0, len(c) - 1, n + 1)
    a = np.minimum(at.astype(int), len(c) - 2)
    k = at - a
    D = qslerp(c.D[a], c.D[a + 1], np.repeat(k[:, None], N, 1))
    return Clip(D, c.move[a] * (1 - k[:, None]) + c.move[a + 1] * k[:, None], n / ((len(c) - 1) / c.fps), c.loop)


def waves(n, seed, amount, slow=(1, 2, 3)):
    """Smooth looping noise from a few whole-number sine waves."""
    r = np.random.default_rng(seed)
    t = np.arange(n) / (n - 1) * 2 * np.pi
    return amount * sum(np.sin(t * k + r.uniform(0, 6.3)) * r.uniform(0.5, 1) / k ** 0.5 for k in slow) / len(slow) ** 0.5


def stand(seconds, shift, feet=None, breath=3.6, seed=1, look=6.0):
    """Quiet standing: weight moves between the legs, chest breathes, head drifts. Feet stay put."""
    n = round(seconds * 30) + 1
    c = Clip(np.repeat(QUIET.D[:1], n, 0).copy(), np.repeat(QUIET.move[:1], n, 0).copy())
    t = np.arange(n) / (n - 1)
    s = shift(t)  # -1 right leg, +1 left leg
    beats = max(1, round(seconds / breath))
    b = 0.5 - 0.5 * np.cos(2 * np.pi * beats * t)
    c.move[:, 0] += 0.034 * s + waves(n, seed, 0.003)
    c.move[:, 2] += -0.0015 * b
    c.move[:, 1] += waves(n, seed + 1, 0.004)
    turn(c, "pelvis", qaxis(FWD, np.radians(3.0) * s))
    turn(c, "spine_01", qaxis(FWD, np.radians(-2.4) * s))
    turn(c, "spine_02", qaxis(FWD, np.radians(-2.0) * s))
    turn(c, "spine_02", qaxis(LEFT, np.radians(-0.8) * b))
    turn(c, "spine_03", qaxis(LEFT, np.radians(-1.3) * b))
    turn(c, "neck_01", qaxis(LEFT, np.radians(1.8) * b))
    turn(c, "clavicle_l", qaxis(FWD, np.radians(1.6) * b))
    turn(c, "clavicle_r", qaxis(FWD, np.radians(-1.6) * b))
    for side, sign in (("l", 1), ("r", -1)):  # arms hang, so undo part of the shoulder lift
        turn(c, f"upperarm_{side}", qaxis(FWD, sign * np.radians(-1.2) * b + waves(n, seed + 5 + sign, 0.012)))
        turn(c, f"lowerarm_{side}", qaxis(LEFT, waves(n, seed + 9 + sign, 0.025)))
    turn(c, "neck_01", qaxis(UP, waves(n, seed + 20, np.radians(look) * 0.4)))
    turn(c, "head", qaxis(UP, waves(n, seed + 20, np.radians(look) * 0.6)))
    turn(c, "head", qaxis(LEFT, waves(n, seed + 21, np.radians(1.6))))
    c.move[:, 2] = -0.0015 * b
    plant_feet(c)
    return c


def arm_ik(c, side, wrist, elbow_dir, hand_frame=None):
    """Put the wrist at `wrist` (frames, 3) with the elbow toward `elbow_dir`."""
    X = c.joints()
    u, l, h = (I[f"{b}_{side}"] for b in ("upperarm", "lowerarm", "hand"))
    la, lb = np.linalg.norm(REF[l] - REF[u]), np.linalg.norm(REF[h] - REF[l])
    S = X[:, u]
    to = wrist - S
    d = np.minimum(np.linalg.norm(to, axis=1, keepdims=True), (la + lb) * 0.998)
    n = to / np.linalg.norm(to, axis=1, keepdims=True)
    pole = np.broadcast_to(np.asarray(elbow_dir, float), n.shape)
    pole = pole - n * np.sum(pole * n, 1, keepdims=True)
    pole = pole / np.linalg.norm(pole, axis=1, keepdims=True)
    x = (la * la - lb * lb + d * d) / (2 * d)
    elbow = S + n * x + pole * np.sqrt(np.maximum(la * la - x * x, 0))
    before = c.D[:, h].copy()
    D_u = qmul(qbetween(qrot(c.D[:, u], REF[l] - REF[u]), elbow - S), c.D[:, u])
    D_l = qmul(qbetween(qrot(c.D[:, l], REF[h] - REF[l]), S + n * d - elbow), c.D[:, l])
    if hand_frame is None:
        D_h = qmul(D_l, qmul(qinv(c.D[:, l]), before))
    else:
        D_h = np.broadcast_to(qmat(hand_frame @ palm(REF, side).T), before.shape).copy()
        # Share the wrist twist with the forearm so the sleeve does not candy-wrap.
        axis = (S + n * d - elbow) / lb
        rel = qmul(D_h, qinv(D_l))
        ang = 2 * np.arctan2(np.sum(rel[:, 1:] * axis, 1), rel[:, 0])
        ang = (ang + np.pi) % (2 * np.pi) - np.pi
        D_l = qmul(qaxis(axis, ang * 0.5), D_l)
    for f in FINGERS:
        for j in (1, 2, 3):
            b = I[f"{f}_0{j}_{side}"]
            c.D[:, b] = qmul(D_h, qmul(qinv(before), c.D[:, b]))
    c.D[:, u], c.D[:, l], c.D[:, h] = D_u, D_l, D_h
    if side == "r":
        c.D[:, I["prop_r"]] = D_h


def finger_pose(c, side, curls, thumb=(0, 0, 0), k=1.0):
    """Explicit finger curls in degrees per joint."""
    hand = c.D[:, I[f"hand_{side}"]]
    F = palm(REF, side)
    sign = -1 if side == "r" else 1
    for f in FINGERS:
        total = np.zeros(3)
        for j in (1, 2, 3):
            b = I[f"{f}_0{j}_{side}"]
            if f == "thumb":
                total = np.radians(thumb)
                q = qmul(qmul(qaxis(qrot(hand, F[:, 1]), np.full(len(c), sign * total[0] * j / 2)), qaxis(qrot(hand, F[:, 0]), np.full(len(c), sign * total[1]))), hand)
            else:
                ang = np.radians(sum(curls[:j]))
                q = qmul(qaxis(qrot(hand, F[:, 1]), np.full(len(c), sign * ang)), hand)
            c.D[:, b] = qslerp(c.D[:, b], q, k)


def talk(c, seed, amount=3.2):
    """Small jaw movement in bursts, like speech."""
    n = len(c)
    t = np.arange(n) / c.fps
    r = np.random.default_rng(seed)
    f = np.round(np.array([2.6, 3.9, 5.1]) * (n - 1) / c.fps) / ((n - 1) / c.fps)
    j = sum(np.sin(2 * np.pi * x * t + r.uniform(0, 6)) for x in f) / 3
    c.D[:, I["jaw"]] = qmul(qaxis(LEFT, np.radians(np.clip(j + 0.25, 0, 1) * amount)), c.D[:, I["head"]])


# ---------------------------------------------------------------- the clips
CLIPS = {}

quiet = take("Idle_Loop")
relax_hands(quiet, 0.75, 0.1)
hang(quiet, 8, 4)
# UAL idles in a guarded stance; bring the feet level and the arms down for a relaxed one.
QUIET = quiet.copy()
for i, n in enumerate(NAMES):  # legs, hips and spine: the plain upright rest pose with a trace of UAL
    stem = n.split("_")[0]
    if stem in ("root", "pelvis", "thigh", "calf"):
        QUIET.D[0, i] = [1, 0, 0, 0]
    elif stem in ("spine", "neck", "head", "jaw", "eye", "lid"):
        QUIET.D[0, i] = qslerp(QUIET.D[0, i], np.array([1.0, 0, 0, 0]), 0.75)
QUIET.D[:], QUIET.move[:] = QUIET.D[:1].copy(), 0
STANCE = {}
for s, x, y, yaw in (("l", 0.092, 0.0, 9), ("r", -0.092, 0.03, -12)):
    for b in ("foot", "ball"):
        QUIET.D[:, I[f"{b}_{s}"]] = qaxis(UP, np.radians(yaw))
    foot = REF[I[f"foot_{s}"]].copy()
    foot[0], foot[1] = x, foot[1] + y
    STANCE[s] = (foot, qrot(qaxis(UP, np.radians(yaw)), FWD))
LEG = {s: np.linalg.norm(REF[I[f"calf_{s}"]] - REF[I[f"thigh_{s}"]]) + np.linalg.norm(REF[I[f"foot_{s}"]] - REF[I[f"calf_{s}"]]) for s in "lr"}


def plant_feet(c, sides="lr", straight=0.9975):
    """Keep the feet in the standing stance and drop the hips just enough for both legs to reach."""
    X = c.joints()
    room = []
    for s in "lr":
        H, foot = X[:, I[f"thigh_{s}"]], STANCE[s][0]
        room.append(foot[2] + np.sqrt((LEG[s] * straight) ** 2 - (H[:, 0] - foot[0]) ** 2 - (H[:, 1] - foot[1]) ** 2) - H[:, 2])
    drop = np.min(room, 0) if sides == "lr" else room["lr".index(sides)]
    c.move[:, 2] += drop
    for s in sides:
        leg_ik(c, s, np.broadcast_to(STANCE[s][0], (len(c), 3)), None, STANCE[s][1])


plant_feet(QUIET)

CLIPS["Idle"] = stand(7.5, lambda t: 0.45 * np.sin(2 * np.pi * t), seed=3, look=5)
CLIPS["IdleShift"] = stand(11, lambda t: np.tanh(3.2 * np.sin(2 * np.pi * t)) * 0.95, seed=11, look=9)
look = stand(12, lambda t: -0.7 + 0.35 * np.sin(2 * np.pi * t), seed=23, look=4)
t = np.linspace(0, 1, len(look))
glance = np.radians(30) * (smooth(t, 0.08, 0.2) - smooth(t, 0.36, 0.48)) - np.radians(34) * (smooth(t, 0.55, 0.66) - smooth(t, 0.82, 0.94))
turn(look, "spine_02", qaxis(UP, glance * 0.12))
turn(look, "neck_01", qaxis(UP, glance * 0.35))
turn(look, "head", qaxis(UP, glance * 0.53))
CLIPS["IdleLook"] = look

LEGS = [f"{b}_{s}" for b in ("thigh", "calf", "foot", "ball") for s in "lr"]
TRUNK = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", "jaw", "eye_l", "eye_r", "lid_l", "lid_r"]
walk = take("Walk_Formal_Loop")
relax_hands(walk, 0.72, 0.12)
hang(walk, 10, 5)
calm(walk, 1.08, LEGS)
low_steps(walk, 0.6)
ground(walk)
speed = {"Walk": lock_feet(walk)}
left_first(walk)
CLIPS["Walk"] = walk

# UAL's jog is a 6 m/s sprint with huge steps. Two calmer versions share its timing, so they blend.
for name, legs_k, lean in (("Jog", 0.42, 0.3), ("Run", 0.58, 0.5)):
    jog = take("Jog_Fwd_Loop")
    relax_hands(jog, 0.35)
    calm(jog, legs_k, LEGS)
    calm(jog, 0.6, [f"{b}_{s}" for b in ("upperarm", "lowerarm", "hand") for s in "lr"] + ["pelvis"])
    for b in TRUNK:  # less forward lean
        jog.D[:, I[b]] = qslerp(np.tile([1.0, 0, 0, 0], (len(jog), 1)), jog.D[:, I[b]], lean + 0.25 * (b[0] in "nhjel"))
    jog.move[:, 2] = jog.move[:-1, 2].mean() * legs_k + (jog.move[:, 2] - jog.move[:-1, 2].mean()) * legs_k
    ground(jog, True)
    speed[name] = lock_feet(jog, 0.03)
    left_first(jog)
    CLIPS[name] = jog

chat = take("Idle_Talking_Loop")
relax_hands(chat, 0.25)
chat = stretch(chat, 6)
base = stand((len(chat) - 1) / 30, lambda t: 0.5 * np.sin(2 * np.pi * t + 1), seed=31, look=5)
legs = [i for n, i in I.items() if n.split("_")[0] in ("root", "pelvis", "thigh", "calf", "foot", "ball")]
back = qmul(base.D[:, I["pelvis"]], qinv(chat.D[:, I["pelvis"]]))
chat.D = qmul(back[:, None], chat.D)
chat.D[:, legs], chat.move = base.D[:, legs], base.move
talk(chat, 5)
CLIPS["Talk"] = chat

# Phone: the right hand holds it at chest height, the head looks down at it.
phone = stand(9, lambda t: 0.75 + 0.2 * np.sin(2 * np.pi * t), seed=41, look=2)
n = len(phone)
turn(phone, "spine_03", qaxis(LEFT, np.radians(4)))
turn(phone, "neck_01", qaxis(LEFT, np.radians(13)))
turn(phone, "head", qaxis(LEFT, np.radians(17)))
turn(phone, "head", qaxis(UP, np.radians(-5)))
X = phone.joints()
chest = X[:, I["spine_03"]]
sway = np.stack([waves(n, 50, 0.006), waves(n, 51, 0.006), waves(n, 52, 0.008)], 1)
# Palm toward the face: fingers point up and to the left, thumb side up.
fingers, facing = np.array([0.22, -0.62, 0.72]), np.array([0.12, 0.62, 0.78])
fingers = fingers / np.linalg.norm(fingers)
back = -(facing - fingers * np.dot(facing, fingers))
back = back / np.linalg.norm(back)
hand = np.stack([fingers, np.cross(back, fingers), back], 1)
arm_ik(phone, "r", chest + np.array([-0.11, -0.27, -0.03]) + sway, np.array([-0.45, 0.3, -0.85]), hand)
finger_pose(phone, "r", (28, 32, 22), (18, 25, 0))
tap = np.clip(np.sin(np.linspace(0, 2 * np.pi * 9, n)), 0, 1) * np.radians(6)
for j in (2, 3):
    b = I[f"thumb_0{j}_r"]
    phone.D[:, b] = qmul(qaxis(qrot(phone.D[:, I["hand_r"]], palm(REF, "r")[:, 1]), -tap), phone.D[:, b])
CLIPS["Phone"] = phone

SEAT = 0.0
for name, clip, sec in (("SitIdle", "Sitting_Idle_Loop", 5), ("SitTalk", "Sitting_Talking_Loop", 5)):
    c = take(clip)
    relax_hands(c, 0.6 if name == "SitIdle" else 0.3, 0.08)
    for k, b in ((0.8, "spine_01"), (0.65, "spine_02"), (0.6, "spine_03"), (0.6, "neck_01")):  # less slouch
        fix = qslerp(np.tile([1.0, 0, 0, 0], (len(c), 1)), qinv(c.D[:, I[b]]), 1 - k)
        turn(c, b, fix)
    c = stretch(c, sec)
    n = len(c)
    SEAT = c.move[0, 1] if name == "SitIdle" else SEAT
    c.move[:, 1] -= SEAT
    turn(c, "neck_01", qaxis(UP, waves(n, 61, np.radians(4))))
    turn(c, "head", qaxis(UP, waves(n, 61, np.radians(6))))
    turn(c, "head", qaxis(LEFT, waves(n, 62, np.radians(2))))
    turn(c, "spine_02", qaxis(LEFT, waves(n, 63, np.radians(0.8), (1, 2))))
    if name == "SitTalk":
        talk(c, 7)
    CLIPS[name] = c
CLIPS["SitDown"] = take("Sitting_Enter", False)
CLIPS["StandUp"] = take("Sitting_Exit", False)
for k in ("SitDown", "StandUp"):
    relax_hands(CLIPS[k], 0.7, 0.1)
    CLIPS[k].move[:, 1] -= SEAT
for k, clip, loop in (("JumpAir", "Jump_Loop", True), ("JumpLand", "Jump_Land", False)):
    CLIPS[k] = take(clip, loop)
    relax_hands(CLIPS[k], 0.4)
    if loop:  # a small hop, not a superhero leap
        CLIPS[k].D = qslerp(np.broadcast_to(QUIET.D[:1], CLIPS[k].D.shape), CLIPS[k].D, 0.45)
    ground(CLIPS[k])  # the physics capsule moves the body up and down

# Turning on the spot: small steps under a quiet upper body.
step = walk.copy()
still = stand((len(walk) - 1) / 30, lambda t: 0 * t, seed=71, look=2)
w = np.zeros(N)
for i, n in enumerate(NAMES):
    stem = n.split("_")[0]
    w[i] = 0.42 if stem in ("pelvis", "thigh", "calf", "foot", "ball") else 0.2
step.D = qslerp(still.D, walk.D, np.repeat(w[None], len(walk), 0))
step.move = still.move * 0.6 + walk.move * 0.4
ground(step)
CLIPS["Turn"] = step


def keyed(seconds, keys, base):
    """Poses at given times (0..1), each a list of (bone, axis, degrees); smooth in between."""
    n = round(seconds * 30)
    c = Clip(np.repeat(base.D[:1], n + 1, 0).copy(), np.repeat(base.move[:1], n + 1, 0).copy(), 30, False)
    times = [k for k, _, _ in keys]
    tt = np.linspace(0, 1, n + 1)
    names = sorted({(b, a) for _, p, _ in keys for b, a in p}, key=lambda x: I[x[0]])
    axis = {"pitch": LEFT, "yaw": UP, "roll": FWD}
    curve = lambda ys: np.array([ys[i := max(0, min(len(times) - 2, np.searchsorted(times, x, "right") - 1))] + (ys[i + 1] - ys[i]) * smooth((x - times[i]) / (times[i + 1] - times[i])) for x in tt])
    for b, a in names:
        turn(c, b, qaxis(axis[a], np.radians(curve([p.get((b, a), 0.0) for _, p, _ in keys]))))
    for a in range(3):
        c.move[:, a] += curve([m[a] for _, _, m in keys])
    return c


# Pitch: positive swings a hanging limb backward (rotation about +x, facing -y).
P = "pitch"
kick = keyed(0.7, [
    (0, {}, (0, 0, 0)),
    (0.32, {("thigh_r", P): 24, ("calf_r", P): 44, ("spine_01", P): 7, ("upperarm_l", P): -34, ("upperarm_r", P): 26, ("pelvis", "yaw"): -12}, (0.03, 0.02, -0.02)),
    (0.55, {("thigh_r", P): -40, ("calf_r", P): 14, ("spine_01", P): -7, ("upperarm_l", P): 34, ("upperarm_r", P): -26, ("pelvis", "yaw"): 12}, (0.035, -0.05, -0.02)),
    (0.72, {("thigh_r", P): -54, ("calf_r", P): -2, ("spine_01", P): -10, ("upperarm_l", P): 26, ("upperarm_r", P): -20, ("pelvis", "yaw"): 14}, (0.035, -0.06, -0.015)),
    (1, {}, (0, 0, 0))], QUIET)
plant_feet(kick, "l", 0.985)
CLIPS["Kick"] = kick

swing = keyed(0.8, [
    (0, {}, (0, 0, 0)),
    (0.35, {("pelvis", "yaw"): -16, ("spine_01", "yaw"): -16, ("spine_02", "yaw"): -14, ("spine_03", "yaw"): -10, ("head", "yaw"): 40}, (-0.03, 0.02, 0)),
    (0.62, {("pelvis", "yaw"): 12, ("spine_01", "yaw"): 12, ("spine_02", "yaw"): 12, ("spine_03", "yaw"): 10, ("head", "yaw"): -28}, (0.03, -0.03, 0)),
    (0.78, {("pelvis", "yaw"): 20, ("spine_01", "yaw"): 18, ("spine_02", "yaw"): 16, ("spine_03", "yaw"): 12, ("head", "yaw"): -40}, (0.035, -0.03, 0)),
    (1, {}, (0, 0, 0))], QUIET)
plant_feet(swing, "lr", 0.965)
# Both hands share one grip that sweeps from the right shoulder, through the front, to the left.
tt = np.linspace(0, 1, len(swing))
at = np.array([0.35, 0.5, 0.62, 0.78])
path = np.array([[-0.34, -0.20, 1.18], [-0.12, -0.50, 0.98], [0.16, -0.50, 0.98], [0.36, -0.24, 1.22]])
grip = np.stack([np.interp(smooth((tt - 0.35) / 0.43) * 0.43 + 0.35, at, path[:, a]) for a in range(3)], 1)
hold = smooth(tt, 0.02, 0.3) - smooth(tt, 0.8, 1.0)
held = swing.copy()
arm_ik(held, "r", grip, np.array([-0.6, 0.3, -0.7]))
arm_ik(held, "l", grip + np.array([0.03, -0.02, 0.07]), np.array([0.6, 0.3, -0.7]))
for s in "lr":
    finger_pose(held, s, (55, 60, 40), (30, 20, 0))
swing.D = qslerp(swing.D, held.D, np.repeat(hold[:, None], N, 1))
CLIPS["Swing"] = swing

# ---------------------------------------------------------------- report and write
for k, c in CLIPS.items():
    P2 = soles(c)
    print(f"RESULT clip {k}: {(len(c) - 1) / c.fps:.2f} s, sole {P2[..., 2].min():.3f}..{P2[..., 2].min((1, 2)).max():.3f} m, hip {c.joints()[:, I['pelvis'], 2].mean():.3f}" + (f", speed {speed[k]:.2f} m/s" if k in speed else ""))

if len(ARGS) > 1:
    # Contact sheet: the skinned reference body, five phases per clip, three-quarter or side view.
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    me = bpy.data.meshes.new("ref")
    me.from_pydata(BODY_V.tolist(), [], BODY_F)
    me.shade_smooth()
    sc = bpy.context.scene
    names = ARGS[1].split(",")
    cols = 6
    for r, k in enumerate(names):
        c = CLIPS[k.split(":")[0]]
        for q in range(cols):
            f = round((len(c) - 1) * q / cols)
            ob = bpy.data.objects.new("p", me.copy())
            sc.collection.objects.link(ob)
            set_co(ob, skin(BODY_V, BODY_W, REF, c.D[f], fk(REF, c.D[f], c.move[f])))
            yaw = {"side": 90, "front": 0}.get(k.partition(":")[2], 40)
            ob.rotation_euler[2] = np.radians(yaw)
            ob.location = (q * 1.25, 0, -r * 2.05)
    for e, rot in ((3.5, (0.8, 0, 0.6)), (1.2, (1.2, 0, -1.2))):
        s = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        s.data.energy, s.rotation_euler, s.data.use_shadow = e, rot, False
        sc.collection.objects.link(s)
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.35, 0.35, 0.4)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = "ORTHO"
    w, h = cols * 1.25, len(names) * 2.05
    cam.data.ortho_scale = max(w, h)
    cam.location = ((cols - 1) * 1.25 / 2, -8, 0.95 - (len(names) - 1) * 2.05 / 2)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.resolution_x, sc.render.resolution_y = int(w * 150), int(h * 150)
    sc.render.filepath = ARGS[0]
    bpy.ops.render.render(write_still=True)

SLOW = {"Idle", "IdleShift", "IdleLook", "Talk", "Phone", "SitIdle", "SitTalk"}
blobs, animations = [], []


def blob(acc, arr):
    blobs.append((acc, arr))
    return len(blobs) - 1


for k, c in CLIPS.items():
    c = thin(c, 12) if k in SLOW else c
    L = np.stack([c.D[:, i] if p < 0 else qmul(qinv(c.D[:, p]), c.D[:, i]) for i, p in enumerate(PARENT)], 1)
    L = L / np.linalg.norm(L, axis=-1, keepdims=True)
    for f in range(1, len(L)):
        L[f] = np.where(np.sum(L[f] * L[f - 1], -1, keepdims=True) < 0, -L[f], L[f])
    q = np.concatenate([game_axes(L[..., 1:]), L[..., :1]], -1)  # x y z w
    times = (np.arange(len(c)) / c.fps).astype(np.float32)
    ta = blob({"componentType": 5126, "type": "SCALAR", "min": [0.0], "max": [float(times[-1])]}, times)
    t0 = blob({"componentType": 5126, "type": "SCALAR", "min": [0.0], "max": [0.0]}, times[:1])
    samplers, channels = [], []

    def channel(node, path, tid, acc):
        samplers.append({"input": tid, "output": acc, "interpolation": "LINEAR"})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": node, "path": path}})

    move = game_axes(REF[I["pelvis"]] + c.move).astype(np.float32)
    channel(I["pelvis"], "translation", ta, blob({"componentType": 5126, "type": "VEC3"}, move))
    for i, n in enumerate(NAMES):
        a = q[:, i]
        if np.abs(a - a[0]).max() < 0.004:  # still bones need one key
            if abs(a[0, 3]) > 0.99999:
                continue
            a, tid = a[:1], t0
        else:
            tid = ta
        channel(i, "rotation", tid, blob({"componentType": 5122, "type": "VEC4", "normalized": True}, np.round(a * 32767).astype(np.int16)))
    extras = {"loop": c.loop}
    if k in speed:
        extras["speed"] = round(speed[k], 4)
    animations.append({"name": k, "samplers": samplers, "channels": channels, "extras": extras})
rest = game_axes(REF)
nodes = []
for i, n in enumerate(NAMES):
    p = PARENT[i]
    node = {"name": n, "translation": np.round(rest[i] - (rest[p] if p >= 0 else 0), 6).tolist()}
    kids = [j for j, q in enumerate(PARENT) if q == i]
    if kids:
        node["children"] = kids
    nodes.append(node)
OUT.mkdir(parents=True, exist_ok=True)
write_glb(OUT / "clips.glb", {"scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes, "animations": animations}, blobs)
print("RESULT clips.glb", (OUT / "clips.glb").stat().st_size, "bytes,", len(NAMES), "bones,", len(CLIPS), "clips")
