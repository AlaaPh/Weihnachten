"""The pictures of modules 19 and 20: a hollow waveguide block, cut open, with some of its channels filled.

    python tools/blender/infiltration.py <out.png> [--size 1600x900] [--spp 96] [--cache <folder>] [--full]

The block is a job of assets/lab/channels.js, computed by the site's simulator (field.js). The cut is made
by this script, through the middle of one column of channels. The filled cores are drawn: cylinders on the axes of
the channels, with a curved front where the liquid still moves. Their blue is chosen; SU-8 is nearly clear.
"""
import argparse, json, math, os, subprocess, sys, time
from pathlib import Path
import numpy as np
import bpy
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import presets, scene

HERE = Path(__file__).resolve().parent
NAME = "waveguide-infiltration"
PARAMS = {"set": "weak", "cols": 4, "rows": 4, "height": 7, "helix": False}
CELL = .045
COLUMN = 3                                  # the cut runs through this column of channels
# how far each channel is filled, by its number (4 per row); the others stay empty
FILL = {3: 1, 7: .55, 15: 1, 2: 1, 14: 1}      # none behind the empty one, 11: it would shine through


def block(cache):
    """The numbers of the block, and its dose field (made once, kept in the cache)."""
    js = ("const C=require(process.argv[1]),d=C.design(JSON.parse(process.argv[2]));"
          "console.log(JSON.stringify({id:process.argv[3],title:'',script:d.script(),sim:{objective:C.objective,resist:C.resist},"
          "ok:d.ok,cols:d.params.cols,channels:d.channels.map(c=>({n:c.number,x:c.x,y:c.y,r:c.radius,col:c.col+1})),z:[d.block[0][2],d.block[1][2]]}))")
    lib = HERE.parents[1] / "assets" / "lab" / "channels.js"
    text = subprocess.run(["node", "-e", js, str(lib), json.dumps(PARAMS), NAME], check=True, capture_output=True, text=True).stdout
    design = json.loads(text)
    assert design["ok"]
    job = cache / f"{NAME}.job.json"
    if not (cache / f"{NAME}.f32").exists() or not job.exists() or job.read_text() != text:
        job.write_text(text)
        subprocess.run(["node", str(HERE / "field.js"), NAME, "--job", str(job), "--cell", str(CELL), "--out", str(cache)], check=True)
    return design


def core(name, x, y, z0, z1, r, open_front, around=96):
    """A filled channel: a cylinder; its front is curved when the liquid has not reached the end."""
    wet = math.cos(math.radians(25))
    big = r / wet
    rings = [(0.0, z0), (r * .97, z0), (r, z0 + .03)]
    if open_front:                          # the liquid wets the wall: its edge is ahead of its middle
        for k in range(17):
            q = r * (1 - k / 16)
            rings.append((q, z1 - (math.sqrt(big * big - q * q) - math.sqrt(big * big - r * r))))
    else:
        rings += [(r, z1 - .03), (r * .97, z1), (0.0, z1)]
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)
    v = np.array([(x + q * c, y + q * s, z) for q, z in rings for c, s in zip(np.cos(a), np.sin(a))], np.float32)
    f = []
    for k in range(len(rings) - 1):
        for i in range(around):
            p, q = k * around + i, k * around + (i + 1) % around
            f += [(p, q, p + around), (q, q + around, p + around)]
    return scene.mesh(name, v, np.array(f, np.int32))


def blue():
    """Clear, with a strong colour and a little light of its own, so that a filled channel is seen at once."""
    m, t, out, p = scene.principled("core", Transmission_Weight=.25, IOR=1.59, Roughness=.08)
    p.inputs["Emission Color"].default_value = (.05, .42, 1, 1)
    p.inputs["Emission Strength"].default_value = .3
    p.inputs["Base Color"].default_value = (.06, .5, 1, 1)
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--size", default="640x360"); ap.add_argument("--spp", type=int, default=48)
    ap.add_argument("--cache", default=str(HERE / "cache")); ap.add_argument("--set", action="append", default=[])
    ap.add_argument("--full", action="store_true", help="every channel is filled: the finished waveguide array")
    a = ap.parse_args()
    W, H = map(int, a.size.split("x"))
    p = presets.get(NAME)
    scene.override(p, a.set)
    cache = Path(a.cache)
    d = block(cache)
    cut = next(c["x"] for c in d["channels"] if c["col"] == COLUMN)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    v, f, mid, info = scene.surface(cache, NAME, p["smooth_nm"], p["rounds"], cut)
    body = scene.mesh("structure", v, f)
    body.data.materials.append(scene.polymer(p["tint"], p["rough"], p["ior"], p["haze"], p["tone"]))
    scene.grind(body, info["cut"], p)
    liquid = blue()
    z0, z1 = d["z"]
    for c in d["channels"]:
        u = 1 if a.full else FILL.get(c["n"], 0)
        if u and c["col"] <= COLUMN:
            ob = core(f"core {c['n']}", c["x"] - mid[0], c["y"] - mid[1], z0 + .02, z0 + u * (z1 - z0) - (.02 if u == 1 else 0), c["r"] * p["core"], u < 1)
            ob.data.materials.append(liquid)
    size = v.max(0) - v.min(0)
    R = float(np.linalg.norm(size)) / 2
    scene.floor("glass", R, p["glow"])
    scene.studio(p, R, Vector((0, 0, float(size[2]) * .4)))
    scene.world(p)
    scene.camera(p, v, W, H, size[2])
    scene.settings(W, H, a.spp, p["exposure"])
    sc = bpy.context.scene
    sc.render.filepath = os.path.abspath(a.out)
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"{NAME}: {time.time() - t:.0f} s")


if __name__ == "__main__":
    main()
