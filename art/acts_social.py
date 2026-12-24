"""Builds public/world/people/acts-social.glb: greeting, laughing and talking with the hands (docs/ACTS.md).

    blender -b --factory-startup -P art/acts_social.py [-- sheet.png [WaveNear,Shake] [frames]]

Own work on the shared skeleton. Hands go where they are sent by IK: on the heart, over the mouth, into the other's
hand. Pairs are made for hips 0.95 m apart; src/realism/people-meet.ts corrects the last centimetres in the game.
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clip_kit import *

CLIPS = {}
APART = 0.95
BACK = np.array([0, 1.0, 0])
RIGHT = -LEFT
TORSO = BODY_W[:, [I[b] for b in ("pelvis", "spine_01", "spine_02", "spine_03")]].sum(1) > 0.6


kit_pose = finger_pose


def finger_pose(c, side, curls, thumb=(0, 0, 0), k=1.0):
    """The kit counts away from the palm; here positive numbers close the hand."""
    kit_pose(c, side, [-a for a in curls], (-thumb[0], thumb[1], 0), k)


def clasp_fingers(c, k):
    """Right hand in right hand: the fingers lie along the other's hand, a little closed (more would go through it),
    and the thumb comes down over it."""
    finger_pose(c, "r", (5, 11, 11), (10, 8, 0), k)
    F = palm(REF, "r")
    out = qrot(c.D[:, I["hand_r"]], F[:, 2])
    d = REF[I["thumb_02_r"]] - REF[I["thumb_01_r"]]
    wide = np.arctan2(d @ F[:, 1], d @ F[:, 0])
    for j in (1, 2, 3):
        b = I[f"thumb_0{j}_r"]
        c.D[:, b] = qmul(qaxis(out, -0.55 * wide * np.broadcast_to(k, (len(c),))), c.D[:, b])


def front(x, z, off=0.03):
    """A point in front of the chest or belly at rest, `off` metres before the skin (room for the cloth)."""
    near = TORSO & (np.abs(BODY_V[:, 0] - x) < 0.03) & (np.abs(BODY_V[:, 2] - z) < 0.03)
    return np.array([x, BODY_V[near, 1].min() - off, z])


def on(c, bone, p):
    """A point of the resting body, carried along by `bone`: one place per frame."""
    i = I[bone]
    return c.joints()[:, i] + qrot(c.D[:, i], np.asarray(p, float) - REF[i])


def bump(t, a, b, c, d):
    """0, rises from a to b, stays, falls from c to d."""
    return smooth(t, a, b) - smooth(t, c, d)


def pitch(c, amounts, k):
    """Bend forward: degrees per bone, times k (one number per frame)."""
    for bone, deg in amounts.items():
        turn(c, bone, qaxis(LEFT, np.radians(deg) * k))


def yaw(c, amounts, k):
    """Turn to the left."""
    for bone, deg in amounts.items():
        turn(c, bone, qaxis(UP, np.radians(deg) * k))


def tilt(c, amounts, k):
    """Lean to the right."""
    for bone, deg in amounts.items():
        turn(c, bone, qaxis(FWD, np.radians(deg) * k))


def shrug(c, deg):
    """Lift both shoulders; the arms go up with them and stay as they hang."""
    for s, sign in (("l", 1), ("r", -1)):
        turn(c, f"clavicle_{s}", qaxis(FWD, sign * np.radians(deg)))
        turn(c, f"upperarm_{s}", qaxis(FWD, -sign * np.radians(deg)))


def mouth(c, deg):
    turn(c, "jaw", qaxis(LEFT, np.radians(deg)))


def eyes_smile(c, k):
    for s in "lr":
        turn(c, f"lid_{s}", qaxis(LEFT, np.radians(7) * k))


def once(seconds, seed, shift=0.0, look=1.5):
    """Quiet standing that begins and ends in the same pose, and the time 0..1."""
    c = stand(seconds, lambda t: shift * np.sin(np.pi * t), seed=seed, look=look)
    c.loop = False
    return c, np.linspace(0, 1, len(c))


def flow(times, values, t):
    """Values at key times, eased in between. A value is one point or one per frame."""
    n = len(t)
    V = [np.broadcast_to(np.asarray(v, float), (n, np.shape(v)[-1])) for v in values]
    out = V[0].copy()
    for a, b, v in zip(times, times[1:], V[1:]):
        k = smooth(t, a, b)[:, None]
        out = out * (1 - k) + v * k
    return out


def hand(c, side, keys, ramp=0.1, loop=False):
    """Lead a hand through keys (time 0..1, where its palm is, fingers point to, palm looks to, elbow points to).

    Without a place (None) the hand rests as in the clip. The clip `c` is changed."""
    n = len(c)
    t = np.linspace(0, 1, n)
    base = c.copy()
    X = c.joints()
    u, l, h = (I[f"{b}_{side}"] for b in ("upperarm", "lowerarm", "hand"))
    pole = X[:, l] - (X[:, u] + X[:, h]) / 2
    F = palm(REF, side)
    times, wrists, turns, poles, there = [], [], [], [], []
    for key in keys:
        times.append(key[0])
        there.append(key[1] is not None)
        if key[1] is None:
            wrists.append(X[:, h]), turns.append(c.D[:, h]), poles.append(pole / np.linalg.norm(pole, axis=1, keepdims=True))
            continue
        _, at, fingers, facing, elbow = key
        frame_ = hand_frame(side, fingers, facing)
        f, p = frame_[:, 0], frame_[:, 2] * (-1 if side == "r" else 1)
        wrists.append(np.broadcast_to(np.asarray(at, float), (n, 3)) - f * 0.095 - p * 0.022)
        turns.append(np.broadcast_to(qmat(frame_ @ F.T), (n, 4)))
        poles.append(np.broadcast_to(np.asarray(elbow, float) / np.linalg.norm(elbow), (n, 3)))
    wrist, elbow = flow(times, wrists, t), flow(times, poles, t)
    q = turns[0].copy()
    for a, b, v in zip(times, times[1:], turns[1:]):
        q = qslerp(q, v, smooth(t, a, b))
    arm_ik(c, side, wrist, elbow, q)
    if loop or all(there):
        return
    # Exactly the quiet arm where it rests: before the first place and after the last one.
    i, j = there.index(True), len(there) - 1 - there[::-1].index(True)
    k = bump(t, times[i - 1], min(times[i - 1] + ramp, times[i]), max(times[j + 1] - ramp, times[j]), times[j + 1])
    ids = branch(f"upperarm_{side}")
    c.D[:, ids] = qslerp(base.D[:, ids], c.D[:, ids], np.repeat(k[:, None], len(ids), 1))


def step_in(c, k, far=0.22, hips=0.13):
    """Half a step forward with the right foot and back again; k is 0..1 per frame."""
    lift = 0.05 * np.sin(np.pi * k) * (np.abs(np.gradient(k)) > 1e-4)
    c.move[:, 1] -= hips * k
    X = c.joints()
    goal = {"l": np.broadcast_to(STANCE["l"][0], (len(c), 3)), "r": STANCE["r"][0] + np.stack([0 * k, -far * k, lift], 1)}
    room = []
    for s in "lr":
        H = X[:, I[f"thigh_{s}"]]
        room.append(goal[s][:, 2] + np.sqrt((LEG[s] * 0.9975) ** 2 - (H[:, 0] - goal[s][:, 0]) ** 2 - (H[:, 1] - goal[s][:, 1]) ** 2) - H[:, 2])
    c.move[:, 2] += np.minimum(room[0], np.where(lift > 0.001, np.maximum(room[1], room[0]), room[1]))
    for s in "lr":
        leg_ik(c, s, goal[s], None, STANCE[s][1])


def laugh(c, k, hz=4.2, body=1.0, jaw=11.0):
    """Shoulders, chest and belly shake with every breath that is pushed out; k is how hard, per frame."""
    t = np.arange(len(c)) / c.fps
    beat = np.sin(2 * np.pi * hz * t)
    shrug(c, k * body * (2.2 + 2.6 * beat))
    pitch(c, {"spine_01": 1.5, "spine_02": -1.3, "spine_03": 1.6, "head": -1.2}, k * body * beat)
    mouth(c, k * (jaw * 0.75 + jaw * 0.25 * beat))
    eyes_smile(c, k)


def keep(name, c, fps=15):
    """One-shots need fewer pictures than thirty a second. (Open hands keep one shape in a clip: that saves a third.)"""
    CLIPS[name] = thin(c, fps) if fps < 30 else c


# ---------------------------------------------------------------- greeting from a distance
SHOULDER = REF[I["upperarm_r"]]

# Small and near: the hand comes up beside the shoulder and swings from the elbow, with a short nod.
c, t = once(2.3, 201, 0.3)
swing = np.sin(2 * np.pi * 2.3 * 2.3 * t) * bump(t, 0.2, 0.32, 0.62, 0.76)
pitch(c, {"neck_01": 4, "head": 5}, bump(t, 0.12, 0.3, 0.34, 0.55))
tilt(c, {"head": -4}, bump(t, 0.2, 0.4, 0.6, 0.85))
at = np.stack([-0.335 + 0.035 * swing, np.full(len(t), -0.27), 1.40 - 0.006 * swing ** 2], 1)
hand(c, "r", [(0.02, None), (0.26, at, (-0.12, -0.12, 1), (0.1, -1, -0.05), (-0.45, 0.35, -0.85)),
              (0.68, at, (-0.12, -0.12, 1), (0.1, -1, -0.05), (-0.45, 0.35, -0.85)), (0.98, None)])
turn(c, "hand_r", qaxis(FWD, np.radians(-11) * swing))
finger_pose(c, "r", (8, 10, 6), (4, 6, 0))
keep("WaveNear", c)

# Big and far: the whole arm over the head, the weight goes to the other leg.
c, t = once(3.0, 202, 0.8)
swing = np.sin(2 * np.pi * 1.55 * 3.0 * t) * bump(t, 0.18, 0.3, 0.68, 0.8)
turn(c, "clavicle_r", qaxis(FWD, np.radians(-13) * bump(t, 0.05, 0.25, 0.72, 0.95)))
tilt(c, {"spine_02": -2.5, "spine_03": -2.5, "head": 3}, bump(t, 0.05, 0.3, 0.7, 0.97))
pitch(c, {"neck_01": -3, "head": -4}, bump(t, 0.05, 0.3, 0.7, 0.97))
at = np.stack([-0.36 + 0.13 * swing, np.full(len(t), -0.17), 1.93 - 0.03 * swing ** 2], 1)
high = ((-0.08, -0.12, 1), (0.05, -1, -0.1), (-0.9, 0.15, -0.25))
hand(c, "r", [(0.02, None), (0.12, (-0.40, -0.30, 1.25), (-0.2, -0.5, 1), (0.2, -1, -0.2), (-0.7, 0.4, -0.6)), (0.28, at, *high), (0.72, at, *high),
              (0.86, (-0.40, -0.30, 1.25), (-0.2, -0.5, 1), (0.2, -1, -0.2), (-0.7, 0.4, -0.6)), (0.98, None)])
turn(c, "hand_r", qaxis(FWD, np.radians(-14) * swing))
finger_pose(c, "r", (3, 5, 3), (0, 4, 0))
keep("WaveFar", c)

# The hand on the heart with a slight bow of the head: salam without shaking hands.
c, t = once(2.7, 203, -0.3)
pitch(c, {"spine_02": 2, "spine_03": 4, "neck_01": 6, "head": 8}, bump(t, 0.2, 0.42, 0.52, 0.8))
heart = on(c, "spine_03", front(0.035, 1.27))
flat = ((0.92, -0.12, 0.34), (0.1, 1, 0), (-0.75, -0.25, -0.6))
hand(c, "r", [(0.03, None), (0.34, heart, *flat), (0.68, heart, *flat), (0.98, None)])
finger_pose(c, "r", (4, 8, 6), (4, 0, 0))
keep("Heart", c)

# A plain nod, with a trace of the chest in it.
c, t = once(1.5, 204)
pitch(c, {"spine_03": 1.8, "neck_01": 6, "head": 9}, bump(t, 0.08, 0.36, 0.4, 0.72) - 0.16 * bump(t, 0.0, 0.12, 0.12, 0.26))
eyes_smile(c, bump(t, 0.1, 0.4, 0.6, 0.95))
keep("Nod", c)

# ---------------------------------------------------------------- two people, right hand in right hand
SIDE = (-0.45, 0.6, -0.75)


def shaking(t, seconds, a, b, hz, high):
    return high * np.sin(2 * np.pi * hz * (t * seconds - a)) * bump(t * seconds, a, a + 0.12, b - 0.2, b)


# Everyday handshake: reach out, two or three shakes, let go.
c, t = once(3.0, 211, 0.3, 1)
hold = bump(t, 0.08, 0.3, 0.62, 0.92)
pitch(c, {"spine_01": 2, "spine_02": 3, "spine_03": 2, "neck_01": -2}, hold)
pitch(c, {"neck_01": 3, "head": 6}, bump(t, 0.26, 0.38, 0.4, 0.6))
yaw(c, {"spine_02": 3, "spine_03": 4, "neck_01": -4, "head": -3}, hold)
mid = np.stack([np.full(len(t), -0.004), np.full(len(t), -APART / 2), 1.02 + shaking(t, 3.0, 0.95, 2.0, 2.7, 0.024)], 1)
grip = ((0.10, -1, 0.02), (1, 0.05, -0.05), SIDE)
hand(c, "r", [(0.05, None), (0.30, mid, *grip), (0.68, mid, *grip), (0.96, None)])
clasp_fingers(c, bump(t, 0.24, 0.34, 0.62, 0.72))
keep("Shake", c)

# Warm: the left hand closes over the other's hand, head and back bow a little longer.
c, t = once(3.9, 212, 0.3, 1)
hold = bump(t, 0.06, 0.26, 0.7, 0.94)
pitch(c, {"spine_01": 3, "spine_02": 5, "spine_03": 4, "neck_01": -2}, hold)
pitch(c, {"neck_01": 4, "head": 8}, bump(t, 0.24, 0.38, 0.48, 0.68))
mid = np.stack([np.full(len(t), -0.004), np.full(len(t), -APART / 2), 1.02 + shaking(t, 3.9, 1.05, 2.75, 2.1, 0.022)], 1)
hand(c, "r", [(0.04, None), (0.24, mid, *grip), (0.76, mid, *grip), (0.97, None)])
over = mid + np.array([0.058, -0.045, 0.012])
hand(c, "l", [(0.14, None), (0.36, over, (-0.22, -1, -0.12), (-1, 0.1, -0.15), (0.5, 0.55, -0.75)), (0.70, over, (-0.22, -1, -0.12), (-1, 0.1, -0.15), (0.5, 0.55, -0.75)), (0.92, None)])
clasp_fingers(c, bump(t, 0.2, 0.28, 0.72, 0.8))
finger_pose(c, "l", (24, 28, 16), (8, 8, 0))
keep("ShakeWarm", c)

# Young friends: the hands clap together, half a step in, a pat on the shoulder.
c, t = once(3.4, 213, 0.0, 1)
near = bump(t, 0.24, 0.42, 0.62, 0.84)
step_in(c, near)
pitch(c, {"spine_01": 3, "spine_02": 5, "spine_03": 4, "neck_01": -4, "head": -3}, near)
yaw(c, {"spine_02": 7, "spine_03": 9, "neck_01": -8, "head": -6}, near)
clasp = ((0.12, -0.75, 0.62), (1, 0.12, 0), (-0.6, 0.35, -0.75))
mid = np.stack([np.full(len(t), -0.004), np.full(len(t), -APART / 2), 1.17 + 0.02 * near], 1)
hand(c, "r", [(0.02, None), (0.13, (-0.34, -0.36, 1.16), (-0.1, -0.8, 0.6), (1, -0.1, 0), (-0.7, 0.4, -0.6)), (0.23, mid, *clasp), (0.70, mid, *clasp), (0.96, None)], 0.08)
pat = np.sin(2 * np.pi * 3.2 * 3.4 * t) * bump(t, 0.44, 0.47, 0.6, 0.63)
shoulder = np.stack([0.315 + 0.02 * pat, np.full(len(t), -0.70), 1.345 + 0.03 * np.maximum(pat, 0)], 1)
pose_l = ((-0.12, -0.95, 0.25), (-0.85, 0.2, -0.45), (0.75, 0.2, -0.5))
hand(c, "l", [(0.20, None), (0.42, shoulder, *pose_l), (0.63, shoulder, *pose_l), (0.90, None)])
clasp_fingers(c, bump(t, 0.19, 0.27, 0.66, 0.74))
finger_pose(c, "l", (8, 10, 6), (2, 4, 0))
eyes_smile(c, bump(t, 0.1, 0.3, 0.7, 0.95))
keep("Clap", c)

# ---------------------------------------------------------------- laughing
# A quick giggle: chin down, shoulders up, over in a moment.
c, t = once(2.1, 221, 0.4)
k = bump(t, 0.06, 0.2, 0.5, 0.9)
pitch(c, {"spine_03": 3, "neck_01": 5, "head": 4}, bump(t, 0.08, 0.3, 0.45, 0.85))
tilt(c, {"head": 5}, k)
laugh(c, k, 4.6, 0.75, 7)
keep("Giggle", c, 19)

# From the belly: back first, then bent over it, one hand on the belly; the shoulders go up and down.
c, t = once(4.0, 222, -0.5)
k = bump(t, 0.05, 0.16, 0.6, 0.95) * (0.82 + 0.18 * np.sin(2 * np.pi * 3 * t))
pitch(c, {"spine_01": -3, "spine_02": -4, "spine_03": -4, "neck_01": -5, "head": -7}, bump(t, 0.04, 0.2, 0.26, 0.46))
pitch(c, {"spine_01": 5, "spine_02": 7, "spine_03": 7, "neck_01": 5, "head": 3}, bump(t, 0.3, 0.52, 0.6, 0.93))
laugh(c, k, 3.6, 1.35, 14)
beat = np.sin(2 * np.pi * 3.6 * 4.0 * t)
c.move[:, 2] += 0.006 * k * (beat - 1)
plant_feet(c)
belly = on(c, "spine_01", front(-0.03, 1.07, 0.045)) + np.stack([0 * t, -0.006 * k * beat, 0 * t], 1)
rest_on = ((0.92, -0.18, -0.12), (0.05, 1, 0), (-0.8, 0.05, -0.55))
hand(c, "r", [(0.08, None), (0.30, belly, *rest_on), (0.74, belly, *rest_on), (0.98, None)])
finger_pose(c, "r", (6, 10, 8), (4, 0, 0))
keep("Belly", c, 19)

# Laughing behind the hand, turned a little aside.
c, t = once(3.0, 223, 0.6)
k = bump(t, 0.06, 0.2, 0.6, 0.92)
pitch(c, {"spine_03": 4, "neck_01": 6, "head": 5}, bump(t, 0.08, 0.28, 0.6, 0.92))
yaw(c, {"neck_01": 6, "head": 7}, bump(t, 0.12, 0.36, 0.56, 0.9))
laugh(c, k, 4.4, 0.8, 6)
lips = on(c, "head", REF[I["jaw"]] * [1, 0, 1] + np.array([-0.012, REF[I["eye_l"], 1] - 0.052, -0.06]))
cover = ((0.93, 0.05, 0.30), (0.12, 1, 0.05), (-0.55, -0.35, -0.8))
hand(c, "r", [(0.05, None), (0.26, lips, *cover), (0.66, lips, *cover), (0.97, None)])
finger_pose(c, "r", (4, 8, 6), (4, 0, 0))
keep("LaughHand", c, 19)

# Laughing, half a step in and a slap on the friend's shoulder.
c, t = once(3.2, 224, 0.0, 1)
k = bump(t, 0.04, 0.14, 0.62, 0.94)
near = bump(t, 0.12, 0.3, 0.52, 0.78)
step_in(c, near, 0.24, 0.15)
pitch(c, {"spine_01": 4, "spine_02": 6, "spine_03": 5, "neck_01": -3}, near)
yaw(c, {"spine_02": 9, "spine_03": 11, "neck_01": -9, "head": -8}, near)
laugh(c, k, 4.1, 0.95, 12)
hits = np.abs(np.sin(np.pi * 2.6 * (3.2 * t - 1.02))) * bump(t, 0.30, 0.33, 0.5, 0.54)
on_it = np.stack([-0.215 - 0.05 * hits, -0.86 + 0.05 * hits, 1.43 + 0.10 * hits], 1)
slap = ((0.30, -0.92, 0.10), (0.45, -0.25, -0.85), (-0.85, 0.1, -0.2))
hand(c, "r", [(0.04, None), (0.20, (-0.42, -0.45, 1.50), (-0.05, -0.7, 0.7), (0.4, -0.8, -0.3), (-0.8, 0.3, -0.5)), (0.31, on_it, *slap), (0.56, on_it, *slap), (0.90, None)], 0.08)
finger_pose(c, "r", (6, 8, 5), (2, 4, 0))
keep("Slap", c, 19)

# On a chair: a laugh that rocks back and forth.
c = sitting(seconds=2.7)
c.loop = False
t = np.linspace(0, 1, len(c))
k = bump(t, 0.05, 0.18, 0.58, 0.93)
pitch(c, {"spine_01": -3, "spine_02": -3, "neck_01": -4, "head": -5}, bump(t, 0.05, 0.22, 0.28, 0.5))
pitch(c, {"spine_01": 5, "spine_02": 5, "spine_03": 4, "neck_01": 3}, bump(t, 0.32, 0.55, 0.6, 0.95))
laugh(c, k, 4.1, 1.0, 10)
keep("SitLaugh", c, 19)

# ---------------------------------------------------------------- talking in a group: loops
UPWARD = (0, -0.35, 1)


def talking(name, seconds, seed, shift, right, left, nods=(), curls=(14, 16, 10)):
    """A loop for somebody who explains: hands go from key to key and come back to the first one."""
    c = stand(seconds, lambda t: shift * np.sin(2 * np.pi * t), seed=seed, look=9)
    t = np.linspace(0, 1, len(c))
    for at, deg in nods:
        pitch(c, {"neck_01": deg * 0.4, "head": deg * 0.6}, bump(t, at - 0.045, at, at, at + 0.06))
    for side, keys in (("r", right), ("l", left)):
        if keys:
            hand(c, side, [*keys, (1.0, *keys[0][1:])], loop=True)
            finger_pose(c, side, curls, (6, 8, 0))
    return c


R_LOW, L_LOW = (-0.20, -0.33, 1.02), (0.20, -0.33, 1.02)
ELBOW_R, ELBOW_L = (-0.55, 0.5, -0.7), (0.55, 0.5, -0.7)

# Both hands: hold it, open it, set it down piece by piece.
c = talking("Explain", 8.0, 231, 0.7, [
    (0.0, R_LOW, (0.35, -1, 0.1), (0.45, 0.1, 1), ELBOW_R),
    (0.10, (-0.15, -0.36, 1.12), (0.3, -1, 0.25), (0.9, 0, 0.3), ELBOW_R),
    (0.17, (-0.15, -0.38, 1.03), (0.3, -1, 0.05), (0.9, 0, 0.2), ELBOW_R),
    (0.32, (-0.34, -0.36, 1.12), (-0.25, -1, 0.2), (0.25, -0.2, 1), ELBOW_R),
    (0.42, (-0.36, -0.35, 1.08), (-0.3, -1, 0.1), (0.25, -0.2, 1), ELBOW_R),
    (0.55, (-0.10, -0.36, 1.16), (0.35, -0.8, 0.4), (0.8, 0.5, 0.1), ELBOW_R),
    (0.61, (-0.12, -0.42, 1.05), (0.3, -1, -0.05), (0.8, 0.2, 0.1), ELBOW_R),
    (0.68, (-0.12, -0.37, 1.13), (0.35, -0.9, 0.3), (0.8, 0.4, 0.1), ELBOW_R),
    (0.74, (-0.14, -0.43, 1.03), (0.3, -1, -0.05), (0.8, 0.2, 0.1), ELBOW_R),
    (0.88, (-0.28, -0.32, 1.06), (0.0, -1, 0.15), (0.35, 0, 1), ELBOW_R),
], [
    (0.0, L_LOW, (-0.35, -1, 0.1), (-0.45, 0.1, 1), ELBOW_L),
    (0.11, (0.14, -0.36, 1.12), (-0.3, -1, 0.25), (-0.9, 0, 0.3), ELBOW_L),
    (0.18, (0.14, -0.38, 1.03), (-0.3, -1, 0.05), (-0.9, 0, 0.2), ELBOW_L),
    (0.34, (0.33, -0.36, 1.10), (0.25, -1, 0.2), (-0.25, -0.2, 1), ELBOW_L),
    (0.44, (0.35, -0.35, 1.06), (0.3, -1, 0.1), (-0.25, -0.2, 1), ELBOW_L),
    (0.56, (0.13, -0.30, 1.02), (-0.7, -0.8, 0.0), (0, 0.1, 1), ELBOW_L),
    (0.76, (0.13, -0.30, 1.01), (-0.7, -0.8, 0.0), (0, 0.1, 1), ELBOW_L),
    (0.90, (0.26, -0.32, 1.05), (0.0, -1, 0.15), (-0.35, 0, 1), ELBOW_L),
], nods=((0.17, 5), (0.61, 5), (0.74, 6)))
CLIPS["Explain"] = c

# One hand does the talking, the other hangs.
c = talking("ExplainOne", 7.0, 232, -0.8, [
    (0.0, (-0.24, -0.30, 1.03), (0.1, -1, 0.15), (0.5, 0, 1), ELBOW_R),
    (0.09, (-0.25, -0.36, 1.16), (0.05, -1, 0.35), (0.6, -0.1, 0.8), ELBOW_R),
    (0.16, (-0.25, -0.38, 1.06), (0.05, -1, 0.05), (0.6, -0.1, 0.8), ELBOW_R),
    (0.24, (-0.27, -0.37, 1.15), (0.0, -1, 0.35), (0.6, -0.1, 0.8), ELBOW_R),
    (0.31, (-0.27, -0.39, 1.05), (0.0, -1, 0.05), (0.6, -0.1, 0.8), ELBOW_R),
    (0.48, (-0.40, -0.33, 1.13), (-0.45, -1, 0.25), (0.2, -0.3, 1), ELBOW_R),
    (0.60, (-0.38, -0.33, 1.10), (-0.4, -1, 0.15), (0.2, -0.3, 1), ELBOW_R),
    (0.75, (-0.16, -0.28, 1.17), (0.6, -0.6, 0.45), (0.3, 1, 0.2), ELBOW_R),
    (0.84, (-0.20, -0.32, 1.10), (0.4, -0.9, 0.2), (0.5, 0.4, 0.8), ELBOW_R),
], None, nods=((0.16, 5), (0.31, 5), (0.80, 4)), curls=(16, 20, 12))
CLIPS["ExplainOne"] = c

# Listening: one hand holds the other in front, the head nods and tilts.
c = stand(8.0, lambda t: 0.9 * np.sin(2 * np.pi * t), seed=233, look=5)
t = np.linspace(0, 1, len(c))
for a, deg in ((0.16, 7), (0.235, 5), (0.62, 8), (0.90, 4)):
    pitch(c, {"neck_01": deg * 0.4, "head": deg * 0.6}, bump(t, a - 0.05, a, a, a + 0.055))
tilt(c, {"head": 5}, bump(t, 0.34, 0.44, 0.54, 0.66))
low = on(c, "spine_01", front(0.0, 0.99, 0.045))
under, over = low + np.array([0.03, -0.004, -0.012]), low + np.array([-0.02, -0.038, 0.006])
still = lambda at, *rest: [(0.0, at, *rest), (1.0, at, *rest)]
hand(c, "l", still(under, (-0.80, -0.30, -0.45), (-0.1, 1, -0.1), (0.75, 0.35, -0.5)), loop=True)
hand(c, "r", still(over, (0.80, -0.28, -0.48), (0.1, 1, 0.0), (-0.75, 0.35, -0.5)), loop=True)
finger_pose(c, "l", (14, 18, 12), (4, 0, 0))
finger_pose(c, "r", (18, 26, 16), (8, 0, 0))
CLIPS["Listen"] = c

# Arms folded, the weight on one leg, a nod now and then.
c = stand(8.0, lambda t: 0.75 + 0.25 * np.cos(2 * np.pi * t), seed=234, look=8)
t = np.linspace(0, 1, len(c))
for a, deg in ((0.30, 6), (0.72, 5)):
    pitch(c, {"neck_01": deg * 0.4, "head": deg * 0.6}, bump(t, a - 0.05, a, a, a + 0.06))
pitch(c, {"spine_02": -2, "spine_03": -1}, np.ones(len(t)))
arm_l = on(c, "spine_03", (0.172, -0.155, 1.205))
arm_r = on(c, "spine_03", (-0.198, -0.185, 1.235))
hand(c, "r", still(arm_l, (0.97, 0.12, 0.10), (0.05, 1, 0), (-0.55, -0.35, -0.8)), loop=True)
hand(c, "l", still(arm_r, (-0.93, 0.28, 0.16), (0.15, 1, 0.1), (0.55, -0.55, -0.75)), loop=True)
finger_pose(c, "r", (34, 44, 26), (8, 6, 0))
finger_pose(c, "l", (36, 44, 26), (8, 6, 0))
CLIPS["Folded"] = c

# Showing the way: a look, the arm goes out with it, twice, and back to the one who asked.
c, t = once(3.8, 235, -0.7)
go = bump(t, 0.06, 0.24, 0.62, 0.9)
yaw(c, {"spine_02": -7, "spine_03": -9}, go)
yaw(c, {"neck_01": -12, "head": -16}, bump(t, 0.08, 0.26, 0.42, 0.56))
pitch(c, {"neck_01": 3, "head": 4}, bump(t, 0.58, 0.66, 0.67, 0.78))
again = bump(t, 0.40, 0.46, 0.47, 0.55)
at = np.stack([-0.62 + 0.05 * again, -0.46 + 0.05 * again, 1.36 - 0.06 * again], 1)
way = ((-0.72, -0.72, 0.04), (0.35, -0.35, -0.85), (-0.3, 0.5, -0.85))
hand(c, "r", [(0.03, None), (0.13, (-0.34, -0.34, 1.15), (-0.4, -0.9, 0.4), (0.6, -0.2, -0.7), (-0.5, 0.4, -0.8)), (0.27, at, *way), (0.64, at, *way), (0.96, None)])
k = bump(t, 0.08, 0.2, 0.68, 0.88)
index = c.D[:, [I[f"index_0{j}_r"] for j in (1, 2, 3)]].copy()
straight = c.D[:, [I["hand_r"]]]
finger_pose(c, "r", (55, 65, 35), (22, 20, 0), k)
c.D[:, [I[f"index_0{j}_r"] for j in (1, 2, 3)]] = qslerp(index, np.broadcast_to(straight, index.shape), np.repeat(k[:, None], 3, 1))
keep("Point", c)


def close_fingers(c, k=0.8):
    """The resting hands of the bodies spread their fingers; bring them side by side."""
    for s in "lr":
        F = palm(REF, s)
        out = qrot(c.D[:, I[f"hand_{s}"]], F[:, 2])
        for f in FINGERS:
            if f == "thumb":
                continue
            d = REF[I[f"{f}_02_{s}"]] - REF[I[f"{f}_01_{s}"]]
            wide = np.arctan2(d @ F[:, 1], d @ F[:, 0])
            for j in (1, 2, 3):
                b = I[f"{f}_0{j}_{s}"]
                c.D[:, b] = qmul(qaxis(out, np.full(len(c), -k * wide)), c.D[:, b])


for name, clip in CLIPS.items():
    close_fingers(clip, 0.5 if name.startswith("Wave") else 0.85)

LOOPS = {"Explain", "ExplainOne", "Listen", "Folded"}
finish("social", CLIPS, slow=LOOPS, pairs={"Shake": ("Shake", APART), "ShakeWarm": ("ShakeWarm", APART), "Clap": ("Clap", APART), "Slap": ("Giggle", APART)})
