"""The demonstration pieces: 48 original shapes, each drawn here from simple geometry."""
import math

import numpy as np

import textures as tx
from kit import *

PIECES = {}


def piece(slug, colours, scene="day", **shot):
    """Registers a piece. `colours` maps a short key to its sRGB value (or a palette)."""

    def register(build):
        PIECES[slug] = {"build": build, "colours": colours, "scene": scene, "shot": shot}
        return build

    return register


def extrude(profile, depth, material, at=(0, 0, 0), bevel=0.01, rotation=(0, 0, 0)):
    """A flat outline in x-z, given thickness along y."""
    n, d = len(profile), depth / 2
    verts = [(x, -d, z) for x, z in profile] + [(x, d, z) for x, z in profile]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    obj = mesh_object("extrude", verts, faces, material, smooth=False)
    obj.location, obj.rotation_euler = at, rotation
    if bevel:
        modifier(obj, "BEVEL", width=bevel, segments=3, limit_method="ANGLE", angle_limit=math.radians(38))
    return obj


def ring_wall(radius, height_at, thick, material, sweep=200, squash=0.92, base=0.16, lean=0.06, n=72, m=28, channels=0):
    """An upholstered wall curving round a seat: the back and arms of a chair in one piece."""
    verts, faces = [], []
    for i in range(n + 1):
        t = i / n
        a = math.radians(sweep * (t - 0.5))
        hh = (height_at(abs(2 * t - 1)) - base) / 2
        puff = 1 + (0.34 * abs(math.sin(math.pi * channels * t)) - 0.12 if channels else 0)
        for k in range(m):
            b = 2 * math.pi * k / m
            cx = math.copysign(abs(math.cos(b)) ** 0.62, math.cos(b))
            cz = math.copysign(abs(math.sin(b)) ** 0.62, math.sin(b))
            r = radius + cx * thick * puff + lean * (cz + 0.6)
            verts.append((r * math.sin(a), r * math.cos(a) * squash - 0.02, base + hh + cz * hh))
    for i in range(n):
        for k in range(m):
            a, b = i * m + k, i * m + (k + 1) % m
            faces.append((a, b, b + m, a + m))
    # Rounded ends.
    for i, flip in ((0, True), (n, False)):
        ringv = [verts[i * m + k] for k in range(m)]
        c = np.mean(ringv, axis=0)
        nxt = np.mean([verts[(1 if i == 0 else n - 1) * m + k] for k in range(m)], axis=0)
        out = (c - nxt) / np.linalg.norm(c - nxt)
        prev = [i * m + k for k in range(m)]
        for s in range(1, 6):
            ang = s / 6 * math.pi / 2
            ids = []
            for k in range(m):
                p = np.array(ringv[k])
                q = c + (p - c) * math.cos(ang) + out * thick * 0.85 * math.sin(ang)
                ids.append(len(verts))
                verts.append(tuple(q))
            for k in range(m):
                quad = (prev[k], prev[(k + 1) % m], ids[(k + 1) % m], ids[k])
                faces.append(quad[::-1] if flip else quad)
            prev = ids
        tip = len(verts)
        verts.append(tuple(c + out * thick * 0.88))
        for k in range(m):
            tri = (prev[k], prev[(k + 1) % m], tip)
            faces.append(tri[::-1] if flip else tri)
    return subdivide(mesh_object("wall", verts, faces, material), 1)


def leg(top, bottom, r_top, r_bottom, material):
    """A tapered round leg between two points."""
    a, b = np.array(bottom, float), np.array(top, float)
    axis = b - a
    length = np.linalg.norm(axis)
    obj = cylinder(r_bottom, length, (0, 0, 0), material, 0.003, top=r_top, steps=40)
    obj.rotation_euler = Vector(axis).to_track_quat("Z", "Y").to_euler()
    obj.location = tuple(a)
    return obj


# ==========================================================================
# Furniture
# ==========================================================================
UPHOLSTERY = {"oat": "#dccfb9", "moss": "#585d41", "clay": "#93563a"}


@piece("demo-ovale-lounge-chair", UPHOLSTERY, az=-28, el=11, fill=0.78, detail=((0.3, -0.36, 0.42), 1.15, -42, 20))
def _(c):
    m = boucle(c)
    return [
        soft_box((0.84, 0.78, 0.3), (0, -0.05, 0.29), m, 3.4, 0.1),
        ring_wall(0.46, lambda t: 0.74 - 0.2 * t**2.2, 0.092, m),
        cylinder(0.32, 0.12, (0, 0, 0), wood("#6d4a2e", axis="Z"), 0.012),
    ]


@piece("demo-marl-sofa", {"oat": "#d8cdb9", "slate": "#6c706f"}, az=-22, el=9, fill=0.9, detail=((-0.72, -0.35, 0.5), 1.3, -34, 18))
def _(c):
    m = fabric(c, 0.8)
    parts = [box((2.24, 0.82, 0.06), (0, 0, 0.1), wood("#4d3524"), 0.02)]
    parts += [soft_box((2.36, 0.94, 0.24), (0, 0, 0.23), m, 5, 0.03)]
    for x in (-0.66, 0.0, 0.66):
        parts.append(soft_box((0.68, 0.72, 0.2), (x, -0.09, 0.42), m, 4.4, 0.16))
        parts.append(soft_box((0.69, 0.24, 0.44), (x, 0.27, 0.66), m, 3.6, 0.16, rotation=(-0.16, 0, 0)))
    for x in (-1.09, 1.09):
        parts.append(soft_box((0.26, 0.92, 0.5), (x, 0, 0.4), m, 4.0, 0.06))
    parts.append(soft_box((2.36, 0.2, 0.66), (0, 0.41, 0.46), m, 4.2, 0.03))
    parts.append(pillow(0.5, 0.5, 0.17, (-0.74, 0.1, 0.72), fabric(mix(c, "#ffffff", 0.28)), (1.2, 0.0, 0.25), seed=4))
    for x in (-1.0, 1.0):
        for y in (-0.32, 0.32):
            parts.append(cylinder(0.025, 0.09, (x, y, 0), wood("#4d3524"), 0.004))
    return parts


@piece("demo-plinth-coffee-table", {"travertine-tone": "#d8c8ae", "graphite-tone": "#6b6761"}, az=-24, el=20, fill=0.82, detail=((-0.2, -0.36, 0.34), 0.95, -30, 24))
def _(c):
    m = travertine(c)
    top = cylinder(0.52, 0.085, (0, 0, 0.27), m, 0.02, steps=160)
    parts = [top]
    for k in range(3):
        a = math.radians(90 + 120 * k)
        parts.append(cylinder(0.15, 0.27, (0.29 * math.cos(a), 0.29 * math.sin(a), 0), m, 0.012))
    return parts


@piece("demo-halo-side-table", {"bone": "#cfc5b3", "ink": "#2b2c2b", "terracotta": "#83503a"}, az=-18, el=13, fill=0.66, detail=((0.0, -0.1, 0.46), 0.75, -24, 30))
def _(c):
    m = ceramic(c, 0.62)
    return [lathe([(0.0005, 0), (0.17, 0), (0.185, 0.012), (0.165, 0.1), (0.105, 0.22), (0.098, 0.3), (0.14, 0.4), (0.212, 0.455), (0.225, 0.472), (0.222, 0.488), (0.205, 0.496), (0.1, 0.49), (0.0005, 0.488)], material=m)]


@piece("demo-span-console", {"oak-tone": "#bf9565", "walnut-tone": "#6a4630"}, az=-20, el=8, fill=0.86, detail=((-0.5, -0.1, 0.62), 1.0, -36, 14))
def _(c):
    m = wood(c, axis="X")
    w, h, t = 1.5, 0.78, 0.06
    outline = [(-w / 2, 0), (-w / 2, h), (w / 2, h), (w / 2, 0), (w / 2 - 0.2, 0)]
    r = w / 2 - 0.2
    for i in range(0, 41):
        a = math.pi * i / 40
        outline.append((r * math.cos(a), 0 + (h - t - 0.02) * math.sin(a) ** 0.8))
    outline.append((-w / 2 + 0.2, 0))
    body = extrude(outline, 0.36, m, bevel=0.012)
    top = box((1.56, 0.4, 0.035), (0, 0, h + 0.017), m, 0.012)
    v = lathe([(0.0005, 0), (0.06, 0), (0.1, 0.05), (0.105, 0.12), (0.06, 0.19), (0.04, 0.21), (0.05, 0.24), (0.04, 0.236), (0.03, 0.21)], (-0.42, 0, h + 0.035), ceramic("#e6dfd0", 0.6))
    return [body, top, v]


@piece("demo-arc-dining-chair", {"oak-tone": "#bd9363", "black": "#26241f"}, az=-32, el=12, fill=0.76, detail=((0.05, 0.12, 0.72), 0.85, -38, 12))
def _(c):
    m = wood(c, axis="Z", rough=0.55) if c != "#26241f" else paint(c, 0.45)
    seat = soft_box((0.5, 0.47, 0.085), (0, 0, 0.455), fabric("#d9cfbb", 1.2), 2.9, 0.18)
    parts = [seat, soft_box((0.49, 0.46, 0.035), (0, 0, 0.415), m, 3.0, 0.0)]
    for x, y, tx_, ty in ((-0.2, -0.18, -0.17, -0.15), (0.2, -0.18, 0.17, -0.15)):
        parts.append(leg((tx_, ty, 0.42), (x, y, 0), 0.02, 0.013, m))
    for s in (-1, 1):
        parts.append(tube([(s * 0.21, 0.23, 0.006), (s * 0.205, 0.19, 0.3), (s * 0.215, 0.18, 0.5), (s * 0.235, 0.2, 0.72)], 0.0165, m))
    arc = [(0.27 * math.sin(a), 0.0 + 0.24 * math.cos(a), 0.715 + 0.03 * math.cos(a)) for a in [math.radians(-104 + 208 * i / 24) for i in range(25)]]
    verts, faces, n = [], [], len(arc)
    for i, (x, y, z) in enumerate(arc):
        t = abs(2 * i / (n - 1) - 1)
        hh, th = 0.062 * (1 - 0.55 * t**3), 0.013
        nrm = np.array([x, y, 0]) / max(1e-6, math.hypot(x, y))
        for k in range(12):
            b = 2 * math.pi * k / 12
            verts.append((x + nrm[0] * th * math.cos(b), y + nrm[1] * th * math.cos(b), z + hh * math.sin(b)))
    for i in range(n - 1):
        for k in range(12):
            a, b = i * 12 + k, i * 12 + (k + 1) % 12
            faces.append((a, b, b + 12, a + 12))
    faces += [tuple(range(11, -1, -1)), tuple((n - 1) * 12 + k for k in range(12))]
    parts.append(subdivide(mesh_object("rail", verts, faces, m), 2))
    return parts


@piece("demo-channel-armchair", {"terracotta": "#7b432f", "ivory": "#ddd2be", "forest": "#333f31"}, az=-26, el=12, fill=0.76, detail=((0.28, -0.1, 0.55), 1.05, -40, 18))
def _(c):
    m = fabric(c, 1.0, weave=False, sheen=0.9, slub=0.3)
    return [
        ring_wall(0.4, lambda t: 0.78 - 0.1 * t**2, 0.085, m, sweep=236, base=0.06, lean=0.03, n=220, channels=13, squash=0.96),
        soft_box((0.66, 0.68, 0.22), (0, -0.07, 0.36), m, 3.4, 0.16),
        cylinder(0.36, 0.3, (0, -0.02, 0.02), m, 0.04),
    ]


@piece("demo-slab-dining-table", {"oak-tone": "#c09a6c", "walnut-tone": "#684532"}, az=-26, el=13, fill=0.9, detail=((-0.75, -0.3, 0.66), 1.3, -40, 16))
def _(c):
    m, v = wood(c, axis="X"), wood(c, axis="Z")
    half, r = 0.64, 0.48
    outline = [(half + r * math.sin(a), r * math.cos(a)) for a in [math.pi * i / 32 for i in range(33)]]
    outline += [(-half - r * math.sin(a), -r * math.cos(a)) for a in [math.pi * i / 32 for i in range(33)]]
    top = extrude(outline, 0.05, m, (0, 0, 0.725), 0.016, (math.pi / 2, 0, 0))
    parts = [top]
    for x in (-0.62, 0.62):
        parts.append(cylinder(0.2, 0.7, (x, 0, 0), v, 0.01))
        for k in range(34):
            a = 2 * math.pi * k / 34
            parts.append(cylinder(0.019, 0.69, (x + 0.2 * math.cos(a), 0.2 * math.sin(a), 0.003), v, 0.004, steps=16))
    return parts


@piece("demo-rolled-bench", {"oat": "#ddd2be", "forest": "#4a5546"}, az=-24, el=12, fill=0.88, detail=((-0.5, -0.15, 0.42), 0.95, -34, 18))
def _(c):
    m = boucle(c, 1.1)
    w = wood("#5c3f29", axis="X")
    parts = [soft_box((1.34, 0.44, 0.17), (0, 0, 0.4), m, 5.2, 0.06)]
    for x in (-0.64, 0.64):
        parts.append(soft_box((0.21, 0.5, 0.21), (x, 0, 0.5), m, 2.3, 0.0))
    for x in (-0.5, 0.5):
        parts.append(box((0.09, 0.4, 0.32), (x, 0, 0.16), w, 0.014))
    return parts


@piece("demo-carved-stool", {"smoked-oak-tone": "#6b4a31"}, az=-20, el=13, fill=0.62, detail=((0, -0.12, 0.36), 0.7, -26, 26))
def _(c):
    m = wood(c, axis="Z", scale=0.8, rough=0.6)
    obj = lathe([(0.0005, 0), (0.16, 0), (0.172, 0.02), (0.168, 0.07), (0.1, 0.15), (0.085, 0.21), (0.1, 0.27), (0.162, 0.34), (0.178, 0.4), (0.172, 0.43), (0.12, 0.425), (0.0005, 0.405)], material=m, wobble=0.035)
    s = m.node_tree
    return [obj]


# ==========================================================================
# Lighting
# ==========================================================================
def bulb(at, power=6.0, color="#ffd7a1", radius=0.03):
    light = bpy.data.lights.new("bulb", "POINT")
    light.energy, light.color, light.shadow_soft_size = power, rgb(color)[:3], radius
    obj = link(bpy.data.objects.new("bulb", light))
    obj.location = at
    return obj


def cord(x, y, z, material=None):
    return tube([(x, y, z), (x, y, z + 2.4)], 0.0028, material or paint("#2a2926", 0.6), smooth=False)


@piece("demo-moon-pendant", {"warm-white": "#f4ecdc"}, scene="dusk", az=-8, el=-3, fill=0.6, shift=(0, -0.1), hang=1.3, detail=((0, -0.3, 1.5), 1.0, -18, -2))
def _(c):
    m = shade(c, "#ffdba8", 2.1)
    n = 300
    pts = []
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * i / n
        r = 0.3 * math.cos(a)
        pts.append((max(0.02, r * (1 + 0.012 * abs(math.sin(a * 21)))), 1.5 + 0.27 * math.sin(a)))
    ball = lathe(pts, material=m, smooth_profile=False)
    ball.modifiers.clear()
    bulb((0, 0, 1.5), 22)
    cord(0, 0, 1.76)
    return [ball]


@piece("demo-dome-pendant", {"chalk": "#e9e2d5", "olive": "#5c6150", "black": "#232322"}, scene="dusk", az=-12, el=-7, fill=0.6, shift=(0, -0.1), hang=1.3, detail=((0.08, -0.15, 1.5), 0.8, -22, -10))
def _(c):
    outer = lathe([(0.02, 1.62), (0.05, 1.62), (0.14, 1.595), (0.215, 1.53), (0.252, 1.44), (0.262, 1.4), (0.258, 1.4), (0.247, 1.44), (0.21, 1.524), (0.137, 1.588), (0.05, 1.612), (0.02, 1.612)], material=paint(c, 0.5))
    brass = metal("#b08d57", 0.32)
    parts = [outer, cylinder(0.024, 0.07, (0, 0, 1.612), brass, 0.004)]
    sphere(0.05, (0, 0, 1.46), emitter("#ffe0b0", 11))
    bulb((0, 0, 1.42), 9, radius=0.05)
    cord(0, 0, 1.68)
    return parts


@piece("demo-tall-shade-floor-lamp", {"black": "#252422", "brass-tone": "#a98750"}, scene="dusk", az=-16, el=5, fill=0.78, detail=((0, 0, 1.38), 1.15, -20, 4))
def _(c):
    m = metal(c, 0.34) if c == "#a98750" else paint(c, 0.45)
    s = lathe([(0.15, 1.6), (0.235, 1.3)], material=shade("#eee2cb", "#ffd9a3", 0.75), smooth_profile=False)
    modifier(s, "SOLIDIFY", thickness=0.003)
    bulb((0, 0, 1.45), 14)
    return [s, cylinder(0.011, 1.5, (0, 0, 0.02), m, 0.002, steps=32), cylinder(0.145, 0.022, (0, 0, 0), m, 0.006), cylinder(0.02, 0.06, (0, 0, 1.4), m, 0.004)]


@piece("demo-arc-floor-lamp", {"brass-tone": "#a98750", "black": "#252422"}, scene="dusk", az=-20, el=6, fill=0.8, detail=((0.62, 0, 1.6), 1.0, -18, 2))
def _(c):
    m = metal(c, 0.3) if c == "#a98750" else paint(c, 0.4)
    arc = [(-0.55, 0, 0.03), (-0.56, 0, 0.8), (-0.4, 0, 1.45), (0.0, 0, 1.85), (0.4, 0, 1.88), (0.62, 0, 1.72)]
    globe = sphere(0.125, (0.63, 0, 1.56), shade("#fff6e6", "#ffe2b5", 2.4, weave=False))
    bulb((0.63, 0, 1.56), 12, radius=0.12)
    return [tube(arc, 0.011, m), cylinder(0.2, 0.055, (-0.55, 0, 0), stone("#e2ddd2", "#b9b2a6"), 0.01), globe, cylinder(0.03, 0.035, (0.62, 0, 1.68), m, 0.004)]


@piece("demo-mushroom-table-lamp", {"opal": "#f6efe2", "amber": "#c9803c", "terracotta": "#9c5a42"}, scene="dusk", az=-10, el=8, fill=0.66, detail=((0, -0.1, 0.36), 0.72, -16, 12))
def _(c):
    glow = {"#f6efe2": ("#ffe6bf", 1.5), "#c9803c": ("#ff9a3c", 1.1), "#9c5a42": ("#ff7a45", 0.5)}[c]
    cap = lathe([(0.0005, 0.46), (0.06, 0.457), (0.135, 0.432), (0.182, 0.385), (0.196, 0.33), (0.188, 0.305), (0.17, 0.3), (0.1, 0.305), (0.05, 0.31)], material=shade(c, glow[0], glow[1], weave=False))
    stem = lathe([(0.0005, 0), (0.1, 0), (0.108, 0.008), (0.09, 0.03), (0.05, 0.075), (0.04, 0.16), (0.04, 0.25), (0.052, 0.31)], material=shade(c, glow[0], glow[1] * 0.35, weave=False))
    bulb((0, 0, 0.24), 1.2, radius=0.08)
    return [cap, stem]


@piece("demo-column-table-lamp", {"chalk": "#e3dccd", "ink": "#2e2f2e"}, scene="dusk", az=-14, el=6, fill=0.74, detail=((0, -0.05, 0.3), 0.75, -22, 10))
def _(c):
    body = lathe([(0.0005, 0), (0.085, 0), (0.095, 0.01), (0.108, 0.07), (0.112, 0.16), (0.1, 0.25), (0.07, 0.31), (0.035, 0.335), (0.02, 0.35), (0.0005, 0.35)], material=ceramic(c, 0.55, 0.4))
    s = lathe([(0.135, 0.68), (0.205, 0.43)], material=shade("#efe3cc", "#ffd8a0", 0.8), smooth_profile=False)
    modifier(s, "SOLIDIFY", thickness=0.003)
    bulb((0, 0, 0.55), 7)
    return [body, s, cylinder(0.008, 0.12, (0, 0, 0.345), metal("#a98750", 0.3), 0.001, steps=24)]


@piece("demo-disc-wall-light", {"plaster-white": "#ebe4d6", "terracotta": "#8e553d"}, scene="wall-dusk", az=-16, el=3, fill=0.46, detail=((0.0, -0.1, 1.5), 0.75, -30, 4))
def _(c):
    prof = [(0.0005, 0), (0.1, 0.004), (0.17, 0.016), (0.192, 0.034), (0.196, 0.044), (0.186, 0.047), (0.165, 0.034), (0.1, 0.02), (0.0005, 0.016)]
    disc = lathe(prof, material=ceramic(c, 0.7))
    disc.rotation_euler, disc.location = (math.pi / 2, 0, 0), (0, -0.035, 1.5)
    halo = area((0, -0.028, 1.5), (0, 0, 1.5), 0.3, 5.5, "#ffd9a3")
    back = cylinder(0.07, 0.03, (0, 0, 1.5), metal("#a98750", 0.35), 0.002, rotation=(math.pi / 2, 0, 0))
    return [disc]


@piece("demo-cone-wall-light", {"brass-tone": "#a98750", "black": "#262523"}, scene="wall-dusk", az=-26, el=4, fill=0.5, detail=((0.0, -0.1, 1.5), 0.62, -38, 8))
def _(c):
    m = metal(c, 0.3) if c == "#a98750" else paint(c, 0.42)
    up = lathe([(0.018, 0), (0.026, 0.02), (0.07, 0.17), (0.074, 0.17), (0.066, 0.168), (0.02, 0.02)], (0, -0.1, 1.52), m, smooth_profile=False)
    down = lathe([(0.018, 0), (0.026, -0.02), (0.07, -0.17), (0.074, -0.17), (0.066, -0.168), (0.02, -0.02)], (0, -0.1, 1.48), m, smooth_profile=False)
    joint = sphere(0.032, (0, -0.1, 1.5), m)
    arm = cylinder(0.009, 0.1, (0, 0, 1.5), m, 0.001, steps=24, rotation=(math.pi / 2, 0, 0))
    plate = cylinder(0.05, 0.014, (0, 0, 1.5), m, 0.003, rotation=(math.pi / 2, 0, 0))
    for z, t in ((1.6, 2.6), (1.4, 0.4)):
        light = bpy.data.lights.new("spot", "SPOT")
        light.energy, light.color, light.spot_size, light.spot_blend, light.shadow_soft_size = 26, rgb("#ffd59b")[:3], math.radians(62), 0.9, 0.03
        o = link(bpy.data.objects.new("spot", light))
        o.location = (0, -0.1, z)
        o.rotation_euler = (Vector((0, -0.04, t)) - Vector((0, -0.1, z))).to_track_quat("-Z", "Y").to_euler()
    return [up, down, joint, arm, plate]


# ==========================================================================
# Rugs and carpets
# ==========================================================================
def rug(width, length, image, round_=False, thick=0.016, fringe=None, pile=330, angle=0.0):
    s = Shader("rug").set(Roughness=0.96)
    s.bsdf.inputs["Sheen Weight"].default_value = 0.35
    s.bsdf.inputs["Sheen Roughness"].default_value = 0.6
    picture = load_image(image, "rug")
    s.color(s.image(picture))
    s.bump(s.voronoi(pile), 0.5, 0.9 / pile)
    s.bump(s.noise(6, 5, 0.6), 0.14, 0.02)
    n = 160
    verts, uvs, faces = [], [], []
    rng = np.random.default_rng(2)
    wave = rng.uniform(0, 6.28, 4)
    if round_:
        rings = 60
        for i in range(rings + 1):
            for j in range(n):
                a = 2 * math.pi * j / n
                r = i / rings
                x, y = r * math.cos(a) * width / 2, r * math.sin(a) * width / 2
                drop = thick * (1 if r < 0.985 else 0.25)
                verts.append((x, y, drop + 0.0022 * math.sin(3 * x + wave[0]) * math.sin(4 * y + wave[1])))
                uvs.append((0.5 + r * math.cos(a) / 2, 0.5 + r * math.sin(a) / 2))
        for i in range(rings):
            for j in range(n):
                a, b = i * n + j, i * n + (j + 1) % n
                faces.append((a, b, b + n, a + n))
    else:
        for i in range(n + 1):
            for j in range(n + 1):
                u, v = i / n, j / n
                x, y = (u - 0.5) * width, (v - 0.5) * length
                wob = 0.004 * math.sin(v * 17 + wave[2]) * (1 if u > 0.5 else -1) * abs(2 * u - 1) ** 8
                lip = 1 if 0.012 < u < 0.988 and 0.008 < v < 0.992 else 0.3
                verts.append((x + wob, y, thick * lip + 0.003 * math.sin(2.2 * x + wave[0]) * math.sin(3.1 * y + wave[1]) * lip))
                uvs.append((u, v))
        for i in range(n):
            for j in range(n):
                a = i * (n + 1) + j
                faces.append((a, a + n + 1, a + n + 2, a + 1))
    obj = mesh_object("rug", verts, faces, s.material, uvs=uvs)
    modifier(obj, "SOLIDIFY", thickness=0.006, offset=-1)
    obj.rotation_euler = (0, 0, angle)
    parts = [obj]
    if fringe is not None:
        strands_v, strands_f = [], []
        for end in (-1, 1):
            count = int(width * 150)
            for k in range(count):
                x = (k / (count - 1) - 0.5) * width
                lean, reach = rng.normal(0, 0.006), 0.055 + rng.normal(0, 0.006)
                base = len(strands_v)
                for q in range(6):
                    t = q / 5
                    y = end * (length / 2 + reach * t)
                    z = 0.012 * (1 - t) ** 2 + 0.0022
                    strands_v += [(x + lean * t * t * 2 - 0.0016, y, z), (x + lean * t * t * 2 + 0.0016, y, z + 0.0012)]
                for q in range(5):
                    a = base + 2 * q
                    strands_f.append((a, a + 1, a + 3, a + 2))
        f = mesh_object("fringe", strands_v, strands_f, fabric(fringe))
        f.rotation_euler = (0, 0, angle)
    return parts


RUG = dict(scene="floor", az=-7, el=56, lens=70, fill=0.94)


@piece("demo-field-rug", {"ivory": "#e0d7c6", "stone": "#a89e8e", "olive": "#5f644c"}, **RUG, detail=((-0.55, -0.85, 0), 1.2, -28, 34))
def _(c):
    return rug(1.6, 2.3, tx.rug_field(1800, 1250, c), thick=0.026, pile=105)


@piece("demo-tide-rug", {"sand": ("#d9cdb8", "#ece5d6", "#b39d7f"), "slate": ("#7d8386", "#a9adad", "#555c61")}, **RUG, detail=((-0.4, -0.7, 0), 1.25, -24, 34))
def _(c):
    return rug(1.6, 2.3, tx.rug_tide(1800, 1250, *c), thick=0.02, pile=170)


@piece("demo-form-rug", {"clay": ("#ded2bc", "#9c5636", "#73785c", "#c08a45", "#2b2a27"), "ink": ("#e5dfd2", "#4c555c", "#b8ab97", "#8d5a45", "#2a2b2b")}, **RUG, detail=((-0.3, -0.6, 0), 1.3, -22, 36))
def _(c):
    return rug(1.6, 2.3, tx.rug_form(1800, 1250, c), pile=220)


@piece("demo-ledger-rug", {"natural": ("#ddd1ba", "#8a7a62", "#4d4538"), "indigo": ("#e2dccd", "#5a6b7f", "#2f3d52")}, **RUG, detail=((-0.5, -0.85, 0), 1.2, -30, 34))
def _(c):
    return rug(1.6, 2.3, tx.rug_ledger(1800, 1250, *c), thick=0.01, fringe="#d8ccb6")


@piece("demo-court-rug", {"madder": ("#6a2420", "#242d3e", "#d8c8a8", "#a67a3e"), "indigo": ("#25324b", "#632f27", "#d6c8ac", "#a17c4b")}, **RUG, detail=((-0.3, -0.75, 0), 1.2, -24, 36))
def _(c):
    return rug(1.6, 2.4, tx.rug_court(2100, 1400, *c), thick=0.012, fringe="#dccfb4")


@piece("demo-garden-rug", {"sage": ("#767d66", "#424c3c", "#ddd1b9", "#8f4d34"), "rose-clay": ("#a06b57", "#5c3c34", "#e0d3bd", "#4b564c")}, **RUG, detail=((-0.5, -0.85, 0), 1.2, -28, 36))
def _(c):
    return rug(1.6, 2.4, tx.rug_garden(2100, 1400, *c), thick=0.012, fringe="#dccfb4")


@piece("demo-moon-rug", {"dusk": ("#cbbfac", "#8f7d69", "#e6dccb"), "lichen": ("#b4b39d", "#6f7460", "#dcd8c5")}, scene="floor", az=-6, el=52, lens=70, fill=0.9, detail=((-0.2, -0.6, 0), 1.2, -26, 34))
def _(c):
    return rug(2.0, 2.0, tx.rug_moon(1500, 1500, *c), round_=True, thick=0.026, pile=130)


@piece("demo-passage-runner", {"rust": ("#7c3a27", "#d3bd98", "#2a3040"), "charcoal": ("#4b4844", "#d3c7b3", "#8f5a42")}, scene="floor", az=-15, el=50, lens=70, fill=0.94, detail=((-0.2, -0.85, 0), 1.05, -30, 34))
def _(c):
    return rug(0.8, 2.6, tx.rug_passage(2100, 650, *c), thick=0.012, fringe="#dccfb4")


# ==========================================================================
# Decor and objects
# ==========================================================================
@piece("demo-shoulder-vase", {"chalk": "#e6dccb", "clay": "#85503a", "ink": "#2d2e2d"}, az=-10, el=8, fill=0.6, detail=((0, -0.06, 0.32), 0.62, -20, 18))
def _(c):
    return [lathe([(0.0005, 0), (0.07, 0), (0.085, 0.015), (0.13, 0.12), (0.155, 0.22), (0.14, 0.3), (0.085, 0.355), (0.05, 0.385), (0.047, 0.42), (0.058, 0.448), (0.054, 0.452), (0.046, 0.446), (0.038, 0.42), (0.038, 0.37)], material=ceramic(c, 0.62, 0.75 if c == "#e6dccb" else 0.0))]


@piece("demo-bottle-vase-pair", {"bone": "#ded4c3", "olive": "#646a55"}, az=-12, el=7, fill=0.66, detail=((0.02, -0.05, 0.3), 0.6, -24, 14))
def _(c):
    tall = lathe([(0.0005, 0), (0.055, 0), (0.075, 0.02), (0.088, 0.1), (0.07, 0.2), (0.03, 0.29), (0.02, 0.38), (0.022, 0.46), (0.03, 0.49), (0.026, 0.49), (0.015, 0.46), (0.014, 0.38)], (-0.06, 0.03, 0), ceramic(c, 0.6))
    low = lathe([(0.0005, 0), (0.06, 0), (0.085, 0.02), (0.104, 0.09), (0.09, 0.155), (0.045, 0.195), (0.026, 0.23), (0.03, 0.256), (0.026, 0.257), (0.018, 0.23)], (0.14, -0.06, 0), ceramic(mix(c, "#2a1d12", 0.35), 0.6))
    return [tall, low]


@piece("demo-handled-vessel", {"terracotta": "#83503a", "chalk": "#dcd1be"}, az=-14, el=9, fill=0.66, detail=((-0.08, -0.06, 0.3), 0.6, -26, 14))
def _(c):
    m = ceramic(c, 0.75)
    body = lathe([(0.0005, 0), (0.065, 0), (0.08, 0.015), (0.125, 0.11), (0.14, 0.19), (0.115, 0.27), (0.066, 0.32), (0.058, 0.36), (0.074, 0.4), (0.07, 0.402), (0.052, 0.36), (0.05, 0.32)], material=m)
    hs = [tube([(s * 0.06, 0, 0.375), (s * 0.12, 0, 0.385), (s * 0.145, 0, 0.33), (s * 0.118, 0, 0.262)], 0.0125, m) for s in (-1, 1)]
    return [body, *hs]


@piece("demo-wide-bowl", {"sand": "#cdbca0", "ink": "#33332f"}, az=-12, el=21, fill=0.68, detail=((-0.08, -0.12, 0.09), 0.6, -22, 24))
def _(c):
    return [lathe([(0.0005, 0.0), (0.065, 0.0), (0.075, 0.008), (0.14, 0.05), (0.2, 0.095), (0.216, 0.108), (0.211, 0.112), (0.19, 0.1), (0.13, 0.062), (0.06, 0.026), (0.0005, 0.02)], material=ceramic(c, 0.5, 0.5), wobble=0.012)]


@piece("demo-knot-object", {"plaster-white": "#e8e1d4", "bronze-tone": "#6b4d30"}, az=-18, el=10, fill=0.62, detail=((0, -0.08, 0.2), 0.62, -30, 14))
def _(c):
    m = ceramic(c, 0.8) if c == "#e8e1d4" else metal(c, 0.42, True)
    pts = []
    for i in range(220):
        t = 2 * math.pi * i / 220
        r = 0.115 + 0.05 * math.cos(3 * t)
        pts.append((r * math.cos(2 * t), 0.062 * math.sin(3 * t), 0.2 + r * math.sin(2 * t)))
    return [tube(pts, 0.037, m, smooth=False, cyclic=True, resolution=16), box((0.16, 0.12, 0.035), (0, 0, 0.0175), stone("#3a3834", "#6a6660"), 0.004)]


@piece("demo-balance-sculpture", {"mixed-stone-tones": "#8f897e"}, az=-14, el=8, fill=0.66, detail=((0, -0.06, 0.28), 0.6, -24, 10))
def _(c):
    a = soft_box((0.27, 0.22, 0.12), (0, 0, 0.06), travertine("#cbb899"), 2.5, 0.0)
    b = soft_box((0.16, 0.15, 0.15), (0.02, 0, 0.19), stone("#4c4a47", "#8a8680"), 2.3, 0.0)
    d = soft_box((0.22, 0.17, 0.075), (-0.015, 0, 0.297), ceramic("#e6dfd2", 0.7), 2.4, 0.0, rotation=(0, 0.1, 0.4))
    e = sphere(0.052, (0.01, 0, 0.384), ceramic("#83503a", 0.7))
    return [a, b, d, e]


@piece("demo-arch-mirror", {"oak-tone": "#b98d5e", "black": "#252422"}, scene="mirror", az=-22, el=5, fill=0.84, detail=((0.0, 0, 1.55), 1.0, -30, 6))
def _(c):
    m = wood(c, axis="Z") if c != "#252422" else paint(c, 0.4)
    w, h, r = 0.8, 1.8, 0.4
    def arch(inset):
        pts = [(-w / 2 + inset, inset), (-w / 2 + inset, h - r)]
        pts += [(-(r - inset) * math.cos(a), h - r + (r - inset) * math.sin(a)) for a in [math.pi * i / 48 for i in range(1, 48)]]
        return pts + [(w / 2 - inset, h - r), (w / 2 - inset, inset)]
    outer, inner = arch(0.0), arch(0.035)
    n = len(outer)
    verts = [(x, -0.02, z) for x, z in outer] + [(x, -0.02, z) for x, z in inner] + [(x, 0.02, z) for x, z in outer] + [(x, 0.02, z) for x, z in inner]
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces += [(i, j, n + j, n + i), (2 * n + i, 3 * n + i, 3 * n + j, 2 * n + j), (i, 2 * n + i, 2 * n + j, j), (n + i, n + j, 3 * n + j, 3 * n + i)]
    frame = mesh_object("frame", verts, faces, m, smooth=False)
    modifier(frame, "BEVEL", width=0.004, segments=2)
    face = mesh_object("glass", [(x, -0.006, z) for x, z in inner], [tuple(range(n))], mirror(), smooth=False)
    group([frame, face], rotation=(-0.1, 0, 0), at=(0, 0, 0.004))
    return [frame]


@piece("demo-round-mirror", {"brass-tone": "#a98750", "black": "#252422"}, scene="mirror-wall", az=-20, el=3, fill=0.62, detail=((-0.25, 0, 1.62), 0.9, -36, 6))
def _(c):
    m = metal(c, 0.28) if c == "#a98750" else paint(c, 0.4)
    pts = [(0.4 * math.cos(a), -0.03, 1.5 + 0.4 * math.sin(a)) for a in [2 * math.pi * i / 160 for i in range(160)]]
    frame = tube(pts, 0.014, m, smooth=False, cyclic=True)
    disc = mesh_object("glass", [(0.392 * math.cos(a), -0.03, 1.5 + 0.392 * math.sin(a)) for a in [2 * math.pi * i / 160 for i in range(160)]], [tuple(range(160))], mirror(), smooth=False)
    back = cylinder(0.36, 0.026, (0, 0, 1.5), paint("#3a3834"), 0.002, rotation=(math.pi / 2, 0, 0))
    return [frame]


@piece("demo-pebble-trays", {"travertine-tone": "#d3c2a5", "charcoal-tone": "#5f5c57"}, az=-18, el=27, fill=0.84, detail=((-0.05, -0.1, 0.03), 0.55, -26, 30))
def _(c):
    m = travertine(c)
    def tray(rx, ry, at, rot, h=0.03):
        prof = [(1.0, 0.0), (1.03, 0.4), (1.03, 0.8), (1.0, 1.0), (0.93, 1.0), (0.89, 0.86), (0.84, 0.5), (0.0005, 0.42)]
        o = lathe([(0.0005, 0), (0.96, 0), *prof], material=m, smooth_profile=False)
        o.scale, o.location, o.rotation_euler = (rx, ry, h), at, (0, 0, rot)
        return o
    return [tray(0.17, 0.115, (-0.05, 0.05, 0), 0.4), tray(0.1, 0.075, (0.16, -0.1, 0), -0.5, 0.026), sphere(0.03, (-0.08, 0.06, 0.04), ceramic("#e8e0d0", 0.5))]


# ==========================================================================
# Soft furnishings
# ==========================================================================
def plinth(h=0.34, w=0.9, d=0.5, color="#d7cfc2"):
    return box((w, d, h), (0, 0, h / 2), plaster(color), 0.006)


@piece("demo-plain-cushion", {"natural": "#d3c7b1", "olive": "#5c6149", "rust": "#8c4427", "ink": "#33363a"}, az=-14, el=8, fill=0.62, detail=((0.05, -0.1, 0.3), 0.55, -24, 12))
def _(c):
    m = fabric(c, 1.6)
    return [pillow(0.5, 0.5, 0.2, (0, 0, 0.238), m, (math.radians(76), 0, math.radians(8)), piping=m)]


@piece("demo-ribbed-cushion", {"ecru": "#e0d6c3", "tobacco": "#7d5b3f"}, az=-16, el=8, fill=0.66, detail=((0.05, -0.1, 0.2), 0.5, -28, 14))
def _(c):
    s = Shader("rib").set(Roughness=0.95)
    s.bsdf.inputs["Sheen Weight"].default_value = 0.5
    rib = s.wave(34, "X", 0.5, 1.0)
    s.color(s.ramp(rib, [(0.0, mix(c, "#000000", 0.3)), (0.5, c), (1.0, mix(c, "#ffffff", 0.12))]))
    s.bump(rib, 0.9, 0.007)
    s.bump(s.noise(120, 3, 0.6), 0.35, 0.002)
    return [pillow(0.6, 0.4, 0.18, (0, 0, 0.19), s.material, (math.radians(76), 0, math.radians(8)), seed=5)]


def ribbon(path, width, material, thick=0.012, rows=14, seed=1, waviness=0.004):
    """A cloth following a path in x-z, with width along y."""
    rng = np.random.default_rng(seed)
    ph = rng.uniform(0, 6.28, 3)
    pts = spline(path, 10)
    verts, faces = [], []
    for i, (x, z) in enumerate(pts):
        for r in range(rows + 1):
            t = r / rows
            y = (t - 0.5) * width
            verts.append((x + waviness * math.sin(8 * t + i * 0.12 + ph[0]), y + waviness * 0.8 * math.sin(i * 0.22 + ph[1]), z + waviness * 0.6 * math.sin(6 * t + i * 0.09 + ph[2])))
    n = rows + 1
    for i in range(len(pts) - 1):
        for r in range(rows):
            a = i * n + r
            faces.append((a, a + 1, a + n + 1, a + n))
    obj = mesh_object("cloth", verts, faces, material)
    modifier(obj, "SOLIDIFY", thickness=thick, offset=0)
    subdivide(obj, 1)
    return obj


def folded(material, layers=5, half=0.27, width=0.42, gap=0.021, thick=0.016, z0=0.0, seed=1):
    path = []
    z = z0 + gap * 0.7
    for k in range(layers):
        a, b = (-half, half) if k % 2 == 0 else (half, -half)
        path += [(a * 0.96, z), (a * 0.5, z + 0.002), (b * 0.5, z + 0.002), (b * 0.96, z)]
        if k < layers - 1:
            path.append((b * 1.05, z + gap / 2))
        z += gap
    return ribbon(path, width, material, thick, seed=seed, waviness=0.0035)


@piece("demo-fringed-throw", {"oat": "#d5c6ab", "olive": "#62674d", "clay": "#9a5a3b"}, az=-26, el=19, fill=0.72, detail=((-0.12, -0.16, 0.26), 0.6, -38, 22))
def _(c):
    m = fabric(c, 0.9, slub=0.9)
    base = plinth(0.16, 0.74, 0.54)
    cloth = folded(m, 5, 0.27, 0.4, z0=0.16)
    rng = np.random.default_rng(3)
    for k in range(64):
        y = -0.195 + 0.39 * k / 63
        x0 = -0.262
        tube([(x0, y, 0.176), (x0 - 0.02, y + rng.normal(0, 0.003), 0.172), (x0 - 0.06, y + rng.normal(0, 0.006), 0.164)], 0.0021, m, resolution=3)
    return [cloth]


@piece("demo-waffle-throw", {"chalk": "#e7dfd0", "storm": "#70777a"}, az=-24, el=20, fill=0.72, detail=((-0.1, -0.16, 0.26), 0.55, -36, 26))
def _(c):
    s = Shader("waffle").set(Roughness=0.95)
    s.bsdf.inputs["Sheen Weight"].default_value = 0.4
    cell = s.math("MAXIMUM", s.wave(26, "X", 0.15, 1), s.wave(26, "Y", 0.15, 1))
    s.color(s.ramp(cell, [(0.0, mix(c, "#000000", 0.2)), (0.8, c), (1.0, mix(c, "#ffffff", 0.12))]))
    s.bump(cell, 0.8, 0.009)
    s.bump(s.noise(140, 3, 0.6), 0.3, 0.002)
    plinth(0.16, 0.74, 0.54)
    return [folded(s.material, 4, 0.27, 0.4, 0.028, 0.022, z0=0.16, seed=4)]


@piece("demo-bolster", {"sand": "#cdbfa6", "forest": "#4b5645"}, az=-28, el=14, fill=0.82, detail=((-0.28, -0.06, 0.12), 0.6, -50, 14))
def _(c):
    m = fabric(c, 1.4)
    prof = [(0.0005, -0.4), (0.03, -0.402), (0.07, -0.395), (0.096, -0.378), (0.104, -0.35), (0.106, -0.2), (0.107, 0.0), (0.106, 0.2), (0.104, 0.35), (0.096, 0.378), (0.07, 0.395), (0.03, 0.402), (0.0005, 0.4)]
    body = lathe(prof, material=m, wobble=0.012)
    body.rotation_euler, body.location = (0, math.pi / 2, 0), (0, 0, 0.105)
    trim = [tube([(x, 0.1025 * math.cos(a), 0.105 + 0.1025 * math.sin(a)) for a in [2 * math.pi * i / 80 for i in range(80)]], 0.005, fabric(mix(c, "#000000", 0.25)), smooth=False, cyclic=True) for x in (-0.372, 0.372)]
    knob = [sphere(0.017, (x, 0, 0.105), fabric(mix(c, "#000000", 0.25))) for x in (-0.405, 0.405)]
    return [body, *trim, *knob]


@piece("demo-drape-panel", {"ivory": "#e8e0d0", "flax": "#c6b596"}, az=-10, el=2, fill=0.78, detail=((0.1, 0, 1.9), 1.0, -18, 3))
def _(c):
    s = Shader("sheer").set(Roughness=0.9)
    thread = s.noise(120, 3, 0.6, vector=s.scaled((6, 6, 0.6)))
    s.color(s.ramp(thread, [(0.35, mix(c, "#000000", 0.14)), (0.65, mix(c, "#ffffff", 0.06))]))
    s.bsdf.inputs["Transmission Weight"].default_value = 0.0
    s.bsdf.inputs["Sheen Weight"].default_value = 0.4
    s.bump(thread, 0.2, 0.002)
    verts, faces, nx, nz = [], [], 420, 60
    for i in range(nx + 1):
        for j in range(nz + 1):
            u, v = i / nx, j / nz
            z = 2.3 * (1 - v) + 0.01
            amp = 0.035 + 0.03 * v
            phase = u * math.pi * 2 * 12 + 0.5 * math.sin(u * 9 + v * 2.2) * v
            verts.append(((u - 0.5) * (1.2 + 0.05 * v), amp * math.sin(phase) + 0.012 * math.sin(phase * 0.37 + v * 4), z))
    n = nz + 1
    for i in range(nx):
        for j in range(nz):
            a = i * n + j
            faces.append((a, a + 1, a + n + 1, a + n))
    cloth = mesh_object("drape", verts, faces, s.material)
    modifier(cloth, "SOLIDIFY", thickness=0.0025)
    brass = metal("#a98750", 0.3)
    rod = tube([(-0.82, 0, 2.36), (0.82, 0, 2.36)], 0.012, brass, smooth=False)
    ends = [sphere(0.024, (x, 0, 2.36), brass) for x in (-0.82, 0.82)]
    rings = [tube([(x, 0.02 * math.cos(a), 2.352 + 0.026 * math.sin(a)) for a in [2 * math.pi * k / 24 for k in range(24)]], 0.0025, brass, smooth=False, cyclic=True) for x in np.linspace(-0.58, 0.58, 13)]
    return [cloth, rod, *ends]


@piece("demo-floor-pouf", {"ecru": "#d5c7ae", "rust": "#8a462c", "charcoal": "#413f3c"}, az=-18, el=16, fill=0.72, detail=((-0.1, -0.2, 0.26), 0.8, -30, 22))
def _(c):
    m = boucle(c, 2.1)
    verts, faces, steps = [], [], 220
    prof = spline([(0.0005, 0.012), (0.16, 0.004), (0.26, 0.03), (0.318, 0.12), (0.325, 0.19), (0.29, 0.29), (0.2, 0.345), (0.08, 0.358), (0.0005, 0.35)], 12)
    for r, z in prof:
        for j in range(steps):
            a = 2 * math.pi * j / steps
            rr = r * (1 + 0.075 * abs(math.sin(a * 6)) ** 0.7 - 0.05)
            verts.append((rr * math.cos(a), rr * math.sin(a), z))
    for i in range(len(prof) - 1):
        for j in range(steps):
            a, b = i * steps + j, i * steps + (j + 1) % steps
            faces.append((a, b, b + steps, a + steps))
    return [mesh_object("pouf", verts, faces, m), sphere(0.034, (0, 0, 0.352), m, 0.5)]


# ==========================================================================
# Art and accessories
# ==========================================================================
def framed(image, width, height, frame_color, mat=0.0, depth=0.032, face=0.018, at_z=1.5, tilt=0.0):
    m = wood(frame_color, axis="Z") if frame_color not in ("#232322",) else paint(frame_color, 0.42)
    w, h = width / 2, height / 2
    parts = []
    for x, z, sx, sz in ((-w - face / 2, 0, face, height + 2 * face), (w + face / 2, 0, face, height + 2 * face), (0, h + face / 2, width, face), (0, -h - face / 2, width, face)):
        parts.append(box((sx, depth, sz), (x, -depth / 2, at_z + z), m, 0.0015, 2))
    if mat > 0:
        board = mesh_object("mat", [(-w, -depth + 0.012, at_z - h), (w, -depth + 0.012, at_z - h), (w, -depth + 0.012, at_z + h), (-w, -depth + 0.012, at_z + h)], [(0, 1, 2, 3)], paint("#f0ebe0", 0.9), smooth=False)
        w, h = w - mat, h - mat
    s = Shader("art").set(Roughness=0.8)
    s.color(s.image(load_image(image, "art")))
    s.bump(s.noise(220, 2), 0.08, 0.001)
    y = -depth + (0.011 if mat else 0.01)
    mesh_object("art", [(-w, y, at_z - h), (w, y, at_z - h), (w, y, at_z + h), (-w, y, at_z + h)], [(0, 1, 2, 3)], s.material, smooth=False, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    return parts


ART = dict(scene="wall", az=-14, el=2, fill=0.7)


@piece("demo-horizon-print", {"dune": ("#ece4d4", "#d6b98d", "#b98457", "#7c5a43", "#3f3a35"), "estuary": ("#e9e5da", "#b9c2bd", "#7f9290", "#4d6163", "#2f3a3d")}, **ART, detail=((-0.1, 0, 1.55), 0.9, -30, 4))
def _(c):
    return framed(tx.art_horizon(1500, 1050, c), 0.7, 1.0, "#b98d5e")


@piece("demo-forms-print", {"clay": ("#e8dfce", "#9f5233", "#6a7157", "#bf8942", "#2a2927"), "ink": ("#ebe6da", "#35393b", "#b3a48c", "#8b5b45", "#2a2a2a")}, **ART, detail=((0.05, 0, 1.6), 0.9, -28, 4))
def _(c):
    return framed(tx.art_forms(1500, 1050, c), 0.7, 1.0, "#232322", mat=0.06)


@piece("demo-line-drawing", {"graphite": ("#f0eadd", "#34332f"), "sanguine": ("#efe7d8", "#984e38")}, **ART, detail=((0.0, 0, 1.55), 0.8, -26, 4))
def _(c):
    return framed(tx.art_lines(1400, 1050, *c), 0.6, 0.8, "#b98d5e", mat=0.07)


@piece("demo-gallery-frame-set", {"oak-tone": "#b98d5e", "black": "#232322"}, scene="wall", az=-16, el=2, fill=0.76, detail=((-0.2, 0, 1.62), 0.8, -32, 4))
def _(c):
    blank = lambda seed: tx.canvas(tx.solid(900, 700, "#e2d9c8") * (1 + 0.1 * (tx.noise(900, 700, 3, seed)[..., None] - 0.5)), seed, 0.05)
    parts = framed(blank(3), 0.5, 0.7, c, mat=0.08, at_z=1.52)
    small = framed(blank(6), 0.3, 0.4, c, mat=0.055, at_z=1.64)
    low = framed(blank(8), 0.3, 0.22, c, mat=0.045, at_z=1.28)
    group(small, at=(0.48, 0, 0))
    group(low, at=(0.48, 0, 0))
    for obj in list(bpy.context.scene.objects):
        if obj.name.startswith(("art", "mat")) and obj.parent is None:
            zs = [v.co.z for v in obj.data.vertices]
            mid = (min(zs) + max(zs)) / 2
            if abs(mid - 1.52) > 0.01:
                obj.location.x = 0.48
    return parts + small + low


@piece("demo-candle-trio", {"brass-tone": "#a98750", "black": "#262523"}, scene="dusk", az=-14, el=9, fill=0.68, detail=((0, -0.04, 0.2), 0.6, -24, 14))
def _(c):
    m = metal(c, 0.28) if c == "#a98750" else paint(c, 0.42)
    wax = ceramic("#eee5d3", 0.6)
    parts = []
    for x, y, h in ((-0.11, 0.02, 0.24), (0.02, -0.04, 0.15), (0.13, 0.03, 0.19)):
        parts.append(lathe([(0.0005, 0), (0.044, 0), (0.046, 0.006), (0.02, 0.014), (0.0075, 0.03), (0.0065, h * 0.5), (0.0075, h - 0.02), (0.018, h - 0.006), (0.019, h), (0.0005, h)], (x, y, 0), m))
        top = h + 0.17
        parts.append(cylinder(0.0105, 0.17, (x, y, h), wax, 0.003, top=0.009, steps=40))
        tube([(x, y, top), (x + 0.001, y, top + 0.01)], 0.0008, paint("#2a2420"), smooth=False)
        flame = lathe([(0.0005, 0), (0.0052, 0.008), (0.0045, 0.018), (0.0015, 0.03), (0.0005, 0.036)], (x, y, top + 0.006), emitter("#ffb765", 26))
        bulb((x, y, top + 0.022), 0.55, "#ffb765", 0.008)
    return parts


@piece("demo-lidded-box", {"bone": "#e3dac9", "forest": "#47523f", "oxblood": "#6e2f2b"}, az=-24, el=19, fill=0.7, detail=((-0.04, -0.08, 0.09), 0.5, -34, 22))
def _(c):
    m = paint(c, 0.28)
    m.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value = 0.7
    brass = metal("#b08d57", 0.25)
    parts = [box((0.26, 0.18, 0.075), (0, 0, 0.0375), m, 0.005), box((0.262, 0.182, 0.03), (0, 0, 0.094), m, 0.005), box((0.255, 0.175, 0.005), (0, 0, 0.0765), brass, 0.001)]
    return parts + [sphere(0.013, (0, 0, 0.123), brass), cylinder(0.005, 0.012, (0, 0, 0.108), brass, 0.001, steps=24)]
