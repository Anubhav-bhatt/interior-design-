"""The photographic studio: backdrop, light, camera, materials and shapes.

Everything here is geometry and procedural shading written for this project. No
third-party model, texture, photograph or brand design is used.
"""
import math
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector

WIDTH, HEIGHT = 1440, 1800


def rgb(value):
    """'#d6d0c6' (sRGB) to linear RGBA."""
    value = value.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(value[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def mix(a, b, t):
    """Mix two '#rrggbb' colours in sRGB."""
    ca, cb = a.lstrip("#"), b.lstrip("#")
    return "#" + "".join(
        f"{round(int(ca[i:i+2],16)*(1-t)+int(cb[i:i+2],16)*t):02x}" for i in (0, 2, 4)
    )


# --------------------------------------------------------------------------
# Scene
# --------------------------------------------------------------------------
def reset(seed=1):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(seed)
    np.random.seed(seed)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.max_bounces = 10
    scene.cycles.transmission_bounces = 8
    scene.cycles.sample_clamp_indirect = 6
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 97
    return scene


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_object(name, verts, faces, material=None, smooth=True, uvs=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                layer.data[li].uv = uvs[mesh.loops[li].vertex_index]
    mesh.update()
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    obj = link(bpy.data.objects.new(name, mesh))
    if material is not None:
        obj.data.materials.append(material)
    return obj


def backdrop(color="#d9d2c6", wall_y=2.6, floor=None, radius=1.0, rough=0.85):
    """A seamless sweep: floor running into a wall through a wide curve."""
    material = plaster(color, rough=rough)
    xs = (-14, 14)
    profile = [(-10.0, 0.0), (wall_y - radius, 0.0)]
    for i in range(1, 25):
        a = i / 24 * math.pi / 2
        profile.append((wall_y - radius + radius * math.sin(a), radius - radius * math.cos(a)))
    profile.append((wall_y, 12.0))
    verts, faces = [], []
    for y, z in profile:
        for x in xs:
            verts.append((x, y, z))
    for i in range(len(profile) - 1):
        faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    return mesh_object("backdrop", verts, faces, material)


def wall(color="#d9d2c6", y=0.0):
    return mesh_object(
        "wall", [(-14, y, -8), (14, y, -8), (14, y, 12), (-14, y, 12)], [(0, 1, 2, 3)],
        plaster(color), smooth=False,
    )


def area(location, target, size, power, color="#fff4e6", size_y=None):
    light = bpy.data.lights.new("area", "AREA")
    light.energy, light.size, light.color = power, size, rgb(color)[:3]
    if size_y is not None:
        light.shape, light.size_y = "RECTANGLE", size_y
    obj = link(bpy.data.objects.new("area", light))
    obj.location = location
    obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    return obj


def world(color="#f3ece0", strength=0.4):
    w = bpy.data.worlds.new("world")
    bpy.context.scene.world = w
    w.use_nodes = True
    node = w.node_tree.nodes["Background"]
    node.inputs[0].default_value, node.inputs[1].default_value = rgb(color), strength


def window_light(scale=1.0, power=3.2, azimuth=-52, elevation=33, offset=(0.0, 0.0), panes=(2, 3)):
    """Low sun through a window: soft bars of light across the sweep."""
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle, sun.color = power, math.radians(2.4), rgb("#ffe6c4")[:3]
    obj = link(bpy.data.objects.new("sun", sun))
    az, el = math.radians(azimuth), math.radians(elevation)
    direction = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    obj.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    centre = direction * (7 * scale) + Vector((offset[0], 0, offset[1]))
    right = Vector((math.cos(az), math.sin(az), 0))
    up = right.cross(direction) * -1
    if up.z < 0:
        up = -up
    black = bpy.data.materials.new("gobo")
    black.use_nodes = True
    black.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0, 0, 0, 1)

    def bar(cx, cy, w, h):
        corners = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
        verts = [centre + right * (cx + a) * scale + up * (cy + b) * scale for a, b in corners]
        blocker = mesh_object("gobo", verts, [(0, 1, 2, 3)], black, smooth=False)
        blocker.visible_camera = False
        blocker.visible_diffuse = False
        blocker.visible_glossy = False

    w, h, big, frame = 1.9, 2.9, 14, 0.07
    bar(-(w / 2 + big / 2), 0, big, 40)
    bar(w / 2 + big / 2, 0, big, 40)
    bar(0, h / 2 + big / 2, w, big)
    bar(0, -(h / 2 + big / 2), w, big)
    for i in range(1, panes[0]):
        bar(-w / 2 + w * i / panes[0], 0, frame, h)
    for i in range(1, panes[1]):
        bar(0, -h / 2 + h * i / panes[1], w, frame)


def daylight(target=(0, 0, 0.5), scale=1.0, key=1.0, fill=0.42, tone="#fff1df"):
    """One large window to the left, a little bounce from the right."""
    s = scale
    t = Vector(target)
    area(t + Vector((-2.6, -1.8, 2.3)) * s, t, 2.6 * s, 190 * key * s * s, tone)
    area(t + Vector((2.8, -1.2, 1.4)) * s, t, 2.4 * s, 34 * key * s * s, "#f2f4ff")
    area(t + Vector((0.6, 1.6, 2.8)) * s, t, 1.6 * s, 46 * key * s * s, "#ffffff")
    world(strength=fill)


def bounds(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in objects:
        ev = obj.evaluated_get(depsgraph)
        mesh = ev.to_mesh()
        co = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        co = co.reshape(-1, 3)
        # A few thousand points are enough to frame by.
        for p in co[:: max(1, len(co) // 1500)]:
            points.append(ev.matrix_world @ Vector(p.tolist()))
    return points


def camera(objects, azimuth=-24, elevation=12, lens=85, fill=0.74, shift=(0.0, 0.0), fstop=None, focus=None):
    """Looks at the objects from an angle, from just far enough away to fit them."""
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    points = bounds(objects)
    lo = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    hi = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    centre = (lo + hi) / 2
    cam = bpy.data.cameras.new("cam")
    cam.lens, cam.sensor_width, cam.sensor_fit = lens, 36, "HORIZONTAL"
    obj = link(bpy.data.objects.new("cam", cam))
    az, el = math.radians(azimuth), math.radians(elevation)
    back = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    rotation = (-back).to_track_quat("-Z", "Y")
    inverse = rotation.inverted()
    tan_x = 18 / lens
    tan_y = tan_x * HEIGHT / WIDTH
    distance = 0.1
    for p in points:
        local = inverse @ (p - centre)
        need = max(abs(local.x) / (tan_x * fill), abs(local.y) / (tan_y * fill)) + local.z
        distance = max(distance, need)
    obj.rotation_euler = rotation.to_euler()
    obj.location = centre + back * distance
    cam.shift_x, cam.shift_y = shift
    cam.clip_end = 200
    if fstop is not None:
        cam.dof.use_dof = True
        cam.dof.aperture_fstop = fstop
        cam.dof.focus_distance = distance if focus is None else (obj.location - Vector(focus)).length
    scene.camera = obj
    return obj


def render(path, samples=96, exposure=0.0):
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.view_settings.exposure = exposure
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


# --------------------------------------------------------------------------
# Materials
# --------------------------------------------------------------------------
class Shader:
    """A Principled material with a few procedural helpers."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.nodes, self.links = self.tree.nodes, self.tree.links
        self.bsdf = self.nodes["Principled BSDF"]
        self.coords = self.nodes.new("ShaderNodeTexCoord")

    def set(self, **values):
        for key, value in values.items():
            self.bsdf.inputs[key.replace("_", " ")].default_value = value
        return self

    def scaled(self, scale, source="Object"):
        mapping = self.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = scale if isinstance(scale, tuple) else (scale,) * 3
        self.links.new(self.coords.outputs[source], mapping.inputs["Vector"])
        return mapping.outputs["Vector"]

    def noise(self, scale=5.0, detail=4.0, rough=0.5, distortion=0.0, vector=None):
        node = self.nodes.new("ShaderNodeTexNoise")
        for key, value in (("Scale", scale), ("Detail", detail), ("Roughness", rough), ("Distortion", distortion)):
            node.inputs[key].default_value = value
        self.links.new(vector or self.coords.outputs["Object"], node.inputs["Vector"])
        return node.outputs["Fac"]

    def voronoi(self, scale=50.0, vector=None, feature="F1"):
        node = self.nodes.new("ShaderNodeTexVoronoi")
        node.feature = feature
        node.inputs["Scale"].default_value = scale
        self.links.new(vector or self.coords.outputs["Object"], node.inputs["Vector"])
        return node.outputs["Distance"]

    def wave(self, scale=10.0, axis="X", distortion=0.0, detail=2.0, vector=None, profile="SIN"):
        node = self.nodes.new("ShaderNodeTexWave")
        node.bands_direction, node.wave_profile = axis, profile
        node.inputs["Scale"].default_value = scale
        node.inputs["Distortion"].default_value = distortion
        node.inputs["Detail"].default_value = detail
        self.links.new(vector or self.coords.outputs["Object"], node.inputs["Vector"])
        return node.outputs["Fac"]

    def ramp(self, value, stops):
        node = self.nodes.new("ShaderNodeValToRGB")
        elements = node.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (position, color) in zip(elements, stops):
            element.position, element.color = position, rgb(color) if isinstance(color, str) else (*([color] * 3), 1)
        self.links.new(value, node.inputs["Fac"])
        return node.outputs["Color"]

    def blend(self, factor, a, b, mode="MIX"):
        node = self.nodes.new("ShaderNodeMix")
        node.data_type, node.blend_type = "RGBA", mode
        if isinstance(factor, (int, float)):
            node.inputs[0].default_value = factor
        else:
            self.links.new(factor, node.inputs[0])
        for index, item in ((6, a), (7, b)):
            if isinstance(item, str):
                node.inputs[index].default_value = rgb(item)
            else:
                self.links.new(item, node.inputs[index])
        return node.outputs[2]

    def math(self, op, a, b):
        node = self.nodes.new("ShaderNodeMath")
        node.operation = op
        for index, item in enumerate((a, b)):
            if isinstance(item, (int, float)):
                node.inputs[index].default_value = item
            else:
                self.links.new(item, node.inputs[index])
        return node.outputs[0]

    def color(self, output):
        self.links.new(output, self.bsdf.inputs["Base Color"])
        return self

    def roughness(self, output):
        self.links.new(output, self.bsdf.inputs["Roughness"])
        return self

    def bump(self, height, strength=0.3, distance=0.005):
        node = self.nodes.new("ShaderNodeBump")
        node.inputs["Strength"].default_value = strength
        node.inputs["Distance"].default_value = distance
        self.links.new(height, node.inputs["Height"])
        previous = self.bsdf.inputs["Normal"]
        if previous.is_linked:
            self.links.new(previous.links[0].from_socket, node.inputs["Normal"])
        self.links.new(node.outputs["Normal"], self.bsdf.inputs["Normal"])
        return self

    def image(self, picture, source="UV"):
        node = self.nodes.new("ShaderNodeTexImage")
        node.image = picture
        node.extension = "EXTEND"
        self.links.new(self.coords.outputs[source], node.inputs["Vector"])
        return node.outputs["Color"]


def plaster(color="#d9d2c6", rough=0.85):
    s = Shader("plaster").set(Roughness=rough)
    tone = s.noise(1.1, 5, 0.6)
    s.color(s.ramp(tone, [(0.3, mix(color, "#000000", 0.035)), (0.7, mix(color, "#ffffff", 0.045))]))
    s.bump(s.noise(9, 8, 0.65), 0.12, 0.02)
    return s.material


def fabric(color, scale=1.0, weave=True, sheen=0.35, slub=0.5):
    """A plain woven cloth with uneven threads."""
    s = Shader("fabric").set(Roughness=0.92)
    s.bsdf.inputs["Sheen Weight"].default_value = sheen
    s.bsdf.inputs["Sheen Roughness"].default_value = 0.5
    thread = s.noise(70 * scale, 3, 0.6, vector=s.scaled((1, 1, 5)))
    cross = s.noise(70 * scale, 3, 0.6, vector=s.scaled((5, 5, 1)))
    both = s.math("ADD", thread, cross)
    s.color(s.ramp(s.math("MULTIPLY", both, 0.5), [
        (0.36, mix(color, "#000000", 0.16 * slub + 0.04)), (0.62, mix(color, "#ffffff", 0.12 * slub))]))
    if weave:
        s.bump(s.wave(190 * scale, "Z", 1.4), 0.22, 0.0012)
        s.bump(s.wave(190 * scale, "X", 1.4), 0.22, 0.0012)
    s.bump(both, 0.25, 0.002)
    return s.material


def boucle(color, scale=1.0):
    """Looped, nubbly upholstery."""
    s = Shader("boucle").set(Roughness=0.95)
    s.bsdf.inputs["Sheen Weight"].default_value = 0.5
    s.bsdf.inputs["Sheen Roughness"].default_value = 0.6
    warped = s.scaled(1.0)
    loops = s.voronoi(62 * scale, warped)
    fine = s.voronoi(135 * scale, warped)
    height = s.math("ADD", loops, s.math("MULTIPLY", fine, 0.6))
    s.color(s.ramp(height, [(0.1, mix(color, "#ffffff", 0.16)), (0.5, color), (0.95, mix(color, "#000000", 0.22))]))
    s.bump(s.math("MULTIPLY", height, -1.0), 0.75, 0.011)
    return s.material


def wood(color="#b98d5e", dark=None, axis="X", scale=1.0, rough=0.5):
    dark = dark or mix(color, "#2b1608", 0.38)
    s = Shader("wood").set(Roughness=rough)
    stretch = {"X": (0.6, 7, 7), "Y": (7, 0.6, 7), "Z": (7, 7, 0.6)}[axis]
    vector = s.scaled(tuple(v * scale for v in stretch))
    rings = s.noise(1.6, 6, 0.62, 1.6, vector=vector)
    pores = s.noise(26, 3, 0.7, vector=vector)
    base = s.ramp(rings, [(0.28, dark), (0.5, color), (0.74, mix(color, "#fff0d8", 0.18))])
    s.color(s.blend(0.35, base, s.ramp(pores, [(0.4, mix(color, "#1c0d04", 0.45)), (0.6, mix(color, "#ffffff", 0.05))]), "MULTIPLY"))
    s.bump(pores, 0.12, 0.002)
    s.bsdf.inputs["Coat Weight"].default_value = 0.06
    return s.material


def travertine(color="#d8c8ae"):
    s = Shader("travertine").set(Roughness=0.42)
    layers = s.noise(2.4, 8, 0.62, 0.9, vector=s.scaled((1.0, 1.0, 6.5)))
    grain = s.noise(26, 6, 0.65)
    base = s.ramp(layers, [(0.26, mix(color, "#6f5536", 0.5)), (0.44, mix(color, "#a2835a", 0.25)), (0.56, color), (0.76, mix(color, "#fffaf0", 0.42))])
    pits = s.noise(17, 5, 0.72, 0.4, vector=s.scaled((1.4, 1.4, 5)))
    hole = s.ramp(pits, [(0.335, 0.0), (0.38, 1.0)])
    s.color(s.blend(hole, mix(color, "#4c3a24", 0.62), s.blend(0.2, base, s.ramp(grain, [(0.4, "#b59b78"), (0.65, "#fff8ea")]), "SOFT_LIGHT")))
    s.bump(hole, 0.6, 0.006)
    return s.material


def stone(color="#8b8780", vein=None, rough=0.4):
    vein = vein or mix(color, "#ffffff", 0.5)
    s = Shader("stone").set(Roughness=rough)
    cloud = s.noise(2.2, 8, 0.62, 1.3)
    streak = s.noise(1.3, 10, 0.6, 3.4)
    base = s.ramp(cloud, [(0.3, mix(color, "#000000", 0.22)), (0.7, mix(color, "#ffffff", 0.1))])
    s.color(s.blend(s.ramp(streak, [(0.485, 0.0), (0.5, 0.75), (0.515, 0.0)]), base, vein))
    return s.material


def ceramic(color, rough=0.55, speckle=0.0, coat=0.0):
    s = Shader("ceramic").set(Roughness=rough)
    s.bsdf.inputs["Coat Weight"].default_value = coat
    s.bsdf.inputs["Coat Roughness"].default_value = 0.12
    tone = s.ramp(s.noise(5, 5, 0.6), [(0.3, mix(color, "#000000", 0.07)), (0.7, mix(color, "#ffffff", 0.06))])
    if speckle > 0:
        dots = s.ramp(s.voronoi(85), [(0.0, 1.0), (0.13, 1.0), (0.19, 0.0)])
        gate = s.ramp(s.noise(40, 2), [(0.52, 0.0), (0.56, 1.0)])
        tone = s.blend(s.math("MULTIPLY", s.math("MULTIPLY", dots, gate), speckle), tone, mix(color, "#2a1a10", 0.72))
    s.color(tone)
    s.bump(s.noise(14, 6, 0.6, vector=s.scaled((1, 1, 2.4))), 0.14, 0.006)
    return s.material


def metal(color="#b08d57", rough=0.3, brushed=False):
    s = Shader("metal").set(Roughness=rough, Metallic=1.0)
    s.bsdf.inputs["Base Color"].default_value = rgb(color)
    if brushed:
        s.bump(s.noise(60, 2, 0.5, vector=s.scaled((1, 1, 30))), 0.08, 0.001)
    return s.material


def paint(color, rough=0.5):
    s = Shader("paint").set(Roughness=rough)
    s.bsdf.inputs["Base Color"].default_value = rgb(color)
    s.bump(s.noise(160, 2), 0.04, 0.001)
    return s.material


def glass(color="#f7f3ea", rough=0.04):
    s = Shader("glass").set(Roughness=rough, IOR=1.45)
    s.bsdf.inputs["Base Color"].default_value = rgb(color)
    s.bsdf.inputs["Transmission Weight"].default_value = 1.0
    return s.material


def mirror():
    s = Shader("mirror").set(Roughness=0.015, Metallic=1.0)
    s.bsdf.inputs["Base Color"].default_value = rgb("#e8e6e1")
    return s.material


def shade(color="#efe4cf", glow="#ffd9a0", strength=1.6, weave=True):
    """A lit fabric or paper shade: diffuse, and glowing from within."""
    s = Shader("shade").set(Roughness=0.9)
    tone = s.noise(90, 3, 0.6, vector=s.scaled((1, 1, 6)))
    s.color(s.ramp(tone, [(0.35, mix(color, "#000000", 0.1)), (0.65, color)]))
    s.bsdf.inputs["Emission Color"].default_value = rgb(glow)
    s.bsdf.inputs["Emission Strength"].default_value = strength
    if weave:
        s.bump(tone, 0.15, 0.002)
    return s.material


def emitter(color="#ffe2b0", strength=8.0):
    s = Shader("emitter")
    s.bsdf.inputs["Emission Color"].default_value = rgb(color)
    s.bsdf.inputs["Emission Strength"].default_value = strength
    return s.material


# --------------------------------------------------------------------------
# Shapes
# --------------------------------------------------------------------------
def modifier(obj, kind, **values):
    m = obj.modifiers.new(kind.lower(), kind)
    for key, value in values.items():
        setattr(m, key, value)
    return m


def subdivide(obj, levels=2):
    modifier(obj, "SUBSURF", levels=levels, render_levels=levels)
    return obj


def box(size, at=(0, 0, 0), material=None, bevel=0.01, segments=4, rotation=(0, 0, 0)):
    x, y, z = (v / 2 for v in size)
    verts = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    obj = mesh_object("box", verts, faces, material)
    obj.location, obj.rotation_euler = at, rotation
    if bevel > 0:
        modifier(obj, "BEVEL", width=bevel, segments=segments, limit_method="NONE")
    modifier(obj, "WEIGHTED_NORMAL", keep_sharp=False)
    return obj


def soft_box(size, at=(0, 0, 0), material=None, roundness=3.2, bulge=0.06, resolution=40, rotation=(0, 0, 0)):
    """An upholstered block: a superellipsoid with slightly swollen faces."""
    n = resolution
    verts, faces = [], []
    e = 2.0 / roundness
    half = [v / 2 for v in size]

    def power(value, exponent):
        return math.copysign(abs(value) ** exponent, value)

    for i in range(n + 1):
        phi = -math.pi / 2 + math.pi * i / n
        for j in range(2 * n):
            theta = 2 * math.pi * j / (2 * n)
            x = power(math.cos(phi), e) * power(math.cos(theta), e)
            y = power(math.cos(phi), e) * power(math.sin(theta), e)
            z = power(math.sin(phi), e)
            swell = 1 + bulge * (1 - min(1.0, abs(x) ** 2)) * (1 - min(1.0, abs(y) ** 2))
            verts.append((x * half[0], y * half[1], z * half[2] * swell))
    for i in range(n):
        for j in range(2 * n):
            a, b = i * 2 * n + j, i * 2 * n + (j + 1) % (2 * n)
            faces.append((a, b, b + 2 * n, a + 2 * n))
    obj = mesh_object("soft", verts, faces, material)
    obj.location, obj.rotation_euler = at, rotation
    return obj


def lathe(profile, at=(0, 0, 0), material=None, steps=128, smooth_profile=True, wobble=0.0, close=False):
    """Revolves (radius, height) points; the points are splined when smooth_profile is set."""
    pts = spline(profile, 14) if smooth_profile else list(profile)
    verts, faces = [], []
    for r, z in pts:
        for j in range(steps):
            a = 2 * math.pi * j / steps
            rr = r * (1 + wobble * math.sin(3 * a + z * 9) * 0.5 + wobble * math.sin(5 * a - z * 14) * 0.3)
            verts.append((rr * math.cos(a), rr * math.sin(a), z))
    for i in range(len(pts) - 1):
        for j in range(steps):
            a, b = i * steps + j, i * steps + (j + 1) % steps
            faces.append((a, b, b + steps, a + steps))
    if close:
        faces.append(tuple(range(steps - 1, -1, -1)))
        base = (len(pts) - 1) * steps
        faces.append(tuple(base + j for j in range(steps)))
    obj = mesh_object("lathe", verts, faces, material)
    obj.location = at
    if not smooth_profile:
        modifier(obj, "EDGE_SPLIT", split_angle=math.radians(32))
    return obj


def spline(points, steps=12):
    """Catmull-Rom through 2D or 3D points."""
    pts = [np.array(p, float) for p in points]
    pts = [2 * pts[0] - pts[1], *pts, 2 * pts[-1] - pts[-2]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1 : i + 3]
        for k in range(steps):
            t = k / steps
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t**2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t**3))
    out.append(pts[-2])
    return [tuple(p) for p in out]


def cylinder(radius, height, at=(0, 0, 0), material=None, bevel=0.004, top=None, steps=96, rotation=(0, 0, 0)):
    """A solid cylinder (or cone, with `top`) standing on `at`."""
    top = radius if top is None else top
    b = min(bevel, height / 2.1, max(radius, top) / 2)
    ring = []
    for k in range(6):
        a = k / 5 * math.pi / 2
        ring.append((radius - b + b * math.sin(a), b - b * math.cos(a)))
    for k in range(6):
        a = k / 5 * math.pi / 2
        ring.append((top - b + b * math.cos(a), height - b + b * math.sin(a)))
    profile = [(0.0005, 0), *ring, (0.0005, height)]
    obj = lathe(profile, at, material, steps, smooth_profile=False)
    obj.rotation_euler = rotation
    return obj


def tube(points, radius, material=None, smooth=True, cyclic=False, resolution=10):
    """A round bar along a path."""
    pts = spline(points, 12) if smooth and len(points) > 2 else points
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = "3D", radius, resolution, True
    line = curve.splines.new("POLY")
    line.points.add(len(pts) - 1)
    for point, p in zip(line.points, pts):
        point.co = (*p, 1)
    line.use_cyclic_u = cyclic
    line.use_smooth = True
    obj = link(bpy.data.objects.new("tube", curve))
    if material is not None:
        curve.materials.append(material)
    return obj


def sphere(radius, at=(0, 0, 0), material=None, squash=1.0, steps=96):
    profile = [(max(0.0005, radius * math.cos(a)), radius * squash * math.sin(a))
               for a in [-math.pi / 2 + math.pi * i / steps for i in range(steps + 1)]]
    return lathe(profile, at, material, steps, smooth_profile=False) if False else _sphere(profile, at, material, steps)


def _sphere(profile, at, material, steps):
    verts, faces = [], []
    for r, z in profile:
        for j in range(steps):
            a = 2 * math.pi * j / steps
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(len(profile) - 1):
        for j in range(steps):
            a, b = i * steps + j, i * steps + (j + 1) % steps
            faces.append((a, b, b + steps, a + steps))
    obj = mesh_object("sphere", verts, faces, material)
    obj.location = at
    return obj


def pillow(width, depth, height, at=(0, 0, 0), material=None, rotation=(0, 0, 0), n=72, pinch=0.07, seed=1, piping=None):
    """A filled cushion: corners drawn out to points, sides pulled in, a few soft creases."""
    rng = np.random.default_rng(seed)
    phases = rng.uniform(0, 6.28, 6)
    verts, faces, top, uvs = [], [], {}, []
    edge = []
    for side in (1, -1):
        for i in range(n + 1):
            for j in range(n + 1):
                u, v = -1 + 2 * i / n, -1 + 2 * j / n
                on_edge = i in (0, n) or j in (0, n)
                if side == -1 and on_edge:
                    top[(side, i, j)] = top[(1, i, j)]
                    continue
                px = u * (1 - pinch * (1 - v * v) ** 1.2 * abs(u) ** 3)
                py = v * (1 - pinch * (1 - u * u) ** 1.2 * abs(v) ** 3)
                profile = max(0.0, (1 - u**4) * (1 - v**4)) ** 0.42
                crease = (0.018 * math.sin(5 * u + phases[0]) * math.sin(4 * v + phases[1])
                          + 0.012 * math.sin(9 * u * v + phases[2])
                          + 0.02 * math.exp(-((abs(u) - 0.86) ** 2 + (abs(v) - 0.86) ** 2) * 22) * math.sin(16 * (u - v) + phases[3]))
                z = side * height / 2 * profile * (1 + crease * 2.2)
                top[(side, i, j)] = len(verts)
                verts.append((px * width / 2, py * depth / 2, z))
                uvs.append(((u + 1) / 2, (v + 1) / 2))
    for side in (1, -1):
        for i in range(n):
            for j in range(n):
                quad = [top[(side, i, j)], top[(side, i + 1, j)], top[(side, i + 1, j + 1)], top[(side, i, j + 1)]]
                faces.append(quad if side == 1 else quad[::-1])
    obj = mesh_object("pillow", verts, faces, material, uvs=uvs)
    subdivide(obj, 1)
    obj.location, obj.rotation_euler = at, rotation
    if piping is not None:
        border = [(i, 0) for i in range(n)] + [(n, j) for j in range(n)] + [(i, n) for i in range(n, 0, -1)] + [(0, j) for j in range(n, 0, -1)]
        cord = tube([verts[top[(1, i, j)]] for i, j in border], 0.0045, piping, smooth=False, cyclic=True)
        cord.parent = obj
    return obj


def group(objects, at=(0, 0, 0), rotation=(0, 0, 0), scale=1.0):
    empty = link(bpy.data.objects.new("group", None))
    for obj in objects:
        if obj.parent is None:
            obj.parent = empty
    empty.location, empty.rotation_euler, empty.scale = at, rotation, (scale,) * 3
    return objects


def load_image(array, name="picture"):
    """A float array (height, width, 3), sRGB 0-1, as a Blender image."""
    h, w, _ = array.shape
    picture = bpy.data.images.new(name, w, h, alpha=False)
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = array[::-1]
    picture.pixels.foreach_set(rgba.ravel())
    picture.update()
    picture.pack()
    return picture
