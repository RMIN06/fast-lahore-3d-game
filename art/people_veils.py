"""A dupatta drawn over the head for the women who wear none in daily life, only while they pray: public/world/people/veils.glb.

    blender -b --factory-startup --python-exit-code 1 -P art/people_veils.py

Run it again after art/people.py has built one of these women anew: it is fitted over the clothes of the finished file.
The game adds it together with the socks (src/realism/people-socks.ts) and leaves out hair, bag and what is covered.
"""
import pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
WHO = ("student_f1", "student_f2", "student_f3")
BUDGET = (2300, 560, 170)
SCALE = 2.0  # metres in the full range of 16 bits

# The body exactly as art/people.py stands it up: its own first part, up to the face.
START = (HERE / "people.py").read_text(encoding="utf8").split("# ---------------------------------------------------------------- face paint")[0]
turn180 = np = None
out, used = [], set()
for who in WHO:
    sys.argv = ["people.py", "--", who]
    g = {"__file__": str(HERE / "people.py"), "__name__": "people"}
    exec(compile(START, "people.py", "exec"), g)
    from human import *
    from people_thin import settle, thin, triangles
    from people_wear import BVHTree, from_arrays, hijab

    turn180 = np.array([-1.0, -1.0, 1.0])
    fit, at = g["fit"], g["at"]
    bpy.ops.import_scene.gltf(filepath=str(OUT / f"{who}.glb"))
    lods = sorted((o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("lod")), key=lambda o: o.name)

    def look(ob):
        """Points as people.py has them, triangles, and rough, skin and tint per point."""
        V, F = co(ob) * turn180, triangles(ob)[0]
        C = ob.data.color_attributes[0]
        c = np.empty(len(C.data) * 4, np.float32)
        C.data.foreach_get("color", c)
        loop = np.empty(len(ob.data.loops), np.int32)
        ob.data.loops.foreach_get("vertex_index", loop)
        M = np.zeros((len(V), 3))
        M[loop] = c.reshape(-1, 4)[:, :3]
        return V, F, M

    V, F, M = look(lods[0])
    tinted = M[:, 2] > 0.5
    # Jeans and bag are the same kind of cloth: every piece of the jeans reaches down a leg, no piece of the bag does.
    bag = float(at("thigh_l")[2]) - 0.25 if g["P"].get("backpack") else 9.0
    shirt = F[tinted[F].all(1)]
    W = weights(lods[0])
    fit.add(V, [tuple(f) for f in shirt], W)

    Vv, Fv, UV, Wv = hijab(fit, 4 + len(out), 1.0)
    fine = from_arrays("veil", Vv, Fv, UV / UV.max(), Wv)
    eye = at("eye_l")
    H = fit.V[fit.W[:, INDEX["head"]] > 0.9]
    chin = float(H[H[:, 1] < eye[1] + 0.03][:, 2].min())
    for level, whole in enumerate(lods):
        ob = fine.copy()
        ob.data = fine.data.copy()
        g["scene"].collection.objects.link(ob)
        thin(ob, BUDGET[level], W=weights(ob))
        S, F, W = co(ob), triangles(ob)[0], weights(ob)
        n = np.empty(len(S) * 3, np.float32)
        ob.data.vertices.foreach_get("normal", n)
        N = n.reshape(-1, 3).astype(float)
        c = S[F].mean(1) * [1, 1, 0]
        if (np.cross(S[F[:, 1]] - S[F[:, 0]], S[F[:, 2]] - S[F[:, 0]]) * c).sum() < 0:  # it has to face outwards
            F, N = F[:, ::-1], -N
        # Over the shirt of this level: whatever comes too close is lifted.
        T, G, M = look(whole)
        G = G[(M[G][:, :, 2] > 0.5).all(1)]
        tree = BVHTree.FromPolygons(T.tolist(), G.tolist())
        for _ in range(3):
            for i in range(len(S)):
                if S[i, 2] < at("neck_01")[2] + 0.02:
                    p, m, _, d = tree.find_nearest(S[i].tolist(), 0.05)
                    if p is not None:
                        away = np.dot(S[i] - np.array(p), np.array(m))
                        if away < 0.013:
                            S[i] += np.array(m) * (0.013 - away)
        # Below the neck it moves with the shirt right under it, so neither can come through the other.
        under = weights(whole)
        for i in range(len(S)):
            k = float(smooth(at("neck_01")[2] + 0.01 - S[i, 2], 0.0, 0.07))
            p, _, face, _ = tree.find_nearest(S[i].tolist()) if k else (None,) * 4
            if p is not None:
                near = 1 / (np.linalg.norm(T[G[face]] - np.array(p), axis=1) + 1e-3)
                W[i] = W[i] * (1 - k) + (under[G[face]] * near[:, None]).sum(0) / near.sum() * k
        # Soft shade in the folds.
        cover = BVHTree.FromPolygons(np.vstack([S, T]).tolist(), [tuple(f) for f in F] + [tuple(int(k) + len(S) for k in f) for f in G])
        rng = np.random.default_rng(1)
        rays = rng.normal(size=(48, 3))
        rays /= np.linalg.norm(rays, axis=1, keepdims=True)
        shade = np.zeros(len(S))
        for i in range(len(S)):
            free = [cover.ray_cast((S[i] + N[i] * 0.004).tolist(), r.tolist(), 0.09)[0] is None for r in rays if r @ N[i] > 0.1]
            shade[i] = np.mean(free)
        shade = 0.62 + 0.38 * shade
        W = tidy(W)
        used |= set(np.flatnonzero(W.sum(0) > 0).tolist())
        cut = {"bag": bag, "behind": float(eye[1] + 0.062), "chin": chin - 0.012, "chest": float(at("spine_03")[2]), "collar": float(at("neck_01")[2]) - 0.16}
        out.append((who, level, S * turn180, N * turn180, F, W, shade, cut))
        print("RESULT", who, level, len(S), "points", len(F), "triangles, low", S[:, 2].min().round(3), "cut", cut, flush=True)

bones = sorted(used)
place = {b: i for i, b in enumerate(bones)}
blobs, meshes = [], []


def add(kind, code, array, dtype, **more):
    blobs.append(({"componentType": code, "type": kind, **more}, np.ascontiguousarray(array, dtype)))
    return len(blobs) - 1


for who, level, S, N, F, W, shade, cut in out:
    game = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    top4 = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, top4, 1)
    q = np.round(w / w.sum(1, keepdims=True) * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    n4 = np.pad(np.round(game(N) * 127), ((0, 0), (0, 0)))
    attributes = {"POSITION": add("VEC3", 5122, np.round(game(S) / SCALE * 32767), np.int16, normalized=True), "NORMAL": add("VEC3", 5120, n4, np.int8, normalized=True),
                  "JOINTS_0": add("VEC4", 5121, [[place.get(int(b), 0) if k else 0 for b, k in zip(r, v)] for r, v in zip(top4, q)], np.uint8), "WEIGHTS_0": add("VEC4", 5121, q, np.uint8, normalized=True),
                  "_SHADE": add("SCALAR", 5121, np.round(shade * 255), np.uint8, normalized=True)}
    index = add("SCALAR", 5123, F.ravel(), np.uint16)
    blobs[-1][0]["count"] = F.size
    # In the game people face -z: what is behind the ears has a larger z.
    meshes.append({"name": f"{who}-{level}", "primitives": [{"attributes": attributes, "indices": index}], "extras": {"cut": {k: round(v, 4) for k, v in cut.items()}}})
write_glb(OUT / "veils.glb", {"extensionsUsed": ["KHR_mesh_quantization"], "meshes": meshes, "extras": {"bones": [NAMES[b] for b in bones], "scale": SCALE}}, blobs)
print("RESULT veils.glb", (OUT / "veils.glb").stat().st_size, "bytes", flush=True)
