"""Study: reading in the library, writing in class, typing in the labs, and the teacher at the board.

    blender -b --factory-startup -P art/acts_study.py [-- sheet.png [Read,Write] [frames]]   -> public/world/people/acts-study.glb

Sitting clips are made for a table top 0.76 m high, 0.31 m in front of the person; the game lifts or lowers the hands
to the real one (`reach` in src/realism/acts/study.ts). Prints where the pen, the marker and the book lie in the hand.
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clip_kit import *


def joints(c):
    """All frames of a clip at once: the kit goes frame by frame, which takes minutes for thirty clips."""
    X = np.zeros((len(c), N, 3))
    for i, p in enumerate(PARENT):
        X[:, i] = REF[i] if p < 0 else X[:, p] + qrot(c.D[:, p], (REF[i] - REF[p])[None])
        if NAMES[i] == "pelvis":
            X[:, i] += c.move
    return X


Clip.joints = joints
CLIPS = {}
DESK = 0.76
PAPER = np.array([-0.15, -0.40, DESK])  # middle of the notebook
BOOK = np.array([0.0, -0.475, DESK])  # middle of the open book
KEYS = np.array([0.04, -0.45, DESK + 0.024])  # home row
MOUSE = np.array([-0.30, -0.46, DESK])
SCREEN = np.array([0.04, -0.71, 1.06])
GRIP_OUT = 0.03  # as in src/realism/people.ts
BASE = sitting()


# ---------------------------------------------------------------- poses
def time(c):
    return np.linspace(0, 1, len(c))


def row(*xyz):
    """A point per frame from numbers and curves."""
    return np.stack(np.broadcast_arrays(*[np.asarray(v, float) for v in xyz]), -1).reshape(-1, 3)


def seat(seconds, seed, lean=0.0, yaw=0.0, roll=0.0, loop=True, breath=3.6):
    """Someone on a chair, hands in the lap: breathes, sways a little; leans forward by `lean` degrees."""
    n = round(seconds * 30) + 1
    c = Clip(np.repeat(BASE.D[:1], n, 0).copy(), np.repeat(BASE.move[:1], n, 0).copy(), 30, loop)
    b = 0.5 - 0.5 * np.cos(2 * np.pi * max(1, round(seconds / breath)) * time(c))
    for bone, k in (("spine_01", 0.4), ("spine_02", 0.3), ("spine_03", 0.3)):
        turn(c, bone, qaxis(LEFT, np.radians(lean * k) + waves(n, seed, np.radians(0.5), (1, 2))))
        turn(c, bone, qaxis(FWD, np.radians(roll * k) + waves(n, seed + 1, np.radians(0.4), (1, 2))))
        turn(c, bone, qaxis(UP, np.radians(yaw * k) * np.ones(n)))
    turn(c, "spine_03", qaxis(LEFT, np.radians(-1.4) * b))
    turn(c, "neck_01", qaxis(LEFT, np.radians(1.4) * b))
    turn(c, "clavicle_l", qaxis(FWD, np.radians(1.3) * b))
    turn(c, "clavicle_r", qaxis(FWD, np.radians(-1.3) * b))
    return c


def look(c, target, neck=0.42, head=0.62, eyes=24):
    """Neck, head and eyes turn to a point (one, or one per frame)."""
    target = np.broadcast_to(np.asarray(target, float), (len(c), 3))

    def way():
        X = c.joints()
        to = target - (X[:, I["eye_l"]] + X[:, I["eye_r"]]) / 2
        return qbetween(qrot(c.D[:, I["head"]], FWD), to)

    one = np.tile([1.0, 0, 0, 0], (len(c), 1))
    turn(c, "neck_01", qslerp(one, way(), np.full(len(c), neck)))
    turn(c, "head", qslerp(one, way(), np.full(len(c), head)))
    q = way()
    angle = np.degrees(2 * np.arccos(np.clip(np.abs(q[:, 0]), 0, 1)))
    q = qslerp(one, q, np.minimum(1, eyes / np.maximum(angle, 1e-3)))
    for s in "lr":
        turn(c, f"eye_{s}", q)


def lids(c, shut):
    for s in "lr":
        turn(c, f"lid_{s}", qaxis(LEFT, np.radians(30) * np.broadcast_to(shut, (len(c),))))


kit_pose = finger_pose


def finger_pose(c, side, curls, thumb=(0, 0, 0), k=1.0):
    """The kit counts the curls away from the palm; here they close the hand. The thumb stays as in the kit."""
    kit_pose(c, side, [-a for a in curls], thumb, k)


def curl(c, side, names, curls):
    """Like finger_pose, for some fingers only."""
    hand, F, sign = c.D[:, I[f"hand_{side}"]], palm(REF, side), 1 if side == "r" else -1
    for f in names:
        for j in (1, 2, 3):
            ang = np.radians(sum(np.broadcast_to(x, (len(c),)) for x in curls[:j]))
            c.D[:, I[f"{f}_0{j}_{side}"]] = qmul(qaxis(qrot(hand, F[:, 1]), sign * ang), hand)


LONG = ("index", "middle", "ring", "pinky")


def tap(c, side, finger, degrees):
    """Press one finger down from its knuckle, on top of its pose."""
    axis = qrot(c.D[:, I[f"hand_{side}"]], palm(REF, side)[:, 1])
    turn(c, f"{finger}_01_{side}", qaxis(axis, (1 if side == "r" else -1) * np.radians(degrees)))


def tip(c, side, finger):
    a, b = I[f"{finger}_02_{side}"], I[f"{finger}_03_{side}"]
    return c.joints()[:, b] + qrot(c.D[:, b], (REF[b] - REF[a]) * 0.95)


def bring(c, side, point, target, elbow, frame):
    """Hold the hand like `frame` and put `point(c)` (a fingertip, the end of a pen) at `target`."""
    target = np.broadcast_to(np.asarray(target, float), (len(c), 3))
    wrist = lambda: c.joints()[:, I[f"hand_{side}"]]
    arm_ik(c, side, target.copy(), elbow, frame)
    for _ in range(3):
        arm_ik(c, side, wrist() + target - point(c), elbow, frame)


def rest(c, side, wrist, fingers, facing=(0, 0, -1), elbow=None, curls=(4, 9, 5), thumb=(12, 10, 0), on=0.012):
    """Lay a hand on the table: the wrist goes up or down until the lowest fingertip is `on` above it."""
    out = 1 if side == "l" else -1
    wrist = np.broadcast_to(np.asarray(wrist, float), (len(c), 3)).copy()
    for _ in range(3):
        arm_ik(c, side, wrist, elbow or (0.42 * out, 0.45, -0.8), hand_frame(side, fingers, facing))
        finger_pose(c, side, curls, thumb)
        wrist[:, 2] += DESK + on - np.min([tip(c, side, f)[:, 2] for f in LONG], 0)


def on_elbow(c, side, elbow, palm_at, fingers, facing, curls, thumb=(0, 0, 0)):
    """The elbow stands on the table and the palm meets `palm_at` as far as the forearm reaches: a hand that holds the head."""
    X = c.joints()
    S = X[:, I[f"upperarm_{side}"]]
    F = hand_frame(side, fingers, facing)
    along = F[:, 0] * 0.07 + F[:, 2] * (0.02 if side == "l" else -0.02)
    E = np.broadcast_to(np.asarray(elbow, float), S.shape)
    lb = np.linalg.norm(REF[I[f"hand_{side}"]] - REF[I[f"lowerarm_{side}"]])
    to = palm_at - along - E
    W = E + to / np.linalg.norm(to, axis=1, keepdims=True) * lb
    arm_ik(c, side, W, E - S, F)
    finger_pose(c, side, curls, thumb)
    return np.linalg.norm(W + along - palm_at, axis=1).max()


def propped(make):
    """Lean so far forward that the head just rests on the hands."""
    lean = min(range(2, 40, 2), key=lambda x: make(x)[1])
    c, miss = make(lean)
    print(f"RESULT   leans {lean} degrees, head and palm {miss:.3f} m apart")
    return c


def cheek(c, side, up=0.0, out=0.075, ahead=0.06):
    """A place on the side of the head, moving with it."""
    X = c.joints()
    q = c.D[:, I["head"]]
    return X[:, I["head"]] + qrot(q, np.array([out if side == "l" else -out, -ahead, 0.03 + up]))


def mirror(c):
    out = c.copy()
    for i, n in enumerate(NAMES):
        j = I[n[:-1] + {"l": "r", "r": "l"}[n[-1]]] if n[-2:] in ("_l", "_r") and n[:-1] + "l" in I else i
        out.D[:, i] = c.D[:, j] * np.array([1, 1, -1, -1])
    out.D[:, I["prop_r"]] = out.D[:, I["hand_r"]]
    out.move[:, 0] *= -1
    return out


def grip_of(c, side):
    """The frame of the closed hand as the game has it (PersonRig.grip), in Blender axes."""
    X = c.joints()
    q = c.D[:, I[f"hand_{side}"]]
    P = lambda n: REF[I[f"{n}_{side}"]]
    along = P("middle_01") - P("hand")
    x = along / np.linalg.norm(along)
    y = P("index_01") - P("pinky_01")
    y = y - x * np.dot(x, y)
    y = y / np.linalg.norm(y)
    # The game's axes are a turn, not a mirror image, of Blender's: the cross product stays one.
    z = np.cross(x, y)
    at = X[:, I[f"hand_{side}"]] + qrot(q, along * 0.9 + z * (-GRIP_OUT if side == "r" else GRIP_OUT))
    return at, np.stack([qrot(q, v) for v in (x, y, z)], -1)


def say_held(name, c, side, origin, x, y, frame=0):
    """Print `at` and `turn` of a thing whose own x and y axes point along `x` and `y` with its origin at `origin`."""
    at, R = grip_of(c, side)
    at, R = at[frame], R[frame]
    y = np.asarray(y, float) / np.linalg.norm(y)
    x = np.asarray(x, float) - y * np.dot(x, y)
    x = x / np.linalg.norm(x)
    M = R.T @ np.stack([x, y, np.cross(x, y)], 1)
    step = R.T @ (np.asarray(origin, float) - at)
    b = np.arcsin(np.clip(M[0, 2], -1, 1))  # three.js Euler order XYZ
    a, g = np.arctan2(-M[1, 2], M[2, 2]), np.arctan2(-M[0, 1], M[0, 0])
    print(f"RESULT held {name}: hand '{side}', at {np.round(step, 4).tolist()}, turn {np.round(np.degrees([a, b, g]), 1).tolist()}")


# ---------------------------------------------------------------- a pen in the right hand
PEN_CURLS = {"index": (38, 32, 10), "middle": (48, 40, 16), "ring": (58, 52, 25), "pinky": (62, 55, 25)}
PEN_THUMB = (-16, 50, 0)
PEN_UP, PEN_DOWN = 0.105, 0.036  # from the fingertips to the end and to the point


def pen_hand(c):
    finger_pose(c, "r", (0, 0, 0), PEN_THUMB)
    for f, k in PEN_CURLS.items():
        curl(c, "r", (f,), k)


def pen(c):
    """Where the fingers hold it, and the way from its point to its end."""
    X = c.joints()
    g = (tip(c, "r", "index") + tip(c, "r", "thumb")) / 2
    side = X[:, I["index_01_r"]] - X[:, I["pinky_01_r"]]  # it lies on the hand beside the knuckle, not in it
    web = X[:, I["index_01_r"]] + side / np.linalg.norm(side, axis=1, keepdims=True) * 0.021
    a = web - g
    return g, a / np.linalg.norm(a, axis=1, keepdims=True)


def pen_point(c):
    g, a = pen(c)
    return g - a * PEN_DOWN


def pen_end(c):
    g, a = pen(c)
    return g + a * PEN_UP


WRITING = hand_frame("r", (0.62, -0.76, -0.12), (0.62, 0.30, -0.72))


def script(n, lines, width, height, cycles, seed, size=0.0035):
    """The point of the pen: along the lines from the left to the right and back again, with small letters on the way."""
    t = np.linspace(0, 1, n) * lines
    k = np.minimum(t.astype(int), lines - 1)
    u = t - k
    go = np.clip(u / 0.86, 0, 1)
    back = smooth(u, 0.86, 1)
    x = width * (0.5 - go) + width * back  # +x is the writer's left
    down = k + back
    y = -height * (0.5 - down / lines) + 0.0
    y = np.where(k == lines - 1, y - height * back, y)
    r = np.random.default_rng(seed)
    w = 2 * np.pi * np.linspace(0, 1, n)
    word = smooth(np.sin(w * round(cycles / 5) + r.uniform(0, 6)), -0.75, -0.45) * (1 - smooth(u, 0.80, 0.86) + smooth(u, 0.99, 1))
    letters = size * word * (np.sin(w * cycles) + 0.5 * np.sin(w * round(cycles * 1.37) + 1))
    hop = 0.008 * (1 - word) + 0.012 * np.sin(np.pi * np.clip((u - 0.84) / 0.16, 0, 1))
    return np.stack([x + letters * 0.4, y - letters, hop], -1)


def holds_paper(c):
    rest(c, "l", (0.045, -0.315, DESK + 0.034), (-0.62, -0.78, -0.05), (0, 0, -1))


# ---------------------------------------------------------------- the library
def book_hand(c, side, wrist=None):
    out = 1 if side == "l" else -1
    rest(c, side, wrist if wrist is not None else (0.185 * out, -0.36, DESK + 0.036), (-0.30 * out, -0.95, -0.02), (-0.12 * out, 0, -1))


def reading(n, seed, lines=5):
    """What the eyes do: along the lines of both pages."""
    t = np.linspace(0, 1, n) * lines * 2
    k = np.minimum(t.astype(int), lines * 2 - 1)
    u = t - k
    go = np.where(u < 0.85, u / 0.85, 1 - (u - 0.85) / 0.15)
    x = (0.06 - 0.12 * smooth(t / lines / 2, 0.44, 0.52) + 0.12 * smooth(t / lines / 2, 0.97, 1)) + 0.05 * (0.5 - go)
    return row(x + BOOK[0], BOOK[1] - 0.05 + 0.1 * ((k % lines) / lines) * (1 - smooth(t / lines / 2, 0.97, 1)), DESK + 0.01)


c = seat(7, 12, lean=13)
look(c, reading(len(c), 1))
book_hand(c, "l")
book_hand(c, "r")
CLIPS["Read"] = c

c = seat(9, 11, lean=13, loop=False)
t = time(c)
# The page goes over between 5.4 and 6.4 s (`page` in src/realism/acts/study.ts shows it at the same moments).
PAGE = 0.137
look(c, reading(len(c), 1) + row(0.02 * np.sin(np.pi * smooth(t, 0.58, 0.74)), 0, 0))
book_hand(c, "l")
book_hand(c, "r")
over = c.copy()
s = t * 9
a = np.pi * smooth(s, 5.35, 6.35)
edge = row(BOOK[0] - np.cos(a) * PAGE, BOOK[1] - 0.045, DESK + 0.02 + np.sin(a) * PAGE)
curl(over, "r", LONG, (24, 26, 12))
bring(over, "r", lambda c: tip(c, "r", "index"), edge, (-0.8, 0.4, -0.5), hand_frame("r", (0.35, -0.9, -0.28), (0.25, 0, -1)))
CLIPS["Page"] = blend(c, over, smooth(s, 4.5, 5.3) - smooth(s, 6.4, 7.3))


def read_head(lean):
    c = seat(7, 21, lean=lean, roll=-6)
    look(c, reading(len(c), 2))
    turn(c, "neck_01", qaxis(FWD, np.full(len(c), np.radians(-7))))
    turn(c, "head", qaxis(FWD, np.full(len(c), np.radians(-9))))
    miss = on_elbow(c, "l", (0.155, -0.40, DESK + 0.035), cheek(c, "l", -0.045), (-0.22, 0.35, 1), (-1, 0.12, 0.05), (10, 16, 8), (0, 6, 0))
    book_hand(c, "r", (-0.19, -0.37, DESK + 0.036))
    return c, miss


def worry(lean):
    c = seat(8, 31, lean=lean)
    t = time(c)
    look(c, BOOK + row(0.02 * np.sin(2 * np.pi * t), 0, 0), neck=0.5, head=0.8)
    turn(c, "head", qaxis(UP, np.radians(4) * np.sin(2 * np.pi * 5 * t) * np.sin(np.pi * smooth(t, 0.35, 0.75)) ** 2))
    miss = 0
    for side, out in (("l", 1), ("r", -1)):
        miss = max(miss, on_elbow(c, side, (0.165 * out, -0.41, DESK + 0.035), cheek(c, side, 0.035, 0.08, 0.05), (-0.32 * out, 0.7, 1), (-1 * out, 0.10, 0.1), (10, 16, 10), (0, 10, 0)))
    return c, miss


CLIPS["ReadHead"] = propped(read_head)
CLIPS["Worry"] = propped(worry)

c = seat(7, 41, lean=5)
UPRIGHT = np.array([0.0, -0.40, 1.0])  # middle of the book held up
TILT = np.radians(58)
page_up, page_out = np.array([0, -np.cos(TILT), np.sin(TILT)]), np.array([0, np.sin(TILT), np.cos(TILT)])
sway = row(waves(len(c), 42, 0.004), waves(len(c), 43, 0.004), waves(len(c), 44, 0.005))
look(c, UPRIGHT + row(0.05 * np.sin(2 * np.pi * 2 * time(c)), 0, 0.03 * np.sin(2 * np.pi * time(c))))
for side, out in (("l", 1), ("r", -1)):
    wrist = UPRIGHT + sway + np.array([0.175 * out, 0, 0]) - page_up * 0.11 - page_out * 0.022
    arm_ik(c, side, wrist, (0.6 * out, 0.3, -0.9), hand_frame(side, page_up * 0.9 + np.array([-0.38 * out, 0, 0]) - page_out * 0.12, np.array([-0.95 * out, 0, 0]) - page_out * 0.1))
    finger_pose(c, side, (22, 26, 14), (-10, 30, 0))
CLIPS["ReadUp"] = c
say_held("study.bookup", c, "r", UPRIGHT + sway[0], (-1, 0, 0), page_up)

c = seat(8, 51, lean=16)
t = time(c)
LINES = 5
u = t * LINES
k = np.minimum(u.astype(int), LINES - 1)
u = u - k
go, back = np.clip(u / 0.82, 0, 1), smooth(u, 0.82, 1)
y = -0.055 + 0.022 * (k + back)
y = np.where(k == LINES - 1, y - 0.022 * LINES * back, y)
at = BOOK + row(-0.016 - 0.105 * (go - back), y, 0.021 + 0.012 * np.sin(np.pi * np.clip((u - 0.8) / 0.2, 0, 1)))
look(c, at)
book_hand(c, "l")
curl(c, "r", ("middle", "ring", "pinky"), (58, 62, 30))
curl(c, "r", ("index",), (16, 14, 8))
bring(c, "r", lambda c: tip(c, "r", "index"), at, (-0.75, 0.45, -0.5), hand_frame("r", (0.42, -0.84, -0.36), (0.3, 0, -1)))
CLIPS["Finger"] = c

c = seat(11, 61, loop=True)
s = time(c) * 11
# Down it goes, a little further each time; then a start, a shake of the head, and on with the book.
sink = 0.35 * smooth(s, 0.6, 2.2) + 0.65 * smooth(s, 2.8, 5.6) + 0.05 * np.sin(s * 2.2) * smooth(s, 1, 3) * (1 - smooth(s, 5.5, 6.2)) - smooth(s, 6.25, 6.6)
jolt = smooth(s, 6.25, 6.55) * (1 - smooth(s, 6.7, 8.2))
for bone, k in (("spine_01", 6), ("spine_02", 5), ("spine_03", 6)):
    turn(c, bone, qaxis(LEFT, np.radians(4.5 + k * sink - 3.5 * jolt)))
look(c, BOOK + row(0, 0, 0.55 * jolt), neck=0.40, head=0.55)
turn(c, "neck_01", qaxis(LEFT, np.radians(14 * sink)))
turn(c, "head", qaxis(LEFT, np.radians(16 * sink)))
turn(c, "head", qaxis(FWD, np.radians(9 * sink)))
turn(c, "head", qaxis(UP, np.radians(9) * np.sin((s - 7.0) * 2 * np.pi * 1.6) * smooth(s, 7.0, 7.2) * (1 - smooth(s, 7.9, 8.25))))
lids(c, np.clip(0.35 * smooth(s, 0.4, 1.6) + 0.65 * smooth(s, 2.6, 4), 0, 1) - smooth(s, 6.2, 6.35))
book_hand(c, "l")
book_hand(c, "r")
CLIPS["Doze"] = c

# ---------------------------------------------------------------- the class
c = seat(8, 71, lean=15, yaw=-3)
n = len(c)
at = PAPER + np.array([0, 0, 0.012]) + script(n, 2, 0.125, 0.06, 21, 5)
pen_hand(c)
look(c, at + row(0, -0.02, 0))
holds_paper(c)
bring(c, "r", pen_point, at, (-0.5, 0.42, -0.75), WRITING)
CLIPS["Write"] = c
g, a = pen(c)
say_held("study.pen", c, "r", g[0], (1, 0, 0), a[0])

c = seat(9, 81, lean=11, yaw=-3)
n, t = len(c), time(c)
up = sum(smooth(t, a, a + 0.05) - smooth(t, a + 0.16, a + 0.215) for a in (0.06, 0.40, 0.73))
at = PAPER + np.array([0, 0, 0.012]) + script(n, 3, 0.13, 0.075, 34, 6, 0.0042) * np.stack([np.ones(n), np.ones(n), 1 + 0 * t], -1)
hold = at.copy()
for f in range(1, n):  # the pen waits while the eyes are at the board
    hold[f] = hold[f - 1] + (at[f] - hold[f - 1]) * (1 - up[f]) ** 2
hold[:, 2] = at[:, 2] + 0.008 * up
hold += (hold[0] - hold[-1]) * smooth(t, 0.96, 1)[:, None]
pen_hand(c)
for bone in ("spine_01", "spine_02", "spine_03"):
    turn(c, bone, qaxis(LEFT, np.radians(1.7 - 3.4 * up)))
board = np.array([0.25, -4.5, 1.45])
eye = np.array([0, -0.2, 1.25])
gaze = (1 - up)[:, None] * (PAPER + row(0, -0.02, 0)) + up[:, None] * (eye + (board - eye) * 0.22)
look(c, gaze)
holds_paper(c)
bring(c, "r", pen_point, hold, (-0.5, 0.42, -0.75), WRITING)
CLIPS["WriteFast"] = c

c = seat(8, 91, lean=54, breath=4)
turn(c, "neck_01", qaxis(LEFT, np.full(len(c), np.radians(12))))
turn(c, "head", qaxis(UP, np.full(len(c), np.radians(38))))
turn(c, "head", qaxis(FWD, np.full(len(c), np.radians(34))))
lids(c, np.full(len(c), 0.95))
rest(c, "r", (0.11, -0.47, DESK + 0.05), (0.95, -0.12, 0.0), (0, 0, -1), elbow=(-0.9, -0.5, -0.4))
rest(c, "l", (-0.06, -0.55, DESK + 0.045), (-0.97, -0.05, 0), (0, 0, -1), elbow=(0.9, -0.5, -0.4))
X = c.joints()
print("RESULT   head down: head", np.round(X[0, I["head"]], 3), "elbows", np.round(X[0, I["lowerarm_l"]], 3), np.round(X[0, I["lowerarm_r"]], 3))
CLIPS["HeadDown"] = c

c = seat(8, 101, lean=9, roll=2)
n, t = len(c), time(c)
look(c, row(0.9 + 0.5 * np.sin(2 * np.pi * t), -3.0, 1.75 + 0.25 * np.sin(2 * np.pi * t + 1)), neck=0.35, head=0.5)
turn(c, "head", qaxis(FWD, np.full(n, np.radians(6))))
pen_hand(c)
X = c.joints()
mouth = X[:, I["head"]] + qrot(c.D[:, I["head"]], np.array([-0.012, -0.112, -0.022]))
tapping = 0.006 * np.sin(2 * np.pi * 14 * t) * np.sin(2 * np.pi * t) ** 2
chin = hand_frame("r", (0.62, 0.10, 0.78), (0.55, 0.80, -0.35))
bring(c, "r", pen_end, mouth + row(0, -tapping, tapping), (-0.35, -0.35, -0.9), chin)
holds_paper(c)
print("RESULT   chewing: elbow", np.round(c.joints()[0, I["lowerarm_r"]], 3))
CLIPS["Think"] = c

c = seat(5, 111, lean=5, loop=False)
t = time(c)
look(c, (0.2, -4.0, 1.5))
holds_paper(c)
rest(c, "r", (-0.20, -0.34, DESK + 0.036), (0.35, -0.93, 0))
up = c.copy()
turn(up, "clavicle_r", qaxis(FWD, np.full(len(up), np.radians(14))))
turn(up, "spine_02", qaxis(FWD, np.full(len(up), np.radians(-5))))
S = up.joints()[:, I["upperarm_r"]]
arm_ik(up, "r", S + row(-0.03 + 0.012 * np.sin(2 * np.pi * 3 * t), -0.10 + 0.01 * np.sin(2 * np.pi * 2 * t), 0.49), (-0.6, -0.6, 0.1), hand_frame("r", (0.05, -0.1, 1), (0.15, -1, 0)))
curl(up, "r", ("middle", "ring", "pinky"), (14, 22, 12))
curl(up, "r", ("index",), (3, 5, 3))
# On the way up the hand passes in front of the shoulder, not through the desk.
CLIPS["Raise"] = blend(c, up, smooth(t, 0.03, 0.22) - smooth(t, 0.78, 0.97))

c = seat(5, 121, lean=6, yaw=-30, roll=17)
t = time(c)
look(c, row(-0.62, -0.10 + 0.02 * np.sin(2 * np.pi * t), 1.17), neck=0.4, head=0.6)
turn(c, "head", qaxis(LEFT, np.radians(2.5) * np.sin(2 * np.pi * 3 * t)))
X = c.joints()
mouth = X[:, I["head"]] + qrot(c.D[:, I["head"]], np.array([0.045, -0.155, -0.045]))
F = hand_frame("l", (-0.42, -0.30, 1), (-0.8, 0.8, 0.1))
arm_ik(c, "l", mouth - F[:, 0] * 0.12, (0.5, -0.25, -0.9), F)
finger_pose(c, "l", (8, 14, 8), (0, 12, 0))
rest(c, "r", (-0.24, -0.33, DESK + 0.036), (0.45, -0.88, 0))
CLIPS["WhisperR"], CLIPS["WhisperL"] = c, mirror(c)

c = seat(5, 131, lean=7, roll=11, yaw=6)
t = time(c)
look(c, row(0.12, -0.75, 0.95 + 0.05 * np.sin(2 * np.pi * t)), neck=0.35, head=0.45)
turn(c, "head", qaxis(FWD, np.full(len(c), np.radians(9))))
nod = np.sin(np.pi * smooth(t, 0.45, 0.8)) ** 2 * np.sin(2 * np.pi * 8 * t)
turn(c, "head", qaxis(LEFT, np.radians(3.5) * nod))
holds_paper(c)
rest(c, "r", (-0.17, -0.34, DESK + 0.036), (0.55, -0.82, 0))
CLIPS["ListenR"], CLIPS["ListenL"] = c, mirror(c)


# ---------------------------------------------------------------- the labs
def key_hand(c, side, middle, curls=(16, 28, 16)):
    """Round fingers over the home row: the tip of the middle finger is at `middle`."""
    out = 1 if side == "l" else -1
    frame = hand_frame(side, (-0.16 * out, -0.97, -0.10), (-0.28 * out, 0, -1))
    arm_ik(c, side, middle + np.array([0, 0.14, 0.05]), (0.7 * out, 0.5, -0.55), frame)
    finger_pose(c, side, curls, (14, 16, 0))
    bring(c, side, lambda c: tip(c, side, "middle"), middle, (0.7 * out, 0.5, -0.55), frame)


c = seat(5, 141, lean=4)
n, t = len(c), time(c)
look(c, SCREEN + row(0.10 * np.sin(2 * np.pi * 2 * t), 0, 0.05 * np.sin(2 * np.pi * t)))
r = np.random.default_rng(9)
press = {(s, f): np.zeros(n) for s in "lr" for f in LONG + ("thumb",)}
frame, lefty = 2, True
while frame < n - 6:  # bursts of keys, the hands in turn, a breath between two words
    if r.random() < 0.16:
        press[("r" if lefty else "l", "thumb")][frame] = 1
        frame += int(r.integers(5, 11))
    else:
        f = LONG[int(r.choice(4, p=(0.4, 0.3, 0.18, 0.12)))]
        press[("l" if lefty else "r", f)][frame] = 1
        frame += int(r.integers(3, 6))
    lefty = lefty != (r.random() < 0.68)
stroke = np.array([0.15, 0.6, 1.0, 0.55, 0.12])
for side, out in (("l", 1), ("r", -1)):
    reach = sum(np.convolve(press[(side, f)], np.hanning(15), "same") * k for f, k in (("index", 0.012), ("pinky", -0.010)))
    key_hand(c, side, KEYS + row(0.088 * out - reach * out + waves(n, 142 + out, 0.003), waves(n, 145 + out, 0.004), 0.010 + waves(n, 148 + out, 0.0015)))
for (side, f), hits in press.items():
    down = np.convolve(hits, stroke, "same")
    tap(c, side, f, -7 * np.convolve(hits, np.hanning(9), "same") + (14 if f != "thumb" else 8) * down)
CLIPS["Type"] = c


def key_path(n, times, places, hover=0.035, down=0.0):
    """A fingertip that goes from key to key: waits above one, strikes it, moves on."""
    t = np.linspace(0, 1, n)
    out = np.zeros((n, 3))
    m = len(times)
    for f, x in enumerate(t):
        i = max((k for k in range(m) if times[k] <= x), default=-1)
        a, b = places[i], places[(i + 1) % m]
        t0, t1 = (times[i] if i >= 0 else times[-1] - 1), (times[i + 1] if i + 1 < m else times[0] + 1)
        u = (x - t0) / (t1 - t0)
        k = smooth(u, 0.12, 0.78)
        out[f, :2] = a + (b - a) * k
        out[f, 2] = down + hover * (smooth(u, 0.0, 0.22) - smooth(u, 0.86, 1.0))
    return out


def one_finger(c, side, path, others=(60, 66, 32)):
    curl(c, side, ("middle", "ring", "pinky"), others)
    curl(c, side, ("index",), (26, 22, 10))
    out = 1 if side == "l" else -1
    bring(c, side, lambda c: tip(c, side, "index"), path, (0.7 * out, 0.5, -0.5), hand_frame(side, (-0.18 * out, -0.88, -0.44), (-0.1 * out, 0, -1)))


c = seat(6, 151, lean=9)
n, t = len(c), time(c)
right = key_path(n, (0.05, 0.22, 0.47, 0.72, 0.86), np.array([(-0.06, -0.01), (-0.12, 0.02), (-0.03, -0.03), (-0.09, 0.0), (-0.15, -0.02)]))
left = key_path(n, (0.13, 0.33, 0.58, 0.79), np.array([(0.06, 0.0), (0.13, -0.02), (0.03, 0.02), (0.10, -0.03)]))
glance = smooth(t, 0.88, 0.92) - smooth(t, 0.985, 1) + 0 * t
keys = KEYS + row(0, 0, 0)
gaze = keys * (1 - glance[:, None]) + SCREEN * glance[:, None]
look(c, gaze)
for side, path in (("r", right), ("l", left)):
    curl(c, side, LONG, (30, 40, 20))
    one_finger(c, side, KEYS + path)
CLIPS["TypeTwo"] = c

c = seat(8, 161, lean=12, roll=3)
n, t = len(c), time(c)
places = np.array([(-0.02, 0.0), (-0.16, -0.03), (0.09, 0.02)])
path = key_path(n, (0.26, 0.58, 0.93), places, hover=0.055)
# While searching the finger circles over the keys.
seek = np.clip(path[:, 2] / 0.055, 0, 1) ** 2
path[:, 0] += seek * 0.030 * np.sin(2 * np.pi * 5 * t)
path[:, 1] += seek * 0.016 * np.sin(2 * np.pi * 7 * t)
glance = sum(smooth(t, a, a + 0.03) - smooth(t, a + 0.08, a + 0.12) for a in (0.28, 0.61))
spot = KEYS + path * np.array([1, 1, 0])
look(c, spot * (1 - glance[:, None]) + SCREEN * glance[:, None])
one_finger(c, "r", KEYS + path)
rest(c, "l", (0.20, -0.36, DESK + 0.036), (-0.35, -0.93, 0))
CLIPS["TypeOne"] = c

c = seat(6, 171, lean=3, roll=2)
n, t = len(c), time(c)
slide = row(0.028 * np.sin(2 * np.pi * t) + 0.014 * np.sin(2 * np.pi * 3 * t + 1), 0.020 * np.sin(2 * np.pi * 2 * t), 0)
look(c, SCREEN + row(slide[:, 0] * 5, 0, -slide[:, 1] * 4))
arm_ik(c, "r", MOUSE + slide + np.array([0.0, 0.105, 0.064]), (-0.7, 0.5, -0.5), hand_frame("r", (0.05, -0.99, 0.10), (0.06, 0, -1)))
finger_pose(c, "r", (4, 10, 8), (16, 14, 0))
clicks = np.zeros(n)
clicks[[int(n * k) for k in (0.31, 0.62, 0.66)]] = 1
tap(c, "r", "index", 6 * np.convolve(clicks, stroke, "same"))
rest(c, "l", (0.17, -0.34, DESK + 0.036), (-0.45, -0.89, 0))
CLIPS["Mouse"] = c

c = seat(8, 181, lean=-13)
t = time(c)
look(c, row(0.25 * np.sin(2 * np.pi * t), -1.6, 1.42 + 0.12 * np.sin(2 * np.pi * t + 2)), neck=0.4, head=0.5)
X = c.joints()
nape = X[:, I["head"]] + qrot(c.D[:, I["head"]], np.array([0, 0.115, 0.035]))
for side, out in (("l", 1), ("r", -1)):
    turn(c, f"clavicle_{side}", qaxis(FWD, np.full(len(c), np.radians(-10 * out))))
    arm_ik(c, side, nape + np.array([0.115 * out, -0.01, 0.0 + 0.012 * out]), (1.0 * out, -0.35, 0.12), hand_frame(side, (-0.95 * out, 0.25, 0.22), (-0.25 * out, -1, 0)))
    finger_pose(c, side, (12, 20, 10), (0, 0, 0))
CLIPS["LeanBack"] = c

c = seat(5, 191, lean=3, loop=False)
t = time(c)
look(c, SCREEN)
rest(c, "l", (0.17, -0.34, DESK + 0.036), (-0.45, -0.89, 0))
rest(c, "r", (-0.17, -0.34, DESK + 0.036), (0.45, -0.89, 0))
call = seat(5, 191, lean=2, yaw=-24, roll=5, loop=False)
look(call, (-1.15, -0.05, 1.2), neck=0.45, head=0.6)
rest(call, "l", (0.17, -0.34, DESK + 0.036), (-0.45, -0.89, 0))
beckon = np.sin(2 * np.pi * 7 * t)
arm_ik(call, "r", call.joints()[:, I["upperarm_r"]] + row(-0.20 + 0.02 * beckon, -0.27, 0.02 + 0.015 * beckon), (-0.7, 0.2, -0.8), hand_frame("r", (-0.45, -0.45, 0.75), (1, 0.5, 0.1)))
finger_pose(call, "r", (14, 18, 10), (4, 8, 0))
for f in LONG:
    tap(call, "r", f, 16 + 16 * beckon)
show = seat(5, 191, lean=8, yaw=-6, loop=False)
look(show, SCREEN * 0.75 + np.array([-1.1, -0.05, 1.2]) * 0.25)
rest(show, "l", (0.17, -0.34, DESK + 0.036), (-0.45, -0.89, 0))
curl(show, "r", ("middle", "ring", "pinky"), (62, 66, 32))
curl(show, "r", ("index",), (4, 5, 3))
bring(show, "r", lambda c: tip(c, "r", "index"), row(-0.06 + 0.03 * np.sin(2 * np.pi * 2 * t), -0.655, 1.03 + 0.03 * np.sin(2 * np.pi * 2 * t + 1)), (-0.8, 0.2, -0.6), hand_frame("r", (0.22, -0.95, 0.12), (0.6, 0, -0.8)))
c = blend(blend(c, call, smooth(t, 0.02, 0.18)), show, smooth(t, 0.42, 0.56))
back = seat(5, 191, lean=3, loop=False)
look(back, SCREEN)
rest(back, "l", (0.17, -0.34, DESK + 0.036), (-0.45, -0.89, 0))
rest(back, "r", (-0.17, -0.34, DESK + 0.036), (0.45, -0.89, 0))
CLIPS["CallR"] = blend(c, back, smooth(t, 0.84, 0.99))
CLIPS["CallL"] = mirror(CLIPS["CallR"])

c = seat(5, 201, lean=9, yaw=-14, roll=15)
t = time(c)
look(c, row(-1.10 + 0.05 * np.sin(2 * np.pi * t), -0.71, 1.04), neck=0.42, head=0.6)
turn(c, "head", qaxis(LEFT, np.radians(3) * np.sin(np.pi * smooth(t, 0.5, 0.85)) ** 2 * np.sin(2 * np.pi * 8 * t)))
rest(c, "r", (-0.25, -0.35, DESK + 0.036), (0.25, -0.96, 0))
rest(c, "l", (0.10, -0.33, DESK + 0.036), (-0.55, -0.83, 0))
CLIPS["PeekR"], CLIPS["PeekL"] = c, mirror(c)


# ---------------------------------------------------------------- the teacher
def upright(seconds, seed, weight=0.4, loop=True):
    c = stand(seconds, lambda t: weight * np.sin(2 * np.pi * t) if loop else weight * np.sin(np.pi * t), seed=seed, look=2)
    c.loop = loop
    return c


BOARD = -0.436  # the face of the board, for someone who stands 0.46 m before the wall
c = upright(9, 211, 0.55)
n = len(c)
at = script(n, 2, 0.46, 0.10, 24, 7, 0.011)
at = row(0.02 + at[:, 0], BOARD + at[:, 2] * 1.4, 1.47 - at[:, 1])
turn(c, "spine_02", qaxis(UP, np.radians(6) * at[:, 0] / 0.23))
look(c, at, neck=0.35, head=0.5)
pen_hand(c)
bring(c, "r", pen_point, at, (-0.75, 0.1, -0.7), hand_frame("r", (0.35, -0.72, 0.60), (0.35, -0.55, -0.62)))
CLIPS["Board"] = c
g, a = pen(c)
say_held("study.marker", c, "r", g[0], (1, 0, 0), a[0])

c = upright(9, 221, 0.6)
n, t = len(c), time(c)
turn(c, "spine_02", qaxis(UP, waves(n, 222, np.radians(6))))
look(c, row(1.6 * np.sin(2 * np.pi * t), -4, 1.25), neck=0.4, head=0.5)
X = c.joints()
for side, out in (("l", 1), ("r", -1)):
    S = X[:, I[f"upperarm_{side}"]]
    beat = waves(n, 224 + out, 0.045, (2, 5, 9))
    wide = 0.05 + waves(n, 227 + out, 0.05, (1, 3, 4))
    wrist = S + row((-0.03 + wide) * out, -0.27 + 0.4 * beat, -0.25 + beat)
    arm_ik(c, side, wrist, (0.28 * out, 0.5, -0.9), hand_frame(side, (-0.25 * out, -0.95, 0.25), (-0.75 * out, 0, 0.55)))
    finger_pose(c, side, (12, 18, 10), (0, 8, 0))
talk(c, 229)
CLIPS["Explain"] = c

c = upright(5, 231, 0.3, loop=False)
t = time(c)
look(c, (0.4, -4, 1.3))
to = c.copy()
turn(to, "spine_01", qaxis(UP, np.full(len(to), np.radians(-9))))
turn(to, "spine_02", qaxis(UP, np.full(len(to), np.radians(-12))))
turn(to, "spine_03", qaxis(UP, np.full(len(to), np.radians(-10))))
gaze = np.where((smooth(t, 0.5, 0.6)[:, None] > 0.5), 0, 1)
k = smooth(t, 0.46, 0.60)[:, None]
look(to, np.array([-1.2, 0.55, 1.55]) * (1 - k) + np.array([0.3, -4, 1.3]) * k, neck=0.45, head=0.6)
S = to.joints()[:, I["upperarm_r"]]
curl(to, "r", ("middle", "ring", "pinky"), (48, 52, 26))
curl(to, "r", ("index",), (3, 4, 2))
arm_ik(to, "r", S + row(-0.44, 0.13 + 0.02 * np.sin(2 * np.pi * 3 * t), 0.17 + 0.025 * np.sin(2 * np.pi * 3 * t)), (-0.2, 0.3, -1), hand_frame("r", (-0.93, 0.28, 0.24), (0.25, -0.9, -0.35)))
talk(to, 233)
CLIPS["PointBoard"] = blend(c, to, smooth(t, 0.03, 0.22) - smooth(t, 0.80, 0.97))

c = upright(8, 241, 0.35)
t = time(c)
for bone in ("spine_01", "spine_02", "spine_03"):
    turn(c, bone, qaxis(LEFT, np.full(len(c), np.radians(2.5))))
look(c, row(1.9 * np.sin(2 * np.pi * t), -4, 1.2 + 0.1 * np.sin(2 * np.pi * 2 * t)), neck=0.4, head=0.5)
turn(c, "head", qaxis(LEFT, np.radians(2) * np.sin(2 * np.pi * 6 * t) * np.sin(2 * np.pi * t) ** 2))
for side, out in (("l", 1), ("r", -1)):
    arm_ik(c, side, np.broadcast_to(np.array([0.285 * out, -0.41, 1.178]), (len(c), 3)), (0.4 * out, 0.45, -0.8), hand_frame(side, (-0.12 * out, -0.95, -0.02), (-0.30 * out, 0, -1)))
    finger_pose(c, side, (20, 28, 14), (4, 10, 0))
talk(c, 243)
CLIPS["Lectern"] = c


# ---------------------------------------------------------------- the file
def slim(path):
    """Fewer keys for these quiet movements, and every turn that occurs twice (still fingers, legs) only once."""
    import json, struct

    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    doc, body = json.loads(raw[20:20 + size]), raw[28 + size:]
    kinds = {5126: "<f4", 5122: "<i2"}
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}
    out, views, accessors, seen = b"", [], [], {}

    def read(k):
        a = doc["accessors"][k]
        return np.frombuffer(body, kinds[a["componentType"]], a["count"] * width[a["type"]], doc["bufferViews"][a["bufferView"]]["byteOffset"]).reshape(a["count"], -1)

    def store(old, values):
        nonlocal out
        a = {k: v for k, v in doc["accessors"][old].items() if k in ("componentType", "type", "normalized")}
        data = values.astype(kinds[a["componentType"]]).tobytes()
        key = (a["type"], a["componentType"], data)
        if key not in seen:
            views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(data)})
            if a["type"] == "SCALAR":
                a["min"], a["max"] = [float(values.min())], [float(values.max())]
            accessors.append({"bufferView": len(views) - 1, "count": len(values), **a})
            seen[key] = len(accessors) - 1
            out += data + b"\0" * (-len(data) % 4)
        return seen[key]

    for clip in doc["animations"]:
        fps = KEYS_A_SECOND.get(clip["name"], 7.5)
        for s in clip["samplers"]:
            t, v = read(s["input"])[:, 0], read(s["output"]).astype(float)
            if len(t) > 1:
                n = round(t[-1] * fps)
                at = np.linspace(0, t[-1], n + 1)
                v = np.stack([np.interp(at, t, v[:, c]) for c in range(v.shape[1])], 1)
                if v.shape[1] == 4:
                    v = np.round(v / np.linalg.norm(v, axis=1, keepdims=True) * 32767)
                t = at
                if np.abs(v - v[0]).max() < (200 if v.shape[1] == 4 else 0.0005):  # as good as still
                    t, v = t[:1], v[:1]
            s["input"], s["output"] = store(s["input"], t[:, None]), store(s["output"], v)
            s.pop("interpolation", None)  # linear is what glTF takes without it
        # Channels with one sampler each: the numbers can be shared as well.
        same = {}
        for ch in clip["channels"]:
            s = clip["samplers"][ch["sampler"]]
            ch["sampler"] = same.setdefault((s["input"], s["output"]), len(same))
        clip["samplers"] = [{"input": a, "output": b} for a, b in same]
    doc.update(bufferViews=views, accessors=accessors, buffers=[{"byteLength": len(out)}])
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(out)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(out), b"BIN\0") + out)
    print("RESULT slim", path.name, path.stat().st_size, "bytes")


for k in ("Read", "Write", "Type", "TypeTwo", "TypeOne", "Mouse", "Finger", "HeadDown"):
    low = {f"{f}_{s}": round(float(tip(CLIPS[k], s, f)[:, 2].min() - DESK), 3) for s in "lr" for f in LONG + ("thumb",)}
    print("RESULT lowest fingertips over the table", k, low)


KEYS_A_SECOND = {"Type": 15, "TypeTwo": 12, "TypeOne": 10, "Raise": 10, "CallR": 10, "CallL": 10, "PointBoard": 10}
for k in KEYS_A_SECOND:
    CLIPS[k] = thin(CLIPS[k], 20)
finish("study", CLIPS, slow=set(CLIPS) - set(KEYS_A_SECOND))
slim(pathlib.Path(__file__).resolve().parent.parent / "public/world/people/acts-study.glb")
