"""Pictures that are drawn from the sizes of a paper, without the simulator.

    python tools/blender/shape.py <id> <out.png> [--size 1600x900] [--spp 56] [--set key=value]

The other pictures show the dose surface of a print job (field.js, scene.py). Its ledges come from the lines and the
layers of the simulator. Where they hide what the group really built, or where the whole sample is far too large for the
simulator, the shape is drawn here: every size stands below with its mark. Light, floor and camera are those of scene.py.

Marks: stated (in the paper), computed (from stated sizes), read (from a picture of the paper), chosen (for this picture).
"""
import argparse, json, math, os, subprocess, sys, time
from pathlib import Path
import numpy as np
import bpy
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import presets, scene

ROOT = Path(__file__).resolve().parents[2]
PI = math.pi


# --------------------------------------------------------------------------- bodies from distances
def body(name, lo, hi, cell, sd, rounds=0):
    """The surface where the signed distance sd(x, y, z) (µm, negative inside) is zero."""
    from skimage.measure import marching_cubes
    lo, hi = np.array(lo, float), np.array(hi, float)
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    x, y, z = (lo[i] + np.arange(n[i], dtype=np.float32) * cell for i in range(3))
    d = np.empty(n, np.float32)
    step = max(1, int(3e7 // (n[1] * n[2])))                # in slabs, to save memory
    for a in range(0, n[0], step):
        X, Y, Z = np.meshgrid(x[a:a + step], y, z, indexing="ij", sparse=True)
        d[a:a + step] = np.clip(sd(X, Y, Z), -3 * cell, 3 * cell)
    v, f, _, _ = marching_cubes(np.pad(d, 1, constant_values=3 * cell), 0.0, spacing=(cell,) * 3)
    v = v - cell + lo
    if rounds:
        v = scene.taubin(v, f, rounds)
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if np.einsum("ij,ij->i", a, np.cross(b, c)).sum() < 0:
        f = f[:, ::-1]
    print(f"{name}: {len(v)} vertices, size {np.round(v.max(0) - v.min(0), 2)} um")
    return v.astype(np.float32), f.astype(np.int32)


def box(X, Y, Z, x, y, z, r=0.0):
    """A box from x[0] to x[1] and so on, its edges rounded by r."""
    q = [np.abs(P - (a + b) / 2) - (b - a) / 2 + r for P, (a, b) in ((X, x), (Y, y), (Z, z))]
    out = np.sqrt(sum(np.maximum(k, 0) ** 2 for k in q))
    return out + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r


def rod2(u, w, a, b, r):
    """A rectangle in the plane (u, w), half sizes a and b, corners rounded by r."""
    p, q = np.abs(u) - a + r, np.abs(w) - b + r
    return np.sqrt(np.maximum(p, 0) ** 2 + np.maximum(q, 0) ** 2) + np.minimum(np.maximum(p, q), 0) - r


def to_path(U, V, path):
    """Distance in the plane (U, V) from a line of points."""
    d = np.full(np.broadcast(U, V).shape, 1e9, np.float32)
    for (a, b), (c, e) in zip(path[:-1], path[1:]):
        du, dv = c - a, e - b
        t = np.clip(((U - a) * du + (V - b) * dv) / (du * du + dv * dv), 0, 1)
        d = np.minimum(d, np.hypot(U - a - t * du, V - b - t * dv))
    return d


def melt(a, b, k):
    """Union of two bodies, with the inner corner between them rounded by about k."""
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def grow(a, b):
    return np.minimum(a, b)


# ------------------------------------------------------------------------------------- the shapes
def coupler(o):
    """Landowski et al. 2017: a guide on glass whose end is an arch that comes down upright onto the glass."""
    r, down, w = 5, 20, 1                       # stated: radius of the quarter ring, way down (cosine squared), guide 1 x 1
    bar, pad = o.get("bar", 6), (3, 1.5, .5)    # chosen: straight guide behind the arch, foot pad
    arch = [(r - r * math.cos(t), w / 2 + r * math.sin(t)) for t in np.linspace(0, PI / 2, 40)]
    way = [(r + u, w / 2 + r * math.cos(PI * u / (2 * down)) ** 2) for u in np.linspace(0, down, 100)[1:]]
    path = [(0, -1)] + arch + way + [(r + down + bar + 2, w / 2)]

    def sd(X, Y, Z):
        d = rod2(to_path(X, Z, path), Y, w / 2, w / 2, .16)
        d = melt(d, box(X, Y, Z, (-pad[0] / 2, pad[0] / 2), (-pad[1] / 2, pad[1] / 2), (-1, pad[2]), .12), .25)
        return np.maximum(np.maximum(d, X - (r + down + bar)), -Z)
    return [("amber", body("coupler", (-2, -1.2, 0), (r + down + bar + .3, 1.2, w + r + .4), .04, sd))]


def splitter(o):
    """Landowski et al. 2017: the shortest of four Y-splitters."""
    long, apart, w = 25, 10, 1                  # read (axis of figure 9), stated, stated
    before, after = 5, 3                        # chosen: straight guides
    arm = [(-before - 2, 0), (0, 0)] + [(x, apart / 2 * math.sin(PI / 2 * x / long) ** 2) for x in np.linspace(0, long, 70)[1:]] + [(long + after + 2, apart / 2)]

    def sd(X, Y, Z):
        d = melt(to_path(X, Y, arm), to_path(X, Y, [(x, -y) for x, y in arm]), .35)
        d = rod2(d, Z - w / 2, w / 2, w / 2, .16)
        return np.maximum(np.maximum(d, np.abs(X - (long + after - before) / 2) - (long + after + before) / 2), -Z)
    return [("amber", body("splitter", (-before - .3, -apart / 2 - 1, 0), (long + after + .3, apart / 2 + 1, w + .3), .035, sd))]


def cored(places, r, x1, y1, high):
    """A weakly written block with strongly written, round cores."""
    out = [("clear", body("block", (-x1 - .3, -y1 - .3, 0), (x1 + .3, y1 + .3, high + .3), .08,
                          lambda X, Y, Z: np.maximum(box(X, Y, Z, (-x1, x1), (-y1, y1), (-2, high), .12), -Z)))]
    a = np.linspace(0, 2 * PI, 128, endpoint=False)
    for k, (cx, cy) in enumerate(places):
        rings = [(0, .02), (r, .02), (r, high - .05), (r - .05, high - .012), (0, high - .012)]
        v = np.array([(cx + q * math.cos(t), cy + q * math.sin(t), z) for q, z in rings for t in a], np.float32)
        f = []
        for m in range(len(rings) - 1):
            for i in range(128):
                p, q = m * 128 + i, m * 128 + (i + 1) % 128
                f += [(p, q, p + 128), (q, q + 128, p + 128)]
        out.append(("core", (v, np.array(f, np.int32))))
    return out


def zigzag(o):
    """Schulz et al. 2022 (Opt. Express): a zigzag row, written in one resist with two powers."""
    r, d, angle = 1.3, 4, math.radians(40)      # all stated
    n, high, edge = o.get("n", 4), o.get("high", 15), 1     # chosen (the real cores are 2 mm long)
    dx, dy = d * math.cos(angle), d * math.sin(angle)
    places = [((i - (n - 1) / 2) * dx, dy / 2 * (1 - 2 * (i % 2))) for i in range(n)]
    return cored(places, r, (n - 1) / 2 * dx + r + edge, dy / 2 + r + edge, high)


def diamonds(o):
    """Jörg et al. 2020: a chain of diamonds, written in one resist with two powers."""
    r, d = 1.9, 5.5                             # stated
    n, high, edge = o.get("n", 2), o.get("high", 18), 1     # chosen (the real cores are 250 to 1000 µm long)
    e = d / math.sqrt(2)                        # the diamonds stand on their corners, 90 degrees: read from the drawing of the lattice
    places = [((2 * i - n) * e, 0) for i in range(n + 1)] + [((2 * i + 1 - n) * e, s * e) for i in range(n) for s in (1, -1)]
    return cored(places, r, n * e + r + edge, e + r + edge, high)


def quadrupole(o):
    """Schulz et al. 2022 (Nat. Commun.): round and oval channels in a round tower with a strong ring."""
    a, b, rc, near, far = 1.3, .6, .5, 1.6, 2.1     # all stated: half axes of an oval, radius of a round channel, the two distances
    cells = o.get("cells", 5)                       # stated
    ri, ro, high = o.get("ri", 14.9), o.get("ro", 17.9), o.get("high", 9)     # chosen; the real ring: 44 and 50 (read), height 1000 (stated)
    h, s = far / math.sqrt(2), (near + far) / math.sqrt(2)
    y0 = (a - b) / 2
    holes = []
    for i in range(cells):
        for j in range(cells):
            cx, cy = (i + j - cells + 1) * s, (i - j) * s + y0
            holes += [(cx - h, cy, rc, rc), (cx + h, cy, rc, rc), (cx, cy + h, a, b), (cx, cy - h, b, a)]
    cx = -(cells - 1) * s
    holes.append((cx - 2 * h, y0 - h, rc, rc))       # the helper: 2.1 from the corner channel (stated)
    foot = 1.6                                      # chosen: openings under the block

    def sd(X, Y, Z):
        R = np.hypot(X, Y)
        d = rod2(R, Z - high / 2 - .5, ro, high / 2 + .5, .25)
        rim = .6 * np.clip((R - ri) / .2, 0, 1)     # the ring stands a little higher: drawn, so that it is seen
        d = np.maximum(d, Z - high + .6 - rim)
        for hx, hy, p, q in holes:
            u, w = (X - hx) / p, (Y - hy) / q
            k = np.sqrt(u * u + w * w)
            d = np.maximum(d, np.maximum(-(k - 1) * min(p, q), -3))
        t = np.arctan2(Y, X)                         # eight openings in the foot
        arch = np.maximum(np.abs(np.mod(t / PI * 4, 1) - .5) * R * PI / 4 - ro * .2, Z - foot)
        d = np.maximum(d, -np.maximum(arch, ri - 1 - R))
        return np.maximum(d, -Z)
    return [("amber", body("tower", (-ro - .3, -ro - .3, 0), (ro + .3, ro + .3, high + .3), .07, sd))]


def helices(o):
    """Waller et al. 2021: silver wires, four in a square cell. A round wire is swept along each helix."""
    d, pitch, wire = 3, 3, .76                      # stated: diameter, pitch; the width and the height of a line are both about 0.76
    gap, turns = 4.5, 2                             # chosen
    out = []
    for h, (cx, cy) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        n, m = 240, 48
        s = np.linspace(0, turns, n + 1)
        phi = 2 * PI * s + h * PI / 2               # stated: a quarter turn from one to the next
        p = np.stack([cx * gap / 2 + d / 2 * np.cos(phi), cy * gap / 2 + d / 2 * np.sin(phi), .1 + pitch * s], 1)
        t = np.stack([-d / 2 * 2 * PI * np.sin(phi), d / 2 * 2 * PI * np.cos(phi), np.full(n + 1, float(pitch))], 1)
        t /= np.linalg.norm(t, axis=1)[:, None]
        e1 = np.stack([np.cos(phi), np.sin(phi), 0 * phi], 1)
        e2 = np.cross(t, e1)
        a = np.linspace(0, 2 * PI, m, endpoint=False)
        # round ends: rings that get smaller
        rings = [(p[0] - t[0] * wire / 2 * math.cos(q), 0, wire / 2 * math.sin(q)) for q in np.linspace(0.02, PI / 2, 9)[:-1]]
        rings += [(p[i], i, wire / 2) for i in range(n + 1)]
        rings += [(p[n] + t[n] * wire / 2 * math.cos(q), n, wire / 2 * math.sin(q)) for q in np.linspace(PI / 2, .02, 9)[1:]]
        v = np.concatenate([c + r * (np.cos(a)[:, None] * e1[i] + np.sin(a)[:, None] * e2[i]) for c, i, r in rings]).astype(np.float32)
        k = np.arange(len(rings) - 1)[:, None] * m + np.arange(m)
        q = np.arange(len(rings) - 1)[:, None] * m + (np.arange(m) + 1) % m
        f = np.concatenate([np.stack([k, q, k + m], -1).reshape(-1, 3), np.stack([q, q + m, k + m], -1).reshape(-1, 3)])
        out.append(("silver", (v, f[:, ::-1].astype(np.int32))))
    return out


def sine(o):
    """Hering 2020, type ARS: a round wave. height = foot + 1.5 - 1.5 sin(2 pi r / 10)."""
    wave, tall = 10, 3                              # stated
    side, foot = o.get("field", 100), 2              # stated; read from a curve of the thesis
    n = int(side / o.get("cell", .16))
    x = np.linspace(-side / 2, side / 2, n + 1)
    X, Y = np.meshgrid(x, x, indexing="ij")
    Z = foot + tall / 2 - tall / 2 * np.sin(2 * PI * np.hypot(X, Y) / wave)
    v = [np.stack([X, Y, Z], -1).reshape(-1, 3)]
    i = np.arange((n + 1) ** 2).reshape(n + 1, n + 1)
    a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()
    f = [np.stack([a, b, c], 1), np.stack([a, c, d], 1)]
    start = (n + 1) ** 2                            # the four walls, with corners of their own, so that the edges stay sharp
    for edge, turn in ((i[:, 0], 1), (i[-1, :], 1), (i[::-1, -1], 1), (i[0, ::-1], 1)):
        up = v[0][edge]
        low = up * (1, 1, 0)
        v += [up, low]
        k = np.arange(len(edge) - 1) + start
        m = k + len(edge)
        f += [np.stack([k, m, m + 1], 1), np.stack([k, m + 1, k + 1], 1)]
        start += 2 * len(edge)
    return [("amber", (np.concatenate(v).astype(np.float32), np.concatenate(f).astype(np.int32)))]


def star(o):
    """Hering 2020, type ASG: the finest star, 16 raised wedges."""
    n, tall, foot, side = 16, 1, 4, 40              # all stated
    half = side / 2

    def sd(X, Y, Z):
        R, t = np.hypot(X, Y), np.arctan2(Y, X)
        off = np.abs(np.mod(t / (2 * PI) * n, 1) - .5) - .25     # below 0 inside a wedge; in turns of a wedge
        edge = R * np.sin(np.clip(off * 2 * PI / n, -.5, .5))    # distance from the side of the wedge
        d = np.minimum(np.maximum(edge, Z - foot - tall), Z - foot)
        return np.maximum(np.maximum(d, np.maximum(np.abs(X), np.abs(Y)) - half), -Z)
    return [("amber", body("star", (-half - .2, -half - .2, 0), (half + .2, half + .2, foot + tall + .2), .055, sd))]


def slab(o):
    """Cerjan et al. 2021: a plate between crossed rods, with a grating above and below."""
    a = 1                                           # stated: from rod to rod, and from layer to layer
    n = o.get("n", 14)                              # chosen: rods along a side (the real crystal: 1 mm)
    L = n * a / 2
    rows = [("x", 2, .8, 0, 4), ("y", 1, .5, 3.6, 5), ("x", 1, .5, 4.6, 6),      # stated: widths and heights; computed: places
            ("x", 1, .5, 6.6, 8), ("y", 1, .5, 7.6, 9), ("x", 2, .8, 8.6, 10)]
    r = .07

    def bars(P, Q, Z, period, wide, z0, z1):
        k = np.mod(P + L, period) - period / 2       # one bar in the middle of every period
        return np.maximum(rod2(k, Z - (z0 + z1) / 2, wide / 2, (z1 - z0) / 2, r), np.abs(Q) - L)

    def part(lo, hi, which):
        def sd(X, Y, Z):
            d = None
            for along, period, wide, z0, z1 in which:
                q = bars(Y, X, Z, period, wide, z0, z1) if along == "x" else bars(X, Y, Z, period, wide, z0, z1)
                d = q if d is None else np.minimum(d, q)
            return np.maximum(d, -Z)
        return body("rods", (-L - .2, -L - .2, lo), (L + .2, L + .2, hi), .045, sd)
    plate = body("plate", (-L - .2, -L - .2, 5.5), (L + .2, L + .2, 7.1), .045, lambda X, Y, Z: box(X, Y, Z, (-L, L), (-L, L), (5.8, 6.8), .06))
    return [("amber", part(0, 5.8, rows[:3])), ("plate", plate), ("amber", part(6.6, 10.3, rows[3:]))]


def chiral(o):
    """Vaidya et al. 2020: every layer of rods is turned by 45 degrees against the one below."""
    a, wide, tall = 4, .7, 1                        # all stated: lattice constant, width and height of a rod
    cells, layers = o.get("cells", 3), o.get("layers", 12)     # chosen (the real crystal: 250 cells wide, 80 layers)
    L = cells * a / 2

    def sd(X, Y, Z):
        d = None
        for m in range(layers):
            k = m % 4
            P = (Y, (Y - X) / math.sqrt(2), X, (X + Y) / math.sqrt(2))[k]
            period = a if k % 2 == 0 else a / math.sqrt(2)       # stated
            q = np.mod(P + (L if k % 2 == 0 else 0) + period / 2, period) - period / 2
            c = rod2(q, Z - (m + .5) * tall, wide / 2, tall / 2 + .04, .1)
            d = c if d is None else np.minimum(d, c)
        edge = np.maximum(np.abs(X), np.abs(Y)) - L - wide / 2
        return np.maximum(np.maximum(d, edge), -Z)
    return [("amber", body("rods", (-L - .6, -L - .6, 0), (L + .6, L + .6, layers + .3), .055, sd))]


def dots(o):
    """Kühl et al. 2026: flat dots of nickel, which stood in an array."""
    d, tall = 10, .6                                # stated
    n, apart = o.get("n", 3), o.get("apart", 16)    # chosen
    L = (n - 1) * apart / 2 + d / 2

    def sd(X, Y, Z):
        k = np.hypot(np.mod(X + (n - 1) * apart / 2 + apart / 2, apart) - apart / 2, np.mod(Y + (n - 1) * apart / 2 + apart / 2, apart) - apart / 2)
        return np.maximum(rod2(k, Z - tall / 2 + .5, d / 2, tall / 2 + .5, .08), -Z)
    return [("nickel", body("dots", (-L - .3, -L - .3, 0), (L + .3, L + .3, tall + .2), .05, sd))]


def antenna(o):
    """Dix et al. 2022: the antenna on the end face of a fibre. The outline stands in assets/showcase-data.js, for the 3D view too."""
    js = "global.window={};const S=require(process.argv[1]);console.log(JSON.stringify(S.entries.find(e=>e.id==='omega-antenna').shape))"
    parts = json.loads(subprocess.run(["node", "-e", js, str(ROOT / "assets" / "showcase-data.js")], check=True, capture_output=True, text=True).stdout)["parts"]
    out = []
    for p in parts:
        for ring in p["outline"]:                   # convex pieces, counter-clockwise
            q = np.array(ring, float)
            mid, n = q.mean(0), len(q)
            v = np.concatenate([np.c_[q, np.full(n, p["z"][0])], np.c_[q, np.full(n, p["z"][1])], [[*mid, p["z"][1]]]])
            f = [(i, (i + 1) % n, n + (i + 1) % n) for i in range(n)] + [(i, n + (i + 1) % n, n + i) for i in range(n)] + [(n + i, n + (i + 1) % n, 2 * n) for i in range(n)]
            out.append((p["look"], (v.astype(np.float32), np.array(f, np.int32))))
    return out


SHAPES = {"waveguide-couplers": coupler, "y-splitter": splitter, "zigzag": zigzag, "diamond-chain": diamonds, "quadrupole": quadrupole,
          "silver-helices": helices, "hero": helices, "radial-sine": sine, "siemens-star": star, "slab-in-woodpile": slab,
          "chiral-woodpile": chiral, "nickel-dot": dots, "omega-antenna": antenna}
FLAT = {"radial-sine", "omega-antenna"}             # meshes with sharp edges of their own


# --------------------------------------------------------------------------------- the materials
def look(kind, p):
    if kind == "amber":
        return scene.polymer(p["tint"], p["rough"], p["ior"], p["haze"], p["tone"])
    if kind == "plate":                             # the plate of the crystal: the same polymer, coloured, so that the eye finds it
        return scene.polymer(.02, .12, p["ior"], p.get("plate", .9), (.03, .32, 1))
    if kind == "clear":                             # weakly written polymer: tinted, and it bends no light
        return scene.polymer(p.get("veil", .012), .06, 1.004, p.get("veil_haze", .07), (1, .62, .25))
    if kind == "core":                              # blue: here light runs (as in the pictures of modules 19 and 20)
        return scene.cored(p.get("shine", .35), (.02, .22, 1))
    if kind in ("silver", "nickel", "wire"):         # a sawn and polished wire end is a little duller than the grown silver
        return scene.metal("nickel" if kind == "nickel" else "silver", p["rough"] + (.12 if kind == "wire" else 0))
    if kind == "glass":
        return scene.principled("glass", Base_Color=(.02, .07, .24, 1), IOR=1.46, Roughness=.2)[0]
    if kind == "light":                             # the core of the fibre, lit
        return scene.principled("light", Base_Color=(.1, .8, .35, 1), Emission_Color=(.12, 1, .42, 1), Emission_Strength=p.get("lamp", 1.6), Roughness=.4)[0]
    if kind == "resin":                             # the epoxy of the sensor head
        return scene.principled("resin", Base_Color=(.02, .025, .036, 1), Roughness=.55)[0]
    raise SystemExit("no such look: " + kind)


def build(name, p, W, H):
    parts = SHAPES[name](p)
    allv = np.concatenate([v for _, (v, _) in parts])
    mid = (allv.min(0) + allv.max(0)) / 2
    mid[2] = 0
    bpy.ops.wm.read_factory_settings(use_empty=True)
    looks, obs = {}, []
    for i, (kind, (v, f)) in enumerate(parts):
        ob = scene.mesh(f"part {i}", (v - mid).astype(np.float32), f)
        ob.data.materials.append(looks.setdefault(kind, look(kind, p)))
        ob.data.set_sharp_from_angle(angle=math.radians(p.get("sharp", 50)))
        obs.append(ob)
    seen = allv - mid
    if p.get("frame"):                              # the picture is framed round this part only: (x0, x1, y0, y1)
        a, b, c, d = p["frame"]
        seen = seen[(seen[:, 0] + mid[0] >= a) & (seen[:, 0] + mid[0] <= b) & (seen[:, 1] + mid[1] >= c) & (seen[:, 1] + mid[1] <= d)]
    size = seen.max(0) - seen.min(0)
    R = float(np.linalg.norm(size)) / 2
    if p["floor"] != "none":
        scene.floor(p["floor"], R, p["glow"], p["slide"], p["bed"])
    scene.studio(p, R, Vector((0, 0, float(size[2]) * .4)))
    scene.world(p)
    scene.camera(p, seen, W, H, size[2])
    return obs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("id"); ap.add_argument("out")
    ap.add_argument("--size", default="640x360"); ap.add_argument("--spp", type=int, default=40)
    ap.add_argument("--set", action="append", default=[], help="key=value over the preset, as a Python literal")
    ap.add_argument("--frames", type=int, default=0); ap.add_argument("--deg", type=float, default=90); ap.add_argument("--only", default="")
    a = ap.parse_args()
    W, H = map(int, a.size.split("x"))
    p = presets.drawn(a.id)
    scene.override(p, a.set)
    obs = build(a.id, p, W, H)
    scene.settings(W, H, a.spp, p["exposure"])
    sc = bpy.context.scene
    if not a.frames:
        t = time.time()
        sc.render.filepath = os.path.abspath(a.out)
        bpy.ops.render.render(write_still=True)
        print(f"{a.id}: {time.time() - t:.0f} s")
        return
    folder = Path(a.out).resolve(); folder.mkdir(parents=True, exist_ok=True)      # a turntable, as in scene.py
    first, last = map(int, a.only.split(":")) if a.only else (0, a.frames)
    for i in range(first, last):
        png = folder / f"{i:04d}.png"
        if png.exists():
            continue
        t = time.time()
        for ob in obs:
            ob.rotation_euler = (0, 0, math.radians(a.deg) * i / a.frames)
        tmp = folder / f"part{first}.png"
        sc.render.filepath = str(tmp)
        bpy.ops.render.render(write_still=True)
        tmp.rename(png)
        print(f"frame {i}: {time.time() - t:.1f} s", flush=True)


if __name__ == "__main__":
    main()
