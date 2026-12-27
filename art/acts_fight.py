"""Builds public/world/people/acts-fight.glb: punch, kick, dodge, and what the other one does (docs/ACTS.md).

    blender -b --factory-startup -P art/acts_fight.py [-- sheet.png [Jab,Kick] [frames]]

Own work on the shared skeleton. The seconds are those of src/fight/rules.ts, mover.ts and brain.ts: when one side
changes, the other has to. A fist goes to the chest, a foot to the belly, never to the face. Nobody lies down.
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clip_kit import *

CLIPS = {}
JAB, KICK = 0.18, 0.32  # the moment they land
SIGN = {"l": 1, "r": -1}
STEP_WAY = 0.57  # the code moves the body back this far
DOWN, SITS, UP_AGAIN = 0.9, 4.0, 1.5
rad = np.radians


def begin(seconds, fps=60, loop=False):
    n = round(seconds * fps) + 1
    c = Clip(np.repeat(QUIET.D[:1], n, 0).copy(), np.repeat(QUIET.move[:1], n, 0).copy(), fps, loop)
    return c, np.arange(n) / fps


def keys(t, *at):
    """Numbers or points at given seconds, soft in between."""
    P = np.array([np.atleast_1d(np.asarray(p, float)) for _, p in at])
    T = [a for a, _ in at]
    if len(at) == 1:
        out = np.repeat(P, len(t), 0)
    else:
        out = np.stack([through(np.clip(t, T[0], T[-1]), [(a, v, 0) for a, v in zip(T, P[:, k])]) for k in range(P.shape[1])], 1)
    return out if P.shape[1] > 1 else out[:, 0]


def side(p, s):
    """A point given for the left, for this side."""
    return np.array([SIGN[s] * p[0], p[1], p[2]])


def body(c, yaw=0.0, chest=0.0, lean=0.0, roll=0.0, look=0.0, hips=(0, 0, 0)):
    """Degrees, one number or one per frame. Yaw turns to the left, lean goes forward, roll to the right."""
    n = len(c)
    f = lambda x: np.broadcast_to(np.asarray(x, float), (n,))
    c.move += np.broadcast_to(np.asarray(hips, float), (n, 3))
    turn(c, "pelvis", qaxis(UP, rad(f(yaw))))
    for b, k in (("pelvis", 0.25), ("spine_01", 0.25), ("spine_02", 0.25), ("spine_03", 0.25)):
        turn(c, b, qaxis(LEFT, rad(f(lean) * k)))
        turn(c, b, qaxis(FWD, rad(f(roll) * k)))
    for b in ("spine_02", "spine_03"):
        turn(c, b, qaxis(UP, rad(f(chest) / 2)))
    # The eyes stay on the other one.
    for b in ("neck_01", "head"):
        turn(c, b, qaxis(LEFT, rad(-f(lean) * 0.4 + f(look) / 2)))
        turn(c, b, qaxis(FWD, rad(-f(roll) * 0.35)))
        turn(c, b, qaxis(UP, rad(-(f(yaw) + f(chest)) * 0.47)))


STAND = {"l": (0.03, -0.17, 0), "r": (-0.045, 0.17, 0)}  # left foot in front
LEVEL = {"l": (0, 0, 0), "r": (0, 0, 0)}


def legs(c, feet=STAND, toes={}, knee={}, tip={}):
    """Feet beside where one stands quietly (m); `toes`: turned outward, `tip`: toes up (degrees)."""
    n = len(c)
    for s in "lr":
        q = qmul(qaxis(UP, np.full(n, rad(SIGN[s] * toes.get(s, 10)))), qaxis(LEFT, rad(-np.broadcast_to(np.asarray(tip.get(s, 0.0), float), (n,)))))
        a = np.broadcast_to(np.asarray(tip.get(s, 0.0), float), (n,))[:, None]
        flat = qaxis(UP, np.full(n, rad(SIGN[s] * toes.get(s, 10))))
        c.D[:, I[f"foot_{s}"]] = q
        c.D[:, I[f"ball_{s}"]] = np.where(a < 0, flat, q)  # heel up: the toes stay on the ground
        ball = np.broadcast_to(REF[I[f"ball_{s}"]] - REF[I[f"foot_{s}"]], (n, 3))
        to = STANCE[s][0] + np.broadcast_to(np.asarray(feet[s], float), (n, 3)) + np.where(a < 0, qrot(flat, ball) - qrot(q, ball), 0)
        leg_ik(c, s, to, None, knee.get(s, FWD + LEFT * SIGN[s] * 0.18))


def frame(s, fingers, facing):
    return qmat(hand_frame(s, side(fingers, s), side(facing, s)) @ palm(REF, s).T)


def arm(c, t, s, at, turns, elbow=(0.55, 0.25, -0.8)):
    """`at`: [(second, wrist)], `turns`: [(second, (fingers, palm))], both written for the left arm."""
    wrist = keys(t, *[(a, side(p, s)) for a, p in at])
    Q = [(a, frame(s, *f)) for a, f in turns]
    q = np.broadcast_to(Q[0][1], (len(c), 4)).copy()
    for (a, _), (b, to) in zip(Q, Q[1:]):
        to = to if np.dot(q[0], to) >= 0 else -to
        q = qslerp(q, np.broadcast_to(to, q.shape), smooth(t, a, b))
    arm_ik(c, s, wrist, keys(t, *[(a, side(p, s)) for a, p in elbow]) if isinstance(elbow, list) else side(elbow, s), q)


def curl(c, s, curls, thumb):
    finger_pose(c, s, [-a for a in curls], (-thumb[0], thumb[1], 0))


def fist(c, sides="lr"):
    for s in sides:
        curl(c, s, (68, 82, 52), (30, 28))
        hand, F = c.D[:, I[f"hand_{s}"]], palm(REF, s)
        across, along = (np.broadcast_to(qrot(hand, F[:, k]), (len(c), 3)) for k in (1, 0))
        for j, over, shut in ((1, 22, 12), (2, 62, 22), (3, 100, 30)):  # the thumb lies over the fingers
            c.D[:, I[f"thumb_0{j}_{s}"]] = qmul(qmul(qaxis(along, np.full(len(c), SIGN[s] * rad(over))), qaxis(across, np.full(len(c), -SIGN[s] * rad(shut)))), hand)


def open_hand(c, sides="lr", bend=6):
    for s in sides:
        curl(c, s, (bend, bend + 2, bend), (4, 2))


GUARD = {"l": (0.12, -0.36, 1.36), "r": (0.11, -0.25, 1.33)}
G_TURN = ((-0.15, -0.55, 0.82), (-1, 0.1, 0))
P_TURN = ((0, -1, -0.03), (-0.25, 0, -1))
LOW = -0.055
YAW, CHEST = -20, -10
hold = lambda s: [(0, GUARD[s])]

# ---------------------------------------------------------------- the fighter
c, t = begin(1.6, 30, True)
w = 2 * np.pi * t / 1.6
body(c, YAW, CHEST, 7 + np.sin(w), hips=np.stack([0.008 * np.sin(w), 0 * t, LOW + 0.011 * np.sin(2 * w)], 1))
legs(c)
for s in "lr":
    x, y, z = GUARD[s]
    arm_ik(c, s, side((x, y, z), s) + np.stack([0 * t, 0.010 * np.sin(w + (s == "r")), 0.013 * np.sin(2 * w + 0.6)], 1), side((0.55, 0.25, -0.8), s), np.broadcast_to(frame(s, *G_TURN), (len(c), 4)))
fist(c)
CLIPS["Ready"] = c

for name, s in (("Jab", "l"), ("Cross", "r")):
    c, t = begin(0.45)
    o = "r" if s == "l" else "l"
    far = -30 if s == "l" else 26
    back = -14 if s == "l" else -34
    body(c, keys(t, (0, YAW), (0.06, back), (JAB, far * 0.75), (0.24, far * 0.75), (0.45, YAW)),
         keys(t, (0, CHEST), (0.06, back * 0.4), (JAB, far * 0.8), (0.24, far * 0.8), (0.45, CHEST)),
         keys(t, (0, 7), (JAB, 13), (0.24, 13), (0.45, 7)),
         hips=keys(t, (0, (0, 0, LOW)), (0.06, (0, 0.02, LOW)), (JAB, (0, -0.11, LOW - 0.03)), (0.24, (0, -0.11, LOW - 0.03)), (0.45, (0, 0, LOW))))
    legs(c, tip={"r": keys(t, (0, 0), (JAB, -20 if s == "r" else -8), (0.26, -20 if s == "r" else -8), (0.45, 0))})
    g = GUARD[s]
    arm(c, t, s, [(0, g), (0.06, (g[0] + 0.03, g[1] + 0.07, g[2] - 0.03)), (JAB, (0.0, -0.74, 1.27)), (0.225, (0.0, -0.74, 1.27)), (0.45, g)],
        [(0, G_TURN), (0.06, G_TURN), (JAB - 0.02, P_TURN), (0.25, P_TURN), (0.45, G_TURN)][0:4], (0.6, 0.2, -0.6))
    arm(c, t, o, hold(o), [(0, G_TURN)])
    # Back to the guard: the turn of the hand goes with the arm.
    q = frame(s, *G_TURN)
    k = smooth(t, 0.26, 0.45)
    h = I[f"hand_{s}"]
    q = q if np.dot(c.D[-1, h], q) >= 0 else -q
    arm_ik(c, s, c.joints()[:, h], side((0.6, 0.2, -0.7), s), qslerp(c.D[:, h], np.broadcast_to(q, (len(c), 4)), k))
    fist(c)
    CLIPS[name] = c

# The sign that a blow comes: the shoulder goes far back, the fist beside the ribs.
c, t = begin(0.45, 30)
body(c, keys(t, (0, YAW), (0.4, -38)), keys(t, (0, CHEST), (0.4, -26)), keys(t, (0, 7), (0.4, 2)), hips=keys(t, (0, (0, 0, LOW)), (0.4, (0, 0.07, LOW - 0.03))))
legs(c)
arm(c, t, "l", [(0, GUARD["l"]), (0.4, (0.1, -0.4, 1.34))], [(0, G_TURN)])
arm(c, t, "r", [(0, GUARD["r"]), (0.4, (0.36, 0.14, 1.2))], [(0, G_TURN), (0.4, ((-0.1, -1, 0.1), (-1, 0, 0.1)))], [(0, (0.55, 0.25, -0.8)), (0.35, (0.35, 0.9, -0.2))])
fist(c)
CLIPS["Warn"] = c

# A push with the sole against the belly.
c, t = begin(0.8)
body(c, keys(t, (0, YAW), (KICK, 16), (0.42, 16), (0.8, YAW)), keys(t, (0, CHEST), (KICK, -14), (0.42, -14), (0.8, CHEST)),
     keys(t, (0, 7), (0.17, 2), (KICK, -17), (0.42, -17), (0.62, 0), (0.8, 7)),
     hips=keys(t, (0, (0, 0, LOW)), (0.16, (0.05, -0.1, LOW)), (KICK, (0.06, -0.2, -0.035)), (0.42, (0.06, -0.2, -0.035)), (0.6, (0.05, -0.1, LOW)), (0.8, (0, 0, LOW))))
R = STAND["r"]
legs(c, {"l": STAND["l"], "r": keys(t, (0, R), (0.17, (0.03, -0.3, 0.44)), (KICK, (0.07, -0.98, 0.74)), (0.41, (0.07, -0.98, 0.74)), (0.56, (0.03, -0.36, 0.4)), (0.8, R))},
     {"l": 22}, {"r": FWD + UP * 0.9}, {"r": keys(t, (0, 0), (0.1, -25), (0.2, 10), (KICK, 72), (0.41, 72), (0.6, 5), (0.8, 0))})
for s, wide in (("l", 0.05), ("r", 0.12)):
    g = GUARD[s]
    arm(c, t, s, [(0, g), (KICK, (g[0] + wide, g[1] + 0.1, g[2] - 0.1)), (0.42, (g[0] + wide, g[1] + 0.1, g[2] - 0.1)), (0.8, g)], [(0, G_TURN)])
fist(c)
CLIPS["Kick"] = c

# Jumps aside; the game moves the body, the clip has the lean and the feet.
for name, x, y in (("DodgeL", 1, 0), ("DodgeR", -1, 0), ("DodgeB", 0, 1)):
    c, t = begin(0.55)
    k = keys(t, (0, 0), (0.09, 1), (0.24, 0.8), (0.4, 0.35), (0.55, 0))
    body(c, YAW, CHEST, 7 + (6 * k if x else -13 * k), roll=-17 * x * k, hips=np.stack([0.05 * x * k, 0.04 * y * k, LOW - 0.07 * keys(t, (0, 0), (0.07, 1), (0.2, 0.1), (0.38, 1.1), (0.55, 0))], 1))
    feet = {}
    for s in "lr":
        first = (x == SIGN[s]) or (y and s == "r")
        a = 0.03 if first else 0.09
        up = 0.085 * np.sin(np.pi * np.clip((t - a) / 0.27, 0, 1)) ** 1.0
        out = keys(t, (0, 0), (a + 0.1, 0.17 if first else -0.15), (a + 0.27, 0.05 if first else -0.05), (0.55, 0))
        feet[s] = np.asarray(STAND[s]) + np.stack([x * out, y * out, up], 1)
    legs(c, feet, tip={s: -90 * (feet[s][:, 2]) / 0.6 for s in "lr"})
    for s in "lr":
        g = GUARD[s]
        arm(c, t, s, [(0, g), (0.1, (g[0] - 0.01, g[1] + 0.05, g[2] - 0.05)), (0.55, g)], [(0, G_TURN)])
    fist(c)
    CLIPS[name] = c

# ---------------------------------------------------------------- the one who is hit
c, t = begin(0.45)
k = keys(t, (0, 0), (0.07, 1), (0.16, 0.8), (0.45, 0))
body(c, YAW * 0.7, CHEST + 20 * k, 5 - 19 * k, look=22 * k, hips=np.stack([0 * t, 0.075 * k, LOW - 0.02 * k], 1))
legs(c)
for s in "lr":
    g = GUARD[s]
    arm(c, t, s, [(0, (g[0] + 0.04, g[1] + 0.05, 1.22)), (0.09, (0.24, -0.3, 1.13)), (0.45, g)], [(0, G_TURN)])
    curl(c, s, (30, 36, 24), (14, 12))
CLIPS["Hit"] = c


def share(t):
    """stepShare of mover.ts."""
    return smooth(t, 0.08, 0.48)


def steps(t):
    """The body goes back; the right foot follows first, then the left. No foot slides."""
    out = {}
    for s, a, b in (("r", 0.06, 0.29), ("l", 0.27, 0.52)):
        gone = smooth(t, a, b)
        out[s] = np.asarray(STAND[s]) + np.stack([0 * t, (gone - share(t)) * STEP_WAY, 0.07 * np.sin(np.pi * np.clip((t - a) / (b - a), 0, 1))], 1)
    return out


def walk_back(c, t):
    f = steps(t)
    legs(c, f, tip={s: -60 * f[s][:, 2] / 0.4 for s in "lr"})


c, t = begin(0.6)
k = keys(t, (0, 0), (0.1, 1), (0.25, 0.85), (0.6, 0))
body(c, YAW * 0.6, 0, 6 + 26 * k, look=-6 * k, hips=np.stack([0 * t, 0.1 * keys(t, (0, 0), (0.1, 1), (0.4, 0.2), (0.6, 0)), LOW - 0.055 * np.sin(np.pi * t / 0.6)], 1))
walk_back(c, t)
for s in "lr":
    arm(c, t, s, [(0, (0.2, -0.24, 1.15)), (0.12, (0.1, -0.33, 1.02)), (0.32, (0.1, -0.3, 1.04)), (0.6, (0.2, -0.32, 1.25))],
        [(0, ((-0.6, -0.7, 0.2), (-0.5, 0.8, 0))), (0.35, ((-0.6, -0.7, 0.2), (-0.5, 0.8, 0))), (0.6, ((0, -0.35, 1), (0, -1, -0.3)))])
    curl(c, s, (22, 26, 18), (10, 8))
CLIPS["Stagger"] = c

OPEN = ((0.05, -0.3, 1), (0, -1, -0.3))
AWAY = (0.215, -0.33, 1.27)
c, t = begin(2.0, 30, True)
w = np.pi * t
body(c, YAW * 0.6, 0, -4 + 0.8 * np.sin(w), look=3, hips=np.stack([0.006 * np.sin(w), 0.03 + 0 * t, LOW + 0.02 + 0.004 * np.sin(w)], 1))
legs(c)
for s in "lr":
    arm_ik(c, s, side(AWAY, s) + np.stack([0 * t, 0.018 * np.sin(2 * w + (s == "r")), 0.012 * np.sin(w)], 1), side((0.7, 0.3, -0.75), s), np.broadcast_to(frame(s, *OPEN), (len(c), 4)))
open_hand(c)
CLIPS["Hands"] = c

c, t = begin(0.6)
body(c, YAW * 0.6, 0, keys(t, (0, -4), (0.2, 1), (0.6, -4)), look=3, hips=np.stack([0 * t, 0.03 + 0 * t, LOW + 0.02 - 0.03 * np.sin(np.pi * t / 0.6)], 1))
walk_back(c, t)
for s in "lr":
    arm(c, t, s, [(0, AWAY), (0.25, (0.23, -0.38, 1.3)), (0.6, AWAY)], [(0, OPEN)])
open_hand(c)
CLIPS["StepBack"] = c

# Down on the ground with the knees up, the right hand holds the left arm, and up again.
A, B, C = DOWN, DOWN + SITS, DOWN + SITS + UP_AGAIN
c, t = begin(C, 20)
hip = REF[I["pelvis"], 2]
sat = 0.125 - hip  # the hips on the ground
low = keys(t, (0, 0), (A, 1), (B, 1), (C - 0.1, 0))
breath = np.sin(2 * np.pi * t / 1.7) * low
hips = keys(t, (0, (0, 0, -0.02)), (0.5 * A, (0, 0.3, -0.42)), (A, (0, 0.47, sat)), (B, (0, 0.47, sat)), (B + 0.42, (0, 0.34, sat * 0.72)), (B + 0.85, (0, 0.1, -0.33)), (C - 0.1, (0, 0, -0.012)))
body(c, 0, 0, keys(t, (0, 4), (0.5 * A, 40), (A, 13), (A + 0.35, 19), (B, 17), (B + 0.45, 52), (B + 0.85, 44), (C - 0.1, 3)) + 1.3 * breath, roll=-4 * low,
     look=keys(t, (0, 5), (A, 10), (A + 0.9, 24), (B - 1.2, 20), (B - 0.5, -6), (B + 0.6, 4), (C, 0)), hips=hips)
knee = FWD[None] * (1 - 0.35 * low[:, None]) + UP[None] * low[:, None]
legs(c, {s: (SIGN[s] * 0.045, 0, 0) for s in "lr"}, knee={s: knee + LEFT[None] * SIGN[s] * 0.22 for s in "lr"})
X = c.joints()
chest = X[:, I["spine_03"]] - X[0, I["spine_03"]]
near = lambda p: np.asarray(p, float) + chest  # goes along with the chest
kneel = X[:, I["calf_l"]] + np.array([0.0, 0.02, 0.05])
k = (smooth(t, 0.35 * A, A + 0.3) - smooth(t, B - 0.1, B + 0.6))[:, None]
arm_ik(c, "l", near((0.24, -0.07, 0.9)) * (1 - k) + kneel * k, LEFT[None] * (0.25 + 0.55 * k) + FWD[None] * -(1 - 0.5 * k) - UP[None] * 0.4, qslerp(np.broadcast_to(frame("l", (0, -0.3, -1), (-1, 0, 0)), (len(c), 4)), np.broadcast_to(frame("l", (0.0, -1, -0.45), (0, 0.4, -1)), (len(c), 4)), k[:, 0]))
X = c.joints()
upper = 0.45 * X[:, I["upperarm_l"]] + 0.55 * X[:, I["lowerarm_l"]] + np.array([-0.10, -0.075, -0.005])
k = (smooth(t, 0.2 * A, A) - smooth(t, B, B + 0.7))[:, None]
arm_ik(c, "r", (near((-0.24, -0.07, 0.9)) * (1 - k) + upper * k), LEFT[None] * -(0.25 + 0.45 * k) + FWD[None] * (1.1 * k - 1) - UP[None] * (0.4 + 0.4 * k), qslerp(np.broadcast_to(frame("r", (0, -0.3, -1), (-1, 0, 0)), (len(c), 4)), np.broadcast_to(qmat(hand_frame("r", (0.95, -0.1, 0.2), (0.15, 1, -0.05)) @ palm(REF, "r").T), (len(c), 4)), k[:, 0]))
curl(c, "l", (16, 20, 12), (8, 6))
curl(c, "r", (30, 34, 20), (14, 12))
CLIPS["Down"] = c

# ---------------------------------------------------------------- the guard between the two
c, t = begin(2.4, 30, True)
w = 2 * np.pi * t / 2.4
body(c, 0, 5 * np.sin(w), 2, hips=np.stack([0 * t, 0 * t, LOW + 0.015 + 0.003 * np.sin(w)], 1))
legs(c, {"l": (0.07, -0.05, 0), "r": (-0.07, 0.03, 0)}, {"l": 16, "r": 16})
for s in "lr":
    arm_ik(c, s, side((0.5, -0.3, 1.32), s) + np.stack([0 * t, 0.02 * np.sin(2 * w), 0.02 * np.sin(2 * w + (s == "r"))], 1), side((0.4, 0.5, -0.8), s), np.broadcast_to(frame(s, (0.25, -0.1, 1), (0.6, -0.8, 0)), (len(c), 4)))
open_hand(c, bend=3)
CLIPS["Stop"] = c

for c in CLIPS.values():  # the resting hands spread their fingers; side by side here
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
                c.D[:, b] = qmul(qaxis(out, np.full(len(c), -0.85 * wide)), c.D[:, b])

for k, s, at in (("Jab", "l", JAB), ("Cross", "r", JAB)):
    X = CLIPS[k].joints()[round(at * 60)]
    print("RESULT", k, "wrist", X[I[f"hand_{s}"]].round(2).tolist(), "head", X[I["head"]].round(2).tolist())
X = CLIPS["Kick"].joints()[round(KICK * 60)]
print("RESULT Kick ankle", X[I["foot_r"]].round(2).tolist(), "ball", X[I["ball_r"]].round(2).tolist())
finish("fight", CLIPS)
