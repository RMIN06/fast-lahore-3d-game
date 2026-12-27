"""Builds public/world/people/clips.glb: every motion clip for the shared 59-bone people skeleton.

    blender -b --factory-startup -P art/people_clips.py [-- preview.png Clip,Clip:side]

Walk, run, sit, talk and jump are retargeted from Quaternius UAL1 (CC0). Idle variants, phone, turn,
kick and swing are written here (own work). All rest rotations are identity, so one file fits all people.
The tools are in clip_kit.py; new movements for special moments go into packs of their own (docs/ACTS.md).
"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clip_kit import *

REST.write_text(json.dumps({"bones": NAMES, "heads": REF.tolist()}, separators=(",", ":")))
CLIPS = {}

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

# UAL's jog is a 6 m/s sprint with huge steps: arms and chest come from it, calmer. The legs are planned (run_legs), so
# that they stand, push off and swing as at that speed, without the crouch and the bounce of a slowed-down sprint.
RUNS = {  # m/s, seconds for two steps, how much arms and chest move, the legs
    "Jog": (2.8, 0.74, 0.55, 0.3, dict(duty=0.318, front=0.17, lift=54, thigh=32, knee=90, knee_on=13, knee_off=12, soft=0.8)),
    "Run": (4.8, 2 / 3, 0.65, 0.35, dict(duty=0.25, front=0.24, lift=66, thigh=43, knee=104, knee_on=15, knee_off=14, soft=0.85)),
    "Sprint": (6.5, 0.62, 0.75, 0.42, dict(duty=0.21, front=0.262, lift=66, thigh=53, knee=116, knee_on=16, knee_off=15, soft=0.9)),
}
for name, (pace, cycle, arms, lean, legs) in RUNS.items():
    jog = take("Jog_Fwd_Loop")
    relax_hands(jog, 0.35)
    calm(jog, arms, [f"{b}_{s}" for b in ("upperarm", "lowerarm", "hand") for s in "lr"])
    for b in TRUNK:  # less forward lean
        jog.D[:, I[b]] = qslerp(np.tile([1.0, 0, 0, 0], (len(jog), 1)), jog.D[:, I[b]], lean + 0.25 * (b[0] in "nhjel"))
    left_first(jog)
    jog = retime(jog, cycle, 60, 0.05)
    speed[name] = run_legs(jog, pace, **legs)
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
# finger_pose counts away from the palm: nearly straight fingers lie against the back of the phone.
finger_pose(phone, "r", (12, 6, 2), (18, 25, 0))
tap = np.clip(np.sin(np.linspace(0, 2 * np.pi * 9, n)), 0, 1) * np.radians(6)
for j in (2, 3):
    b = I[f"thumb_0{j}_r"]
    phone.D[:, b] = qmul(qaxis(qrot(phone.D[:, I["hand_r"]], palm(REF, "r")[:, 1]), -tap), phone.D[:, b])
CLIPS["Phone"] = phone

for name, clip, hands in (("SitIdle", "Sitting_Idle_Loop", 0.6), ("SitTalk", "Sitting_Talking_Loop", 0.3)):
    CLIPS[name] = sitting(clip, hands)
talk(CLIPS["SitTalk"], 7)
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
report(CLIPS, speed)
if len(ARGS) > 1:
    for view in {k.partition(":")[2] for k in ARGS[1].split(",")}:
        names = [k.split(":")[0] for k in ARGS[1].split(",") if k.partition(":")[2] == view]
        sheet(pathlib.Path(ARGS[0]).with_stem(pathlib.Path(ARGS[0]).stem + (f"-{view}" if view else "")), [CLIPS[k] for k in names], 6, view or "turn")
write_clips(OUT / "clips.glb", CLIPS, {"Idle", "IdleShift", "IdleLook", "Talk", "Phone", "SitIdle", "SitTalk"}, speed)
