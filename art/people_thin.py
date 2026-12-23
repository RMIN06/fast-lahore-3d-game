"""Thinning for the people: fewer triangles without folds, holes or lost limbs.

Blender's own collapse moves points to new places. On cloth it folded small triangles over (a dark slit), and
far away, on welded pieces, it threw points metres off. Here a point only ever moves onto a neighbour, so every
point left is one of the old ones with its own weights, colour and normal. Checked each time: no triangle turns
over, sleeves and legs stay tubes, seams in the picture stay closed.
"""
import heapq

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def collapse(V, F, L, UV, target, scale=None, W=None, turn=0.25, lax=False, limit=1e9):
    """Thin a triangle soup. F: vertex ids, L: loop ids, UV: per loop. Returns (old face ids, F, L) of what is left."""
    P = [tuple(map(float, p)) for p in V]
    F, L = [list(map(int, f)) for f in F], [list(map(int, f)) for f in L]
    UV = [tuple(map(float, u)) for u in UV]
    scale = np.ones(len(P)) if scale is None else np.asarray(scale, float)
    on = [set() for _ in P]
    alive = [True] * len(F)
    Q = np.zeros((len(P), 10))
    first = [None] * len(F)

    def cross(a, b, c):
        ux, uy, uz, vx, vy, vz = b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]
        return uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx

    def plane(n, p, w):
        a, b, c = n
        d = -(a * p[0] + b * p[1] + c * p[2])
        return np.array([a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d]) * w

    edges = {}
    count = 0
    for f, (a, b, c) in enumerate(F):
        n = cross(P[a], P[b], P[c])
        s = (n[0] ** 2 + n[1] ** 2 + n[2] ** 2) ** 0.5
        if len({a, b, c}) < 3 or s < 1e-12:
            alive[f] = False
            continue
        count += 1
        first[f] = (n[0] / s, n[1] / s, n[2] / s)
        q = plane(first[f], P[a], s / 2)
        for v in (a, b, c):
            on[v].add(f)
            Q[v] += q
        for e in ((a, b), (b, c), (c, a)):
            edges.setdefault((min(e), max(e)), []).append(f)
    for (a, b), fs in edges.items():  # an open edge holds its line, and so does a folded one (hems, brims, straps)
        fold = len(fs) == 2 and sum(i * j for i, j in zip(first[fs[0]], first[fs[1]])) < 0
        for f in fs if len(fs) == 1 or fold else ():
            e = np.subtract(P[b], P[a])
            m = np.cross(e, first[f])
            s = np.linalg.norm(m)
            if s > 1e-9:
                q = plane(m / s, P[a], 1.5 * float(e @ e))
                Q[a] += q
                Q[b] += q
    Q = [tuple(q) for q in Q.tolist()]
    stamp = [0] * len(P)
    heap = []

    def around(v):
        return {x for f in on[v] for x in F[f]} - {v}

    def push(u, v):
        x, y, z = P[v]
        a, b = Q[u], Q[v]
        q = [i + j for i, j in zip(a, b)]
        e = q[0] * x * x + q[4] * y * y + q[7] * z * z + q[9] + 2 * (q[1] * x * y + q[2] * x * z + q[3] * x + q[5] * y * z + q[6] * y + q[8] * z)
        d2 = (P[u][0] - x) ** 2 + (P[u][1] - y) ** 2 + (P[u][2] - z) ** 2
        c = max(e, 0.0) * scale[u] + 1e-5 * d2 * d2
        if W is not None:  # joints keep their rings
            c += 0.02 * d2 * d2 * float(np.abs(W[u] - W[v]).sum())
        heapq.heappush(heap, (c, u, v, stamp[u], stamp[v]))

    def shape(T):
        """Normal, twice the area, and how far from a needle (0) a triangle is."""
        n = cross(*T)
        s = (n[0] ** 2 + n[1] ** 2 + n[2] ** 2) ** 0.5
        return n, s, s / max(1e-12, *(sum((T[k][j] - T[k - 1][j]) ** 2 for j in range(3)) for k in range(3)))

    def check(u, v):
        """The new corners of u's faces, or None when the move would do harm."""
        both = [f for f in on[u] if v in F[f]]
        if not both:
            return None
        if not lax:
            if len(both) > 2:
                return None
            thirds = {x for f in both for x in F[f]} - {u, v}
            if around(u) & around(v) != thirds:
                return None
            if len(both) == 2:  # a point on an open edge only slides along that edge
                seen = {}
                for f in on[u]:
                    for x in F[f]:
                        seen[x] = seen.get(x, 0) + 1
                if any(k == 1 for x, k in seen.items() if x != u):
                    return None
        charts = [(UV[L[f][F[f].index(u)]], L[f][F[f].index(v)]) for f in both]
        out = []
        for f in on[u]:
            if v in F[f]:
                continue
            i = F[f].index(u)
            uv = UV[L[f][i]]
            near = min(charts, key=lambda c: (c[0][0] - uv[0]) ** 2 + (c[0][1] - uv[1]) ** 2)
            gap = (near[0][0] - uv[0]) ** 2 + (near[0][1] - uv[1]) ** 2
            if gap > (1e-3 if lax else 1e-7):
                return None
            n, s, slim = shape([P[v] if x == u else P[x] for x in F[f]])
            if slim < 0.03 and slim < shape([P[x] for x in F[f]])[2]:  # never make a needle, or a worse one
                return None
            o = first[f]
            if not lax and (n[0] * o[0] + n[1] * o[1] + n[2] * o[2]) < turn * s:
                return None
            out.append((f, i, near[1]))
        return both, out

    def fill():
        heap.clear()
        for a, b in {(min(F[f][k], F[f][k - 1]), max(F[f][k], F[f][k - 1])) for f in range(len(F)) if alive[f] for k in range(3)}:
            push(a, b)
            push(b, a)

    while count > target:
        fill()
        before = count
        while heap and count > target:
            c, u, v, su, sv = heapq.heappop(heap)
            if su != stamp[u] or sv != stamp[v]:
                continue
            if c > limit:
                break
            ok = check(u, v)
            if ok is None:
                continue
            both, moved = ok
            for f in both:
                alive[f] = False
                count -= 1
                for x in F[f]:
                    on[x].discard(f)
            for f, i, loop in moved:
                F[f][i], L[f][i] = v, loop
                on[v].add(f)
            on[u].clear()
            Q[v] = tuple(i + j for i, j in zip(Q[u], Q[v]))
            scale[v] = max(scale[v], 0.5 * scale[u])
            stamp[u] += 1
            stamp[v] += 1
            for x in around(v):
                push(v, x)
                push(x, v)
        if count == before:
            break
    left = [f for f in range(len(F)) if alive[f]]
    return np.array(left, int), np.array([F[f] for f in left], int).reshape(-1, 3), np.array([L[f] for f in left], int).reshape(-1, 3)


def triangles(ob):
    """Corners of the triangulated mesh: vertex ids, loop ids, face ids."""
    me = ob.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    F, L, S = np.empty(n * 3, np.int32), np.empty(n * 3, np.int32), np.empty(n, np.int32)
    me.loop_triangles.foreach_get("vertices", F)
    me.loop_triangles.foreach_get("loops", L)
    me.loop_triangles.foreach_get("polygon_index", S)
    return F.reshape(-1, 3), L.reshape(-1, 3), S


def points(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3).astype(float)


def corners(ob, layer=None):
    layer = layer or ob.data.uv_layers.active
    a = np.empty(len(ob.data.loops) * 2, np.float32)
    layer.data.foreach_get("uv", a)
    return a.reshape(-1, 2).astype(float)


def rebuild(ob, F, L, S, V=None, normals=None):
    """Give the object the faces F (old vertex ids) with old loops L and old faces S; everything else is carried over."""
    old = ob.data
    V = points(ob) if V is None else V
    keep, G = np.unique(F, return_inverse=True)
    G = G.reshape(-1, 3)
    me = bpy.data.meshes.new(old.name)
    me.from_pydata(V[keep].tolist(), [], G.tolist())
    for m in old.materials:
        me.materials.append(m)
    slot = np.empty(len(old.polygons), np.int32)
    old.polygons.foreach_get("material_index", slot)
    me.polygons.foreach_set("material_index", slot[S].astype(np.int32))
    for a in old.uv_layers:
        b = me.uv_layers.new(name=a.name, do_init=False)
        b.data.foreach_set("uv", corners(ob, a)[L.ravel()].astype(np.float32).ravel())
    if old.uv_layers.active:
        name = old.uv_layers.active.name
        me.uv_layers.active = me.uv_layers[name]
        me.uv_layers[name].active_render = True
    for a in old.attributes:
        if a.domain == "POINT" and a.name not in ("position",) and not a.name.startswith(".") and a.data_type in ("FLOAT", "FLOAT_COLOR"):
            size, key = (1, "value") if a.data_type == "FLOAT" else (4, "color")
            x = np.empty(len(old.vertices) * size, np.float32)
            a.data.foreach_get(key, x)
            b = me.color_attributes.new(a.name, "FLOAT_COLOR", "POINT") if size == 4 else me.attributes.new(a.name, "FLOAT", "POINT")
            b.data.foreach_set(key, x.reshape(-1, size)[keep].ravel())
    names = [g.name for g in ob.vertex_groups]
    held = [[(g.group, g.weight) for g in old.vertices[int(i)].groups] for i in keep]
    ob.data = me
    ob.vertex_groups.clear()
    groups = [ob.vertex_groups.new(name=n) for n in names]
    for i, row in enumerate(held):
        for g, w in row:
            groups[g].add([i], w, "REPLACE")
    me.shade_smooth()
    if normals is not None:
        me.normals_split_custom_set_from_vertices(normals[keep].tolist())
    me.update()
    return keep


def thin(ob, target, scale=None, W=None, turn=0.25):
    """Thin a whole object in place."""
    F, L, S = triangles(ob)
    if len(F) <= target:
        return
    left, F, L = collapse(points(ob), F, L, corners(ob), target, scale, W, turn)
    rebuild(ob, F, L, S[left])


def settle(V, under, cover, gap=0.004, deep=0.022, rounds=4):
    """Push cloth back under what is worn over it. V is changed; under and cover are triangle lists over V."""
    if not len(under) or not len(cover):
        return 0
    ids, G = np.unique(cover, return_inverse=True)
    tree = BVHTree.FromPolygons(V[ids].tolist(), G.reshape(-1, 3).tolist())
    spots = [np.array(b, float) for b in ((1, 0, 0), (0, 1, 0), (0, 0, 1), (.5, .5, 0), (0, .5, .5), (.5, 0, .5), (1 / 3, 1 / 3, 1 / 3))]
    moved, start = 0, V.copy()
    for _ in range(rounds):
        n = np.cross(V[under[:, 1]] - V[under[:, 0]], V[under[:, 2]] - V[under[:, 0]])
        N = np.zeros_like(V)
        for k in range(3):
            np.add.at(N, under[:, k], n)
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
        push = np.zeros(len(V))
        for t in under:
            T, M = V[t], N[t]
            for b in spots:
                p, m = b @ T, b @ M
                m = m / max(np.linalg.norm(m), 1e-9)
                hit = tree.ray_cast(Vector(p - m * deep), Vector(m), deep + gap)
                if hit[0] is not None:
                    need = deep + gap - hit[3]
                    for i, w in zip(t, b):
                        if w > 0:
                            push[i] = max(push[i], need)
        far = push > 0
        if not far.any():
            break
        moved = max(moved, int(far.sum()))
        V -= N * np.minimum(push, deep)[:, None]
        way = V - start  # a sheet that looks the wrong way must not wander off
        V[:] = start + way * np.minimum(1, deep / np.maximum(np.linalg.norm(way, axis=1), 1e-9))[:, None]
    return moved
