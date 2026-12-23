"""Interface materials (own work): glazed tile, key, window, brick arch and phone body.

Modelled and lit as real objects, seen straight from the front, so the interface can use them as pictures.
  "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P src/ui/assets/materials.py -- <out folder> [names]
Then `python src/ui/assets/pack.py <out folder>` writes the .webp files next to this script.
Brick texture: Poly Haven red_brick_03 (CC0), already logged for the campus walls.
"""
import math
import sys
import pathlib
import time

import bpy
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
OUT, ONLY = args[0], set(args[1].split(',')) if len(args) > 1 else None
# The raw pictures lie beside the repository: ../assets-src/textures/
TEX = str(pathlib.Path(__file__).resolve().parents[4] / 'assets-src' / 'textures') + '/'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 28
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'Standard'


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)


# --- Winter light: a low warm sun from the upper left, a wide cool sky above.
world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
wn, wl = world.node_tree.nodes, world.node_tree.links
bg = wn.get('Background') or wn.new('ShaderNodeBackground')
out = wn.get('World Output') or wn.new('ShaderNodeOutputWorld')
geo, sep, ramp = wn.new('ShaderNodeTexCoord'), wn.new('ShaderNodeSeparateXYZ'), wn.new('ShaderNodeValToRGB')
wl.new(geo.outputs['Generated'], sep.inputs[0])
wl.new(sep.outputs['Y'], ramp.inputs[0])
wl.new(ramp.outputs[0], bg.inputs[0])
wl.new(bg.outputs[0], out.inputs[0])
e = ramp.color_ramp.elements
e[0].position, e[0].color = 0.0, (0.10, 0.08, 0.10, 1)
e[1].position, e[1].color = 1.0, (0.75, 0.86, 1.1, 1)
m = e.new(0.52)
m.color = (0.34, 0.30, 0.36, 1)
bg.inputs[1].default_value = 0.8


def area(at, size, power, color, to):
    light = bpy.data.lights.new('area', 'AREA')
    light.shape, light.size, light.size_y = 'RECTANGLE', *size
    light.energy, light.color = power, color
    o = bpy.data.objects.new('area', light)
    scene.collection.objects.link(o)
    o.location = at
    d = np.array(to) - np.array(at)
    from mathutils import Vector
    o.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler()
    return o


cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
scene.collection.objects.link(cam)
cam.data.type = 'ORTHO'
scene.camera = cam


def material(name, color, rough=0.2, coat=1.0, metal=0.0, wave=0.0, vary=0.12, scale=1.0):
    """A glaze: colour that pools a little, a clear coat, and a surface that is never quite flat."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    p = n['Principled BSDF']
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = 0.04
    co = n.new('ShaderNodeTexCoord')
    noise = n.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 2.2 * scale
    noise.inputs['Detail'].default_value = 3
    l.new(co.outputs['Object'], noise.inputs['Vector'])
    mix = n.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    c = srgb(color)
    mix.inputs['A'].default_value = tuple(x * (1 - vary * 2) for x in c[:3]) + (1,)
    mix.inputs['B'].default_value = tuple(min(1, x * (1 + vary * 2)) for x in c[:3]) + (1,)
    l.new(noise.outputs['Fac'], mix.inputs['Factor'])
    l.new(mix.outputs['Result'], p.inputs['Base Color'])
    if wave:
        w = n.new('ShaderNodeTexNoise')
        w.inputs['Scale'].default_value = 5 * scale
        w.inputs['Detail'].default_value = 1
        l.new(co.outputs['Object'], w.inputs['Vector'])
        b = n.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = wave
        b.inputs['Distance'].default_value = 0.05
        l.new(w.outputs['Fac'], b.inputs['Height'])
        l.new(b.outputs['Normal'], p.inputs['Coat Normal'])
        l.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


TURQ = material('turquoise', '#1cabc0', 0.16, wave=0.35)
COBALT = material('cobalt', '#23389a', 0.16, wave=0.35)
RED = material('red', '#8c3b2a', 0.24, wave=0.35)
MARBLE = material('marble', '#ece5d8', 0.22, wave=0.08, vary=0.05)
CREAM = material('cream', '#d9cfba', 0.22, wave=0.2, vary=0.08)
STEEL = material('steel', '#8d95a6', 0.3, coat=0.2, metal=1, vary=0.03)
INK = material('ink', '#0b0e1c', 0.2, vary=0.02)
WHITE = material('white', '#f4f1ea', 0.35, coat=0.6, vary=0.01)


def brick_material():
    m = bpy.data.materials.new('brick')
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    p = n['Principled BSDF']
    co, mp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (0.42, 0.42, 0.42)
    l.new(co.outputs['Object'], mp.inputs[0])
    import glob
    files = {k: glob.glob(TEX + f'red_brick_03/*{k}*') for k in ('diff', 'nor_gl', 'rough')}
    for key, plug in (('diff', 'Base Color'), ('rough', 'Roughness'), ('nor_gl', 'Normal')):
        if not files[key]:
            continue
        t = n.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(files[key][0])
        l.new(mp.outputs[0], t.inputs[0])
        if key == 'diff':
            hs = n.new('ShaderNodeHueSaturation')
            hs.inputs['Saturation'].default_value = 1.05
            hs.inputs['Value'].default_value = 0.8
            l.new(t.outputs[0], hs.inputs['Color'])
            l.new(hs.outputs[0], p.inputs[plug])
        else:
            t.image.colorspace_settings.name = 'Non-Color'
            if key == 'nor_gl':
                nm = n.new('ShaderNodeNormalMap')
                nm.inputs['Strength'].default_value = 1.2
                l.new(t.outputs[0], nm.inputs['Color'])
                l.new(nm.outputs[0], p.inputs[plug])
            else:
                l.new(t.outputs[0], p.inputs[plug])
    return m


# --- Shapes
def slab(name, loops, z, h, bevel, mat, res=8):
    """Flat outline(s) with rounded edges: top at z + h."""
    c = bpy.data.curves.new(name, 'CURVE')
    c.dimensions, c.fill_mode = '2D', 'BOTH'
    c.extrude, c.bevel_depth, c.bevel_resolution = max(h / 2 - bevel, 0.0001), bevel, res
    c.offset = -bevel
    for pts in loops:
        s = c.splines.new('POLY')
        s.points.add(len(pts) - 1)
        for i, (x, y) in enumerate(pts):
            s.points[i].co = (x, y, 0, 1)
        s.use_cyclic_u = True
    o = bpy.data.objects.new(name, c)
    scene.collection.objects.link(o)
    o.location.z = z + h / 2
    c.materials.append(mat)
    return o


def rounded(w, h, r, cx=0, cy=0, n=12):
    pts = []
    for sx, sy, a in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1):
            t = math.radians(a + 90 * i / n)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(t), cy + sy * (h / 2 - r) + r * math.sin(t)))
    return pts


def arch(w, base, spring, shoulder=0.34, turn=46, n=14):
    """The campus arch: tight shoulders, then nearly straight lines to a point."""
    r, t = shoulder * w, math.radians(turn)
    pts = [(w / 2, base), (w / 2, spring)]
    for i in range(1, n + 1):
        a = t * i / n
        pts.append((w / 2 - r + r * math.cos(a), spring + r * math.sin(a)))
    x, y = pts[-1]
    top = y + x / math.tan(t) * 1.04
    # A very slight outward curve keeps the upper lines from looking ruled.
    for i in range(1, 9):
        k = i / 9
        pts.append((x * (1 - k), y + (top - y) * k + 0.04 * w * math.sin(math.pi * k)))
    right = pts + [(0, top)]
    return right + [(-px, py) for px, py in pts[::-1]]


def disc(x, y, r, z, h, mat, bevel):
    return slab('disc', [[(x + r * math.cos(i / 24 * math.tau), y + r * math.sin(i / 24 * math.tau)) for i in range(24)]], z, h, bevel, mat)


def shoot(name, w, h, px, extra=0):
    cam.location = (0, 0, 10)
    cam.data.ortho_scale = max(w, h)
    scene.render.resolution_x, scene.render.resolution_y = round(px * w), round(px * h)
    scene.render.filepath = f'{OUT}/{name}.png'
    s = max(w, h)
    lights = [
        area((-1.1 * s, 1.5 * s, 1.5 * s), (0.9 * s, 0.35 * s), 30 * s * s, (1.0, 0.8, 0.58), (0, 0, 0)),
        area((0.7 * s, 1.7 * s, 1.0 * s), (2.4 * s, 0.5 * s), 16 * s * s, (0.72, 0.85, 1.0), (0, 0, 0)),
    ]
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print('MADE', name, round(time.time() - t, 1), 's')
    for o in lights:
        bpy.data.objects.remove(o)
    clear()


def clear():
    for o in list(scene.objects):
        if o != cam:
            bpy.data.objects.remove(o)


# --- 1. The strapwork band: raised turquoise straps over cobalt, eight tiles that repeat.
def band():
    tiles, px = 8, 96
    n = 88
    cols = (tiles + 2) * n
    ys, xs = np.mgrid[0:n + 1, 0:cols + 1] / n
    fx, fy = xs % 1.0, ys
    seg = lambda ax, ay, bx, by: np.hypot(
        fx - ax - np.clip(((fx - ax) * (bx - ax) + (fy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1) * (bx - ax),
        fy - ay - np.clip(((fx - ax) * (bx - ax) + (fy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1) * (by - ay))
    d = np.minimum.reduce([fx, 1 - fx, fy, 1 - fy]) - 0.075  # frame
    for a in ((0, 0, 1, 1), (0, 1, 1, 0), (0.5, 0, 0, 0.5), (0.5, 0, 1, 0.5), (0.5, 1, 0, 0.5), (0.5, 1, 1, 0.5)):
        d = np.minimum(d, seg(*a) - 0.055)
    gap = np.minimum(fx, 1 - fx)  # the joint between two tiles
    k = np.clip(-d / 0.05 + 0.15, 0, 1)
    z = 0.11 * np.sqrt(1 - (1 - k) ** 2) + 0.02 * np.clip(d / 0.12, 0, 1) - 0.16 * np.clip(1 - gap / 0.016, 0, 1)
    edge = np.minimum(fy, 1 - fy)
    z -= 0.12 * np.clip(1 - edge / 0.03, 0, 1) ** 2
    verts = np.stack([xs - (tiles + 2) / 2, ys - 0.5, z], -1).reshape(-1, 3)
    i = np.arange(n)[:, None] * (cols + 1) + np.arange(cols)[None]
    faces = np.stack([i, i + 1, i + cols + 2, i + cols + 1], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('band')
    me.from_pydata(verts.tolist(), [], faces.tolist())
    me.shade_smooth()
    me.materials.append(TURQ)
    me.materials.append(COBALT)
    strap = (d.reshape(-1)[faces].mean(1) > 0.004).astype(int)
    me.polygons.foreach_set('material_index', strap)
    scene.collection.objects.link(bpy.data.objects.new('band', me))
    shoot('band', tiles, 1, px)


def tile(name, mat, w=2.5, h=1.0):
    slab('body', [rounded(w - 0.04, h - 0.04, 0.17)], 0, 0.34, 0.085, mat)
    shoot(name, w, h, 128)


def key():
    slab('under', [rounded(0.96, 0.96, 0.2)], 0, 0.3, 0.08, CREAM)
    slab('top', [rounded(0.78, 0.78, 0.15, 0, 0.035)], 0.24, 0.16, 0.05, MARBLE)
    shoot('key', 1, 1, 128)


def portal():
    """Brick surround, cobalt and turquoise tile round one tall pointed arch. The opening is empty."""
    W, H = 3.0, 4.0
    outer = [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)]
    a = lambda w, s: arch(w, -H / 2 - 0.2, 0.33 + s)
    frame = [(-1.16, -H / 2 - 0.2), (1.16, -H / 2 - 0.2), (1.16, 1.62), (-1.16, 1.62)]
    brick = brick_material()
    slab('wall', [outer, frame[::-1]], 0.35, 0.5, 0.012, brick, 2)
    step = [(-1.06, -H / 2 - 0.2), (1.06, -H / 2 - 0.2), (1.06, 1.52), (-1.06, 1.52)]
    slab('step', [frame, step[::-1]], 0.1, 0.55, 0.012, brick, 2)
    slab('spandrel', [step, a(1.86, 0)[::-1]], 0.1, 0.3, 0.004, CREAM, 2)
    # Turquoise and cream checker in the corners of the arch.
    s = 0.088
    line = np.array([q for q in a(2.0, 0) if q[0] >= 0])[::-1]  # x grows from the point to the side
    half = line[:, 0].max()
    for i in range(int(2.12 / s) + 1):
        for j in range(40):
            x, y = -1.06 + (i + 0.5) * s, 1.52 - (j + 0.5) * s
            if (i + j) % 2 or abs(x) > 1.06 - s / 2:
                continue
            if abs(x) < half - 0.01 and y < np.interp(abs(x), line[:, 0], line[:, 1]) + s * 0.4:
                continue
            slab('t', [rounded(s * 0.92, s * 0.92, 0.012, x, y, 3)], 0.39, 0.035, 0.01, TURQ, 2)
    slab('border', [a(1.90, 0.02), a(1.68, -0.02)[::-1]], 0.2, 0.36, 0.035, COBALT)
    slab('bead', [a(1.70, -0.01), a(1.62, -0.03)[::-1]], 0.1, 0.4, 0.03, TURQ)
    # White dots along the cobalt border, like the patterned tile on the block.
    path = np.array(a(1.79, 0))
    lengths = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(path, axis=0).T))])
    for t in np.arange(0.05, lengths[-1], 0.098):
        disc(np.interp(t, lengths, path[:, 0]), np.interp(t, lengths, path[:, 1]), 0.02, 0.545, 0.022, WHITE, 0.008)
    shoot('portal', W, H, 256)


def window():
    """The small arch of the clock: only the glazed frame."""
    a = lambda w, s: arch(w, -0.62 - (w - 1) / 2, 0.02 + s)
    slab('border', [a(0.98, 0.01), a(0.76, -0.01)[::-1]], 0, 0.2, 0.05, TURQ)
    slab('sill', [rounded(1.06, 0.13, 0.03, 0, -0.62)], 0, 0.28, 0.03, MARBLE)
    shoot('window', 1.08, 1.5, 192)


def phone():
    W, H, r = 1.0, 2.06, 0.135
    slab('frame', [rounded(W - 0.02, H - 0.02, r)], 0, 0.12, 0.03, STEEL)
    slab('glass', [rounded(W - 0.05, H - 0.05, r - 0.015)], 0.10, 0.035, 0.012, INK)
    shoot('phone', W, H, 520)


JOBS = {
    'tile-turquoise': lambda: tile('tile-turquoise', TURQ),
    'tile-cobalt': lambda: tile('tile-cobalt', COBALT),
    'tile-red': lambda: tile('tile-red', RED),
    'window': window, 'key': key, 'band': band, 'phone': phone, 'portal': portal,
}
for name, job in JOBS.items():
    if ONLY is None or name in ONLY:
        job()
