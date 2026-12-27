"""The cast: invented adults only. Sliders, clothes and colours; no one here is modelled on a real person.

tall: standing height in metres, shoes included. arms: degrees closer to the body than in the clips. skin: target average face colour (sRGB). top: default outfit colour (the game can change it).
shoes: only the plain leather pairs 01, 03 and 04. The trainers 05 and 06 of the MakeHuman set carry the marks of real brands and 02 looks like one too: never use them. shoe_colour: the leather dyed in another colour.
Targets are MakeHuman slider files; "*" means both the left and the right one.
"""
SOUTH_ASIAN = dict(asian=0.24, caucasian=0.62, african=0.14)


def man(**k):
    return {**dict(gender=1.0, age=0.49, muscle=0.5, weight=0.48, proportions=0.62, height=0.55, race=SOUTH_ASIAN), **k}


def woman(**k):
    return {**dict(gender=0.0, age=0.48, muscle=0.42, weight=0.48, proportions=0.6, height=0.52, cupsize=0.38, firmness=0.6, race=SOUTH_ASIAN), **k}


# A friendly face at rest, on top of everybody's own features: inner brows eased up, corners of the mouth a little lifted.
UNIT = "expression/units/caucasian/"
RELAXED = {UNIT + "mouth-corner-puller": 0.38, UNIT + "eyebrows-left-inner-up": 0.7, UNIT + "eyebrows-right-inner-up": 0.7,
           UNIT + "eyebrows-left-up": 0.25, UNIT + "eyebrows-right-up": 0.25, UNIT + "eye-left-slit": 0.12, UNIT + "eye-right-slit": 0.12}

PEOPLE = {
    # Shirt and jeans, short hair.
    "student_m1": dict(arms=5, tall=1.76,
        macro=man(weight=0.47, muscle=0.54), skin="#bd8a66", texture="young_caucasian_male2", hair="short02", volume=0.6, brows="eyebrow002", stubble=0.35,
        targets={"nose/nose-hump-incr": 0.35, "nose/nose-scale-vert-incr": 0.25, "chin/chin-width-incr": 0.3, "head/head-oval": 0.35, "eyes/*-eye-scale-incr": 0.15, "mouth/mouth-lowerlip-volume-incr": 0.25},
        suit="male_casualsuit03", wear="shirt", top="#3a6ea5", bottom="jeans", shoes="shoes01", shoe_colour="#9a7650", tint=["#3a6ea5", "#8a3b34", "#4d6b57", "#c9c4b8", "#2f3a4d"]),
    # Hoodie, glasses, short beard, backpack.
    "student_m2": dict(arms=1, tall=1.71,
        macro=man(weight=0.56, muscle=0.44, height=0.5), skin="#a9764f", texture="young_caucasian_male", hair="short01", brows="eyebrow003", beard=0.8, glasses=True,
        targets={"nose/nose-width2-incr": 0.35, "head/head-round": 0.45, "cheek/*-cheek-volume-incr": 0.35, "eyes/*-eye-scale-decr": 0.1, "forehead/forehead-scale-vert-incr": 0.2, "chin/chin-prominent-decr": 0.2},
        suit="male_casualsuit02", wear="hoodie", top="#5b5f66", bottom="dark jeans", shoes="shoes01", shoe_colour="#33363d", backpack="#23272e", tint=["#5b5f66", "#2f4a3c", "#5a2b30", "#33415c", "#8c7a5e"]),
    # Shalwar kameez, prayer cap, full short beard.
    "student_m3": dict(arms=2, tall=1.8,
        macro=man(weight=0.43, height=0.6, muscle=0.46), skin="#c69473", texture="young_asian_male", hair="short01", brows="eyebrow001", beard=1.0, cap="topi",
        targets={"nose/nose-greek-incr": 0.4, "nose/nose-scale-horiz-decr": 0.2, "head/head-rectangular": 0.4, "cheek/*-cheek-bones-incr": 0.3, "eyes/*-eye-corner2-down": 0.25, "mouth/mouth-scale-horiz-incr": 0.2},
        suit="male_casualsuit03", wear="kameez", length=-0.01, flare=0.13, fold=0.013, ease=0.036, top="#d9d4c7", bottom="shalwar", shoes="shoes01", tint=["#d9d4c7", "#b9c7d1", "#7d8a78", "#3b4252", "#a08a6c"]),
    # T-shirt, tied hair, moustache-and-chin stubble, backpack.
    "student_m4": dict(arms=5, tall=1.78,
        macro=man(weight=0.42, muscle=0.6, height=0.62), skin="#8f5f3f", texture="young_caucasian_male2", hair="short04", bun=True, brows="eyebrow004", stubble=0.75,
        targets={"nose/nose-width3-incr": 0.4, "mouth/mouth-upperlip-volume-incr": 0.35, "mouth/mouth-lowerlip-volume-incr": 0.35, "head/head-diamond": 0.3, "chin/chin-triangle": 0.35, "eyes/*-eye-trans-out": 0.15},
        suit="male_casualsuit06", wear="tee", top="#a5473a", bottom="black jeans", shoes="shoes01", shoe_colour="#66635a", backpack="#3a4a3a", tint=["#a5473a", "#e4e0d6", "#2f4f6b", "#6b7a4a", "#2d2f33"]),
    # Heavier, friendly: big belly, loose kameez, short beard.
    "student_m5": dict(arms=-6, tall=1.74,
        macro=man(weight=0.9, muscle=0.44, height=0.53, proportions=0.45, age=0.5), skin="#b5805a", texture="young_caucasian_male", hair="short02", volume=0.6, brows="eyebrow002", beard=0.95,
        targets={"stomach/stomach-pregnant-incr": 0.45, "stomach/stomach-tone-decr": 0.5, "head/head-round": 0.5, "head/head-fat-incr": 0.25, "cheek/*-cheek-volume-incr": 0.5, "neck/neck-double-incr": 0.35, "legs/*-upperleg-fat-decr": 0.7,
                 "nose/nose-width2-incr": 0.3, "nose/nose-scale-vert-incr": 0.15, "eyes/*-eye-scale-incr": 0.1, "mouth/mouth-scale-horiz-incr": 0.25, "mouth/mouth-lowerlip-volume-incr": 0.2},
        suit="male_casualsuit03", wear="kameez", length=-0.03, flare=0.10, fold=0.010, ease=0.026, top="#5f7f8c", bottom="shalwar", shoes="shoes04", tint=["#5f7f8c", "#d9d4c7", "#6b5a48", "#46603f", "#3b4252"]),
    # Every woman: head covered, long loose kameez, wide shalwar (the owner's rule). No hair is built at all, and no bag:
    # it would lie on the scarf. All scarves are baked in the same colour; the game dyes them (src/realism/people-covered.ts).
    # Shalwar kameez with a hijab wrapped close.
    "student_f1": dict(arms=2, tall=1.64,
        macro=woman(weight=0.46), skin="#c89a78", texture="young_caucasian_female2", hair=None, brows="eyebrow010", hijab="#d9cbb8", wrap=dict(long=0.3, back=0.2),
        targets={"nose/nose-scale-horiz-decr": 0.25, "head/head-oval": 0.4, "eyes/*-eye-scale-incr": 0.3, "mouth/mouth-upperlip-volume-incr": 0.2, "chin/chin-width-decr": 0.2},
        suit="male_casualsuit02", wear="kameez", length=-0.11, flare=0.18, fold=0.013, ease=0.026, deep=0.042, sleeves=0.016, straight=True, top="#2f7d5b", bottom="shalwar", shoes="shoes01", shoe_colour="#6b343b", tint=["#2f7d5b", "#a34d62", "#4b5f8a", "#c08a3e", "#d8d2c4"]),
    # Shalwar kameez with a wide dupatta over head, shoulders and chest.
    "student_f2": dict(arms=1, tall=1.6,
        macro=woman(weight=0.5, height=0.48), skin="#b98760", texture="young_caucasian_female", hair=None, brows="eyebrow006", hijab="#d9cbb8", wrap=dict(long=1.0, back=0.3),
        targets={"nose/nose-hump-incr": 0.2, "head/head-round": 0.3, "cheek/*-cheek-volume-incr": 0.25, "eyes/*-eye-height2-incr": 0.25, "mouth/mouth-lowerlip-volume-incr": 0.3},
        suit="male_casualsuit02", wear="kameez", length=-0.09, flare=0.17, fold=0.013, ease=0.032, sleeves=0.016, straight=True, top="#6b4fa0", bottom="shalwar", shoes="shoes04", tint=["#6b4fa0", "#b0506a", "#2c7a80", "#c77b3b", "#5b7f4d"]),
    # Shalwar kameez with a hijab that is longer at the back.
    "student_f3": dict(arms=2, tall=1.69,
        macro=woman(weight=0.42, height=0.6, muscle=0.5), skin="#9c6a47", texture="young_caucasian_female2", hair=None, brows="eyebrow005", hijab="#d9cbb8", wrap=dict(long=0.5, back=1.0),
        targets={"nose/nose-point-up": 0.2, "head/head-triangular": 0.25, "cheek/*-cheek-bones-incr": 0.35, "eyes/*-eye-corner2-up": 0.25, "mouth/mouth-scale-horiz-incr": 0.2, "chin/chin-height-incr": 0.2},
        suit="male_casualsuit03", wear="kameez", length=-0.11, flare=0.18, fold=0.013, ease=0.027, sleeves=0.016, straight=True, top="#a5473a", bottom="shalwar", shoes="shoes01", shoe_colour="#c4b8a2", tint=["#a5473a", "#3f6f8f", "#d9d4c7", "#53684a", "#8a5a83"]),
    # Long loose kameez with a hijab, glasses.
    "student_f4": dict(arms=0, tall=1.63,
        macro=woman(weight=0.52, height=0.5), skin="#c4926d", texture="young_asian_female", hair=None, brows="eyebrow011", glasses=True, hijab="#d9cbb8",
        targets={"nose/nose-width2-incr": 0.2, "head/head-oval": 0.3, "cheek/*-cheek-volume-incr": 0.35, "eyes/*-eye-scale-incr": 0.2, "mouth/mouth-cupidsbow-incr": 0.3},
        suit="male_casualsuit02", wear="kameez", length=-0.12, flare=0.18, fold=0.013, ease=0.027, deep=0.042, sleeves=0.016, straight=True, top="#2d2f33", bottom="shalwar", shoes="shoes04", tint=["#3a3d44", "#2e4a63", "#6a4a55", "#4f5d4a", "#7a6a58"]),
    # Teacher: plain suit, greying hair, moustache, glasses.
    "teacher": dict(arms=1, tall=1.73,
        macro=man(age=0.68, weight=0.6, muscle=0.44, height=0.52), skin="#b07c58", texture="middleage_caucasian_male", hair="short02", volume=0.5, hair_colour=(0.060, 0.056, 0.053), brows="eyebrow003", moustache=1.0, stubble=0.25, glasses=True,
        targets={"nose/nose-hump-incr": 0.4, "nose/nose-width1-incr": 0.3, "neck/neck-double-incr": 0.3, "head/head-square": 0.3, "forehead/forehead-scale-vert-incr": 0.3},
        suit="male_elegantsuit01", wear="suit", top="#3b4048", shoes="shoes03", tint=["#3b4048", "#5a4c3e", "#2f3b52", "#6a6d70"]),
    # Guard: plain tucked shirt, dark trousers, cap. No badges.
    "guard": dict(arms=2, tall=1.83,
        macro=man(age=0.6, weight=0.56, muscle=0.6, height=0.62), skin="#96653f", texture="middleage_caucasian_male", hair="short04", brows="eyebrow002", moustache=1.0, stubble=0.45, cap="peak", cap_colour="#1f2a40",
        targets={"nose/nose-scale-vert-incr": 0.3, "nose/nose-width3-incr": 0.3, "head/head-rectangular": 0.45, "chin/chin-width-incr": 0.4, "cheek/*-cheek-bones-incr": 0.2},
        suit="male_casualsuit01", wear="uniform", top="#7d93b0", trousers="#222b3d", shoes="shoes03", tint=["#7d93b0"]),
    # Cafe worker: navy shirt, cap and apron, no lettering.
    "cafe": dict(arms=4, tall=1.69,
        macro=man(age=0.52, weight=0.52, height=0.48), skin="#a8744c", texture="young_caucasian_male", hair="short01", brows="eyebrow001", stubble=0.55, cap="peak", cap_colour="#1f2a44", apron="#1c263e",
        targets={"nose/nose-point-down": 0.25, "head/head-round": 0.25, "chin/chin-prominent-incr": 0.2, "eyes/*-eye-scale-decr": 0.12, "mouth/mouth-scale-horiz-decr": 0.15},
        suit="male_casualsuit06", wear="tee", top="#1f2a44", bottom="black jeans", shoes="shoes04", tint=["#1f2a44"]),
    # Gardener: worn shalwar kameez, white beard, topi, cloth on the shoulder.
    "gardener": dict(arms=2, tall=1.66,
        macro=man(age=0.78, weight=0.4, muscle=0.45, height=0.46), skin="#85573a", texture="old_caucasian_male", hair="short04", hair_colour=(0.42, 0.41, 0.39), beard=1.0, beard_colour=(0.42, 0.41, 0.39), brows="eyebrow003", cap="topi",
        targets={"nose/nose-hump-incr": 0.45, "nose/nose-width2-incr": 0.3, "cheek/*-cheek-inner-decr": 0.4, "cheek/*-cheek-bones-incr": 0.35, "head/head-oval": 0.3},
        suit="male_casualsuit03", wear="kameez", length=-0.01, flare=0.15, fold=0.015, ease=0.044, worn=True, top="#8b7a5e", bottom="shalwar", dupatta="side", scarf="#7c3b32", shoes="shoes01", tint=["#8b7a5e", "#6f7a66"]),
}
