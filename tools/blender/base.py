"""The pictures of the two-liquid base (module 20): the whole sample while it fills, and the empty base from above.

    python tools/blender/base.py <out.png> [--size 1600x900] [--spp 96] [--empty] [--set key=value]

The printed parts, the channels and the way of the liquids come from assets/lab/base.js (DLWBase), rebuilt after
A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020. No size of the base is typed in here. Drawn by this script,
and chosen by us: the two drops, the curved surface of the liquids, the colours and the light.
"""
import argparse, json, math, os, subprocess, sys, time
from pathlib import Path
import numpy as np
import bpy
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import presets, scene

HERE = Path(__file__).resolve().parent
VOXEL = .35                     # µm: the parts are melted into one body on a grid of this size
FLOOR = .6                      # the glass; the parts reach into it, so there is no film of air below them
IOR_LIQUID = 1.59               # SU-8


def design():
    """Parts, channels and the map of the ways, from the one source of the geometry."""
    js = """const B=require(process.argv[1]),d=B.design("V4b",{cut:true}),f=B.flood(d),l=a=>Array.from(a,v=>Number.isFinite(v)?v:-1);
    const S={};d.table.forEach(r=>S[r.key]=r.value);
    console.log(JSON.stringify({sizes:S,block:d.block,parts:d.parts.map(p=>({id:p.id,kind:p.kind,p:p.mesh.points,f:p.mesh.faces})),
      channels:f.channels.map(c=>({x:c.x,y:c.y,r:c.radius,liquid:c.liquid})),grid:f.grid,solid:Array.from(f.solid,Number),A:l(f.dist.A),B:l(f.dist.B)}))"""
    lib = HERE.parents[1] / "assets" / "lab" / "base.js"
    return json.loads(subprocess.run(["node", "-e", js, str(lib)], check=True, capture_output=True, text=True).stdout)


# ------------------------------------------------------------------------------------ the polymer
def modify(ob, kind, **k):
    m = ob.modifiers.new(kind, kind)
    for key, val in k.items():
        setattr(m, key, val)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=m.name)


def prism(outline, z0, z1):
    n = len(outline)
    v = [(x, y, z) for z in (z0, z1) for x, y in outline]
    f = [(0, i + 1, i) for i in range(1, n - 1)] + [(n, n + i, n + i + 1) for i in range(1, n - 1)]
    for i in range(n):
        j = (i + 1) % n
        f += [(i, j, n + j), (i, n + j, n + i)]
    return np.array(v, np.float32), np.array(f, np.int32)


def half_block(d):
    """Half of the block, with the empty channels only. A filled channel has no wall of air: its liquid is
    drawn as a body inside the polymer, and light passes from one into the other as it does in the sample."""
    b, a = d["block"], np.linspace(np.pi / 2, 1.5 * np.pi, 257)
    ob = scene.mesh("block", *prism([(b["radius"] * math.cos(t), b["radius"] * math.sin(t)) for t in a], b["z0"], b["z1"]))
    for c in d["channels"]:
        if c["liquid"] in "AB" or c["x"] > 1e-6:
            continue
        a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
        tool = scene.mesh("tool", *prism([(c["x"] + c["r"] * math.cos(t), c["y"] + c["r"] * math.sin(t)) for t in a], b["z0"] - 1, b["z1"] + 1))
        modify(ob, "BOOLEAN", object=tool, operation="DIFFERENCE", solver="EXACT")
        bpy.data.objects.remove(tool)
    return ob


def polymer_body(d, with_block, rounds):
    """All printed parts as one body: the joints overlap, and no surface is left inside the polymer."""
    obs = [scene.mesh(p["id"], np.array(p["p"], np.float32), np.array(p["f"], np.int32)) for p in d["parts"] if p["kind"] != "block"]
    if with_block:
        obs.append(half_block(d))
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.object
    modify(ob, "REMESH", mode="VOXEL", voxel_size=VOXEL, use_smooth_shade=True)
    modify(ob, "TRIANGULATE")
    me = ob.data
    v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", v); v = v.reshape(-1, 3)
    f = np.empty(len(me.polygons) * 3, np.int32); me.polygons.foreach_get("vertices", f); f = f.reshape(-1, 3)
    bpy.data.objects.remove(ob)
    v = scene.taubin(v, f, rounds, .5, 0).astype(np.float32)     # rounds the edges by about 1 µm, as the writing spot does
    print(f"polymer: {len(v)} vertices, {np.round(v.min(0), 1)} to {np.round(v.max(0), 1)}")
    return scene.mesh("polymer", v, f), v


# ------------------------------------------------------------------------------------ the liquids
def relax(h, free, force, steps, q):
    """The surface of a liquid at rest: its curvature is everywhere the pressure divided by the surface tension
    (Young and Laplace), div(grad h / sqrt(1 + |grad h|^2)) = -force. Red-black over-relaxation on the grid."""
    j, i = np.indices(h.shape)
    colour = [free & ((i + j) % 2 == k) for k in (0, 1)]
    for n in range(steps):
        if n % 40 == 0:                             # the weights between neighbours, from the slope of the last round
            gy, gx = np.gradient(h, q)
            k = 1 / np.sqrt(1 + np.minimum(gx * gx + gy * gy, 9))
            e, w = (k + np.roll(k, -1, 1)) / 2, (k + np.roll(k, 1, 1)) / 2
            u, l = (k + np.roll(k, -1, 0)) / 2, (k + np.roll(k, 1, 0)) / 2
            total = e + w + u + l
        for c in colour:
            s = e * np.roll(h, -1, 1) + w * np.roll(h, 1, 1) + u * np.roll(h, -1, 0) + l * np.roll(h, 1, 0)
            h[c] += 1.95 * ((s[c] + force[c]) / total[c] - h[c])
    return h


def liquid(d, side, p):
    """One liquid: a drop on the glass at the mouth, the filled tunnel and its half of the ring room."""
    g, S = d["grid"], d["sizes"]
    pad = 180
    shape = (g["ny"], g["nx"])
    solid = np.pad(np.array(d["solid"], bool).reshape(shape), pad)
    wet = np.pad(np.array(d[side], np.float32).reshape(shape) >= 0, pad)
    q = g["cell"]
    x = g["x0"] + (np.arange(shape[1] + 2 * pad) - pad + .5) * q
    y = g["y0"] + (np.arange(shape[0] + 2 * pad) - pad + .5) * q
    X, Y = np.meshgrid(x, y)
    s = 1 if side == "A" else -1
    R = p["drop"]
    cy = S["tunnelEnd"] + p["ahead"] * R
    r = np.hypot(X, s * Y - cy)
    drop = (r < R) & ~solid
    free = (wet & ~solid & (s * Y < S["tunnelEnd"] + 4)) | drop
    # the rim: where the free surface ends, at a printed wall or on the glass
    near = free.copy()
    for _ in range(3):
        near |= np.roll(near, 1, 0) | np.roll(near, -1, 0) | np.roll(near, 1, 1) | np.roll(near, -1, 1)
    body = free | (near & solid)
    top, under = S["ringHeight"], d["block"]["z0"]
    room = np.hypot(X, Y) < S["blockRadius"]
    h = np.zeros_like(X)
    h[solid] = top - p["wet"]                       # the liquid wets the walls up to just below their edge
    h[room] = under + .5
    # the pressure: above that of the air in the drop, below it in the tunnel. This difference moves the liquid.
    t = np.clip((s * Y - (S["tunnelEnd"] - 25)) / 40, 0, 1); t = t * t * (3 - 2 * t)
    force = (t * p["push"] - (1 - t) * p["pull"]) * q * q
    h[drop] = 15
    under_block = room & (X < 1)
    move = free & ~under_block
    h[under_block] = under + .3                     # it touches the block from below
    relax(h, move, np.where(room, -p["pull"] * .25 * q * q, force), p["steps"], q)
    print(f"liquid {side}: drop {h[drop].max():.1f} um high, tunnel {h[free & (np.abs(X) < 1) & (np.abs(Y) < 180) & (np.abs(Y) > 60)].min():.1f} to {h[solid & body].max():.1f}")
    # the body between the glass and the surface
    ids = -np.ones(X.shape, np.int64)
    n = int(body.sum()); ids[body] = np.arange(n)
    a, b, c, e = ids[:-1, :-1], ids[:-1, 1:], ids[1:, 1:], ids[1:, :-1]
    full = (a >= 0) & (b >= 0) & (c >= 0) & (e >= 0)
    a, b, c, e = a[full], b[full], c[full], e[full]
    up = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, e], 1)])
    edges = np.concatenate([up[:, [0, 1]], up[:, [1, 2]], up[:, [2, 0]]])
    key = edges[:, 0] * n + edges[:, 1]
    rim = edges[~np.isin(key, edges[:, 1] * n + edges[:, 0])]
    v = np.stack([X[body], Y[body], h[body]], 1)
    for _ in range(12):                             # the steps of the grid at round walls
        z = np.zeros((n, 2)); k = np.zeros(n)
        for u, w in ((rim[:, 0], rim[:, 1]), (rim[:, 1], rim[:, 0])):
            np.add.at(z, u, v[w, :2]); np.add.at(k, u, 1)
        m = k > 0
        v[m, :2] += .5 * (z[m] / k[m, None] - v[m, :2])
    low = v.copy(); low[:, 2] = -1
    side_ = np.concatenate([np.stack([rim[:, 1], rim[:, 0], rim[:, 0] + n], 1), np.stack([rim[:, 1], rim[:, 0] + n, rim[:, 1] + n], 1)])
    return scene.mesh("liquid " + side, np.concatenate([v, low]).astype(np.float32), np.concatenate([up, up[:, ::-1] + n, side_]).astype(np.int32))


def core(c, z0, z1, around=48):
    """The liquid in one channel. At the open top it ends in a shallow hollow (it wets the wall)."""
    r = c["r"]
    rings = [(0, z0), (r, z0)] + [(r * (1 - k / 8), z1 - .35 * r * (1 - (1 - k / 8) ** 2)) for k in range(9)]
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)
    v = np.array([(c["x"] + q * i, c["y"] + q * j, z) for q, z in rings for i, j in zip(np.cos(a), np.sin(a))], np.float32)
    f = []
    for k in range(len(rings) - 1):
        for i in range(around):
            m, n = k * around + i, k * around + (i + 1) % around
            f += [(m, n, m + around), (n, n + around, m + around)]
    return scene.mesh("core", v, np.array(f, np.int32))


def ink(name, color, through, glow, ior):
    m, t, out, b = scene.principled(name, Base_Color=(*color, 1), Transmission_Weight=through, IOR=ior, Roughness=.03)
    b.inputs["Emission Color"].default_value = (*color, 1)
    b.inputs["Emission Strength"].default_value = glow
    return m


# ------------------------------------------------------------------------------------------ scene
def camera(p, W, H):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new("c"); ob = bpy.data.objects.new("c", cam)
    sc.collection.objects.link(ob); sc.camera = ob
    a, e = math.radians(p["az"]), math.radians(p["el"])
    dirn = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
    look = Vector(p["look"])
    D = p["wide"] * p["lens"] / 36                  # 'wide' µm fill the width of the picture at the point looked at
    ob.location = look + dirn * D
    ob.rotation_euler = dirn.to_track_quat("Z", "Y").to_euler()
    cam.lens, cam.sensor_width, cam.clip_start, cam.clip_end = p["lens"], 36, D / 1000, D * 100
    cam.shift_x, cam.shift_y = p["shift"]
    if p["dof"]:
        cam.dof.use_dof = True
        cam.dof.focus_distance = D - p["near"]
        cam.dof.aperture_fstop = p["lens"] / 1000 / (2 * D * math.tan(math.radians(p["dof"])))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--size", default="640x360"); ap.add_argument("--spp", type=int, default=32)
    ap.add_argument("--set", action="append", default=[]); ap.add_argument("--empty", action="store_true", help="the base alone, before the block and the liquids")
    a = ap.parse_args()
    W, H = map(int, a.size.split("x"))
    p = presets.get("infiltration-base-empty" if a.empty else "infiltration-base")
    scene.override(p, a.set)
    d = design()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob, v = polymer_body(d, not a.empty, p["rounds"])
    clear = scene.polymer(p["tint"], p["rough"])
    next(n for n in clear.node_tree.nodes if n.type == "VOLUME_ABSORPTION").inputs["Color"].default_value = (*p["amber"], 1)
    ob.data.materials.append(clear)
    if not a.empty:
        z0, z1 = d["block"]["z0"], d["block"]["z1"]
        for side in "AB":
            color, through, glow = p["ink" + side]
            free, inside = ink("liquid " + side, color, through, glow, IOR_LIQUID), ink("in polymer " + side, color, through * .5, glow, IOR_LIQUID / scene.IOR)
            body = liquid(d, side, p); body.data.materials.append(free)
            for c in d["channels"]:
                if c["liquid"] == side and c["x"] < 1e-6:
                    core(c, z0 - .5, z1 + .25).data.materials.append(inside)
    R = p["R"]
    floor = scene.floor("glass", R, p["glow"]); floor.location.z = FLOOR
    fade = next((n for n in floor.active_material.node_tree.nodes if n.type == "MAP_RANGE"), None)
    if fade:
        fade.inputs["From Min"].default_value, fade.inputs["From Max"].default_value = .15 * R, p["reach"] * R
    if p["glow"]:                                   # the lamp below the slide is warmer than in the other pictures: these walls are thin
        next(n for n in floor.active_material.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Color"].default_value = (*p["below"], 1)
    scene.studio(p, R, Vector((0, 0, p["aim"])))
    scene.world(p)
    camera(p, W, H)
    scene.settings(W, H, a.spp, p["exposure"])
    bpy.context.scene.cycles.max_bounces = p["bounces"]; bpy.context.scene.cycles.transmission_bounces = p["bounces"]
    bpy.context.scene.render.filepath = os.path.abspath(a.out)
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"{p['id']}: {time.time() - t:.0f} s")


if __name__ == "__main__":
    main()
