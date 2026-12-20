"""Bake the supplied GLB and project attack origins alongside the poses.
Usage: blender -b --factory-startup --disable-autoexec -P scripts/boosterMath.companions.py -- model.glb output-folder
"""
import json
import sys
from math import cos, sin, pi, radians
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


source, output = map(Path, sys.argv[-2:])
name = next(n for n in ['zapdos', 'squirtle', 'bulbasaur'] if n in source.stem.lower())
flying = name == 'zapdos'
bulb = name == 'bulbasaur'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
scene = bpy.context.scene
rig = next(obj for obj in scene.objects if obj.type == 'ARMATURE')
rig.animation_data.use_nla = False
meshes = [obj for obj in scene.objects if obj.type == 'MESH'
          and obj.name.startswith('pm' if flying else 'part_')]
for obj in meshes:
    obj.hide_render = True
    if not flying:
        for polygon in obj.data.polygons:
            polygon.use_smooth = True

scene.render.engine = 'CYCLES'
scene.cycles.samples = 16 if flying else 24
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 0
scene.cycles.use_adaptive_sampling = False
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.quality = 93
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new('Studio')
scene.world.color = (.62, .67, .78)
camera = bpy.data.cameras.new('Camera')
camera.type = 'ORTHO'
scene.camera = bpy.data.objects.new('Cam', camera)
scene.collection.objects.link(scene.camera)
scene.camera.location = (0, -20 if flying else -300, 0)
scene.camera.rotation_euler = (pi/2, 0, 0)

for position, strength, shade in [((-3, -4, 6), 1.55, (1, .94, .83)), ((2, 3, 4), 2.2, (1, .8, .59))]:
    light = bpy.data.lights.new('Sun', 'SUN')
    light.energy = strength
    light.angle = .28
    light.color = shade
    sun = bpy.data.objects.new('Key', light)
    scene.collection.objects.link(sun)
    sun.rotation_euler = Vector(position).to_track_quat('Z', 'Y').to_euler()

for material in bpy.data.materials:
    tree = material.node_tree
    if not tree:
        continue
    shader = tree.nodes.get('Principled BSDF')
    texture = tree.nodes.get('Image Texture')
    if not shader or not texture:
        continue
    hue = tree.nodes.new('ShaderNodeHueSaturation')
    hue.inputs['Saturation'].default_value = 1.27 if flying else 1.19
    hue.inputs['Value'].default_value = 1.12 if flying else .99
    tree.links.new(texture.outputs['Color'], hue.inputs['Color'])
    tree.links.new(hue.outputs[0], shader.inputs['Base Color'])
    tree.links.new(hue.outputs[0], shader.inputs['Emission Color'])
    shader.inputs['Emission Strength'].default_value = 1.3 if 'eye' in material.name else (.54 if flying else .34)
    shader.inputs['Roughness'].default_value = .68
    shader.inputs['Specular IOR Level'].default_value = .12



def pose(action, frame, view, x, z):
    clip = bpy.data.actions[action]
    rig.animation_data.action = clip
    rig.animation_data.action_slot = clip.slots[0]
    scene.frame_set(int(frame), subframe=frame % 1)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    tip = None
    for original in meshes:
        obj = original.evaluated_get(deps)
        mesh = bpy.data.meshes.new_from_object(obj)
        figure = bpy.data.objects.new('Pose', mesh)
        scene.collection.objects.link(figure)
        figure.matrix_world = Matrix.Translation((x, 0, z)) @ view @ obj.matrix_world
        if flying and 'body' in original.name:
            tip = min((obj.matrix_world @ v.co for v in mesh.vertices), key=lambda p: p.y)
    if not flying:
        tip = rig.matrix_world @ rig.pose.bones['bone_13' if bulb else 'bone_27'].head
    return view @ tip


def render(side, pixels, span, name):
    scene.render.resolution_x = scene.render.resolution_y = side * pixels
    scene.render.resolution_percentage = 100
    camera.ortho_scale = span * side
    scene.render.filepath = str(output / name)
    bpy.ops.render.render(write_still=True)


def flight(frame, yaw, bank, pitch, x=0, z=0):
    view = (Matrix.Rotation(radians(bank), 4, 'Y')
            @ Matrix.Rotation(radians(pitch), 4, 'X')
            @ Matrix.Rotation(radians(yaw), 4, 'Z')
            @ Matrix.Translation((0, 0, -1.02)))
    return pose('Flight - Slow Flight', frame, view, x, z)


def grounded(action, phase, x=0, z=0):
    view = (Matrix.Translation((0 if bulb else 2.6, 0, -22 if bulb else -15.6))
            @ Matrix.Rotation(radians(-10), 4, 'X')
            @ Matrix.Rotation(radians(-24 if bulb else -27), 4, 'Z'))
    return pose(action, phase * bpy.data.actions[action].frame_range[1], view, x, z)


def clear_poses():
    for obj in list(scene.objects):
        if obj.name.startswith('Pose'):
            bpy.data.objects.remove(obj, do_unlink=True)


def tile(i, side, span):
    return ((i % side - (side-1)/2) * span, ((side-1)/2 - i // side) * span)


def bake_flight():
    flight(2, 26, -5, -9)
    render(1, 384, 3.32, 'zapdos.webp')
    clear_poses()
    # Six wingbeats per circuit. Yaw follows velocity and the bird banks before each turn.
    side, span, pixels = 12, 3.79, 170
    beaks = []
    for i in range(side * side):
        t = i * 2 * pi / (side * side)
        yaw = 54 * sin(1.5 * cos(t))
        bank = -17 * sin(t + .17) + 4 * sin(2 * t)
        pitch = -11 + 6 * cos(2 * t - .42)
        x, z = tile(i, side, span)
        tip = flight((i + 14 + 1.25 * sin(2 * t)) % 24, yaw, bank, pitch, x, z)
        beaks.append([round(pixels * (.5 + tip.x/span)), round(pixels * (.5 - tip.z/span))])
    render(side, pixels, span, 'zapdos-flight.webp')
    (output / 'zapdos-flight.json').write_text(json.dumps({
        'side': side, 'pixels': pixels, 'beaks': beaks
    }) + '\n', encoding='utf-8')


def bake_starter():
    span = 54 if bulb else 40
    grounded('idle', .14)
    render(1, 320, span, name+'.webp')
    clear_poses()
    side, pixels = 10, 192
    idle = 36
    anchors = []
    for i in range(side*side):
        x, z = tile(i, side, span)
        if i < idle:
            grounded('idle', i/idle, x, z)
        else:
            tip = grounded('attack_3' if bulb else 'attack_2', (i-idle)/63, x, z)
            anchors.append([round(pixels*(.5+tip.x/span)), round(pixels*(.5-tip.z/span))])
    render(side, pixels, span, name+'-poses.webp')
    (output / (name+'-poses.json')).write_text(json.dumps({
        'side': side, 'pixels': pixels, 'idle': idle, 'anchors': anchors
    }) + '\n', encoding='utf-8')


if flying:
    bake_flight()
else:
    bake_starter()
