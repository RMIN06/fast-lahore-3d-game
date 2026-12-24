"""Example of an act pack, used by the tests only: nothing of it ships. Copy it to begin art/acts_<pack>.py.

    blender -b --factory-startup -P art/acts_example.py [-- sheet.png [Wave,Shake] [frames]]
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clip_kit import *

CLIPS = {}


def once(base):
    base.loop = False
    return base, np.linspace(0, 1, len(base))


# A one-shot begins and ends in the quiet pose it is laid over.
base, t = once(stand(2.6, lambda t: 0.4 * np.sin(np.pi * t), seed=101, look=2))
up = base.copy()
shoulder = up.joints()[:, I["upperarm_r"]]
side = 0.07 * np.sin(2 * np.pi * 1.7 * 2.6 * t)
wrist = shoulder + np.stack([-0.17 + side, np.full(len(t), -0.22), np.full(len(t), 0.13)], 1)
arm_ik(up, "r", wrist, (-0.7, 0.2, -0.7), hand_frame("r", (0.0, -0.1, 1), (0, -1, 0)))
finger_pose(up, "r", (6, 8, 5), (5, 10, 0))
CLIPS["Wave"] = blend(base, up, smooth(t, 0.02, 0.24) - smooth(t, 0.76, 0.98))

# Two people face each other, hips APART metres from each other: their right hands meet halfway.
APART = 0.95
base, t = once(stand(2.4, lambda t: 0.3 * np.sin(np.pi * t), seed=111, look=1))
give = base.copy()
turn(give, "spine_02", qaxis(LEFT, np.radians(4)))
shake = 0.022 * np.sin(2 * np.pi * 2.5 * 2.4 * t) * (smooth(t, 0.3, 0.38) - smooth(t, 0.62, 0.72))
wrist = np.stack([np.full(len(t), -0.02), np.full(len(t), -APART / 2 + 0.09), 1.0 + shake], 1)
arm_ik(give, "r", wrist, (-0.5, 0.5, -0.8), hand_frame("r", (0.05, -1, 0.05), (1, 0, 0)))
finger_pose(give, "r", (22, 26, 16), (10, 20, 0))
CLIPS["Shake"] = blend(base, give, smooth(t, 0.05, 0.3) - smooth(t, 0.7, 0.95))

# Sitting with a glass in the right hand: a loop.
sip = sitting(seconds=5)
rest = sip.joints()[:, I["spine_03"]]
arm_ik(sip, "r", rest + np.array([-0.16, -0.36, -0.16]), (-0.6, 0.4, -0.7), hand_frame("r", (0.35, -1, 0.1), (1, 0.35, 0)))
finger_pose(sip, "r", (38, 42, 25), (20, 28, 0))
CLIPS["SitGlass"] = sip

finish("example", CLIPS, slow={"SitGlass"}, pairs={"Shake": ("Shake", APART)}, path=REPO / "tests/fixtures/acts-example.glb")
