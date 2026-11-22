"""Render the Word Shop's three bevelled premium tiles from five camera angles.

Run Blender headless with --python scripts/render-phonics-blocks.py -- <output folder>.
The PNG masters use straight alpha and can be encoded as WebP for the game.
"""
from math import cos, radians, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def material(name, color, roughness, metal=0.0, texture=None, transmission=0.0):
    surface = bpy.data.materials.new(name)
    surface.use_nodes = True
    tree = surface.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Transmission Weight"].default_value = transmission
    shader.inputs["IOR"].default_value = 1.46
    if texture:
        axes, dark, light, detail = texture
        coord = tree.nodes.new("ShaderNodeTexCoord")
        scale = tree.nodes.new("ShaderNodeVectorMath")
        scale.operation = "MULTIPLY"
        scale.inputs[1].default_value = axes
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = detail
        noise.inputs["Detail"].default_value = 3.5
        noise.inputs["Roughness"].default_value = .72
        ramp = tree.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = .23
        ramp.color_ramp.elements[0].color = (*dark, 1)
        ramp.color_ramp.elements[1].position = .77
        ramp.color_ramp.elements[1].color = (*light, 1)
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .18
        bump.inputs["Distance"].default_value = .046
        for source, target in [
            (coord.outputs["Generated"], scale.inputs[0]),
            (scale.outputs[0], noise.inputs["Vector"]),
            (noise.outputs["Fac"], ramp.inputs[0]),
            (noise.outputs["Fac"], bump.inputs["Height"]),
            (ramp.outputs["Color"], shader.inputs["Base Color"]),
            (bump.outputs["Normal"], shader.inputs["Normal"]),
        ]:
            tree.links.new(source, target)
    return surface


def box(name, size, z, material_slot, bevel=.12):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, z))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    modifier = obj.modifiers.new("Machined edge", "BEVEL")
    modifier.width = bevel
    modifier.segments = 5
    modifier.harden_normals = True
    obj.modifiers.new("Weighted corners", "WEIGHTED_NORMAL")
    obj.data.materials.append(material_slot)
    return obj


def pin(x, y, shape, metal):
    if shape == 'prism':
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.135, location=(x, y, .47))
        bpy.context.object.scale.z = .55
    else:
        bpy.ops.mesh.primitive_cylinder_add(vertices=12 if shape == 'meteorite' else 24,
                                           radius=.08, depth=.06, location=(x, y, .47))
    bpy.context.object.data.materials.append(metal)


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def lamp(name, color, power, size, position):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = power
    data.color = color
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    aim(obj, (0, 0, .3))


def build(style):
    brass = material("Warm edging", (.67, .31, .075), .24, .84)
    if style == 'royaloak':
        body = material("End-grain oak", (.37, .16, .067), .29, texture=((1, 15, 5), (.11,.029,.008), (.48,.22,.076), 3.6))
        face = material("Oiled oak face", (.24,.08,.023), .37, texture=((.23, 18, 5), (.15,.045,.014), (.36,.128,.035), 3.9))
        rim, accent = brass, brass
    elif style == 'prism':
        body = material("Ocean blue crystal", (.095,.26,.43), .19, .43, texture=((4, 3, 5), (.033,.16,.27), (.19,.49,.61), 2.6))
        face = material("Deep translucent prism", (.068,.23,.39), .18, .35, transmission=.18)
        rim = material("Iridescent bevel", (.31,.63,.73), .19, .74)
        accent = material("Amethyst corner crystals", (.44,.19,.65), .20, .65)
    else:
        body = material("Meteorite forged shell", (.11,.12,.16), .41, .72, texture=((9, 8, 7), (.035,.043,.058), (.19,.21,.25), 3.5))
        face = material("Brushed midnight steel", (.055,.068,.091), .28, .68, texture=((24,.75,4), (.043,.05,.066), (.12,.14,.18), 3.4))
        rim, accent = brass, material("Titanium rivets", (.29,.37,.42), .26, .8)
    box("Bevelled tile", (2.52, 2.52, .58), .04, body, .20)
    box("Metal or crystal inlay", (2.35, 2.35, .16), .34, rim, .11)
    box("Inset letter face", (2.14, 2.14, .14), .425, face, .14)
    for x, y in [(-.99,-.99),(-.99,.99),(.99,-.99),(.99,.99)]:
        pin(x, y, style, accent)


def render(output):
    for style in ['royaloak', 'prism', 'meteorite']:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = 15
        scene.cycles.use_denoising = True
        scene.render.resolution_x = 256
        scene.render.resolution_y = 256
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = 'PNG'
        scene.render.image_settings.color_mode = 'RGBA'
        scene.render.film_transparent = True
        scene.world = bpy.data.worlds.new("Studio")
        scene.world.use_nodes = True
        scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (.56,.59,.76,1)
        scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .32
        build(style)
        lamp("Softbox", (1,.82,.64), 380, 3.6, (-3.5,-4.5,6))
        lamp("Cool edge", (.59,.80,1), 270, 2.3, (3.8,3.1,4))
        lamp("Face fill", (.81,.89,1), 100, 4, (-1.0,3.0,7))
        bpy.ops.object.camera_add()
        camera = bpy.context.object
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = 3.58
        scene.camera = camera
        for index, angle in enumerate([-54,-27,0,27,54]):
            yaw = radians(angle)
            camera.location = (sin(yaw)*3.6, -cos(yaw)*3.6, 8.4)
            aim(camera, (0,0,.25))
            scene.render.filepath = str(output / f'{style}-{index}.png')
            bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    directory = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
    directory.mkdir(parents=True, exist_ok=True)
    render(directory)
