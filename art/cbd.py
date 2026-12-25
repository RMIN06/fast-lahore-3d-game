"""Ground layout helpers for courtyard.py and cafe.py: a turned site frame, paving with brick borders, steps, benches."""
import pathlib, random, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from kit import *

SMOOTH.update({"canopy", "cloth", "cement", "marble"})
rng = random.Random(4)


class Site:
    """Local metres (a, b) along `axis` and at right angles to it; heights stay campus heights."""

    def __init__(self, spec):
        self.o, self.u = Vector(spec["origin"]), Vector(spec["axis"]).normalized()
        self.v = Vector((-self.u.y, self.u.x))
        self.r = math.atan2(-self.u.y, self.u.x)
        # Local Blender point (a, -b, height) -> world.
        self.m = Matrix.Translation((self.o.x, -self.o.y, 0)) @ Matrix.Rotation(self.r, 4, "Z")
        self.out = {"lawns": [], "plants": [], "pools": [], "lamps": [], "solids": [], "walk": []}

    def p(self, a, b):
        q = self.o + self.u * a + self.v * b
        return [round(q.x, 3), round(q.y, 3)]

    def at(self, a, b, h=0.0, yaw=0.0):
        """Matrix for an object at (a, b), its local -y facing +b when yaw is 0."""
        return self.m @ Matrix.Translation((a, -b, h)) @ Matrix.Rotation(yaw, 4, "Z")

    def rect(self, r):
        a0, b0, a1, b1 = r
        return [self.p(a0, b0), self.p(a1, b0), self.p(a1, b1), self.p(a0, b1)]

    def walk(self, r, y):
        self.out["walk"].append({"polygon": self.rect(r), "y": round(y, 4)})

    def solid(self, a, b, w, d, h, yaw=0.0, y=0.0):
        x, z = self.p(a, b)
        self.out["solids"].append(solid(x, z, w, d, h, self.r + yaw, y))

    def plant(self, kind, a, b, s=None, r=None, y=0.0):
        x, z = self.p(a, b)
        q = {"kind": kind, "x": round(x, 2), "z": round(z, 2)}
        for key, val in (("s", s), ("r", None if r is None else r + self.r), ("y", y or None)):
            if val is not None:
                q[key] = round(val, 3)
        self.out["plants"].append(q)

    # -------------------------------------------------------- flat surfaces
    def flat(self, mat, r, y, uv=None):
        a0, b0, a1, b1 = r
        c = [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]
        add(mat, [(a, -b, y) for a, b in c], [(3, 2, 1, 0)], self.m, [uv(a, b) if uv else (a, -b) for a, b in c])

    def shape(self, mat, pts, y):
        """Any flat polygon in local coordinates."""
        area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))
        pts = pts[::-1] if area > 0 else pts
        add(mat, [(a, -b, y) for a, b in pts], [tuple(range(len(pts)))], self.m, [(a, -b) for a, b in pts])

    def line(self, mat, pts, width, y, closed=False):
        """Inlay strip of constant width with mitred corners."""
        n, out = len(pts), []
        for i, p in enumerate(pts):
            p = Vector(p)
            a = (p - Vector(pts[i - 1])).normalized() if closed or i else None
            b = (Vector(pts[(i + 1) % n]) - p).normalized() if closed or i < n - 1 else None
            a, b = a or b, b or a
            na, nb = Vector((-a.y, a.x)), Vector((-b.y, b.x))
            mit = (na + nb).normalized()
            k = width / 2 / max(0.35, mit.dot(na))
            out.append((p - mit * k, p + mit * k))
        for i in range(n if closed else n - 1):
            q, w = out[i], out[(i + 1) % n]
            self.shape(mat, [tuple(q[0]), tuple(w[0]), tuple(w[1]), tuple(q[1])], y)

    def lawn(self, r, y=0.17, radius=0.6, grass="grass", keep=True):
        """Mown lawn with soft rounded corners and a sloping rim."""
        a0, b0, a1, b1 = r
        loop = []
        for ca, cb, t0 in ((a1, b1, 0), (a0, b1, 1), (a0, b0, 2), (a1, b0, 3)):
            sa, sb = (1 if ca == a1 else -1), (1 if cb == b1 else -1)
            for i in range(5):
                t = math.pi / 2 * (t0 + i / 4)
                loop.append((ca - sa * radius + radius * math.cos(t), cb - sb * radius + radius * math.sin(t), math.cos(t), math.sin(t)))
        n = len(loop)
        v = [(a - c * 0.2, -(b - s * 0.2), y) for a, b, c, s in loop] + [(a, -b, 0.0) for a, b, _, _ in loop]
        f = [tuple(range(n))[::-1]] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
        add(grass, v, f, self.m, [(p[0], p[1]) for p in v])
        if keep:
            self.out["lawns"].append([self.p(a, b) for a, b, _, _ in loop])

    def bare(self, a, b, ra, rb, y=0.185):
        """Worn earth patch; the shader gives it a ragged outline."""
        n = 14
        c = [(math.cos(math.tau * i / n), math.sin(math.tau * i / n)) for i in range(n)]
        add("bare", [(a + ra * x * 1.4, -(b + rb * z * 1.4), y) for x, z in c], [tuple(range(n))[::-1]], self.m, [(x * 1.4, z * 1.4) for x, z in c])

    # -------------------------------------------------------- paving
    def pave(self, regions, beds, holes=(), pool=(), edge=0.25, line=0.06, cuts=()):
        """Rectilinear paving. `regions`: (material, rects, height), first match wins. Every bed gets a soldier-brick
        border and, on `tile_path`, a thin dark line; pool sides get a brick rim. No face crosses the edges of the rects `cuts`."""
        grow = lambda r, d: (r[0] - d, r[1] - d, r[2] + d, r[3] + d)
        near = lambda r, a, b, d: r[0] - d < a < r[2] + d and r[1] - d < b < r[3] + d
        rings = [edge, edge + line]
        lines = [r for _, rs, _ in regions for r in rs] + list(holes) + list(cuts) + [grow(b, d) for b in beds for d in (0, *rings)] + \
                [grow(b, d) for b in pool for d in (0, edge, 0.5, 0.56)]
        xs, ys = (sorted({round(r[i + k], 3) for r in lines for k in (0, 2)}) for i in (0, 1))
        inside = lambda rs, a, b, d=0.0: next((r for r in rs if near(r, a, b, d)), None)

        def kind(a, b):
            if inside(pool, a, b) or inside(holes, a, b) or inside(beds, a, b):
                return None
            q = inside(pool, a, b, edge)
            if q:
                return "edging", 0.105, q
            hit = next(((m, y) for m, rs, y in regions if inside(rs, a, b)), None)
            if not hit:
                return None
            q = inside(beds, a, b, edge)
            if q:
                return "edging", hit[1], q
            if hit[0] == "tile_path" and (inside(beds, a, b, edge + line) or (inside(pool, a, b, 0.56) and not inside(pool, a, b, 0.5))):
                return "stone_dark", hit[1], None
            return hit[0], hit[1], inside(next(rs for m, rs, _ in regions if m == "band"), a, b) if hit[0] == "band" else None

        stops = {round(r[k], 3) for r in cuts for k in (0, 2)}
        grid = [[kind((a + a1) / 2, (b + b1) / 2) for a, a1 in zip(xs, xs[1:])] for b, b1 in zip(ys, ys[1:])]

        def border_uv(q):
            def f(a, b):
                da, db = max(q[0] - a, a - q[2]), max(q[1] - b, b - q[3])
                return (max(db, 0) / edge, a) if db >= da else (max(da, 0) / edge, b)
            return f

        for j, row in enumerate(grid):
            i = 0
            while i < len(row):
                k = row[i]
                e = i + 1
                while k and e < len(row) and row[e] == k and k[0] != "edging" and xs[e] not in stops:
                    e += 1
                if k:
                    r = (xs[i], ys[j], xs[e], ys[j + 1])
                    ra, rb = (r[0] + r[2]) / 2, (r[1] + r[3]) / 2
                    if k[0] == "edging":
                        q, uv = k[2], border_uv(k[2])
                        # One direction per cell, taken at its middle.
                        along_a = max(q[1] - rb, rb - q[3]) >= max(q[0] - ra, ra - q[2])
                        uv = (lambda a, b, q=q: (max(q[1] - b, b - q[3], 0) / edge, a)) if along_a else (lambda a, b, q=q: (max(q[0] - a, a - q[2], 0) / edge, b))
                        self.flat("edging", r, k[1], uv)
                        for (da, db), side in (((0, -1), (r[0], r[1], r[2], r[1])), ((0, 1), (r[2], r[3], r[0], r[3])), ((-1, 0), (r[0], r[3], r[0], r[1])), ((1, 0), (r[2], r[1], r[2], r[3]))):
                            jj, ii = j + db, i + da
                            other = grid[jj][ii] if 0 <= jj < len(grid) and 0 <= ii < len(row) else None
                            if other is None or other[1] < k[1] - 0.01:
                                low = other[1] if other else (-0.03 if inside(pool, ra + da * 0.3, rb + db * 0.3) else 0.0)
                                x0, y0, x1, y1 = side
                                w = (lambda a, b: a) if db else (lambda a, b: b)
                                add("edging", [(x0, -y0, k[1]), (x1, -y1, k[1]), (x1, -y1, low), (x0, -y0, low)], [(0, 1, 2, 3)], self.m,
                                    [(0.2, w(x0, y0)), (0.2, w(x1, y1)), (0.8, w(x1, y1)), (0.8, w(x0, y0))])
                    elif k[0] == "band":
                        q = k[2]
                        rows = max(1, round(min(q[2] - q[0], q[3] - q[1]) / 0.24))
                        self.flat("edging", r, k[1], (lambda a, b: (100 + (b - q[1]) / (q[3] - q[1]) * rows, a)) if q[2] - q[0] > q[3] - q[1] else (lambda a, b: (100 + (a - q[0]) / (q[2] - q[0]) * rows, b)))
                    else:
                        self.flat(k[0], r, k[1], (lambda a, b: (a * 0.86, -b * 0.86)) if k[0] == "tile_path" else None)
                i = e

    def ground(self, mat, r, y, holes=(), cuts=()):
        """Plain ground sheet with rectangular holes."""
        self.pave([(mat, [r], y)], [], holes, cuts=cuts)

    # -------------------------------------------------------- lower ground
    def sink(self, outline, depth):
        """Lowers everything made so far that reaches into the outline, models and lists alike. What only touches it stays."""
        back, ring = self.m.inverted(), [Vector(p) for p in outline]

        def within(a, b):
            """Inside the outline and more than 5 mm from its edge."""
            q, odd, near = Vector((a, b)), False, 1e9
            for p, r in zip(ring, ring[1:] + ring[:1]):
                if (p.y > b) != (r.y > b) and a < (r.x - p.x) * (b - p.y) / (r.y - p.y) + p.x:
                    odd = not odd
                d = r - p
                near = min(near, (q - p - d * max(0, min(1, (q - p).dot(d) / d.length_squared))).length)
            return odd and near > 0.005

        def local(x, z):
            q = back @ Vector((x, -z, 0))
            return q.x, -q.y

        for parts in GROUPS.values():
            for i, (v, f) in enumerate(parts):
                near = [back @ p for p in v]
                near.append(sum(near, Vector()) / len(v))
                if any(within(q.x, -q.y) for q in near):
                    parts[i] = ([Vector((p.x, p.y, p.z - depth)) for p in v], f)
        for key in ("plants", "solids"):
            for e in self.out[key]:
                if within(*local(e["x"], e["z"])):
                    e["y"] = round(e.get("y", 0) - depth, 3)
        for e in self.out["lamps"]:
            if within(*local(e[0], e[2])):
                e[1] = round(e[1] - depth, 2)
        for key in ("pools", "walk"):
            for e in self.out[key]:
                if any(within(*local(*p)) for p in e["polygon"]):
                    e["y"] = round(e["y"] - depth, 4)
        self.out["low"] = [{"polygon": [self.p(*p) for p in outline], "y": -depth}]

    def flight(self, p, q, down, top, low, risers, tread, floor):
        """Marble steps from the edge p -> q (height `top`) towards `down`, to the paving at `low`. Their sides reach down to `floor`."""
        p, q, d = Vector(p), Vector(q), Vector(down)
        if (q - p).cross(d) < 0:  # so that every face below looks the right way
            p, q = q, p
        length, rise, lip = (q - p).length, (top - low) / risers, d * 0.025
        up = lambda r, h: (r.x, -r.y, h)
        rect = lambda r, s: (min(r.x, s.x), min(r.y, s.y), max(r.x, s.x), max(r.y, s.y))
        for k in range(risers):
            y, e = top - k * rise, d * (k * tread + 0.01)  # just in front of the wall behind the steps
            back = e - d * tread  # the first one is a marble edge on the higher floor
            self.flat("terrace", rect(p + back, q + e + lip), y)
            for off, hi, lo in ((e + lip, y, y - 0.035), (e, y - 0.035, y - rise)):  # nosing, then the riser
                add("terrace", [up(p + off, hi), up(q + off, hi), up(q + off, lo), up(p + off, lo)], [(3, 2, 1, 0)], self.m,
                    [(0, hi * 3), (length, hi * 3), (length, lo * 3), (0, lo * 3)])
            for c, face in ((p, (3, 2, 1, 0)), (q, (0, 1, 2, 3))):  # ends of the nosing
                add("terrace", [up(c + e, y), up(c + e + lip, y), up(c + e + lip, y - 0.035), up(c + e, y - 0.035)], [face], self.m,
                    [(0, y * 3), (0.025, y * 3), (0.025, y * 3 - 0.1), (0, y * 3 - 0.1)])
            if k:
                self.walk(rect(p + back, q + e), y)
                for c, face in ((p, (3, 2, 1, 0)), (q, (0, 1, 2, 3))):  # closed sides
                    add("terrace", [up(c + back, y), up(c + e, y), up(c + e, floor), up(c + back, floor)], [face], self.m,
                        [(0, y * 3), (tread, y * 3), (tread, floor * 3), (0, floor * 3)])

    # -------------------------------------------------------- terraces
    def terrace(self, spec, top, low, floor=0.0):
        """Marble terrace with a flight of steps on one side. `rects` cover the top, `front` is the step edge, `floor` the foot of its sides."""
        for r in spec["rects"]:
            self.flat("terrace", r, top)
        a0, a1, b, out, n, tread = (spec["front"][k] for k in ("a0", "a1", "b", "dir", "risers", "tread"))
        rise = (top - low) / n
        for r in spec["walk"]:
            self.walk(r, top)
        lip = 0.025
        for k in range(n):
            y, edge = top - k * rise, b + out * k * tread
            if k:  # tread under the riser above
                r = (a0, min(edge - out * tread, edge), a1, max(edge - out * tread, edge))
                self.flat("terrace", r, y)
                self.walk(r, y)
            face = lambda e, hi, lo: add("terrace", [(a0, -e, hi), (a1, -e, hi), (a1, -e, lo), (a0, -e, lo)], [(3, 2, 1, 0) if out > 0 else (0, 1, 2, 3)], self.m,
                                         [(a0, hi * 3), (a1, hi * 3), (a1, lo * 3), (a0, lo * 3)])
            # Overhanging nosing, then the riser set back a little.
            face(edge + out * lip, y, y - 0.035)
            r = (a0, min(edge, edge + out * lip), a1, max(edge, edge + out * lip))
            self.flat("terrace", r, y)
            face(edge, y - 0.035, y - rise)
            for a, s in ((a0, -1), (a1, 1)):  # ends of the nosing
                pts = [(edge, y), (edge + out * lip, y), (edge + out * lip, y - 0.035), (edge, y - 0.035)]
                add("terrace", [(a, -q, h) for q, h in pts], [(0, 1, 2, 3) if (s > 0) == (out > 0) else (3, 2, 1, 0)], self.m, [(q, h * 3) for q, h in pts])
        for a, s in ((a0, -1), (a1, 1)):  # closed ends
            back = spec["side"]
            pts = [(back, top), (b, top)]
            for k in range(1, n):
                e = b + out * k * tread
                pts += [(e - out * tread, top - k * rise), (e, top - k * rise)]
            pts += [(b + out * (n - 1) * tread, floor), (back, floor)]
            f = tuple(range(len(pts)))
            add("terrace", [(a, -q, h) for q, h in pts], [f if (s > 0) == (out > 0) else f[::-1]], self.m, [(q, h * 3) for q, h in pts])
        for l in spec.get("inlay", ()):
            self.line("stone_dark", l["line"], l["width"], top + 0.004)
        for st in spec.get("stars", ()):
            self.star(st["at"][0], st["at"][1], st["half"], top + 0.004, st["width"])

    def star(self, a, b, h, y, width):
        """Eight-pointed star outline: a square and the same square turned by 45 degrees."""
        k, pts = math.sqrt(2) * h, []
        for i in range(16):
            t = math.tau * i / 16
            rad = k if i % 2 == 0 else h / math.cos(math.pi / 8)
            pts.append((a + rad * math.cos(t), b + rad * math.sin(t)))
        self.line("stone_dark", pts, width, y, closed=True)

    # -------------------------------------------------------- furniture
    def bench(self, a, b, yaw=0.0, base=0.17, mat="bench"):
        """Garden bench: two broad back boards and three seat boards on dark cast legs. Sits facing +b at yaw 0."""
        m = self.at(a, b, base, yaw)
        for y, z, d, h, tilt in ((-0.30, 0.43, 0.115, 0.032, 0), (-0.17, 0.425, 0.115, 0.032, 0), (-0.04, 0.42, 0.115, 0.032, 0)):
            box(mat, (1.62, d, h), (0, y, z), m)
        for z, h in ((0.60, 0.10), (0.785, 0.17)):
            box(mat, (1.62, 0.032, h), (0, 0, 0), m @ Matrix.Translation((0, 0.075 + (z - 0.45) * 0.2, z)) @ Matrix.Rotation(-0.2, 4, "X"))
        side = [(-0.38, 0), (-0.30, 0), (-0.25, 0.2), (-0.12, 0.27), (0.04, 0.24), (0.13, 0), (0.22, 0), (0.13, 0.36), (0.2, 0.86), (0.155, 0.87), (0.075, 0.43), (-0.36, 0.40), (-0.33, 0.2)]
        for x in (-0.56, 0.56):
            prism("cast", side, x - 0.035, x + 0.035, m)
        self.solid(a, b, 1.62, 0.7, 0.85, yaw, base)

    def lamp(self, a, b, yaw=0.0, base=0.0):
        x, z = self.p(a, b)
        self.out["lamps"] += lamp_post(x, z, self.r + yaw, base)
        self.solid(a, b, 0.34, 0.34, 3.2, yaw, base)

    def hedge(self, kind, p, q, s=1.0, y=0.02, h=1.0, collide=True):
        """Row of one-metre hedge modules from p to q."""
        p, q = Vector(p), Vector(q)
        d = q - p
        n = max(1, round(d.length / s))
        yaw = math.atan2(-d.y, d.x)
        for i in range(n):
            c = p + d * ((i + 0.5) / n)
            self.plant(kind, c.x, c.y, s * rng.uniform(0.97, 1.04), yaw + (math.pi if i % 2 else 0), y)
        if collide:
            m = (p + q) / 2
            self.solid(m.x, m.y, d.length, 0.7 * s, h * s, yaw)

    def row(self, kinds, p, q, step, jitter=0.15, s=(0.85, 1.2), y=0.03):
        """Loose row of flowers or shrubs, cycling through `kinds`."""
        p, q = Vector(p), Vector(q)
        d = q - p
        n = max(1, round(d.length / step))
        for i in range(n):
            c = p + d * ((i + 0.5) / n)
            self.plant(kinds[i % len(kinds)], c.x + rng.uniform(-jitter, jitter), c.y + rng.uniform(-jitter, jitter), rng.uniform(*s), rng.uniform(0, 6.28), y)

    def plants(self, spec):
        """Hedges, rows and single plants listed in a details file."""
        for h in spec.get("hedges", ()):
            self.hedge(h["kind"], h["from"], h["to"], h.get("s", 1.0), h=h.get("h", 0.9))
        self.rows = []  # place in the plant list where each row starts
        for h in spec.get("rows", ()):
            self.rows.append(len(self.out["plants"]))
            self.row(h["kinds"], h["from"], h["to"], h["step"], h.get("jitter", 0.15), h.get("s", (0.85, 1.2)), h.get("y", 0.03))
        for h in spec.get("trees", ()):
            self.plant(h["kind"], *h["at"], h.get("s"), h.get("r"), h.get("y", 0.0))


def prism(mat, pts, x0, x1, m):
    """Flat outline in local (y, z), thick along x."""
    n = len(pts)
    area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))
    pts = pts if area > 0 else pts[::-1]
    v = [(x, y, z) for x in (x0, x1) for y, z in pts]
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    add(mat, v, f, m)


def sign(site, cell, w, h, m, atlas):
    """Printed board from the shared sign atlas; faces local -y, centred on m."""
    x, y, cw, ch = atlas["cells"][cell]
    W, H = atlas["size"]
    v = [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)]
    u = [(x / W, 1 - (y + ch) / H), ((x + cw) / W, 1 - (y + ch) / H), ((x + cw) / W, 1 - y / H), (x / W, 1 - y / H)]
    add("signs", v, [(0, 1, 2, 3)], m, u)


# Plain colours that share one vertex-coloured "paint" mesh, so a part costs one draw call for all of them.
PLAIN = {"maroon": "#6e2028", "blue": "#1b4fb0", "cloth": "#e4dccb", "terracotta": "#b4603f", "white": "#e9e8e2", "line_red": "#b03c36", "cream": "#eae2cf",
         "wood": "#6e4a32", "rubber": "#1c1c1f", "net": "#e6e6e2", "line": "#dddcd2", "bench": "#2f6a5e", "canopy": "#2b6a55", "rust": "#7d4a30", "frame": "#231e1b",
         "cement": "#8f8b83", "cast": "#4f504c", "window": "#5c4a36",
         # courtyard.py: prayer mats, dry leaves
         "mat_rose": "#9c6a70", "mat_sage": "#5d7a66", "mat_plum": "#6f6685", "mat_pale": "#d3c7b2", "leaf_tan": "#93733f",
         "leaf_brown": "#5f4229", "leaf_olive": "#77733a"}


def merge_plain():
    linear = lambda c: [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in (int(c[i:i + 2], 16) / 255 for i in (1, 3, 5))]
    verts, faces, cols = [], [], []
    for name, c in PLAIN.items():
        rgba = (*linear(c), 1.0)
        for v, f in GROUPS.pop(name, []):
            base = len(verts)
            verts += [tuple(q) for q in v]
            faces += [tuple(i + base for i in q) for q in f]
            cols += [rgba] * len(v)
    me = bpy.data.meshes.new("paint")
    me.from_pydata(verts, [], faces)
    me.color_attributes.new("Color", "FLOAT_COLOR", "POINT").data.foreach_set("color", [x for c in cols for x in c])
    m = material("paint")
    node = m.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Color"
    m.node_tree.links.new(node.outputs[0], next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    me.materials.append(m)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(35))
    scene.collection.objects.link(bpy.data.objects.new("paint", me))
