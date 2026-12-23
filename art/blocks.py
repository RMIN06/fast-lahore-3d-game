"""Exterior of each block, near and far version: blender -b --factory-startup -P art/blocks.py -- [ids]

Reads data/campus.json (footprints) and data/details/blocks.json (portals, domes, styles...).
Writes public/world/block-<id>.glb + .json and block-<id>-far.glb (under 3k triangles, for far away).
"""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from facade import *

DATA = details("blocks")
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


def mass(w, hw, y0, D, H, low, rx, zr, bands):
    """Projecting portal block: front with a rectangular opening, sides and back above the wings."""
    for s in (-1, 1):
        a, b = sorted((s * rx, s * hw))
        w.front(B, a, b, 0, H - 0.3, y0)
        for z in bands:
            w.band(a, b, z, y0)
        w.side(B, s * hw, y0, 1.6, 0, low - 0.6, s); w.side(B, s * hw, y0, D, low - 0.6, H, s)
        for z in bands:
            w.band_side(s * hw, y0, 1.6, z, s)
    w.front(B, -rx, rx, zr, zr + 2 * HEADER, y0, 0.97, header=zr)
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


def open_doorway(w, F, y, wood=False):
    """A real opening: two leaves folded inwards against the sides and a dark box behind it.
    The box has its own material (`doorway`) so the game can hide it while the interior is shown."""
    for s in (-1, 1):
        for x, d in ((s * (OPEN - 0.02), -s), (s * (OPEN + 0.02), s)):
            W, H, a, b = OPEN - 0.03, OPEN_H - 0.05, y + 0.04, y + 0.01 + OPEN
            put("door", w.m, [(x, a, F + 0.01), (x, b, F + 0.01), (x, b, F + 0.01 + H), (x, a, F + 0.01 + H)], (d, 0, 0), (W / 4, H / 4, 1.0 if wood else 0.0), [(0, 0), (W, 0), (W, H), (0, H)])
        w.box("window", *sorted((s * (OPEN + 0.03), s * (OPEN + 0.12))), y - 0.05, y + 0.1, F, F + OPEN_H + 0.09, skip="KB")
    w.box("window", -OPEN - 0.03, OPEN + 0.03, y - 0.05, y + 0.1, F + OPEN_H, F + OPEN_H + 0.09, skip="KLR")
    q, d, h = 1.7, y + 1.6, F + 3.1
    w.front("doorway", -q, q, F - 0.03, h, d)
    w.side("doorway", -q, y, d, F - 0.03, h, 1); w.side("doorway", q, y, d, F - 0.03, h, -1)
    w.flat("doorway", -q, q, y, d, h, -1); w.flat("doorway", -q, q, y, d, F - 0.01, 1)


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
        pipe(w, s * (hw + 0.1), 0, low, -0.18, 0.04, "pvc")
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
            MAN["plants"].append({"kind": "ladypalm", "x": round(x, 2), "z": round(z, 2), "y": F + 0.74, "s": 0.55})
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
    for s in (-1, 1):  # flanking piers
        if sh:
            q = w.at(s * (hw + sh / 2)); a = sh / 2
            top = low + 0.35
            y = -0.62
            f = q.at(0, y - OUTER)
            plain_zone(f, -a, a, 0, top, bands, slit=s * (a - 0.8))
            for d_ in (-1, 1):
                q.side(B, d_ * a, y, 3.0, 0, top, d_)
            q.front(B, -a, a, low - 0.6, top, 3.0, back=True); q.front("paint", -a, a, 0, top - 0.3, 0.42, tint("dark"))
            q.flat("paint", -a, a, y, 3.0, top, 1, tint("coping"))
            if p.get("niche"):
                blind_niche(f, -s * 0.5, 4.7)
        else:
            half = edge / 2 + 0.03
            a, b = sorted((s * hw, s * half))
            w.front(B, a, b, 0, low, -0.18); w.side(B, s * half, -0.18, 2.4, 0, low, s); w.flat("paint", a, b, -0.18, 2.4, low, 1, tint("coping"))
            for z in bands:
                w.band(a, b, z, -0.18); w.band_side(s * half, -0.18, 2.4, z, s)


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
    for s in (-1, 1):
        w.front(B, *sorted((s * (OPEN + 0.1), s * r)), 0, top, yc, 0.88)
    put(B, w.m, [(x, yc, z) for x, z in pts], (0, -1, 0), 0.6)
    head = arc(0, 5.85, 0.8, 0.75, 6, 0.3)
    arch_window(w.at(0, yc - 0.04), head, 4.35, 0.0, 0.0)
    strip(w, B, grow(head, 0.0), grow(head, HEADER), yc - 0.03)
    w.box(B, -1.0, 1.0, yc - 0.3, yc, 4.1, 4.3, 1.0, skip="K", header=4.1); w.box(B, -0.8, 0.8, yc - 0.18, yc, 3.95, 4.1, 0.8, skip="KT")
    letters(w, p["letters"], 0, yc - 0.03, 3.42, 0.34, tint("frame"))
    open_doorway(w, F, yc)
    threshold(w, rx, y0, F)
    core(w, hw - 0.05, F, H - 0.5)
    pier_solids(w, [(X, hw, y0, 2.4), (r, X, y1, 2.4), (OPEN + 0.15, r, yc, 2.4)])
    w.front(B, -hw, hw, H - 0.02, H, y0 - 0.05)
    scallops(w, -hw, hw, H, st["scallop"], y0, y0 + 0.28)
    for s in (-1, 1):
        if s != p["signSide"]:
            MAN["lamps"].append(lantern(w, s * (rx + 0.5), 3.1, y0))
    block_sign(w, p["signSide"] * (hw + rx) / 2, 2.95, y0, p["sign"])


# ---------------------------------------------------------------- the modern block
def holed(w, mat, x0, x1, z0, z1, y, rects, col):
    """Wall face minus rectangles (x0, x1, z0, z1)."""
    cuts = sorted({z0, z1, *[min(max(v, z0), z1) for q in rects for v in q[2:]]})
    for a, b in zip(cuts, cuts[1:]):
        x = x0
        for q in sorted(q for q in rects if q[2] < (a + b) / 2 < q[3]):
            w.front(mat, x, q[0], a, b, y, col); x = q[1]
        w.front(mat, x, x1, a, b, y, col)


BAR = tint("frame", 0.9)


def teal(w, x0, x1, z, y):
    """Thin dark teal band of the modern block."""
    w.tiles(TURQ, x0, x1, z - 0.1, z + 0.1, y - 0.012, 0.36)


def stepped_arch(w, mat, pts, z0, y, dx, dy, end, col, dark, n=3):
    """Arch frame that steps inwards n times. Returns the opening left for the glass."""
    zs = pts[0][1]
    for i in range(n + 1):
        yy = y + i * dy
        to = end if i == n else yy + dy
        reveal(w, mat, pts, yy, to, dark)
        for s in (-1, 1):
            w.side(mat, pts[0 if s > 0 else -1][0], yy, to, z0, zs, -s, dark)
        if i < n:
            inner = grow(pts, -dx)
            strip(w, mat, inner, pts, to, col)
            for s in (0, -1):
                w.front(mat, *sorted((inner[s][0], pts[s][0])), z0, zs, to, col)
            pts = inner
    return pts


def stepped_rect(w, x0, x1, z0, z1, y, dx, dy, end, n=3):
    """The same for a square window: steps at the sides and the top."""
    col, dark = tint("cream", 0.95), tint("cream", 0.66)
    w.flat("paint", x0, x1, y, end, z0, 1, tint("cream", 0.9))
    for i in range(n + 1):
        yy = y + i * dy
        to = end if i == n else yy + dy
        w.side("paint", x0, yy, to, z0, z1, 1, dark); w.side("paint", x1, yy, to, z0, z1, -1, dark)
        w.flat("paint", x0, x1, yy, to, z1, -1, tint("cream", 0.5))
        if i < n:
            w.front("paint", x0, x0 + dx, z0, z1, to, col); w.front("paint", x1 - dx, x1, z0, z1, to, col)
            w.front("paint", x0 + dx, x1 - dx, z1 - dx, z1, to, col)
            x0, x1, z1 = x0 + dx, x1 - dx, z1 - dx
    return x0, x1, z0, z1


def window_wall(w, x0, x1, z0, z1, y, nx, nz, lit=0.2):
    """Big dark glazing with thin bars, one pane per storey so some can light up."""
    for j in range(nz):
        pane(w, [(x0, z0 + (z1 - z0) * j / nz), (x1, z0 + (z1 - z0) * j / nz), (x1, z0 + (z1 - z0) * (j + 1) / nz), (x0, z0 + (z1 - z0) * (j + 1) / nz)], y, lit, "glass_green")
    for i in range(nx + 1):
        x = x0 + (x1 - x0) * i / nx
        w.front("paint", max(x0, x - 0.03), min(x1, x + 0.03), z0, z1, y - 0.03, BAR)
    for j in range(nz * 2 + 1):
        z = z0 + (z1 - z0) * j / nz / 2
        w.front("paint", x0, x1, max(z0, z - 0.03), min(z1, z + 0.03), y - 0.026, BAR)


def cream_reveal(w, x0, x1, z0, z1, y0, y1, col="cream", mat="paint"):
    c = (lambda k: tint(col, k)) if mat == "paint" else (lambda k: k)
    w.side(mat, x0, y0, y1, z0, z1, 1, c(0.72)); w.side(mat, x1, y0, y1, z0, z1, -1, c(0.72))
    w.flat(mat, x0, x1, y0, y1, z1, -1, c(0.5)); w.flat(mat, x0, x1, y0, y1, z0, 1, c(0.9))


def modern_wall(w, st, balcony, plan, span=None):
    top, y, cream = st["top"], OUTER, tint("cream")
    z0, z1 = st["plinth"], top - 0.55
    s0, s1 = span or (0.0, w.L)
    if s0 == 0:  # strips along the whole edge, once
        w.ledge(top - 0.55, top - 0.2, 1.0, "paint", cream, header=False, under=0.55)
        w.full(top - 0.2, top, 0.32, "paint", cream)
        w.front("paint", 0, w.L, top - 0.6, top, 0.05, cream, back=True)
    a0, a1 = (-0.34 * w.t0 if s0 == 0 else s0), (w.L + 0.34 * w.t1 if s1 == w.L else s1)
    w.front("paint", a0, a1, 0, z0, -0.34, tint("concrete", 0.8)); w.flat("paint", a0, a1, -0.34, OUTER, z0, 1, tint("concrete"))
    if not plan:
        w.front("paint", a0, a1, z0, z1, y, cream)
        return
    unit = {"arch": 5.8, "bay": 6.4}
    margin = 1.2 if s1 - s0 > 15 else 0.6
    k = (s1 - s0 - 2 * margin) / sum(unit[e] for e in plan)
    x = s0 + margin
    w.front("paint", a0, x, z0, z1, y, cream); w.front("paint", s1 - margin, a1, z0, z1, y, cream)
    for e in plan:
        W = unit[e] * k
        c = w.at(x + W / 2)
        x += W
        a = W / 2
        if e == "arch":
            r, zs, rise = a - 0.55, 8.4, min(3.8, a * 1.25)
            pts = arc(0, zs, r, rise, 9, 0.35)
            for s in (-1, 1):
                p, q = sorted((s * r, s * a))
                c.front("paint", p, q, z0, zs, y, cream)
                for z in st["bands"]:
                    if z < zs:
                        teal(c, p, q, z, y)
            spandrel(c, "paint", -a, a, zs + rise + 0.2, pts, y, lambda *_: cream)
            c.front("paint", -a, a, zs + rise + 0.2, z1, y, cream)
            for z in st["bands"]:  # above the springing the pier is what the arch leaves free
                if zs <= z < zs + rise:
                    h = max(q[0] for q in pts if q[1] >= z - 0.35) + 0.12
                    teal(c, h, a, z, y); teal(c, -a, -h, z, y)
            pts = stepped_arch(c, "paint", pts, 0.1, y, 0.16, 0.16, 0.25, tint("cream", 0.95), tint("cream", 0.64))
            r, rise = pts[0][0], max(q[1] for q in pts) - zs
            window_wall(c, -r, r, 0.1, zs, 0.25, 4, 4, 0.12)
            pane(c, pts, 0.25, 0.0, "glass_green")
            c.front("paint", -0.03, 0.03, zs, zs + rise * 0.98, 0.22, BAR)
            for s in (-1, 1):
                c.front("paint", *sorted((s * r * 0.5 - 0.03, s * r * 0.5 + 0.03)), zs, zs + rise * 0.72, 0.22, BAR)
        else:
            q = a - 0.45
            small = [(-q + i * (2 * q - 0.9) / 3, -q + i * (2 * q - 0.9) / 3 + 0.9, 11.2, 13.2) for i in range(4)]
            mid, big = (-q, q, 7.35, 10.0), (-q, q, 0.9, 5.3)
            holed(c, "paint", -a, a, z0, z1, y, [*small, mid, big], cream)
            for h in small:
                cream_reveal(c, *h, y, -0.05); window_wall(c, *h, -0.05, 1, 1, 0.35)
            cream_reveal(c, *mid, y, 0.9); window_wall(c, mid[0], mid[1], 7.35, 10.0, 0.9, 5, 1, 0.35)
            window_wall(c, *stepped_rect(c, *big, y, 0.15, 0.14, 0.16), 0.16, 4, 2, 0.35)
            out = -1.3 if balcony else -1.1
            c.box("paint", -q - 0.1, q + 0.1, out, y, 7.1, 7.38, cream, skip="K")
            c.box("paint", -q - 0.1, q + 0.1, out, out + 0.1, 7.38, 7.85, tint("cream", 0.95), skip="B")
            for i in range(6):
                px = -q + 0.02 + (2 * q - 0.04) * i / 5
                c.box("paint", px - 0.02, px + 0.02, out + 0.03, out + 0.07, 7.85, 8.25, tint("steel"), skip="KTB")
            for z in (8.05, 8.25):
                c.box("paint", -q - 0.1, q + 0.1, out + 0.03, out + 0.07, z, z + 0.04, tint("steel"), skip="KLR")
            if balcony:
                c.box("paint", -q * 0.5, q * 0.5, -0.9, y, 3.2, 5.6, cream, skip="K")
            for z in st["bands"]:
                teal(c, -a, -q, z, y); teal(c, q, a, z, y)


def modern_portal(w, p, st, edge, block):
    """Red brick mass with a segmental glass arch and nested square frames."""
    H, hw, y0 = p["height"], p["half"], -1.15
    r, zs, rise = hw - 1.45, 11.2, 4.7
    pts = [(r * math.cos(math.pi * i / 24), zs + rise * math.sin(math.pi * i / 24) ** 0.86) for i in range(25)]
    for s in (-1, 1):
        a, b = sorted((s * r, s * hw))
        w.front(B, a, b, 0, zs, y0); w.side(B, s * hw, y0, 5.0, 0, H, s)
        for z in st["bands"]:
            teal(w, a, b, z, y0); w.tiles_side(TURQ, s * (hw + 0.012), y0, 1.0, z - 0.1, z + 0.1, s, 0.36)
    spandrel(w, B, -hw, hw, H - 0.6, pts, y0)
    strip(w, B, pts, grow(pts, 2 * HEADER), y0 - 0.02, 0.92)
    pts = stepped_arch(w, B, pts, 0, y0, 0.2, 0.3, 0.3, 0.9, 0.58)
    r, rise = pts[0][0], pts[12][1] - zs
    w.front(B, -hw, hw, H - 0.6, H, y0 - 0.08, 0.95, header=H - 0.6); w.flat(B, -hw, hw, y0 - 0.08, y0, H - 0.6, -1, 0.5)
    w.front(B, -hw, hw, st["top"] - 1, H, 5.0, back=True); w.flat("paint", -hw, hw, y0 - 0.08, 5.0, H, 1, tint("roof"))
    put("glass_green", w.m, [(x, 0.3, z) for x, z in [(-r, 0), (r, 0), *pts]], (0, -1, 0))
    for i in range(-6, 7):
        x = r * i / 6.5
        w.front("paint", x - 0.03, x + 0.03, 0, zs + rise * max(0.05, 1 - (x / r) ** 2) ** 0.43 - 0.05, 0.27, BAR)
    for z in (13.6, 14.7):
        h = min((abs(q[0]) for q in pts if q[1] <= z), default=r)
        w.front("paint", -h, h, z - 0.03, z + 0.03, 0.274, BAR)
    # Inner brick block with stepped square frames.
    h1, t1, yb = r - 0.45, 13.0, y0 + 0.25
    frames = [(h1, t1), (h1 - 1.0, t1 - 0.95), (h1 - 1.9, t1 - 1.9), (3.1, 8.9)]
    w.side(B, -h1, yb, 0.3, 0, t1, -1, 0.7); w.side(B, h1, yb, 0.3, 0, t1, 1, 0.7); w.flat(B, -h1, h1, yb, 0.3, t1, 1)
    for i, ((h, t), (h2, t2)) in enumerate(zip(frames, frames[1:])):
        yk = yb + i * 0.3
        col = 1.0 - 0.09 * i
        w.front(B, -h, -h2, 0, t2, yk, col); w.front(B, h2, h, 0, t2, yk, col)
        w.front(B, -h, h, t2, t2 + 2 * HEADER, yk, col, header=t2); w.front(B, -h, h, t2 + 2 * HEADER, t, yk, col)
        for z in st["bands"]:
            if z < t2:
                teal(w, -h, -h2, z, yk); teal(w, h2, h, z, yk)
        yn = yk + (0.3 if i < 2 else 0.9)
        for s in (-1, 1):
            w.side(B, s * h2, yk, yn, 0, t2, -s, 0.6)
        w.flat(B, -h2, h2, yk, yn, t2, -1, 0.42)
    yk = yb + 0.6
    yg = yk + 0.9
    window_wall(w, -3.1, 3.1, 6.1, 8.9, yg, 4, 1, 0.6)
    w.box("paint", -3.1, 3.1, yk + 0.05, yg, 5.6, 6.1, tint("cream"), skip="KLR")
    for z in (6.35, 6.6, 6.85, 7.05):
        w.box("paint", -3.1, 3.1, yk + 0.1, yk + 0.14, z, z + 0.045, tint("steel"), skip="KLR")
    for i in range(7):
        x = -3.05 + 6.1 * i / 6
        w.box("paint", x - 0.025, x + 0.025, yk + 0.09, yk + 0.14, 6.1, 7.08, tint("steel"), skip="KTB")
    d = p["door"]
    window_wall(w, -3.1, -d / 2 - 0.07, 0, 2.5, yg, 2, 1, 0.5); window_wall(w, d / 2 + 0.07, 3.1, 0, 2.5, yg, 2, 1, 0.5)
    window_wall(w, -3.1, 3.1, 2.5, 5.6, yg, 5, 1, 0.5)
    double_door(w, 0, 0, d, 2.43, yg - 0.04)
    block_sign(w, p["signSide"] * (h1 - 0.5), 3.1, yb, p["sign"])
    MAN["lamps"] += [lantern(w, s * (h1 - 0.5), 3.9, yb) for s in (-1, 1)]


def side_door(w, p, F):
    """Plain glazed entrance with a flat canopy; the wall leaves x within +-2.2 free for it."""
    y, z1, t = OUTER - 0.05, F + OPEN_H + 0.09, F + 3.3
    for s in (-1, 1):
        w.box("paint", *sorted((s * (OPEN + 0.1), s * 2.2)), y, -0.02, 0, t, tint("trim"), skip="KB")
    w.front("paint", -OPEN - 0.1, OPEN + 0.1, z1, t, y, tint("trim")); w.flat("paint", -OPEN - 0.1, OPEN + 0.1, y, -0.02, z1, -1, tint("trim", 0.6))
    open_doorway(w, F, -0.02)
    threshold(w, OPEN + 0.3, y, F)
    w.box("paint", -2.6, 2.6, y - 1.7, y, t, t + 0.25, tint("trim"), skip="K")
    lx, lz = w.world(0, y - 0.8)
    MAN["lamps"].append([round(lx, 2), round(F + 3.1, 2), round(lz, 2)])


def porch_door(w, p, st, edge, block):
    """Plain wooden doorway in a brick wall below a porch roof: no canopy of its own, one step up."""
    F, half, top = block["floor"], p["half"], st["registers"][-1]["z"][1]
    z = F + OPEN_H + 0.09
    for s in (-1, 1):
        w.front(B, *sorted((s * (OPEN + 0.12), s * half)), 0, z, OUTER)
        w.side(B, s * (OPEN + 0.12), OUTER, -0.02, F, z, -s, 0.8)
    w.front(B, -half, half, z, top, OUTER)
    w.flat("paint", -OPEN - 0.12, OPEN + 0.12, OUTER, -0.02, z, -1, tint("trim", 0.7))
    open_doorway(w, F, -0.02, True)
    front = OUTER - 0.3
    w.front("marble", -half, half, 0, F, front, 0.85)
    for s in (-1, 1):
        w.side("marble", s * half, front, 0.05, 0, F, s, 0.85)
    w.flat("marble", -half, half, front, 0.05, F + 0.003)
    MAN["walk"].append({"polygon": [[round(v, 3) for v in w.world(x, y)] for x, y in ((-half, front), (half, front), (half, 0.05), (-half, 0.05))], "y": F})
    lx, lz = w.world(0, OUTER - 0.5)
    MAN["lamps"].append([round(lx, 2), round(F + 3.0, 2), round(lz, 2)])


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


def portico(p, st):
    m, L = wall_matrix(*orient(p["back"]))
    w, D, F, top, bands = Wall(m, L), p["depth"], p["floor"], st["top"], st["bands"]
    yf, T = -D, 0.85
    f = w.at(0, yf)
    pier = 0.95
    r = (L - 3 * pier) / 4
    arcs = [(pier + r, r, 4.4, 1.75), (2 * pier + 3 * r, r, 4.4, 1.75)]
    arcade(f, L, None, arcs, 0, top, 0, T, bands)
    # Which end is open? The one whose corner is not on the footprint wall.
    fp = BUILDINGS["A"]["footprint"]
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
        scallops(q, 0.0, l, top, st["scallop"], 0, 0.28)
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
    for g, z in ((0.45, 0.15), (0.0, F)):
        x0, x1 = (a - (0 if s else g), b + (g if s else 0))
        w.flat("marble", x0, x1, yf - 0.5 - g, 0, z); w.front("marble", x0, x1, z - 0.15, z, yf - 0.5 - g, 0.85)
        w.side("marble", x1 if s else x0, yf - 0.5 - g, 0, z - 0.15, z, 1 if s else -1, 0.85)
        MAN["walk"].append({"polygon": [[round(v, 3) for v in w.world(x, y)] for x, y in ((x0, yf - 0.5 - g), (x1, yf - 0.5 - g), (x1, 0), (x0, 0))], "y": z})
    for y in (yf - 0.3, yf + T + 0.35):
        w.flat("paint", a + 0.2, b - 0.2, y - 0.06, y + 0.06, F + 0.012, 1, tint("inlay"))
    w.flat("paint", (b if s else a) - 0.26, (b if s else a) - 0.14 , yf - 0.3, -0.3, F + 0.012, 1, tint("inlay"))
    # Two mirrored stairs up to a landing with a rail.
    z1, n = 4.05, 22
    w.box(B, 0, L, -1.15, 0, z1 - 0.35, z1, 0.9, skip="KLR")
    for x in range(int(L / 0.24)):
        q = 0.12 + x * 0.24
        if not any(abs(q - c) < 0.75 for c in (L * 0.5 - 0.85, L * 0.5 + 0.85)):
            baluster(w, q, -1.08, z1, 0.85)
    w.box("paint", 0, L, -1.13, -1.03, z1 + 0.85, z1 + 0.93, tint("rail"), skip="LR")
    for c, sgn in ((L * 0.27, 1), (L * 0.73, -1)):
        q = w.at(c, -2.45)
        spiral(q, F, z1, 0.45, 1.5, math.pi * 0.5 + sgn * 1.45 * math.pi + (0 if sgn > 0 else 0), -sgn * 1.45 * math.pi, n)
        lathe(q, "paint", [(0.12, F), (0.12, z1 + 0.6)], 8, tint("trim"), smooth_group())
        x, z = w.world(c, -2.45)
        MAN["solids"].append(solid(x, z, 2.7, 2.7, 3.0, yaw_of(w), F))
    camera_notice(f, pier / 2, 3.0, 0)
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


def wing(w, st, x0, x1, slit0, slit1, plain=False, low_arch=False, lit=0.3):
    """Bays between x0 and x1 of a wall."""
    bands = st["bands"]
    L = x1 - x0
    z = max(1.9 if slit0 else 0.55, 0.3), max(1.9 if slit1 else 0.55, 0.3)
    n = 0 if plain else int(max(0, round((L - sum(z)) / st["pitch"])))
    a0, a1 = (x0 - 0.30 * w.t0 if x0 == 0 else x0), (x1 + 0.30 * w.t1 if x1 == w.L else x1)
    last = 0.0
    regs = st["registers"]
    zlow, zhigh = st["plinth"], regs[-1]["z"][1]
    if n == 0:
        w.front(B, a0, a1, st["plinth"], zhigh, OUTER)
        for zb in bands:
            w.band(a0, a1, zb, OUTER)
    else:
        pitch = (L - sum(z)) / n
        plain_zone(w, a0, x0 + z[0], zlow, zhigh, bands, x0 + z[0] * 0.5 if slit0 else None)
        plain_zone(w, x1 - z[1], a1, zlow, zhigh, bands, x1 - z[1] * 0.5 if slit1 else None)
        for i, reg in enumerate(regs):
            register(w, x0 + z[0], n, pitch, reg, bands, lit, low_arch)
            if i:  # brick between two rows of recesses, with a stepped cornice
                a, b = regs[i - 1]["z"][1], reg["z"][0]
                xa, xb = x0 + z[0], x1 - z[1]
                w.front(B, xa, xb, a, a + 2 * HEADER, OUTER, 0.97, header=a)
                w.front(B, xa, xb, a + 2 * HEADER, b, OUTER)
                w.box(B, xa, xb, OUTER - 0.06, OUTER, b - 0.3, b - 0.3 + HEADER, 0.95, skip="KLR", header=b - 0.3)
                w.flat(B, xa, xb, OUTER, PANEL + 0.16, b, 1, 0.9)
    return a0, a1, zhigh


def crown(w, st, a0, a1, zhigh, base, towers=(False, False)):
    """Everything above the bays: lintels, string course, parapet."""
    top = st["top"]
    w.front(B, a0, a1, zhigh, zhigh + 2 * HEADER, OUTER, 0.97, header=zhigh)
    w.front(B, a0, a1, zhigh + 2 * HEADER, top - 0.28, OUTER)
    w.front(B, a0, a1, top - 0.28, top - 0.14, OUTER, 0.9, header=top - 0.28)
    w.front(B, a0, a1, top - 0.14, top, OUTER - 0.05, 0.98, header=top - 0.14); w.flat(B, a0, a1, OUTER - 0.05, OUTER, top - 0.14, -1, 0.5)
    w.flat("paint" if st["parapet"] == "plain" else B, a0, a1, OUTER - 0.05, 0.05, top, 1, tint("coping") if st["parapet"] == "plain" else 0.95)
    w.front(B, max(0, a0), min(w.L, a1), base, top, 0.05, 0.85, back=True)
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
            w.box(B, x - 0.24, x + 0.24, OUTER + 0.02, 0.2, top, top + 0.75, 1.0, skip="B")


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


FEATURES = {"archglass": archglass, "screen": screen, "niche": niche_wall}
PORTALS = {"gate": hall_portal, "court": hall_portal, "cream": cream_portal, "library": library_portal, "modern": modern_portal, "porch": porch_door}


def same(e, edges):
    return any(orient(x) == e for x in edges)


def build(bid):
    block, seed = DATA["blocks"][bid], ord(bid)
    st = DATA["styles"][block["style"]]
    RNG.seed(seed)
    MAN.clear(); MAN.update({"lamps": [], "plants": [], "solids": [], "walk": []})
    load(bid)
    base = st["top"] - 0.55
    portals = {orient(p["edge"]): p for p in block["portals"]}
    n = len(EDGES)
    towers = {min(range(n), key=lambda k: math.dist(FP[k], q)) for q in block["turrets"]}
    returns = set()
    for e, p in portals.items():  # short side walls of a projecting portal are drawn with the portal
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
        p = portals.get(e)
        plain = same(e, block.get("plain", []))
        feature = next((f["kind"] for f in block["features"] if orient(f["edge"]) == e), None)
        if block["style"] == "modern":
            if p and p["kind"] == "modern":
                PORTALS["modern"](w.at(L / 2), p, st, L, block)
                for a, b in ((0, L / 2 - p["half"]), (L / 2 + p["half"], L)):
                    w.front("paint", a, b, 0, st["top"], OUTER, tint("cream"))
                continue
            side_west = any(math.dist(e[k], q) < 0.1 for k in (0, 1) for o in portals if portals[o]["kind"] == "modern" for q in o)
            plan = [] if L < 9 else ["arch", "arch", "bay"] if side_west else ["bay"] + ["arch", "bay"] * round((L - 8.8) / 12.2)
            if side_west and any(math.dist(e[0], q) < 0.1 for o in portals if portals[o]["kind"] == "modern" for q in o):
                plan = plan[::-1]
            if p:  # a door with a plain bay and an arch on each side
                c = centre(p, e, bid)
                modern_wall(w, st, False, ["arch", "bay"], (0.0, c - 2.2)); modern_wall(w, st, False, ["bay", "arch"], (c + 2.2, L))
                w.front("paint", c - 2.2, c + 2.2, block["floor"] + 3.3, st["top"] - 0.55, OUTER, tint("cream"))
                side_door(w.at(c), p, block["floor"])
                continue
            modern_wall(w, st, same(e, block.get("balconySides", [])), plan)
            continue
        if p and (p.get("whole") or p["kind"] == "library"):
            PORTALS[p["kind"]](w.at(centre(p, e, bid)), p, st, L, block)
            continue
        spans = [(0.0, L)]
        if p:
            c = centre(p, e, bid)
            g = p["half"] + p["shoulder"]
            PORTALS[p["kind"]](w.at(c), p, st, L, block)
            spans = [(0.0, c - g), (c + g, L)]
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
        if L > 12:
            for j in range(int(L / 11)):
                x = 0.62 + (j + 0.5) * L / max(1, int(L / 11))
                if not p or all(abs(x - (s + t) / 2) < (t - s) / 2 - 0.5 for s, t in spans if s <= x <= t) and any(s <= x <= t for s, t in spans):
                    pipe(w, x, 0.1, st["top"] - 0.9, OUTER - 0.02, 0.04, "pipe" if j % 2 == 0 else "pvc")
    roofs(bid, block, st, base)
    if block.get("portico"):
        portico(block["portico"], st)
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
    top, modern = st["top"], block["style"] == "modern"
    base, wallmat, col = top - 0.55, "paint" if modern else B, tint("cream") if modern else 1.0
    portals = {orient(p["edge"]): p for p in block["portals"]}
    for i, e in enumerate(EDGES):
        if same(e, block.get("skip", [])):
            continue
        m, L = wall_matrix(*e)
        w = Wall(m, L, turn(i), turn((i + 1) % len(EDGES)))
        w.full(0, top, 0.30, wallmat, col)
        w.front(wallmat, 0, L, base, top, 0.05, col, back=True)
        p = portals.get(e)
        c = centre(p, e, bid) if p else L / 2
        gap = (c - p["half"] - p.get("shoulder", 0), c + p["half"] + p.get("shoulder", 0)) if p and p["kind"] != "side" else None
        if p and p["kind"] != "side":
            far_portal(w.at(c), p, st, block)
        if st["parapet"] == "scallop":
            k = max(1, round(L / (st["scallop"] * 2)))
            for j in range(k):  # one coarse scallop for two real ones
                x, q = (j + 0.5) * L / k, L / k / 2
                put(B, m, [(x - q, OUTER, top), (x + q, OUTER, top), (x + q * 0.55, OUTER, top + 0.58), (x - q * 0.55, OUTER, top + 0.58)], (0, -1, 0), 0.85)
        for z in st["bands"]:
            w.tiles(TURQ if modern else BAND, 0, L, z - 0.1, z + 0.1, OUTER - 0.03)
        if L < 4 or same(e, block.get("plain", [])):
            continue
        if modern:
            n = max(1, round(L / 6))
            for j in range(n):
                x, a = (j + 0.5) * L / n, L / n * 0.4
                if gap and gap[0] < x < gap[1]:
                    continue
                if j % 3 == 1:
                    w.front("glass_green", x - a, x + a, 0.9, 5.3, -0.34); w.front("glass_green", x - a, x + a, 7.4, 10, -0.34); w.front("glass_green", x - a, x + a, 11.2, 13.2, -0.34)
                else:
                    put("glass_green", m, [(x + q, -0.34, z) for q, z in [(-a, 0.1), (a, 0.1), *arc(0, 8.4, a, 3.4, 3)]], (0, -1, 0))
            continue
        n = max(1, round((L - 1.4) / st["pitch"] / (1 if L < 30 else 1.0)))
        for j in range(n):
            x = 0.7 + (j + 0.5) * (L - 1.4) / n
            if gap and gap[0] - 0.4 < x < gap[1] + 0.4:
                continue
            for reg in st["registers"]:
                hw = reg["recess"] / 2
                w.front(B, x - hw, x + hw, *reg["z"], OUTER - 0.012, 0.8)
                for r in reg["rows"]:
                    zt = r["head"] + r.get("rise", 0) * 0.7
                    w.front("glass_lit" if RNG.random() < 0.3 else "glass", x - r["w"] / 2, x + r["w"] / 2, r["sill"], zt, OUTER - 0.05)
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
        r = hw - 1.45
        put("glass_green", w.m, [(x, y - 0.04, z) for x, z in [(-r, 0), (r, 0), *arc(0, 11.2, r, 4.7, 5, 0)]], (0, -1, 0))
        w.front(B, -r + 1, r - 1, 0, 13, y - 0.08); w.front("glass_lit", -3.1, 3.1, 0, 8.9, y - 0.12)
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
