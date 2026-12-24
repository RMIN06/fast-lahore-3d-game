"""Feet without shoes for everybody who may pray, the player included: public/world/people/socks.glb, plain socks in three levels of detail.

    blender -b --factory-startup --python-exit-code 1 -P art/people_socks.py -- [preview prefix [person ...]]

Run it again after art/people.py has built one of these people anew: the socks are fitted under the trousers of the
finished file. The game leaves out the shoes and adds the socks (src/realism/people-socks.ts), with the body, clothes
and picture of the original. The colour is in the shader, so there is no picture here.
"""
import json, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
PREVIEW = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
WHO = tuple(f"student_{k}" for k in ("m1", "m2", "m3", "m4", "m5", "f1", "f2", "f3", "f4"))  # a player can be any of them; WORSHIPPERS in src/world/npc-meshes.ts are among them
TOP = 0.2  # the socks end here (m), well inside the trousers
SOLE = 0.015  # top of a prayer mat: the game puts people at the floor below it
THICK = 0.0012
BUDGET = (1000, 220, 72)  # triangles of both feet per level
SHOE = 0.55  # roughness of shoes in art/people.py, which nothing else down there has

# The body exactly as art/people.py stands it up: its own first part, up to the face.
START = (HERE / "people.py").read_text(encoding="utf8").split("# ---------------------------------------------------------------- face paint")[0]
START = START.replace('("scalp", "lips", "ears")', '("scalp", "lips", "ears", "helper-tights")')

out, used = [], set()
for who in WHO:
    sys.argv = ["people.py", "--", who]
    g = {"__file__": str(HERE / "people.py"), "__name__": "people"}
    exec(compile(START, "people.py", "exec"), g)
    from human import *
    from people_thin import settle, triangles
    from people_wear import from_arrays, KDTree

    # MakeHuman's tights: a skin over the body with closed toes.
    BV, body = g["BV"], g["body"]
    tights = np.zeros(len(BV), bool)
    tights[g["groups"]["helper-tights"]] = True
    faces = [tuple(p.vertices) for p in body.data.polygons if tights[list(p.vertices)].all() and BV[list(p.vertices)][:, 2].min() < TOP]
    ids = np.unique(np.concatenate([np.array(f) for f in faces]))
    new = {int(v): i for i, v in enumerate(ids)}
    fine = from_arrays("fine", BV[ids], [tuple(new[v] for v in f) for f in faces])
    V = co(fine)
    n = np.empty(len(V) * 3, np.float32)
    fine.data.vertices.foreach_get("normal", n)
    V += n.reshape(-1, 3) * THICK
    # The sole lies on the mat; the instep gives way, the ankle stays where it is.
    V[:, 2] += (SOLE - V[:, 2].min()) * (1 - smooth(V[:, 2], 0.035, 0.13))
    set_co(fine, V)
    fine.data.vertices.foreach_get("normal", n)
    N = n.reshape(-1, 3).astype(float)
    kd = KDTree(len(V))
    for i, v in enumerate(V):
        kd.insert(v, i)
    kd.balance()
    print("RESULT", who, "fine", g["tris"](fine), "low", V[:, 2].min().round(4), "long", np.ptp(V[:, 1]).round(3), flush=True)

    bpy.ops.import_scene.gltf(filepath=str(OUT / f"{who}.glb"))
    lods = sorted((o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("lod")), key=lambda o: o.name)
    turn180 = np.array([-1.0, -1.0, 1.0])
    for level, whole in enumerate(lods):
        ob = fine.copy()
        ob.data = fine.data.copy()
        ob.name = f"sock{level}"
        g["scene"].collection.objects.link(ob)
        g["decimate"](ob, BUDGET[level])
        F = triangles(ob)[0]
        S = co(ob)
        near = [kd.find(v)[1] for v in S]
        # Stay under the trousers of this level. Shoes are told by how rough they are.
        T, C = co(whole) * turn180, whole.data.color_attributes[0]
        c = np.empty(len(C.data) * 4, np.float32)
        C.data.foreach_get("color", c)
        rough = np.zeros(len(T))
        loop = np.empty(len(whole.data.loops), np.int32)
        whole.data.loops.foreach_get("vertex_index", loop)
        rough[loop] = c.reshape(-1, 4)[:, 0]
        shoe = np.abs(rough - SHOE) < 0.012
        shoe &= T[:, 2] < 0.2
        bare = (c.reshape(-1, 4)[:, 1] > 0.5) & (T[loop][:, 2] < 0.3)  # skin that shows down there
        G = triangles(whole)[0]
        legs = G[(T[G][:, :, 2].min(1) < TOP + 0.1) & ~shoe[G].any(1)]
        both = np.vstack([S, T])
        moved = settle(both, F, legs + len(S), 0.003)
        # A hem that lies on the instep presses it down softly, not point by point.
        dent = both[:len(S)] - S
        for _ in range(3):
            around, count = np.zeros_like(S), np.zeros((len(S), 1))
            for a, b in ((0, 1), (1, 2), (2, 0)):
                for i, j in ((F[:, a], F[:, b]), (F[:, b], F[:, a])):
                    np.add.at(around, i, dent[j])
                    np.add.at(count, i, 1)
            around = around / np.maximum(count, 1) * 0.85
            deeper = np.linalg.norm(around, axis=1) > np.linalg.norm(dent, axis=1)
            dent[deeper] = around[deeper]
        S = S + dent
        S[:, 2] = np.maximum(S[:, 2], SOLE)
        W = tidy(g["fit"].near(S, 4))
        used |= set(np.flatnonzero(W.sum(0) > 0).tolist())
        out.append((who, level, S * turn180, N[near] * turn180, F, W, int(shoe[G].all(1).sum())))
        print("RESULT", who, level, len(S), "points", len(F), "triangles, moved", moved, "shoes", out[-1][6], "skin below 0.3 m", int(bare.sum()), "sock top", S[:, 2].max().round(3), flush=True)
        set_co(ob, S * turn180)
        if PREVIEW and level < 2 and who in (PREVIEW[1:] or WHO):
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(whole.data)
            bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(shoe[v.index] for v in f.verts)], context="FACES")
            bm.to_mesh(whole.data)
            bm.free()
            scene = g["scene"]
            for o in bpy.data.objects:
                o.hide_render = o not in (whole, ob)
            dark = bpy.data.materials.new("sock")
            dark.use_nodes = True
            b = next(x for x in dark.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
            b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (0.045, 0.047, 0.055, 1), 0.9
            ob.data.materials.clear()
            ob.data.materials.append(dark)
            ob.data.shade_smooth()
            ob.data.normals_split_custom_set_from_vertices((N[near] * turn180).tolist())
            if not scene.camera:
                scene.camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
                scene.collection.objects.link(scene.camera)
                sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
                sun.data.energy, sun.rotation_euler = 4, (0.8, 0.2, math.pi - 0.5)
                scene.collection.objects.link(sun)
                scene.world = bpy.data.worlds.new("w")
                scene.world.color = (0.7, 0.75, 0.8)
                bpy.ops.mesh.primitive_plane_add(size=3, location=(0, 0, 0.0148))
            next(o for o in bpy.data.objects if o.name.startswith("Plane")).hide_render = False
            scene.render.engine, scene.cycles.device, scene.cycles.samples = "CYCLES", "CPU", 12
            scene.render.resolution_x, scene.render.resolution_y = 560, 420
            for tag, a, lens in (("front", (0.55, 1.0, 0.45), 60), ("side", (1.2, 0.05, 0.22), 60), ("back", (-0.5, -1.0, 0.6), 60)):
                if level and tag != "front" or tag == "back" and who != WHO[-1]:
                    continue
                scene.camera.location, scene.camera.data.lens = a, lens
                scene.camera.rotation_euler = (Vector((0, 0.06, 0.08)) - Vector(a)).to_track_quat("-Z", "Y").to_euler()
                scene.render.filepath = f"{PREVIEW[0]}-{who}-{level}-{tag}.png"
                bpy.ops.render.render(write_still=True)

# Positions in metres as 16 bit parts of one; bones as places in the list `bones`.
bones = sorted(used)
place = {b: i for i, b in enumerate(bones)}
blobs, meshes = [], []


def add(kind, code, array, dtype, **more):
    blobs.append(({"componentType": code, "type": kind, **more}, np.ascontiguousarray(array, dtype)))
    return len(blobs) - 1


for who, level, S, N, F, W, shoes in out:
    game = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    top4 = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, top4, 1)
    q = np.round(w / w.sum(1, keepdims=True) * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    at = {"POSITION": add("VEC3", 5122, np.round(game(S) * 32767), np.int16, normalized=True), "NORMAL": add("VEC3", 5120, np.round(game(N) * 127), np.int8, normalized=True),
          "JOINTS_0": add("VEC4", 5121, [[place.get(int(b), 0) if k else 0 for b, k in zip(r, v)] for r, v in zip(top4, q)], np.uint8), "WEIGHTS_0": add("VEC4", 5121, q, np.uint8, normalized=True)}
    index = add("SCALAR", 5123, F.ravel(), np.uint16)
    blobs[-1][0]["count"] = F.size
    meshes.append({"name": f"{who}-{level}", "primitives": [{"attributes": at, "indices": index}], "extras": {"shoes": shoes}})
write_glb(OUT / "socks.glb", {"extensionsUsed": ["KHR_mesh_quantization"], "meshes": meshes, "extras": {"bones": [NAMES[b] for b in bones]}}, blobs)
print("RESULT socks.glb", (OUT / "socks.glb").stat().st_size, "bytes; bones", [NAMES[b] for b in bones], flush=True)
