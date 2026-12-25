"""Small things beside the roads: low brick building with a tin roof near the F Block road, direction posts, traffic
cones, small flags on garden lamps and blank banners on the road lamps.

    blender -b --factory-startup -P art/extras.py

Positions live in data/details/extras.json. Flags, banners and the tree pit are moved onto the lamp or tree they belong
to in the finished north, courtyard and south parts, so run this after those. A lamp that is gone stops the script.
Everything plain shares the vertex-coloured `paint` mesh: seven draw calls for the whole part.
"""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from facade import *

D = details("extras")
SOUTH = details("south")
LETTERS = details("signs")["letters"]
MAN = {"lawns": [], "plants": [], "pools": [], "lamps": [], "solids": [], "walk": [], "vehicles": []}
P = "paint"
hexa = lambda c, k=1.0: tuple(v * k for v in lin(c.lstrip("#")))
rgb = {k: hexa(v) for k, v in {
    "black": "#17181a", "red": "#a11f2e", "navy": "#212a5e", "text": "#f2f0e8", "teal": "#2f625d", "cast": "#23292a", "tin": "#6f6a63", "tin_dark": "#2b2724",
    "timber": "#2a211b", "post": "#aaa89e", "wire": "#8d9193", "canopy": "#3f8f84", "canopy_top": "#56736c", "orange": "#e04a17", "white": "#e8e6de",
    "roof": "#8c867c", "roof_pale": "#c3b79f", "soil": "#46301f", "frame": "#1d1e20", "leaf": "#1b1614", "stone": "#9b948a", "flag": "#0b4a2c"}.items()}
OLD = (0.86, 0.80, 0.79)                     # older, browner brick than the blocks
shade = lambda k: tuple(c * k for c in OLD)


def built(part, key):
    return json.loads((OUT / f"{part}.json").read_text(encoding="utf-8"))[key]


LAMPS = [l for part in ("north", "courtyard") for l in built(part, "lamps")]


def near(items, x, z, reach, what):
    """The thing at a point of the details file, or an error when it has moved away."""
    best = min(items, key=lambda p: math.hypot(p[0] - x, p[1] - z))
    if math.hypot(best[0] - x, best[1] - z) > reach:
        raise SystemExit(f"extras: no {what} within {reach} m of {x}, {z}")
    return best


def place(x, z, y=0.0, yaw=0.0):
    return Wall(Matrix.Translation((x, -z, y)) @ Matrix.Rotation(yaw, 4, "Z"), 0)


yaw_to = lambda dx, dz: math.atan2(-dz, dx)  # turn that lays local x along a campus direction


def rod(w, a, b, r, col, n=6, r1=None):
    """Round bar between two local points."""
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
    lathe(Wall(w.m @ Matrix.Translation(a) @ q, 0), P, [(r, 0), (r if r1 is None else r1, (b - a).length)], n, col, smooth_group())


def slab(w, a, b, wide, thick, col, up=(0, 0, 1)):
    """Board between two local points, `wide` across and `thick` along `up`."""
    a, b = Vector(a), Vector(b)
    x = (b - a).normalized()
    y = Vector(up).cross(x).normalized()
    m = Matrix.Translation((a + b) / 2) @ Matrix((x, y, x.cross(y))).transposed().to_4x4()
    l = (b - a).length / 2
    Wall(w.m @ m, 0).box(P, -l, l, -wide / 2, wide / 2, -thick / 2, thick / 2, col)


def solid_at(w, x, y, wide, deep, h, yaw=0.0, base=0.0):
    cx, cz = w.world(x, y)
    r = math.atan2(w.m[1][0], w.m[0][0])
    MAN["solids"].append(solid(cx, cz, wide, deep, h, r + yaw, base))


# ---------------------------------------------------------------- 1. the low brick building
B1 = D["building"]
ux, uz = B1["along"]
W = Wall(wall_matrix(B1["at"], [B1["at"][0] + ux, B1["at"][1] + uz])[0], 0)   # x along the front, -y towards the road
ZB = B1["band"]


def wall_run(w, x0, x1, y, top, holes=(), deep=0.13, band=True):
    """Brick wall with rectangular holes below a level or sloping top."""
    at = 0.0 + x0
    for h in [*sorted(holes), None]:
        end = h[0] if h else x1
        if end - at > 1e-3:
            put(B, w.m, [(at, y, 0), (end, y, 0), (end, y, top(end)), (at, y, top(at))], (0, -1, 0), [shade(0.82), shade(0.82), OLD, OLD])
            if band:
                w.band(at, end, ZB, y)
        if not h:
            break
        a, b, lo, hi = h
        if lo > 0:
            w.front(B, a, b, 0, lo, y, [shade(0.82), shade(0.92)])
            w.flat(B, a - 0.02, b + 0.02, y - 0.03, y + deep, lo, 1, shade(0.9))
            w.front(B, a - 0.02, b + 0.02, lo - 0.07, lo, y - 0.03, shade(0.95))
            w.flat(B, a - 0.02, b + 0.02, y - 0.03, y, lo - 0.07, -1, shade(0.5))
        put(B, w.m, [(a, y, hi), (b, y, hi), (b, y, top(b)), (a, y, top(a))], (0, -1, 0), OLD)
        w.side(B, a, y, y + deep, lo, hi, 1, shade(0.6)); w.side(B, b, y, y + deep, lo, hi, -1, shade(0.6))
        w.flat(B, a, b, y, y + deep, hi, -1, shade(0.42))
        # Course of upright bricks over the opening, a little wider than it.
        l0, l1, c = a - 0.17, b + 0.17, 0.235
        w.front(B, l0, l1, hi, hi + c, y - 0.018, shade(0.97), header=hi)
        w.flat(B, l0, l1, y - 0.018, y, hi, -1, shade(0.5)); w.flat(B, l0, l1, y - 0.018, y, hi + c, 1, shade(0.9))
        at = b


def dark_window(w, a, b, lo, hi, y, bars=0):
    """Two sliding panes in a thin black frame, with a plain steel grille when `bars`."""
    w.front("glass", a, b, lo, hi, y)
    f, t = y - 0.035, 0.035
    for p, q in ((a, a + t), ((a + b) / 2 - 0.02, (a + b) / 2 + 0.02), (b - t, b)):
        w.front(P, p, q, lo, hi, f, rgb["frame"])
    for p, q in ((lo, lo + t), (hi - t, hi)):
        w.front(P, a, b, p, q, f - 0.002, rgb["frame"])
    for i in range(bars):
        x = a + (b - a) * (i + 0.5) / bars
        w.box(P, x - 0.007, x + 0.007, y - 0.09, y - 0.076, lo, hi, rgb["frame"], skip="KTB")
    if bars:
        for z in (lo + (hi - lo) * 0.33, lo + (hi - lo) * 0.67):
            w.box(P, a, b, y - 0.094, y - 0.072, z - 0.01, z + 0.01, rgb["frame"], skip="KLR")


def pier(w, x0, x1, y, out, h, left=True, right=True, band=True):
    """Flat brick pier with the blue line running round it."""
    w.front(B, x0, x1, 0, h, y - out, [shade(0.88), shade(1.1)])
    if left:
        w.side(B, x0, y - out, y, 0, h, -1, shade(0.5))
    if right:
        w.side(B, x1, y - out, y, 0, h, 1, shade(0.5))
    w.flat(B, x0, x1, y - out, y, h, 1, OLD)
    if band:
        w.band(x0 - 0.012, x1 + 0.012, ZB, y - out)
        w.band_side(x0, y - out, y, ZB, -1); w.band_side(x1, y - out, y, ZB, 1)


def main_block():
    M = B1["main"]
    L, deep, H = M["size"]
    top = lambda _: H
    out = M["pier_out"]
    a, b, lo, hi = M["window"]
    wall_run(W, 0, L, 0, top, [(a, b, lo, hi)])
    dark_window(W, a, b, lo, hi, 0.13)
    for x0, x1 in M["piers"]:
        pier(W, x0, x1, 0, out, H - 0.12)
    # The other three sides, each seen as a wall of its own.
    right = W.at(L, 0, 0, math.pi / 2)
    back = W.at(L, deep, 0, math.pi)
    left = W.at(0, deep, 0, -math.pi / 2)
    sw = M["side_window"]
    wall_run(right, 0, deep, 0, top, [sw]); dark_window(right, *sw, 0.13, bars=6)
    wall_run(back, 0, L, 0, top, [(1.0, 1.9, 1.1, 1.95), (4.0, 4.9, 1.1, 1.95)])
    for x in (1.0, 4.0):
        dark_window(back, x, x + 0.9, 1.1, 1.95, 0.13, bars=6)
    left.front(B, 0, deep, 0, H, 0, [shade(0.8), OLD])
    left.band(deep - B1["wing"]["front"], deep, ZB, 0)
    left.band(0, deep - B1["wing"]["back"], ZB, 0)
    for w, l in ((right, deep), (back, L)):
        for x0 in (0, l - 0.5):
            pier(w, x0, x0 + 0.5, 0, out, H - 0.12)
    pier(left, 0, 0.5, 0, out, H - 0.12); pier(left, deep - 0.36, deep, 0, out, H - 0.12)
    # Coping: bricks on edge, standing out over the piers, then the low roof inside.
    for w, l in ((W, L), (right, deep), (back, L), (left, deep)):
        o, t = out + 0.03, 0.24
        w.front(B, -o, l + o, H - 0.12, H, -o, shade(0.82), header=H - 0.12)
        put(B, w.m, [(-o, -o, H - 0.12), (l + o, -o, H - 0.12), (l, 0, H - 0.12), (0, 0, H - 0.12)], (0, 0, -1), shade(0.4))
        put(B, w.m, [(-o, -o, H), (l + o, -o, H), (l - t, t, H), (t, t, H)], (0, 0, 1), shade(0.78))
        w.front(B, t, l - t, H - 0.35, H, t, shade(0.6), back=True)
    W.flat(P, 0.2, L - 0.2, 0.2, deep - 0.2, H - 0.35, 1, rgb["roof"])
    solid_at(W, L / 2, deep / 2, L + 2 * out, deep + 2 * out, H)


def wing():
    G = B1["wing"]
    L, y0, y1 = G["length"], G["front"], G["back"]
    e0, e1 = G["eave"]
    under = lambda x: e0 + (e1 - e0) * -x / L            # wall top right under the sheets
    dx0, dx1, dz0, dz1 = G["door"]
    wx0, wx1, wz0, wz1 = G["window"]
    wall_run(W, -L, 0, y0, under, [(dx0, dx1, 0.0, dz1), (wx0, wx1, wz0, wz1)], deep=0.2)
    dark_window(W, wx0, wx1, wz0, wz1, y0 + 0.2, bars=6)
    W.front(P, dx0, dx1, 0, dz1, y0 + 0.2, rgb["leaf"])   # plain dark door leaf with two rails
    for z in (0.1, 1.0, dz1 - 0.12):
        W.box(P, dx0 + 0.03, dx1 - 0.03, y0 + 0.17, y0 + 0.2, z, z + 0.1, rgb["timber"], skip="K")
    W.box(P, dx0 + 0.08, dx0 + 0.11, y0 + 0.13, y0 + 0.2, 0.95, 1.15, rgb["wire"], skip="K")
    for x0, x1 in G["piers"]:
        pier(W, x0, x1, y0, 0.1, under(x0) - 0.03)
    end = W.at(-L, y1, 0, -math.pi / 2)
    wall_run(end, 0, y1 - y0, 0, lambda _: e1, [(1.4, 2.3, 1.0, 1.85)]); dark_window(end, 1.4, 2.3, 1.0, 1.85, 0.13, bars=6)
    back = W.at(0, y1, 0, math.pi)
    wall_run(back, 0, L, 0, lambda x: under(-x), [(2.4, 3.3, 1.1, 1.85)]); dark_window(back, 2.4, 3.3, 1.1, 1.85, 0.13, bars=6)
    # Corrugated sheets: ridges run from front to back, so the front edge is a row of small teeth stepping down to the left.
    o, pitch = G["overhang"], G["sheet"]
    xs, n = L + 0.32, math.ceil((L + 0.32) / pitch) * 2
    ya, yb, r = y0 - o, y1 + 0.3, random.Random(3)
    z = lambda x, i: under(x) + 0.075 + (0.022 if i % 2 else 0)
    stain = 1.0
    for i in range(n):
        a, b = -xs * i / n, -xs * (i + 1) / n
        if i % 10 == 0:
            stain = r.uniform(0.72, 1.12)              # one sheet is about 0.75 m wide
        rust = r.random() < 0.14
        c = hexa("#6b4a35", stain) if rust else tuple(v * stain * (1.0 if i % 2 else 0.86) for v in rgb["tin"])
        q = [(a, ya, z(a, i)), (b, ya, z(b, i + 1)), (b, yb, z(b, i + 1)), (a, yb, z(a, i))]
        put(P, W.m, q, (0, 0, 1), c)
        put(P, W.m, [(x, y, h - 0.012) for x, y, h in q], (0, 0, -1), rgb["tin_dark"])
        put(P, W.m, [(a, ya, z(a, i)), (b, ya, z(b, i + 1)), (b, ya, z(b, i + 1) - 0.016), (a, ya, z(a, i) - 0.016)], (0, -1, 0), tuple(v * 0.75 for v in c))
    # Dark timbers under the overhang.
    for y in (ya + 0.07, y1 + 0.18):
        slab(W, (0, y, under(0) + 0.01), (-xs + 0.06, y, under(-xs + 0.06) + 0.01), 0.05, 0.11, rgb["timber"])
    for k in range(6):
        x = -0.35 - k * (L - 0.5) / 5
        slab(W, (x, ya + 0.02, under(x) - 0.0), (x, y0, under(x) - 0.0), 0.06, 0.09, rgb["timber"])
    # Flashing where the sheets meet the tall wall, and the dark pipe in the corner.
    W.front(P, -0.02, 0.0, e0 - 0.1, e0 + 0.2, ya, rgb["tin_dark"])
    W.side(P, -0.012, ya, y1, e0 + 0.06, e0 + 0.2, -1, rgb["tin_dark"])
    rod(W, (-0.05, y0 - 0.05, 0.05), (-0.05, y0 - 0.05, e0), 0.022, rgb["black"])
    solid_at(W, -L / 2, (y0 + y1) / 2, L, y1 - y0, e1)


def green_bench(w):
    """Two broad back boards and three seat boards on dark cast legs (set3-07). Faces local -y."""
    for y in (-0.29, -0.165, -0.04):
        w.box(P, -0.78, 0.78, y - 0.055, y + 0.055, 0.405, 0.44, rgb["teal"])
    for z, y in ((0.575, 0.085), (0.745, 0.125)):
        slab(w, (-0.78, y, z), (0.78, y, z), 0.145, 0.032, rgb["teal"], up=(0, -1, 0.22))
    for x in (-0.5, 0.5):
        slab(w, (x, 0.14, 0.86), (x, 0.03, 0.4), 0.06, 0.05, rgb["cast"], up=(0, 1, 0))
        slab(w, (x, 0.05, 0.42), (x, 0.17, 0.0), 0.06, 0.06, rgb["cast"], up=(0, 1, 0))
        slab(w, (x, -0.24, 0.4), (x, -0.36, 0.0), 0.06, 0.06, rgb["cast"], up=(0, 1, 0))
        slab(w, (x, -0.34, 0.385), (x, 0.08, 0.385), 0.06, 0.045, rgb["cast"])
        slab(w, (x, -0.3, 0.16), (x, 0.12, 0.16), 0.045, 0.045, rgb["cast"])
    solid_at(w, 0, -0.1, 1.56, 0.62, 0.86)


def wall_light(x, y, z):
    """Plain bulkhead light on the front (place invented: the photo is by day, but the corner is black at night)."""
    W.box(P, x - 0.15, x + 0.15, y - 0.09, y, z - 0.09, z + 0.09, rgb["frame"], skip="K")
    W.front("lamp", x - 0.12, x + 0.12, z - 0.06, z + 0.06, y - 0.094)
    a, b = W.world(x, y - 0.8)
    MAN["lamps"].append([round(a, 2), round(z, 2), round(b, 2)])


def wire_fence():
    F = B1["fence"]
    y, (xa, xb), h = F["y"], F["x"], F["h"]
    n = round((xa - xb) / F["post"])
    for i in range(n + 1):  # square concrete posts, one a little out of true
        x = xa + (xb - xa) * i / n
        lean = 0.03 * math.sin(i * 2.3)
        q = Wall(W.m @ Matrix.Translation((x, y, 0)) @ Matrix.Rotation(lean, 4, "Y"), 0)
        q.box(P, -0.045, 0.045, 0.03, 0.12, 0, h + 0.12, [tuple(v * 0.7 for v in rgb["post"]), rgb["post"]], skip="B")
    put("fence", W.m, [(xa, y, 0.04), (xb, y, 0.04), (xb, y, h), (xa, y, h)], (0, -1, 0), 1.0, [(xa, 0.04), (xb, 0.04), (xb, h), (xa, h)])
    for z in (0.12, h * 0.5, h):
        rod(W, (xa, y, z), (xb, y, z), 0.006, rgb["wire"], 3)
    solid_at(W, (xa + xb) / 2, y + 0.04, xa - xb, 0.16, h)


def green_canopy():
    """Small hipped shade on four posts with a scalloped edge, behind the fence."""
    C = B1["canopy"]
    (cx, cy), (l, d), ze, rise = C["at"], C["size"], C["eave"], C["rise"]
    w = W.at(cx, cy)
    hx, hy, rx = l / 2, d / 2, (l - d) / 2 + 0.12
    c = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
    ridge = [(-rx, 0, ze + rise), (rx, 0, ze + rise)]
    for (a, b), top, k in zip(zip(c, c[1:] + c[:1]), ([1, 0], [1], [0, 1], [0]), (1.0, 0.85, 0.8, 0.9)):
        q = [(*a, ze), (*b, ze), *(ridge[i] for i in top)]
        put(P, w.m, q, (0, 0, 1), tuple(v * k for v in rgb["canopy_top"]))
        put(P, w.m, [(x, y, z - 0.014) for x, y, z in q], (0, 0, -1), tuple(v * 0.45 for v in rgb["canopy"]))
        length = math.dist(a, b)
        n = round(length / 0.2)
        out = (b[1] - a[1], a[0] - b[0], 0)
        for i in range(n):  # drooping half-round tips
            at = lambda t: (a[0] + (b[0] - a[0]) * (i + t) / n, a[1] + (b[1] - a[1]) * (i + t) / n)
            edge = [(*at(0), ze + 0.012), (*at(1), ze + 0.012), *((*at(1 - k / 4), ze - 0.09 - 0.075 * math.sin(math.pi * k / 4)) for k in range(5))]
            put(P, w.m, edge, out, rgb["canopy"])
            put(P, w.m, edge, tuple(-v for v in out), tuple(v * 0.6 for v in rgb["canopy"]))
    for x, y in ((-hx + 0.1, -hy + 0.1), (hx - 0.1, -hy + 0.1), (hx - 0.1, hy - 0.1), (-hx + 0.1, hy - 0.1)):
        rod(w, (x, y, 0), (x, y, ze + 0.05), 0.032, rgb["canopy"], 8)
        solid_at(w, x, y, 0.12, 0.12, ze)
    q = w.at(0, 0.35)
    green_bench(q)


def apron():
    """Parking stones between the wall and the road, in the pattern and frame of the car park next to them."""
    A = B1["apron"]
    y, x0, x1 = A["y"], A["left"], A["right"]
    road = next(e["campus"] for e in SOUTH["pavers"]["areas"] if e["id"] == A["road"])
    p, q = (W.m.inverted() @ Vector((x, -z, 0)) for x, z in sorted(road, key=lambda c: c[1] + 0.275 * c[0])[:2])
    edge = lambda x: p.y + (q.y - p.y) * (x - p.x) / (q.x - p.x) - 0.12   # just under the road's own stones
    fx = Vector((SOUTH["frame"]["u"])).normalized()
    fo = Vector(SOUTH["frame"]["origin"])

    def stones(mat, pts, h):
        uv = []
        for a, b in pts:
            c = Vector(W.world(a, b)) - fo
            uv.append((c.dot(fx) / 2, c.dot(Vector((-fx.y, fx.x))) / 2))
        put(mat, W.m, [(a, b, h) for a, b in pts], (0, 0, 1), 1.0, uv)
    c = A["corner"]
    stones("carpark", [(x0, edge(x0)), (x1, edge(x1)), (x1, c), (B1["main"]["size"][0] + 0.12, 0.1), (0.1, 0.1), (0.1, -0.3), (x0, -0.3)], y)
    r0, r1 = A["red"]
    stones("zigzag_red", [(0.1, r0), (x1, r0), (x1, r1), (0.1, r1)], y + 0.012)
    for x, s in ((x0, -1), (x1, 1)):  # brick edging against the grass
        a, b = sorted((x, x + s * 0.12))
        W.box(B, a, b, edge(x) + 0.12, -0.3 if s < 0 else c, 0, y + 0.05, shade(0.95), skip="B")
    T = B1["pit"]
    trees = [(t["x"], t["z"]) for t in built("south", "plants") if t["kind"] in ("shade", "mango")]
    tx, tz = near(trees, *T["tree"], 1.0, "tree")
    t = place(tx, tz, 0, math.atan2(W.m[1][0], W.m[0][0]))
    h = T["half"]
    t.flat(P, -h, h, -h, h, y + 0.02, 1, rgb["soil"])
    for turn in range(4):
        t.at(turn=turn * math.pi / 2).box(B, -h - 0.11, h, -h - 0.11, -h, 0, y + 0.075, shade(0.95), skip="B")


SIZE = {"hatch": (3.62, 1.62, 1.5), "sedan": (4.56, 1.74, 1.46), "van": (3.4, 1.48, 1.72), "suv": (4.36, 1.82, 1.66)}  # as in south.py
main_block()
wing()
green_bench(W.at(*B1["bench"], B1["apron"]["y"]))
for e in B1["lights"]:
    wall_light(*e)
wire_fence()
green_canopy()
apron()
turn = math.atan2(W.m[1][0], W.m[0][0])
for c in B1["cars"]:
    x, z = W.world(*c["at"])
    yaw = math.remainder(turn + math.radians(c["yaw"]), math.tau)
    MAN["vehicles"].append({"kind": c["kind"], "x": round(x, 2), "z": round(z, 2), "r": round(yaw, 3), "colour": c["colour"], "y": B1["apron"]["y"]})
    l, wd, h = SIZE[c["kind"]]
    MAN["solids"].append(solid(x, z, l, wd, h, yaw, 0.05))


# ---------------------------------------------------------------- 1b. faculty gym in the hall behind, a few steps below the ground
GYM = D["gym"]


def cover(w, l, h, out=0.06):
    """Coping on a wall of the hall."""
    w.box(P, -out, l + out, -out, 0.24, h, h + 0.07, rgb["stone"])


def hall():
    H, G = GYM["hall"], GYM["door"]
    (x0, x1), (y0, y1), (nx, ny), h = H["x"], H["y"], H["notch"], H["h"]
    top = lambda _: h
    west, east, north = W.at(x0, y1, 0, -math.pi / 2), W.at(x1, ny, 0, math.pi / 2), W.at(x1, y1, 0, math.pi)
    door = y1 - G["y"]                               # along the west wall, counted from its north end
    lo, hi = 2.35, 3.15                              # high windows: a hall for sport
    for w, l in ((west, y1 - y0), (east, y1 - ny), (north, x1 - x0)):
        n = max(1, round(l / H["step"]))
        gap = l / n
        holes = []
        for i in range(n):
            c = gap * (i + 0.5)
            if w is west and abs(c - door) < 1.3:
                continue
            holes.append((c - 0.8, c + 0.8, lo, hi))
        if w is west:
            holes.append((door - G["w"] / 2, door + G["w"] / 2, 0, G["head"]))
        wall_run(w, 0, l, 0, top, holes, deep=0.16)
        for a, b, p, q in holes:
            if p:
                dark_window(w, a, b, p, q, 0.16, bars=9)
        for i in range(n + 1):
            c = min(max(gap * i, 0.2), l - 0.2)
            if w is west and abs(c - door) < G["w"] / 2 + 0.35:
                continue
            pier(w, c - 0.2, c + 0.2, 0, 0.1, h - 0.1)
        cover(w, l, h)
    # The south side shows only above and beside the low building in front of it.
    for a, b, y in ((x0, nx, y0), (nx, x1, ny)):
        w = W.at(a, y)
        wall_run(w, 0, b - a, 0, top)
        cover(w, b - a, h)
    side = W.at(nx, y0, 0, math.pi / 2)
    side.front(B, 0, ny - y0, 0, h, 0, shade(0.8))
    cover(side, ny - y0, h)
    # Flat pale roof inside the coping, with the dark gutter along the middle.
    z = h - 0.22
    mid = (x0 + x1) / 2
    for a, b, y, c in ((x0, nx, y0, "roof_pale"), (nx, x1, ny, "roof_pale")):
        W.flat(P, a, b, y, y1, z, 1, rgb[c])
    W.flat(P, mid - 0.22, mid + 0.22, ny + 0.2, y1 - 0.2, z + 0.012, 1, rgb["tin_dark"])
    # Never seen: faces that look inwards and downwards, so that the hall casts a whole shadow and no light runs along its foot.
    i, a0, a1, b0, b1 = 0.3, x0 + 0.3, x1 - 0.3, ny + 0.3, y1 - 0.3
    W.side(P, a0, b0, b1, 0, h - i, 1, 0.1); W.side(P, a1, b0, b1, 0, h - i, -1, 0.1)
    W.front(P, a0, a1, 0, h - i, b1, 0.1); W.front(P, a0, a1, 0, h - i, b0, 0.1, back=True)
    W.flat(P, a0, a1, b0, b1, h - i, -1, 0.1)
    solid_at(W, (x0 + x1) / 2, (ny + y1) / 2, x1 - x0 + 0.2, y1 - ny + 0.1, h)
    solid_at(W, (x0 + nx) / 2, (y0 + ny) / 2, nx - x0 + 0.1, ny - y0 + 0.1, h)


def way_down():
    G, K, x0 = GYM["door"], GYM["pit"], GYM["hall"]["x"][0]
    xa, half, k = K["x"], K["half"], K["kerb"]
    w = W.at(x0, G["y"], 0, -math.pi / 2)            # local x along the wall (to the south), -y out to the Highway
    deep, floor, rise = x0 - xa, -G["drop"], G["drop"] / G["steps"]
    conc = lambda v: tuple(c * v for c in rgb["post"])
    # Steps from the gate down to the floor before the door.
    for i in range(1, G["steps"] + 1):
        a = -deep + (i - 1) * G["tread"]
        b = 0.16 if i == G["steps"] else a + G["tread"]
        w.flat(P, -half, half, a, b, -rise * i, 1, conc(0.85 if i % 2 else 0.78))
        w.front(P, -half, half, -rise * i, -rise * (i - 1), a, conc(0.5), back=True)
        w.flat(P, -half, half, a - 0.05, a, -rise * (i - 1) + 0.004, 1, conc(0.55))   # darker nose
    g = G["w"] / 2
    for a, b in ((-half, -g), (g, half)):             # foot of the wall below the ground
        w.front(P, a, b, floor, 0, 0, [conc(0.45), conc(0.7)])
    for s in (-1, 1):
        w.side(P, s * g, 0, 0.16, floor, 0, -s, conc(0.5))
        w.side(P, s * half, -deep, 0, floor, 0, -s, [conc(0.42), conc(0.72)])
        a, b = sorted((s * half, s * (half + k)))
        w.box(P, a, b, -deep - k, 0, -0.05, 0.15, conc(0.95), skip="KB")
    # Closed steel door with two leaves.
    y = 0.13
    w.front(P, -g, g, floor, G["head"], y, rgb["teal"])
    for a, b in ((-g, -0.02), (0.02, g)):
        for lo, hi in ((floor + 0.12, floor + 0.95), (floor + 1.08, G["head"] - 0.12)):
            w.box(P, a + 0.07, b - 0.07, y - 0.02, y, lo, hi, tuple(v * 0.8 for v in rgb["teal"]), skip="K")
    w.box(P, -0.01, 0.01, y - 0.012, y, floor, G["head"], rgb["frame"], skip="K")
    for s in (-1, 1):
        w.box(P, s * 0.1 - 0.015, s * 0.1 + 0.015, y - 0.07, y - 0.02, floor + 0.98, floor + 1.2, rgb["wire"], skip="K")
    # Plain sign over the door, and a lamp.
    z = G["head"] + 0.62
    w.box(P, -1.05, 1.05, -0.05, 0, z - 0.19, z + 0.19, rgb["navy"], skip="K")
    letters(w, GYM["sign"], 0, -0.056, z - 0.085, 0.25, rgb["text"])
    w.box(P, -0.16, 0.16, -0.1, 0, z + 0.3, z + 0.46, rgb["frame"], skip="K")
    w.front("lamp", -0.13, 0.13, z + 0.32, z + 0.44, -0.104)
    a, b = w.world(0, -0.9)
    MAN["lamps"].append([round(a, 2), round(z + 0.38, 2), round(b, 2)])
    # Rail on both sides and a low closed gate before the first step.
    r, e = GYM["rail"], half + k / 2
    for s in (-1, 1):
        for i in range(3):
            q = -0.06 - (deep + k / 2 - 0.06) * i / 2
            rod(w, (s * e, q, 0.1), (s * e, q, r), 0.024, rgb["cast"], 8)
        for z in (0.42, 0.68, r):
            rod(w, (s * e, -0.02, z), (s * e, -deep - k / 2, z), 0.022 if z == r else 0.013, rgb["cast"], 6)
    q = -deep - k / 2
    for z in (0.16, r - 0.03):
        rod(w, (-e, q, z), (e, q, z), 0.018, rgb["cast"], 6)
    for i in range(1, 15):
        x = -e + 2 * e * i / 15
        rod(w, (x, q, 0.16), (x, q, r - 0.03), 0.008 if i not in (7, 8) else 0.016, rgb["cast"], 5)
    solid_at(w, 0, -(deep + k) / 2, 2 * (half + k), deep + k, r)
    for poly in GYM["path"]["polygons"]:
        put("concrete_pale", W.m, [(a, b, GYM["path"]["y"]) for a, b in poly], (0, 0, 1), 1.0, [(a / 3, b / 3) for a, b in poly])


def arm_table():
    """Concrete table with the painted mark, and a bench on either side."""
    A = D["armwrestling"]
    (cx, cy), (tw, tl), h, y = A["at"], A["table"]["size"], A["table"]["h"], GYM["path"]["y"]
    w = W.at(cx, cy, y)
    conc = lambda v: tuple(c * v for c in rgb["post"])
    w.box(P, -tw / 2, tw / 2, -tl / 2, tl / 2, h - 0.07, h, conc(1.0))
    for s in (-1, 1):
        w.box(P, -tw / 2 + 0.12, tw / 2 - 0.12, s * (tl / 2 - 0.25) - 0.06, s * (tl / 2 - 0.25) + 0.06, 0, h - 0.07, conc(0.7), skip="TB")
    z, p = h + 0.003, A["pad"]
    white, line = rgb["white"], 0.022
    for s, c in ((-1, "red"), (1, "navy")):          # one square for every elbow
        x = s * (tw / 2 - p / 2 - 0.05)
        for t in (-1, 1):                         # a white frame, never a square under the colour: they would flicker
            w.flat(P, x - p / 2, x + p / 2, *sorted((t * p / 2, t * (p / 2 - line))), z, 1, white)
            w.flat(P, *sorted((x + t * p / 2, x + t * (p / 2 - line))), -p / 2 + line, p / 2 - line, z, 1, white)
        w.flat(P, x - p / 2 + line, x + p / 2 - line, -p / 2 + line, p / 2 - line, z, 1, rgb[c])
    w.flat(P, -line / 2, line / 2, -0.42, 0.42, z, 1, white)   # middle line between two touch lines
    for s in (-1, 1):
        w.flat(P, -0.2, 0.2, s * 0.42 - line / 2, s * 0.42 + line / 2, z, 1, white)
    n = 24
    for i in range(n):                                # ring round the hands
        q = [(r * math.cos(t), r * math.sin(t), z + 0.004) for r, t in ((0.095, math.tau * i / n), (0.095, math.tau * (i + 1) / n), (0.075, math.tau * (i + 1) / n), (0.075, math.tau * i / n))]
        put(P, w.m, q, (0, 0, 1), rgb["orange"])
    solid_at(w, 0, 0, tw, tl, h + y)
    b = A["bench"]
    (bw, bl), out, bh = b["size"], b["out"], b["h"]
    for s in (-1, 1):
        x = s * out
        w.box(P, x - bw / 2, x + bw / 2, -bl / 2, bl / 2, bh - 0.06, bh, conc(0.96))
        for t in (-1, 1):
            w.box(P, x - bw / 2 + 0.05, x + bw / 2 - 0.05, t * (bl / 2 - 0.2) - 0.05, t * (bl / 2 - 0.2) + 0.05, 0, bh - 0.06, conc(0.68), skip="TB")
        solid_at(w, x, 0, bw, bl, bh + y)


hall()
way_down()
arm_table()

# ---------------------------------------------------------------- 2. direction posts
S = D["signposts"]


def arrow_plate(w, text, colour, z):
    """Painted steel plate with a rounded point, lettered on both sides. Points along local +x."""
    (l, h), t, x0 = S["plate"], 0.009, 0.03
    h /= 2
    e = x0 + l
    shape = [(x0, -h), (e - 0.17, -h), (e - 0.085, -h * 0.72), (e - 0.03, -h * 0.3), (e, 0), (e - 0.03, h * 0.3), (e - 0.085, h * 0.72), (e - 0.17, h), (x0, h)]
    for s in (-1, 1):
        put(P, w.m, [(x, s * t, z + q) for x, q in shape], (0, s, 0), rgb[colour])
    for (a, p), (b, q) in zip(shape, shape[1:] + shape[:1]):
        put(P, w.m, [(a, -t, z + p), (b, -t, z + q), (b, t, z + q), (a, t, z + p)], (q - p, 0, a - b), tuple(v * 0.7 for v in rgb[colour]))
    a, b = 0.1, e - 0.075                      # clear of the post and of the point
    size = min(0.122, (b - a) / (0.63 * len(text)))
    middle = (a + b) / 2
    letters(w, text, middle, -t - 0.003, z - size * 0.35, size, rgb["text"])
    letters(w.at(turn=math.pi), text, -middle, -t - 0.003, z - size * 0.35, size, rgb["text"])
    for q in (-h * 0.55, h * 0.55):  # clamps
        w.box(P, -0.045, 0.06, -0.045, 0.045, z + q - 0.012, z + q + 0.012, rgb["black"])


for e in S["list"]:
    x, z = e["at"]
    base = place(x, z)
    H = S["height"]
    lathe(base, P, [(0.13, 0), (0.13, 0.035), (0.05, 0.06), (0.036, 0.12), (0.032, H - 0.05), (0.045, H - 0.04), (0.045, H - 0.015), (0.02, H), (0.036, H + 0.035), (0.03, H + 0.07), (0, H + 0.085)],
          10, rgb["black"], smooth_group())
    a = Vector(e["across"]).normalized()
    level = {1: H - 0.2, -1: H - 0.2}
    for k, p in enumerate(e["plates"]):
        text = f"BLOCK {LETTERS[p['block']]}" if "block" in p else p["text"]
        d = Vector(p["to"]) - Vector((x, z))
        side = 1 if d.dot(a) >= 0 else -1
        # Turn towards the place, but never edge-on to people who come along the way.
        off = math.atan2(d.x * a.y * -side + d.y * a.x * side, abs(d.dot(a)))
        off = max(-1, min(1, off / math.radians(S["swing"]))) * math.radians(S["swing"])
        yaw = yaw_to(a.x * side, a.y * side) - off
        arrow_plate(place(x, z, 0, yaw), text, p.get("colour", "red"), level[side])
        level[side] -= S["plate"][1] + (0.035 if k % 3 else 0.075)
        level[-side] = min(level[-side], level[side] + 0.12)
    MAN["solids"].append(solid(x, z, 0.2, 0.2, H))

# ---------------------------------------------------------------- 3. traffic cones
C = D["cones"]
spots = [tuple(p) for p in C["at"]] + [W.world(*p) for p in C["by_building"]]
for e in D["poles"]["at"]:  # slim lamp pole, some with a cone on each side
    x, z = e["campus"]
    w, h = place(x, z, e.get("y", 0.05), yaw_to(e["faces"][0] - x, e["faces"][1] - z)), D["poles"]["height"]
    lathe(w, P, [(0.12, 0), (0.12, 0.02), (0.055, 0.03), (0.055, 1.1), (0.045, 1.15), (0.038, h), (0, h + 0.01)], 10, tuple(v * 0.35 for v in rgb["wire"]), smooth_group())
    head = Wall(w.m @ Matrix.Translation((0.06, 0, h + 0.06)) @ Matrix.Rotation(math.radians(24), 4, "Y"), 0)
    head.box(P, -0.12, 0.2, -0.17, 0.17, -0.045, 0.06, rgb["frame"])
    head.flat("lamp", -0.09, 0.17, -0.14, 0.14, -0.047, -1)
    lx, lz = w.world(0.7, 0)  # a little in front of the pole and lower than the head, so that the pool of light reaches the ground
    MAN["lamps"].append([round(lx, 2), D["poles"]["light"], round(lz, 2)])
    solid_at(w, 0, 0, 0.24, 0.24, h)
    spots += [w.world(0, s * e["cones"]) for s in (-1, 1) if "cones" in e]
for i, (x, z) in enumerate(spots):
    w = place(x, z, 0.05, i * 1.3)
    w.box(P, -0.19, 0.19, -0.19, 0.19, 0, 0.035, tuple(v * 0.35 for v in rgb["orange"]), skip="B")
    r = lambda h: 0.135 - 0.105 * (h - 0.035) / 0.665
    g = smooth_group()
    for lo, hi, col in ((0.035, 0.36, "orange"), (0.36, 0.5, "white"), (0.5, 0.7, "orange")):
        lathe(w, P, [(r(lo), lo), (r(hi), hi)], 12, tuple(v * (0.9 if i % 3 else 1.0) for v in rgb[col]), g)
    lathe(w, P, [(r(0.7), 0.7), (0, 0.705)], 12, rgb["black"], smooth_group())
    MAN["solids"].append(solid(x, z, 0.38, 0.38, 0.72, i * 1.3))

# ---------------------------------------------------------------- 4. small flags on the garden lamps
F = D["flags"]
POSTS = []  # twin lamps: middle of the post, light height, direction of the arms
for i, l in enumerate(LAMPS):
    for m in LAMPS[i + 1:]:
        if 0.7 < math.hypot(l[0] - m[0], l[2] - m[2]) < 1.0:
            POSTS.append(((l[0] + m[0]) / 2, (l[2] + m[2]) / 2, l[1], yaw_to(m[0] - l[0], m[2] - l[2])))


def flag(w, side, seed):
    """Cloth hanging from a slanting stick at the head of the post, white next to the stick."""
    foot, tip = Vector((0.03 * side, 0, 3.52)), Vector((0.03 * side, 0, 3.52)) + Vector((side * 0.72, 0, 0.7)).normalized() * F["stick"]
    rod(w, foot, tip, 0.008, rgb["black"], 5)
    (wide, long), n, k = F["size"], 8, 5
    along = (foot - tip).normalized()

    def cloth(s, t):
        """s = 0..1 down the stick from its tip, t = 0..1 away from the stick."""
        q = tip + along * (0.02 + s * wide)
        fold = math.sin(s * 7.5 + seed + t * 1.6) * 0.035 * t ** 0.7
        return q + Vector((side * -0.10 * t * t * long + side * 0.05 * t, fold + 0.02 * t, -t * long * (0.96 - 0.10 * s)))
    g = smooth_group()

    def sheet(s0, s1, t0, t1, a, b, col, lift):
        for sgn in (-1, 1):
            for i in range(a):
                for j in range(b):
                    q = [cloth(s0 + (s1 - s0) * (i + u) / a, t0 + (t1 - t0) * (j + v) / b) + Vector((0, sgn * lift, 0)) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))]
                    put(P, w.m, q, (0, sgn, 0), col, smooth=g + 0.1 * (sgn + 2))
    sheet(0, 1, 0, 0.25, k, 2, rgb["white"], 0.002)
    sheet(0, 1, 0.25, 1, k, n - 2, rgb["flag"], 0.002)
    # Crescent and star of the national flag, lying on the folds.
    cs, ct, aspect = 0.5, 0.63, wide / long
    dot = lambda r, a, ds=0.0, dt=0.0: (cs + ds + r * math.cos(a), ct + dt + r * math.sin(a) * aspect)
    moon = []
    for i in range(9):
        a = math.radians(-128 + 256 * i / 8) + math.radians(135)
        thick = 0.13 * math.sin(math.pi * i / 8) ** 0.8
        moon.append((dot(0.27, a), dot(0.27 - thick, a)))
    star = [dot(0.085 if i % 2 == 0 else 0.036, math.tau * i / 10 + 0.4, 0.13 * math.cos(math.radians(-45)), 0.13 * math.sin(math.radians(-45)) * aspect) for i in range(10)]
    for sgn in (-1, 1):
        at = lambda p: cloth(*p) + Vector((0, sgn * 0.006, 0))
        for (a, b), (c, d) in zip(moon, moon[1:]):
            put(P, w.m, [at(a), at(c), at(d), at(b)], (0, sgn, 0), rgb["white"])
        mid = at((sum(p[0] for p in star) / 10, sum(p[1] for p in star) / 10))
        for a, b in zip(star, star[1:] + star[:1]):
            put(P, w.m, [mid, at(a), at(b)], (0, sgn, 0), rgb["white"])


for i, e in enumerate(F["at"]):
    x, z, y, yaw = near(POSTS, *e["lamp"], 0.6, "twin lamp")
    flag(place(x, z, y - 2.98, yaw), e["side"], i * 1.7)

# ---------------------------------------------------------------- 5. blank banners on the road lamps
N = D["banners"]
road = AREAS["highway"]


def banner(w, look, tilt):
    """Upright board with the post inside it: pale head, gold line, plain field, and a plain six-sided mark near the foot."""
    (wide, high, deep), (field, head, line, mark) = N["size"], (hexa(c) for c in N["looks"][look])
    w = Wall(w.m @ Matrix.Rotation(tilt, 4, "Y"), 0)
    h, d = wide / 2, deep / 2
    edge = tuple(v * 0.45 for v in rgb["white"])
    for s in (-1, 1):  # two thin sheets with the post between them
        y0, y1 = sorted((s * d, s * (d - 0.007)))
        w.box(P, -h, h, y0, y1, -high, 0, edge, skip="F" if s < 0 else "K")
    for z in (-0.05, -high + 0.05):  # flat irons that hold the sheets to the post
        w.box(P, -h + 0.02, h - 0.02, -d + 0.008, d - 0.008, z - 0.012, z + 0.012, rgb["black"])
    for face in (w, w.at(turn=math.pi)):
        y = -d
        if look == "plain":
            face.front(P, -h, h, -high, 0, y, [tuple(v * 0.86 for v in field), field])
            continue
        # The head ends in a flat arch point, as on the real boards.
        z0, z1 = -0.36, -0.24
        put(P, face.m, [(-h, y, 0), (h, y, 0), (h, y, z0), (0, y, z1), (-h, y, z0)], (0, -1, 0), head)
        for s in (-1, 1):
            put(P, face.m, [(s * h, y, z0), (0, y, z1), (0, y, z1 - 0.03), (s * h, y, z0 - 0.03)], (0, -1, 0), line)
            put(P, face.m, [(s * h, y, z0 - 0.03), (0, y, z1 - 0.03), (0, y, -high), (s * h, y, -high)], (0, -1, 0), [field, field, tuple(v * 0.8 for v in field), tuple(v * 0.8 for v in field)])
        zc = -high + 0.33
        for r, c, lift in ((0.15, line, 0.002), (0.135, mark, 0.004)):
            put(P, face.m, [(r * math.sin(math.tau * k / 6), y - lift, zc + r * math.cos(math.tau * k / 6)) for k in range(6)], (0, -1, 0), c)


for i, e in enumerate(N["at"]):
    l = near([(q[0], q[2], q[1]) for q in LAMPS], *e["lamp"], 0.6, "road lamp")
    x, z, y = l
    # Across the road: the nearest long side of the road gives its direction here.
    sides = [(Vector(a), Vector(b)) for a, b in zip(road, road[1:] + road[:1]) if math.dist(a, b) > 12]
    a, b = min(sides, key=lambda q: abs((Vector((x, z)) - q[0]).cross((q[1] - q[0]).normalized())) + (0 if 0 <= (Vector((x, z)) - q[0]).dot(q[1] - q[0]) <= (q[1] - q[0]).length_squared else 99))
    d = (b - a).normalized()
    banner(place(x, z, y - N["below"], yaw_to(-d.y, d.x)), e["look"], 0.022 * math.sin(i * 2.1))

export("extras", MAN)
