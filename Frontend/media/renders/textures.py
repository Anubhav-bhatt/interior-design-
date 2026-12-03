"""Original patterns for rugs and wall art, drawn with numpy. Nothing is copied from any source."""
import numpy as np


def hexrgb(value):
    value = value.lstrip("#")
    return np.array([int(value[i : i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def noise(h, w, cells, seed=0, octaves=4, aspect=1.0):
    """Smooth value noise, 0-1."""
    rng = np.random.default_rng(seed)
    total, amplitude, norm = np.zeros((h, w), np.float32), 1.0, 0.0
    for o in range(octaves):
        cy, cx = max(2, int(cells * 2**o)), max(2, int(cells * aspect * 2**o))
        grid = rng.random((cy + 2, cx + 2), np.float32)
        y, x = np.linspace(0, cy, h, endpoint=False), np.linspace(0, cx, w, endpoint=False)
        yi, xi = y.astype(int), x.astype(int)
        fy, fx = (y - yi)[:, None], (x - xi)[None, :]
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = grid[yi][:, xi] * (1 - fx) + grid[yi][:, xi + 1] * fx
        b = grid[yi + 1][:, xi] * (1 - fx) + grid[yi + 1][:, xi + 1] * fx
        total += amplitude * (a * (1 - fy) + b * fy)
        norm += amplitude
        amplitude *= 0.5
    return total / norm


def paint(base, mask, color):
    mask = np.clip(mask, 0, 1)[..., None]
    return base * (1 - mask) + hexrgb(color) * mask


def solid(h, w, color):
    return np.ones((h, w, 3), np.float32) * hexrgb(color)


def edge(value, width):
    """A soft step: 1 where value > 0."""
    return np.clip(value / width + 0.5, 0, 1)


def yarn(img, seed=0, strength=0.1, abrash=0.06, knots=260):
    """Uneven dyeing (abrash) across the width, and the speckle of separate yarns."""
    h, w, _ = img.shape
    rng = np.random.default_rng(seed)
    ny, nx = int(knots * h / w), knots
    speck = rng.normal(0, 1, (ny, nx)).astype(np.float32)
    speck = np.repeat(np.repeat(speck, h // ny + 1, 0), w // nx + 1, 1)[:h, :w]
    bands = noise(h, w, 6, seed + 1, 4, aspect=0.25) - 0.5
    patches = noise(h, w, 3, seed + 2, 3) - 0.5
    return np.clip(img * (1 + strength * 0.55 * speck + abrash * 3 * bands + abrash * 1.4 * patches)[..., None], 0, 1)


def grid(h, w):
    """u (across) and v (along), -1 to 1, scaled so shapes stay true."""
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    return (u - w / 2) / (w / 2), (v - h / 2) / (w / 2)


# --------------------------------------------------------------------------
# Rugs
# --------------------------------------------------------------------------
def rug_field(h, w, color, seed=3):
    img = solid(h, w, color)
    rows = np.sin(np.linspace(0, 1, h) * np.pi * 2 * 70)[:, None]
    img = img * (1 + 0.035 * rows[..., None])
    return yarn(img, seed, 0.12, 0.07)


def rug_tide(h, w, ground, light, dark, seed=5):
    u, v = grid(h, w)
    warp = noise(h, w, 3, seed, 4) * 2.6
    field = np.sin(v * 5.2 + np.sin(u * 2.2 + warp) * 0.9 + warp * 1.1)
    img = solid(h, w, ground)
    img = paint(img, edge(field - 0.35, 0.16) * 0.85, light)
    img = paint(img, edge(-field - 0.62, 0.14) * 0.8, dark)
    return yarn(img, seed, 0.11, 0.05)


def rug_form(h, w, palette, seed=8):
    ground, a, b, c, ink = palette
    u, v = grid(h, w)
    wob = (noise(h, w, 4, seed, 3) - 0.5) * 0.12
    soft = 0.012

    def disc(cx, cy, rx, ry, angle=0.0):
        ca, sa = np.cos(angle), np.sin(angle)
        x, y = (u - cx) * ca + (v - cy) * sa, -(u - cx) * sa + (v - cy) * ca
        return edge(1 + wob * 2 - np.sqrt((x / rx) ** 2 + (y / ry) ** 2), soft * 3)

    img = solid(h, w, ground)
    img = paint(img, disc(-0.45, -0.75, 0.72, 0.5, 0.35), a)
    img = paint(img, disc(0.62, 0.15, 0.5, 0.86, -0.2), b)
    img = paint(img, disc(-0.3, 0.95, 0.66, 0.36, -0.3), c)
    img = paint(img, disc(0.42, -0.9, 0.24, 0.24), ink)
    path = np.abs(u - 0.55 * np.sin(v * 1.9 + 0.6) + wob) - 0.018
    img = paint(img, edge(-path, 0.01), ink)
    return yarn(img, seed, 0.1, 0.04)


def rug_ledger(h, w, ground, line, accent, seed=11):
    _, v = grid(h, w)
    img = solid(h, w, ground)
    rng = np.random.default_rng(seed)
    y = v.min() + 0.1
    while y < v.max() - 0.08:
        thick = rng.choice([0.012, 0.012, 0.03, 0.06])
        img = paint(img, edge(thick / 2 - np.abs(v - y + 0.006 * np.sin(y * 40)), 0.008), accent if thick > 0.05 else line)
        y += rng.choice([0.07, 0.11, 0.19])
    return yarn(img, seed, 0.12, 0.05)


def rug_court(h, w, field, border, ivory, accent, seed=13):
    """Traditional-inspired: a lobed medallion, corner pieces and a running border. An original drawing."""
    u, v = grid(h, w)
    lim = h / w
    au, av = np.abs(u), np.abs(v)
    inner = np.minimum(1 - au, lim - av)
    img = solid(h, w, field)
    ang, rad = np.arctan2(v, u), np.hypot(u, v * 0.78)
    # A quiet all-over lattice of small blossoms.
    step = 0.115
    gu = (u + step * 0.5 * (np.floor(v / step) % 2)) / step
    du, dv = (gu - np.round(gu)) * step, (v / step - np.round(v / step)) * step
    d, t = np.hypot(du, dv), np.arctan2(dv, du)
    blossom = edge(0.021 + 0.007 * np.cos(5 * t) - d, 0.006)
    img = paint(img, blossom * 0.55, accent)
    img = paint(img, edge(0.007 - d, 0.005) * 0.75, ivory)
    # Corner pieces.
    cu, cv = 0.76 - au, (lim - 0.24) - av
    corner = 0.4 + 0.022 * np.cos(16 * np.arctan2(cv, cu)) - np.hypot(cu, cv)
    img = paint(img, edge(corner, 0.01), border)
    img = paint(img, edge(0.014 - np.abs(corner), 0.008), ivory)
    img = paint(img, edge(0.02 - np.abs(corner - 0.13), 0.01) * 0.7, accent)
    # Medallion, in four nested outlines.
    for size, color, lobes in ((0.62, ivory, 24), (0.608, border, 24), (0.47, accent, 24), (0.46, border, 24), (0.4, ivory, 16), (0.39, field, 16), (0.26, ivory, 16), (0.25, border, 16), (0.12, accent, 8), (0.105, ivory, 8)):
        img = paint(img, edge(size * (1 + 0.032 * np.cos(lobes * ang)) - rad, 0.006), color)
    for at, count, size, color in ((0.535, 24, 0.03, accent), (0.325, 16, 0.026, ivory), (0.185, 12, 0.022, accent)):
        a = np.mod(ang + np.pi / count, 2 * np.pi / count) - np.pi / count
        img = paint(img, edge(size - np.hypot(a * at, (rad - at) * 0.7), 0.006) * 0.9, color)
    for sign in (-1, 1):
        dy = (v * sign - 0.9)
        drop = 0.125 - np.hypot(u * (1.5 + 1.6 * np.clip(dy, -0.2, 0.3)), dy * 0.62)
        img = paint(img, edge(drop, 0.006), border)
        img = paint(img, edge(0.009 - np.abs(drop), 0.006), ivory)
        img = paint(img, edge(0.03 - np.hypot(u, dy), 0.006), accent)
    # Borders.
    img = paint(img, edge(0.24 - inner, 0.006), border)
    along = np.where(1 - au < lim - av, v, u)
    img = paint(img, edge(0.012 - np.abs(inner - 0.135 - 0.032 * np.sin(along * 22)), 0.008), ivory)
    near = np.mod(along * 22 / (2 * np.pi), 0.5) - 0.25
    img = paint(img, edge(0.022 - np.hypot(near * 0.28, inner - 0.135), 0.01), accent)
    for at, thick, color in ((0.24, 0.012, ivory), (0.222, 0.008, accent), (0.05, 0.012, ivory), (0.03, 0.01, accent)):
        img = paint(img, edge(thick - np.abs(inner - at), 0.006), color)
    img = paint(img, edge(0.02 - inner, 0.006), border)
    return yarn(img, seed, 0.12, 0.08)


def rug_garden(h, w, field, vine, ivory, accent, seed=17):
    """Traditional-inspired: a plain field within one wide flowering border. An original drawing."""
    u, v = grid(h, w)
    lim = h / w
    inner = np.minimum(1 - np.abs(u), lim - np.abs(v))
    img = solid(h, w, field)
    img = img * (1 + 0.05 * (noise(h, w, 10, seed, 4)[..., None] - 0.5))
    img = paint(img, edge(0.36 - inner, 0.006), ivory)
    along = np.where(1 - np.abs(u) < lim - np.abs(v), v, u)
    stem = inner - 0.185 - 0.06 * np.sin(along * 9)
    img = paint(img, edge(0.011 - np.abs(stem), 0.008), vine)
    for k, (offset, color, size) in enumerate(((0.0, accent, 0.06), (0.5, vine, 0.042))):
        phase = along * 9 / (2 * np.pi) + 0.25 + offset
        a = (phase - np.round(phase)) * (2 * np.pi / 9)
        side = 0.185 + (0.0 if k else 0.0) - 0.03 * (1 if offset == 0 else -1)
        b = inner - side
        t = np.arctan2(b, a)
        img = paint(img, edge(size * (1 + 0.28 * np.cos(6 * t)) - np.hypot(a, b), 0.01), color)
        img = paint(img, edge(size * 0.3 - np.hypot(a, b), 0.008), ivory)
    for at, thick, color in ((0.36, 0.014, vine), (0.335, 0.006, accent), (0.03, 0.012, vine), (0.055, 0.006, accent)):
        img = paint(img, edge(thick - np.abs(inner - at), 0.006), color)
    return yarn(img, seed, 0.11, 0.06)


def rug_moon(h, w, ground, ring, core, seed=19):
    u, v = grid(h, w)
    rad = np.hypot(u + 0.1, v + 0.06) + (noise(h, w, 4, seed, 3) - 0.5) * 0.04
    img = solid(h, w, ground)
    img = paint(img, edge(0.66 - rad, 0.02), ring)
    img = paint(img, edge(0.4 - np.hypot(u - 0.04, v - 0.03), 0.02), core)
    return yarn(img, seed, 0.11, 0.05)


def rug_passage(h, w, ground, a, b, seed=23):
    u, v = grid(h, w)
    img = solid(h, w, ground)
    step = 0.62
    y = v / step
    d = np.abs(u) * 0.95 + np.abs(y - np.round(y)) * step * 1.6
    img = paint(img, edge(0.44 - d, 0.02), a)
    img = paint(img, edge(0.3 - d, 0.02), ground)
    img = paint(img, edge(0.17 - d, 0.02), b)
    img = paint(img, edge(0.014 - np.abs(np.abs(u) - 0.84), 0.012), a)
    return yarn(img, seed, 0.12, 0.06, knots=150)


# --------------------------------------------------------------------------
# Wall art
# --------------------------------------------------------------------------
def canvas(img, seed, strength=0.05):
    h, w, _ = img.shape
    tooth = np.random.default_rng(seed).normal(0, 1, (h, w)).astype(np.float32)
    brush = noise(h, w, 4, seed + 1, 5, aspect=14) - 0.5
    return np.clip(img * (1 + strength * 0.25 * tooth + strength * 2.2 * brush)[..., None], 0, 1)


def art_horizon(h, w, palette, seed=31):
    paper, *bands = palette
    v = np.linspace(0, 1, h)[:, None] * np.ones((1, w))
    img = solid(h, w, paper)
    y = 0.3
    for k, color in enumerate(bands):
        top = y + (noise(h, w, 2, seed + k, 5, aspect=2) - 0.5) * 0.13
        fade = np.clip(1.15 - 0.35 * noise(h, w, 5, seed + 20 + k, 4, aspect=9), 0, 1)
        img = paint(img, edge(v - top, 0.02) * fade, color)
        y += 0.62 / len(bands) * (0.8 + 0.4 * (k % 2))
    return canvas(img, seed, 0.07)


def art_forms(h, w, palette, seed=37):
    paper, a, b, c, ink = palette
    u, v = grid(h, w)
    rough = (noise(h, w, 14, seed, 4) - 0.5) * 0.02
    img = solid(h, w, paper)
    dry = np.clip(0.9 + 0.5 * (noise(h, w, 7, seed + 3, 5, aspect=6) - 0.35), 0, 1)
    img = paint(img, edge(0.46 - np.hypot(u + 0.18, (v + 0.42) * 0.96) + rough, 0.008) * dry, a)
    half = np.hypot((u - 0.16) * 0.92, v - 0.36)
    img = paint(img, edge(0.5 - half + rough, 0.008) * edge(v - 0.3 + rough, 0.008) * dry, b)
    img = paint(img, edge(0.1 - np.maximum(np.abs(u - 0.42) * 1.2, np.abs(v + 0.16) * 0.28) + rough, 0.006) * dry, c)
    arc = np.abs(np.hypot(u + 0.1, v - 0.2) - 0.64) - 0.007
    img = paint(img, edge(-arc + rough * 0.3, 0.005) * edge(0.25 - v, 0.1) * 0.9, ink)
    return canvas(img, seed, 0.06)


def art_lines(h, w, paper, ink, seed=41):
    u, v = grid(h, w)
    img = solid(h, w, paper)
    rng = np.random.default_rng(seed)
    drift = (noise(h, w, 2, seed, 3) - 0.5) * 0.5
    for k in range(26):
        x = -0.6 + 1.2 * k / 25
        bend = 0.16 * np.sin(v * 2.1 + k * 0.16 + drift * 2) * (1 - abs(x))
        weight = 0.0042 + 0.003 * rng.random()
        pressure = np.clip(0.55 + 0.9 * noise(h, w, 5, seed + k, 3), 0, 1)
        inside = edge(0.86 - np.abs(v) - 0.12 * rng.random(), 0.02)
        img = paint(img, edge(weight - np.abs(u - x - bend), 0.005) * pressure * inside, ink)
    return canvas(img, seed, 0.035)
