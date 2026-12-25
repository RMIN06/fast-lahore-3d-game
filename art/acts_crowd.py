"""Builds public/world/people/acts-crowd.glb: people who watch a game (docs/ACTS.md).

    blender -b --factory-startup -P art/acts_crowd.py [-- sheet.png [Applaud,Cheer] [frames]]

Own work on the shared skeleton. Everything is measured from the breast bone or the head of the pose, so the same
movement fits somebody who stands and somebody who sits.
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clip_kit import *

CLIPS = {}
kit_pose = finger_pose


def fingers(c, side, curls, thumb=(0, 0, 0), k=1.0):
    """The kit counts away from the palm; here positive numbers close the hand."""
    kit_pose(c, side, [-a for a in curls], (-thumb[0], thumb[1], 0), k)


def close(c, k=0.85):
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


def pitch(c, amounts, k):
    """Bend forward: degrees per bone, times k (one number per frame)."""
    for bone, deg in amounts.items():
        turn(c, bone, qaxis(LEFT, np.radians(deg) * k))


def smile(c, k):
    for s in "lr":
        turn(c, f"lid_{s}", qaxis(LEFT, np.radians(6) * k))


def bump(t, a, b, c, d):
    """0, rises from a to b, stays, falls from c to d."""
    return smooth(t, a, b) - smooth(t, c, d)


def lead(c, side, at, fingers_to, facing, elbow, k=1.0):
    """The palm of this side goes to `at` (one point per frame) as far as k (0..1) says."""
    rest = c.copy()
    F = hand_frame(side, fingers_to, facing)
    f, p = F[:, 0], F[:, 2] * (-1 if side == "r" else 1)
    made = c.copy()
    arm_ik(made, side, at - f * 0.095 - p * 0.022, elbow, F)
    c.D[:] = blend(rest, made, k).D


def bone(c, name):
    return c.joints()[:, I[name]]


def base(posture, seconds, seed):
    if posture == "stand":
        return stand(seconds, lambda t: 0.25 * np.sin(2 * np.pi * t), seed=seed, look=2)
    return sitting(seconds=seconds)


def once(posture, seconds, seed):
    """Begins and ends in the quiet pose."""
    c = base(posture, seconds, seed)
    c.loop = False
    return c, np.linspace(0, 1, len(c))


def side(s):
    """+1 on the left, -1 on the right: Blender's x."""
    return 1 if s == "l" else -1


# ---------------------------------------------------------------- watching

for name, posture, claps, seconds, high in (("Applaud", "stand", 8, 2.4, 0.07), ("SitApplaud", "sit", 10, 3.33, 0.05)):
    c = base(posture, seconds, 31)
    t = np.linspace(0, 1, len(c))
    # Quick together, a little slower apart; the left hand is the quiet one.
    beat = 0.5 - 0.5 * np.cos(2 * np.pi * claps * t)
    open_ = beat ** 0.8
    chest = bone(c, "spine_03")
    smile(c, np.ones(len(c)))
    for s, share in (("r", 0.15), ("l", 0.055)):
        at = chest + np.array([0.0, -0.33, high])
        at[:, 0] += side(s) * (0.012 + share * open_)
        at[:, 2] += 0.03 * open_ * (1 if s == "r" else -0.3)
        lead(c, s, at, (side(s) * -0.12, -0.62, 0.75) if s == "r" else (-0.1, -0.8, 0.55), (-side(s), 0, 0), (side(s) * 0.75, 0.25, -0.75))
        fingers(c, s, (7, 9, 7), (6, 4, 0))
    CLIPS[name] = c

for name, posture, seconds in (("Cheer", "stand", 2.6), ("SitCheer", "sit", 2.4)):
    c, t = once(posture, seconds, 37)
    k = bump(t, 0.03, 0.17, 0.72, 0.97)
    shake = np.sin(2 * np.pi * 3.1 * seconds * t) * bump(t, 0.12, 0.2, 0.62, 0.75)
    pitch(c, {"spine_01": -2, "spine_02": -3, "spine_03": -4, "neck_01": -4, "head": -6}, k)
    smile(c, k)
    turn(c, "jaw", qaxis(LEFT, np.radians(11) * bump(t, 0.05, 0.15, 0.5, 0.7)))
    head = bone(c, "head")
    for s in "rl":
        at = head + np.array([side(s) * 0.31, -0.13, 0.3])
        at[:, 2] += 0.05 * shake * (1 if s == "r" else 0.8)
        at[:, 1] -= 0.03 * shake
        lead(c, s, at, (side(s) * 0.12, -0.05, 1), (side(s) * -0.35, -0.9, 0), (side(s) * 0.9, -0.1, -0.5), k)
        fingers(c, s, (68, 82, 52), (30, 28, 0), k)
    CLIPS[name] = c

for name, posture, seconds in (("OhNo", "stand", 3.0), ("SitOhNo", "sit", 3.0)):
    c, t = once(posture, seconds, 41)
    k = bump(t, 0.05, 0.22, 0.68, 0.94)
    pitch(c, {"spine_01": 3, "spine_02": 3, "neck_01": 5, "head": 9}, bump(t, 0.2, 0.42, 0.7, 0.95))
    pitch(c, {"spine_03": -3, "neck_01": -5, "head": -7}, bump(t, 0.02, 0.14, 0.2, 0.42))
    turn(c, "head", qaxis(UP, np.radians(7) * np.sin(2 * np.pi * 2.2 * t) * bump(t, 0.35, 0.45, 0.62, 0.75)))
    head, q = bone(c, "head"), c.D[:, I["head"]]
    for s in "rl":
        at = head + qrot(q, np.array([side(s) * 0.08, 0.0, 0.172]))
        lead(c, s, at, (side(s) * -0.75, 0.35, 0.3), (side(s) * -0.35, 0.05, -0.9), (side(s) * 1, -0.15, 0.1), k)
        fingers(c, s, (16, 18, 12), (8, 6, 0), k)
    CLIPS[name] = c

for clip in CLIPS.values():
    close(clip)

finish("crowd", CLIPS)
