"""Renders the demonstration pieces.

    python render.py <output directory> [--only slug,slug] [--samples 96] [--draft]

Needs Blender's Python module (bpy 4.5, Python 3.11) and numpy. Existing files are kept, so an
interrupted run continues where it stopped. Each piece gives two images per colour: the whole
piece, and a closer view.
"""
import argparse
import math
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))

import bpy
from mathutils import Vector

import kit
from products import PIECES


def scene_for(name, objects):
    """Backdrop and light. `objects` are already built."""
    points = kit.bounds(objects)
    size = max(max(p[i] for p in points) - min(p[i] for p in points) for i in range(3))
    centre = tuple((max(p[i] for p in points) + min(p[i] for p in points)) / 2 for i in range(3))
    s = max(0.3, size)
    if name == "day":
        kit.backdrop("#d2cabd", wall_y=2.4 * max(s, 0.6), radius=1.0 * max(s, 0.6))
        kit.daylight(centre, s, key=0.86, fill=0.22)
        kit.window_light(s * 0.95, 1.9, offset=(centre[0] + 0.1 * s, centre[2] + 0.35 * s))
    elif name == "floor":
        kit.backdrop("#b5aa9a", wall_y=6, radius=1.5)
        kit.daylight((0, 0, 0.2), 2.0, key=0.72, fill=0.22)
        kit.window_light(1.6, 1.7, azimuth=-60, elevation=36, offset=(0.2, 0.3))
    elif name == "dusk":
        kit.backdrop("#9a8f7f", wall_y=1.3 * max(s, 0.8), radius=0.7 * max(s, 0.6))
        kit.daylight(centre, s, key=0.6, fill=0.12, tone="#f3f0ea")
    elif name == "wall-dusk":
        kit.wall("#a09584")
        kit.daylight(centre, 1.0, key=0.72, fill=0.15, tone="#f3f0ea")
    elif name == "wall":
        kit.wall("#d8d1c5")
        kit.daylight(centre, 1.0, key=0.72, fill=0.24)
        kit.window_light(1.0, 1.8, azimuth=-58, elevation=30, offset=(centre[0] - 0.1, centre[2] + 0.1))
    elif name in ("mirror", "mirror-wall"):
        if name == "mirror":
            kit.backdrop("#d0c8ba", wall_y=0.42, radius=0.05)
        else:
            kit.wall("#d0c8ba")
        kit.daylight(centre, 1.3, key=0.72, fill=0.24)
        # Something quiet for the glass to reflect: a far wall with a tall bright opening.
        far = kit.mesh_object("far", [(-9, -7, -1), (9, -7, -1), (9, -7, 8), (-9, -7, 8)], [(0, 1, 2, 3)], kit.plaster("#c9bfae"), smooth=False)
        far.visible_shadow = False
        # A deep arched window in it, with light falling across the reveal.
        x, w, h = (3.1, 0.62, 2.1) if name == "mirror" else (3.3, 0.6, 2.2)
        arch = [(x - w, 0.0), (x + w, 0.0)] + [(x + w * math.cos(a), h + w * math.sin(a)) for a in [math.pi * i / 40 for i in range(41)]]
        kit.mesh_object("opening", [(px, -6.9, pz) for px, pz in arch], [tuple(range(len(arch)))], kit.emitter("#f6e7cd", 0.85), smooth=False)
        for bx in (x - w / 3, x + w / 3):
            kit.box((0.035, 0.03, h + w), (bx, -6.86, (h + w) / 2), kit.paint("#8a7c68"), 0)
        for bz in (0.9, 1.75):
            kit.box((2 * w, 0.03, 0.035), (x, -6.86, bz), kit.paint("#8a7c68"), 0)


def closeup(target, distance, azimuth, elevation, lens=85, fstop=4.0):
    cam = bpy.data.cameras.new("detail")
    cam.lens, cam.sensor_width, cam.sensor_fit = lens, 36, "HORIZONTAL"
    obj = kit.link(bpy.data.objects.new("detail", cam))
    az, el = math.radians(azimuth), math.radians(elevation)
    back = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    obj.location = Vector(target) + back * distance * lens / 60
    obj.rotation_euler = (-back).to_track_quat("-Z", "Y").to_euler()
    cam.dof.use_dof, cam.dof.aperture_fstop = True, fstop
    cam.dof.focus_distance = distance * lens / 60
    bpy.context.scene.camera = obj


def build(slug, colour, seed=1):
    info = PIECES[slug]
    kit.reset(seed)
    objects = info["build"](info["colours"][colour])
    bpy.context.view_layer.update()
    scene_for(info["scene"], objects)
    return info, objects


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output")
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--draft", action="store_true", help="first colour only, small and quick")
    options = parser.parse_args()
    out = Path(options.output)
    out.mkdir(parents=True, exist_ok=True)
    only = {s for s in options.only.split(",") if s}
    if options.draft:
        kit.WIDTH, kit.HEIGHT, options.samples = 432, 540, 24
    # Every piece whole, in every colour, with one closer view; then the other closer views.
    shots = []
    for slug, info in PIECES.items():
        if only and slug not in only:
            continue
        first, *others = info["colours"]
        shots += [(0, slug, info, first, False), (0, slug, info, first, True)]
        if not options.draft:
            shots += [(0, slug, info, colour, False) for colour in others]
            shots += [(1, slug, info, colour, True) for colour in others]
    for _, slug, info, colour, detail in sorted(shots, key=lambda shot: shot[0]):
        path = out / f"{slug}-{colour}{'-detail' if detail else ''}.jpg"
        if path.exists():
            continue
        started = time.time()
        data, objects = build(slug, colour)
        shot = dict(data["shot"])
        target = shot.pop("detail")
        shot.pop("hang", None)
        if detail:
            closeup(*target)
        else:
            kit.camera(objects, shot.pop("az"), shot.pop("el"), shot.pop("lens", 85), **shot)
        kit.render(path, options.samples)
        print(f"{path.name}  {time.time() - started:.0f}s", flush=True)


main()
