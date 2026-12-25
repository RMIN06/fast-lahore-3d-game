"""Where people sit, pray and order outdoors: the benches, cafe chairs, prayer mats and counters that the outdoor parts really draw.
Plain Python, no Blender. Reads the same data/details files as cafe.py, courtyard.py, north.py and south.py and
repeats their placement maths, so a seat is exactly where its chair is drawn. Run after changing any of them (and after build:outdoor):
  python art/seats.py      -> data/details/seats.json (read by src/systems/fixtures.ts)
src/systems/fixtures.test.ts fails when this file is out of date."""
import json, math, pathlib, random

ROOT = pathlib.Path(__file__).resolve().parent.parent
load = lambda p: json.loads((ROOT / p).read_text(encoding="utf-8"))
part = lambda name: load(f"data/details/{name}.json")
AREAS = {a["id"]: a for a in load("data/campus.json")["areas"] if a.get("polygon")}
spots = []


def middle(p):
    return sum(x for x, _ in p) / len(p), sum(z for _, z in p) / len(p)


def distance(x, z, poly):
    """Metres from a point to a polygon, 0 inside."""
    inside, best = False, 1e9
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            inside = not inside
        dx, dz = bx - ax, bz - az
        t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
        best = min(best, math.hypot(x - ax - t * dx, z - az - t * dz))
    return 0 if inside else best


def spot(kind, x, z, y, turn, ahead=0.0, area=None, top=None):
    """`turn` is the Blender z turn of a model whose front is its local -y; `ahead` moves towards that front; `top` is the seat above y."""
    x, z = x + math.sin(turn) * ahead, z + math.cos(turn) * ahead
    if area is None:
        area = min((a for a, d in AREAS.items() if d["kind"] in ("lawn", "cafe", "court", "ground", "parking")), key=lambda a: distance(x, z, AREAS[a]["polygon"]))
    yaw = math.remainder(turn + math.pi, math.tau)  # three.js: 0 looks along -z
    spots.append({"kind": kind, "area": area, "x": round(x, 3), "y": y, "z": round(z, 3), "yaw": round(yaw, 4), **({"top": top} if top else {})})


class Frame:
    """Same as Site in cbd.py: metres (a, b) along a turned axis."""

    def __init__(self, spec):
        n = math.hypot(*spec["axis"])
        self.o, self.u = spec["origin"], [c / n for c in spec["axis"]]
        self.r = math.atan2(-self.u[1], self.u[0])

    def p(self, a, b):
        (ux, uz), (ox, oz) = self.u, self.o
        return ox + ux * a - uz * b, oz + uz * a + ux * b


# Middle of the seat boards in front of the bench origin (Site.bench in cbd.py, bench in kit.py).
SEAT_SITE, SEAT_KIT = 0.17, 0.19
# Height of the seat above the foot of the model; src/realism/people-seat.test.ts measures them in the finished files.
TOP_SITE, TOP_KIT, TOP_CHAIR, TOP_STONE, TOP_LOG = 0.441, 0.452, 0.455, 0.475, 0.489

# ---------------------------------------------------------------- open cafe
D = part("cafe")
S, GY = Frame(D["frame"]), D["levels"]["ground"]
for w in D["wings"]:
    turn, bay = math.radians(w["turn"]), w["length"] / len(w["bays"])
    for i, b in enumerate(w["bays"]):
        if b["kind"] == "counter":
            c = (i + 0.5) * bay  # along the wall; Blender (x, y) -> (a, -b)
            spot("counter", *S.p(w["origin"][0] + c * math.cos(turn), w["origin"][1] - c * math.sin(turn)), GY, S.r + turn, 0.13, "new-cafe")
for k, (a, b, yaw) in enumerate(D["tables"]):
    r = random.Random(k)  # the same draws, in the same order, as table() in cafe.py
    for i in range(4):
        t = yaw + math.pi / 2 * i + r.uniform(-0.25, 0.25)
        dx, dy, j = r.uniform(-0.06, 0.06), r.uniform(0.62, 0.86), r.uniform(-0.3, 0.3)
        spot("seat", *S.p(a + dx * math.cos(t) - dy * math.sin(t), b - (dx * math.sin(t) + dy * math.cos(t))), GY, S.r + t + j, 0, "new-cafe", TOP_CHAIR)
for b in D["benches"]:
    spot("bench", *S.p(*b["at"]), GY, S.r + math.radians(b["yaw"]), SEAT_SITE, top=TOP_SITE)

# ---------------------------------------------------------------- fountain court
D = part("courtyard")
S = Frame(D["frame"])
DEEP = D["low"]["depth"]  # benches and mats all stand in the lower garden
assert all(distance(*p, D["low"]["outline"]) == 0 for p in [b["at"] for b in D["benches"]] + [D["stoneBench"][:2], D["prayerPlace"]["strip"]["at"]])
for b in D["benches"]:
    spot("bench", *S.p(*b["at"]), round(b.get("base", 0.03) - DEEP, 3), S.r + b["yaw"], SEAT_SITE, top=TOP_SITE)
a, b, _ = D["stoneBench"]
spot("bench", *S.p(a, b), round(0.05 - DEEP, 3), S.r + math.copysign(math.pi / 2, -a), top=TOP_STONE)  # no back: look at the fountain
# One place per niche of the long mats under the big tree; the head of a mat is its local +y.
# The place is near its foot end, like that of mat_prayer in furniture.py.
P = D["prayerPlace"]
R, turn = P["strip"], -math.radians(P["strip"]["faces"])
cx, cz = S.p(*R["at"])
for q in P["mats"]:
    for i in range(q["places"]):
        x, y = q["from"] + (i + 0.5) * P["place"], R["size"][1] / 2 - 0.12 - P["matDepth"] / 2
        spot("prayer", cx + x * math.cos(turn) - y * math.sin(turn), cz - x * math.sin(turn) - y * math.cos(turn), round(D["levels"]["apron"] - DEEP, 3), turn + math.pi, -0.34, "prayer-tree")

# ---------------------------------------------------------------- north garden
D = part("north")
F, FR = D["furniture"], D["frame"]
G = lambda u, v: (FR["origin"][0] + u * FR["u"][0] + v * FR["v"][0], FR["origin"][1] + u * FR["u"][1] + v * FR["v"][1])
across = math.atan2(-FR["u"][1], FR["u"][0])
for u, v, turn in [*F["benches"], *D["shortcut"]["benches"]]:
    spot("bench", *G(u, v), 0.17, across + math.radians(turn), SEAT_KIT, top=TOP_KIT)
road = AREAS["highway"]["polygon"]
EDGE = {"west": road[:8], "east": road[8:][::-1]}  # as in north.py


def road_edge(side, z):
    for (ax, az), (bx, bz) in zip(EDGE[side], EDGE[side][1:]):
        if z <= bz:
            break
    return ax + (bx - ax) * (z - az) / (bz - az), z


for e in D["walkways"]["benches"]:
    (ax, az), (bx, bz), (x, z) = road_edge(e["side"], e["z"] - 2.5), road_edge(e["side"], e["z"] + 2.5), road_edge(e["side"], e["z"])
    s = (1 if e["side"] == "west" else -1) / math.dist((ax, az), (bx, bz))
    nx, nz = -(bz - az) * s, (bx - ax) * s
    spot("bench", x + nx * e["out"], z + nz * e["out"], 0.17, math.atan2(nx, nz) + math.pi, SEAT_KIT, top=TOP_KIT)
u, v, turn = F["stone_bench"]
spot("bench", *G(u, v), 0.17, across + math.radians(turn) + math.pi, top=TOP_LOG)
# Fresh Friez: drawn a little along the wall from its place in campus.json.
sx, sz = D["outside"]["kiosk_shift"]
K = [(x + sx, z + sz) for x, z in AREAS["fresh-friez"]["polygon"]]
(ax, az), (bx, bz) = K[0], K[1]
turn = math.atan2(-(az - bz), ax - bx)
w, d, (cx, cz) = math.dist(K[0], K[1]), math.dist(K[2], K[1]), middle(K)
spot("counter", cx - w * 0.12 * math.cos(turn), cz + w * 0.12 * math.sin(turn), 0.0, turn, d / 2 + 0.2, "fresh-friez")

# ---------------------------------------------------------------- south: shops and pitch-side benches
D = part("south")
FR = D["frame"]
n = math.hypot(*FR["u"])
ux, uz = FR["u"][0] / n, FR["u"][1] / n
along = math.atan2(-uz, ux)
for e in D["furniture"]["benches"]:
    x, z = e["campus"] if "campus" in e else (FR["origin"][0] + ux * e["uv"][0] - uz * e["uv"][1], FR["origin"][1] + uz * e["uv"][0] + ux * e["uv"][1])
    spot("bench", x, z, 0.17, along + math.radians(e["yaw"]), SEAT_KIT, top=TOP_KIT)
# Shops with a shutter: the first two corners of the footprint are the front, local +y looks at the customer.
for e in D["shops"]["list"]:
    P = AREAS[e["area"]]["polygon"]
    (ax, az), (bx, bz) = P[0], P[1]
    spot("counter", *middle(P), D["shops"]["floor"], math.atan2(-(bz - az), bx - ax) + math.pi, math.dist(P[1], P[2]) / 2 - D["shops"]["counter"] + 0.02, e["area"])

# ---------------------------------------------------------------- low brick building by the Gate-3 road
D = part("extras")["building"]
(ox, oz), (ux, uz), (a, b) = D["at"], D["along"], D["bench"]
spot("bench", ox + a * ux + b * uz, oz + a * uz - b * ux, D["apron"]["y"], math.atan2(-uz, ux), 0.165, top=TOP_SITE)

# A bench with a hedge or wall where the knees go is only for looking at.
OUT = part("outdoor")
THINGS = OUT["solids"] + [[x, z, 0, 2 * r, 2 * r, 1, 0] for x, z, r in OUT["trunks"]]


def cramped(s, ahead=0.6, body=0.3, along=0.0):
    """Is something in the place `ahead` metres in front?"""
    x = s["x"] - math.sin(s["yaw"]) * ahead + math.cos(s["yaw"]) * along
    z = s["z"] - math.cos(s["yaw"]) * ahead - math.sin(s["yaw"]) * along
    for sx, sz, _, w, d, _, r in THINGS:
        c, n = math.cos(r), math.sin(r)
        if abs((x - sx) * c - (z - sz) * n) < w / 2 + body and abs((x - sx) * n + (z - sz) * c) < d / 2 + body:
            return True
    return False


# Order where nothing (a fridge) stands before the counter.
for s in spots:
    if s["kind"] == "counter":
        free = [k for k in (0, -0.3, 0.3, -0.6, 0.6, -0.9, 0.9) if not any(cramped(s, a, 0.3, k) for a in (0.6, 0.8, 1.0))]
        if free and free[0]:
            s["x"], s["z"] = round(s["x"] + math.cos(s["yaw"]) * free[0], 3), round(s["z"] - math.sin(s["yaw"]) * free[0], 3)
            print("moved along the counter:", s["area"], free[0])
        elif not free:
            print("no free place at counter:", s["area"], s["x"], s["z"])
left_out = [s for s in spots if s["kind"] == "bench" and cramped(s)]
spots = [s for s in spots if s not in left_out]
for s in left_out:
    print("no room for legs:", s["area"], s["x"], s["z"])

# Nearest to the middle of its area first, so number 0 is the natural choice.
order = {id(s): math.dist((s["x"], s["z"]), middle(AREAS[s["area"]]["polygon"])) for s in spots}
spots.sort(key=lambda s: (s["area"], s["kind"], order[id(s)]))
lines = ",\n    ".join(json.dumps(s) for s in spots)
note = "Generated by art/seats.py from cafe, courtyard, north and south.json; do not edit. x, y, z in metres; yaw = way a sitter or the counter's front looks (three.js)."
(ROOT / "data/details/seats.json").write_text(f'{{\n  "note": {json.dumps(note)},\n  "confidence": "placeholder",\n  "spots": [\n    {lines}\n  ]\n}}\n', encoding="utf-8", newline="\n")
count = {}
for s in spots:
    count[(s["area"], s["kind"])] = count.get((s["area"], s["kind"]), 0) + 1
print(len(spots), "spots", count)
