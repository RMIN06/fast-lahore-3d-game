"""Sculpts the two chess pieces that a lathe cannot make: the knight and the bishop's mitre.

Own work. Each head is a signed distance field (smooth unions of simple solids), turned into a mesh,
thinned out by Blender, and written with exact normals and baked corner shading to sculpt-data.ts.

Run:  "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P src/minigames/chess/sculpt.py
Preview: the same with SHOT=C:/.../knight.png in front.
Units here are millimetres: x to the side, y up, z the way the piece looks.
"""
import base64, os, sys
import bpy, numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
V = lambda *a: np.array(a, float)
length = lambda p: np.sqrt((p * p).sum(-1))


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


smax = lambda a, b, k: -smin(-a, -b, k)


def cone(p, a, b, ra, rb, flat=1.):
    """Capsule from a to b with a changing radius; `flat` < 1 makes it narrower in x."""
    s = V(1 / flat, 1, 1)
    p, a, b = p * s, a * s, b * s
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return (length(p - a - t[:, None] * ab) - (ra + (rb - ra) * t)) * min(1, flat)


def ball(p, c, r):
    """Ellipsoid (good enough distance near its surface)."""
    q = (p - c) / r
    k0, k1 = length(q), length(q / r)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def turn(p, c, deg, axis="x"):
    """Points in the frame of something turned about c."""
    a = np.radians(deg)
    q = p - c
    i, j = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[axis]
    out = q.copy()
    out[:, i] = np.cos(a) * q[:, i] + np.sin(a) * q[:, j]
    out[:, j] = -np.sin(a) * q[:, i] + np.cos(a) * q[:, j]
    return out


def knight(p0):
    p = p0.copy()
    p[:, 0] = np.abs(p[:, 0])  # both sides alike
    x, y, z = p.T
    # Neck: a strong S-curve rising from the base, leaning back, then forward at the poll.
    d = cone(p, V(0, 11, 0), V(0, 21, -2.2), 13.2, 11.0, .84)
    d = smin(d, cone(p, V(0, 21, -2.2), V(0, 34, -4.2), 11.0, 8.6, .72), 4)
    d = smin(d, cone(p, V(0, 34, -4.2), V(0, 45, -1.6), 8.6, 6.6, .70), 4)
    d = smin(d, ball(p, V(0, 21, 5.4), V(8.2, 9.5, 8.0)), 5)  # chest
    # Hollow under the jaw.
    d = smax(d, -cone(p, V(-20, 28.5, 12.6), V(20, 28.5, 12.6), 5.6, 5.6), 3.5)
    # Head: cheek, brow and a long nose pointing down and forward.
    d = smin(d, cone(p, V(0, 45.5, .6), V(0, 35.2, 13.6), 6.1, 3.9, .74), 2.2)
    d = smin(d, ball(p, V(0, 39.6, 3.6), V(5.7, 6.7, 6.2)), 1.6)
    d = smin(d, ball(p, V(0, 34.2, 14.6), V(3.5, 3.7, 3.6)), 1.8)  # muzzle
    d = smin(d, cone(p, V(0, 33.4, 8.6), V(0, 31.5, 13.0), 2.7, 2.2, .85), 1.4)  # lower jaw
    # Dished face between brow and nose, on both sides.
    d = smax(d, -ball(p, V(7.7, 38.6, 11.6), V(4.2, 3.0, 6.4)), 1.6)
    # Mouth.
    q = turn(p, V(0, 32.7, 13.6), 14)
    d = smax(d, -(np.maximum(np.abs(q[:, 1]) - .42, np.abs(q[:, 2] - 1.6) - 4.4)), .5)
    # Nostrils.
    d = smax(d, -ball(p, V(3.25, 35.3, 16.4), V(1.0, .95, 1.5)), .6)
    # Eyes under a brow ridge.
    d = smax(d, -ball(p, V(5.6, 43.0, 5.3), V(1.9, 1.7, 2.6)), .9)
    d = smin(d, ball(turn(p, V(4.05, 42.9, 5.3), 25), V(0, 0, 0), V(1.15, 1.25, 1.9)), .25)
    d = smin(d, cone(p, V(4.2, 45.4, 2.6), V(3.6, 43.6, 8.2), 1.15, .8), .9)
    # Ears: upright, turned slightly out, hollow in front.
    e = cone(p, V(2.6, 47.6, -1.6), V(3.9, 54.6, -.9), 2.75, .75)
    e = smax(e, -cone(p, V(3.4, 49.6, 1.4), V(4.2, 53.6, .6), 1.6, .6), .5)
    d = smin(d, e, 1.0)
    # Mane: a crest from the forelock down the neck, combed into locks.
    path = [V(0, 50.2, 2.6), V(0, 51.6, -2.0), V(0, 48.2, -7.2), V(0, 41.0, -10.8), V(0, 32.0, -13.2), V(0, 22.5, -13.6), V(0, 15.0, -12.2)]
    wide = [1.6, 2.4, 3.2, 3.8, 4.0, 3.8, 2.6]
    m = np.full(len(p), 1e3)
    for (a, b), (ra, rb) in zip(zip(path, path[1:]), zip(wide, wide[1:])):
        m = smin(m, cone(p, a, b, ra, rb, .92), 1.2)
    ang = np.arctan2(y - 30, -(z - 6))  # around the arch of the neck
    lock = np.abs(np.sin(ang * 6.6 - x * .42 + .5))  # broad locks, swept to the side
    strand = np.abs(np.sin(ang * 26 - x * 1.5))
    m = m + (.8 * (1 - lock) ** 2.5 + .16 * (1 - strand)) * np.clip((53 - y) / 3, 0, 1)
    d = smin(d, m, .7)
    # Flat underneath, where the turned base takes over.
    return np.maximum(d, 12.6 - y)


def mitre(p):
    """Bishop's head from the collar up: a pointed egg with the slanted cut."""
    y = p[:, 1]
    r = np.sqrt(p[:, 0] ** 2 + p[:, 2] ** 2)
    # Egg profile: radius by height.
    t = np.clip((y - 44.5) / 17.6, -.2, 1.2)
    prof = 8.25 * np.sqrt(np.clip(1 - np.clip((t - .36) / .64, 0, 1) ** 1.75, 0, 1)) * np.clip(.74 + .26 * np.sin(np.clip(t / .36, 0, 1) * np.pi / 2), 0, 1)
    body = np.maximum((r - prof) * .72, 44.5 - y)
    body = np.maximum(body, y - 62.1)
    body = smin(body, length(p - V(0, 63.4, 0)) - 2.45, .5)
    q = turn(p, V(0, 57.2, 3.4), 38)
    cut = np.maximum(np.abs(q[:, 1]) - .72, -q[:, 2] - 3.2)
    return smax(body, -cut, .35)


def gradient(f, p, e=.05):
    g = np.stack([f(p + V(*(e if i == k else 0 for i in range(3)))) - f(p - V(*(e if i == k else 0 for i in range(3)))) for k in range(3)], -1)
    return g / np.maximum(length(g), 1e-9)[:, None], length(g) / (2 * e)


def surface(f, lo, hi, step):
    """Surface nets: one vertex per crossed cell, one quad per crossed edge."""
    ax = [np.arange(l, h + step, step) for l, h in zip(lo, hi)]
    n = [len(a) for a in ax]
    P = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
    D = np.concatenate([f(c) for c in np.array_split(P, 12)]).reshape(n)
    S = D < 0
    m = [k - 1 for k in n]
    total, count = np.zeros((*m, 3)), np.zeros(m)
    quads = []
    corner = lambda i, j, k: (slice(i, i + m[0]), slice(j, j + m[1]), slice(k, k + m[2]))
    for axis in range(3):
        u, v = [k for k in range(3) if k != axis]
        for a in (0, 1):
            for b in (0, 1):
                o = [0, 0, 0]
                o[u], o[v] = a, b
                e = list(o)
                e[axis] = 1
                d0, d1 = D[corner(*o)], D[corner(*e)]
                hit = (d0 < 0) != (d1 < 0)
                t = np.where(hit, d0 / np.where(hit, d0 - d1, 1), 0)
                at = np.zeros((*m, 3)) + o
                at[..., axis] = t
                total += at * hit[..., None]
                count += hit
    live = count > 0
    ids = np.full(m, -1)
    ids[live] = np.arange(live.sum())
    base = np.stack(np.meshgrid(*[a[:-1] for a in ax], indexing="ij"), -1)
    verts = (base + total / np.maximum(count, 1)[..., None] * step)[live]
    for axis in range(3):
        u, v = [k for k in range(3) if k != axis]
        cut = [slice(1, -1)] * 3
        cut[axis] = slice(0, -1)
        nxt = list(cut)
        nxt[axis] = slice(1, None)
        s0, s1 = S[tuple(cut)], S[tuple(nxt)]
        for flip in (False, True):
            I = np.argwhere((s0 & ~s1) if not flip else (~s0 & s1))
            I[:, u] += 1
            I[:, v] += 1
            c = []
            for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
                J = I.copy()
                J[:, u] -= a
                J[:, v] -= b
                c.append(ids[tuple(J.T)])
            q = np.stack(c, -1)
            quads.append(q[:, ::-1] if flip != (axis == 1) else q)
    return verts, np.concatenate(quads)


def build(name, f, lo, hi, step, triangles, open_below):
    verts, quads = surface(f, lo, hi, step)
    for _ in range(3):
        g, k = gradient(f, verts)
        verts = verts - g * (np.clip(f(verts) / np.maximum(k, .3), -.4, .4))[:, None]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], quads.tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    # The hidden underside is not needed.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if all(v.co.y < open_below for v in q.verts)], context="FACES")
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me)
    mod = ob.modifiers.new("thin", "DECIMATE")
    mod.ratio = triangles / len(me.polygons)
    done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    P = np.array([v.co[:] for v in done.vertices])
    T = np.array([t.vertices[:] for t in done.polygons])
    N, _ = gradient(f, P, .22)
    # Make sure the winding agrees with the normals.
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    bad = (fn * N[T].sum(1)).sum(-1) < 0
    T[bad] = T[bad][:, ::-1]
    ao = np.ones(len(P))
    for h, w in ((.8, .45), (2., .35), (4.5, .3)):
        ao -= w * np.clip(1 - f(P + N * h) / h, 0, 1)
    ao = np.clip(ao, .12, 1)
    print(f"{name}: {len(P)} vertices, {len(T)} triangles, {bad.sum()} turned, box {P.min(0).round(1)} {P.max(0).round(1)}")
    return P, N, ao, T


def pack(P, N, ao, T):
    b = lambda a: base64.b64encode(a.tobytes()).decode()
    return {"positions": b(np.round(P * 400).astype("<i2")), "normals": b(np.round(N * 127).astype("i1")),
            "shade": b(np.round(ao * 255).astype("u1")), "indices": b(T.astype("<u2"))}


def shot(parts, path):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for i, (P, N, ao, T) in enumerate(parts):
        views = (0, 45, 90, 200) if i == 0 else (90,)
        for k, deg in enumerate(views):
            me = bpy.data.meshes.new("s")
            me.from_pydata(P.tolist(), [], T.tolist())
            me.normals_split_custom_set_from_vertices(N.tolist())
            c = me.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
            c.data.foreach_set("color", np.repeat(ao[:, None], 4, 1).ravel())
            o = bpy.data.objects.new("s", me)
            bpy.context.collection.objects.link(o)
            o.rotation_euler = (np.pi / 2, 0, np.radians(deg))
            o.location = (k * 44 + i * 176, 0, 0)
    s = bpy.context.scene
    s.render.engine = "BLENDER_WORKBENCH"
    s.display.shading.light = "STUDIO"
    s.display.shading.color_type = "VERTEX"
    s.display.shading.show_cavity = True
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    bpy.context.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 225
    cam.location = (88, -200, 62)
    cam.rotation_euler = (np.radians(82), 0, 0)
    cam.data.clip_end = 1000
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = 1500, 460
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)


parts = [
    build("knight", knight, (-15, 11, -20), (15, 59, 21), .75, 2300, 13.2),
    build("mitre", mitre, (-10, 43, -10), (10, 67, 10), .55, 900, 45),
]
if os.environ.get("SHOT"):
    shot(parts, os.environ["SHOT"])
else:
    out = ["// Written by sculpt.py: do not edit. Knight and bishop heads (own work).",
           "// Positions are 1/400 mm, base64 of little-endian arrays.", ""]
    for name, part in zip(("KNIGHT", "MITRE"), parts):
        out.append(f"export const {name} = {{")
        for k, v in pack(*part).items():
            out.append(f"  {k}:\n    '{v}',")
        out.append("};")
    with open(os.path.join(HERE, "sculpt-data.ts"), "w", newline="\n") as fh:
        fh.write("\n".join(out) + "\n")
