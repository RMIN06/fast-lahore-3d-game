"""The tools of every motion script: people_clips.py (clips.glb) and acts_<pack>.py (acts-<pack>.glb).

Not run on its own. `from clip_kit import *` builds the reference body, loads the Quaternius UAL1 motions (CC0) and
gives the helpers below. A pack script makes a dict of clips and hands it to `finish` (docs/ACTS.md has an example).

Blender axes while you work: metres, z up, people face -y, their LEFT is +x. The game's axes are made when writing.
"""
import os, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
if "ASSETS_SRC" not in os.environ:  # a branch folder lies one level deeper than the main one
    os.environ["ASSETS_SRC"] = str(next((d / "assets-src" for d in pathlib.Path(__file__).resolve().parents if (d / "assets-src").is_dir()), "assets-src"))
from human import *

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
N = len(NAMES)
I = INDEX
UP, FWD, LEFT = np.array([0, 0, 1.0]), np.array([0, -1.0, 0]), np.array([1.0, 0, 0])

start()
body, rig = make_body({})
REF = heads(body, rig)
REF[:, :] = np.round(REF, 6)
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


def retime(c, seconds, fps=60, shift=0.0):
    """A loop played in `seconds`, `fps` pictures a second (an even number), beginning `shift` of a cycle earlier."""
    n = 2 * round(seconds * fps / 2)
    at = ((np.arange(n + 1) / n - shift) % 1) * (len(c) - 1)
    a = np.minimum(at.astype(int), len(c) - 2)
    k = at - a
    out = Clip(qslerp(c.D[a], c.D[a + 1], np.repeat(k[:, None], N, 1)), c.move[a] * (1 - k[:, None]) + c.move[a + 1] * k[:, None], n / seconds, True)
    out.D[-1], out.move[-1] = out.D[0], out.move[0]
    return out


def through(u, keys):
    """A smooth curve through (time, value, slope); u may be an array."""
    u = np.asarray(u, float)
    t, y, m = (np.array(k, float) for k in zip(*keys))
    i = np.clip(np.searchsorted(t, u, "right") - 1, 0, len(t) - 2)
    h = t[i + 1] - t[i]
    x = np.clip((u - t[i]) / h, 0, 1)
    return (y[i] * (1 + 2 * x) * (1 - x) ** 2 + y[i + 1] * x * x * (3 - 2 * x)
            + h * (m[i] * x * (1 - x) ** 2 + m[i + 1] * x * x * (x - 1)))


def run_legs(c, speed, duty, front, knee_on, knee_off, lift, thigh, knee, heel=6.0, land=0.045, track=0.055, toe_out=5.0, thigh_at=0.68, knee_at=0.38, soft=1.0):
    """Give a running loop new hips and legs. The feet are planned first, so none of them slides at `speed` (m/s).

    `duty`: share of the cycle one foot stands; `front`: ankle before the hips when it lands (m); `knee_on`,
    `knee_off`: least bend of the knee when the foot lands and leaves; `lift`: how far the heel is up at that moment; `thigh`, `knee`: most
    forward thigh and most bent knee of the free leg; `heel`: how far the toes are up at landing (all degrees);
    `land`: where in the cycle the left foot lands; `track`: feet beside the middle line (m); `thigh_at`,
    `knee_at`: when in the free part that is; `soft`: less than 1 bounces less than free fall asks.
    Phases: down on the heel or the flat foot, the sole stays, then rolls over the ball; the free leg folds, swings
    through and comes back to the ground a little before it lands, as the ground does."""
    n = len(c) - 1
    cycle = n / c.fps
    land, duty = round(land * n) / n, round(duty * n) / n
    way = speed * cycle * duty
    drop = soft * 9.81 * (cycle / 2 / (2 * np.pi)) ** 2  # half of the bounce: free fall at the top of it
    rad = np.radians
    wave = lambda p, k, at: np.cos(2 * np.pi * k * (p - land - at))
    # Pelvis: turns with the leg in front, sinks a little on the side of the free leg.
    pelvis = lambda p: qmul(qmul(qaxis(UP, rad(-5) * wave(p, 1, 0)), qaxis(FWD, rad(-3) * wave(p, 1, duty / 2))), qaxis(LEFT, np.full(np.shape(p), rad(4))))
    legs = {}
    for s, sign, half in (("l", 1, 0.0), ("r", -1, 0.5)):
        t, k, f, b = (I[f"{x}_{s}"] for x in ("thigh", "calf", "foot", "ball"))
        la, lb = np.linalg.norm(REF[k] - REF[t]), np.linalg.norm(REF[f] - REF[k])
        yaw = qaxis(UP, rad(sign * toe_out))
        to_ball = qrot(yaw, np.array([0, REF[b, 1] - REF[f, 1], REF[b, 2] - REF[f, 2]]))
        to_heel = qrot(yaw, np.array([0, 0.045, -REF[f, 2]]))
        legs[s] = (sign, half, t, k, f, b, la, lb, yaw, to_ball, to_heel)

    def hip(p, up, t):
        q = pelvis(p)
        at = REF[I["pelvis"]] + np.stack([0.008 * wave(p, 1, duty / 2), 0 * p, up - drop * wave(p, 2, duty / 2)], -1)
        return at + qrot(q, REF[t] - REF[I["pelvis"]])

    def pitch(x):  # of the foot while it stands; the heel up is positive
        return -rad(heel) * (1 - smooth(x, 0, 0.2)) + rad(lift) * np.clip((x - 0.38) / 0.62, 0, None) ** 1.9

    def standing(x, leg):  # ankle at a share of the stand
        sign, _, _, _, f, _, _, _, _, to_ball, to_heel = leg
        flat = np.stack([np.full_like(x, sign * track), -(front - way * x), np.full_like(x, REF[f, 2])], -1)
        a = pitch(x)
        arm = np.where((a < 0)[..., None], to_heel, to_ball)
        return flat + arm - qrot(qaxis(LEFT, a), arm)

    def bend(ankle, H, la, lb):  # thigh forward, knee bent: seen from the side
        y, z = -(ankle - H)[..., 1], (ankle - H)[..., 2]
        d2 = np.minimum(y * y + z * z, ((la + lb) * 0.9995) ** 2)
        kn = np.arccos(np.clip((d2 - la * la - lb * lb) / (2 * la * lb), -1, 1))
        return np.arctan2(y, -z) + np.arctan2(lb * np.sin(kn), la + lb * np.cos(kn)), kn

    # Hips as high as the leg allows that lands or leaves the ground.
    lo, hi = -0.25, 0.1
    leg = legs["l"]
    for _ in range(40):
        up = (lo + hi) / 2
        x = np.array([0.0, 1.0])
        H, a = hip(land + x * duty, up, leg[2]), standing(x, leg)
        far = np.linalg.norm((a - H)[:, 1:], axis=1) >= leg[6] + leg[7]
        straight = far.any() or (bend(a, H, leg[6], leg[7])[1] < rad([knee_on, knee_off])).any()
        lo, hi = (lo, up) if straight else (up, hi)

    P = np.arange(n + 1) / n
    c.move[:] = np.stack([0.008 * wave(P, 1, duty / 2), 0 * P, up - drop * wave(P, 2, duty / 2)], 1)
    c.D[:, I["pelvis"]] = pelvis(P)
    for s, leg in legs.items():
        sign, half, t, k, f, b, la, lb, yaw, _, _ = leg
        # Angles of thigh, knee and ankle while standing, also a little before and after.
        def angles(x):
            th, kn = bend(standing(x, leg), hip(land + half + x * duty, up, t), la, lb)
            return np.stack([th, kn, pitch(x) - (kn - th)])
        e = 1e-3
        off, on = angles(np.array([1.0]))[:, 0], angles(np.array([0.0]))[:, 0]
        to_u = (1 - duty) / duty / e
        d_off = (off - angles(np.array([1 - e]))[:, 0]) * to_u
        # The leg swings back so fast that the foot meets the ground at the speed of the ground.
        first = hip(np.array([land + half]), up, t)[0] - standing(np.array([0.0]), leg)[0]
        meet = speed * cycle * (1 - duty) / first[2]
        p = (P - land - half + 1e-9) % 1
        stands = p <= duty + 1e-6
        u = np.clip((p - duty) / (1 - duty), 0, 1)
        # The thigh goes on behind for a moment, the knee stretches a last bit; before landing the leg opens and comes back.
        th = through(u, [(0, off[0], d_off[0]), (0.09, off[0] - rad(5), 0), (thigh_at, rad(thigh), 0), (1, on[0], -meet)])
        kn = through(u, [(0, off[1], np.clip(d_off[1], -2, 0)), (0.05, off[1] - rad(1), 0), (knee_at, rad(knee), 0), (0.92, on[1] - rad(1), 0), (1, on[1], 0)])
        an = through(u, [(0, off[2], 0), (0.22, rad(8), 0), (0.58, rad(-14), 0), (1, on[2], 0)])
        H = hip(P, up, t)
        free = H + np.stack([0 * P, -(la * np.sin(th) + lb * np.sin(th - kn)), -(la * np.cos(th) + lb * np.cos(th - kn))], 1)
        free[:, 0] = sign * track
        x = np.clip(p / duty, 0, 1)
        ankle = np.where(stands[:, None], standing(x, leg), free)
        a = np.where(stands, pitch(x), an + kn - th)
        toes = np.where(stands, np.minimum(a, 0), a * smooth(u, 0, 0.3))
        c.D[:, f], c.D[:, b] = qmul(qaxis(LEFT, a), yaw), qmul(qaxis(LEFT, toes), yaw)
        c.D[:, t] = c.D[:, k] = [1, 0, 0, 0]
        aim = FWD + LEFT * sign * 0.06
        leg_ik(c, s, ankle, None, aim)
        c.D[:, k] = c.D[:, t]  # the shin turns with the thigh, then bends
        leg_ik(c, s, ankle, None, aim)
    c.D[-1], c.move[-1] = c.D[0], c.move[0]
    return speed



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
    """Put the wrist at `wrist` (frames, 3) with the elbow toward `elbow_dir`.

    `hand_frame`: one frame of the function of that name, or the world turn of the hand per frame (frames, 4)."""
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
        one = np.shape(hand_frame) == (3, 3)
        D_h = np.broadcast_to(qmat(hand_frame @ palm(REF, side).T) if one else hand_frame, before.shape).copy()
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


def hand_frame(side, fingers, facing):
    """For arm_ik: the fingers point along `fingers`, the open palm looks to `facing` (Blender axes)."""
    f = np.asarray(fingers, float) / np.linalg.norm(fingers)
    p = np.asarray(facing, float) - f * np.dot(facing, f)
    out = p / np.linalg.norm(p) * (-1 if side == "r" else 1)
    return np.stack([f, np.cross(out, f), out], 1)


def talk(c, seed, amount=3.2):
    """Small jaw movement in bursts, like speech."""
    n = len(c)
    t = np.arange(n) / c.fps
    r = np.random.default_rng(seed)
    f = np.round(np.array([2.6, 3.9, 5.1]) * (n - 1) / c.fps) / ((n - 1) / c.fps)
    j = sum(np.sin(2 * np.pi * x * t + r.uniform(0, 6)) for x in f) / 3
    c.D[:, I["jaw"]] = qmul(qaxis(LEFT, np.radians(np.clip(j + 0.25, 0, 1) * amount)), c.D[:, I["head"]])


# ---------------------------------------------------------------- the two poses everything starts from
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


SEAT = float(take("Sitting_Idle_Loop").move[0, 1])  # the hips of someone seated are drawn above the spot of the person


def sitting(clip="Sitting_Idle_Loop", hands=0.6, seconds=5):
    """Sitting on a chair of 0.45 m: the base of every clip for people on chairs."""
    c = take(clip)
    relax_hands(c, hands, 0.08)
    for k, b in ((0.8, "spine_01"), (0.65, "spine_02"), (0.6, "spine_03"), (0.6, "neck_01")):  # less slouch
        fix = qslerp(np.tile([1.0, 0, 0, 0], (len(c), 1)), qinv(c.D[:, I[b]]), 1 - k)
        turn(c, b, fix)
    c = stretch(c, seconds)
    n = len(c)
    c.move[:, 1] -= SEAT
    turn(c, "neck_01", qaxis(UP, waves(n, 61, np.radians(4))))
    turn(c, "head", qaxis(UP, waves(n, 61, np.radians(6))))
    turn(c, "head", qaxis(LEFT, waves(n, 62, np.radians(2))))
    turn(c, "spine_02", qaxis(LEFT, waves(n, 63, np.radians(0.8), (1, 2))))
    return c


def blend(a, b, k):
    """From clip `a` to clip `b` of the same length; k is 0..1, one number or one per frame."""
    k = np.broadcast_to(np.asarray(k, float), (len(a),))
    return Clip(qslerp(a.D, b.D, np.repeat(k[:, None], N, 1)), a.move * (1 - k[:, None]) + b.move * k[:, None], a.fps, a.loop)


# ---------------------------------------------------------------- pictures and files


def sheet(path, rows, n=6, views=("turn",)):
    """Contact sheet: the reference body, `n` moments across, one line per row and view.

    A row is a clip, or (clip, partner's clip, distance): two people who face each other that far apart.
    Views: front, side, turn (three-quarter). Removes the scene, so call it when all clips are made."""
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    me = bpy.data.meshes.new("ref")
    me.from_pydata(BODY_V.tolist(), [], BODY_F)
    me.shade_smooth()
    sc = bpy.context.scene
    lines = [(row if isinstance(row, tuple) else (row, None, 0.0), view) for row in rows for view in ([views] if isinstance(views, str) else views)]
    wide = 1.25 + max(d for (_, _, d), _ in lines)
    skins = [bpy.data.materials.new(k) for k in ("one", "two")]
    for m, tone in zip(skins, ((0.8, 0.8, 0.8, 1), (0.45, 0.6, 0.85, 1))):
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = tone
    for r, ((one, two, apart), view) in enumerate(lines):
        yaw = np.radians({"side": 90, "front": 0}.get(view, 40))
        for q in range(n):
            for who, c in enumerate((one, two)):
                if c is None:
                    continue
                # A loop never shows its first frame twice; a one-shot shows its last one.
                f = round((len(c) - 1) * q / (n if c.loop else n - 1))
                ob = bpy.data.objects.new("p", me.copy())
                ob.data.materials.append(skins[who])
                sc.collection.objects.link(ob)
                set_co(ob, skin(BODY_V, BODY_W, REF, c.D[f], fk(REF, c.D[f], c.move[f])))
                ob.rotation_euler[2] = yaw + who * np.pi
                away = apart * (who - 0.5) if two else 0.0
                ob.location = (q * wide + np.sin(yaw) * away, -np.cos(yaw) * away, -r * 2.05)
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
    w, h = n * wide, len(lines) * 2.05
    cam.data.ortho_scale = max(w, h)
    cam.location = ((n - 1) * wide / 2, -8, 0.95 - (len(lines) - 1) * 2.05 / 2)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.resolution_x, sc.render.resolution_y = int(w * 150), int(h * 150)
    sc.render.filepath = str(pathlib.Path(path).resolve())
    bpy.ops.render.render(write_still=True)


def write_clips(path, clips, slow=(), speed={}):
    """The compact animation file: one skeleton, no mesh. Clips named in `slow` keep 12 frames a second."""
    blobs, animations, known = [], [], {}

    def blob(acc, arr):
        key = (acc["type"], arr.tobytes())  # the same numbers in several clips are written once
        if key not in known:
            known[key] = len(blobs)
            blobs.append((acc, arr))
        return known[key]

    for k, c in clips.items():
        c = thin(c, 12) if k in slow else c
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
            samplers.append({"input": tid, "output": acc})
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
        extras = {"loop": bool(c.loop)}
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
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    write_glb(path, {"scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes, "animations": animations}, blobs)
    print("RESULT", path.name, path.stat().st_size, "bytes,", len(NAMES), "bones,", len(clips), "clips")


def report(clips, speed={}):
    for k, c in clips.items():
        P2 = soles(c)
        print(f"RESULT clip {k}: {(len(c) - 1) / c.fps:.2f} s, sole {P2[..., 2].min():.3f}..{P2[..., 2].min((1, 2)).max():.3f} m, hip {c.joints()[:, I['pelvis'], 2].mean():.3f}" + (f", speed {speed[k]:.2f} m/s" if k in speed else ""))


def finish(pack, clips, slow=(), pairs={}, path=None):
    """End of a pack script: checks and writes public/world/people/acts-<pack>.glb (or `path`).

    `pairs`: {clip: (partner's clip, distance in metres)}, only for the pictures.
    `-- sheet.png [Clip,Clip] [frames]` also renders a contact sheet: front and side, pairs from the side and turned."""
    for k, c in clips.items():
        gap = np.abs(np.sum(c.D[0] * c.D[-1], -1)).min()
        assert not c.loop or gap > 0.9995, f"{k} is a loop, but ends in another pose than it begins"
    report(clips)
    if ARGS:
        names = ARGS[1].split(",") if len(ARGS) > 1 and ARGS[1] else list(clips)
        n = int(ARGS[2]) if len(ARGS) > 2 else 10
        rows = [(clips[k], clips[pairs[k][0]], pairs[k][1]) if k in pairs else clips[k] for k in names]
        out = pathlib.Path(ARGS[0])
        alone, two = [r for r in rows if not isinstance(r, tuple)], [r for r in rows if isinstance(r, tuple)]
        if alone:
            sheet(out, alone, n, ("front", "side"))
        if two:
            sheet(out.with_stem(out.stem + "-pairs") if alone else out, two, n, ("side", "turn"))
    write_clips(path or OUT / f"acts-{pack}.glb", clips, slow)
