"""Clothes and extras made here because MakeHuman has none: kameez, shalwar, dupatta, hijab, hood,
backpack, glasses, caps, apron. All own work. Blender axes: x to the person's left, -y front, z up.

Everything is shaped against the finished body, so it fits any slider setting.
"""
from human import *
import bmesh
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree


class Fit:
    """The dressed-so-far body: rays for shaping, nearest points for skin weights."""

    def __init__(self, V, F, W, P):
        self.V, self.F, self.W, self.P = V, F, W, P
        self.kd = KDTree(len(V))
        for i, v in enumerate(V):
            self.kd.insert(v, i)
        self.kd.balance()
        self.layers = [(V, F)]
        self.weighted = [(V, F, W)]
        self.bvh = self.skin = BVHTree.FromPolygons(V.tolist(), F)
        limbs = [i for i, n in enumerate(NAMES) if n[:-2] in ("upperarm", "lowerarm", "hand") or n.split("_")[0] in FINGERS]
        trunk = W[:, limbs].sum(1) < 0.5
        self.trunk = BVHTree.FromPolygons(V.tolist(), [f for f in F if trunk[list(f)].all()])

    def add(self, V, F, W):
        """Later pieces lie on top of this one."""
        self.layers.append((np.asarray(V), F))
        verts, faces, base = [], [], 0
        for v, f in self.layers:
            verts += v.tolist()
            faces += [tuple(i + base for i in p) for p in f]
            base += len(v)
        self.bvh = BVHTree.FromPolygons(verts, faces)
        self.weighted.append((np.asarray(V), F, np.asarray(W)))

    def torso(self, arms=True):
        """Everything worn so far without head, forearms and hands (and without upper arms)."""
        limbs = ("lowerarm", "hand") if arms else ("upperarm", "lowerarm", "hand")
        off = [i for i, n in enumerate(NAMES) if n in ("head", "jaw", "lid_l", "lid_r") or n[:-2] in limbs or n.split("_")[0] in FINGERS]
        verts, faces, base = [], [], 0
        for v, f, w in self.weighted:
            ok = w[:, off].sum(1) < 0.62
            verts += v.tolist()
            faces += [tuple(i + base for i in p) for p in f if ok[list(p)].all()]
            base += len(v)
        return BVHTree.FromPolygons(verts, faces)

    def at(self, bone):
        return self.P[INDEX[bone]]

    def near(self, V, k=6):
        out = np.zeros((len(V), len(NAMES)))
        for i, v in enumerate(V):
            for _, j, d in self.kd.find_n(v, k):
                out[i] += self.W[j] / (d + 0.004) ** 2
        return out / out.sum(1, keepdims=True)

    def near_top(self, V, k=6):
        """Like near, but follows whatever is worn outermost."""
        P, W = np.vstack([v for v, _, _ in self.weighted[1:]] or [self.V]), np.vstack([w for _, _, w in self.weighted[1:]] or [self.W])
        kd = KDTree(len(P))
        for i, v in enumerate(P):
            kd.insert(v, i)
        kd.balance()
        out = np.zeros((len(V), len(NAMES)))
        for i, v in enumerate(V):
            for _, j, d in kd.find_n(v, k):
                out[i] += W[j] / (d + 0.004) ** 2
        return out / out.sum(1, keepdims=True)

    def hit(self, origin, direction, bvh=None, far=2.0):
        loc, *_ = (bvh or self.bvh).ray_cast(Vector(origin), Vector(direction), far)
        return None if loc is None else np.array(loc)

    def around(self, c, d, start=0.6, bvh=None):
        """First surface met when looking from outside toward c along -d; distance from c."""
        d = d / np.linalg.norm(d)
        p = self.hit(c + d * start, -d, bvh)
        return 0.0 if p is None else max(0.0, float(np.dot(p - c, d)))


def from_arrays(name, V, F, UV=None, W=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(V, float).tolist(), [], [tuple(int(i) for i in f) for f in F])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    layer = me.uv_layers.new(name="UVMap")
    if UV is not None:
        flat = np.array([UV[i] for f in F for i in f], np.float32)
        layer.data.foreach_set("uv", flat.ravel())
    if W is not None:
        set_weights(ob, tidy(W))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.is_boundary], dist=1e-6)  # the back seam of closed goods
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    return ob


def grid(R, closed=False, uv=1.0):
    """Faces and UVs (in metres) for an array of rows x columns x 3. A closed one repeats its first column:
    with a shared column the last strip would run back across the whole picture and print its shade over it."""
    R = np.asarray(R, float)
    if closed:
        R = np.concatenate([R, R[:, :1]], 1)
    r, c = R.shape[:2]
    V = R.reshape(-1, 3)
    F = [(i * c + j, i * c + j + 1, (i + 1) * c + j + 1, (i + 1) * c + j) for i in range(r - 1) for j in range(c - 1)]
    du = np.linalg.norm(np.diff(R, axis=1), axis=2).mean(0)
    dv = np.linalg.norm(np.diff(R, axis=0), axis=2).mean(1)
    u, v = np.concatenate([[0], np.cumsum(du)]), np.concatenate([[0], np.cumsum(dv)])
    UV = np.stack(np.broadcast_arrays(u[None], v[:, None]), -1).reshape(-1, 2) * uv
    return V, F, UV


def blur(a, n=1, closed=True, axis=-1):
    """Small repeated smoothing along one axis."""
    a = np.moveaxis(np.asarray(a, float), axis, -1)
    for _ in range(n):
        if closed:
            a = (np.roll(a, 1, -1) + 2 * a + np.roll(a, -1, -1)) / 4
        else:
            p = np.concatenate([a[..., :1], a, a[..., -1:]], -1)
            a = (p[..., :-2] + 2 * a + p[..., 2:]) / 4
    return np.moveaxis(a, -1, axis)


def lap_weights(fit, V, own=None, blend=(0.17, 0.07), bend=(0.13, -0.24), middle=0.045):
    """One soft rule for all cloth between waist and knee, whether shirt, apron or what is worn under them: layers that
    follow the bones alike cannot come through each other. The bend at the hips is long, so a shirt lies over the lap
    instead of folding into it. `own` (weights) stays above the waist and on sleeves."""
    hip, knee = fit.at("thigh_l")[2], fit.at("calf_l")[2]
    z = V[:, 2]
    follow = smooth((hip + bend[0] - z) / (bend[0] - bend[1]))
    # The knee bends the cloth where it bends the leg, a little higher, so that a hem falls over the knee and does not stick out.
    legs = fit.W[:, [INDEX[f"{b}_{s}"] for b in ("calf", "thigh") for s in "lr"]]
    calf, both = legs[:, :2].sum(1), legs.sum(1)
    at = np.linspace(knee - 0.24, knee + 0.24, 33)
    share = []
    for h in at:
        near = (np.abs(fit.V[:, 2] - h) < 0.012) & (both > 0.9)
        share.append(calf[near].sum() / max(both[near].sum(), 1e-9))
    shin = np.interp(z - 0.03, at, np.maximum.accumulate(np.array(share)[::-1])[::-1]) * follow
    # Softer towards the waist, or a buttoned front gapes there when one leg goes forward.
    wide = middle + 0.075 * smooth(z, hip - 0.05, hip + 0.10)
    left = smooth((V[:, 0] + wide) / (2 * wide))
    # A loose kameez is moved by both legs together (fit.own < 1): it hangs between them instead of wrapping round one.
    own_leg = getattr(fit, "own", 1.0)
    left, bent = 0.5 + (left - 0.5) * own_leg, 0.5 + (left - 0.5) * own_leg ** 2
    shin = shin * (0.4 + 0.6 * own_leg)
    W = np.zeros((len(V), len(NAMES)))
    W[:, INDEX["pelvis"]] = 1 - follow
    for s, side in (("l", left), ("r", 1 - left)):
        W[:, INDEX[f"thigh_{s}"]] = (follow - shin) * side
        W[:, INDEX[f"calf_{s}"]] = shin * (bent if s == "l" else 1 - bent)
    if own is not None:
        arms = own[:, [i for i, n in enumerate(NAMES) if n[:-2] in ("clavicle", "upperarm", "lowerarm", "hand") or n.split("_")[0] in FINGERS]].sum(1)
        k = (smooth((hip + blend[0] - z) / (blend[0] - blend[1])) * (1 - smooth(arms, 0.0, 0.1)))[:, None]
        W = own * (1 - k) + W * k
    return W


def hem_chain(ob):
    """The bottom edge of a top, in order. Closed loops come back closed; an open shirt front ends at its two sides."""
    for tall in (0.035, 0.05, 0.065, 0.08, 0.1):  # a curved shirt tail rises at the hips: go up until the edge is whole
        chain, closed = low_edge(ob, tall)
        ends = co(ob)[[chain[0], chain[-1]]]
        if closed or np.linalg.norm(ends[0, :2] - ends[1, :2]) < 0.06:
            return chain, closed
    raise SystemExit(f"{ob.name}: the hem is not whole")


def low_edge(ob, tall):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    edges = [e for e in bm.edges if e.is_boundary]
    low = min(v.co.z for e in edges for v in e.verts)
    edges = [e for e in edges if all(v.co.z < low + tall for v in e.verts)]
    link = {}
    for e in edges:
        a, b = (v.index for v in e.verts)
        link.setdefault(a, []).append(b)
        link.setdefault(b, []).append(a)
    seen, best, closed = set(), [], False
    for a in sorted(link, key=lambda i: len(link[i])):
        if a in seen:
            continue
        chain = [a]
        seen.add(a)
        while True:
            n = next((x for x in link[chain[-1]] if x not in seen), None)
            if n is None:
                break
            seen.add(n)
            chain.append(n)
        if len(chain) > len(best):
            best, closed = chain, chain[0] in link[chain[-1]]
    bm.free()
    return best, closed


def kameez(fit, top, length, flare=0.10, slit=0.10, seed=0, rows=12, fold=0.010, over=None, back=0.020):
    """Extend a shirt down to a long kurta with side slits. Returns the lower panels, welded to the hem."""
    r = np.random.default_rng(seed)
    V, W = co(top), weights(top)
    ids, closed = hem_chain(top)
    ring = V[ids]
    c = np.array([0.0, (ring[:, 1].min() + ring[:, 1].max()) / 2])
    d = ring[:, :2] - c
    r0 = np.linalg.norm(d, axis=1)
    phi = np.arctan2(d[:, 1], d[:, 0])  # 0 = left side, -90 deg = front
    d = d / r0[:, None]
    under = BVHTree.FromPolygons(co(over).tolist(), [tuple(p.vertices) for p in over.data.polygons]) if over else fit.trunk
    z0, z1 = ring[:, 2], fit.at("calf_l")[2] + length
    t = np.linspace(0, 1, rows + 1)
    cols = len(ring)
    R = np.zeros((rows + 1, cols, 3))
    R[0] = ring
    reach = r0.copy()
    waves3 = [(k, r.uniform(0, 6.3), r.uniform(0.5, 1)) for k in (5, 8, 11)]
    for i in range(1, rows + 1):
        z = z0 + (z1 - z0) * t[i]
        body = np.array([fit.around(np.array([c[0], c[1], z[j]]), np.array([*d[j], 0]), 0.5, fit.trunk) for j in range(cols)]) + 0.016
        body = np.maximum(body, np.array([fit.around(np.array([c[0], c[1], z[j]]), np.array([*d[j], 0]), 0.5, under) for j in range(cols)]) + 0.007)
        # Cloth spans the gap between the legs: take the widest nearby radius.
        near = np.abs((phi[:, None] - phi[None] + np.pi) % (2 * np.pi) - np.pi) < 0.35
        body = np.where(near, body[None], 0).max(1)
        reach = np.maximum(reach * (1 + flare / rows), blur(body, 3, closed))
        reach = np.maximum(blur(reach, 2, closed), body * 0.98)
        amp = fold * smooth(t[i], 0.0, 0.9)
        f = sum(a * np.sin(k * phi + p + 0.8 * t[i]) for k, p, a in waves3) / 1.5
        # Close to the legs in front and behind, or the hem stands off the lap like a shelf when somebody sits; wide at
        # the sides. Cloth hangs straight across from leg to leg: the outline is the hull of the body, never a dent.
        tight = c + d * (body + np.where(np.sin(phi) > 0, back, 0.020) + 0.055 * np.cos(phi) ** 2)[:, None]
        a = d @ np.stack([np.cos(np.linspace(0, 2 * np.pi, 180, False)), np.sin(np.linspace(0, 2 * np.pi, 180, False))])
        far = ((tight - c) @ np.stack([np.cos(np.linspace(0, 2 * np.pi, 180, False)), np.sin(np.linspace(0, 2 * np.pi, 180, False))])).max(0)
        hull = np.where(a > 0.05, far / np.maximum(a, 0.05), 9.0).min(1)
        rr = reach + (np.minimum(reach, hull) - reach) * smooth(t[i], 0.05, 0.6) + amp * f * 0.8
        rr = np.maximum(rr, body * 0.99)
        R[i, :, :2] = c + d * rr[:, None]
        R[i, :, 2] = z
    if not closed:  # a shirt front that overlaps: close it below the placket
        for i in range(1, rows + 1):
            k = smooth(t[i], 0, 0.25)
            m = (R[i, 0] + R[i, -1]) / 2
            for e, n in ((0, 1), (-1, -1)):
                R[i, e] = R[i, e] * (1 - k) + (m + (R[i, e + n] - m) * 0.0) * k
    # Front and back are separate below the slit.
    side_l, side_r = int(np.argmin(np.abs(phi))), int(np.argmin(np.pi - np.abs(phi)))
    order = np.arange(cols)
    if closed:
        a, b = side_r, side_l
        run = lambda s, e: [(s + k) % cols for k in range((e - s) % cols + 1)]
        one, two = run(a, b), run(b, a)
    else:
        a, b = sorted((side_l, side_r))
        one, two = list(order[a:b + 1]), None
        rest = [list(order[b:]), list(order[:a + 1])]
    pieces = [one] + ([two] if two else rest)
    Vs, Fs, UVs, base, off = [], [], [], 0, 0.0
    for p in pieces:
        S = R[:, p].copy()
        front = S[1:, :, 1].mean() < c[1]
        for e in (0, -1):
            if abs(S[0, e, 0]) > 0.7 * np.abs(ring[:, 0]).max():
                gap = smooth(t, slit, 1.0)
                S[:, e, 1] += (-0.022 if front else 0.022) * gap
                S[:, e, 0] *= 1 - 0.05 * gap
        v, f, uv = grid(S)
        Vs.append(v)
        Fs += [tuple(i + base for i in q) for q in f]
        UVs.append(uv + [off, 0])
        base += len(v)
        off += uv[:, 0].max() + 0.02
    V2, UV2 = np.vstack(Vs), np.vstack(UVs)
    # Weights start as the hem's own, then follow the legs.
    kd = KDTree(cols)
    for j, q in enumerate(ring):
        kd.insert((q[0], q[1], 0), j)
    kd.balance()
    first = np.concatenate([np.tile(np.array(p), rows + 1) for p in pieces])
    W2 = lap_weights(fit, V2, W[np.array(ids)[first]])
    ob = from_arrays("kameez", V2, Fs, UV2 / max(UV2.max(), 1e-6), W2)
    fix_winding(ob, fit)
    return ob


def under_tunic(fit, ob, hem, depth=0.022, fade=(-0.01, 0.07), cut=None):
    """Trousers under a long shirt or an apron that ends at height `hem`: a little closer to the leg and following the
    same rule as the cloth over them (lap_weights). Everything fades out at the hem. What lies above `cut` over the hip
    joints is never seen and goes. Returns how hidden each point is (0..1)."""
    if cut is not None:
        top = fit.at("thigh_l")[2] + cut
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if min(v.co.z for v in f.verts) > top], context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bm.to_mesh(ob.data)
        bm.free()
        ob.data.update()
    V, W = co(ob), weights(ob)
    hidden = smooth(V[:, 2], hem + fade[0], hem + fade[1])
    n = np.empty(len(V) * 3, np.float32)
    ob.data.vertices.foreach_get("normal", n)
    n = n.reshape(-1, 3).astype(float) * [1, 1, 0.3]
    edges = np.array([e.vertices[:] for e in ob.data.edges])
    for _ in range(8):  # the way in of the whole leg, not of every fold
        m = n.copy()
        np.add.at(m, edges[:, 0], n[edges[:, 1]])
        np.add.at(m, edges[:, 1], n[edges[:, 0]])
        n = m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
    set_co(ob, V - n * (depth * hidden)[:, None])
    set_weights(ob, tidy(W * (1 - hidden[:, None]) + lap_weights(fit, V) * hidden[:, None]))
    return hidden


def fix_winding(ob, fit=None):
    """Make faces point away from the body axis."""
    V = co(ob)
    flip = 0
    for p in ob.data.polygons:
        c = V[list(p.vertices)].mean(0)
        flip += np.dot(np.array(p.normal)[:2], c[:2]) < 0
    if flip > len(ob.data.polygons) / 2:
        ob.data.flip_normals()


def shalwar(fit, ob, ease=0.042, seed=0, cuff=0.012):
    """Turn trousers into loose gathered shalwar."""
    r = np.random.default_rng(seed)
    V = co(ob)
    ph = r.uniform(0, 6.3, 6)
    for s, sign in (("l", 1), ("r", -1)):
        H, K, A = fit.at(f"thigh_{s}"), fit.at(f"calf_{s}"), fit.at(f"foot_{s}")
        m = V[:, 0] * sign > 0
        v = V[m]
        z = v[:, 2:3]
        axis = np.where(z > K[2], K + (H - K) * (z - K[2]) / (H[2] - K[2]), A + (K - A) * (z - A[2]) / (K[2] - A[2]))
        d = (v - axis) * [1, 1, 0]
        d[:, 0] = np.where((d[:, 0] * sign < 0) & (z[:, 0] > K[2] + 0.12), d[:, 0] * 0.4, d[:, 0])  # keep clear of the other leg
        rad = np.linalg.norm(d, axis=1, keepdims=True)
        n = d / np.maximum(rad, 1e-4)
        a = np.arctan2(n[:, 1], n[:, 0])
        u = (H[2] - v[:, 2]) / (H[2] - A[2])
        puff = ease * (0.3 * smooth(u, 0.02, 0.2) + 0.7 * smooth(u, 0.2, 0.5)) * (1 - 0.8 * smooth(u, 0.55, 1.0)) + cuff * smooth(u, 0.9, 1.0)
        folds = 0.35 * np.sin(5 * a + ph[0] + 2.2 * u) + 0.3 * np.sin(8 * a + ph[1] - 3 * u) + 0.35 * np.sin(34 * u + 2 * np.sin(2 * a + ph[2])) * smooth(u, 0.62, 0.9)
        v = v + n * (puff * (1 + 0.42 * folds))[:, None]
        v[:, 2] -= 0.02 * smooth(u, 0.8, 1)
        V[m] = v
    set_co(ob, V)


def loosen(fit, ob, amount=0.008, folds=0.004, seed=0, sleeves=0.0):
    """Give a top some ease and soft folds."""
    r = np.random.default_rng(seed)
    V = co(ob)
    nrm = np.empty(len(V) * 3, np.float32)
    ob.data.vertices.foreach_get("normal", nrm)
    nrm = nrm.reshape(-1, 3)
    p = r.uniform(0, 6.3, 6)
    z, a = V[:, 2], np.arctan2(V[:, 1], V[:, 0])
    f = np.sin(38 * z + 5 * V[:, 0] + p[0]) * 0.5 + np.sin(6 * a + 20 * z + p[1]) * 0.5
    k = np.full(len(V), amount)
    if sleeves:
        W = weights(ob)
        k += sleeves * W[:, [INDEX[f"{b}_{s}"] for b in ("upperarm", "lowerarm") for s in "lr"]].sum(1)
    neck = smooth((fit.at("neck_01")[2] - 0.05 - z) / 0.12)
    set_co(ob, V + nrm * (k * neck + folds * f * neck)[:, None])


def straight(fit, top, bottom, ease=0.012):
    """A top that hangs straight down from chest and shoulder blades to the widest place of the hips: no waist, nothing
    of the shape of chest or back. Sleeves and shoulders stay as they are."""
    V, W = co(top), weights(top)
    arm = W[:, [INDEX[f"{b}_{s}"] for b in ("upperarm", "lowerarm", "hand") for s in "lr"]].sum(1)
    faces = [tuple(p.vertices) for p in top.data.polygons if arm[list(p.vertices)].max() < 0.35]
    torso = BVHTree.FromPolygons(V.tolist(), faces)
    legs = BVHTree.FromPolygons(co(bottom).tolist(), [tuple(p.vertices) for p in bottom.data.polygons])
    pit, hip = fit.at("upperarm_l")[2] - 0.09, fit.at("thigh_l")[2] - 0.03
    z = np.linspace(hip, pit, 30)
    phi = np.linspace(-np.pi, np.pi, 72, False)
    out = np.stack([np.cos(phi), np.sin(phi)], 1)
    body = V[(arm < 0.1) & (V[:, 2] < pit)]
    c = np.array([0.0, (body[:, 1].min() + body[:, 1].max()) / 2])
    R = np.array([[max(fit.around(np.array([*c, h]), np.array([*d, 0]), 0.4, torso), fit.around(np.array([*c, h]), np.array([*d, 0]), 0.4, legs) + 0.012) for d in out] for h in z])
    # Seen from above: the hull, so that nothing lies in between the shoulder blades or under the chest.
    turn = out @ out.T
    far = (R[:, :, None] * turn[None]).max(1)
    R = np.where(turn[None] > 0.05, far[:, :, None] / np.maximum(turn[None], 0.05), 9.0).min(1)
    # Seen from the side: a taut line from the chest to the hips.
    for j in range(len(phi)):
        for i in range(len(z)):
            for k in range(i):
                m = np.arange(k + 1, i)
                if len(m):
                    R[m, j] = np.maximum(R[m, j], R[k, j] + (R[i, j] - R[k, j]) * (m - k) / (i - k))
    # Under the widest place it never comes in again.
    R = blur(blur(np.maximum.accumulate(R[::-1], 0)[::-1] * 0.5 + R * 0.5, 2), 2, False, 0) + ease
    d = V[:, :2] - c
    r = np.linalg.norm(d, axis=1)
    a = (np.arctan2(d[:, 1], d[:, 0]) + np.pi) / (2 * np.pi) * len(phi)
    lo, f = np.floor(a).astype(int) % len(phi), a - np.floor(a)
    h = np.clip((V[:, 2] - hip) / (pit - hip), 0, 1) * (len(z) - 1)
    k, g = np.minimum(h.astype(int), len(z) - 2), h - np.minimum(h.astype(int), len(z) - 2)
    at = lambda row, col: R[row, col % len(phi)]
    want = (at(k, lo) * (1 - f) + at(k, lo + 1) * f) * (1 - g) + (at(k + 1, lo) * (1 - f) + at(k + 1, lo + 1) * f) * g
    share = (1 - smooth(arm, 0.05, 0.45)) * (1 - smooth(V[:, 2], pit - 0.02, pit + 0.07))
    more = np.maximum(want - r, 0) * share
    V[:, :2] += d / np.maximum(r, 1e-6)[:, None] * more[:, None]
    set_co(top, V)
    print("RESULT straight: out by at most", more.max().round(3), "m", flush=True)


def strip(fit, path, width, cols=9, rows=46, off=0.012, pleat=0.006, pleats=3.0, seed=0, stiff=0.0, name="dupatta", thick=0.0, taper=None, bvh=None):
    """A band of cloth laid over the body. `path` rows: point, outward direction, width direction."""
    r = np.random.default_rng(seed)
    pts = np.array([p for p, _, _ in path], float)
    outs = np.array([o / np.linalg.norm(o) for o in np.array([o for _, o, _ in path], float)])
    wide = np.array([w for _, _, w in path], float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    at = np.linspace(0, s[-1], rows)
    ease = lambda A: blur(np.stack([np.interp(at, s, A[:, k]) for k in range(3)], 1), 3, False, 0)
    pts, outs, wide = ease(pts), ease(outs), ease(wide)
    outs /= np.linalg.norm(outs, axis=1, keepdims=True)
    wide /= np.linalg.norm(wide, axis=1, keepdims=True)
    u = np.linspace(-0.5, 0.5, cols)
    ph = r.uniform(0, 6.3, 4)
    R = np.zeros((rows, cols, 3))
    depth = np.zeros((rows, cols))
    for i in range(rows):
        w = width * (1 if taper is None else taper(at[i] / s[-1]))
        for j in range(cols):
            p = pts[i] + wide[i] * u[j] * w
            h = fit.hit(p + outs[i] * 0.45, -outs[i], bvh, 0.9)
            depth[i, j] = -0.2 if h is None else np.dot(h - p, outs[i])
            R[i, j] = p
    # Hanging parts fall straight from the last point that touches the body.
    depth = np.maximum(depth, blur(blur(depth, 4, False, 0), 2, False, 1))
    if stiff:
        depth = np.maximum(depth, np.quantile(depth, 0.5, 1, keepdims=True) - stiff)
    k = np.arange(cols) / (cols - 1)
    fold = pleat * np.sin(2 * np.pi * pleats * k[None] + ph[0] + 1.1 * np.sin(at[:, None] * 4 + ph[1]))
    R += outs[:, None] * (depth + off + np.abs(pleat) + fold)[..., None]
    if thick:  # closed band with a back side
        R = np.concatenate([R, (R - outs[:, None] * thick)[:, ::-1]], 1)
    V, F, UV = grid(R, bool(thick))
    return V, F, UV


def dupatta(fit, style="front", seed=0):
    """A long soft band over the left shoulder: 'long' hangs to the thighs front and back, 'side' is a short cloth."""
    r = np.random.default_rng(seed)
    torso = fit.torso()
    sh = fit.at("upperarm_l")
    zc = sh[2] - 0.055
    wide = style == "long"
    cols = 13 if wide else 8
    v = np.linspace(0, 1, cols)
    x_in, x_out = 0.070, sh[0] * (0.90 if wide else 0.80)
    X = x_in + (x_out - x_in) * v
    ph = r.uniform(0, 6.3, 5)
    rows, k = [], 0
    pleats = 3.2 if wide else 2.2

    def lift(depth):
        """Distance from the clothes underneath: soft lengthwise pleats that wander a little."""
        nonlocal k
        k += 1
        return 0.013 + depth * (0.5 + 0.5 * np.sin(v * 2 * np.pi * pleats + ph[0] + 0.05 * k + 0.6 * np.sin(0.23 * k + ph[1])))

    def flat(x, z, side, depth):
        """Points at (x, z) lying on the front (-1) or the back (+1)."""
        up = lift(depth)
        out = []
        for a, b, u in zip(x, z, up):
            p = fit.hit([a, 0.7 * side, b], [0, -side, 0], torso)
            y = p[1] * side if p is not None else -1.0
            if rows:  # cloth hangs straight down from the last thing it touches
                y = max(y, np.array(rows[-1])[:, 1].dot(side * np.ones(cols)) / cols - 0.012 - u if p is None else y)
            out.append([a, y * side + side * u, b])
        rows.append(out)

    def over(angles):
        for q in angles:
            d = np.array([0, -np.cos(q), np.sin(q)])
            up = lift(0.012) + 0.004
            rows.append([np.array([x, sh[1], zc]) + d * (max(fit.around(np.array([x, sh[1], zc]), d, 0.4, torso), 0.05) + u) for x, u in zip(X, up)])

    low_b = fit.at("pelvis")[2] - 0.10 if wide else fit.at("pelvis")[2] + 0.22
    low_f = fit.at("pelvis")[2] - 0.20 if wide else fit.at("spine_01")[2] - 0.02
    n = 20 if wide else 12
    bend = np.radians(np.linspace(18, 162, 8))
    depth = 0.020 if wide else 0.010
    hem = lambda t: 0.018 * np.sin(2.4 * v + ph[2]) * t
    back, front = [], []
    for t in np.linspace(0, 1, n):  # both ends are laid from the shoulder down, so that they can hang
        flat(X * (1 + 0.05 * t) + 0.012 * t * np.sin(2.2 * t + ph[3]), zc + (low_b - zc) * t + hem(t), 1, depth * (0.6 + 0.6 * t))
    back, rows[:] = rows[::-1], []
    over(bend[::-1])
    turn, rows[:] = list(rows), []
    for t in np.linspace(0, 1, n):
        flat(X * (1 + 0.04 * t) + 0.016 * t * np.sin(2.0 * t + ph[4]), zc + (low_f - zc) * t - hem(t), -1, depth * (0.6 + 0.6 * t))
    front = list(rows)
    rows = back + turn + front
    R = np.array(rows)
    for _ in range(2):
        R = np.concatenate([R[:1], (R[:-2] + 2 * R[1:-1] + R[2:]) / 4, R[-1:]])
    V, F, UV = grid(R)
    return V, F, UV, fit.near_top(V, 6)


def hijab(fit, seed=0, long=0.0, back=0.0):
    """A head cover with a face opening, and a wrapped piece around the neck and shoulders; `long` (0..1) lets that
    piece hang further down over arms, chest and back, like a dupatta drawn over the head; `back` (0..1) the back alone."""
    r = np.random.default_rng(seed)
    V = fit.V
    head_w = fit.W[:, INDEX["head"]] + fit.W[:, INDEX["jaw"]] + fit.W[:, [INDEX[n] for n in ("lid_l", "lid_r")]].sum(1)
    H = V[head_w > 0.9]
    eye = fit.at("eye_l")
    c = np.array([0, (H[:, 1].min() + H[:, 1].max()) / 2 + 0.012, eye[2] - 0.004])
    chin = H[H[:, 1] < c[1] - 0.05][:, 2].min()
    # Polar grid around the face: u goes round the opening, v runs to the back of the head.
    nu, nv = 40, 15
    a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    up, side = np.cos(a), np.sin(a)
    edge = 1.0 / np.sqrt((up / np.where(up > 0, 0.74, 1.02)) ** 2 + (side / 0.99) ** 2)
    R = np.zeros((nv, nu))
    D = np.zeros((nv, nu, 3))
    for i in range(nv):
        k = i / (nv - 1)
        ang = edge + (np.pi * 0.9995 - edge) * k
        D[i] = np.stack([np.sin(ang) * side, -np.cos(ang), np.sin(ang) * up], 1)
        for j in range(nu):
            R[i, j] = min(fit.around(c, D[i, j], 0.5), 0.142)
    ears = blur(blur(R, 6, True, 1), 3, False, 0)
    R = np.maximum(R + 0.004, ears + 0.002)
    R = blur(blur(R, 2, True, 1), 1, False, 0) + 0.007
    ph = r.uniform(0, 6.3, 5)
    k = np.linspace(0, 1, nv)[:, None]
    R += 0.0035 * np.sin(5 * k * np.pi + 1.5 * np.sin(a + ph[0])[None]) * smooth(k, 0.1, 0.4) * smooth(1 - k, 0, 0.3)
    R += 0.004 * smooth(np.cos(a), 0.2, 1)[None] * smooth(1 - k, 0.6, 1)  # soft roll above the forehead
    for i, t in ((-1, 1.0), (-2, 0.9), (-3, 0.6), (-4, 0.3)):  # the columns meet in one point at the back
        R[i] += (R[-1].mean() - R[i]) * t
    tuck = c + D[0] * (R[0] - 0.013)[:, None]
    tuck2 = c + D[0] * (R[0] - 0.002)[:, None] + np.array([0, -0.004, 0])
    G = np.concatenate([tuck[None], tuck2[None], c + D * R[..., None]])
    V1, F1, UV1 = grid(G, True)
    W1 = np.zeros((len(V1), len(NAMES)))
    W1[:, INDEX["head"]] = 1
    down = smooth((chin + 0.01 - V1[:, 2]) / 0.05)
    W1[:, INDEX["neck_01"]] = down * 0.6
    W1[:, INDEX["head"]] = 1 - down * 0.6
    # Neck wrap: a column under the jaw that opens into a short cape over shoulders and chest.
    nk, sh = fit.at("neck_01"), fit.at("upperarm_l")
    torso = fit.torso()
    nu2 = 48
    b = np.linspace(0, 2 * np.pi, nu2, endpoint=False)
    dirs = np.stack([np.sin(b), -np.cos(b), np.zeros(nu2)], 1)  # 0 = front
    fr = smooth(np.cos(b), -0.3, 0.9)
    axis = np.array([0, c[1] + 0.012, 0])
    rows = []
    jaw_z = chin + 0.012 + (1 - fr) * (0.035 + 0.03 * long)  # a dupatta: well up under the head cover at the nape, or the inside shows
    z_low = np.full(nu2, nk[2] - 0.012) - fr * 0.012
    for i in range(6):  # the column
        k = i / 5
        z = jaw_z + (z_low - jaw_z) * k
        rr = np.array([fit.around(np.array([axis[0], axis[1], z[j]]), dirs[j], 0.4, fit.trunk) for j in range(nu2)])
        rr = np.clip(rr, 0.062 + 0.012 * fr + 0.014 * k, 0.092 + 0.02 * k)
        rows.append(axis + dirs * (rr + 0.007 + 0.010 * np.sin(np.pi * k))[:, None] + np.stack([0 * z, 0 * z, z], 1))
    hub = np.array([0, sh[1] + 0.01, sh[2] - 0.075])
    last = rows[-1] - hub
    flat = np.linalg.norm(last[:, :2], axis=1)
    out2 = last[:, :2] / flat[:, None]
    e0 = np.arctan2(last[:, 2], flat)
    e1 = np.radians(np.where(np.cos(b) > 0, 26 - 52 * np.cos(b) ** 2, 26 - 14 * np.cos(b) ** 2)) + 0.05 * np.sin(3 * b + ph[1])
    e1 = e1 - np.radians(long * np.where(np.cos(b) > 0, 26 - 6 * np.cos(b) ** 2, 26 + 8 * np.cos(b) ** 2))
    e1 = e1 - np.radians(back * 24 * np.where(np.cos(b) < 0, np.cos(b) ** 2, 0))
    steps = 9 + round(4 * long + 2 * back)
    for i in range(1, steps + 1):
        k = i / steps
        el = e0 + (e1 - e0) * k
        dd = np.stack([out2[:, 0] * np.cos(el), out2[:, 1] * np.cos(el), np.sin(el)], 1)
        rr = np.array([fit.around(hub, dd[j], 0.45, torso) for j in range(nu2)])
        rr = blur(np.maximum(rr, 0.05), 1) + 0.018
        r0 = np.linalg.norm(last, axis=1)
        blend = smooth(k, 0, 0.35)
        rows.append(hub + dd * np.maximum(rr, r0 * (1 - blend))[:, None])
    G2 = np.stack(rows)
    m = len(rows)
    for _ in range(2):
        G2[1:-1] = (G2[:-2] + 2 * G2[1:-1] + G2[2:]) / 4
    q = np.arange(m)[:, None] / (m - 1)
    wrap = 0.008 * np.sin(2 * np.pi * (3.0 * q + 0.45 * np.sin(b + ph[2])[None])) * smooth(q, 0.05, 0.2) * smooth(1 - q, 0, 0.15)
    G2 += dirs[None] * np.maximum(wrap, -0.002)[..., None] * (1 - 0.5 * q[..., None]) + np.array([0, 0, 1.0]) * np.maximum(wrap, -0.001)[..., None] * 0.8 * q[..., None]
    V2, F2, UV2 = grid(G2, True)
    W2 = fit.near_top(V2, 8)
    head = smooth((V2[:, 2] - (nk[2] + 0.0)) / 0.07)[:, None]
    H1 = np.zeros_like(W2)
    H1[:, INDEX["head"]], H1[:, INDEX["neck_01"]] = 0.45, 0.55
    W2 = W2 * (1 - head) + H1 * head
    n = len(V1)
    UV2 = UV2 + [0, UV1[:, 1].max() + 0.02]
    return np.vstack([V1, V2]), F1 + [tuple(i + n for i in f) for f in F2], np.vstack([UV1, UV2]), np.vstack([W1, W2])


def hood(fit, seed=0):
    """A hoodie's hood lying folded behind the neck: a soft roll, thin at the throat, full at the back."""
    nk = fit.at("neck_01")
    body = fit.torso()
    n, m = 36, 12
    a = np.linspace(-np.pi * 0.90, np.pi * 0.90, n)  # 0 = back
    back = smooth(np.cos(a), -0.75, 0.85)
    t = np.linspace(0, 2 * np.pi, m, endpoint=False)
    G = np.zeros((n, m, 3))

    def floor(p):
        """Top of whatever lies near this spot: shoulders, and the straps of a bag. The neck itself does not count."""
        hits = [fit.hit([p[0] + x, p[1] + y, nk[2] + 0.12], [0, 0, -1], body) for x, y in ((0, 0), (0.014, 0), (-0.014, 0), (0, 0.014), (0, -0.014))]
        return max([h[2] + 0.006 for h in hits if h is not None and h[2] < p[2] + 0.022], default=-1.0)

    for j in range(n):
        d = np.array([np.sin(a[j]), np.cos(a[j]), 0])
        c = np.array([0, nk[1] + 0.016, nk[2] - 0.004 - 0.012 * (1 - back[j])])
        inner = min(fit.around(c, d, 0.3, fit.trunk), 0.085) + 0.004
        rx, rz = 0.007 + 0.026 * back[j], 0.012 + 0.032 * back[j]
        low = 0.018 * back[j]  # it sags onto the back
        for i in range(m):
            wob = 1 + 0.09 * np.sin(3 * a[j] + 2 * t[i] + seed) * back[j]
            G[j, i] = c + d * (inner + rx + rx * np.cos(t[i]) * wob + low * 0.5 * (1 - np.sin(t[i]))) + np.array([0, 0, rz * np.sin(t[i]) * wob - low])
        for i in range(m):  # never inside the shoulders
            G[j, i, 2] = max(G[j, i, 2], floor(G[j, i]))
    G = blur(G, 1, False, 0)
    for j in range(n):
        for i in range(m):
            G[j, i, 2] = max(G[j, i, 2], floor(G[j, i]))
    V, F, UV = grid(G, True)
    W = fit.near(V, 8)
    W[:, [INDEX[k] for k in ("head", "jaw")]] = 0
    W[:, INDEX["spine_03"]] += 0.3
    return V, F, UV, W / W.sum(1, keepdims=True)


def tube(points, radius, sides=6, closed=False):
    """A thin round bar along points."""
    P = np.asarray(points, float)
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    n = np.cross(T, [0.31, 0.2, 0.93])
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    b = np.cross(T, n)
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    R = P[:, None] + radius * (np.cos(a)[None, :, None] * n[:, None] + np.sin(a)[None, :, None] * b[:, None])
    if closed:
        R = np.concatenate([R, R[:1]])
    return grid(R, True)


def join_arrays(parts):
    """One piece of goods; each part gets its own place in the picture, or their shading prints onto each other."""
    V, F, UV, base, off = [], [], [], 0, 0.0
    for v, f, uv in parts:
        V.append(v)
        F += [tuple(i + base for i in p) for p in f]
        UV.append(np.asarray(uv) + [off - np.min(np.asarray(uv)[:, 0]), 0])
        base += len(v)
        off = UV[-1][:, 0].max() + 0.012
    return np.vstack(V), F, np.vstack(UV)


def glasses(fit, wide=0.0255, tall=0.0168, square=2.6, thick=0.0013):
    """Plain thin frames resting on the nose; no lenses. The arms run along the skin, under any scarf."""
    e = fit.at("eye_l")
    a = np.linspace(0, 2 * np.pi, 18, endpoint=False)
    sup = lambda t: np.sign(t) * np.abs(t) ** (2 / square)
    front = e[1] - 0.0255
    parts = []
    for s in (1, -1):
        out = wide * sup(np.cos(a))
        ring = np.stack([s * (e[0] + 0.0005 + out), front + 0.004 * np.maximum(0, out / wide), e[2] - 0.001 + tall * sup(np.sin(a))], 1)
        parts.append(tube(ring, thick, 4, True))
        hinge = np.array([s * (e[0] + wide), front + 0.004, e[2] + 0.006])
        side = fit.around(np.array([0, e[1] + 0.06, hinge[2]]), np.array([float(s), 0, 0]), 0.3, fit.skin) + 0.002
        arm = np.array([hinge, [s * max(side, abs(hinge[0]) + 0.003), e[1] + 0.03, e[2] + 0.006], [s * side, e[1] + 0.085, e[2] + 0.003], [s * (side - 0.002), e[1] + 0.112, e[2] - 0.022]])
        parts.append(tube(arm, thick * 1.05, 4))
    b = np.linspace(-1, 1, 5)
    parts.append(tube(np.stack([b * (e[0] - wide), front - 0.003 * (1 - b * b), e[2] + 0.005 + 0.003 * (1 - b * b)], 1), thick, 4))
    V, F, UV = join_arrays(parts)
    W = np.zeros((len(V), len(NAMES)))
    W[:, INDEX["head"]] = 1
    return V, F, UV, W


def cap(fit, kind="peak", drop=0.0):
    """'peak' = plain cap with a visor, 'topi' = round prayer cap."""
    head = fit.V[fit.W[:, INDEX["head"]] > 0.9]
    top = head[:, 2].max()
    e = fit.at("eye_l")
    c = np.array([0, (head[:, 1].min() + head[:, 1].max()) / 2 + 0.014, 0])
    nu = 32
    a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    d = np.stack([np.sin(a), -np.cos(a), 0 * a], 1)
    fr = np.cos(a)
    brim = e[2] + (0.052 if kind == "peak" else 0.062) + 0.006 * fr - drop - (0.012 if kind == "topi" else 0.018) * (fr < 0) * -fr
    levels = 9
    G = []
    for i in range(levels):
        k = i / (levels - 1)
        z = brim + (top + 0.012 - brim) * (np.sin(k * np.pi / 2) if kind == "peak" else min(1, k * 1.45))
        r = np.array([fit.around(np.array([c[0], c[1], min(z[j], top - 0.03)]), d[j], 0.4) for j in range(nu)]) + 0.009
        shrink = np.sqrt(max(0.0, 1 - (k ** 2.4))) if kind == "peak" else (1.0 if k * 1.45 <= 1 else max(0.0, 1 - ((k * 1.45 - 1) / 0.45)) * 0.97)
        r = blur(r, 2) * max(shrink, 0.02)
        G.append(c + d * r[:, None] + np.stack([0 * z, 0 * z, z + (0.006 * (1 - shrink) if kind == "topi" else 0)], 1))
    G = np.array(G)
    first = G[0] - d * 0.013 + [0, 0, 0.012]
    parts = [grid(np.concatenate([first[None], G]), True)]
    if kind == "peak":
        m = np.linspace(-1, 1, 13)
        rim = []
        for k in np.linspace(0, 1, 4):
            ang = m * 0.98
            base = np.array([G[0][int(round((x % (2 * np.pi)) / (2 * np.pi) * nu)) % nu] for x in ang])
            base = blur(base, 1, False, 0)
            out = np.stack([np.sin(ang) * 0.35, -np.cos(ang), 0 * ang], 1)
            depth = 0.066 * np.sqrt(np.maximum(0, 1 - np.abs(m) ** 2.6)) + 0.002
            rim.append(base + out * (depth * k)[:, None] + np.stack([0 * m, 0 * m, -0.016 * k * k - 0.010 * k * m * m + 0.003], 1))
        rim = np.array([rim[0] - np.stack([np.sin(m) * 0.35, -np.cos(m), 0 * m], 1) * 0.003 + [0, 0, 0.020]] + rim)  # the visor starts up inside the crown
        parts += [grid(rim[:, ::-1]), grid(rim - [0, 0, 0.005])]
    V, F, UV = join_arrays(parts)
    W = np.zeros((len(V), len(NAMES)))
    W[:, INDEX["head"]] = 1
    return V, F, UV, W


def backpack(fit, seed=0):
    """A soft school bag on the back, with two straps over the shoulders."""
    sh, sp = fit.at("upperarm_l"), fit.at("spine_01")
    top, low = sh[2] + 0.015, sp[2] - 0.03
    zc, hz = (top + low) / 2, (top - low) / 2
    back = max(fit.hit([x, 0.6, z], [0, -1, 0])[1] for x in (-0.07, 0, 0.07) for z in np.linspace(low + 0.05, top - 0.08, 6))
    w, dep = 0.145, 0.075
    n, m = 24, 12
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    sup = lambda t, p: np.sign(t) * np.abs(t) ** p
    G = []
    for i in range(m):
        k = -1 + 2 * i / (m - 1)
        lid = (1 - abs(k) ** 5) ** 0.42 if abs(k) < 1 else 0.02
        z = zc + hz * k
        belly = 1 + 0.16 * np.exp(-((k + 0.35) / 0.4) ** 2)
        x = w * sup(np.cos(a), 0.55) * (0.72 + 0.28 * lid) * lid ** 0.25 * (1 - 0.10 * max(k, 0))
        yy = dep * sup(np.sin(a), 0.6) * lid
        yy = np.where(yy > 0, yy * belly, yy)
        G.append(np.stack([x, back + dep * 0.86 + yy, np.full(n, z)], 1))
    parts = [grid(np.array(G), True)]
    # Front pocket.
    px = np.linspace(-1, 1, 9)
    pz = np.linspace(-1, 1, 7)
    face = back + dep * 1.86
    P = np.array([[[x * 0.105, face + 0.012 + 0.030 * (1 - x ** 6) ** 0.5 * (1 - z ** 6) ** 0.5 - 0.016 * (abs(x) > 0.99 or abs(z) > 0.99), zc - hz * 0.36 + z * hz * 0.40] for x in px] for z in pz])
    parts.append(grid(P[:, ::-1]))
    bag = join_arrays(parts)
    Wb = np.zeros((len(bag[0]), len(NAMES)))
    k = smooth((bag[0][:, 2] - low) / (top - low))
    Wb[:, INDEX["spine_03"]], Wb[:, INDEX["spine_02"]] = 0.35 + 0.65 * k, 0.65 - 0.65 * k
    out, base = [bag], [Wb]
    # Straps: from behind the bag over the shoulder and down the chest, narrowing into a webbing that runs
    # back under the arm. They lie on the cloth like a second skin: same weights, so no arm lifts the shirt over them.
    body = fit.torso(False)
    cy, zc = sh[1], sh[2] - 0.055

    def band(O, D, reach, gap, thick):
        """A closed band. O origins and D directions (rows x columns x 3), reach = how far the clothes stand out."""
        far = np.maximum(reach, blur(reach, 1, False, 0))
        P = O + D * far[..., None]
        # No kinks between one row and the next, but no bridge over a hollow either.
        P[1:-1] += np.clip((((P[:-2] + P[2:]) / 2 - P[1:-1]) * D[1:-1]).sum(2, keepdims=True), 0, 0.004) * D[1:-1]
        inner = (P + D * gap)[:, [0, -1]]
        ring = np.concatenate([P + D * (gap + thick), inner[:, ::-1]], 1)
        V, F, UV = grid(ring, True)
        out.append((V, F, UV))
        base.append(fit.near_top(V, 8))

    def reach(c0, d, across, spread):
        """The outermost cloth within a little distance to both sides (collar tips, folds)."""
        return max(fit.around(c0 + across * e, d, 0.35, body) for e in np.linspace(-spread, spread, 5))

    for s in (1.0, -1.0):
        x0 = min(sh[0] * 0.62, 0.104)
        v = np.linspace(-0.024, 0.024, 4)
        O, D, far = [], [], []
        X = np.array([1.0, 0, 0])
        for q in np.radians(np.linspace(202, 12, 16)):
            d = np.array([0, -np.cos(q), np.sin(q)])
            O.append([np.array([s * (x0 + e), cy, zc]) for e in v])
            D.append([d] * 4)
            far.append([max(reach(c0, d, X, 0.006), 0.05) for c0 in O[-1]])
        front = np.array([0, -1.0, 0])
        for t in np.linspace(0.12, 1, 9):
            slim = 1 - 0.58 * smooth(t, 0.72, 1.0)
            O.append([np.array([s * (x0 + 0.030 * t * t + e * slim), cy, zc - 0.185 * t]) for e in v])
            D.append([front] * 4)
            far.append([reach(c0, front, X, 0.005) or far[-1][k] for k, c0 in enumerate(O[-1])])
        O, D, far = np.array(O), np.array(D), np.array(far)
        end = (O[-1] + D[-1] * far[-1][:, None]).mean(0)
        band(O, D, far, 0.005, 0.008)
        a0 = np.arctan2(end[0] * s, -(end[1] - 0.01)) - 0.05
        O, D, far = [], [], []
        Z = np.array([0, 0, 1.0])
        for t in np.linspace(0, 1, 12):
            q = a0 + (np.radians(160) - a0) * t
            d = np.array([s * np.sin(q), -np.cos(q), 0])
            O.append([np.array([0, 0.01, end[2] + 0.010 - 0.055 * t + e]) for e in (0.009, -0.009)])
            D.append([d] * 2)
            far.append([max(reach(c0, d, Z, 0.006), 0.07) for c0 in O[-1]])
        band(np.array(O), np.array(D), np.array(far), 0.005, 0.0035)
    V, F2, UV = join_arrays(out)
    return V, F2, UV, np.vstack(base)


def apron(fit, seed=0):
    """Bib apron: hangs from the chest to the knees and wraps round the hips, with waist ties."""
    P = fit.at
    body = fit.torso(False)
    hipz, knee = P("thigh_l")[2], P("calf_l")[2]
    ztop = P("spine_03")[2] + 0.13
    zs = np.linspace(ztop, knee + 0.10, 24)
    waist = P("spine_01")[2] + 0.02
    r = np.random.default_rng(seed)
    ph = r.uniform(0, 6, 3)
    cy = P("pelvis")[1]
    cols = 19
    u = np.linspace(-1, 1, cols)
    bib = np.arctan2(0.105, fit.around(np.array([0, cy, ztop - 0.02]), np.array([0, -1.0, 0]), 0.5, body))
    A = np.array([u * (bib + (np.radians(97) - bib) * smooth((waist + 0.12 - z) / 0.14)) for z in zs])
    D = np.stack([np.sin(A), -np.cos(A), 0 * A], 2)
    # The outermost cloth close by, seen from the middle of the body: nothing may come through between the points.
    far = np.zeros_like(A)
    for i, z in enumerate(zs):
        for j in range(cols):
            for da in (-0.09, 0, 0.09):
                for dz in (-0.015, 0, 0.015):
                    d = np.array([np.sin(A[i, j] + da), -np.cos(A[i, j] + da), 0])
                    far[i, j] = max(far[i, j], fit.around(np.array([0, cy, z + dz]), d, 0.5, body))
    far = np.maximum(far, blur(far, 3, False))
    for i in range(1, len(zs)):  # it hangs: straight down from the belly and the hips, only slowly inwards
        far[i] = np.maximum(far[i], far[i - 1] - (0.006 if zs[i] > hipz else 0.0015) * smooth((waist + 0.10 - zs[i]) / 0.05) - 0.03 * (zs[i] > waist + 0.08))
    k = smooth((hipz - zs) / 0.3)[:, None]
    far = np.maximum(far, blur(far, 2, False, 0)) + 0.012 + 0.012 * k + 0.006 * k * (1 + np.sin(np.linspace(0, 9, cols) + ph[0]))
    R = np.stack([D[..., 0] * far, cy + D[..., 1] * far, np.repeat(zs[:, None], cols, 1)], 2)
    V, F, UV = grid(R[:, ::-1])
    top = fit.near_top(V, 8)
    W = top.copy()
    low = V[:, 2] < waist - 0.05
    W[low] = lap_weights(fit, V[low], top[low])
    ring = []
    a = np.linspace(-0.2, np.pi + 0.2, 22)
    for dz in (0.012, -0.012):
        ring.append([(lambda c, d: c + d * (fit.around(c, d, 0.5, body) + 0.007))(np.array([0, 0.0, waist + dz]), np.array([np.cos(t), np.sin(t), 0])) for t in a])
    V2, F2, UV2 = grid(np.array(ring))
    neck = []
    sh = P("upperarm_l")
    X, Z, Fr, B = np.array([1.0, 0, 0]), np.array([0, 0, 1.0]), np.array([0, -1.0, 0]), np.array([0, 1.0, 0])
    nk = P("neck_01")
    path = [(np.array([0.095, 0, ztop - 0.035]), Fr, X), (np.array([0.085, 0, ztop + 0.08]), Fr * 0.8 + Z * 0.4, X), (np.array([0.075, nk[1] + 0.02, nk[2] - 0.01]), Z + X * 0.5, X), (np.array([0.0, nk[1] + 0.075, nk[2] - 0.0]), B + Z * 0.5, Z),
            (np.array([-0.075, nk[1] + 0.02, nk[2] - 0.01]), Z - X * 0.5, -X), (np.array([-0.085, 0, ztop + 0.08]), Fr * 0.8 + Z * 0.4, -X), (np.array([-0.095, 0, ztop - 0.035]), Fr, -X)]
    V3, F3, UV3 = strip(fit, path, 0.022, cols=3, rows=26, off=0.005, pleat=0.0, bvh=body)
    V4, F4, UV4 = join_arrays([(V, F, UV), (V2, F2, UV2), (V3, F3, UV3)])
    return V4, F4, UV4, np.vstack([W, fit.near_top(V2, 6), fit.near_top(V3, 6)])


def phone(fit):
    """A plain dark phone in the right hand; its bone hides it when it is not in use."""
    F = palm(fit.P, "r")
    along, across, back = F[:, 0], F[:, 1], F[:, 2]
    c = fit.at("prop_r") - back * 0.026 + along * 0.028
    x, y, z = across * 0.036, along * 0.074, -back * 0.0042
    corners = [(sx, sy, sz) for sz in (-1, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    V = np.array([c + sx * x + sy * y + sz * z for sx, sy, sz in corners])
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    Vs = np.array([V[i] for f in faces for i in f])
    Fs = [tuple(range(k * 4, k * 4 + 4)) for k in range(6)]
    UV = np.array([(sx * s + k * 0.1, sy * t) for k, (s, t) in enumerate([(0.072, 0.148), (0.072, 0.148), (0.072, 0.008), (0.148, 0.008), (0.072, 0.008), (0.148, 0.008)]) for sx, sy in ((0, 0), (1, 0), (1, 1), (0, 1))])
    W = np.zeros((len(Vs), len(NAMES)))
    W[:, INDEX["prop_r"]] = 1
    return Vs, Fs, UV, W
