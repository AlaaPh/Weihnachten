"""The picture "being written": the chiral woodpile halfway through its fifth layer, inside liquid resist.

    node tools/blender/field.js chiral-woodpile --name writing --until 0.54467 --cell 0.05
    python tools/blender/writing.py <out.png> [--size 1600x900] [--spp 200] [--cache <folder>]

From the simulator: the shape, the place of the focus at that moment. Computed: the half angle of the
light cone, asin(NA / n) = asin(1.4 / 1.52) = 67 degrees, opening upward because the objective dips in from
above, and again downward behind the focus. An illustration: that the near-infrared beam can be seen,
its colour, how fast its brightness falls, and the size of the bright core (see README.md).
"""
import argparse, json, math, os, sys, time
from pathlib import Path
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, str(Path(__file__).resolve().parent))
import presets, scene

NA, N_RESIST = 1.4, 1.52
LASER = (1.0, .027, .114)           # --laser of the site, #ff2e5f, as linear light
P = dict(presets.BASE, id="writing", az=40, el=14, lens=60, fill=(.62, .6), at=(.5, .66), dof=.3, focus=.85, floor="none", dark=(.0085, .0066, .0098),
         tint=1.1, rough=.10, back=2.0, rim=1.7, key=.8, top=1.6, lift=46, glow=0,
         fall=1.8, beam=.36, halo=.10, veil=.6, reach=30.0, core=1.6, lamp=500.0, ior=1.3, shine=.025)


def beam(p, focus, half, W, H, tree):
    """The light along every line of sight, summed from the camera: a double cone with its tip in the focus.

    The power through a sphere around the focus is the same at every distance, so the brightness falls as
    1 / r^2 (p['fall'] is the exponent used). Around the focus the two-photon glow is added, about the
    intensity squared. The light behind the structure is dimmed by p['veil']; it is not bent, because in the
    resist polymer and liquid have almost the same index. Returns linear RGB, H x W x 3, first row on top.
    """
    sc = bpy.context.scene
    cam = sc.camera
    corner = [np.array(q) for q in cam.data.view_frame(scene=sc)]           # top right, bottom right, bottom left, top left
    turn = np.array(cam.matrix_world.to_3x3())
    eye = np.array(cam.location) - np.array(focus)
    right, down, start = corner[0] - corner[3], corner[2] - corner[3], corner[3]
    depth = np.full((H, W), np.inf, np.float32)
    out = np.zeros((H, W, 3), np.float32)
    cos_half = math.cos(half)
    u = np.linspace(-1, 1, 181, dtype=np.float32)
    for y in range(H):
        for jy, jx in ((.25, .25), (.25, .75), (.75, .25), (.75, .75)):
            q = start + down * ((y + jy) / H) + right * ((np.arange(W) + jx) / W)[:, None]
            d = q @ turn.T
            d /= np.linalg.norm(d, axis=1)[:, None]
            if jy == jx == .25:
                for x in range(W):
                    hit = tree.ray_cast(cam.location, Vector(d[x]))
                    depth[y, x] = hit[3] if hit[3] is not None else np.inf
            near = -(d @ eye)                                               # the point next to the focus
            miss = np.sqrt(np.maximum((eye @ eye) - near ** 2, 1e-6))
            s = near[:, None] + np.maximum(miss, .05)[:, None] * np.sinh(u * np.arcsinh(45 / np.maximum(miss, .05))[:, None])
            pos = eye + d[:, None, :] * s[..., None]
            r = np.sqrt((pos ** 2).sum(-1))
            inside = (np.abs(pos[..., 2]) > r * cos_half) & (pos[..., 2] > -focus.z) & (s > 0)
            fade = np.clip(1 - r / p["reach"], 0, 1) ** 1.5
            cone = p["beam"] * inside * fade / (r ** p["fall"] + .25)
            halo = p["halo"] / (r ** 3.4 + .03) * np.clip(1 - r / 4, 0, 1)
            seen = np.where(s < depth[y][:, None], 1.0, p["veil"])
            w = np.gradient(s, axis=1)
            for value, color in ((cone, LASER), (halo, (1.0, .12, .19))):
                out[y] += .25 * (value * seen * w).sum(1)[:, None] * np.array(color, np.float32)
    return out


def core(focus, p):
    """The focus: an ellipsoid of the voxel's shape (0.2 by 0.6 µm at NA 1.4), glowing, and its halo."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1, location=focus)
    ob = bpy.context.object; ob.scale = (.10, .10, .30)
    m, t, out = scene.new_material("core")
    e = t.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value, e.inputs["Strength"].default_value = (1, .50, .55, 1), 30 * p["core"]
    t.links.new(e.outputs[0], out.inputs["Surface"]); ob.data.materials.append(m)
    ob.visible_shadow = False
    lamp = bpy.data.lights.new("focus", "POINT"); lamp.color, lamp.energy, lamp.shadow_soft_size = LASER, p["lamp"], .15
    lo = bpy.data.objects.new("focus", lamp); lo.location = focus
    bpy.context.scene.collection.objects.link(lo)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--size", default="640x360"); ap.add_argument("--spp", type=int, default=64)
    ap.add_argument("--cache", default=str(scene.HERE / "cache")); ap.add_argument("--set", action="append", default=[])
    a = ap.parse_args()
    W, H = map(int, a.size.split("x"))
    p = dict(P)
    scene.override(p, a.set)
    ob, v, R, mid, info = scene.build(p, Path(a.cache), W, H)
    # the hardened polymer is drawn with a larger index step than it has in the resist, and it glows a little
    m = scene.polymer(p["tint"], p["rough"], p["ior"])
    t = m.node_tree
    out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
    absorb = out.inputs["Volume"].links[0].from_node
    glow, add = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeAddShader")
    glow.inputs["Color"].default_value, glow.inputs["Strength"].default_value = (1, .56, .12, 1), p["shine"]
    t.links.new(absorb.outputs[0], add.inputs[0]); t.links.new(glow.outputs[0], add.inputs[1])
    t.links.new(add.outputs[0], out.inputs["Volume"])
    ob.data.materials.clear(); ob.data.materials.append(m)
    focus = Vector([float(q) for q in np.array(info["focus"]) - mid])
    core(focus, p)
    scene.settings(W, H, a.spp, p["exposure"])
    sc = bpy.context.scene
    t0 = time.time()
    raw = Path(a.out).resolve().with_suffix(".exr")
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.filepath = str(raw)
    bpy.ops.render.render(write_still=True)
    tree = BVHTree.FromPolygons(v.tolist(), info["faces"].tolist())
    img = bpy.data.images.load(str(raw))
    px = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
    px[..., :3] += beam(p, focus, math.asin(NA / N_RESIST), W, H, tree)[::-1]
    done = bpy.data.images.new("done", W, H, float_buffer=True)
    done.pixels.foreach_set(px.ravel())
    sc.render.image_settings.file_format = "PNG"
    done.save_render(os.path.abspath(a.out), scene=sc)
    print(f"writing: {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
