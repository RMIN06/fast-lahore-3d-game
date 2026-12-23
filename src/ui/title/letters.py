"""The game's name as real letters: marble faces, cobalt glazed sides, lit by dusk and a warm lamp.

"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P src/ui/title/letters.py -- <out folder>
Then pack with src/ui/assets/pack.py. Letter shapes: Inter (SIL Open Font License), the copy that comes with Blender.
"""
import math
import sys

import bpy
from mathutils import Matrix, Vector

out = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 40
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.render.film_transparent = True
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'Standard'
world = bpy.data.worlds.new('dusk')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.36, 0.36, 0.62, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = 0.62


def glaze(name, rgb, rough, wave):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    p = n['Principled BSDF']
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Coat Weight'].default_value = 1
    p.inputs['Coat Roughness'].default_value = 0.05
    noise, bump, co = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeBump'), n.new('ShaderNodeTexCoord')
    noise.inputs['Scale'].default_value = 3
    bump.inputs['Strength'].default_value = wave
    bump.inputs['Distance'].default_value = 0.04
    l.new(co.outputs['Object'], noise.inputs['Vector'])
    l.new(noise.outputs['Fac'], bump.inputs['Height'])
    l.new(bump.outputs['Normal'], p.inputs['Coat Normal'])
    return m


face = glaze('marble', (0.87, 0.83, 0.76), 0.35, 0.15)
edge = glaze('cobalt', (0.02, 0.06, 0.32), 0.22, 0.3)
font = bpy.data.fonts.load(bpy.utils.system_resource('DATAFILES', path='fonts') + '/Inter.woff2')


def line(text, y, size):
    parts = []
    for name, extrude, bevel, z, offset, mat in (('body', 0.13, 0, 0, 0.027, edge), ('face', 0.012, 0.012, 0.142, 0.015, face)):
        c = bpy.data.curves.new(name, 'FONT')
        c.body, c.font, c.size = text, font, size
        c.space_character = 1.02
        c.offset, c.extrude, c.bevel_depth, c.bevel_resolution = offset, extrude, bevel, 4
        c.materials.append(mat)
        o = bpy.data.objects.new(name, c)
        scene.collection.objects.link(o)
        o.location = (0, y, z)
        # True right edge of the line, measured before the letters are thickened.
        c.offset, c.bevel_depth = 0, 0
        bpy.context.view_layer.update()
        o['edge'] = max(v[0] for v in o.bound_box) + offset + bevel
        c.offset, c.bevel_depth = offset, bevel
        parts.append(o)
    return parts


line('FAST Lahore', 1.02, 1.36)
line('Campus', 0, 1.36)
for o in list(scene.objects):
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
bpy.ops.object.convert(target='MESH')
# Thickening pushes a corner of the last e out through its side: hold it back.
for o in scene.objects:
    for v in o.data.vertices:
        v.co.x = min(v.co.x, o['edge'])
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
bpy.context.view_layer.update()
right = max((o.matrix_world @ Vector(c)).x for o in scene.objects for c in o.bound_box)
print('WIDTH', right)


def area(at, size, power, color, to):
    light = bpy.data.lights.new('a', 'AREA')
    light.size, light.energy, light.color = size, power, color
    o = bpy.data.objects.new('a', light)
    scene.collection.objects.link(o)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()


mid = (right / 2, 0.9, 0)
area((-2.5, 3.6, 4.5), 1.4, 430, (1.0, 0.76, 0.5), mid)  # the garden lamp
area((right + 2, 4.5, 3), 4, 170, (0.6, 0.66, 1.0), mid)  # dusk sky
area((right / 2, -4, 3), 5, 60, (1.0, 0.6, 0.55), mid)  # brick below

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.lens = 70
# From a little below and to the right, so the glazed edges show on that side.
target = Vector((right / 2 + 0.02, 0.86, 0.1))
cam.location = target + Vector((3.4, -2.6, 15.2))
back = (cam.location - target).normalized()
side = Matrix.Rotation(math.radians(2.9), 3, back) @ Vector((0, 1, 0)).cross(back).normalized()
cam.matrix_world = Matrix.Translation(cam.location) @ Matrix((side, back.cross(side), back)).transposed().to_4x4()
cam.data.sensor_width = 36
scene.render.resolution_x, scene.render.resolution_y = 1240, 520
cam.data.lens = 36 * (cam.location - target).length / (right * 1.06)
scene.render.filepath = f'{out}/letters.png'
bpy.ops.render.render(write_still=True)
print('MADE letters')
