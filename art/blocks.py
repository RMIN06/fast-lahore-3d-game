"""Exterior of each block, near and far version: blender -b --factory-startup -P art/blocks.py -- [ids]

Reads data/campus.json (footprints) and data/details/blocks.json (portals, domes, styles...).
Writes public/world/block-<id>.glb + .json and block-<id>-far.glb (under 3k triangles, for far away).
"""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from facade import *

DATA = details("blocks")
SWING = details("interiors")["swingDoors"]["blocks"]  # their leaves move, so the game draws them (glass-doors.ts)
NOW = [None]                                          # id of the block that is being built
for _id, _y in details("levels")["ground"].items():  # door thresholds follow the indoor floors
    DATA["blocks"][_id]["floor"] = _y
MAN = {}


# ---------------------------------------------------------------- portals
def recess_frame(w, y0, y1, rx, zr, step, bands, z0=0.0):
    """Double-stepped rectangular recess. Returns half width and height of the inner opening."""
    ym, X, Z = y0 + (y1 - y0) * 0.45, rx - step, zr - step
    for s in (-1, 1):
        w.side(B, s * rx, y0, ym, z0, zr, -s, [0.88, 0.6]); w.side(B, s * X, ym, y1, z0, Z, -s, [0.8, 0.52])
        a, b = sorted((s * rx, s * X))
        w.front(B, a, b, z0, Z, ym, [0.95, 0.72])
        for z in bands:
            w.band_side(s * rx, y0, ym, z, -s); w.band_side(s * X, ym, y1, z, -s); w.band(a, b, z, ym)
    w.front(B, -rx, rx, Z, zr, ym, 0.7, header=Z)
    w.flat(B, -rx, rx, y0, ym, zr, -1, 0.42); w.flat(B, -X, X, ym, y1, Z, -1, 0.38)
    return X, Z


def mass(w, hw, y0, D, H, low, rx, zr, bands, window=None):
    """Projecting portal block: front with a rectangular opening, sides and back above the wings.
    window = (half width, sill, head) of one more opening in the brick above the first."""
    for s in (-1, 1):
        a, b = sorted((s * rx, s * hw))
        w.front(B, a, b, 0, H - 0.3, y0)
        for z in bands:
            w.band(a, b, z, y0)
        w.side(B, s * hw, y0, 1.6, 0, low - 0.6, s); w.side(B, s * hw, y0, D, low - 0.6, H, s)
        for z in bands:
            w.band_side(s * hw, y0, 1.6, z, s)
    w.front(B, -rx, rx, zr, zr + 2 * HEADER, y0, 0.97, header=zr)
    if window:
        x, a, b = window
        w.front(B, -rx, rx, zr + 2 * HEADER, a, y0); w.front(B, -rx, rx, b, H - 0.3, y0)
        w.front(B, -rx, -x, a, b, y0); w.front(B, x, rx, a, b, y0)
    else:
        w.front(B, -rx, rx, zr + 2 * HEADER, H - 0.3, y0)
    w.front(B, -hw, hw, H - 0.3, H, y0 - 0.05, 0.95, header=H - 0.3)
    w.flat(B, -hw, hw, y0 - 0.05, y0, H - 0.3, -1, 0.5)
    w.front(B, -hw, hw, low - 0.6, H, D, back=True)
    w.flat("paint", -hw, hw, y0 - 0.05, D, H, 1, tint("roof"))


def framed_tiles(w, kind, x0, x1, z0, z1, y, border=True):
    if border:
        w.tiles(TURQ, x0, x1, z0, z1, y - 0.008)
        w.tiles(kind, x0 + 0.06, x1 - 0.06, z0 + 0.06, z1 - 0.06, y - 0.016)
    else:
        w.tiles(kind, x0, x1, z0, z1, y - 0.012)


def steel_grid(w, pts, z0, y, xs, zs, col=("frame", 1.0), t=0.03):
    """Dark steel glazing bars whose top parts curve like nested arches."""
    r, cx, zspring = (pts[0][0] - pts[-1][0]) / 2, (pts[0][0] + pts[-1][0]) / 2, pts[0][1]
    c = tint(*col)
    ups = sorted({cx + q * x for x in xs for q in (-1, 1)})
    for x in ups:
        w.box("paint", x - t, x + t, y - 0.07, y, z0, zspring, c, skip="KTB")
    tracery(w, "paint", pts, [x - cx for x in ups], y - 0.066, t, c)
    for z in zs:
        if z <= zspring:
            h = r
        else:
            h = min((abs(p[0] - cx) for p in pts if p[1] <= z), default=r)
        w.front("paint", cx - h, cx + h, z - t, z + t, y - 0.06, c)
    strip(w, "paint", grow(pts, -0.07), pts, y - 0.08, c)
    for s in (-1, 1):
        a, b = sorted((cx + s * r, cx + s * (r - 0.07)))
        w.front("paint", a, b, z0, zspring, y - 0.08, c)


OPEN, OPEN_H = 1.25, 2.65   # half width and height of every walk-through door


def open_doorway(w, F, y, wood=False, out=False, dark="doorway"):
    """A real opening: two leaves folded inwards against the sides and a dark box behind it.
    The box has its own material (`doorway`, upstairs `doorway_up`) so the game can hide it while the interior is shown.
    `out`: the leaves stand folded back flat on the outside, where the passage behind is too short for them.
    Blocks in SWING get no leaves here: the game hangs moving ones."""
    for s in (-1, 1):
        if out:
            a, b = sorted((s * (OPEN + 0.14), s * (2 * OPEN + 0.11)))
            w.box("window", a, b, y - 0.11, y - 0.06, F + 0.01, F + OPEN_H - 0.04, skip="FKB")
            door_leaf(w, a, b, F + 0.01, F + OPEN_H - 0.04, y - 0.11, wood, flip=s > 0)
        for x, d in () if out or NOW[0] in SWING else ((s * (OPEN - 0.02), -s), (s * (OPEN + 0.02), s)):
            W, H, a, b = OPEN - 0.03, OPEN_H - 0.05, y + 0.04, y + 0.01 + OPEN
            put("door", w.m, [(x, a, F + 0.01), (x, b, F + 0.01), (x, b, F + 0.01 + H), (x, a, F + 0.01 + H)], (d, 0, 0), (W / 4, H / 4, 1.0 if wood else 0.0), [(0, 0), (W, 0), (W, H), (0, H)])
        w.box("window", *sorted((s * (OPEN + 0.03), s * (OPEN + 0.12))), y - 0.05, y + 0.1, F, F + OPEN_H + 0.09, skip="KB")
    w.box("window", -OPEN - 0.03, OPEN + 0.03, y - 0.05, y + 0.1, F + OPEN_H, F + OPEN_H + 0.09, skip="KLR")
    q, d, h = 1.7, y + 1.6, F + 3.1
    w.front(dark, -q, q, F - 0.03, h, d)
    w.side(dark, -q, y, d, F - 0.03, h, 1); w.side(dark, q, y, d, F - 0.03, h, -1)
    w.flat(dark, -q, q, y, d, h, -1); w.flat(dark, -q, q, y, d, F - 0.01, 1)


def pier_solids(w, spans, h=4.0):
    """Colliders for brick that stands in front of the traced footprint: spans of (x0, x1, y0, y1), mirrored."""
    for x0, x1, a, b in spans:
        for s in (-1, 1):
            x, z = w.world(s * (x0 + x1) / 2, (a + b) / 2)
            MAN["solids"].append(solid(x, z, x1 - x0, b - a, h, yaw_of(w)))


def core(w, half, F, top):
    """Dark sheet behind a portal, open at the door, so hairline cracks never show the sky."""
    z = F + OPEN_H + 0.09
    w.front("paint", -half, half, z, top, 0.12, tint("dark"))
    for s in (-1, 1):
        w.front("paint", *sorted((s * (OPEN + 0.13), s * half)), 0, z, 0.12, tint("dark"))


def threshold(w, half, y0, F):
    """Walkable floor inside the portal recess, level with the hall behind it. Low floors get their one
    doorstep here; the higher ones have a terrace or stairs in front."""
    front = y0
    if F < 0.2:
        front = y0 - 0.35
        w.front("marble", -half, half, 0, F, front, 0.85)
        for s in (-1, 1):
            w.side("marble", s * half, front, 0.05, 0, F, s, 0.85)
    w.flat("marble", -half, half, front, 0.05, F + 0.003)
    MAN["walk"].append({"polygon": [[round(v, 3) for v in w.world(x, y)] for x, y in ((-half, front), (half, front), (half, 0.05), (-half, 0.05))], "y": F})


def tall_glazing(w, pts, F, y, blinds):
    r, zs = pts[0][0], pts[0][1]
    z1 = F + OPEN_H + 0.09
    zb = 4.2 if blinds else z1
    if blinds:
        w.tiles(BLIND, -r, r, z1, zb, y, var=0.0)
    for s in (-1, 1):
        w.front("paint", *sorted((s * (OPEN + 0.1), s * r)), F, z1, y, tint("frame"))
    pane(w, [(-r, zb), (r, zb), (r, zs), (-r, zs)], y, 0.0)
    put("glass_lit", w.m, [(x, y, z) for x, z in pts], (0, -1, 0))
    steel_grid(w, pts, z1, y, [0, r * 0.33, r * 0.67], [z1 + 0.03 + (zs - z1) * k / 4 for k in range(5)])
    open_doorway(w, F, y)


def hall_portal(w, p, st, edge, block):
    """The big arch portals of the domed hall (id A): `gate` side and `court` side."""
    gate, F, H, hw, bands, low = p["kind"] == "gate", block["floor"], p["height"], p["half"], st["bands"], st["top"]
    # All layers stand in front of the footprint line, so the hall behind can start right at the door.
    y0, y1, half = -1.0, -0.44, edge / 2 + 0.03
    rx, zr = hw * 0.72, 9.0
    mass(w, hw, y0, 3.4, H, low, rx, zr, bands)
    X, Z = recess_frame(w, y0, y1, rx, zr, 0.14, bands)
    nx, nz, r, zs = 1.62, 7.3, 1.42, 5.35
    pc, ph = (nx + X) / 2, 0.5
    kind = MOSAIC if gate else AQUA
    for s in (-1, 1):
        cols = sorted((s * nx, s * X))
        door = None if gate else (s * pc - 0.46, s * pc + 0.46, F, F + 2.1)
        if door:
            w.front(B, cols[0], door[0], 0, door[3], y1, 0.86); w.front(B, door[1], cols[1], 0, door[3], y1, 0.86)
            w.front(B, *cols, door[3], Z, y1, [0.86, 0.6])
            w.side(B, door[0], y1, y1 + 0.16, F, door[3], 1, 0.5); w.side(B, door[1], y1, y1 + 0.16, F, door[3], -1, 0.5)
            w.flat(B, door[0], door[1], y1, y1 + 0.16, door[3], -1, 0.4)
            door_leaf(w, door[0], door[1], F, door[3], y1 + 0.16, flip=s > 0)
        else:
            w.front(B, *cols, 0, Z, y1, [0.86, 0.6])
        a, b = s * pc - ph, s * pc + ph
        framed_tiles(w, kind, a, b, F + 0.3 if gate else 2.8, 7.3, y1, not gate)
        framed_tiles(w, kind, a, b, 7.65, 8.6, y1, not gate)
        for z in bands:
            if gate or z > 2.8:
                w.band(cols[0], a, z, y1); w.band(b, cols[1], z, y1)
            else:
                w.band(*cols, z, y1)
        w.side(B, s * nx, y1, y1 + 0.2, 0, nz, -s, [0.8, 0.5])
        for z in bands:
            w.band_side(s * nx, y1, y1 + 0.2, z, -s)
        lo, hi = sorted((s * r, s * nx))
        lo, hi = (lo - 0.006, hi) if s > 0 else (lo, hi + 0.006)
        w.tiles(COBALT if gate else STAR, lo, hi, F, zs, y1 + 0.2, 0.9)
        w.side(B, s * r, y1 + 0.2, y1 + 0.42, F, zs, -s, 0.55)
    w.front(B, -nx, nx, nz, nz + 0.27, y1, 0.8, header=nz)
    w.front(B, -nx, nx, nz + 0.27, Z, y1, [0.8, 0.6])
    framed_tiles(w, kind, -nx + 0.08, nx - 0.08, 7.65, 8.6, y1, not gate)
    w.flat(B, -nx, nx, y1, y1 + 0.2, nz, -1, 0.4)
    pts = arc(0, zs, r, 1.35, 12, 0.36)
    spandrel(w, None, -nx, nx, nz, pts, y1 + 0.2, kind=CHECK if gate else STAR)
    if gate:
        strip(w, None, pts, grow(pts, 0.17), y1 + 0.19, kind=COBALT)
    reveal(w, B, pts, y1 + 0.2, y1 + 0.42, 0.5)
    tall_glazing(w, pts, F, y1 + 0.42, not gate)
    threshold(w, rx, y0, F)
    core(w, hw - 0.05, F, H - 0.5)
    pier_solids(w, [(X, half, y0, 0.0), (r, X, y1, 0.0)])
    # Lower piers that fill the rest of the traced edge and carry the lower turrets.
    for s in (-1, 1):
        a, b = sorted((s * hw, s * half))
        w.front(B, a, b, 0, low, -0.18); w.side(B, s * half, -0.18, 2.4, 0, low, s)
        w.flat(B, *sorted((s * (hw - 0.1), s * (hw + 1.4))), -0.18, 1.2, low + 0.002, 1)
        for z in bands:
            w.band(a, b, z, -0.18); w.band_side(s * half, -0.18, 2.4, z, s)
        turret(w, s * (hw + 0.54), 0.36, low)
        turret(w, s * (hw - 0.52), y0 + 0.46, H)
        # Black rain pipe in the corner, with its hopper under the parapet and a shoe at the foot.
        pipe(w, s * (hw + 0.12), 0.12, low - 0.35, -0.18, 0.06, "dark")
        w.box("paint", s * (hw + 0.12) - 0.1, s * (hw + 0.12) + 0.1, -0.36, -0.18, low - 0.5, low - 0.24, tint("dark"), skip="K")
        for z in (1.4, 3.6, 5.8, 7.9):
            w.box("paint", s * (hw + 0.12) - 0.1, s * (hw + 0.12) + 0.1, -0.21, -0.18, z, z + 0.05, tint("dark"), skip="KTB")
    scallops(w, -hw + 1.05, hw - 1.05, H, st["scallop"], y0, y0 + 0.28)
    floodlight(w, 0.37, H + 0.57, y0 + 0.1)
    sx, pier = p["signSide"], (hw + rx) / 2
    block_sign(w, sx * pier, 3.0, y0, p["sign"])
    camera_notice(w, -sx * (pier + 0.05), 3.15, y0)
    cctv(w, -sx * (rx + 0.35), 4.6, y0)
    for s in (-1, 1):
        MAN["lamps"].append(lantern(w, s * (pc if gate else pier - 0.35), 2.95 if gate else 3.9, y1 - 0.02 if gate else y0))
    if p["steps"]:
        steps(w, hw * 0.98, 1.9, y0, F)
        for s in (-1, 1):
            urn(w, s * 2.75, y0 - 0.5, F)
            x, z = w.world(s * 2.75, y0 - 0.5)
            MAN["plants"].append({"kind": "ladypalm", "x": round(x, 2), "z": round(z, 2), "y": F + 0.7, "s": 0.78})
            MAN["solids"].append(solid(x, z, 0.7, 0.7, 1.2, 0, F))


def steps(w, half, depth, y0, F, n=4, tread=0.32):
    """Marble landing with n equal steps on three sides."""
    for i in range(n):
        g, z1 = (n - 1 - i) * tread, F * (i + 1) / n
        z0, a, b = z1 - F / n, half + g, y0 - depth - g
        w.front("marble", -a, a, z0, z1, b, 0.85)
        for s in (-1, 1):
            w.side("marble", s * a, b, y0 + 0.4, z0, z1, s, 0.85)
        inner, back = (a - tread, b + tread) if i < n - 1 else (0, y0 + 0.02)
        w.flat("marble", -a, a, b, back, z1)
        if i < n - 1:
            for s in (-1, 1):
                w.flat("marble", *sorted((s * a, s * inner)), back, y0 + 0.4, z1)
        MAN["walk"].append({"polygon": [[round(v, 3) for v in w.world(x, y)] for x, y in ((-a, b), (a, b), (a, 0.2), (-a, 0.2))], "y": round(z1, 4)})


def cream_portal(w, p, st, edge, block):
    """Three-storey portal with cream panels and a turquoise framed niche (ids B, C, D)."""
    F, H, hw, bands, low, sh = block["floor"], p["height"], p["half"], st["bands"], st["top"], p["shoulder"]
    k = H / 12.4
    y0, y1 = -1.0, -0.56
    rx, zr = hw * 0.72, 10.8 * k
    mass(w, hw, y0, 4.0, H, low, rx, zr, bands)
    X, Z = recess_frame(w, y0, y1, rx, zr, 0.14, bands)
    nx, nz, r, zs = 1.72, 9.1 * k, 1.42, 7.3 * k
    pc, ph = (nx + X) / 2, min(0.42, (X - nx) / 2 - 0.12)
    cream = tint("panel")
    for s in (-1, 1):
        a, b = sorted((s * nx, s * X))
        w.front(B, a, b, 0, Z, y1, [0.86, 0.6])
        for za, zb in ((0.6, 3.95), (4.3, 5.2), (5.6, 9.1), (9.35, 10.4)):
            w.front("paint", s * pc - ph, s * pc + ph, max(za * k, F + 0.15), zb * k, y1 - 0.02, tint("panel", 0.93))
        w.side(B, s * nx, y1, y1 + 0.16, 0, nz, -s, [0.8, 0.5])
        a, b = sorted((s * (r - 0.006), s * nx))
        w.tiles(STAR, a, b, F, zs, y1 + 0.16, 0.9)
        w.side("paint", s * r, y1 + 0.16, y1 + 0.54, F, zs, -s, tint("cream", 0.62))
    w.front(B, -nx, nx, nz, Z, y1, [0.8, 0.6])
    w.front("paint", -nx + 0.1, nx - 0.1, 9.35 * k, 10.4 * k, y1 - 0.02, tint("panel", 0.93))
    w.flat(B, -nx, nx, y1, y1 + 0.16, nz, -1, 0.4)
    pts = arc(0, zs, r, 1.3, 10, 0.36)
    spandrel(w, None, -nx, nx, nz, pts, y1 + 0.16, kind=STAR)
    reveal(w, "paint", pts, y1 + 0.16, y1 + 0.54, tint("cream", 0.55))
    # Cream back wall with a triple arched window over a balcony, and the door.
    yc, wall = y1 + 0.54, tint("cream", 0.86)
    door_top = F + OPEN_H + 0.09
    w.front("paint", -r, r, door_top, zs, yc, wall)
    for s in (-1, 1):
        w.front("paint", *sorted((s * (OPEN + 0.1), s * r)), F, door_top, yc, wall)
    put("paint", w.m, [(x, yc, z) for x, z in pts], (0, -1, 0), tint("cream", 0.6))
    zw = 6.05 * k
    for cx, rr, head in ((-0.86, 0.34, 7.05 * k), (0, 0.46, 7.45 * k), (0.86, 0.34, 7.05 * k)):
        a = arc(cx, head, rr, rr * 1.15, 5, 0.35)
        put("glass_lit", w.m, [(cx - rr, yc - 0.03, zw), (cx + rr, yc - 0.03, zw), *[(x, yc - 0.03, z) for x, z in a]], (0, -1, 0))
        strip(w, "paint", grow(a, -0.05), grow(a, 0.06), yc - 0.06, tint("frame"))
        for q in (cx - rr, cx + rr):
            w.front("paint", q - 0.055, q + 0.055, zw, head, yc - 0.06, tint("frame"))
        w.front("paint", cx - rr, cx + rr, zw + 0.5, zw + 0.56, yc - 0.06, tint("frame"))
    if p["balcony"] == "stone":
        stone_balcony(w, zw - 0.68, y0 - 0.3, yc)
    elif p["balcony"] == "stepped":
        stepped_balcony(w, r - 0.08, zw - 0.5, y1 - 0.3, yc)
    else:
        w.box("paint", -r - 0.1, r + 0.1, y1 - 0.12, yc, zw - 0.42, zw - 0.06, tint("cream"), skip="KLR")
        w.box("paint", -r + 0.3, r - 0.3, y1 + 0.1, yc, zw - 0.7, zw - 0.42, tint("cream", 0.8), skip="KT")
    if p.get("medallion"):
        for rad, y, c in ((0.46, 0.012, tint("grey")), (0.38, 0.02, tint("trim")), (0.16, 0.028, tint("grey"))):
            put("paint", w.m, [(rad * math.cos(math.tau * i / 20), yc - y, 4.55 + rad * math.sin(math.tau * i / 20)) for i in range(20)], (0, -1, 0), c)
    open_doorway(w, F, yc, p["doorKind"] == "wood")
    threshold(w, rx, y0, F)
    core(w, hw - 0.05, F, H - 0.5)
    pier_solids(w, [(X, hw, y0, 0.0), (r, X, y1, 0.0)])
    for s in (-1, 1):
        MAN["lamps"].append(lantern(w, s * (rx + 0.4), 3.3, y0))
    pier = (hw + rx) / 2
    block_sign(w, p["signSide"] * pier, 2.85, y0, p["sign"])
    camera_notice(w, -p["signSide"] * pier, 2.85, y0)
    cctv(w, p["signSide"] * (pier - 0.1), 3.7, y0)
    floodlight(w, -rx * 0.8, H + 0.02, y0 + 0.2)
    if p.get("pierNiche"):
        for s in (-1, 1):
            blind_niche(w.at(0, y0 - OUTER), s * pier, p["pierNiche"])
    for s in (-1, 1):  # flanking piers
        if sh:
            q = w.at(s * (hw + sh / 2)); a = sh / 2
            top = low + 0.35
            y = -0.62
            f = q.at(0, y - OUTER)
            if p.get("grille"):
                tall_grille(f, 0, -a, a, 0, top, bands)
            else:
                plain_zone(f, -a, a, 0, top, bands, slit=s * (a - 0.8))
            for d_ in (-1, 1):
                q.side(B, d_ * a, y, 3.0, 0, top, d_)
            q.front(B, -a, a, low - 0.6, top, 3.0, back=True); q.front("paint", -a, a, 0, top - 0.3, 0.42, tint("dark"))
            q.flat("paint", -a, a, y, 3.0, top, 1, tint("coping"))
            if p.get("niche"):
                blind_niche(f, -s * 0.5, 4.7)
        else:
            end_pier(w, s, hw, edge / 2 + 0.03, low, bands)


def end_pier(w, s, hw, half, low, bands):
    """Lower brick beside a portal that fills the rest of the traced edge (side s)."""
    a, b = sorted((s * hw, s * half))
    w.front(B, a, b, 0, low, -0.18); w.side(B, s * half, -0.18, 2.4, 0, low, s); w.flat("paint", a, b, -0.18, 2.4, low, 1, tint("coping"))
    for z in bands:
        w.band(a, b, z, -0.18); w.band_side(s * half, -0.18, 2.4, z, s)


COURT3 = {"top": 7.8, "arch": 6.4, "spring": 4.7, "window": (1.2, 8.8, 10.2), "panels": (1.52, 2.4, 8.9, 10.42)}


def court_portal(w, p, st, edge, block):
    """Garden portal of block D (id D, courtyard video): a dark glazed arch in blue tiles between pale aqua panels, a
    blue lattice window with three small arches above it, and a blind niche on each pier. Heights are read against the
    blue bands. Doorway, floor and colliders are those of `cream_portal`."""
    F, H, hw, bands, low = block["floor"], p["height"], p["half"], st["bands"], st["top"]
    y0, y1, half = -1.0, -0.56, edge / 2 + 0.03
    rx, zr, nz, zs = hw * 0.72, COURT3["top"], COURT3["arch"], COURT3["spring"]
    hx, sill, head = COURT3["window"]
    inner = [z for z in bands if z < zr - 0.3]             # the highest band runs over the brick above the recess
    mass(w, hw, y0, 4.0, H, low, rx, zr, bands, COURT3["window"])
    X, Z = recess_frame(w, y0, y1, rx, zr, 0.14, inner)
    nx, r = 1.62, 1.42
    pc, ph = (nx + X) / 2, 0.43
    for s in (-1, 1):
        cols = sorted((s * nx, s * X))
        a, b = s * pc - ph, s * pc + ph
        w.front(B, *cols, 0, Z, y1, [0.86, 0.6])
        for lo, hi in ((F + 0.12, 2.28), (2.62, nz + 0.05), (6.74, 7.48)):
            w.tiles(AQUA, a, b, lo, hi, y1 - 0.012)
        for z in inner:
            if z < 2.6:
                w.band(*cols, z, y1)
            else:
                w.band(cols[0], a, z, y1); w.band(b, cols[1], z, y1)
        w.side(B, s * nx, y1, y1 + 0.2, 0, nz, -s, [0.8, 0.5])
        for z in inner:
            w.band_side(s * nx, y1, y1 + 0.2, z, -s)
        lo, hi = sorted((s * (r - 0.006), s * nx))
        w.tiles(STAR, lo, hi, F, zs, y1 + 0.2, 0.95)
        w.side(B, s * r, y1 + 0.2, y1 + 0.54, F, zs, -s, 0.5)
    w.front(B, -nx, nx, nz, nz + 0.27, y1, 0.8, header=nz)
    w.front(B, -nx, nx, nz + 0.27, Z, y1, [0.8, 0.6])
    w.tiles(AQUA, -nx + 0.12, nx - 0.12, 6.74, 7.48, y1 - 0.012)
    w.flat(B, -nx, nx, y1, y1 + 0.2, nz, -1, 0.4)
    pts = arc(0, zs, r, 1.28, 12, 0.36)
    spandrel(w, None, -nx, nx, nz, pts, y1 + 0.2, kind=STAR)
    reveal(w, B, pts, y1 + 0.2, y1 + 0.54, 0.45)
    tall_glazing(w, pts, F, y1 + 0.54, False)
    threshold(w, rx, y0, F)
    core(w, hw - 0.05, F, H - 0.5)
    pier_solids(w, [(X, hw, y0, 0.0), (r, X, y1, 0.0)])
    # Brick courses that stand out over the recess and over the lattice window.
    for x, z in ((rx + 0.12, zr + 2 * HEADER), (hx + 0.22, head + 0.16)):
        w.box(B, -x, x, y0 - 0.07, y0, z, z + HEADER, 0.92, skip="K", header=z)
    # Lattice window: three narrow arches in a sheet of blue tiles, two whole tiles wide between them.
    yl, q, step, blue = y0 + 0.16, 0.24, 0.8, (0.01, 0.09, 0.17)
    for s in (-1, 1):
        w.side(B, s * hx, y0, yl, sill, head, -s, [0.8, 0.55])
    w.flat(B, -hx, hx, y0, yl, head, -1, 0.4); w.flat(B, -hx, hx, y0, yl, sill, 1, 0.85)
    foot, spring = sill + 0.12, head - 0.56
    w.tiles(STAR, -hx, hx, sill, foot, yl, origin=(0, 0))
    for c in (-step, 0.0, step):
        for a, b in ((c - step / 2, c - q), (c + q, c + step / 2)):
            w.tiles(STAR, a, b, foot, spring, yl, origin=(0, 0))
        top = arc(c, spring, q, 0.36, 4)
        spandrel(w, None, c - step / 2, c + step / 2, head, top, yl, kind=STAR, origin=(0, 0))
        reveal(w, "paint", top, yl, yl + 0.12, blue)
        for s in (-1, 1):
            w.side("paint", c + s * q, yl, yl + 0.12, foot, spring, -s, blue)
        w.flat("paint", c - q, c + q, yl, yl + 0.12, foot, 1, blue)
        pane(w, [(c - q, foot), (c + q, foot), *top], yl + 0.12, 0.0)
    xa, xb, za, zb = COURT3["panels"]
    for s in (-1, 1):
        a, b = sorted((s * xa, s * xb))
        w.tiles(AQUA, a, b, za, zb, y0 - 0.012)
        for z in bands:
            if za < z < zb:  # the band runs from the pier to the panel and on to the window
                w.band(*sorted((s * xb, s * rx)), z, y0); w.band(*sorted((s * hx, s * xa)), z, y0)
        end_pier(w, s, hw, half, low, bands)
    pier, sx = (hw + rx) / 2, p["signSide"]
    front = w.at(0, y0 - OUTER)
    for s in (-1, 1):
        blind_niche(front, s * pier, 4.95, 0.7)
        MAN["lamps"].append(lantern(w, s * (rx + 0.3), 2.95, y0))
    block_sign(w, sx * pier, 3.75, y0, p["sign"])
    camera_notice(w, -sx * pier, 3.7, y0)
    cctv(w, sx * (hw - 0.2), 4.22, y0)
    floodlight(w, -rx * 0.8, H + 0.02, y0 + 0.2)


def blind_niche(w, x, z, W=0.8):
    """Small pointed blind niche standing on a stepped brick bracket."""
    y = OUTER
    pts = arc(x, z + 0.75, W / 2 - 0.12, 0.4, 5)
    put(B, w.m, [(x - W / 2 + 0.12, y - 0.015, z), (x + W / 2 - 0.12, y - 0.015, z), *[(a, y - 0.015, b) for a, b in pts]], (0, -1, 0), 0.42)
    strip(w, B, pts, grow(pts, 0.13), y - 0.07, 1.0)
    for s in (-1, 1):
        w.box(B, *sorted((x + s * (W / 2 - 0.12), x + s * (W / 2 + 0.01))), y - 0.07, y, z, z + 0.75, 1.0, skip="KTB")
    for i, (q, d) in enumerate(((0.52, 0.16), (0.36, 0.11), (0.2, 0.06))):
        w.box(B, x - q * W / 0.8, x + q * W / 0.8, y - d, y, z - 0.15 * (i + 1), z - 0.15 * i, 0.92, skip="K")


def stone_balcony(w, z, yf, yb):
    """Pierced red sandstone balcony with ball finials."""
    c, a, h = tint("sand"), 1.75, 0.78
    w.box("paint", -a, a, yf, yb, z - 0.22, z - 0.04, c, skip="K")
    w.box("paint", -a + 0.3, a - 0.3, yf + 0.25, yb, z - 0.45, z - 0.22, tint("sand", 0.8), skip="KT")
    w.tiles(JALI, -a, a, z - 0.04, z + h, yf + 0.03)
    w.front("paint", -a, a, z - 0.04, z + h, yf + 0.05, tint("sand", 0.6), back=True)
    for s in (-1, 1):
        w.tiles_side(JALI, s * (a - 0.03), yf, yb - 0.5, z - 0.04, z + h, s)
        for x in (s * (a - 0.06), s * a * 0.33):
            w.box("paint", x - 0.07, x + 0.07, yf - 0.02, yf + 0.12, z - 0.04, z + h + 0.12, c, skip="B")
        lathe(w.at(s * (a - 0.06), yf + 0.05, z + h + 0.12), "paint", [(0.05, 0), (0.05, 0.05), (0.12, 0.13), (0.12, 0.2), (0.06, 0.28), (0, 0.33)], 8, c, smooth_group())
    w.box("paint", -a - 0.03, a + 0.03, yf - 0.03, yf + 0.1, z + h, z + h + 0.08, c, skip="")


def stepped_balcony(w, a, z, yf, yb):
    """Low pierced sandstone rail with ball finials on a cream base that runs back in steps (block C, courtyard video).
    a = half width, z = foot of the rail."""
    c, h = tint("sand"), 0.42
    w.tiles(JALI, -a, a, z, z + h, yf + 0.03)
    w.front("paint", -a, a, z, z + h, yf + 0.05, tint("sand", 0.6), back=True)
    for s in (-1, 1):
        w.tiles_side(JALI, s * (a - 0.03), yf, yb, z, z + h, s)
        x = s * (a - 0.06)
        w.box("paint", x - 0.07, x + 0.07, yf - 0.02, yf + 0.12, z, z + h + 0.1, c, skip="B")
        lathe(w.at(x, yf + 0.05, z + h + 0.1), "paint", [(0.05, 0), (0.05, 0.04), (0.1, 0.11), (0.1, 0.17), (0.05, 0.23), (0, 0.27)], 8, c, smooth_group())
    w.box("paint", -a - 0.02, a + 0.02, yf - 0.03, yf + 0.1, z + h, z + h + 0.07, c)
    for i in range(6):  # a slab, then five thinner courses, each a little shorter and further back
        d, top = 0.075 * i, z - (0.13 + 0.075 * (i - 1) if i else 0)
        w.box("paint", -a - 0.04 + d, a + 0.04 - d, yf - 0.05 + d, yb, top - (0.075 if i else 0.13), top, tint("cream", 1.0 if i % 2 == 0 else 0.86), skip="K" if i == 0 else "KT")


def wide_window(w, F, y, half, z1):
    """Dark-framed window over the whole width of a recess: four tall panes under a row of small ones."""
    z0, zt, f = F + 0.12, z1 - 0.62, tint("frame")
    pane(w, [(-half, z0), (half, z0), (half, z1), (-half, z1)], y + 0.03, 0.0)
    w.box("marble", -half, half, y - 0.1, y + 0.03, F, z0, 0.9, skip="KB")
    for i in range(5):
        x, t = -half + half * i / 2, 0.05 if 0 < i < 4 else 0.08
        w.box("paint", max(-half, x - t), min(half, x + t), y - 0.06, y + 0.03, z0, z1, f, skip="KTB")
    for z in (z0 + 0.04, zt, z1 - 0.04):
        w.box("paint", -half, half, y - 0.05, y + 0.03, z - 0.04, z + 0.04, f, skip="KLR")


def library_portal(w, p, st, edge, block):
    F, H, hw, bands = block["floor"], p["height"], p["half"], st["bands"]
    y0, y1 = -1.0, -0.52
    rx, zr = 2.55, 7.75
    mass(w, hw, y0, p["depth"], H, H, rx, zr, bands)
    X, Z = recess_frame(w, y0, y1, rx, zr, 0.1, bands)
    r, zs = 1.75, 5.55
    for s in (-1, 1):
        a, b = sorted((s * (r + 0.24), s * X))
        w.front(B, a, b, 0, Z, y1, 0.85); framed_tiles(w, AQUA, a + 0.05, b - 0.05, F + 0.25, Z - 0.2, y1)
        w.tiles(STAR, *sorted((s * (r - 0.006), s * (r + 0.24))), F, zs, y1, 0.95)
        w.side(B, s * r, y1, y1 + 0.5, F, zs, -s, 0.62)
    pts = arc(0, zs, r, 1.6, 12, 0.38)
    spandrel(w, None, -r - 0.24, r + 0.24, Z, pts, y1, kind=STAR)
    reveal(w, B, pts, y1, y1 + 0.5, 0.5)
    yc = y1 + 0.5
    top = F + OPEN_H + 0.09
    w.front(B, -r, r, top, zs, yc, [0.88, 0.7])
    if not p.get("window"):
        for s in (-1, 1):
            a, b = sorted((s * (OPEN + 0.12), s * r))
            w.front(B, a, b, 0, F, yc, 0.88)
            pane(w, [(a, F), (b, F), (b, top), (a, top)], yc + 0.03, 0.0)
            for z in (F + 0.04, F + 1.1, top - 0.04):
                w.box("paint", a, b, yc - 0.05, yc + 0.03, z - 0.04, z + 0.04, tint("frame"), skip="KLR")
    put(B, w.m, [(x, yc, z) for x, z in pts], (0, -1, 0), 0.6)
    head = arc(0, 5.85, 0.8, 0.75, 6, 0.3)
    arch_window(w.at(0, yc - 0.04), head, 4.35, 0.0, 0.0)
    strip(w, B, grow(head, 0.0), grow(head, HEADER), yc - 0.03)
    w.box(B, -1.0, 1.0, yc - 0.3, yc, 4.1, 4.3, 1.0, skip="K", header=4.1); w.box(B, -0.8, 0.8, yc - 0.18, yc, 3.95, 4.1, 0.8, skip="KT")
    letters(w, p["letters"], 0, yc - 0.03, 3.42, 0.34, tint("steel"))
    if p.get("window"):
        wide_window(w, F, yc, r, top)
        w.front("paint", -OPEN - 0.2, OPEN + 0.2, 0, top, 0.12, tint("dark"))
    else:
        open_doorway(w, F, yc)
    threshold(w, rx, y0, F)
    core(w, hw - 0.05, F, H - 0.5)
    pier_solids(w, [(X, hw, y0, 2.4), (r, X, y1, 2.4), (0 if p.get("window") else OPEN + 0.15, r, yc, 2.4)])
    w.front(B, -hw, hw, H - 0.02, H, y0 - 0.05)
    scallops(w, -hw, hw, H, st["scallop"], y0, y0 + 0.28)
    for s in (-1, 1):
        if s != p["signSide"]:
            MAN["lamps"].append(lantern(w, s * (rx + 0.5), 3.1, y0))
    block_sign(w, p["signSide"] * (hw + rx) / 2, 2.95, y0, p["sign"])


# ---------------------------------------------------------------- the modern block (id F)
# Everything painted lands in `wall_f`, glazing in `glass_green` with uv counted in panes (the shader draws the
# bars), rails in `steel_f`. Storeys are 3.9 m, read off the photos with the teal bands as the ruler.
CREAM, SHADE, SOFFIT = tint("cream_f"), tint("cream_f", 0.7), tint("cream_f", 0.52)
BAR, TEAL, SKIRT = tint("frame", 0.9), tint("teal_f"), tint("skirt_f")


def glaze(w, pts, y, nx, nz, mat="glass_green"):
    """Glass polygon (x, z) divided into nx by nz panes."""
    xs, zs = [p[0] for p in pts], [p[1] for p in pts]
    x0, z0, sx, sz, k = min(xs), min(zs), max(xs) - min(xs), max(zs) - min(zs), RNG.randrange(40) * 8
    put(mat, w.m, [(x, y, z) for x, z in pts], (0, -1, 0), 1.0, [((x - x0) / sx * nx + k, (z - z0) / sz * nz) for x, z in pts])


def box_glass(w, x0, x1, z0, z1, y, nx, nz):
    glaze(w, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], y, nx, nz)


def holed(w, mat, x0, x1, z0, z1, y, rects, col):
    """Wall face minus rectangles (x0, x1, z0, z1)."""
    cuts = sorted({z0, z1, *[min(max(v, z0), z1) for q in rects for v in q[2:]]})
    for a, b in zip(cuts, cuts[1:]):
        x = x0
        for q in sorted(q for q in rects if q[2] < (a + b) / 2 < q[3]):
            w.front(mat, x, q[0], a, b, y, col); x = q[1]
        w.front(mat, x, x1, a, b, y, col)


def teal(w, x0, x1, z, y):
    """Dark teal tile band of the modern block; the shader draws its pattern."""
    w.front("paint", x0, x1, z - 0.11, z + 0.11, y - 0.012, TEAL)


def teal_side(w, x, y0, y1, z, d):
    w.side("paint", x + 0.012 * d, y0 - 0.012, y1, z - 0.11, z + 0.11, d, TEAL)


def stepped(w, mat, pts, sill, y, dx, dy, end, n, col, dark, foot=0.0, bands=()):
    """Frame of an opening that steps inwards n times: pts runs from the right springing over the head to the left
    one. Outer steps reach `foot` lower each, as at the real sills. Returns the opening left for the glass."""
    zs, floor = pts[0][1], sill - foot * n
    for i in range(n + 1):
        yy, z = y + i * dy, sill - foot * (n - i)
        to = end if i == n else yy + dy
        reveal(w, mat, pts, yy, to, dark)
        inner = grow(pts, -dx)
        for s, k in ((1, 0), (-1, -1)):
            x = pts[k][0]
            w.side(mat, x, yy, to, z, zs, -s, dark)
            for b in bands:
                if b < zs:
                    teal_side(w, x, yy, to, b, -s)
            if i == n:
                continue
            a, b_ = sorted((inner[k][0], x))
            if mat == B:                         # brick ends, some of them tan, along the edge of every step
                e = inner[k][0] + s * QUOIN
                w.quoin(*sorted((inner[k][0], e)), z, zs, to, col); w.front(mat, *sorted((e, x)), z, zs, to, col)
            else:
                w.front(mat, a, b_, z, zs, to, col)
            for b in bands:
                if b < zs:
                    teal(w, a, b_, b, to)
            if foot:
                w.flat(mat, a, b_, y, to, z, 1, col); w.front(mat, a, b_, floor, z, y, col)
                w.side(mat, inner[k][0], y, to, z, z + foot, s, dark)
        if i < n:
            strip(w, mat, inner, pts, to, TOOTH(col) if mat == B else col)
            pts = inner
    w.flat(mat, pts[-1][0], pts[0][0], y, end, sill, 1, col)
    if foot:
        w.front(mat, pts[-1][0], pts[0][0], floor, sill, y, col)
    return pts


def frame_of(x0, x1, z1):
    """Outline of a square opening for `stepped`."""
    return [(x1, z1 - 0.6), (x1, z1), (x0, z1), (x0, z1 - 0.6)]


def hollow(w, x0, x1, z0, z1, y0, y1, col="cream_f"):
    """Sides, top and floor of a recess."""
    w.side("paint", x0, y0, y1, z0, z1, 1, tint(col, 0.72)); w.side("paint", x1, y0, y1, z0, z1, -1, tint(col, 0.72))
    w.flat("paint", x0, x1, y0, y1, z1, -1, tint(col, 0.5)); w.flat("paint", x0, x1, y0, y1, z0, 1, tint(col, 0.9))


def tube(w, mat, pts, r, n, col=1.0):
    """Round bar along points, shaded smoothly, open at both ends."""
    g, rows = smooth_group(), []
    for i, p in enumerate(pts):
        d = [(Vector(b) - Vector(a)).normalized() for a, b in zip(pts[max(0, i - 1):i + 1], pts[max(0, i - 1) + 1:i + 2])]
        t = (d[0] + d[-1]).normalized()
        side = t.cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
        up, k = side.cross(t), 1 / max(0.5, t.dot(d[0]))
        rows.append([(Vector(p) + side * (r * k * math.cos(math.tau * j / n)) + up * (r * math.sin(math.tau * j / n)), side * math.cos(math.tau * (j + 0.5) / n) + up * math.sin(math.tau * (j + 0.5) / n)) for j in range(n)])
    for a, b in zip(rows, rows[1:]):
        for j in range(n):
            k = (j + 1) % n
            put(mat, w.m, [a[j][0], a[k][0], b[k][0], b[j][0]], tuple(a[j][1]), col, smooth=g)


def rail(w, pts, h=0.9, every=1.3, bars=4, balls=(), solid_from=None):
    """Steel rail on a base line of (x, y, z) points: round top bar, thin bars and posts; `balls` = ends with a tall
    post and a ball. solid_from = height its collider starts at (None: no collider)."""
    lift = lambda k: [(x, y, z + k) for x, y, z in pts]
    tube(w, "steel_f", lift(h), 0.028, 6)
    for i in range(bars):
        tube(w, "steel_f", lift(0.12 + (h - 0.24) * i / max(1, bars - 1)), 0.009, 3)
    for k, (a, b) in enumerate(zip(pts, pts[1:])):
        L = math.dist(a, b)
        n = max(1, round(L / every))
        for i in range(n + (k == len(pts) - 2)):
            x, y, z = (Vector(a).lerp(Vector(b), i / n))
            end = (k == 0 and i == 0 and 0 in balls) or (i == n and 1 in balls)
            tube(w, "steel_f", [(x, y, z - 0.03), (x, y, z + h + (0.14 if end else 0))], 0.024 if end else 0.017, 4)
            if end:
                lathe(w.at(x, y, z + h + 0.12), "steel_f", [(0.0, 0), (0.042, 0.03), (0.042, 0.06), (0, 0.095)], 6, 1.0, smooth_group())
        if solid_from is not None:
            x, z = w.world((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            turn_ = w.at(0, 0, 0, math.atan2(b[1] - a[1], b[0] - a[0]))
            MAN["solids"].append(solid(x, z, math.dist(a[:2], b[:2]), 0.08, max(a[2], b[2]) + h - solid_from, yaw_of(turn_), solid_from))


def cornice(w, st, x0, x1, t0=0.0, t1=0.0, caps=(False, False), base=None):
    """Two small mouldings, a sloping plaster band that leans out, and a thin lip."""
    top = base or st["wall"]
    prof = [(0.30, top - 0.3), (0.37, top - 0.3), (0.37, top - 0.14), (0.44, top - 0.14), (0.44, top), (0.40, top), (1.12, top + 1.2), (1.2, top + 1.2), (1.2, top + 1.45), (-0.05, top + 1.45)]
    for i, ((a, za), (b, zb)) in enumerate(zip(prof, prof[1:])):
        col = tint("plaster_f") if i == 5 else SOFFIT if zb == za and b > a else CREAM
        put("paint", w.m, [(x0 - a * t0, -a, za), (x1 + a * t1, -a, za), (x1 + b * t1, -b, zb), (x0 - b * t0, -b, zb)], (0, -(zb - za), a - b), col)
    for on, x, d in ((caps[0], x0, -1), (caps[1], x1, 1)):
        if on:
            put("paint", w.m, [(x, -o, z) for o, z in prof], (d, 0, 0), tint("plaster_f", 0.85))


def plinth(w, st, a0, a1, windows=()):
    """Black skirting, cream base and small basement windows with bars."""
    y, z1 = OUTER, st["plinth"]
    w.front("paint", a0, a1, 0, 0.14, y - 0.03, SKIRT); w.flat("paint", a0, a1, y - 0.03, y, 0.14, 1, SKIRT)
    holes = [(x - 0.75, x + 0.75, 0.32, 0.9) for x in windows]
    holed(w, "paint", a0, a1, 0.14, z1, y, holes, CREAM)
    for a, b, c, d in holes:
        hollow(w, a, b, c, d, y, y + 0.45); w.front("paint", a, b, c, d, y + 0.45, tint("dark", 0.5))
        for k in (0.35, 0.7):
            w.front("steel_f", a, b, c + (d - c) * k - 0.012, c + (d - c) * k + 0.012, y + 0.1)


def arch_bay(c, a, st, fine=True, end=0.25, sill=None, door=None):
    """Tall pointed glass wall in a stepped frame, centred on c, half width a (or left and right half widths).
    door = distance of a walk-through door from the middle."""
    al, ar = a if isinstance(a, tuple) else (a, a)
    z0, zs, rise, y, n = st["plinth"], st["spring"], st["rise"], OUTER, 3 if fine else 2
    r = min(al, ar) - st["pier"]
    pts = arc(0, zs, r, rise, 7 if fine else 5, 0.35)
    cap = zs + rise + 0.3
    c.front("paint", r, ar, z0, zs, y, CREAM); c.front("paint", -al, -r, z0, zs, y, CREAM)
    spandrel(c, "paint", -r, r, cap, pts, y, lambda *_: CREAM)
    c.front("paint", r, ar, zs, cap, y, CREAM); c.front("paint", -al, -r, zs, cap, y, CREAM)
    c.front("paint", -al, ar, cap, st["wall"], y, CREAM)
    for z in st["bands"]:
        teal(c, r, ar, z, y); teal(c, -al, -r, z, y)
    foot = 0.0 if sill or not fine else 0.16
    sill = sill or st["sill"]
    dy = (end - y) / (n + 1)
    pts = stepped(c, "paint", pts, sill, y, 0.17, dy, end, n, CREAM, SHADE, foot, st["bands"] if fine else ())
    c.front("paint", -r, r, z0, sill - foot * n, y, CREAM)
    q = pts[0][0]
    if door is None:
        glaze(c, [(-q, sill), (q, sill), *pts], end, 5, 9)
        return
    # The same glass wall with a walk-through door.
    d0, d1 = door - OPEN - 0.1, door + OPEN + 0.1
    zt, nx, nz, H = sill + OPEN_H + 0.09, 5, 9, max(p[1] for p in pts) - sill
    uv = lambda x, z: ((x + q) / (2 * q) * nx, (z - sill) / H * nz)
    for poly in ([(-q, sill), (d0, sill), (d0, zt), (-q, zt)], [(d1, sill), (q, sill), (q, zt), (d1, zt)], [(-q, zt), (q, zt), *pts]):
        put("glass_green", c.m, [(x, end, z) for x, z in poly], (0, -1, 0), 1.0, [uv(*p) for p in poly])


def loggia_bay(c, a, st, fine=True):
    """Four small windows, an open balcony and a big square window, from the top down."""
    z0, z1, y, q = st["plinth"], st["wall"], OUTER, a - 0.28
    b0, b1 = st["balcony"]
    small = [(-q + 0.15 + (2 * q - 0.3 - 1.0) * i / 3, -q + 0.15 + (2 * q - 0.3 - 1.0) * i / 3 + 1.0, z1 - 3.0, z1 - 1.3) for i in range(4)]
    mid, sill, head = (-q, q, b1 - 0.15, b1 + 1.8), st["sill"], b0 - 1.0
    n, foot = (3, 0.16) if fine else (2, 0.0)
    holed(c, "paint", -a, a, z0, z1, y, [*small, mid, (-q, q, sill - foot * n, head)], CREAM)
    for h in small:
        hollow(c, *h, y, 0.0); box_glass(c, *h, 0.0, 1, 1)
    hollow(c, *mid, y, 0.85); box_glass(c, *mid, 0.85, 6, 1)
    c.box("paint", -q, q, y - 0.06, y, mid[3], mid[3] + 0.16, CREAM, skip="K")
    pts = stepped(c, "paint", frame_of(-q, q, head), sill, y, 0.16, 0.11, 0.16, n, CREAM, SHADE, foot, st["bands"][:2] if fine else ())
    glaze(c, [(pts[-1][0], sill), (pts[0][0], sill), (pts[1][0], pts[1][1]), (pts[2][0], pts[2][1])], 0.16, 6, 5)
    c.box("paint", -a + 0.04, a - 0.04, -1.25, y, b0, b1, CREAM, skip="K")
    rail(c, [(-a + 0.1, y, b1), (-a + 0.1, -1.18, b1), (a - 0.1, -1.18, b1), (a - 0.1, y, b1)] if fine else [(-a + 0.1, -1.18, b1), (a - 0.1, -1.18, b1)], 0.8, 1.5 if fine else 2.6, 4 if fine else 2)
    for z in st["bands"]:
        teal(c, -a, -q, z, y); teal(c, q, a, z, y)


PLAN = {"arch": 6.0, "bay": 6.6}


def plan_of(e, west):
    """Order of arches (a) and loggia bays (b) on a side, and whether it was photographed (next to the brick portal)."""
    for s in (0, 1):
        if any(math.dist(e[s], q) < 0.1 for q in west):
            return ["arch", "arch", "bay"][:: 1 if s else -1], s
    L = math.dist(*e)
    return ["bay"] + ["arch", "bay"] * round((L - 7.6) / 12.6), None


def modern_wall(w, st, plan, side):
    """A whole side of arches and loggia bays. side = the end that touches the brick portal (None: neither)."""
    fine, a0, a1 = side is not None, -0.30 * w.t0, w.L + 0.30 * w.t1
    g0, g1 = (1.1, 0) if side == 0 else (0, 1.1) if side == 1 else (0, 0)       # the cornice stops short of the brick
    cornice(w, st, g0, w.L - g1, w.t0 * (g0 == 0), w.t1 * (g1 == 0), (g0 > 0, g1 > 0))
    w.front("paint", 0, g0, st["wall"], st["top"], OUTER, CREAM); w.front("paint", w.L - g1, w.L, st["wall"], st["top"], OUTER, CREAM)
    w.front("paint", 0, w.L, st["top"] - 0.6, st["top"], 0.05, CREAM, back=True)
    margin = 0.5
    k = (w.L - 2 * margin) / sum(PLAN[e] for e in plan)
    plinth(w, st, a0, a1, [(i + 0.5) * 3.1 for i in range(int(w.L / 3.1))] if fine else [])
    w.front("paint", a0, margin, st["plinth"], st["wall"], OUTER, CREAM); w.front("paint", w.L - margin, a1, st["plinth"], st["wall"], OUTER, CREAM)
    for z in st["bands"]:
        teal(w, a0, margin, z, OUTER); teal(w, w.L - margin, a1, z, OUTER)
    backing(w, st, 0, w.L)
    x = margin
    for e in plan:
        W = PLAN[e] * k
        (arch_bay if e == "arch" else loggia_bay)(w.at(x + W / 2), W / 2, st, fine)
        x += W


def backing(w, st, x0, x1, z0=0.0, z1=None):
    """Sheet behind everything, so hairline cracks between the wall parts never show the sky."""
    w.front("paint", x0, x1, z0, z1 or st["top"] - 0.6, 0.95, CREAM)


def corner_panel(w, st, x0, x1, side):
    """Plain wall with one column of windows inside a stepped frame; the windows stand at the `side` end."""
    z0, z1, y, bands = st["plinth"], st["wall"], OUTER, st["bands"]
    f0, f1, head, end = x0 + 0.9, x1 - 0.75, z1 - 0.55, OUTER + 0.24
    w.front("paint", x0, f0, z0, z1, y, CREAM); w.front("paint", f1, x1, z0, z1, y, CREAM); w.front("paint", f0, f1, head, z1, y, CREAM)
    pts = stepped(w, "paint", frame_of(f0, f1, head), z0, y, 0.16, 0.08, end, 2, CREAM, SHADE, 0.0, bands)
    a, b = pts[-1][0], pts[0][0]
    wa, wb = (b - 1.35, b - 0.05) if side > 0 else (a + 0.05, a + 1.35)
    rows = [(wa, wb, z - 1.05, z + 1.1) for z in bands] + [(wa, wb, st["wall"] - 2.5, st["wall"] - 0.85)]
    holed(w, "paint", a, b, z0, pts[1][1], end, rows, CREAM)
    for h in rows:
        hollow(w, *h, end, end + 0.14); box_glass(w, *h, end + 0.14, 1, 2)
    for z in bands:
        teal(w, x0, f0, z, y); teal(w, f1, x1, z, y); teal(w, a, wa, z, end); teal(w, wb, b, z, end)


def corbel(w, x, z, y):
    """Stepped bracket under a balcony."""
    for i, (d, h) in enumerate(((1.0, 0.22), (0.68, 0.2), (0.36, 0.2))):
        w.box("paint", x - 0.19, x + 0.19, y - d, y, z - 0.21 * i - h, z - 0.21 * i, tint("cream_f", 0.86), skip="KT")


def terrace_floor(w, ends, inner, out, yb, deep, f):
    """Pale beige slabs between grey bands, over the balcony and the recess behind it."""
    (p, q), (a, b), y = ends, inner, OUTER
    z = f + 0.004
    for x0, x1, y0, y1 in ((p, q, out, y), (a, b, y, deep)):
        w.flat("paint", x0, x1, y0, y1, z, 1, tint("band_f"))
    band, pitch = 0.24, 1.3
    n = round((q - p) / pitch)
    side = (q - p) / n
    for y0, y1 in ((out + 0.1, out + 1.2), (out + 1.2 + band, deep - 0.12)):
        for i in range(n):
            x0, x1 = p + side * i + band / 2, p + side * (i + 1) - band / 2
            if y1 > y:
                x0, x1 = max(x0, a + 0.05), min(x1, b - 0.05)
            if x1 - x0 > 0.15:
                w.flat("paint", x0, x1, y0, y1, z + 0.003, 1, tint("tile_f", (1.0, 0.95, 1.03)[i % 3]))


def balcony_centre(w, st, x0, x1, F):
    """The middle of the balcony side: two stacked balconies, a strip window above and windows on the terrace."""
    T = details("interiors")["terraces"]["F"]      # the same numbers the player walks on (src/systems/terrace.ts)
    y, S, top, mid = OUTER, T["storey"], st["top"], (x0 + x1) / 2
    pts = stepped(w, "paint", frame_of(x0 + 0.35, x1 - 0.35, st["wall"] - 0.1), st["plinth"], y, 0.17, 0.1, 0.05, 2, CREAM, SHADE, 0.0, st["bands"])
    w.front("paint", x0, x0 + 0.35, st["plinth"], top, y, CREAM); w.front("paint", x1 - 0.35, x1, st["plinth"], top, y, CREAM)
    w.front("paint", x0 + 0.35, x1 - 0.35, st["wall"] - 0.1, top, y, CREAM)
    w.box("paint", x0, x1, y - 0.07, 0.05, top - 0.16, top, CREAM, skip="B")
    w.front("paint", x0, x1, top - 0.6, top, 0.05, CREAM, back=True)
    for z in st["bands"]:
        teal(w, x0, x0 + 0.35, z, y); teal(w, x1 - 0.35, x1, z, y)
    a, b, yb = pts[-1][0], pts[0][0], 0.05
    f1, f2 = F + S, F + 2 * S
    # Terrace storey: two wide windows between piers.
    gap = (b - a - 2 * 3.5) / 3
    low = [(a + gap, a + gap + 3.5, F + 0.75, F + 3.05), (b - gap - 3.5, b - gap, F + 0.75, F + 3.05)]
    holed(w, "paint", a, b, st["plinth"], f1 - 0.35, yb, low, CREAM)
    for h in low:
        hollow(w, *h, yb, yb + 0.3); box_glass(w, *h, yb + 0.3, 4, 1)
        rail(w, [(h[0], yb + 0.06, h[2] - 0.05), (h[1], yb + 0.06, h[2] - 0.05)], 0.5, 1.75, 2)
    for z in st["bands"][:1]:
        teal(w, a, low[0][0], z, yb); teal(w, low[0][1], low[1][0], z, yb); teal(w, low[1][1], b, z, yb)
    # Two open storeys behind the balconies: terraces one can walk out on.
    deep, high, door = T["back"], T["height"], T["door"]
    assert math.dist((a, b), T["recess"]) < 0.05, (a, b)
    for f, ends in zip((f1, f2), T["balcony"]):
        head = f + high
        hollow(w, a, b, f, head, yb, deep)
        g0, g1 = door - OPEN - 0.12, door + OPEN + 0.12
        for s0, s1 in ((a, g0), (g1, b)):          # cream wall, brown below, a tall window right of the door
            wide = s1 - s0 > 3
            glass = [(s0 + 0.35, s1 - 0.6, f + 0.25, head - 0.35)] if wide else []
            holed(w, "paint", s0, s1, f + 1.05, head, deep - 0.01, glass, CREAM); holed(w, "paint", s0, s1, f, f + 1.05, deep - 0.01, glass, tint("brown_f"))
            for h in glass:
                box_glass(w, *h, deep - 0.005, 5, 1)
        w.front("paint", g0, g1, f + OPEN_H + 0.09, head, deep - 0.01, CREAM)
        open_doorway(w.at(door), f, deep - 0.01, dark="doorway_up")
        for s, x in ((1, a + 0.004), (-1, b - 0.004)):
            w.side("paint", x, yb, deep, f, f + 1.05, s, tint("brown_f", 0.8))
        cw, cd = T["column"]
        for x in T["columns"]:
            w.box("paint", x - cw / 2, x + cw / 2, deep - cd, deep, f + 1.05, head, tint("cream_f", 0.9), skip="KTB")
            w.box("paint", x - cw / 2, x + cw / 2, deep - cd, deep, f, f + 1.05, tint("brown_f", 0.9), skip="KTB")
        terrace_floor(w, ends, (a, b), -T["out"], yb, deep, f)
        for x, q in T["pots"]:
            p = w.at(x, q, f)
            lathe(p, "paint", [(0.12, 0), (0.17, 0.26), (0.2, 0.27), (0.2, 0.33), (0.15, 0.33), (0.0, 0.3)], 10, tint("maroon_f", 1.7), smooth_group())
            x_, z_ = p.world(0, 0)
            MAN["plants"].append({"kind": "ladypalm", "x": round(x_, 2), "z": round(z_, 2), "y": round(f + 0.28, 2), "s": 0.62})
        for x in (a + 2.2, b - 2.2):               # flat round lamps under the ceiling
            lathe(w.at(x, -0.6, head - 0.05), "paint", [(0.0, 0), (0.13, 0.01), (0.15, 0.05)], 10, tint("white"), smooth_group())
    w.front("paint", a, b, f1 + high, f2, yb, CREAM)
    z2, z3 = f2 + high, st["wall"] - 0.4
    s0, s1 = z3 - 2.35, pts[1][1] - 0.1
    holed(w, "paint", a, b, z2, pts[1][1], yb, [(a + 0.12, b - 0.12, s0, s1)], CREAM)
    hollow(w, a + 0.12, b - 0.12, s0, s1, yb, yb + 0.15); box_glass(w, a + 0.12, b - 0.12, s0, s1, yb + 0.15, 12, 1)
    for f, (p, q) in zip((f1, f2), T["balcony"]):
        out, lo, hi = -T["out"], f - 0.38, f + 0.62
        w.box("paint", p, q, out, y, lo, hi, CREAM, skip="B"); w.flat("paint", p, q, out, yb, lo, -1, SOFFIT)
        for x in (p + 0.35, mid, x1 - 0.1):
            corbel(w, x, lo, y)
        rail(w, [(p + 0.08, y, hi), (p + 0.08, out + 0.08, hi), (q - 0.08, out + 0.08, hi), (q - 0.08, y, hi)], 0.85, 1.3, 5)


def balcony_side(block, st):
    """The side towards the main road (photo set3-24): corner panel, arch with the door, balconies, arch, corner panel."""
    d, F = block["balconySide"], block["floor"]
    e, g = orient(d["edge"]), orient(d["wing"])
    i, j = EDGES.index(e), EDGES.index(g)
    m, L = wall_matrix(*e)
    w = Wall(m, L, turn(i), 0.0)
    m, K = wall_matrix(*g)
    v = Wall(m, K, 0.0, turn((j + 1) % len(EDGES)))
    p = next(q for q in block["portals"] if q["id"] == d["portal"])
    c, a, x1 = centre(p, e, "F"), d["arch"] / 2, d["centre"]
    left = c - a
    arch_bay(w.at(c), (a, x1 - c), st, True, -0.02, F + 0.02, 0.0); open_doorway(w.at(c), F, -0.02); threshold(w.at(c), OPEN + 0.3, OUTER - 0.05, F)
    lx, lz = w.world(c, OUTER - 1.2)
    MAN["lamps"].append([round(lx, 2), round(F + 3.1, 2), round(lz, 2)])
    # As on the photographed part: a corner panel beside the arch, and a bay with a balcony where the wall goes on.
    bay = left - d["panel"]
    if bay > 4:
        w.front("paint", 0, 0.5, st["plinth"], st["wall"], OUTER, CREAM); loggia_bay(w.at((bay + 0.5) / 2), (bay - 0.5) / 2, st)
        for z in st["bands"]:
            teal(w, 0, 0.5, z, OUTER)
    corner_panel(w, st, bay if bay > 4 else 0, left, 1); balcony_centre(w, st, x1, L, F)
    plinth(w, st, -0.30 * w.t0, L, [2.4]); w.front("paint", -0.30 * w.t0, 0, st["plinth"], st["wall"], OUTER, CREAM)
    cornice(w, st, 0, x1, w.t0, 0.0, (False, True)); w.front("paint", 0, x1, st["top"] - 0.6, st["top"], 0.05, CREAM, back=True)
    # West part, a little further back: the return wall of the jog, the second arch and the other corner panel.
    b = d["arch"] / 2 + 0.1
    q = v.m.inverted() @ w.m @ Vector((L, OUTER, 0))
    for z0, z1, o, col in ((0, st["top"], 0, tint("cream_f", 0.92)), *((z - 0.11, z + 0.11, 0.012, TEAL) for z in st["bands"])):
        v.quad("paint", [(q.x + o, q.y - o, z0), (o, OUTER, z0), (o, OUTER, z1), (q.x + o, q.y - o, z1)], (1, 0, 0), col, [(q.y, z0), (OUTER, z0), (OUTER, z1), (q.y, z1)])
    # The door stands off the middle of the arch, where the hall behind has room for it.
    o = centre({"entry": d["wingEntry"]}, g, "F")
    arch_bay(v.at(b), b, st, True, -0.02, F + 0.02, o - b); open_doorway(v.at(o), F, -0.02); threshold(v.at(o), OPEN + 0.3, OUTER - 0.05, F)
    lx, lz = v.world(o, OUTER - 1.2)
    MAN["lamps"].append([round(lx, 2), round(F + 3.1, 2), round(lz, 2)])
    corner_panel(v, st, 2 * b, K, -1)
    plinth(v, st, 0, K + 0.30 * v.t1, [2 * b + 2.6, 2 * b + 4.9]); v.front("paint", K, K + 0.30 * v.t1, st["plinth"], st["wall"], OUTER, CREAM)
    cornice(v, st, 0, K, 0.0, v.t1, (True, False)); v.front("paint", 0, K, st["top"] - 0.6, st["top"], 0.05, CREAM, back=True)
    for z in st["bands"]:
        teal(w, -0.30 * w.t0, 0, z, OUTER); teal(v, K, K + 0.30 * v.t1, z, OUTER)
    for s, x in ((w, left - 0.38), (v, 2 * b + 0.42)):
        block_sign(s, x, F + 2.35, OUTER, block["sign"])
        camera_notice(s, x, F + 2.8, OUTER)
    # Open at the doors to the terraces, too.
    T = details("interiors")["terraces"]["F"]
    d0, d1, low = T["door"] - OPEN - 0.1, T["door"] + OPEN + 0.1, 0.0
    backing(w, st, 0, c - 2.6); backing(w, st, c - 2.6, c + 2.6, F + 3.4); backing(w, st, c + 2.6, d0); backing(w, st, d1, L)
    for f in (F + T["storey"], F + 2 * T["storey"]):
        backing(w, st, d0, d1, low, f); low = f + OPEN_H + 0.05
    backing(w, st, d0, d1, low)
    backing(v, st, o + 2.6, K); backing(v, st, 0, o + 2.6, F + 3.4)
    terrace(w, v, block, st)


def surface(w, mat, pts, col=1.0, up=1):
    put(mat, w.m, pts, (0, 0, up), col)


def walkable(w, pts, y):
    MAN["walk"].append({"polygon": [[round(v, 3) for v in w.world(*p[:2])] for p in pts], "y": round(y, 3)})


def low_wall(w, pts, t, z0=0.0, base=0.0, col=None, closed=(True, True)):
    """Cream wall of thickness t along (x, y, top) points; its outside is on the right of the direction of travel."""
    col, up = col or CREAM, Vector((0, 0, 1))
    dirs = [(Vector(b) - Vector(a)).to_2d().normalized() for a, b in zip(pts, pts[1:])]
    inner = []
    for i, p in enumerate(pts):
        a, b = dirs[max(0, i - 1)], dirs[min(i, len(dirs) - 1)]
        m = (a + b).normalized()
        m = Vector((-m.y, m.x)) * (t / max(0.4, m.dot(a)))
        inner.append((p[0] + m.x, p[1] + m.y, p[2]))
    for i, d in enumerate(dirs):
        a, b, p, q = pts[i], pts[i + 1], inner[i], inner[i + 1]
        n = (d.y, -d.x, 0)
        put("paint", w.m, [(*a[:2], z0), (*b[:2], z0), b, a], n, col); put("paint", w.m, [(*p[:2], z0), (*q[:2], z0), q, p], (-n[0], -n[1], 0), col)
        put("paint", w.m, [a, b, q, p], (0, 0, 1), tint("cream_f", 1.04))
        k = Vector((n[0], n[1])) * 0.02
        put("paint", w.m, [(a[0] + k.x, a[1] + k.y, z0), (b[0] + k.x, b[1] + k.y, z0), (b[0] + k.x, b[1] + k.y, z0 + 0.14), (a[0] + k.x, a[1] + k.y, z0 + 0.14)], n, SKIRT)
        x, z = w.world((a[0] + q[0]) / 2, (a[1] + q[1]) / 2)
        MAN["solids"].append(solid(x, z, math.dist(a[:2], b[:2]), t, max(a[2], b[2]) - base, yaw_of(w.at(0, 0, 0, math.atan2(d.y, d.x))), base))
    for on, k, s in ((closed[0], 0, -1), (closed[1], -1, 1)):
        if on:
            a, b, d = pts[k], inner[k], dirs[k] * s
            put("paint", w.m, [(*a[:2], z0), (*b[:2], z0), b, a], (d.x, d.y, 0), col)
    return inner


def ramp_floor(w, left, right, F, foot, steps=0.05):
    """Sloping floor between two plan lines, high at the start; flat strips for the feet. left/right: ((x, y), (x, y))."""
    (a, b), (p, q) = left, right
    surface(w, "marble", [(*a, F), (*p, F), (*q, foot), (*b, foot)], 0.8)
    n = max(1, math.ceil((F - foot) / steps))
    at = lambda s, t, k: (s[0] + (t[0] - s[0]) * k, s[1] + (t[1] - s[1]) * k)
    for i in range(n):
        k0, k1 = i / n, (i + 1) / n
        walkable(w, [at(a, b, k0), at(p, q, k0), at(p, q, k1), at(a, b, k1)], F + (foot - F) * (i + 0.5) / n)


def flight(w, x0, y0, y1, F, foot, n, tread, d=1, sides=(True, True)):
    """n equal steps down from height F at x0 along x (d = direction), y0 < y1; black zigzag skirting on the free sides."""
    rise = (F - foot) / n
    for i in range(n):
        x, z = x0 + d * tread * i, F - rise * (i + 1)
        w.side("marble", x, y0, y1, z, z + rise, d, 0.8)
        w.side("marble", x + d * 0.025, y0, y1, z + rise - 0.04, z + rise, d, 1.0); w.flat("marble", *sorted((x, x + d * 0.025)), y0, y1, z + rise, 1, 1.0)
        if i == n - 1:
            break
        a, b = sorted((x, x + d * tread))
        w.flat("marble", a, b, y0, y1, z, 1, 1.0)
        walkable(w, [(a, y0), (b, y0), (b, y1), (a, y1)], z)
        for on, y, s in ((sides[0], y0, -1), (sides[1], y1, 1)):
            if on:
                w.front("paint", a, b, 0, z, y, CREAM, back=s > 0)
                w.front("paint", a, b, max(0, z - rise - 0.02), z, y + s * 0.012, SKIRT, back=s > 0)
    return x0 + d * tread * (n - 1)


def terrace(w, v, block, st):
    """Raised terraces before the two arches (photo set3-24): the long ramp comes up behind a low curved wall, wide
    steps stand at both ends and the middle stays open down to the yard. x along the wall w."""
    d, F = block["terrace"], block["floor"]
    yard, depth, kerb, wt = d["yard"], d["depth"], 0.12, 0.2
    x0, (n0, n1), s1 = d["from"], d["gap"], d["to"]
    into = w.m.inverted() @ v.m
    loc = lambda x, y: tuple((into @ Vector((x, y, 0))).to_2d())      # a point of the west wall seen from w
    yo = (v.m.inverted() @ w.m @ Vector((loc(s1, 0)[0], -depth, 0))).y
    end_in, end_out = loc(s1, OUTER), loc(s1, yo)
    top_x, foot_x, out = d["rampTop"], d["rampFoot"], depth + d["lane"]
    floors = [[(x0, -depth), (n0, -depth), (n0, OUTER), (x0, OUTER)], [(n1, -depth), end_out, end_in, loc(0, OUTER), (n1, OUTER)],
              [(x0, -out), (top_x, -out), (top_x, -depth), (x0, -depth)]]
    for t in floors:
        surface(w, "marble", [(x, y, F + 0.003) for x, y in t]); walkable(w, t, F)
    # Front walls with a kerb and small basement windows, and a rail along every edge.
    for line in ([(top_x, -depth), (n0, -depth), (n0, OUTER)], [(n1, OUTER), (n1, -depth), end_out]):
        for a, b in zip(line, line[1:]):
            q, S = w.at(*a, 0, math.atan2(b[1] - a[1], b[0] - a[0])), math.dist(a, b)
            holes = [(S * k - 0.7, S * k + 0.7, 0.42, 0.85) for k in ((0.25, 0.5, 0.75) if S > 9 else (0.3, 0.7) if S > 4 else ())]
            holed(q, "paint", 0, S, 0, F, 0, holes, CREAM)
            for h in holes:
                hollow(q, *h, 0, 0.4); q.front("paint", *h, 0.4, tint("dark", 0.5))
            q.box("paint", 0, S, -0.03, 0.14, F, F + kerb, CREAM, skip="B"); q.flat("paint", 0, S, -0.03, 0, F, -1, SOFFIT)
        side = [(0, 0.055) if a[0] != b[0] else (-0.055 if a[0] == n0 else 0.055, 0) for a, b in zip(line, line[1:])]
        off = [side[0], (side[0][0] + side[1][0], side[0][1] + side[1][1]), side[1]]
        rail(w, [(x + o[0], y + o[1], F + kerb) for (x, y), o in zip(line, off)], 0.8, 1.35, 4, (0, 1), F)
    # Long ramp, its rail, and the floor of the lane and of the open middle.
    ramp_floor(w, ((top_x, -out), (foot_x, -out)), ((top_x, -depth), (foot_x, -depth)), F, yard)
    level = lambda x: F + (yard - F) * min(1.0, max(0.0, (x - top_x) / (foot_x - top_x)))
    put("paint", w.m, [(n0, -depth, 0), (foot_x, -depth, 0), (foot_x, -depth, yard), (n0, -depth, level(n0))], (0, 1, 0), CREAM)
    rail(w, [(top_x + 0.1, -depth - 0.09, level(top_x)), (foot_x, -depth - 0.09, yard)], 0.85, 1.35, 4, (0, 1), 0.0)
    end = loc(d["laneEnd"], yo)
    surface(w, "marble", [(foot_x, -out, yard + 0.012), (end[0], -out, yard + 0.012), (end[0], -depth, yard + 0.012), (foot_x, -depth, yard + 0.012)])
    surface(w, "marble", [(n0, -depth, yard + 0.008), (n1, -depth, yard + 0.008), (n1, OUTER, yard + 0.008), (n0, OUTER, yard + 0.008)])
    # Outer wall: level along the lane, higher beside the landing, curved towards the steps at its end.
    low, r, oy, bend = d["wallTop"], d["curve"], -out - wt, end[0]
    meet = top_x + (F + kerb - low) / (F - yard) * (foot_x - top_x)
    wall = [(x0, oy, F + kerb), (top_x, oy, F + kerb), (meet, oy, low),
            *[(bend + r * math.sin(t), oy + r - r * math.cos(t), low) for t in (math.radians(d["curveTurn"]) * i / 7 for i in range(8))]]
    low_wall(w, wall, wt)
    rail(w, [(x + (0.06 if i == 0 else 0), y + 0.1, z) for i, (x, y, z) in enumerate(wall)], 0.85, 1.35, 4, (0, 1), 0.0)
    # Steps at both ends and the short ramp down along the wall.
    n, tread, ramp = d["steps"], d["tread"], d["sideRamp"]
    ye = OUTER - 0.3
    yi = ye - ramp["width"]
    flight(w, x0, -out, OUTER, F, yard, n, tread, -1, (True, False))
    rail(w, [(x0 - tread * (n - 1), OUTER - 0.12, yard + 0.15), (x0 - 0.05, OUTER - 0.12, F)], 0.85, 1.05, 3, (0, 1))
    foot = flight(v, s1, yo, yi - 0.12, F, yard, n, tread, 1, (True, False))
    rail(v, [(s1 + 0.05, yo + 0.07, F), (foot, yo + 0.07, yard + 0.15)], 0.85, 1.05, 3, (0, 1), 0.0)
    far_x = ramp["foot"]
    ramp_floor(v, ((s1, yi), (far_x, yi)), ((s1, ye), (far_x, ye)), F, yard)
    sides(v, s1, far_x, yi - 0.12, yi, F, yard)
    v.quad("paint", [(s1, ye, 0), (far_x, ye, 0), (far_x, ye, yard), (s1, ye, F)], (0, 1, 0), CREAM)
    v.quad("marble", [(s1, ye, F), (far_x, ye, yard), (far_x, OUTER, yard), (s1, OUTER, F)], (0, 0, 1))
    rail(v, [(s1, yi - 0.06, F + 0.06), (far_x, yi - 0.06, yard + 0.06)], 0.85, 1.2, 4, (0, 1), 0.0)
    rail(v, [(s1, ye - 0.04, F), (far_x, ye - 0.04, yard)], 0.85, 1.2, 4, (0, 1), 0.0)
    # Planter with a small palm beside the steps.
    px, py = d["planter"]
    q, h = w.at(px, -py), 0.42
    q.box("block_brick", -0.8, 0.8, -0.8, 0.8, 0, h, 0.9, skip="TB"); q.flat("paint", -0.8, 0.8, -0.8, 0.8, h, 1, tint("dark", 1.6))
    x, z = q.world(0, 0)
    MAN["solids"].append(solid(x, z, 1.6, 1.6, 1.0, yaw_of(q)))
    MAN["plants"] += [{"kind": k, "x": round(x + dx, 2), "z": round(z, 2), "y": h, "s": s} for k, dx, s in (("cycad", 0, 1.0), ("ladypalm", 0.35, 0.5))]


def sides(w, x0, x1, y0, y1, F, foot):
    """Sloping cream wall (y0 to y1 thick) beside a ramp that runs from F at x0 to `foot` at x1."""
    hi, lo, d = F + 0.06, foot + 0.06, 1 if x1 > x0 else -1
    w.quad("paint", [(x0, y0, 0), (x1, y0, 0), (x1, y0, lo), (x0, y0, hi)], (0, -1, 0), CREAM)
    w.quad("paint", [(x0, y0, hi), (x1, y0, lo), (x1, y1, lo), (x0, y1, hi)], (0, 0, 1), CREAM)
    w.quad("paint", [(x0, y1, 0), (x1, y1, 0), (x1, y1, lo), (x0, y1, hi)], (0, 1, 0), CREAM)
    w.quad("paint", [(x0, y0 - 0.02, 0), (x1, y0 - 0.02, 0), (x1, y0 - 0.02, 0.1), (x0, y0 - 0.02, 0.14)], (0, -1, 0), SKIRT)
    w.side("paint", x1, y0, y1, 0, lo, d, CREAM)


def entrance_steps(w, block, d):
    """Platform before the brick portal with wide steps and a ramp down along the front on each side."""
    F, half, (y0, y1) = block["floor"], d["half"], d["platform"]
    yard, n, tread, (rw, rl) = d["yard"], d["steps"], d["tread"], d["ramp"]
    w.flat("marble", -half, half, y1, y0, F + 0.003)
    walkable(w, [(-half, y1), (half, y1), (half, y0), (-half, y0)], F)
    foot = flight(w.at(0, y1, 0, -math.pi / 2), 0, -half, half, F, yard, n, tread)
    yi, yo = y1 + 0.16 + rw, y1 + 0.16
    for s in (-1, 1):
        rail(w, [(s * (half - 0.07), y1 - 0.02, F), (s * (half - 0.07), y1 - foot, yard + 0.15)], 0.85, 1.05, 3, (0, 1), 0.0)
        a, b = s * half, s * (half + rl)
        ramp_floor(w, ((a, yo), (b, yo)), ((a, yi), (b, yi)), F, yard)
        for y in (y1, yi):
            sides(w, a, b, y, y + 0.16, F, yard)
            rail(w, [(a, y + 0.08, F + 0.06), (b, y + 0.08, yard + 0.06)], 0.85, 1.15, 4, (0, 1), 0.0)


def modern_portal(w, p, st, edge, block):
    """Red brick mass with a segmental glass arch and nested square frames."""
    H, hw, y0, F = p["height"], p["half"], -1.15, block["floor"]
    r, zs, rise = hw - p["pier"], p["spring"], p["rise"]
    pts = [(r * math.cos(math.pi * i / 20), zs + rise * math.sin(math.pi * i / 20) ** 0.86) for i in range(21)]
    bands = st["bands"]
    for s in (-1, 1):
        a, b = sorted((s * r, s * hw))
        w.quoin(*sorted((s * r, s * (r + QUOIN))), 0, zs, y0); w.front(B, *sorted((s * (r + QUOIN), s * hw)), 0, zs, y0)
        w.side(B, s * hw, y0, 5.0, 0, H, s)
        for z in bands:
            teal(w, a, b, z, y0); teal_side(w, s * hw, y0, 1.0, z, s)
    spandrel(w, B, -hw, hw, H - 0.6, pts, y0)
    strip(w, B, pts, grow(pts, 2 * HEADER), y0 - 0.02, TOOTH(0.92))
    sill = F + 0.4
    pts, deep = stepped(w, B, pts, F - 0.1, y0, 0.2, 0.3, 0.45, 3, 0.9, 0.58, 0.0, bands), 0.45
    r = pts[0][0]
    w.front(B, -hw, hw, H - 0.6, H, y0 - 0.08, 0.95, header=H - 0.6); w.flat(B, -hw, hw, y0 - 0.08, y0, H - 0.6, -1, 0.5)
    w.front(B, -hw, hw, st["top"] - 1, H, 5.0, back=True); w.flat("paint", -hw, hw, y0 - 0.08, 5.0, H, 1, tint("roof"))
    # Inner brick block: a back layer, the main block that stands forward of it, and square frames that step back in
    # to the loggia and the doors. block = [half width, top, face] from the outside in.
    layers, (lo, hi) = [tuple(v) for v in p["block"]], p["loggia"]
    (h1, t1, _), g, yb = layers[0], layers[-1][0], min(v[2] for v in layers)
    # Sill and arch glass run in behind that block but leave its middle free: people walk in there.
    q = h1 - 0.15
    w.front(B, -r, -q, F - 0.1, sill, deep - 0.02, 0.85); w.front(B, q, r, F - 0.1, sill, deep - 0.02, 0.85)
    glaze(w, [(-r, sill), (-q, sill), (-q, t1 - 0.15), (q, t1 - 0.15), (q, sill), (r, sill), *pts], deep, 14, 12)
    before = deep
    for i, (h, t, yk) in enumerate(layers[:-1]):
        h2, t2, yn = layers[i + 1]
        col, o = (0.9, 1.0, 0.86)[min(i, 2)], h if yk > before else h - QUOIN
        if yk < before:                            # it stands forward: its own sides and top
            for s in (-1, 1):
                w.side(B, s * h, yk, before, 0, t, s, 0.72)
                for z in bands:
                    if z < t:
                        teal_side(w, s * h, yk, before, z, s)
            w.flat(B, -h, h, yk, before, t, 1, 0.9)
        hole = min(h2, h) if yn > yk else h2 - 0.05   # behind the next layer when that one stands in front
        ht = t2 if yn > yk else t2 - 0.05
        for s in (-1, 1):
            if yn > yk:                            # tan brick ends along the edge of an opening
                w.quoin(*sorted((s * hole, s * (hole + QUOIN))), 0, ht, yk, col)
            w.front(B, *sorted((s * (hole + QUOIN * (yn > yk)), s * o)), 0, ht, yk, col)
            if o < h:
                w.quoin(*sorted((s * o, s * h)), 0, t, yk, col)
        w.front(B, -o, o, ht, ht + 2 * HEADER, yk, TOOTH(col), header=ht); w.front(B, -o, o, ht + 2 * HEADER, t - 2 * HEADER, yk, col)
        w.front(B, -o, o, t - 2 * HEADER, t, yk, TOOTH(col), header=t - 2 * HEADER)
        for z in bands:
            if z < ht:
                teal(w, -h, -hole, z, yk); teal(w, hole, h, z, yk)
        if yn > yk:
            end = yn if i < len(layers) - 2 else 0.02  # to the door glass, without a gap
            for s in (-1, 1):
                w.side(B, s * h2, yk, end, 0, t2, -s, 0.62)
                for z in bands:
                    if z < t2:
                        teal_side(w, s * h2, yk, end, z, -s)
            w.flat(B, -h2, h2, yk, end, t2, -1, 0.42)
        before = yk
    yk = layers[-1][2]
    yg = yk + 0.6
    box_glass(w, -g, g, lo, hi, yg, 6, 1)
    for x in (-g / 2, g / 2):
        w.box("paint", x - 0.16, x + 0.16, yg - 0.3, yg, lo, hi, tint("maroon_f"), skip="KTB")
    w.box("paint", -g, g, yk + 0.05, 0.02, lo - 0.55, lo, tint("maroon_f"), skip="KLR")
    rail(w, [(-g + 0.02, yk + 0.12, lo), (g - 0.02, yk + 0.12, lo)], 0.95, 1.2, 4)
    # The door line stands on the traced outline, where the passage into the hall starts.
    yd, d, zt = -0.02, OPEN + 0.12, F + OPEN_H + 0.09
    box_glass(w, -g, -d, F, zt, yd, 2, 1); box_glass(w, d, g, F, zt, yd, 2, 1)
    box_glass(w, -g, g, zt, lo - 0.55, yd, 6, 3)
    open_doorway(w, F, yd, out=True)
    w.flat("marble", -g, g, yk - 0.6, 0.05, F + 0.006)
    pier_solids(w, [(b[0], a[0], a[2], 0.3) for a, b in zip(layers[1:], layers[2:])] + [(layers[1][0], hw, y0 + 0.25, 0.3)])
    block_sign(w, p["signSide"] * (layers[1][0] - 0.75), F + 2.75, yb, p["sign"])
    MAN["lamps"] += [lantern(w, s * (layers[1][0] - 0.75), F + 3.75, yb) for s in (-1, 1)]
    entrance_steps(w, block, block["entrance"])


def top_storey(block, st, coarse=False):
    """Set-back storey on the roof behind the balcony side, with its own cornice."""
    d = block["topStorey"]
    m, L = wall_matrix(*orient(block["balconySide"]["edge"]))
    base, (x0, x1), (y0, y1) = st["top"] - 0.6, d["along"], d["back"]
    wall, W, D = d["wall"], x1 - x0, y1 - y0
    f = Wall(m, L).at(x0, y0)
    for k, (S, x, y) in enumerate(((W, 0, 0), (D, W, 0), (W, W, D), (D, 0, D))):
        q = f.at(x, y, 0, k * math.pi / 2)
        q.L = S
        windows = [] if k == 2 else [S * (i + 0.5) / d["windows"][k % 2] for i in range(d["windows"][k % 2])]
        rows = [(x - 0.8, x + 0.8, wall - 2.3, wall - 0.75) for x in windows]
        if coarse:
            q.front("paint", 0, S, base, wall, 0, CREAM)
            for h in rows:
                box_glass(q, *h, -0.03, 2, 1)
        else:
            holed(q, "paint", 0, S, base, wall, 0, rows, CREAM)
            for h in rows:
                hollow(q, *h, 0, 0.15); box_glass(q, *h, 0.15, 2, 1)
        prof = [(0, wall), (0.75, wall + 0.9), (0.82, wall + 1.1)] if coarse else [(0, wall - 0.12), (0.12, wall - 0.12), (0.12, wall), (0.75, wall + 0.9), (0.82, wall + 0.9), (0.82, wall + 1.1)]
        for i, ((a, za), (b, zb)) in enumerate(zip(prof, prof[1:])):
            put("paint", q.m, [(-a, -a, za), (S + a, -a, za), (S + b, -b, zb), (-b, -b, zb)], (0, -(zb - za), a - b), tint("plaster_f") if b - a > 0.5 else CREAM)
    f.flat("paint", -0.82, W + 0.82, -0.82, D + 0.82, wall + 1.1, 1, tint("roof"))


def finish_modern():
    """The modern block's own materials: painted parts get the plaster look of `wall_f`, its brick is `brick_f`."""
    STORE["wall_f"] = STORE.pop("paint")
    if B in STORE:
        STORE["brick_f"] = STORE.pop(B)
    if "door" in STORE:  # the exporter turns v upside down, the door shader measures it from the floor
        STORE["door"].uvs = [(u, 1 - v) for u, v in STORE["door"].uvs]


def doors_upright():
    """Same turn of the door picture for the brick blocks: rail and handle at their height above the floor."""
    if "door" in STORE:
        STORE["door"].uvs = [(u, 1 - v) for u, v in STORE["door"].uvs]


def fittings_on(w, block, e, L):
    for f in block.get("fittings", []):
        if orient(f["edge"]) == e:
            rev = math.dist(f["edge"][0], e[0]) > math.dist(f["edge"][0], e[1])
            fitting(w, f, L - f["at"] if rev else f["at"], L, rev)


def build_modern(block, st):
    d = block["balconySide"]
    own = [orient(d[k]) for k in ("edge", "wing", "jog")]
    west = next(p for p in block["portals"] if p["kind"] == "modern")
    front = orient(west["edge"])
    for i, e in enumerate(EDGES):
        m, L = wall_matrix(*e)
        w = Wall(m, L, turn(i), turn((i + 1) % len(EDGES)))
        if e == front:
            modern_portal(w.at(L / 2), west, st, L, block)
            for a, b in ((0, L / 2 - west["half"]), (L / 2 + west["half"], L)):
                w.front("paint", a, b, 0, st["top"], OUTER, CREAM)
        elif e not in own:
            modern_wall(w, st, *plan_of(e, front))
        fittings_on(w, block, e, L)
    balcony_side(block, st)


def far_modern(block, st):
    """The modern block from far away: wall, sloping cornice, glass shapes, brick portal, terrace and top storey."""
    top, wall, d, F = st["top"], st["wall"], block["balconySide"], block["floor"]
    portal = next(p for p in block["portals"] if p["kind"] == "modern")
    own, bay = orient(d["edge"]), orient(d["wing"])
    arch = lambda w, c, r, z0, n=3: put("glass_green", w.m, [(c + x, -0.34, z) for x, z in [(-r, z0), (r, z0), *arc(0, st["spring"], r, st["rise"], n)]], (0, -1, 0), 1.0, [((x + r) / r * 2.5, (z - z0) / 1.4) for x, z in [(-r, z0), (r, z0), *arc(0, st["spring"], r, st["rise"], n)]])
    glass = lambda w, *q: box_glass(w, *q, -0.34, max(1, round((q[1] - q[0]) / 1.1)), max(1, round((q[3] - q[2]) / 1.5)))
    for i, e in enumerate(EDGES):
        m, L = wall_matrix(*e)
        w = Wall(m, L, turn(i), turn((i + 1) % len(EDGES)))
        w.full(0, top, 0.30, "paint", CREAM); w.front("paint", 0, L, top - 0.6, top, 0.05, CREAM, back=True)
        for z in st["bands"]:
            w.full(z - 0.11, z + 0.11, 0.32, "paint", TEAL)
        if e == orient(portal["edge"]):
            far_portal(w.at(L / 2), portal, st, block)
            continue
        c0, c1 = 0.0, d["centre"] if e == own else L
        if L < 9:
            continue
        for (a, za, b, zb, col) in ((0.3, wall, 1.12, wall + 1.2, tint("plaster_f")), (1.12, wall + 1.2, 1.2, wall + 1.45, CREAM), (1.2, wall + 1.45, -0.05, wall + 1.45, CREAM)):
            put("paint", w.m, [(c0 - a * w.t0, -a, za), (c1 + a * w.t1, -a, za), (c1 + b * w.t1, -b, zb), (c0 - b * w.t0, -b, zb)], (0, za - zb, a - b), col)
        if e == own:
            c = centre(next(p for p in block["portals"] if p["id"] == d["portal"]), e, "F")
            arch(w, c, d["arch"] / 2 - 1.1, F)
            for z in st["bands"]:
                glass(w, c - 5.3, c - 4.0, z - 1.05, z + 1.1)
            x = c - d["arch"] / 2 - d["panel"] # the bay left of the corner panel, as in balcony_side
            if x > 4:
                x, q, (b0, b1) = (x + 0.5) / 2, (x - 0.5) / 2 - 0.28, st["balcony"]
                glass(w, x - q, x + q, st["sill"], b0 - 1.0); glass(w, x - q, x + q, b1, b1 + 1.7); glass(w, x - q, x + q, wall - 3.0, wall - 1.3)
                w.box("paint", x - q - 0.3, x + q + 0.3, -1.25, -0.3, b0, b1, CREAM, skip="K")
            a, b = d["centre"] + 0.8, L - 0.8
            glass(w, a, b, wall - 2.7, wall - 0.4)
            for k in (1, 2):
                f = F + k * details("interiors")["terraces"]["F"]["storey"]
                glass(w, a + 0.4, b - 0.4, f + 0.62, f + 2.7); w.box("paint", a - 1.5, b + 0.9, -1.75, -0.3, f - 0.38, f + 0.62, CREAM, skip="K")
            glass(w, a + 0.4, a + 3.9, F + 0.75, F + 3.05); glass(w, b - 3.9, b - 0.4, F + 0.75, F + 3.05)
            t = block["terrace"]
            w.box("paint", t["from"], t["gap"][0], -t["depth"], -0.3, 0, F, CREAM, skip="KB")
            w.box("paint", t["gap"][1], L + t["to"], -t["depth"], 1.4, 0, F, CREAM, skip="KB")
            w.box("paint", t["from"], L + t["laneEnd"], -t["depth"] - t["lane"] - 0.2, -t["depth"] - t["lane"], 0, t["wallTop"], CREAM, skip="B")
        elif e == bay:
            arch(w, d["arch"] / 2 + 0.1, d["arch"] / 2 - 1.1, F)
            for z in st["bands"]:
                glass(w, d["arch"] + 1.4, d["arch"] + 2.7, z - 1.05, z + 1.1)
        else:
            plan, x = plan_of(e, orient(portal["edge"]))[0], 0.5
            k = (L - 1.0) / sum(PLAN[q] for q in plan)
            for q in plan:
                W, a = PLAN[q] * k, PLAN[q] * k / 2 - 1.05
                x += W
                if q == "arch":
                    arch(w, x - W / 2, a, st["sill"])
                    continue
                c, (b0, b1) = x - W / 2, st["balcony"]
                glass(w, c - a, c + a, st["sill"], b0 - 1.0); glass(w, c - a, c + a, b1, b1 + 1.7); glass(w, c - a, c + a, wall - 3.0, wall - 1.3)
                w.box("paint", c - a - 0.4, c + a + 0.4, -1.25, -0.3, b0, b1, CREAM, skip="K")
    top_storey(block, st, True)


def porch_door(w, p, st, edge, block):
    """Plain glass doorway in a brick wall: no canopy of its own, a landing and a few steps up.
    `depth` makes the landing deeper, with steps on three sides; `lights` adds a tall narrow window on each side."""
    F, half, last = block["floor"], p["half"], st["registers"][-1]
    z, y, x1 = F + OPEN_H + 0.09, -0.02, OPEN + 0.12
    if p.get("lights"):
        post, light = 0.3, 0.32
        x1 += post + light
        for s in (-1, 1):
            a, b = sorted((s * (OPEN + 0.12), s * (OPEN + 0.12 + post)))
            w.box("paint", a, b, y - 0.16, y, F, z, tint("cream"), skip="KTB")
            a, b = sorted((s * (OPEN + 0.12 + post), s * x1))
            w.front("glass", a, b, F, z, y)
            for q in (F, F + 0.42 * OPEN_H, z - 0.34, z - 0.05):
                w.front("window", a, b, q, q + 0.05, y - 0.02)
            for q in (a, b - 0.05):
                w.front("window", q, q + 0.05, F, z, y - 0.024)
    top = last["z"][1] + (PINK if last.get("every") else 0)
    for s in (-1, 1):
        w.front(B, *sorted((s * x1, s * half)), 0, z, OUTER)
        w.side(B, s * x1, OUTER, y, F, z, -s, 0.8)
    w.front(B, -half, half, z, top, OUTER)
    for q in st["bands"]:
        if q - BAND_H > z:
            w.band(-half, half, q, OUTER)
    if last.get("every"):
        pink_band(w, -half, half, top - PINK)
    coping(w, st, -half, half, top, st["top"] - 0.55, (-half, half))
    if st["parapet"] == "scallop":
        scallops(w, -half, half, st["top"], st["scallop"])
    w.flat("paint", -x1, x1, OUTER, y, z, -1, tint("trim", 0.7))
    if p.get("shut"):  # a glass door nobody can open, with bars across and down
        w.front("glass", -OPEN - 0.12, OPEN + 0.12, F, z, y)
        for q in (F, F + 0.42 * OPEN_H, z - 0.5, z - 0.06):
            w.front("window", -OPEN - 0.12, OPEN + 0.12, q, q + 0.06, y - 0.02)
        for q in (-OPEN - 0.12, -0.05, OPEN + 0.06):
            w.front("window", q, q + 0.1, F, z, y - 0.024)
    else:
        open_doorway(w, F, y)
    lx, lz = w.world(0, OUTER - 0.5)
    MAN["lamps"].append([round(lx, 2), round(F + 3.0, 2), round(lz, 2)])
    if not p.get("landing", True):  # the floor of a porch lies level with this door
        return

    def slab(pts, z):
        MAN["walk"].append({"polygon": [[round(v, 3) for v in w.world(*q)] for q in pts], "y": round(z, 3)})

    n = round(F / 0.15)
    if p.get("depth"):  # landing with cut corners and steps all round it, like the steps inside this door in the owner's video
        for i in range(n):
            z, hw, front, cut = F - 0.15 * i, half + 0.32 * i, OUTER - p["depth"] - 0.32 * i, 0.55 + 0.13 * i
            pts = [(-hw, 0.05), (-hw, front + cut), (-hw + cut, front), (hw - cut, front), (hw, front + cut), (hw, 0.05)]
            for (ax, ay), (bx, by) in zip(pts, pts[1:]):
                d = math.dist((ax, ay), (bx, by))
                put("marble", w.m, [(ax, ay, z - 0.15), (bx, by, z - 0.15), (bx, by, z), (ax, ay, z)], ((by - ay) / d, (ax - bx) / d, 0), 0.85, [(0, 0), (d / 1.5, 0), (d / 1.5, 0.1), (0, 0.1)])
            put("marble", w.m, [(*q, z + 0.003) for q in pts], (0, 0, 1), 1.0, [(q[0] / 1.5, q[1] / 1.5) for q in pts])
            slab(pts, z)
        return
    front = OUTER - 0.3
    w.front("marble", -half, half, 0, F, front, 0.85)
    for s in (-1, 1):
        w.side("marble", s * half, front, 0.05, 0, F, s, 0.85)
    w.flat("marble", -half, half, front, 0.05, F + 0.003)
    slab(((-half, front), (half, front), (half, 0.05), (-half, 0.05)), F)
    for i in range(1, n if p.get("steps", True) else 1):  # marble steps up to the landing: nobody climbs 45 cm at once
        z, y = F - 0.15 * i, front - 0.32 * i
        w.front("marble", -half, half, 0, z, y, 0.85)
        for s in (-1, 1):
            w.side("marble", s * half, y, y + 0.32, 0, z, s, 0.85)
        w.flat("marble", -half, half, y, y + 0.32, z + 0.003)
        slab(((-half, y), (half, y), (half, y + 0.32), (-half, y + 0.32)), z)


# ---------------------------------------------------------------- covered twin spiral stair
def baluster(w, x, y, z, h):
    n = 6
    prof = [(0.03, 0), (0.03, 0.12), (0.016, 0.16), (0.034, h * 0.42), (0.016, h * 0.7), (0.028, h * 0.8), (0.028, h)]
    lathe(w.at(x, y, z), "paint", prof, n, tint("rail"), smooth_group())


def spiral(w, z0, z1, r0, r1, start, sweep, n):
    """Curved white stair with dark red turned balusters."""
    white, tread = tint("trim"), tint("cream", 0.95)
    g, rise = smooth_group(), (z1 - z0) / n
    P = lambda r, a, z: (r * math.cos(a), r * math.sin(a), z)
    d = sweep / n
    for i in range(n):
        a, b, z = start + d * i, start + d * (i + 1), z0 + rise * (i + 1)
        put("marble", w.m, [P(r0, a, z), P(r1, a, z), P(r1, b, z), P(r0, b, z)], (0, 0, 1))
        put("marble", w.m, [P(r0, a, z - rise), P(r1, a, z - rise), P(r1, a, z), P(r0, a, z)], (math.sin(a) * d, -math.cos(a) * d, 0), 0.8)
        la, lb = z - rise - 0.3, z - 0.3
        put("paint", w.m, [P(r0, a, la), P(r1, a, la), P(r1, b, lb), P(r0, b, lb)], (0, 0, -1), tint("trim", 0.72), smooth=g)
        for r, s in ((r1, 1), (r0, -1)):
            put("paint", w.m, [P(r, a, la), P(r, b, lb), P(r, b, z + 0.03), P(r, a, z + 0.03)], (s * math.cos((a + b) / 2), s * math.sin((a + b) / 2), 0), white, smooth=g + 0.1 * s)
        for r, every in ((r1 - 0.06, 1), (r0 + 0.06, 2)):
            if i % every == 0:
                baluster(w, *P(r, (a + b) / 2, z), 0.8)
            ha, hb = z + 0.8 - rise / 2, z + 0.8 + rise / 2
            for q0, q1, zz0, zz1, nn in ((-0.035, 0.035, 0.07, 0.07, (0, 0, 1)), (-0.035, 0.035, 0, 0, (0, 0, -1)), (0.035, 0.035, 0, 0.07, (math.cos(a), math.sin(a), 0)), (-0.035, -0.035, 0, 0.07, (-math.cos(a), -math.sin(a), 0))):
                put("paint", w.m, [P(r + q0, a, ha + zz0), P(r + q1, a, ha + zz1), P(r + q1, b, hb + zz1), P(r + q0, b, hb + zz0)], nn, tint("rail"))


def arcade(w, L, piers, arches, z0, top, yf, yb, bands):
    """Thick wall with open pointed arches: arches = [(centre, half width, spring, rise)]."""
    x = 0.0
    zt = max(zs + rise for _, _, zs, rise in arches) + 0.25
    for cx, r, zs, rise in [*arches, (None,) * 4]:
        end = L if cx is None else cx - r
        for y, back in ((yf, False), (yb, True)):
            w.front(B, x, end, z0, zt, y, 0.8 if back else 1.0, back=back)
        for z in bands:
            if z < zt:
                w.band(x, end, z, yf)
        if cx is None:
            break
        w.side(B, end, yf, yb, z0, zs, 1, 0.8); w.side(B, cx + r, yf, yb, z0, zs, -1, 0.8)
        pts = arc(cx, zs, r, rise, 9, 0.25)
        for y, back in ((yf, False), (yb, True)):
            spandrel(w, B, cx - r, cx + r, zt, pts, y, (lambda *_: 0.75) if back else None, back=back)
        strip(w, B, pts, grow(pts, 2 * HEADER), yf - 0.02, 0.97)
        reveal(w, B, pts, yf, yb, 0.66)
        x = cx + r
    w.front(B, 0, L, zt, top, yf); w.front(B, 0, L, zt, 7.0, yb, 0.7, back=True)
    for z in bands:
        if z > zt:
            w.band(0, L, z, yf)


def portico(p, st, bid):
    """Brick porch with one or two curved white stairs (`stairs`) before a side door."""
    m, L = wall_matrix(*orient(p["back"]))
    w, D, F, top, bands = Wall(m, L), p["depth"], p["floor"], st["top"], st["bands"]
    yf, T = -D, 0.85
    f = w.at(0, yf)
    pier = 0.95
    r = (L - 3 * pier) / 4
    arcs = [(pier + r, r, 4.4, 1.75), (2 * pier + 3 * r, r, 4.4, 1.75)]
    arcade(f, L, None, arcs, 0, top, 0, T, bands)
    # Which end is open? The one whose corner is not on the footprint wall.
    fp = BUILDINGS[bid]["footprint"]
    d0, d1 = (min(math.dist(w.world(x, -D), q) for q in fp) for x in (0, L))
    s = 1 if d1 > d0 else 0
    e = Wall(w.m @ Matrix.Translation((L if s else 0, yf if s else 0, 0)) @ Matrix.Rotation(math.pi / 2 if s else -math.pi / 2, 4, "Z"), D)
    arcade(e, D, None, [(D / 2 + (0.2 if s else -0.2), 1.35, 4.4, 1.6)], 0, top, 0, T, bands)
    a, b = (-0.45, 0.0) if s else (L, L + 0.45)  # closes the joint with the wall it leans on
    f.front(B, a, b, 0, top, 0); f.front(B, a, b, 0, top, T, 0.7, back=True)
    for z in bands:
        f.band(a, b, z, 0)
    f.flat(B, a, b, 0, T, top, 1)
    for q, l in ((f, L), (e, D)):
        q.front(B, 0, l, top - 0.14, top, -0.05, 0.95, header=top - 0.14); q.flat(B, 0, l, -0.05, 0, top - 0.14, -1, 0.5)
        if st["parapet"] == "scallop":
            scallops(q, 0.0, l, top, st["scallop"], 0, 0.28)
    if st["parapet"] == "scallop":
        turret(f, L - 0.5 if s else 0.5, 0.5, top)
    # Coffered white ceiling, roof, marble floor with a dark inlay line, one step.
    w.flat("paint", 0, L, yf, 0, 6.95, -1, tint("trim", 0.8))
    for i in range(1, 6):
        x = L * i / 6
        w.box("paint", x - 0.08, x + 0.08, yf + T, 0, 6.68, 6.95, tint("trim", 0.92), skip="KFT")
    for i in range(0, 4):
        y = yf + T + (D - T) * i / 3.0
        w.box("paint", 0, L, y - 0.08, y + 0.08, 6.69, 6.95, tint("trim", 0.92), skip="LRT")
    w.flat("paint", 0, L, yf + 0.02, 0, top - 0.4, 1, tint("roof"))
    a, b = (0, L + 0.5) if s else (-0.5, L)
    n = round(F / 0.15)
    for g, z in ((0.45 if n == 2 else 0.32 * (n - 1 - i), F * (i + 1) / n) for i in range(n)):
        x0, x1 = (a - (0 if s else g), b + (g if s else 0))
        w.flat("marble", x0, x1, yf - 0.5 - g, 0, z); w.front("marble", x0, x1, z - F / n, z, yf - 0.5 - g, 0.85)
        w.side("marble", x1 if s else x0, yf - 0.5 - g, 0, z - F / n, z, 1 if s else -1, 0.85)
        w.side("marble", x0 if s else x1, yf - 0.5 - g, 0, z - F / n, z, -1 if s else 1, 0.85)
        MAN["walk"].append({"polygon": [[round(v, 3) for v in w.world(x, y)] for x, y in ((x0, yf - 0.5 - g), (x1, yf - 0.5 - g), (x1, 0), (x0, 0))], "y": z})
    for y in (yf - 0.3, yf + T + 0.35):
        w.flat("paint", a + 0.2, b - 0.2, y - 0.06, y + 0.06, F + 0.012, 1, tint("inlay"))
    w.flat("paint", (b if s else a) - 0.26, (b if s else a) - 0.14 , yf - 0.3, -0.3, F + 0.012, 1, tint("inlay"))
    # Two mirrored stairs, each half a turn without a centre pole (photo spiral-stair-portico), from the front up to a
    # railed landing over a brick arch between them.
    z1, n, cy, r0, r1 = 4.05, 22, min(-1.95, 2.7 - D), 0.7, 1.7
    c0, c1, lip, under = L * 0.27, L * 0.73, cy + r0, z1 - 0.35
    w.box(B, c0, c1, lip, 0, under, z1, 0.9, skip="KT")
    w.flat("marble", c0, c1, lip, 0, z1)
    half = (c1 - c0) / 2 - 0.4
    for x in (c0, c1 - 0.4):
        w.box(B, x, x + 0.4, lip, lip + 0.4, F, under, 0.9, skip="TB")
    pts = arc(L / 2, 2.2, half, 1.2, 9, 0.25)
    for y, back in ((lip, False), (lip + 0.4, True)):
        spandrel(w, B, L / 2 - half, L / 2 + half, under, pts, y, (lambda *_: 0.75) if back else None, back=back)
    reveal(w, B, pts, lip, lip + 0.4, 0.66)
    for i in range(int((c1 - c0) / 0.24)):
        baluster(w, c0 + 0.12 + i * 0.24, lip + 0.07, z1, 0.85)
    w.box("paint", c0, c1, lip + 0.02, lip + 0.12, z1 + 0.85, z1 + 0.93, tint("rail"))
    if p.get("stairs", 2) == 1:  # the other side stays open: that is the way to the door
        posts = [(c0 + 0.2, lip + 0.2), (c1 - 0.2, lip + 0.2)]
        for q in posts:
            MAN["solids"].append(solid(*w.world(*q), 0.4, 0.4, 3.0, yaw_of(w), F))
        w.side(B, c1, lip, 0, under, z1, 1, 0.9)
        for y in (0.13 * i for i in range(1, int(-lip / 0.13))):
            if round(y / 0.13) % 2:
                baluster(w, c1 - 0.06, -y, z1, 0.85)
        w.box("paint", c1 - 0.11, c1 - 0.01, lip, 0, z1 + 0.85, z1 + 0.93, tint("rail"), skip="K")
    for c, sgn in ((c0, 1), (c1, -1))[:p.get("stairs", 2)]:
        spiral(w.at(c, cy), F, z1, r0, r1, math.pi * 0.5 + sgn * math.pi, -sgn * math.pi, n)
        for y in (-0.38, -0.13):  # short rail beside the head of the stair
            baluster(w, c + sgn * 0.06, y, z1, 0.85)
        w.box("paint", c + sgn * 0.06 - 0.05, c + sgn * 0.06 + 0.05, cy + r1, 0, z1 + 0.85, z1 + 0.93, tint("rail"), skip="K")
        # The collider stays as it was, so the ways through the porch do too: the stair is a little wider only high up.
        x, z = w.world(c, cy - 0.25)
        MAN["solids"].append(solid(x, z, 2.7, 2.7, 3.0, yaw_of(w), F))
    camera_notice(f, pier / 2, 3.0, 0)
    if p.get("sign"):  # white board with a blue frame on the middle pier
        # Clear above the lower tile band, as in the photo: the band is drawn a little towards the viewer and would cut it.
        c, h = L / 2, bands[0] + BAND_H / 2 + 0.12 + 0.27
        f.box("paint", c - 0.46, c + 0.46, -0.04, 0, h - 0.27, h + 0.27, tint("navy"), skip="K")
        f.front("paint", c - 0.42, c + 0.42, h - 0.23, h + 0.23, -0.046, tint("white"))
        letters(f, p["sign"], c, -0.056, h - 0.07, 0.19, tint("navy"))
    for x0, x1 in ((0, pier), (pier + 2 * r, 2 * pier + 2 * r), (L - pier, L)):
        x, z = w.world((x0 + x1) / 2, yf + T / 2)
        MAN["solids"].append(solid(x, z, x1 - x0, T, 6, yaw_of(w)))
    lx, lz = w.world(L / 2, -2.4)
    MAN["lamps"].append([round(lx, 2), 5.8, round(lz, 2)])


def yaw_of(w):
    c = w.m.to_3x3() @ Vector((1, 0, 0))
    return math.atan2(c.y, c.x)


# ---------------------------------------------------------------- one block
FP, EDGES = [], []


def orient(edge):
    """The footprint edge nearest to `edge`, in winding order (outside on local -y)."""
    def cost(e):
        return min(math.dist(e[0], edge[0]) + math.dist(e[1], edge[1]), math.dist(e[0], edge[1]) + math.dist(e[1], edge[0]))
    return min(EDGES, key=cost)


def load(bid):
    global FP
    NOW[0] = bid
    FP = [tuple(p) for p in BUILDINGS[bid]["footprint"]]
    if sum(FP[i][0] * FP[(i + 1) % len(FP)][1] - FP[(i + 1) % len(FP)][0] * FP[i][1] for i in range(len(FP))) > 0:
        FP = FP[::-1]
    EDGES[:] = list(zip(FP, FP[1:] + FP[:1]))


def centre(p, e, bid):
    """Distance along edge e of a portal: its entry in campus.json, else the middle of the edge."""
    entry = next((q["position"] for q in BUILDINGS[bid]["entries"] if q["id"] == p.get("entry")), None)
    if not entry or p.get("whole"):
        return math.dist(*e) / 2
    return (Vector(entry) - Vector(e[0])).dot((Vector(e[1]) - Vector(e[0])).normalized())


def turn(i):
    """tan(half the corner angle) at footprint point i: positive on outer corners."""
    a, b, c = (Vector((p[0], -p[1])) for p in (FP[i - 1], FP[i], FP[(i + 1) % len(FP)]))
    return math.tan(max(-2.0, min(2.0, -(b - a).angle_signed(c - b))) / 2)


def wing(w, st, x0, x1, slit0, slit1, plain=False, low_arch=False, lit=LIT):
    """Bays between x0 and x1 of a wall."""
    bands = st["bands"]
    L = x1 - x0
    z = max(1.9 if slit0 else 0.55, 0.3), max(1.9 if slit1 else 0.55, 0.3)
    n = 0 if plain else int(max(0, round((L - sum(z)) / st["pitch"])))
    a0, a1 = (x0 - 0.30 * w.t0 if x0 == 0 else x0), (x1 + 0.30 * w.t1 if x1 == w.L else x1)
    last = 0.0
    regs = st["registers"]
    zlow, zhigh = st["plinth"], regs[-1]["z"][1]
    pink = regs[-1].get("every")                      # wide grilled windows below a pink band (block D)
    if pink:
        zhigh += PINK
    if n == 0:
        w.front(B, a0, a1, st["plinth"], zhigh, OUTER)
        for zb in bands:
            w.band(a0, a1, zb, OUTER)
        if pink:
            pink_band(w, x0, x1, zhigh - PINK)
    else:
        pitch, top_ = (L - sum(z)) / n, zhigh
        if pink:
            zhigh = regs[-1]["z"][0] - STRING
        low = [b for b in bands if b < zhigh]
        plain_zone(w, a0, x0 + z[0], zlow, zhigh, low, x0 + z[0] * 0.5 if slit0 else None)
        plain_zone(w, x1 - z[1], a1, zlow, zhigh, low, x1 - z[1] * 0.5 if slit1 else None)
        for i, reg in enumerate(regs):
            if reg.get("every"):
                a = regs[i - 1]["z"][1]
                w.front(B, x0 + z[0], x1 - z[1], a, a + 2 * HEADER, OUTER, 0.97, header=a)
                w.front(B, x0 + z[0], x1 - z[1], a + 2 * HEADER, zhigh, OUTER)
                grille_row(w, x0, x1, reg, bands, st["pitch"], 0.95 if slit0 else 0.5, 0.95 if slit1 else 0.5)
                zhigh = top_
                continue
            register(w, x0 + z[0], n, pitch, reg, bands, lit, low_arch)
            if i:  # brick between two rows of recesses, with a stepped cornice
                a, b = regs[i - 1]["z"][1], reg["z"][0]
                xa, xb = x0 + z[0], x1 - z[1]
                w.front(B, xa, xb, a, a + 2 * HEADER, OUTER, 0.97, header=a)
                w.front(B, xa, xb, a + 2 * HEADER, b, OUTER)
                w.box(B, xa, xb, OUTER - 0.06, OUTER, b - 0.3, b - 0.3 + HEADER, 0.95, skip="KLR", header=b - 0.3)
                w.flat(B, xa, xb, OUTER, PANEL + 0.16, b, 1, 0.9)
    return a0, a1, zhigh


def coping(w, st, a0, a1, zhigh, base, ends=None):
    """Lintels, string course and parapet above the bays or a plain door."""
    top = st["top"]
    lintel = 0 if st["registers"][-1].get("every") else 2 * HEADER
    w.front(B, a0, a1, zhigh, zhigh + lintel, OUTER, 0.97, header=zhigh)
    w.front(B, a0, a1, zhigh + lintel, top - 0.28, OUTER)
    w.front(B, a0, a1, top - 0.28, top - 0.14, OUTER, 0.9, header=top - 0.28)
    w.front(B, a0, a1, top - 0.14, top, OUTER - 0.05, 0.98, header=top - 0.14); w.flat(B, a0, a1, OUTER - 0.05, OUTER, top - 0.14, -1, 0.5)
    w.flat("paint" if st["parapet"] == "plain" else B, a0, a1, OUTER - 0.05, 0.05, top, 1, tint("coping") if st["parapet"] == "plain" else 0.95)
    w.front(B, *(ends or (max(0, a0), min(w.L, a1))), base, top, 0.05, 0.85, back=True)


def crown(w, st, a0, a1, zhigh, base, towers=(False, False)):
    """Everything above and below the bays."""
    top = st["top"]
    coping(w, st, a0, a1, zhigh, base)
    w.front(B, a0, a1, 0, st["plinth"] - HEADER, OUTER - 0.03, 0.88)
    w.front(B, a0, a1, st["plinth"] - HEADER, st["plinth"], OUTER - 0.07, 0.95, header=st["plinth"] - HEADER)
    w.flat(B, a0, a1, OUTER - 0.07, PANEL + 0.16, st["plinth"], 1, 0.9); w.flat(B, a0, a1, OUTER - 0.07, OUTER - 0.03, st["plinth"] - HEADER, -1, 0.5)
    w.front("paint", max(0.1, a0), min(w.L - 0.1, a1), 0, base, 0.42, tint("dark"))
    if st["parapet"] == "scallop":
        # Corner turrets stand on the parapet: the scallops stop beside them.
        scallops(w, 0.74 if towers[0] and a0 <= 0 else a0, w.L - 0.74 if towers[1] and a1 >= w.L else a1, top, st["scallop"])
    if st["stubs"]:
        n = max(1, round((a1 - a0) / st["stubs"]))
        for i in range(n):
            x = a0 + (i + 0.5) * (a1 - a0) / n
            w.box("paint" if st.get("stubColour") else B, x - 0.24, x + 0.24, OUTER + 0.02, 0.2, top, top + 0.75, tint(st["stubColour"]) if st.get("stubColour") else 1.0, skip="B")


def archglass(w, st):
    """Tall pointed arch glazed round a brick panel, seen beside the birdhouse tree."""
    L, a0, a1 = w.L, -0.30 * w.t0, w.L + 0.30 * w.t1
    r, zs, rise, z0, y, g = min(1.45, L / 2 - 0.35), 5.3, 1.5, 0.75, OUTER, OUTER + 0.16
    cx, zh = L / 2, st["registers"][-1]["z"][1]
    pts, q = arc(cx, zs, r, rise, 9, 0.25), 0.52
    inner = [(cx + (p[0] - cx) * (r - q) / r, zs + (p[1] - zs) * (rise - 0.55) / rise) for p in pts]
    w.front(B, a0, cx - r, st["plinth"], zs, y); w.front(B, cx + r, a1, st["plinth"], zs, y); w.front(B, cx - r, cx + r, st["plinth"], z0, y)
    spandrel(w, B, a0, a1, zh, pts, y); strip(w, B, pts, grow(pts, HEADER), y - 0.012, 0.95); reveal(w, B, pts, y, g, 0.55)
    for s in (-1, 1):
        w.side(B, cx + s * r, y, g, z0, zs, -s, 0.6)
        a, b = sorted((cx + s * r, cx + s * (r - q)))
        w.front("glass", a, b, z0, zs, g)
        for i in range(7):
            z = z0 + (zs - z0) * i / 6
            w.front("window", a, b, z - 0.025, z + 0.025, g - 0.03)
        for x in (a + 0.025, b - 0.025):
            w.front("window", x - 0.025, x + 0.025, z0, zs, g - 0.034)
        for z in st["bands"]:
            if z < zs:
                w.band(*sorted((cx + s * (r + HEADER), a1 if s > 0 else a0)), z, y)
    strip(w, "glass", inner, pts, g)
    for i in range(0, len(pts), 3):
        p, i_ = pts[i], inner[i]
        d = Vector((p[0] - i_[0], p[1] - i_[1])).normalized() * 0.025
        put("window", w.m, [(p[0] - d.y, g - 0.03, p[1] + d.x), (p[0] + d.y, g - 0.03, p[1] - d.x), (i_[0] + d.y, g - 0.03, i_[1] - d.x), (i_[0] - d.y, g - 0.03, i_[1] + d.x)], (0, -1, 0))
    w.front(B, cx - r + q, cx + r - q, z0, zs, g - 0.05); put(B, w.m, [(x, g - 0.05, z) for x, z in inner], (0, -1, 0), 0.92)
    w.band(cx - r + q, cx + r - q, st["bands"][0], g - 0.05)
    return a0, a1, zh


def screen(w, st):
    """Tall steel lattice screen between brick piers."""
    a0, a1, zh = -0.30 * w.t0, w.L + 0.30 * w.t1, st["registers"][-1]["z"][1]
    x0, x1, z0 = w.L / 2 - 1.05, w.L / 2 + 1.05, st["plinth"]
    w.front(B, a0, x0, z0, zh, OUTER); w.front(B, x1, a1, z0, zh, OUTER)
    w.side(B, x0, OUTER, PANEL, z0, zh, 1, 0.65); w.side(B, x1, OUTER, PANEL, z0, zh, -1, 0.65); w.flat(B, x0, x1, OUTER, PANEL, zh, -1, 0.4)
    w.tiles(STEEL, x0, x1, z0, zh, PANEL)
    for z in st["bands"]:
        w.band(a0, x0, z, OUTER); w.band(x1, a1, z, OUTER)
    return a0, a1, zh


def niche_wall(w, st):
    a0, a1, zh = -0.30 * w.t0, w.L + 0.30 * w.t1, st["registers"][-1]["z"][1]
    plain_zone(w, a0, a1, st["plinth"], zh, st["bands"])
    blind_niche(w, w.L / 2, 2.0)
    return a0, a1, zh


def walkway(w, st):
    """Open arches of a covered walkway on the ground floor, the usual windows above."""
    split, sill, r, spring, rise, deep = 4.3, 1.4, 0.95, 2.45, 0.8, OUTER + 1.9
    reg = st["registers"][0]
    upper = {**st, "plinth": split, "bands": st["bands"][1:], "registers": [{**reg, "z": [split, reg["z"][1]], "rows": reg["rows"][1:]}]}
    out = wing(w, upper, 0, w.L, True, True)
    n = max(1, int((w.L - 1.0) / 2.6))
    first = w.L / 2 - (n - 1) * 1.3
    w.front(B, out[0], out[1], st["plinth"], sill, OUTER)
    arcade(w, w.L, 0, [(first + i * 2.6, r, spring, rise) for i in range(n)], sill, split, OUTER, OUTER + 0.4, st["bands"][:1])
    w.flat("marble", 0, w.L, OUTER, OUTER + 0.4, sill, 1, 0.9)
    w.front("white", 0, w.L, st["plinth"], split, deep)
    w.flat("white", 0, w.L, OUTER + 0.4, deep, 3.6, -1)
    return out


FEATURES = {"walkway": walkway, "archglass": archglass, "screen": screen, "niche": niche_wall}
PORTALS = {"gate": hall_portal, "court": hall_portal, "cream": cream_portal, "court3": court_portal, "library": library_portal, "modern": modern_portal, "porch": porch_door}


def same(e, edges):
    return any(orient(x) == e for x in edges)


def portals_by_edge(block):
    """All portals of each wall, the projecting one before plain doors."""
    out = {}
    for p in sorted(block["portals"], key=lambda p: p["kind"] in ("side", "porch")):
        out.setdefault(orient(p["edge"]), []).append(p)
    return out


def build(bid):
    block, seed = DATA["blocks"][bid], ord(bid)
    st = DATA["styles"][block["style"]]
    RNG.seed(seed)
    MAN.clear(); MAN.update({"lamps": [], "plants": [], "solids": [], "walk": []})
    load(bid)
    base = st["top"] - 0.55
    if block["style"] == "modern":
        build_modern(block, st); roofs(bid, block, st, base); top_storey(block, st); finish_modern()
        export(f"block-{bid}", {**MAN, "far": True})
        return
    portals = portals_by_edge(block)
    n = len(EDGES)
    towers = {min(range(n), key=lambda k: math.dist(FP[k], q)) for q in block["turrets"]}
    returns = set()
    for e, (p, *_) in portals.items():  # short side walls of a projecting portal are drawn with the portal
        i = EDGES.index(e)
        if p.get("whole"):
            returns |= {j % n for j in (i - 1, i + 1) if math.dist(*EDGES[j % n]) < 2.2}
    for i, e in enumerate(EDGES):
        if i in returns or same(e, block.get("skip", [])):
            continue
        m, L = wall_matrix(*e)
        t0 = 0.0 if (i - 1) % n in returns else turn(i)
        t1 = 0.0 if (i + 1) % n in returns else turn((i + 1) % n)
        w = Wall(m, L, t0, t1)
        here = portals.get(e, [])
        p = here[0] if here else None
        plain = same(e, block.get("plain", []))
        feature = next((f["kind"] for f in block["features"] if orient(f["edge"]) == e), None)
        if p and (p.get("whole") or p["kind"] == "library"):
            PORTALS[p["kind"]](w.at(centre(p, e, bid)), p, st, L, block)
            continue
        spans = [(0.0, L)]
        for p in here:
            c = centre(p, e, bid)
            g = p["half"] + p["shoulder"]
            PORTALS[p["kind"]](w.at(c), p, st, L, block)
            spans = [q for a, b in spans for q in (((a, c - g), (c + g, b)) if a < c < b else ((a, b),))]
        near = [(i - 1) % n in returns, (i + 1) % n in returns]
        for a, b in spans:
            if feature:
                a0, a1, zh = FEATURES[feature](w, st)
            else:
                slit = block["style"] == "hall" and b - a > 9
                a0, a1, zh = wing(w, st, a, b, slit or near[0], slit or near[1], plain or b - a < 1.9, same(e, block["lowArches"]))
            crown(w, st, a0, a1, zh, base, (i in towers, (i + 1) % n in towers))
        for run in block["acRuns"]:
            if orient(run["edge"]) == e:
                rev = math.dist(run["edge"][0], e[0]) > math.dist(run["edge"][0], e[1])
                k = run["n"]
                xs = [run["from"] + (run["to"] - run["from"]) * j / max(1, k - 1) for j in range(k)]
                for j, x in enumerate(xs):
                    ac_unit(w, L - x if rev else x, -0.55, 0.0, (1.0, 1.12, 0.9)[j % 3])
                mid = (run["from"] + run["to"]) / 2
                x, z = w.world(L - mid if rev else mid, -0.7)
                MAN["solids"].append(solid(x, z, run["to"] - run["from"] + 1, 0.6, 0.9, yaw_of(w)))
        fittings_on(w, block, e, L)
        if L > 12:
            for j in range(int(L / 11)):
                x = 0.62 + (j + 0.5) * L / max(1, int(L / 11))
                if not p or all(abs(x - (s + t) / 2) < (t - s) / 2 - 0.5 for s, t in spans if s <= x <= t) and any(s <= x <= t for s, t in spans):
                    pipe(w, x, 0.1, st["top"] - 0.9, OUTER - 0.02, 0.04, "pipe" if j % 2 == 0 else "pvc")
    roofs(bid, block, st, base)
    if block.get("portico"):
        portico(block["portico"], st, bid)
    doors_upright()
    export(f"block-{bid}", {**MAN, "far": True})


def dome_list(block):
    out = [(*d["at"], d["r"], d["top"]) for d in block["domes"]]
    ax = block.get("axisDomes")
    if ax:
        p = next(p for p in block["portals"] if p["id"] == ax["portal"])
        m, L = wall_matrix(*orient(p["edge"]))
        for d in ax["list"]:
            q = m @ Vector((L / 2 + d["across"], d["back"], 0))
            out.append((q.x, -q.y, d["r"], d["top"]))
    return out


def roofs(bid, block, st, base):
    put("paint", Matrix(), [(x, -z, base) for x, z in FP], (0, 0, 1), tint("roof"))
    for d in dome_list(block):
        dome(d[0], d[1], base, d[2], d[3])
    for x, z in block["turrets"]:
        i = min(range(len(FP)), key=lambda k: math.dist(FP[k], (x, z)))
        a, b, c = (Vector((q[0], -q[1])) for q in (FP[i - 1], FP[i], FP[(i + 1) % len(FP)]))
        d = (c - b).normalized()
        inward = ((a - b).normalized() + d).normalized()
        q = b + inward * 0.28
        turret(Wall(Matrix.Translation((q.x, q.y, 0)) @ Matrix.Rotation(math.atan2(d.y, d.x), 4, "Z"), 0), 0, 0, st["top"])
    long = max(EDGES, key=lambda e: math.dist(*e))
    yaw = math.atan2(-(long[1][1] - long[0][1]), long[1][0] - long[0][0])
    for h in block["huts"]:
        hut(h["at"], h["size"], base, yaw)
    for i, t in enumerate(block["tanks"]):
        tank(*t, base, "tank" if i % 2 == 0 else "tankblue")
    for c in block["canopies"]:
        canopy(c["a"], c["b"], c["width"], base)


# ---------------------------------------------------------------- far version
def far(bid):
    """Flat walls, recesses as shade, windows as single quads."""
    block = DATA["blocks"][bid]
    st = DATA["styles"][block["style"]]
    RNG.seed(ord(bid)); load(bid)
    top = st["top"]
    base, wallmat, col = top - 0.55, B, 1.0
    if block["style"] == "modern":
        far_modern(block, st); roofs(bid, {**block, "tanks": [], "huts": []}, st, base); finish_modern(); export(f"block-{bid}-far")
        return
    portals = {e: p for e, (p, *_) in portals_by_edge(block).items()}
    for i, e in enumerate(EDGES):
        if same(e, block.get("skip", [])):
            continue
        m, L = wall_matrix(*e)
        w = Wall(m, L, turn(i), turn((i + 1) % len(EDGES)))
        w.full(0, top, 0.30, wallmat, col)
        w.front(wallmat, 0, L, base, top, 0.05, col, back=True)
        p = portals.get(e)
        c = centre(p, e, bid) if p else L / 2
        small = p and p["kind"] in ("side", "porch")  # a plain door does not show from far away
        gap = (c - p["half"] - p.get("shoulder", 0), c + p["half"] + p.get("shoulder", 0)) if p and not small else None
        if p and not small:
            far_portal(w.at(c), p, st, block)
        if st["parapet"] == "scallop":
            k = max(1, round(L / (st["scallop"] * 2)))
            for j in range(k):  # one coarse scallop for two real ones
                x, q = (j + 0.5) * L / k, L / k / 2
                put(B, m, [(x - q, OUTER, top), (x + q, OUTER, top), (x + q * 0.55, OUTER, top + 0.58), (x - q * 0.55, OUTER, top + 0.58)], (0, -1, 0), 0.85)
        for z in st["bands"]:
            w.tiles(BAND, 0, L, z - 0.1, z + 0.1, OUTER - 0.03)
        wide = st["registers"][-1] if st["registers"][-1].get("every") else None
        if wide:
            for a, b in ((0, gap[0]), (gap[1], L)) if gap else ((0, L),):
                w.front("paint", a, b, wide["z"][1] - 0.1, wide["z"][1] + PINK, OUTER - 0.08, tint("pink", 0.9))
        if L < 4 or same(e, block.get("plain", [])):
            continue
        n = max(1, round((L - 1.4) / st["pitch"] / (1 if L < 30 else 1.0)))
        for j in range(n):
            x = 0.7 + (j + 0.5) * (L - 1.4) / n
            if gap and gap[0] - 0.4 < x < gap[1] + 0.4:
                continue
            for reg in st["registers"]:
                if reg is wide:
                    continue
                hw = reg["recess"] / 2
                w.front(B, x - hw, x + hw, *reg["z"], OUTER - 0.012, 0.8)
                for r in reg["rows"]:
                    zt = r["head"] + r.get("rise", 0) * 0.7
                    if r["kind"] == "grille":
                        w.grille(LACE, x, r["sill"], r["w"], zt - r["sill"], OUTER - 0.05)
                        continue
                    w.front("glass_lit" if RNG.random() < 0.3 else "glass", x - r["w"] / 2, x + r["w"] / 2, r["sill"], zt, OUTER - 0.05)
        if wide:  # the top storey of block D has one wide window over two lower ones
            r = wide["rows"][0]
            for a, b in ((0.95, gap[0] - 0.95), (gap[1] + 0.95, L - 0.5)) if gap else ((0.5, L - 0.5),):
                k = round((b - a) / (st["pitch"] * wide["every"]))
                for j in range(k):
                    P = (b - a) / k
                    x, q = a + (j + 0.5) * P, (P - wide["pier"]) / 2
                    w.front(B, x - q, x + q, wide["z"][0], wide["z"][1] - 0.1, OUTER - 0.012, 0.75)
                    w.grille(GRILLE, x, wide["z"][0], r["w"], r["head"] - wide["z"][0], OUTER - 0.05)
    put("paint", Matrix(), [(x, -z, base) for x, z in FP], (0, 0, 1), tint("roof"))
    for d in dome_list(block):
        dome(d[0], d[1], base, d[2], d[3], coarse=True)
    for c in block["canopies"]:
        m, L = wall_matrix(c["a"], c["b"])
        h = c["width"] / 2
        q = [(0, -h, base + 1.7), (L, -h, base + 1.7), (L, h, base + 2.9), (0, h, base + 2.9)]
        put("paint", m, q, (0, 0, 1), tint("steel", 0.7)); put("paint", m, q, (0, 0, -1), tint("steel", 0.5))
    export(f"block-{bid}-far")


def far_portal(w, p, st, block):
    H, hw, y = p["height"], p["half"], -0.45
    w.box(B, -hw, hw, y, 3.0, 0, H, 1.0, skip="B")
    if p["kind"] == "modern":
        r, F, layers = hw - p["pier"] - 0.5, block["floor"], p["block"]
        (h1, i, _), g = layers[1], layers[-1][0]
        pts = [(-r, F), (r, F), *[(r * math.cos(math.pi * k / 10), p["spring"] + (p["rise"] - 0.5) * math.sin(math.pi * k / 10) ** 0.86) for k in range(11)]]
        put("glass_green", w.m, [(x, y - 0.04, z) for x, z in pts], (0, -1, 0), 1.0, [((x + r) / 1.1, z / 1.5) for x, z in pts])
        w.box(B, -h1, h1, y - 0.7, y, 0, i, 1.0, skip="KB")
        w.front(B, -layers[2][0], layers[2][0], 0, layers[2][1], y - 0.72, 0.6); box_glass(w, -g, g, F, p["loggia"][1], y - 0.76, 6, 6)
        w.front("paint", -g, g, p["loggia"][0] - 0.55, p["loggia"][0], y - 0.79, tint("maroon_f"))
        return
    if p["kind"] == "court3":
        rx, nz, zs = hw * 0.7, COURT3["arch"], COURT3["spring"]
        (hx, sill, head), (xa, xb, za, zb) = COURT3["window"], COURT3["panels"]
        for z in st["bands"]:
            w.tiles(BAND, -hw, hw, z - 0.1, z + 0.1, y - 0.02)
        w.front(B, -rx, rx, 0, COURT3["top"], y - 0.04, 0.7)
        for s in (-1, 1):
            w.tiles(AQUA, *sorted((s * 1.86, s * 2.72)), 2.6, 7.45, y - 0.07)
            w.tiles(AQUA, *sorted((s * xa, s * xb)), za, zb, y - 0.05)
        w.tiles(STAR, -1.62, 1.62, 0.45, nz, y - 0.08); w.tiles(STAR, -hx, hx, sill, head, y - 0.05)
        pts = [(-1.42, 0.45), (1.42, 0.45), *arc(0, zs, 1.42, 1.28, 4)]
        put("glass_lit", w.m, [(x, y - 0.12, z) for x, z in pts], (0, -1, 0))
        return
    cream = p["kind"] == "cream"
    k = H / 12.4 if cream else H / 10.5
    rx, zr = hw * 0.7, (10.7 if cream else 8.9) * k
    w.front(B, -rx, rx, 0, zr, y - 0.03, 0.7)
    r, zs, nz = 1.45, (7.3 if cream else 5.4) * k, (9.1 if cream else 7.3) * k
    for s in (-1, 1):
        a, b = sorted((s * (rx - 0.2), s * 1.95))
        if cream:
            w.front("paint", a, b, 0.6, zr - 0.3, y - 0.06, tint("panel"))
        else:
            w.tiles(MOSAIC if p["kind"] == "gate" else AQUA, a, b, 2.5, zr - 0.3, y - 0.06)
    w.tiles(STAR, -1.75, 1.75, 0.45, nz, y - 0.07)
    pts = arc(0, zs, r, 1.35, 4)
    put("paint" if cream else B if p["kind"] == "library" else "glass_lit", w.m, [(x, y - 0.25, z) for x, z in [(-r, 0.45), (r, 0.45), *pts]], (0, -1, 0), tint("cream", 0.7) if cream else 1.0)
    if p["kind"] != "gate" and p["kind"] != "court":  # window over the door
        a, b = (6.0 * k, 7.7 * k) if cream else (4.35, 6.4)
        w.front("glass_lit", -b + a + 0.6, b - a - 0.6, a, b, y - 0.4); w.front("glass", -OPEN, OPEN, block["floor"], block["floor"] + OPEN_H, y - 0.4)
    if st["parapet"] == "scallop":
        for s in (-1, 1):
            w.at(s * (hw - 0.5), y + 0.5).box(B, -0.5, 0.5, -0.5, 0.5, H, H + 1.3, 1.0, skip="B")


args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
for bid in args or list("ABCDEF"):
    build(bid)
    far(bid)
