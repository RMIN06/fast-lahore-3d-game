"""Act pack `photo`: friends who have their picture taken (own work on the kit; docs/ACTS.md).

    blender -b --factory-startup -P art/acts_photo.py [-- sheet.png [Folded,Strong] [frames]]

Poses are loops that hold still but breathe. The jump has its highest point at APEX, so that the shutter can wait for it.
"""
import json, pathlib, struct, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clip_kit import *

CLIPS = {}
APEX = 0.74


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def flat_feet(c):
    """The hips have turned the whole body: the feet stay flat on the ground, and the hips go down as far as needed."""
    for s in "lr":
        for b in ("foot", "ball"):
            c.D[:, I[f"{b}_{s}"]] = QUIET.D[0, I[f"{b}_{s}"]]
    plant_feet(c)


def pose(seconds=3.0, shift=0.4, seed=1, look=1.2, chin=0.0, tilt=0.0, face=0.0):
    """Standing for a picture: weight on one leg, chin up a little, head still. Degrees."""
    c = stand(seconds, lambda t: 0 * t + shift, seed=seed, look=look)
    turn(c, "spine_03", qaxis(LEFT, np.radians(-2.0)))  # chest out
    turn(c, "head", qaxis(LEFT, np.radians(-chin)))
    turn(c, "head", qaxis(FWD, np.radians(tilt)))
    turn(c, "head", qaxis(UP, np.radians(face)))
    c.D[:, I["jaw"]] = qmul(qaxis(LEFT, np.radians(1.6)), c.D[:, I["head"]])  # the lips part in a smile
    return c


def once(seconds, seed, shift=0.3):
    c = stand(seconds, lambda t: shift * np.sin(np.pi * t), seed=seed, look=2)
    c.loop = False
    return c, np.linspace(0, 1, len(c))


def drift(c, seed, amount=0.004):
    """Hands are never quite still."""
    return np.stack([waves(len(c), seed + a, amount) for a in range(3)], 1)


def on(c, bone, offset):
    """A point that goes along with a bone: its offset in the rest pose, turned with the bone."""
    X, b = c.joints(), I[bone]
    return X[:, b] + qrot(c.D[:, b], np.broadcast_to(np.asarray(offset, float), (len(c), 3)))


def fingers(c, side, curls, thumb=(20, 30), spread={}):
    """Each finger by itself: degrees per joint, negative straightens it. `spread` moves tips toward the thumb."""
    hand, F = c.D[:, I[f"hand_{side}"]], palm(REF, side)
    sign = -1 if side == "r" else 1
    n = len(c)
    across, along, out = (np.broadcast_to(qrot(hand, F[:, k]), (n, 3)) for k in (1, 0, 2))
    for f in FINGERS:
        for j in (1, 2, 3):
            if f == "thumb":
                q = qmul(qmul(qaxis(across, np.full(n, sign * np.radians(thumb[0]) * j / 2)), qaxis(along, np.full(n, sign * np.radians(thumb[1])))), hand)
            else:
                bend = np.radians(sum(curls[f][:j]))
                q = qmul(qaxis(across, np.full(n, -sign * bend)), hand)  # into the palm
                q = qmul(qaxis(out, np.full(n, np.radians(spread.get(f, 0)))), q)
            c.D[:, I[f"{f}_0{j}_{side}"]] = q


STRAIGHT, FIST = (-6, -14, -10), (72, 88, 55)
SOFT = {f: (8, 10, 8) for f in FINGERS}


def v_sign(c, side):
    fingers(c, side, {"index": STRAIGHT, "middle": STRAIGHT, "ring": FIST, "pinky": FIST}, (55, 48), {"index": 10, "middle": -10})


def fist(c, side):
    fingers(c, side, {f: FIST for f in FINGERS}, (50, 45))


def compact(path):
    """The clips share most of their still bones and all their times: what is the same is written once."""
    raw = path.read_bytes()
    n = struct.unpack("<I", raw[12:16])[0]
    gltf, bin_ = json.loads(raw[20 : 20 + n]), raw[28 + n :]
    data, views, accessors, seen, new = b"", [], [], {}, []
    for a in gltf["accessors"]:
        v = gltf["bufferViews"][a["bufferView"]]
        b = bin_[v["byteOffset"] : v["byteOffset"] + v["byteLength"]]
        if a["componentType"] == 5122 and a["count"] == 1:  # to a twentieth of a degree
            b = np.clip(np.round(np.frombuffer(b, np.int16) / 24) * 24, -32767, 32767).astype(np.int16).tobytes()
        key = (a["type"], b)
        if key not in seen:
            seen[key] = len(views)
            views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(b)})
            accessors.append({**a, "bufferView": len(accessors)})
            data += b + b"\0" * (-len(b) % 4)
        new.append(seen[key])
    for anim in gltf["animations"]:
        for s in anim["samplers"]:
            s["input"], s["output"] = new[s["input"]], new[s["output"]]
            s.pop("interpolation", None)  # LINEAR is what a file without the word means
    gltf.update(buffers=[{"byteLength": len(data)}], bufferViews=views, accessors=accessors)
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(data)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(data), b"BIN\0") + data)
    print("RESULT compact", path.stat().st_size, "bytes,", len(accessors), "accessors")


# ---------------------------------------------------------------- standing for the picture
CLIPS["Smile"] = pose(shift=0.75, seed=201, chin=1, tilt=-3)

c = pose(shift=-0.35, seed=211, chin=0.5, tilt=2)  # one hand over the other in front
low = on(c, "pelvis", (0, -0.2, 0.05)) + drift(c, 212, 0.002)
arm_ik(c, "r", low + [-0.085, 0.0, 0.0], (-0.8, 0.45, -0.5), hand_frame("r", (0.86, -0.22, -0.42), (0.1, 1, -0.1)))
arm_ik(c, "l", low + [0.07, -0.035, 0.015], (0.8, 0.45, -0.5), hand_frame("l", (-0.86, -0.22, -0.42), (-0.1, 1, -0.1)))
for s in "lr":
    fingers(c, s, {f: (14, 18, 10) for f in FINGERS}, (10, 10))
CLIPS["Folded"] = c

c = pose(shift=0.2, seed=221, chin=2)  # hands behind the back, chest out
turn(c, "spine_02", qaxis(LEFT, np.radians(-3)))
turn(c, "neck_01", qaxis(LEFT, np.radians(3)))
back = on(c, "pelvis", (0, 0.2, 0.06))
arm_ik(c, "r", back + [-0.1, 0, 0.02], (-0.9, 0.5, -0.2), hand_frame("r", (0.8, 0.1, -0.55), (0, -1, 0)))
arm_ik(c, "l", back + [0.09, 0.03, 0.0], (0.9, 0.5, -0.2), hand_frame("l", (-0.8, 0.1, -0.55), (0, -1, 0)))
CLIPS["Proud"] = c

for name, s, sign, seed in (("Victory", "r", -1, 231), ("VictoryL", "l", 1, 241)):
    c = pose(shift=-0.6 * sign, seed=seed, chin=1, tilt=-5 * sign)
    at = on(c, "head", (sign * 0.2, -0.16, -0.1)) + drift(c, seed + 1, 0.003)
    arm_ik(c, s, at, (sign * 0.75, 0.1, -0.8), hand_frame(s, (sign * 0.12, -0.1, 1), (0, -1, 0)))
    v_sign(c, s)
    CLIPS[name] = c

# Arm round the shoulders of somebody 0.5 m to the side; Up and Down when he is taller or shorter.
BESIDE = 0.5


def round_shoulders(c, s, sign, higher):
    at = np.array([sign * (BESIDE + 0.12), 0.075, 1.475 + higher]) + [0, 0, 0] + drift(c, 262, 0.0015)
    arm_ik(c, s, at, (0, 1, 0.25), hand_frame(s, (sign * 0.72, -0.42, -0.5), (sign * -0.25, -0.35, -1)))
    fingers(c, s, {f: (12, 16, 10) for f in FINGERS}, (0, 5))


for side, s, sign in (("L", "l", 1), ("R", "r", -1)):
    for word, higher in (("", 0.0), ("Up", 0.065), ("Down", -0.065)):
        c = pose(3, shift=0.55 * sign, seed=251 + (side == "R"), chin=1, tilt=3.5 * sign)
        turn(c, f"clavicle_{s}", qaxis(FWD, np.radians(-sign * (7 + higher * 60))))
        round_shoulders(c, s, sign, higher)
        CLIPS[f"Arm{side}{word}"] = c
c = pose(3, shift=0, seed=255, chin=1)
for s, sign in (("l", 1), ("r", -1)):
    turn(c, f"clavicle_{s}", qaxis(FWD, np.radians(-sign * 7)))
    round_shoulders(c, s, sign, 0.0)
CLIPS["ArmBoth"] = c


def squat(seconds, seed):
    """Low in front, on the balls of the feet, forearms on the knees."""
    c = pose(seconds, shift=0, seed=seed)
    c.move[:] = np.array([0, 0.17, -0.545]) + np.stack([waves(len(c), seed + 1, 0.003), waves(len(c), seed + 2, 0.003), 0.002 * np.sin(np.linspace(0, 4 * np.pi, len(c)))], 1)
    turn(c, "pelvis", qaxis(LEFT, np.radians(20)))
    turn(c, "spine_02", qaxis(LEFT, np.radians(9)))
    turn(c, "neck_01", qaxis(LEFT, np.radians(-12)))
    turn(c, "head", qaxis(LEFT, np.radians(-15)))
    for s, sign, y, lift in (("l", 1, -0.07, 24), ("r", -1, -0.01, 34)):
        yaw = np.radians(sign * 20)
        tip = qmul(qaxis(UP, yaw), qaxis(LEFT, np.radians(lift)))  # the heel is up
        for b in ("foot", "ball"):
            c.D[:, I[f"{b}_{s}"]] = tip if b == "foot" else qaxis(UP, yaw)
        ball = np.array([sign * 0.17, y - 0.12, REF[I[f"ball_{s}"], 2]])
        ankle = ball - qrot(tip, REF[I[f"ball_{s}"]] - REF[I[f"foot_{s}"]])
        leg_ik(c, s, np.broadcast_to(ankle, (len(c), 3)), None, unit((sign * 0.62, -1, 0.35)))
    return c


def forearm_on_knee(c, s, sign):
    """The elbow lies on the thigh, the hand hangs over in front of the shin."""
    X = c.joints()
    knee = X[:, I[f"calf_{s}"]]
    arm_ik(c, s, knee + [-sign * 0.16, -0.10, 0.02], (sign * 0.75, 0.25, -0.6), hand_frame(s, (-sign * 0.6, -0.45, -0.65), (-sign * 0.2, 0.6, -0.8)))
    fingers(c, s, SOFT, (5, 10))
    off = c.joints()[:, I[f"lowerarm_{s}"]] - knee
    print("RESULT elbow from knee", s, off[0].round(3))


c = squat(3, 271)
for s, sign in (("l", 1), ("r", -1)):
    forearm_on_knee(c, s, sign)
CLIPS["Squat"] = c
c = squat(3, 281)
forearm_on_knee(c, "l", 1)
arm_ik(c, "r", on(c, "head", (-0.21, -0.17, -0.12)), (-0.75, 0, -0.8), hand_frame("r", (-0.12, -0.1, 1), (0, -1, 0)))
v_sign(c, "r")
CLIPS["SquatVictory"] = c

# ---------------------------------------------------------------- chosen one by one
c = pose(3, shift=-0.5, seed=431, chin=1, tilt=3)  # thumbs up
at = on(c, "spine_03", (-0.21, -0.34, 0.09)) + drift(c, 432, 0.003)
arm_ik(c, "r", at, (-0.7, 0.25, -0.75), hand_frame("r", (0.3, -0.9, 0.2), (1, 0.3, 0)))
fingers(c, "r", {f: FIST for f in FINGERS}, (-22, -12))
CLIPS["Thumbs"] = c

c = pose(3, shift=0.4, seed=441, chin=-3, tilt=3)  # a hand on the heart
arm_ik(c, "r", on(c, "spine_03", (-0.01, -0.212, 0.13)), (-0.85, 0.1, -0.6), hand_frame("r", (0.9, -0.1, 0.35), (0, 1, 0)))
fingers(c, "r", {f: (4, 6, 4) for f in FINGERS}, (-5, 0))
CLIPS["Heart"] = c

for name, s, sign, seed in (("Point", "r", -1, 451), ("PointL", "l", 1, 461)):  # this one here!
    c = pose(3, shift=0.6 * sign, seed=seed, chin=1, tilt=-3 * sign, face=13 * sign)
    at = on(c, "spine_03", (sign * 0.25, -0.30, 0.13)) + drift(c, seed + 1, 0.003)
    arm_ik(c, s, at, (sign * 0.55, 0.35, -0.8), hand_frame(s, (sign * 0.9, -0.3, 0.2), (0, 0, -1)))
    fingers(c, s, {"index": STRAIGHT, "middle": FIST, "ring": FIST, "pinky": FIST}, (45, 40))
    CLIPS[name] = c

# ---------------------------------------------------------------- the funny one
c = pose(3, shift=0, seed=291, chin=3, tilt=0)  # look at these arms
beat = 0.5 - 0.5 * np.cos(np.linspace(0, 4 * np.pi, len(c)))
turn(c, "spine_02", qaxis(LEFT, np.radians(-4)))
for s, sign in (("l", 1), ("r", -1)):
    at = on(c, "spine_03", (sign * 0.40, -0.10, 0.50)) + np.stack([-sign * 0.03 * beat, 0 * beat, 0.012 * beat], 1)
    arm_ik(c, s, at, (sign * 1, 0, -0.35), hand_frame(s, (-sign * 0.45, -0.1, 0.9), (-sign * 1, 0, -0.5)))
    fist(c, s)
CLIPS["Strong"] = c

c = pose(3, shift=-0.7, seed=301, chin=5, tilt=6, face=14)  # deep in thought
chin = on(c, "head", (-0.025, -0.15, -0.095))
arm_ik(c, "r", chin + [-0.055, -0.045, -0.125], (-0.45, -0.25, -0.9), hand_frame("r", (0.3, 0.1, 1), (0.25, 1, 0)))
fingers(c, "r", {"index": (5, 20, 15), "middle": (60, 80, 40), "ring": (66, 84, 45), "pinky": (70, 86, 50)}, (0, 0))
elbow = c.joints()[:, I["lowerarm_r"]]
arm_ik(c, "l", elbow + [0.09, -0.01, -0.055], (0.8, 0.3, -0.6), hand_frame("l", (-1, 0.05, 0.1), (0, 0.45, 1)))
fingers(c, "l", {f: (22, 30, 18) for f in FINGERS}, (5, 10))
CLIPS["Thinker"] = c

c = pose(3, shift=0.4, seed=311, chin=0, tilt=-4)  # a rabbit
wag = np.sin(np.linspace(0, 6 * np.pi, len(c)))
for s, sign in (("l", 1), ("r", -1)):
    arm_ik(c, s, on(c, "head", (sign * 0.135, 0.01, 0.135)), (sign * 1, 0.1, 0.1), hand_frame(s, (sign * 0.05, -0.05, 1), (0, -1, 0)))
    v_sign(c, s)
    for f in ("index", "middle"):  # the ears bend a little
        for j in (2, 3):
            b = I[f"{f}_0{j}_{s}"]
            axis = qrot(c.D[:, I[f"hand_{s}"]], palm(REF, s)[:, 1])
            c.D[:, b] = qmul(qaxis(axis, (-1 if s == "r" else 1) * np.radians(14) * (0.5 + 0.5 * wag) * (j - 1)), c.D[:, b])
CLIPS["Ears"] = c


def jump(high, happy, seed):
    seconds, up, down = 1.6, APEX - np.sqrt(2 * high / 9.81), APEX + np.sqrt(2 * high / 9.81)
    c, _ = once(seconds, seed, 0)
    t = np.linspace(0, seconds, len(c))
    base = c.copy()
    dip = 0.17 if happy else 0.1
    crouch = smooth(t, 0.05, up - 0.14) - smooth(t, up - 0.14, up)
    land = smooth(t, down, down + 0.1) - smooth(t, down + 0.12, 1.5)
    air = np.where((t > up) & (t < down), high - 9.81 / 2 * (t - APEX) ** 2, 0)
    fly = smooth(t, up - 0.02, APEX - 0.06) - smooth(t, APEX + 0.05, down)
    bend = crouch + 0.8 * land
    c.move[:, 2] += air - dip * bend
    c.move[:, 1] += 0.05 * bend
    for b, k in (("pelvis", 16), ("spine_01", 10), ("spine_03", 5)):
        turn(c, b, qaxis(LEFT, np.radians(k) * bend))
    turn(c, "neck_01", qaxis(LEFT, np.radians(-20) * bend))
    for b in ("foot_l", "ball_l", "foot_r", "ball_r"):
        c.D[:, I[b]] = QUIET.D[0, I[b]]
    X = c.joints()
    for k, s in enumerate("lr"):
        # Stretched feet leave the ground last; in the air the shins swing back.
        off = np.where((t > up) & (t < down), air, 0)
        ankle = np.broadcast_to(STANCE[s][0], (len(c), 3)) + np.stack([0 * t, 0 * t, off], 1)
        leg_ik(c, s, ankle, X, STANCE[s][1])
        for b in ("foot", "ball"):
            c.D[:, I[f"{b}_{s}"]] = qmul(c.D[:, I[f"{b}_{s}"]], qaxis(LEFT, np.radians(38 if happy else 25) * fly))
        if happy:
            turn(c, f"calf_{s}", qaxis(LEFT, np.radians(74 - 22 * k) * fly))
            turn(c, f"thigh_{s}", qaxis(LEFT, np.radians(-14 + 26 * k) * fly))
    arms = c.copy()
    for s, sign in (("l", 1), ("r", -1)):
        if happy:
            at = on(arms, "spine_03", (sign * 0.42, -0.06, 0.60))
            arm_ik(arms, s, at, (sign * 1, 0.3, -0.3), hand_frame(s, (sign * 0.5, -0.1, 1), (0, -1, 0.1)))
            fingers(arms, s, {f: (-4, -8, -6) for f in FINGERS}, (-10, -5), {"index": 7, "ring": -6, "pinky": -13})
        else:
            at = on(arms, "spine_03", (sign * 0.36, -0.14, 0.0))
            arm_ik(arms, s, at, (sign * 1, 0.4, -0.4), hand_frame(s, (sign * 0.8, -0.5, 0.1), (0, -0.2, -1)))
            fingers(arms, s, SOFT, (0, 0))
        swing = np.radians(38 if happy else 22) * crouch  # arms swing back first
        turn(c, f"upperarm_{s}", qaxis(LEFT, swing))
    k = smooth(t, up - 0.12, APEX - 0.05) - smooth(t, APEX + 0.1, 1.45)
    out = blend(c, arms, k)
    out.move = c.move
    # The first and last moment are the quiet pose.
    return blend(base, out, smooth(t, 0, 0.12) - smooth(t, 1.4, 1.6))


CLIPS["JumpHappy"] = jump(0.27, True, 321)
CLIPS["Jump"] = jump(0.12, False, 331)

# ---------------------------------------------------------------- before and after
c = pose(3.6, shift=0.5, seed=341, chin=2)  # over here!
t = np.linspace(0, 1, len(c))
burst = 0.55 - 0.45 * np.cos(2 * np.pi * t)
swing = np.sin(2 * np.pi * 7 * t) * burst
turn(c, "spine_02", qaxis(FWD, np.radians(4)))
turn(c, "clavicle_r", qaxis(FWD, np.radians(14)))
at = on(c, "spine_03", (-0.30, -0.14, 0.60)) + np.stack([-0.085 * swing, 0 * t, -0.02 * np.abs(swing)], 1)
arm_ik(c, "r", at, (-0.9, 0.1, -0.4), hand_frame("r", (-0.05, -0.12, 1), (0, -1, 0)))
turn(c, "hand_r", qaxis(FWD, np.radians(13) * -swing))
fingers(c, "r", {f: (0, -2, 0) for f in FINGERS}, (-8, 0), {"index": 5, "pinky": -8})
CLIPS["Call"] = c

base, t = once(2.8, 351)  # a hand through the hair
c = base.copy()
k = smooth(t, 0.28, 0.68)
turn(c, "head", qaxis(LEFT, np.radians(9 - 12 * k)))
path = on(c, "head", (-0.095, -0.175, 0.10)) * (1 - k)[:, None] + on(c, "head", (-0.125, 0.035, 0.108)) * k[:, None]
path[:, 2] += 0.03 * np.sin(np.pi * k)
arm_ik(c, "r", path, (-0.9, -0.25, 0.1), hand_frame("r", (0.6, 0.7, 0.2), (0.35, 0.4, -1)))
fingers(c, "r", {f: (10, 14, 8) for f in FINGERS}, (0, 0))
CLIPS["Hair"] = blend(base, c, smooth(t, 0.03, 0.27) - smooth(t, 0.7, 0.97))

base, t = once(3.0, 361)  # the scarf sits right again
c = base.copy()
turn(c, "head", qaxis(LEFT, np.radians(7)))
turn(c, "head", qaxis(UP, np.radians(8 * np.sin(2 * np.pi * t))))
pull = np.sin(np.pi * 4 * t) ** 2
arm_ik(c, "r", on(c, "head", (-0.115, -0.15, -0.005)) + np.stack([-0.01 * pull, -0.03 * pull, -0.02 * pull], 1), (-0.75, -0.2, -0.75), hand_frame("r", (0.25, 0.25, 1), (0.9, 0.3, 0)))
arm_ik(c, "l", on(c, "spine_03", (0.10, -0.215, 0.16)) + np.stack([0 * pull, 0 * pull, -0.02 * pull], 1), (0.8, 0, -0.75), hand_frame("l", (-0.75, 0.1, 0.65), (0, 1, 0)))
fingers(c, "r", {"index": (25, 30, 20), "middle": (30, 34, 22), "ring": (36, 40, 25), "pinky": (42, 44, 28)}, (20, 20))
fingers(c, "l", {f: (26, 32, 20) for f in FINGERS}, (15, 15))
CLIPS["Scarf"] = blend(base, c, smooth(t, 0.03, 0.27) - smooth(t, 0.73, 0.97))

base, t = once(2.6, 371)  # laughing, bent forward, a hand on the belly
c = base.copy()
shake = np.sin(2 * np.pi * 4.6 * 2.6 * t)
bow = 0.8 + 0.2 * np.sin(2 * np.pi * 1.5 * t)
c.move[:, 1] += 0.05
for b, k in (("pelvis", 9), ("spine_01", 9), ("spine_02", 8), ("spine_03", 5)):
    turn(c, b, qaxis(LEFT, np.radians(k) * bow + np.radians(1.1) * shake))
turn(c, "head", qaxis(LEFT, np.radians(-14) + np.radians(2) * shake))
flat_feet(c)
arm_ik(c, "r", on(c, "spine_01", (-0.075, -0.225, 0.03)), (-0.9, 0.3, -0.4), hand_frame("r", (0.95, -0.15, 0.1), (0, 1, 0)))
fingers(c, "r", SOFT, (0, 0))
c.D[:, I["jaw"]] = qmul(qaxis(LEFT, np.radians(7 + 3 * shake)), c.D[:, I["head"]])
CLIPS["Laugh"] = blend(base, c, smooth(t, 0.0, 0.2) - smooth(t, 0.72, 1))

base, t = once(2.4, 381)  # laughing, head back, hands together
c = base.copy()
shake = np.sin(2 * np.pi * 4.2 * 2.4 * t)
clap = np.abs(np.sin(2 * np.pi * 1.6 * 2.4 * t / 2 * 1.0))
for b, k in (("spine_02", -5), ("spine_03", -4), ("neck_01", -5), ("head", -9)):
    turn(c, b, qaxis(LEFT, np.radians(k) + np.radians(0.9) * shake))
mid = on(c, "spine_03", (0, -0.30, 0.06))
for s, sign in (("l", 1), ("r", -1)):
    arm_ik(c, s, mid + np.stack([sign * (0.035 + 0.11 * clap), 0 * t, 0 * t], 1), (sign * 0.9, 0.2, -0.6), hand_frame(s, (-sign * 0.12, -0.75, 0.6), (-sign, 0, 0)))
    fingers(c, s, {f: (-2, -4, -2) for f in FINGERS}, (0, 0))
c.D[:, I["jaw"]] = qmul(qaxis(LEFT, np.radians(8 + 3 * shake)), c.D[:, I["head"]])
CLIPS["LaughBack"] = blend(base, c, smooth(t, 0.0, 0.2) - smooth(t, 0.74, 1))

c = pose(3, shift=0.5, seed=391)  # looking at a small screen in front, hands behind the back
for b, k in (("pelvis", 8), ("spine_01", 7), ("spine_02", 6), ("neck_01", 10), ("head", 7)):
    turn(c, b, qaxis(LEFT, np.radians(k)))
c.move[:, 1] += 0.055
flat_feet(c)
back = on(c, "pelvis", (0, 0.2, 0.08))
arm_ik(c, "r", back + [-0.1, 0, 0.02], (-0.9, 0.5, -0.2), hand_frame("r", (0.8, 0.1, -0.55), (0, -1, 0)))
arm_ik(c, "l", back + [0.09, 0.03, 0.0], (0.9, 0.5, -0.2), hand_frame("l", (-0.8, 0.1, -0.55), (0, -1, 0)))
CLIPS["Peek"] = c

c = pose(3, shift=-0.3, seed=401, look=0.6)  # holds a phone up with both hands and looks at it
mid = on(c, "head", (0, -0.40, -0.035)) + drift(c, 402, 0.003)
for s, sign in (("l", 1), ("r", -1)):
    arm_ik(c, s, mid + [sign * 0.108, 0.055, -0.035], (sign * 0.7, 0, -0.9), hand_frame(s, (-sign * 0.25, -0.62, 0.75), (-sign * 1, 0.1, 0)))
    fingers(c, s, {f: (34, 40, 24) for f in FINGERS}, (0, 10))
tap = smooth(np.linspace(0, 1, len(c)), 0.80, 0.84) - smooth(np.linspace(0, 1, len(c)), 0.86, 0.92)
b = I["thumb_03_r"]
c.D[:, b] = qmul(qaxis(qrot(c.D[:, I["hand_r"]], palm(REF, "r")[:, 1]), -np.radians(14) * tap), c.D[:, b])
CLIPS["Shoot"] = c

base, t = once(2.6, 421)  # a hand on the heart, a small bow
c = base.copy()
nod = smooth(t, 0.25, 0.45) - smooth(t, 0.6, 0.82)
for b, k in (("spine_01", 4), ("spine_02", 4), ("neck_01", 7), ("head", 7)):
    turn(c, b, qaxis(LEFT, np.radians(k) * nod))
flat_feet(c)
arm_ik(c, "r", on(c, "spine_03", (-0.01, -0.212, 0.13)), (-0.85, 0.1, -0.6), hand_frame("r", (0.9, -0.1, 0.35), (0, 1, 0)))
fingers(c, "r", {f: (4, 6, 4) for f in FINGERS}, (-5, 0))
CLIPS["Thanks"] = blend(base, c, smooth(t, 0.03, 0.25) - smooth(t, 0.75, 0.98))

# Who only breathes needs few pictures a second; laughing and jumping need all of them.
for k, c in CLIPS.items():
    if c.loop and k != "Call":
        CLIPS[k] = thin(c, 8)
for k in ("Laugh", "LaughBack"):
    CLIPS[k] = thin(CLIPS[k], 15)
finish("photo", CLIPS, slow={"Call", "Hair", "Scarf", "Thanks"})
compact(pathlib.Path(__file__).resolve().parent.parent / "public/world/people/acts-photo.glb")
