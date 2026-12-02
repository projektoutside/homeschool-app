"""Build the two approved v01 collectibles with Blender in background mode."""

import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Euler, Vector


OUT = Path(__file__).resolve().parent
SILVER = (0.64, 0.69, 0.79)
PLUM = (0.18, 0.025, 0.19)
LILAC = (0.53, 0.24, 0.59)
MOON = (0.68, 0.77, 0.96)


def material(name, color, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    for key, value in [("Base Color", (*color, 1)), ("Metallic", metallic), ("Roughness", roughness)]:
        shader.inputs[key].default_value = value
    return mat


def mesh(name, vertices, faces):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return obj


def bezier(start, segments, steps=10):
    result = [Vector(start)]
    for control1, control2, end in segments:
        a, b, c, d = result[-1], Vector(control1), Vector(control2), Vector(end)
        for i in range(1, steps + 1):
            t = i / steps
            u = 1 - t
            result.append(a*u**3 + b*(3*u*u*t) + c*(3*u*t*t) + d*t**3)
    if (result[0] - result[-1]).length < 0.001:
        result.pop()
    return result


# Control points traced by hand from the right wing of the approved white-background plate.
UPPER = bezier((905, 552), [
    ((953, 417), (978, 280), (1119, 191)), ((1255, 100), (1422, 152), (1495, 30)),
    ((1490, 155), (1418, 213), (1397, 292)), ((1370, 470), (1280, 569), (1139, 557)),
    ((1033, 545), (956, 548), (905, 552))])
LOWER = bezier((904, 560), [
    ((1010, 543), (1177, 519), (1233, 643)), ((1286, 767), (1197, 827), (1353, 977)),
    ((1229, 912), (1259, 826), (1111, 794)), ((952, 763), (958, 646), (904, 560))])
CRESCENT = bezier((1219, 204), [
    ((1339, 209), (1348, 364), (1199, 363)), ((1300, 349), (1313, 244), (1219, 204))])
HINGE = bezier((904, 478), [
    ((919, 503), (954, 544), (936, 575)), ((923, 606), (873, 596), (871, 564)),
    ((864, 537), (896, 499), (904, 478))])


def wing_point(pixel, side, depth):
    return (side * ((pixel[0] - 904) / 80 + 0.72), -depth, (552 - pixel[1]) / 80)


def color_wing(obj, mat, color):
    colors = obj.data.color_attributes.new(name="Enamel", type='FLOAT_COLOR', domain='POINT')
    for entry in colors.data:
        entry.color = (*color, 1)
    obj.data.materials.append(mat)
    return obj


def panel(name, path, side, mat, color, depth, thickness):
    n = len(path)
    verts = [wing_point(p, side, z) for z in (depth-thickness, depth) for p in path]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2*n))]
    faces.extend((i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n))
    return color_wing(mesh(name, verts, faces), mat, color)


def piping(name, path, side, mat, color, radius, depth, closed=False):
    # An elliptical section gives the border a polished highlight from either side.
    verts, faces = [], []
    for i, p in enumerate(path):
        a = path[(i-1)%len(path)] if closed or i else p
        b = path[(i+1)%len(path)] if closed or i+1<len(path) else p
        tangent = (b-a).normalized()
        normal = Vector((-tangent.y, tangent.x))
        for k in range(8):
            theta = math.tau*k/8
            verts.append(wing_point(p + normal * (radius*math.cos(theta)), side,
                                    depth + radius/100*math.sin(theta)))
    for i in range(len(path) if closed else len(path)-1):
        for k in range(8):
            a, b = 8*i, 8*((i+1)%len(path))
            faces.append((a+k, a+(k+1)%8, b+(k+1)%8, b+k))
    obj = color_wing(mesh(name, verts, faces), mat, color)
    for face in obj.data.polygons:
        face.use_smooth = True


def cabochon(name, p, side, mat, color, radius, depth):
    center = Vector(wing_point(p, side, depth))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16)
    obj = bpy.context.object
    obj.name = name
    for v in obj.data.vertices:
        v.co = center + Vector((v.co.x*radius, v.co.y*radius*0.45, v.co.z*radius))
    for f in obj.data.polygons:
        f.use_smooth = True
    color_wing(obj, mat, color)


def wings():
    mat = material("Lacquered silver and enamel", (1, 1, 1), 0.36, 0.28)
    attr = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = "Enamel"
    mat.node_tree.links.new(attr.outputs['Color'], mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    for side in (-1, 1):
        for name, path, color in [('Forewing', UPPER, PLUM), ('Hindwing', LOWER, LILAC)]:
            panel(name, path, side, mat, color, 0, 0.09)
            piping(name + ' silver rim', path, side, mat, SILVER, 7, -0.025, True)
        for end, c1, c2 in [((1352, 381), (1045, 403), (1248, 403)),
                            ((1234, 889), (1086, 603), (1151, 716))]:
            piping('Silver vein', bezier((905, 553), [(c1,c2,end)], 24), side, mat, SILVER, 2.5, 0.025)
        panel('Crescent', CRESCENT, side, mat, SILVER, 0.1, 0.08)
        cabochon('Silver bezel', (1218, 283), side, mat, SILVER, 0.69, 0.035)
        cabochon('Moonstone', (1218, 283), side, mat, MOON, 0.59, 0.17)
        panel('Teardrop hinge', HINGE, side, mat, SILVER, 0.16, 0.24)
        cabochon('Pivot pin', (905, 554), side, mat, (0.41, 0.46, 0.55), 0.18, 0.2)


def join_wings_for_export():
    # Keep the named parts in the Blender source. The game consumes a single primitive.
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
    bpy.ops.object.join()
    bpy.context.object.name = 'Moon-Moth Wings'


def ring(name, profile, mat):
    n, m = 96, len(profile)
    verts = [(r*math.sin(math.tau*i/n), -r*math.cos(math.tau*i/n), z)
             for i in range(n) for r,z in profile]
    faces = [(i*m+j, ((i+1)%n)*m+j, ((i+1)%n)*m+(j+1)%m, i*m+(j+1)%m)
             for i in range(n) for j in range(m)]
    obj = mesh(name, verts, faces)
    obj.data.materials.append(mat)
    for face in obj.data.polygons:
        face.use_smooth = True


def star(name, radius, angle, distance, height, mat):
    outward = Vector((math.sin(angle), -math.cos(angle), 0))
    horizontal = Vector((math.cos(angle), math.sin(angle), 0))
    z = Vector((0,0,1))
    center = outward*distance + z*height
    outline = []
    for k in range(10):
        theta = math.pi/2 + math.pi*k/5
        r = radius if k%2 == 0 else radius*0.445
        outline.append(center + r*(horizontal*math.cos(theta) + z*math.sin(theta)))
    verts = outline + [p + outward*0.045 for p in outline] + [center + outward*radius*0.32]
    faces = [tuple(reversed(range(10)))]
    for i in range(10):
        j = (i+1)%10
        faces.extend([(i,j,10+j,10+i),(10+i,10+j,20)])
    obj = mesh(name, verts, faces)
    obj.data.materials.append(mat)


def crown():
    gold = material('Polished warm gold', (0.95,0.55,0.12), 0.65, 0.23)
    enamel = material('Cobalt enamel', (0.012,0.036,0.39), 0.3, 0.22)
    sapphire = material('Star sapphire', (0.025,0.09,0.8), 0.42, 0.16)
    ring('Gold circlet', [(0.93,0.025),(0.945,0),(0.99,0),(1,0.014),(1,0.043),
                         (0.986,0.055),(0.986,0.122),(1,0.133),(1,0.153),
                         (0.987,0.161),(0.943,0.161),(0.93,0.147)], gold)
    ring('Blue channel', [(0.983,0.045),(0.995,0.05),(0.995,0.127),(0.983,0.135)], enamel)
    star('Central five-point star',0.35,0,1.002,0.27,gold)
    star('Blue star inlay',0.156,0,1.09,0.27,sapphire)
    for a in [-0.7,0.7]:
        star('Companion star',0.15,a,1.005,0.17,gold)


def build(stem, make, view_distance, prepare_export=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    make()
    bpy.ops.object.select_all(action='DESELECT')
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.region_3d.view_rotation = Euler((math.radians(80), 0, 0)).to_quaternion()
            view.region_3d.view_distance = view_distance
            view.shading.color_type = 'VERTEX' if prepare_export else 'MATERIAL'
    folder = OUT / stem
    folder.mkdir(exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(folder / (stem + '.blend')))
    if prepare_export:
        prepare_export()
    path = folder / (stem + '.glb')
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', export_yup=True,
                              export_animations=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    assert any(o.type == 'MESH' for o in bpy.context.scene.objects)


build('moon-moth-wings', wings, 25, join_wings_for_export)
build('floating-star-crown', crown, 3.3)
