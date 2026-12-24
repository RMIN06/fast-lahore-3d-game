"""Builds public/world/people/acts-cafe.glb: tea and food, for people at the cafe tables and with a paper cup outside.

    blender -b --factory-startup -P art/acts_cafe.py [-- sheet.png [SipBlow,Rice] [10]]

Own work: written with inverse kinematics, no recording. Every clip begins and ends in the quiet sitting (or standing) pose,
so cups and spoons are picked up from the table and put back on it within the clip. Things on the table stand at the places
below; src/realism/acts/cafe.ts has the same numbers in the axes of the game, and people-fit.ts moves the hands of taller and
shorter people so that they still meet table and mouth. Food goes to the mouth with the right hand.
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clip_kit import *

TOP = 0.755  # the table
CUP = np.array([-0.10, -0.46, TOP + 0.035])  # middle of the tea cup on the table
PLATE = np.array([0.0, -0.45, TOP])
SPOON = np.array([-0.135, -0.43, TOP + 0.022])  # where the fingers take the spoon from the plate
FRIES = np.array([-0.22, -0.48, TOP + 0.045])  # shared: at the right hand of one, at the left hand of the other
NAPKIN = np.array([-0.20, -0.40, TOP + 0.012])
LIPS = np.array([0.0, -0.114, -0.015])  # between the lips, from the head joint

# ---------------------------------------------------------------- tools


def curve(t, *keys):
    """A smooth line through (seconds, value); it stands still between two equal values and never overshoots."""
    x = np.array([k[0] for k in keys], float)
    y = np.array([np.atleast_1d(np.asarray(k[1], float)) for k in keys])
    h = np.diff(x)[:, None]
    d = np.diff(y, axis=0) / h
    m = np.zeros_like(y)
    if len(x) > 2:
        same = d[:-1] * d[1:] > 0
        with np.errstate(divide="ignore", invalid="ignore"):
            m[1:-1] = np.where(same, 2 * d[:-1] * d[1:] / (d[:-1] + d[1:]), 0)
    i = np.clip(np.searchsorted(x, t, "right") - 1, 0, len(x) - 2)
    u = np.clip((t - x[i]) / h[i, 0], 0, 1)[:, None]
    out = (2 * u**3 - 3 * u**2 + 1) * y[i] + (u**3 - 2 * u**2 + u) * h[i] * m[i] + (3 * u**2 - 2 * u**3) * y[i + 1] + (u**3 - u**2) * h[i] * m[i + 1]
    return out[:, 0] if out.shape[1] == 1 else out


def turns(t, *keys):
    """The same for rotations (quaternions)."""
    x = np.array([k[0] for k in keys], float)
    q = np.array([k[1] for k in keys])
    i = np.clip(np.searchsorted(x, t, "right") - 1, 0, len(x) - 2)
    return qslerp(q[i], q[i + 1], smooth((t - x[i]) / (x[i + 1] - x[i])))


SEATED = sitting(seconds=10)
for b in ("pelvis", "thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r", "ball_l", "ball_r"):  # the legs rest
    SEATED.D[:, I[b]] = SEATED.D[0, I[b]]
SEATED.move[:] = SEATED.move[0]


def seated(seconds, begin=0.0):
    """Quiet sitting to build on, and its seconds."""
    n = round(seconds * 30) + 1
    ids = (np.arange(n) + round(begin * 30)) % (len(SEATED) - 1)
    c = Clip(SEATED.D[ids].copy(), SEATED.move[ids].copy(), 30, False)
    return c, np.arange(n) / 30


def lean(c, spine=0.0, neck=0.0, head=0.0, yaw=0.0, side=0.0):
    """Degrees forward (spine, neck, head), to the left (yaw) and tilted (side); numbers or one per frame."""
    r = lambda k: np.broadcast_to(np.radians(k), (len(c),))
    for b in ("spine_01", "spine_02", "spine_03"):
        turn(c, b, qaxis(LEFT, r(spine) / 3))
    turn(c, "neck_01", qmul(qaxis(UP, r(yaw) * 0.45), qaxis(LEFT, r(neck))))
    turn(c, "head", qmul(qaxis(UP, r(yaw) * 0.55), qmul(qaxis(FWD, r(side)), qaxis(LEFT, r(head)))))


def eyes(c, down=0.0, lids=0.0):
    """Look down by degrees; close the lids by 0..1."""
    r = np.broadcast_to(np.radians(down), (len(c),))
    for s in "lr":
        turn(c, f"eye_{s}", qaxis(LEFT, r))
        turn(c, f"lid_{s}", qaxis(LEFT, np.maximum(r * 0.45, 0) + 0.5 * np.broadcast_to(lids, (len(c),))))


def jaw(c, degrees):
    turn(c, "jaw", qaxis(LEFT, np.radians(np.maximum(np.broadcast_to(degrees, (len(c),)), 0))))


def chew(t, begin, end, rate=1.45, amount=3.4):
    """Jaw degrees while chewing between two moments; every bite a little different."""
    on = smooth(t, begin, begin + 0.3) - smooth(t, end - 0.5, end)
    return on * amount * (0.5 - 0.5 * np.cos(2 * np.pi * rate * (t - begin) + 0.4 * np.sin(1.9 * t))) * (0.8 + 0.2 * np.sin(2.3 * t + begin))


def lips(c):
    """Between the lips, every frame."""
    return c.joints()[:, I["head"]] + qrot(c.D[:, I["head"]], LIPS[None])


unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)


def grip(side, up, facing):
    """Hand rotation: the thumb's side of the fist points `up`, the palm looks to `facing`."""
    up = unit(up)
    p = unit(np.asarray(facing, float) - up * np.dot(facing, up))
    return qmat(hand_frame(side, np.cross(p, up) if side == "r" else np.cross(up, p), p))


AIM = 55.0  # what the fingertips of the right hand hold points this far (degrees) from the fingers to the palm's side


def aim(to, up=(0, 0, 1)):
    """Right hand rotation: what the fingertips hold points `to`, its upper side `up`."""
    to = unit(to)
    up = unit(np.asarray(up, float) - to * np.dot(up, to))
    f = qrot(qaxis(up, np.radians(-AIM)), to)
    return qmat(hand_frame("r", f, np.cross(up, f)))


def step(side):
    """From the wrist to the place where the hand closes, in the frame of the hand; as `grip` in src/realism/people.ts."""
    return np.array([0.9 * np.linalg.norm(REF[I[f"middle_01_{side}"]] - REF[I[f"hand_{side}"]]), 0, -0.03 if side == "r" else 0.03])


def arm(c, side, at, frame_q, elbow, k, tool=(0, 0, 0)):
    """The point `tool` of the hand's frame goes to `at`; k (0..1 per frame) blends from the arm as it was."""
    n = len(c)
    Q = np.broadcast_to(frame_q, (n, 4))
    X = c.joints()
    u, l, h = (I[f"{b}_{side}"] for b in ("upperarm", "lowerarm", "hand"))
    la, lb = np.linalg.norm(REF[l] - REF[u]), np.linalg.norm(REF[h] - REF[l])
    S = X[:, u]
    k = np.broadcast_to(np.asarray(k, float), (n,))
    before = c.D[:, h].copy()
    hold = qmat(palm(REF, side))
    reach = (step(side) + np.asarray(tool, float))[None]
    Dh = qslerp(before, qmul(Q, qinv(hold)), k)
    wrist = lambda p: p - qrot(qmul(Dh, np.broadcast_to(hold, (n, 4))), reach)
    # From the lap up close to the body and then over the table, never through its edge.
    start = X[:, h] + qrot(qmul(before, np.broadcast_to(hold, (n, 4))), reach)
    over = np.broadcast_to(CLOSE * ([1, 1, 1] if side == "r" else [-1, 1, 1]), (n, 3))
    to = wrist(mix(k, mix(k, start, over), mix(k, over, np.broadcast_to(at, (n, 3))))) - S
    far = np.linalg.norm(to, axis=1, keepdims=True)
    MISS.append(max(0.0, float((far[:, 0] - (la + lb) * 0.998)[np.asarray(k) > 0.99].max(initial=0))))
    d, dirn = np.minimum(far, (la + lb) * 0.998), to / far
    pole = mix(k, unit(X[:, l] - S), np.broadcast_to(unit(np.asarray(elbow, float)), dirn.shape))
    pole = pole - dirn * np.sum(pole * dirn, 1, keepdims=True)
    pole = pole / np.linalg.norm(pole, axis=1, keepdims=True)
    x = (la * la - lb * lb + d * d) / (2 * d)
    E = S + dirn * x + pole * np.sqrt(np.maximum(la * la - x * x, 0))
    W = S + dirn * d
    Du = qmul(qbetween(qrot(c.D[:, u], REF[l] - REF[u]), E - S), c.D[:, u])
    Dl = qmul(qbetween(qrot(Du, REF[h] - REF[l]), W - E), Du)
    # The forearm takes half of the wrist's twist, and the upper arm none.
    axis = (W - E) / lb
    rel = qmul(Dh, qinv(Dl))
    ang = 2 * np.arctan2(np.sum(rel[:, 1:] * axis, 1), rel[:, 0])
    ang = np.unwrap((ang + np.pi) % (2 * np.pi) - np.pi)
    Dl = qmul(qaxis(axis, ang * 0.55), Dl)
    for f in FINGERS:
        for j in (1, 2, 3):
            b = I[f"{f}_0{j}_{side}"]
            c.D[:, b] = qmul(Dh, qmul(qinv(before), c.D[:, b]))
    for b, D in ((u, Du), (l, Dl)):
        c.D[:, b] = qslerp(c.D[:, b], D, smooth(k, 0, 0.15))
    c.D[:, h] = Dh
    if side == "r":
        c.D[:, I["prop_r"]] = c.D[:, h]


MISS = []
CLOSE = np.array([-0.24, -0.09, 0.93])  # draws a hand back to the body on its way between lap and table
# Finger poses: degrees per joint towards the palm; the thumb towards the palm and across it.
OPEN = ((14, 16, 10), (10, 22))
HANDLE = ((60, 66, 34), (30, 30))  # through the handle of a cup
AROUND = ((30, 40, 26), (16, 50))  # round a paper cup
ROUND = ((46, 50, 30), (12, 52))  # round a paratha roll
PINCH = ((36, 30, 10), (16, 52))  # with the fingertips
FLAT = ((10, 14, 8), (4, 14))


def fingers(c, side, *poses):
    """(pose, weight per frame) one over the other."""
    for (curls, (bend, across)), k in poses:
        # finger_pose of the kit counts away from the palm.
        finger_pose(c, side, [-a for a in curls], (-bend, across, 0), np.broadcast_to(k, (len(c),)))


def tilt(angle, q):
    """Tip a cup towards the face (degrees, per frame)."""
    return qmul(qaxis(LEFT, -np.radians(angle)), q)


def at_lips(mouth, angle, rim=0.034, radius=0.037):
    """The middle of a cup whose rim touches the lower lip while it is tipped."""
    a = np.radians(angle)
    zero = np.zeros_like(a)
    up, back = np.stack([zero, np.sin(a), np.cos(a)], 1), np.stack([zero, np.cos(a), -np.sin(a)], 1)
    return mouth + np.array([0, -0.004, -0.012]) - up * rim - back * radius


def mix(k, a, b):
    k = np.asarray(k)[:, None]
    return a * (1 - k) + b * k


CLIPS = {}
VIA = np.array([-0.24, -0.25, 0.90])  # over the edge of the table, not through it
HOLD_AT_TABLE = grip("r", (0, 0, 1), (np.cos(0.35), -np.sin(0.35), 0))
HOLD_AT_MOUTH = grip("r", (0, 0, 1), (np.cos(0.75), np.sin(0.75), 0))
BESIDE = (0, 0, -0.066)  # the middle of the cup, seen from the hand on its handle
ELBOW = (-0.75, 0.25, -0.6)


def drink(seconds, take_at, give_at, to_mouth, tip, hold=None, begin=0.0, body=None):
    """The way of a tea cup: from the table to the mouth and back. `to_mouth`: 0 hold place .. 1 lips; `tip`: degrees."""
    c, t = seated(seconds, begin)
    if body:
        body(c, t)
    near = np.maximum(to_mouth(t), 0)
    tip = tip(t)
    hold = np.broadcast_to(CUP + np.array([0.0, 0.10, 0.17]) if hold is None else hold(c, t), (len(c), 3))
    lifted = smooth(t, take_at + 0.12, take_at + 0.95) - smooth(t, give_at - 0.95, give_at - 0.08)
    cup = mix(lifted, np.broadcast_to(CUP, hold.shape), mix(near, hold, at_lips(lips(c), tip)))
    k = smooth(t, 0.05, take_at - 0.35) - smooth(t, give_at + 0.4, seconds - 0.05)
    there = smooth(t, take_at - 0.6, take_at - 0.05) - smooth(t, give_at + 0.05, give_at + 0.6)
    cup = mix(there, np.broadcast_to(VIA, hold.shape), cup)
    q = tilt(tip * lifted, qslerp(np.broadcast_to(HOLD_AT_TABLE, (len(c), 4)), HOLD_AT_MOUTH, np.maximum(near, 0.35) * lifted))
    arm(c, "r", cup, q, ELBOW, k, BESIDE)
    closed = smooth(t, take_at - 0.2, take_at + 0.08) - smooth(t, give_at - 0.02, give_at + 0.25)
    fingers(c, "r", (OPEN, k), (HANDLE, closed))
    return c, t, cup


# ---------------------------------------------------------------- tea, sitting

# Blows on it, sips carefully, puts it down.
T = 7.4


def blowing(c, t):
    puff = sum(smooth(t, a, a + 0.25) - smooth(t, a + 0.75, a + 1.0) for a in (1.9, 3.1))
    lean(c, curve(t, (0, 0), (1.7, 8), (5.6, 8), (T, 0)) + 1.5 * puff, curve(t, (0, 0), (1.6, 8), (5.6, 6), (T, 0)), curve(t, (0, 0), (0.7, 12), (1.8, 7), (4.3, 7), (4.9, -3), (5.4, -2), (6.3, 10), (T, 0)))
    eyes(c, curve(t, (0, 0), (0.6, 14), (5.4, 14), (6.4, 10), (T, 0)))
    jaw(c, 2.4 * puff + 2.2 * (smooth(t, 4.4, 4.6) - smooth(t, 5.0, 5.3)))


blow_hold = lambda c, t: lips(c) + np.array([-0.012, -0.115, -0.075])
CLIPS["SipBlow"] = drink(T, 0.95, 6.4, lambda t: smooth(t, 4.0, 4.6) - smooth(t, 5.25, 5.8), lambda t: 6 + 22 * (smooth(t, 4.3, 4.8) - smooth(t, 5.0, 5.4)), blow_hold, 0.0, blowing)[0]

# A noisy sip, then a content breath: leans back, eyes closed for a moment.
T = 6.6


def slurping(c, t):
    joy = smooth(t, 3.2, 3.8) - smooth(t, 4.9, 5.5)
    pull = smooth(t, 1.9, 2.1) - smooth(t, 2.8, 3.0)
    lean(c, curve(t, (0, 0), (1.8, 11), (2.9, 11), (3.8, -4), (4.7, -5), (T, 0)), curve(t, (0, 0), (1.8, 9), (2.9, 7), (3.9, -4), (4.7, -4), (T, 0)), curve(t, (0, 0), (0.8, 12), (1.8, 2), (2.9, -5), (3.9, -8), (4.7, -7), (5.5, 6), (T, 0)), side=3 * joy)
    for b, a in (("clavicle_l", 2.5), ("clavicle_r", -2.5)):  # breathes in, sighs
        turn(c, b, qaxis(FWD, np.radians(a) * (smooth(t, 3.0, 3.7) - smooth(t, 3.9, 4.9))))
    eyes(c, 12 * (smooth(t, 0.2, 0.7) - smooth(t, 2.8, 3.2)), 0.95 * joy)
    jaw(c, 3.0 * pull + 3.4 * (smooth(t, 3.8, 4.05) - smooth(t, 4.5, 4.9)))


CLIPS["SipLoud"] = drink(T, 0.85, 5.7, lambda t: smooth(t, 1.2, 1.9) - smooth(t, 2.95, 3.6), lambda t: 12 + 16 * (smooth(t, 1.9, 2.8) - smooth(t, 2.9, 3.3)), lambda c, t: np.array([-0.12, -0.33, 0.93]), 1.4, slurping)[0]

# In a hurry: three gulps, head back.
T = 4.8


def gulping(c, t):
    swallow = sum(np.exp(-(((t - a) / 0.13) ** 2)) for a in (1.95, 2.45, 2.95))
    lean(c, curve(t, (0, 0), (1.3, 2), (2.2, -3), (3.2, -4), (T, 0)), curve(t, (0, 0), (1.4, 2), (3.0, -5), (T, 0)) - 1.2 * swallow, curve(t, (0, 0), (0.6, 8), (1.5, -4), (3.1, -20), (3.7, 2), (T, 0)) + 2 * swallow)
    eyes(c, 8 * (smooth(t, 0.2, 0.6) - smooth(t, 1.2, 1.6)), 0.35 * (smooth(t, 1.6, 2) - smooth(t, 3, 3.4)))
    jaw(c, 2.6 * (smooth(t, 1.3, 1.55) - smooth(t, 3.1, 3.35)) + 1.2 * swallow)


CLIPS["Gulps"] = drink(T, 0.7, 4.0, lambda t: smooth(t, 0.95, 1.45) - smooth(t, 3.15, 3.7), lambda t: curve(t, (0, 4), (1.4, 20), (3.1, 58), (3.6, 4), (4.8, 0)), lambda c, t: np.array([-0.12, -0.36, 0.92]), 2.8, gulping)[0]

# Both hands warm themselves on the cup in front of the chest; a small sip in between.
T = 8.6


def warming(c, t):
    lean(c, curve(t, (0, 0), (1.8, 6), (7.0, 6), (T, 0)), curve(t, (0, 0), (1.8, 5), (4.2, 3), (5.4, 5), (T, 0)), curve(t, (0, 0), (0.8, 10), (1.9, 4), (3.8, 3), (4.7, -2), (5.6, 5), (T, 0)), yaw=curve(t, (0, 0), (2.4, 0), (3.3, 14), (4.0, 0), (T, 0)))
    for b, a in (("clavicle_l", 3), ("clavicle_r", -3)):  # drawn-up shoulders
        turn(c, b, qaxis(FWD, np.radians(a) * (smooth(t, 1.4, 2.2) - smooth(t, 6.6, 7.4))))
    eyes(c, curve(t, (0, 0), (0.6, 10), (2.2, 8), (3.0, 0), (4.2, 8), (7.0, 8), (T, 0)))
    jaw(c, 2.2 * (smooth(t, 4.4, 4.6) - smooth(t, 5.0, 5.3)))


warm_at = lambda c, t: np.array([-0.02, -0.30, 1.0]) + np.stack([0 * t, 0 * t, 0.006 * np.sin(2 * np.pi * t / 3.4)], 1)
c, t, cup = drink(T, 0.95, 7.7, lambda t: smooth(t, 3.9, 4.5) - smooth(t, 5.1, 5.8), lambda t: 4 + 20 * (smooth(t, 4.3, 4.7) - smooth(t, 4.9, 5.3)), warm_at, 4.0, warming)
both = smooth(t, 1.5, 2.2) - smooth(t, 6.4, 7.1)
hug = tilt(20 * (smooth(t, 4.3, 4.7) - smooth(t, 4.9, 5.3)), np.broadcast_to(grip("l", (0, 0, 1), (-0.95, -0.3, 0)), (len(c), 4)))
arm(c, "l", cup + np.stack([0.05 * (1 - both), 0 * t, 0 * t], 1), hug, (0.75, 0.25, -0.6), both, (0, -0.004, 0.006))
fingers(c, "l", (AROUND, both))
CLIPS["Warm"] = c

# Stirring: small circles, the spoon stays in the hand's fingertips.
T = 5.8
TIP = 0.102  # from the fingertips to the bowl of the spoon
PINCHED = np.array([0.024, 0.017, -0.049])  # where the fingertips meet in PINCH, in the frame of the hand
point = unit([np.cos(np.radians(AIM)), 0, -np.sin(np.radians(AIM))])
SPOON_TIP = PINCHED + TIP * point
c, t = seated(T, 5.2)
lean(c, curve(t, (0, 0), (1.2, 7), (4.2, 7), (T, 0)), curve(t, (0, 0), (1.0, 7), (4.4, 7), (T, 0)), curve(t, (0, 0), (0.7, 13), (3.0, 11), (3.6, 0), (T, 0)), yaw=curve(t, (0, 0), (2.8, -3), (3.6, 10), (T, 0)))
eyes(c, curve(t, (0, 0), (0.6, 14), (2.9, 14), (3.4, 0), (4.4, 8), (T, 0)))
LIES = np.array([-0.19, -0.42, TOP + 0.003])  # the spoon beside the cup, its bowl away from the person
round_ = 2 * np.pi * 1.35 * (t - 1.6)
stirring = smooth(t, 1.6, 2.0) - smooth(t, 3.7, 4.0)
inside = CUP + np.stack([0.013 * np.cos(round_) * stirring, 0.013 * np.sin(round_) * stirring, -0.012 + 0 * t], 1)
over = CUP + np.array([-0.01, 0.0, 0.11])
flat, dip = aim((0.12, -1, -0.12)), aim((0.20, -0.22, -0.95), (0.9, -0.1, 0.45))
tip_lies = LIES + TIP * unit([0.12, -1, -0.02])
way = curve(t, (0, VIA), (0.5, VIA + [0.02, -0.12, 0.02]), (0.85, tip_lies + [0, 0, 0.0]), (0.95, tip_lies), (1.35, over), (1.6, inside[48]), (3.95, inside[48]), (4.2, over), (4.65, tip_lies), (4.75, tip_lies), (5.25, VIA + [0, -0.1, 0.03]), (T, VIA + [0, -0.1, 0.03]))
way = mix(stirring, way, inside)
q = turns(t, (0, flat), (0.95, flat), (1.4, dip), (4.15, dip), (4.65, flat), (T, flat))
k = smooth(t, 0.02, 0.6) - smooth(t, 5.1, T - 0.03)
arm(c, "r", way, q, (-0.7, 0.35, -0.6), k, SPOON_TIP)
fingers(c, "r", (OPEN, k), (PINCH, smooth(t, 0.6, 0.88) - smooth(t, 4.72, 4.95)))
CLIPS["Stir"] = c

# Talks with the cup in the hand; the free hand helps.
T = 8.4


def telling(c, t):
    lean(c, curve(t, (0, 0), (1.6, 3), (4.0, 5), (6.6, 2), (T, 0)), curve(t, (0, 0), (0.8, 5), (1.8, 0), (T, 0)), curve(t, (0, 0), (0.8, 10), (1.7, 0), (2.6, 4), (3.2, -2), (4.0, 4), (4.7, -1), (5.5, 3), (6.3, -1), (7.2, 7), (T, 0)), yaw=curve(t, (0, 0), (1.8, 9), (3.0, 13), (4.6, -9), (5.8, -7), (7.0, 0), (T, 0)), side=curve(t, (0, 0), (2.8, 3), (4.6, -3), (6.4, 0), (T, 0)))
    eyes(c, 9 * (smooth(t, 0.2, 0.6) - smooth(t, 1.3, 1.7) + smooth(t, 6.7, 7.0) - smooth(t, 7.7, 8.1)))


tell_hold = lambda c, t: np.array([-0.15, -0.35, 0.93]) + np.stack([0.02 * np.sin(1.7 * t), 0.012 * np.sin(1.3 * t + 1), 0.016 * np.sin(2.1 * t + 2)], 1)
c, t, cup = drink(T, 0.95, 7.5, lambda t: 0 * t, lambda t: 3 + 3 * np.sin(1.7 * t), tell_hold, 6.0, telling)
free = smooth(t, 1.5, 2.2) - smooth(t, 6.0, 6.9)
beat = curve(t, (0, 0), (2.2, 0), (2.6, 1), (3.0, 0.1), (3.5, 0.9), (4.0, 0), (4.4, 1), (4.9, 0.2), (5.5, 0.8), (6.2, 0), (T, 0))
arm(c, "l", np.array([0.21, -0.31, 0.90]) + np.stack([0.05 * beat, -0.05 * beat, 0.07 * beat], 1), turns(t, (0, grip("l", (0.1, -0.2, 1), (-1, 0.1, 0.3))), (2.2, grip("l", (0.1, -0.2, 1), (-1, 0.1, 0.3))), (4.4, grip("l", (0.5, -0.3, 0.8), (-0.4, 0.2, 1))), (T, grip("l", (0.1, -0.2, 1), (-1, 0.1, 0.3)))), (0.7, 0.35, -0.6), free)
fingers(c, "l", (((16, 20, 12), (6, 18)), free))
CLIPS["CupTalk"] = c

# ---------------------------------------------------------------- food, sitting


def eating(seconds, stops, looks, dirs, held, chews, bites, begin=0.0, tool=PINCHED, close=PINCH, elbow=ELBOW, more=None):
    """The right hand takes something at the plate to the mouth.

    `stops`: (time, point or 'mouth'); `dirs`: (time, hand rotation); `held`: times when the fingers close and open;
    `chews`: (from, until); `bites`: moments when the mouth opens for a bite."""
    c, t = seated(seconds, begin)
    # Back over the edge of the table first, only then down to the lap.
    last = stops[-2][0]
    stops = stops[:-1] + [(last + 0.55, VIA), (seconds, VIA)]
    eat = np.clip(sum(smooth(t, b - 0.75, b - 0.1) - smooth(t, b + 0.25, b + 0.95) for b in bites), 0, 1)
    down, up_ = looks
    lean(c, 9 * eat + curve(t, (0, 0), (0.9, 6), (seconds - 0.9, 6), (seconds, 0)), 7 * eat + 3 * (smooth(t, 0.1, 0.8) - smooth(t, seconds - 0.9, seconds)), curve(t, (0, 0), *down, (seconds, 0)) * (1 - 0.75 * eat), yaw=curve(t, (0, 0), *up_, (seconds, 0)))
    eyes(c, 13 * np.clip(curve(t, (0, 0), *down, (seconds, 0)) / 14, 0, 1))
    open_ = sum(np.exp(-(((t - b + 0.12) / 0.17) ** 2)) for b in bites)
    munch = np.maximum.reduce([chew(t, a, b) for a, b in chews])
    jaw(c, np.maximum(9.5 * open_, munch))
    swallow = sum(np.exp(-(((t - b) / 0.16) ** 2)) for _, b in chews)
    turn(c, "head", qaxis(LEFT, np.radians(1.6 * swallow + 0.25 * munch)))
    mouth = lips(c)
    if more:
        more(c, t)
    way = curve(t, *((time, VIA if at is None else mouth[min(len(t) - 1, round(time * 30))] if isinstance(at, str) else at) for time, at in stops))
    # At the lips it follows every small movement of the head.
    stay = np.clip(sum(smooth(t, time - 0.3, time - 0.02) - smooth(t, time + 0.02, time + 0.3) for time, at in stops if isinstance(at, str)), 0, 1)
    way = way + stay[:, None] * (mouth + np.array([0, -0.004, 0]) - way) * 0.999
    k = smooth(t, 0.02, stops[1][0]) - smooth(t, last + 0.4, seconds - 0.03)
    arm(c, "r", way, turns(t, *dirs), elbow, k, tool)
    shut = sum(smooth(t, a - 0.24, a) - smooth(t, b, b + 0.2) for a, b in held)
    fingers(c, "r", (OPEN, k), (close, np.clip(shut, 0, 1)))
    return c


IN = (0.42, 0.88, 0.12)  # what is eaten comes from the front, a little from the right
BITE = PINCHED + 0.036 * point  # the corner of a samosa
to_plate, to_mouth = aim((0.25, -0.5, -0.83), (0.75, 0, 0.65)), aim(IN)

# Samosa: taken with the fingers, dipped in chutney, eaten in two bites.
S1, CHUTNEY, REST = PLATE + [-0.035, 0.015, 0.03], PLATE + [0.055, -0.045, 0.028], np.array([-0.10, -0.32, 0.93])
CLIPS["Samosa"] = eating(
    8.2,
    [(0, None), (0.5, VIA + [0.04, -0.06, 0]), (0.95, S1), (1.05, S1), (1.35, S1 + [0.03, 0, 0.06]), (1.7, CHUTNEY), (1.95, CHUTNEY + [0.008, 0.01, 0]), (2.3, CHUTNEY + [0, 0.06, 0.1]), (3.0, "m"), (3.15, "m"), (3.8, REST), (5.1, REST), (5.75, "m"), (5.95, "m"), (6.7, VIA + [0.03, -0.08, 0.02]), (8.2, VIA)],
    ([(0.8, 13), (2.0, 14), (3.0, 6), (3.9, 5), (4.6, 0), (5.7, 6), (7.0, 2)], [(3.4, 0), (4.2, 12), (5.0, 8), (5.6, 0), (6.4, 0), (7.1, -9)]),
    [(0, to_plate), (1.05, to_plate), (1.95, to_plate), (2.95, to_mouth), (3.2, to_mouth), (3.9, aim((0.62, 0.1, 0.05))), (5.1, aim((0.62, 0.1, 0.05))), (5.7, to_mouth), (6.0, to_mouth), (6.8, to_plate), (8.2, to_plate)],
    [(1.02, 5.95)], [(3.3, 5.3), (6.1, 7.9)], [3.05, 5.85], 0.0, BITE)

# Rice or biryani with the spoon: two spoonfuls, the spoon comes from the plate and goes back to it.
SCOOP = PLATE + [-0.015, 0.02, 0.018]
to_rice, lift = aim((0.5, -0.5, -0.62), (0.4, 0.1, 0.9)), aim((0.75, 0.1, 0.0))
CLIPS["Rice"] = eating(
    8.8,
    [(0, None), (0.5, VIA + [0.06, -0.10, 0.02]), (0.85, SCOOP + [-0.02, 0.02, 0.0]), (0.95, SCOOP + [-0.02, 0.02, 0.0]), (1.3, SCOOP + [0.02, -0.02, 0]), (1.6, SCOOP + [0.03, -0.01, 0.05]), (2.35, "m"), (2.6, "m"), (3.2, np.array([-0.04, -0.36, 0.90])), (4.4, SCOOP + [-0.01, 0.0, 0.05]), (4.7, SCOOP), (5.0, SCOOP + [0.03, -0.02, 0]), (5.3, SCOOP + [0.03, -0.01, 0.05]), (6.0, "m"), (6.25, "m"), (7.0, SCOOP + [-0.02, 0.03, 0.05]), (7.4, SCOOP + [-0.02, 0.02, 0.0]), (7.5, SCOOP + [-0.02, 0.02, 0.0]), (8.8, VIA)],
    ([(0.8, 14), (1.5, 13), (2.4, 4), (3.2, 6), (3.9, 2), (4.6, 13), (5.2, 13), (6.0, 4), (7.0, 12), (7.6, 6)], [(2.7, 0), (3.6, -11), (4.2, -6), (4.7, 0), (6.4, 0), (8.0, 8)]),
    [(0, to_rice), (1.3, to_rice), (1.7, lift), (2.3, aim(IN)), (2.65, aim(IN)), (3.3, lift), (4.4, to_rice), (5.0, to_rice), (5.4, lift), (5.95, aim(IN)), (6.3, aim(IN)), (7.2, to_rice), (8.8, to_rice)],
    [(0.92, 7.48)], [(2.7, 4.5), (6.35, 8.5)], [2.42, 6.07], 3.0, SPOON_TIP)

# Roti: the left hand holds it, the right hand tears a piece off, dips it and eats.
EDGE, CURRY = PLATE + [0.03, 0.045, 0.016], PLATE + [-0.055, -0.055, 0.03]
flat_pinch = aim((0.5, -0.6, -0.6), (0.6, 0.1, 0.8))
piece = PINCHED + 0.03 * point


def holding(c, t):
    k = smooth(t, 0.1, 0.75) - smooth(t, 2.3, 3.2)
    down = np.array([0.105, -0.44, TOP + 0.032]) + np.stack([0 * t, 0 * t, 0.10 * (1 - smooth(t, 0.5, 0.95)) + 0.10 * smooth(t, 2.3, 2.7)], 1)
    arm(c, "l", down, grip("l", (-0.75, -0.6, 0.25), (-0.2, -0.1, -1)), (0.75, 0.35, -0.5), k)
    fingers(c, "l", (FLAT, k))


pull = lambda a: EDGE + np.array([-0.05, 0.03, 0.03]) * a
CLIPS["Roti"] = eating(
    8.4,
    [(0, None), (0.5, VIA + [0.08, -0.10, 0]), (1.0, EDGE), (1.15, EDGE), (1.4, pull(0.25)), (1.6, pull(0.2)), (1.85, pull(1.2)), (2.5, CURRY), (2.75, CURRY + [0.012, -0.012, 0]), (3.05, CURRY + [0.02, 0.05, 0.07]), (3.7, "m"), (3.9, "m"), (4.6, np.array([-0.12, -0.36, 0.86])), (6.6, np.array([-0.13, -0.36, 0.85])), (8.4, VIA)],
    ([(0.8, 14), (2.9, 14), (3.7, 5), (4.6, 5), (5.4, 0), (7.0, 3)], [(4.2, 0), (5.2, 12), (6.4, 9), (7.4, 0)]),
    [(0, flat_pinch), (1.15, flat_pinch), (1.6, aim((0.65, -0.6, -0.3), (0.25, 0.3, 1))), (1.9, aim((0.75, -0.45, -0.3))), (2.5, to_plate), (2.8, to_plate), (3.65, to_mouth), (3.95, to_mouth), (4.8, flat_pinch), (8.4, flat_pinch)],
    [(1.12, 3.86)], [(4.0, 7.2)], [3.78], 6.5, piece, more=holding)

# Fries from the plate in the middle: one at a time, two of them.
for name, at, look, begin in (("Fries", FRIES, -10, 1.0), ("FriesAcross", FRIES * [-1, 1, 1], 12, 4.4)):
    over = at + [0, 0.02, 0.05]
    take_ = aim((0.1, -0.7, -0.7) if at[0] < 0 else (0.62, -0.5, -0.6))
    CLIPS[name] = eating(
        6.0,
        [(0, None), (0.45, VIA + [0.03, -0.1, 0.02]), (0.95, at), (1.1, at), (1.35, over), (1.95, "m"), (2.1, "m"), (2.9, over), (3.2, at + [0.02, 0.01, 0]), (3.35, at + [0.02, 0.01, 0]), (3.6, over), (4.2, "m"), (4.35, "m"), (5.1, VIA + [0.03, -0.12, 0]), (6.0, VIA)],
        ([(0.7, 12), (1.3, 11), (2.0, 3), (3.0, 11), (3.5, 10), (4.2, 3), (5.0, 1)], [(0.9, look), (1.5, 0), (2.4, look), (3.4, look * 0.8), (4.2, 0), (5.2, look)]),
        [(0, take_), (1.15, take_), (1.9, to_mouth), (2.15, to_mouth), (2.9, take_), (3.4, take_), (4.15, to_mouth), (4.4, to_mouth), (5.2, take_), (6.0, take_)],
        [(1.05, 2.08), (3.3, 4.33)], [(2.15, 3.4), (4.4, 5.9)], [2.0, 4.25], begin, PINCHED + 0.02 * point)

# Paratha roll: the whole hand holds it, one bite, chewing with the roll in the hand.
T = 8.2
c, t = seated(T, 2.0)
ON_PLATE = PLATE + [0.0, 0.0, 0.034]
bite = smooth(t, 1.75, 2.45) - smooth(t, 2.8, 3.5)
lean(c, curve(t, (0, 0), (1.0, 5), (2.4, 13), (2.9, 13), (3.8, 3), (6.6, 4), (T, 0)), 8 * bite + 2 * (smooth(t, 0.2, 0.9) - smooth(t, 6.8, T)), curve(t, (0, 0), (0.8, 13), (1.6, 6), (2.5, 0), (3.0, 3), (4.0, 1), (6.2, 2), (6.8, 11), (T, 0)), yaw=curve(t, (0, 0), (3.2, 0), (4.0, -12), (5.6, -9), (6.4, 0), (T, 0)))
turn(c, "head", qaxis(FWD, np.radians(6) * (smooth(t, 2.55, 2.8) - smooth(t, 2.95, 3.3))))  # tears it off
eyes(c, 12 * (smooth(t, 0.2, 0.7) - smooth(t, 1.6, 2.0) + smooth(t, 6.1, 6.6) - smooth(t, 7.2, 7.7)))
munch = chew(t, 3.0, 6.6, 1.35, 3.8)
jaw(c, np.maximum(11 * np.exp(-(((t - 2.4) / 0.24) ** 2)), munch))
turn(c, "head", qaxis(LEFT, np.radians(0.3 * munch)))
lying, bitten_ = grip("r", (1, 0.12, 0.12), (0, -0.25, -1)), grip("r", (0.30, 0.62, 0.72), (1, -0.35, 0.1))
easy = grip("r", (0.55, 0.25, 0.8), (0.9, -0.3, -0.5))
END = np.array([0, 0.078, 0])
q = turns(t, (0, lying), (1.05, lying), (2.3, bitten_), (2.9, bitten_), (3.7, easy), (5.9, easy), (6.8, lying), (T, lying))
way = curve(t, (0, VIA + [0.04, 0, 0.04]), (0.5, VIA + [0.08, -0.1, 0.03]), (0.95, ON_PLATE), (1.1, ON_PLATE), (1.6, np.array([-0.05, -0.38, 0.93])), (2.4, np.array([-0.05, -0.36, 1.0])), (2.95, np.array([-0.05, -0.36, 1.0])), (3.8, np.array([-0.08, -0.34, 0.92])), (5.8, np.array([-0.085, -0.345, 0.915])), (6.75, ON_PLATE), (6.85, ON_PLATE), (7.2, ON_PLATE + [-0.08, 0.05, 0.06]), (7.6, VIA), (T, VIA))
way = mix(bite, way, lips(c) + np.array([0, -0.004, 0]) - qrot(q, np.array([[0, 0.074, 0]])))
k = smooth(t, 0.02, 0.6) - smooth(t, 7.45, T - 0.03)
arm(c, "r", way, q, (-0.8, 0.2, -0.5), k)
fingers(c, "r", (OPEN, k), (ROUND, smooth(t, 0.8, 1.05) - smooth(t, 6.8, 7.0)))
CLIPS["Roll"] = c

# Wipes mouth and fingers with a napkin.
T = 4.8
c, t = seated(T, 7.5)
wipe = smooth(t, 1.0, 1.5) - smooth(t, 2.35, 2.8)
lean(c, curve(t, (0, 0), (0.8, 5), (3.4, 4), (T, 0)), 5 * wipe, curve(t, (0, 0), (0.6, 11), (1.5, 4), (2.4, 4), (3.1, 12), (T, 0)))
eyes(c, 10 * (smooth(t, 0.1, 0.5) - smooth(t, 1.0, 1.4) + smooth(t, 2.5, 2.9) - smooth(t, 3.6, 4.1)))
dab = lips(c) + np.stack([0.022 * np.sin(2 * np.pi * 1.5 * (t - 1.5)) * wipe, -0.012 + 0 * t, -0.004 + 0 * t], 1)
way = curve(t, (0, VIA), (0.4, VIA + [0.02, -0.08, 0]), (0.75, NAPKIN), (0.85, NAPKIN), (1.4, dab[42]), (2.4, dab[72]), (3.0, np.array([-0.07, -0.34, 0.88])), (3.3, np.array([-0.07, -0.34, 0.88])), (3.7, NAPKIN), (3.8, NAPKIN), (4.3, VIA), (T, VIA))
way = mix(wipe, way, dab)
k = smooth(t, 0.02, 0.5) - smooth(t, 4.15, T - 0.03)
arm(c, "r", way, turns(t, (0, to_plate), (0.85, to_plate), (1.45, aim((0.6, 0.75, 0.25))), (2.4, aim((0.6, 0.75, 0.25))), (3.1, to_plate), (T, to_plate)), ELBOW, k, PINCHED)
fingers(c, "r", (OPEN, k), (PINCH, smooth(t, 0.6, 0.82) - smooth(t, 3.75, 3.95)))
CLIPS["Wipe"] = c

# ---------------------------------------------------------------- a paper cup, standing


def paper(seconds, shift, seed, near, tip, body):
    """The cup is in the hand from the first to the last frame, in front of the body."""
    c = stand(seconds, shift, seed=seed, look=5)
    t = np.linspace(0, seconds, len(c))
    body(c, t)
    a = near(t)
    angle = tip(t)
    n = len(c)
    chest = c.joints()[:, I["spine_03"]]
    hold = chest + np.array([-0.12, -0.31, 0.0]) + np.stack([waves(n, seed + 31, 0.006), waves(n, seed + 32, 0.005), waves(n, seed + 33, 0.008)], 1)
    cup = mix(a, hold, at_lips(lips(c), angle, 0.047, 0.037))
    q = tilt(angle * a, qslerp(np.broadcast_to(grip("r", (0, 0, 1), (0.94, -0.1, 0)), (n, 4)), grip("r", (0, 0, 1), (0.75, 0.66, 0)), a))
    arm(c, "r", cup, q, (-0.7, 0.35, -0.6), 1.0)
    fingers(c, "r", (AROUND, 1.0))
    return c


def sipping(c, t):
    s = smooth(t, 1.0, 1.8) - smooth(t, 3.0, 3.7)
    lean(c, 3 * s, 5 * s, curve(t, (0, 0), (0.9, 5), (1.9, 2), (2.7, -4), (3.8, 2), (5.6, 0)))
    eyes(c, 9 * (smooth(t, 0.4, 0.9) - smooth(t, 2.8, 3.3)))
    jaw(c, 2.4 * (smooth(t, 1.7, 1.9) - smooth(t, 2.8, 3.0)))


CLIPS["PaperSip"] = paper(5.6, lambda t: 0.35 * np.sin(np.pi * t) ** 2, 41, lambda t: smooth(t, 0.8, 1.8) - smooth(t, 2.9, 3.9), lambda t: 8 + 22 * (smooth(t, 1.7, 2.5) - smooth(t, 2.7, 3.2)), sipping)
CLIPS["PaperSip"].loop = True
CLIPS["PaperHold"] = paper(6.0, lambda t: 0.6 * np.sin(2 * np.pi * t), 47, lambda t: 0 * t, lambda t: 3 + 0 * t, lambda c, t: lean(c, 0, 0, 2 * np.sin(2 * np.pi * t / 6.0), yaw=9 * np.sin(2 * np.pi * t / 6.0)))

for k, c in CLIPS.items():
    c.D /= np.linalg.norm(c.D, axis=-1, keepdims=True)
print("RESULT out of reach (m):", np.round(MISS, 3).tolist())


def tighten(path):
    """Clips share what is the same in all of them, for example resting legs: one copy of it in the file."""
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    g, data = json.loads(raw[20:20 + size]), raw[28 + size:]
    seen, new, blobs = {}, [], []
    for a in g["accessors"]:
        v = g["bufferViews"][a.pop("bufferView")]
        count = a.pop("count")
        part = data[v["byteOffset"]:v["byteOffset"] + v["byteLength"]]
        key = (json.dumps(a, sort_keys=True), part)
        if key not in seen:
            seen[key] = len(blobs)
            blobs.append((a, np.frombuffer(part, np.int16 if a["componentType"] == 5122 else np.float32).reshape(count, -1)))
        new.append(seen[key])
    for animation in g["animations"]:
        for s in animation["samplers"]:
            s["input"], s["output"] = new[s["input"]], new[s["output"]]
            s.pop("interpolation", None)  # linear is the default
    write_glb(path, {k: v for k, v in g.items() if k not in ("asset", "buffers", "bufferViews", "accessors")}, blobs)
    print("RESULT", path.name, path.stat().st_size, "bytes")


if __name__ == "__main__":
    finish("cafe", {k: thin(c, 9) for k, c in CLIPS.items()})
    tighten(OUT / "acts-cafe.glb")
