"""Path-traces one picture in Blender's Cycles from a dose field written by field.js.

    python tools/blender/scene.py <preset> <out.png> [--size 1600x900] [--spp 128] [--cache <folder>]
                                  [--frames N --deg 90 --only a:b]   (turntable: <out> is a folder)

Needs Python with bpy, numpy, scipy and scikit-image (see README.md). One scene unit is one µm.
"""
import argparse, ast, json, math, os, sys, time
from pathlib import Path
import numpy as np
import bpy, bmesh                   # bpy first: it brings bmesh along
from mathutils import Matrix, Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import presets

HERE = Path(__file__).resolve().parent
# Complex refractive index n + ik at 650, 550 and 450 nm: Johnson and Christy, Phys. Rev. B 6, 4370 (1972)
# for silver and Phys. Rev. B 9, 5056 (1974) for nickel, read from refractiveindex.info
METALS = {"silver": ((.052, .060, .040), (4.409, 3.597, 2.648)),
          "nickel": ((1.990, 1.921, 1.729), (4.209, 3.616, 2.944))}
IOR = 1.52                          # IP-Dip, and the substrate glass (assets/lab/MODEL.md)


# ------------------------------------------------------------------------------------------ mesh
def taubin(v, f, rounds, a=.5, b=-.53):
    """Taubin's filter: smooths a mesh without shrinking it. Takes away the ripple of the grid."""
    from scipy.sparse import coo_matrix, diags
    i = np.concatenate([f[:, 0], f[:, 1], f[:, 2]]); j = np.concatenate([f[:, 1], f[:, 2], f[:, 0]])
    m = coo_matrix((np.ones(len(i)), (i, j)), shape=(len(v),) * 2).tocsr()
    m = ((m + m.T) > 0).astype(np.float64)
    m = diags(1 / np.maximum(np.asarray(m.sum(1)).ravel(), 1)) @ m
    foot = v[:, 2] <= 0
    v = v.astype(np.float64)
    for _ in range(rounds):
        for k in (a, b):
            v = v + k * (m @ v - v)
            v[foot, 2] = 0
    return v


def cut_open(v, f, axis, place, side):
    """Cuts a closed body by a plane, takes one side away and closes the cut with a flat face.
    Gives the vertices, the triangles, and which triangles belong to the cut face."""
    k = "xyz".index(axis)
    me = bpy.data.meshes.new("cut")
    me.from_pydata(v.tolist(), [], f.tolist())
    bm = bmesh.new()
    bm.from_mesh(me)
    normal = [0, 0, 0]
    normal[k] = -side                                       # points to the side that is taken away
    at = [0, 0, 0]
    at[k] = place
    got = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=at, plane_no=normal, clear_outer=True)
    for face in bm.faces:
        face.material_index = 0
    rim = [e for e in got["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
    new = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=rim, normal=normal)
    for face in new["geom"]:
        if isinstance(face, bmesh.types.BMFace):
            face.material_index = 1
            if face.normal[k] * normal[k] < 0:
                face.normal_flip()
    bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 3])
    bm.to_mesh(me)
    bm.free()
    nv, nf, on = np.empty(len(me.vertices) * 3), np.empty(len(me.polygons) * 3, np.int64), np.empty(len(me.polygons), np.int32)
    me.vertices.foreach_get("co", nv); me.loops.foreach_get("vertex_index", nf); me.polygons.foreach_get("material_index", on)
    bpy.data.meshes.remove(me)
    return nv.reshape(-1, 3), nf.reshape(-1, 3), on > 0


def surface(cache, name, smooth_nm, rounds, cut=None, level=1.0, mid=None):
    """The surface dose = threshold as vertices, faces and normals, centred, standing on z = 0.
    cut: x in µm, or (axis, place, side that stays: -1 smaller, 1 larger); what lies beyond it is taken away, so that one sees into the structure.
    level: another dose than the threshold (the strongly written cores); mid: the centre of the first body, so that the second fits into it."""
    from scipy.ndimage import gaussian_filter
    from skimage.measure import marching_cubes
    info = json.loads((cache / f"{name}.json").read_text())
    nx, ny, nz = info["dims"]
    lo, hi = (np.array(v) for v in info["box"])
    cell = np.array(info["cell"])
    dose = np.fromfile(cache / f"{name}.f32", np.float32).reshape(nz, ny, nx).transpose(2, 1, 0)
    # the logarithm of the dose runs almost evenly through the surface; the filter takes away the grid
    dose = np.log(np.clip(dose / level, .05, 20))
    hard = np.count_nonzero(dose >= 0)
    dose = gaussian_filter(dose, smooth_nm / 1000 / cell, mode="nearest")
    # a filter makes thin lines thinner; the contour is moved so that the hardened volume stays the same
    dose -= np.partition(dose.ravel(), dose.size - hard)[dose.size - hard]
    dose = np.pad(dose, 1, constant_values=-3)
    v, f, _, _ = marching_cubes(dose, 0.0, spacing=tuple(cell))
    v = v - cell + lo
    v[:, 2] = np.maximum(v[:, 2], 0)                        # the flat foot on the glass
    v = taubin(v, f, rounds)
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if np.einsum("ij,ij->i", a, np.cross(b, c)).sum() < 0:
        f = f[:, ::-1]
    info["cut"] = np.zeros(len(f), bool)
    if cut is not None:
        v, f, info["cut"] = cut_open(v, f, *(cut if isinstance(cut, (tuple, list)) else ("x", cut, -1)))
    if mid is None:
        mid = (v.min(0) + v.max(0)) / 2
        mid[2] = 0
    v -= mid
    print(f"{name}: {len(v)} vertices, size {np.round(v.max(0) - v.min(0), 2)} um")
    return v.astype(np.float32), f.astype(np.int32), mid, info


def mesh(name, v, f):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set("co", v.ravel())
    me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ------------------------------------------------------------------------------------- materials
def new_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out = t.nodes.new("ShaderNodeOutputMaterial")
    return m, t, out


def principled(name, **k):
    m, t, out = new_material(name)
    p = t.nodes.new("ShaderNodeBsdfPrincipled")
    for key, val in k.items():
        p.inputs[key.replace("_", " ")].default_value = val
    t.links.new(p.outputs[0], out.inputs["Surface"])
    return m, t, out, p


def volume(m, tint):
    """The amber colour: absorption per µm."""
    ab = m.node_tree.nodes.new("ShaderNodeVolumeAbsorption")
    ab.inputs["Color"].default_value = (1, .73, .12, 1)
    ab.inputs["Density"].default_value = tint
    return ab.outputs[0]


def polymer(tint, rough, ior=IOR, haze=0, tone=(.95, .62, .26)):
    """Clear polymer with the amber colour inside. haze: share of the light that its surface scatters like a matte
    body of the colour `tone`; it makes openings and edges easier to read."""
    m, t, out, glass = principled("polymer", Base_Color=(1, 1, 1, 1), Transmission_Weight=1.0, IOR=ior, Roughness=rough)
    t.links.new(volume(m, tint), out.inputs["Volume"])
    if haze:
        mix, matt = t.nodes.new("ShaderNodeMixShader"), t.nodes.new("ShaderNodeBsdfDiffuse")
        matt.inputs["Color"].default_value = (*tone, 1)
        mix.inputs[0].default_value = haze
        t.links.new(glass.outputs[0], mix.inputs[1]); t.links.new(matt.outputs[0], mix.inputs[2])
        t.links.new(mix.outputs[0], out.inputs["Surface"])
    return m


def grind(ob, on, p):
    """The cut face gets its own material, matte like a face that was ground flat, and a sharp edge."""
    me = ob.data
    me.materials.append(polymer(p["tint"], .35, p["ior"], p["ground"], p["face"]))
    me.polygons.foreach_set("material_index", on.astype(np.int32))
    me.polygons.foreach_set("use_smooth", ~on)
    me.set_sharp_from_angle(angle=math.radians(50))


def cored(shine, tone=(1, .40, .035)):
    """A core inside a clear block: a solid amber body with a little light of its own. The polymer is the same as around it
    (the two indices differ by less than 0.01), so in reality the eye sees nothing there."""
    return principled("core", Base_Color=(*tone, 1), Roughness=.5, Specular_IOR_Level=0, Transmission_Weight=0,
                      Emission_Color=(*tone, 1), Emission_Strength=shine)[0]


def metal(kind, rough):
    m, t, out = new_material(kind)
    b = t.nodes.new("ShaderNodeBsdfMetallic")
    b.fresnel_type = "PHYSICAL_CONDUCTOR"
    b.inputs["IOR"].default_value, b.inputs["Extinction"].default_value = METALS[kind]
    b.inputs["Roughness"].default_value = rough
    t.links.new(b.outputs[0], out.inputs["Surface"])
    return m


def floor(kind, R, glow, rough=.07, bed=(.004, .005, .009)):
    bpy.ops.mesh.primitive_circle_add(vertices=256, radius=R * 60, fill_type="NGON")
    ob = bpy.context.object
    ob.location.z = .004 * R        # the structure reaches into it: optical contact, no gap of air
    if kind == "mirror":          # the mirror of the micro-cavity: reflects most of the light
        m = principled("mirror", Base_Color=(.20, .215, .26, 1), Metallic=1.0, Roughness=.05)[0]
    else:                           # clean glass above darkness
        m, t, out, b = principled("glass", Base_Color=(*bed, 1), Roughness=rough, IOR=IOR)
        if glow:                    # a lamp under the slide, as in a transmitted-light microscope: it is
            N, L = t.nodes, t.links  # seen only through the structure, not on the bare glass
            path, geo, ln = N.new("ShaderNodeLightPath"), N.new("ShaderNodeNewGeometry"), N.new("ShaderNodeVectorMath")
            ln.operation = "LENGTH"
            L.new(geo.outputs["Position"], ln.inputs[0])
            fade = N.new("ShaderNodeMapRange"); fade.interpolation_type = "SMOOTHERSTEP"
            for k, val in (("From Min", .5 * R), ("From Max", 2.2 * R), ("To Min", glow), ("To Max", 0)):
                fade.inputs[k].default_value = val
            L.new(ln.outputs["Value"], fade.inputs["Value"])
            mul = N.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
            L.new(fade.outputs["Result"], mul.inputs[0]); L.new(path.outputs["Is Transmission Ray"], mul.inputs[1])
            L.new(mul.outputs[0], b.inputs["Emission Strength"])
            b.inputs["Emission Color"].default_value = (1, .95, .88, 1)
    ob.data.materials.append(m)
    return ob


# ----------------------------------------------------------------------------------------- light
def softbox(R, target, az, el, dist, w, h, power, color, feather=.55):
    """A lamp panel of w by h (in units of R) facing the structure, bright in the middle, soft at its
    edges like a real diffuser: its mirror image in metal and glass then has no hard border."""
    bpy.ops.mesh.primitive_plane_add(size=1)
    ob = bpy.context.object
    ob.scale = (w * R, h * R, 1)
    a, e = math.radians(az), math.radians(el)
    ob.location = target + R * dist * Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
    ob.rotation_euler = (target - ob.location).to_track_quat("Z", "Y").to_euler()
    m, t, out = new_material("softbox")
    N, L = t.nodes, t.links
    uv, sep, em = N.new("ShaderNodeUVMap"), N.new("ShaderNodeSeparateXYZ"), N.new("ShaderNodeEmission")
    L.new(uv.outputs[0], sep.inputs[0])

    def math_(op, x, y=0.0):
        n = N.new("ShaderNodeMath"); n.operation = op
        for i, q in enumerate((x, y)):
            if hasattr(q, "node"): L.new(q, n.inputs[i])
            else: n.inputs[i].default_value = q
        return n.outputs[0]

    fall = None
    for axis in ("X", "Y"):         # 1 in the middle, 0 at the edge, smooth in between
        edge = math_("SUBTRACT", .5, math_("ABSOLUTE", math_("SUBTRACT", sep.outputs[axis], .5)))
        n = N.new("ShaderNodeMapRange"); n.interpolation_type = "SMOOTHERSTEP"
        n.inputs["From Max"].default_value = .5 * feather
        L.new(edge, n.inputs["Value"])
        fall = n.outputs["Result"] if fall is None else math_("MULTIPLY", fall, n.outputs["Result"])
    front = math_("SUBTRACT", 1.0, N.new("ShaderNodeNewGeometry").outputs["Backfacing"])
    L.new(math_("MULTIPLY", math_("MULTIPLY", fall, front), power), em.inputs["Strength"])
    em.inputs["Color"].default_value = (*color, 1)
    L.new(em.outputs[0], out.inputs["Surface"])
    ob.data.materials.append(m)
    ob.visible_camera = False
    return ob


def studio(p, R, target):
    """Dark field: the lamps stand outside the picture and only what the structure bends or mirrors
    towards the camera is bright. az is counted from the camera."""
    a = p["az"] + p["light"]
    cool, warm, white = (.50, .66, 1), p["warm"], (1, .97, .93)
    if p["material"] == "polymer":
        softbox(R, target, a + 180, p["el"] + p["lift"], 4.4, 8.0, 3.2, 6 * p["back"], (.80, .88, 1), 1.0)
        softbox(R, target, a - 98, 16, 3.6, 2.2, 4.6, 9 * p["rim"], cool, .9)
        softbox(R, target, a + 98, 16, 3.6, 2.2, 4.6, 8 * p["rim"], warm, .9)
        softbox(R, target, a + 160, 80, 4.2, 4.5, 2.0, 4 * p["top"], white, .9)
        softbox(R, target, a + p["side"], 52, 5.0, 2.0, 2.0, 3.0 * p["key"], white, .9)
    else:
        softbox(R, target, a - 105, 22, 3.4, 3.6, 5.0, 5.0 * p["rim"], cool, 1.0)
        softbox(R, target, a + 100, 20, 3.4, 2.6, 5.0, 5.0 * p["rim"], warm, 1.0)
        softbox(R, target, a - 35, 62, 4.4, 5.0, 2.4, 3.2 * p["key"], white, 1.0)
        softbox(R, target, a + 5, 16, 5.0, 11.0, 6.0, .30 * p["key"], (.80, .88, 1), 1.0)
        softbox(R, target, a + 175, p["el"] + p["lift"] - 9, 4.4, 6.5, 2.2, 5.0 * p["back"], (.85, .91, 1), 1.0)


def world(p):
    """Dark for the camera; for reflections and refraction a soft dome, brighter towards the zenith."""
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    t = w.node_tree
    N, L = t.nodes, t.links
    ramp, tc, sep = N.new("ShaderNodeValToRGB"), N.new("ShaderNodeTexCoord"), N.new("ShaderNodeSeparateXYZ")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0, (*p["dark"], 1)
    e[1].position, e[1].color = 1, (.17, .20, .27, 1)
    mid = e.new(.22); mid.color = (.022, .027, .048, 1)
    L.new(tc.outputs["Generated"], sep.inputs[0]); L.new(sep.outputs["Z"], ramp.inputs[0])
    L.new(ramp.outputs[0], N["Background"].inputs[0])


# ---------------------------------------------------------------------------------------- camera
def camera(p, v, W, H, target_z):
    """Places the camera so that the structure fills the share p['fill'] and sits at p['at']."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new("c")
    ob = bpy.data.objects.new("c", cam)
    sc.collection.objects.link(ob)
    sc.camera = ob
    a, e = math.radians(p["az"]), math.radians(p["el"])
    d = np.array((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
    right = np.array((-math.sin(a), math.cos(a), 0))
    up = np.cross(d, right)
    pts = v[:: max(1, len(v) // 40000)]
    x, y, z = pts @ right, pts @ up, pts @ d
    if p["spin"]:                   # a turntable: the frame must hold every angle
        r = np.hypot(pts[:, 0], pts[:, 1]).max()
        ring = np.array([(r * math.cos(q), r * math.sin(q), h) for q in np.linspace(0, 2 * math.pi, 90) for h in (0, v[:, 2].max())])
        x, y, z = ring @ right, ring @ up, ring @ d
    tan = 36 / p["lens"]            # picture width at distance 1
    fw, fh = p["fill"][0], p["fill"][1] * H / W
    lo, hi = 0.0, 1e4
    for _ in range(80):             # the smallest distance at which it fits
        D = (lo + hi) / 2
        depth = D - z
        ok = depth.min() > 0
        if ok:
            u, w = x / depth / tan, y / depth / tan
            ok = u.max() - u.min() <= fw and w.max() - w.min() <= fh
        lo, hi = (lo, D) if ok else (D, hi)
    D = hi
    u, w = x / (D - z) / tan, y / (D - z) / tan
    cam.shift_x = (u.max() + u.min()) / 2 - (p["at"][0] - .5)
    cam.shift_y = (w.max() + w.min()) / 2 + (p["at"][1] - .5) * H / W
    cam.lens, cam.sensor_width, cam.clip_start, cam.clip_end = p["lens"], 36, D / 1000, D * 100
    ob.location = Vector(d * D)
    ob.rotation_euler = Vector(d).to_track_quat("Z", "Y").to_euler()
    if p["dof"]:
        cam.dof.use_dof = True
        cam.dof.focus_distance = D - z.max() * p["focus"]
        radius = D * math.tan(math.radians(p["dof"]))
        cam.dof.aperture_fstop = p["lens"] / 1000 / (2 * radius)
    return ob, D


# ---------------------------------------------------------------------------------------- render
def settings(W, H, spp, exposure):
    sc = bpy.context.scene
    r, c = sc.render, sc.cycles
    r.engine = "CYCLES"
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = "CPU", spp, True, .02
    c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
    c.max_bounces, c.transmission_bounces, c.glossy_bounces, c.volume_bounces = 18, 16, 8, 1
    c.sample_clamp_indirect, c.blur_glossy = 8, .3
    r.resolution_x, r.resolution_y, r.use_persistent_data = W, H, True
    r.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Khronos PBR Neutral"  # keeps the colour of bright amber
    sc.view_settings.look = "None"
    sc.view_settings.exposure = exposure


def build(p, cache, W, H):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    field, cut = p.get("field", p["id"]), p.get("cut")
    v, f, mid, info = surface(cache, field, p["smooth_nm"], p["rounds"], cut)
    ob = mesh("structure", v, f)
    if p.get("cores"):              # the places written with more power, inside the clear block
        level, shine, smooth = p["cores"]
        cv, cf, *_ = surface(cache, field, smooth, p["rounds"], cut, level, mid)
        mesh("cores", cv, cf).data.materials.append(cored(shine))
    kind = p["material"]
    ob.data.materials.append(polymer(p["tint"], p["rough"], p["ior"], p["haze"], p["tone"]) if kind == "polymer" else metal(kind, p["rough"]))
    if cut:
        grind(ob, info["cut"], p)
    size = v.max(0) - v.min(0)
    R = float(np.linalg.norm(size)) / 2
    if p["floor"] != "none":
        floor(p["floor"], R, p["glow"], p["slide"], p["bed"])
    studio(p, R, Vector((0, 0, float(size[2]) * .4)))
    world(p)
    camera(p, v, W, H, size[2])
    info["faces"] = f
    return ob, v, R, mid, info


def override(p, pairs):
    for s in pairs:
        k, val = s.split("=", 1)
        p[k] = ast.literal_eval(val)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("preset"); ap.add_argument("out")
    ap.add_argument("--size", default="640x360"); ap.add_argument("--spp", type=int, default=64)
    ap.add_argument("--cache", default=str(HERE / "cache"))
    ap.add_argument("--set", action="append", default=[], help="key=value over the preset, as a Python literal")
    ap.add_argument("--frames", type=int, default=0); ap.add_argument("--deg", type=float, default=90)
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    W, H = map(int, a.size.split("x"))
    p = presets.get(a.preset)
    override(p, a.set)
    ob, *_ = build(p, Path(a.cache), W, H)
    settings(W, H, a.spp, p["exposure"])
    sc = bpy.context.scene
    if not a.frames:
        t = time.time()
        sc.render.filepath = os.path.abspath(a.out)
        bpy.ops.render.render(write_still=True)
        print(f"{a.preset}: {time.time() - t:.0f} s")
        return
    folder = Path(a.out).resolve(); folder.mkdir(parents=True, exist_ok=True)
    first, last = map(int, a.only.split(":")) if a.only else (0, a.frames)
    for i in range(first, last):
        png = folder / f"{i:04d}.png"
        if png.exists():
            continue                                        # finished in an earlier run
        t = time.time()
        ob.rotation_euler = (0, 0, math.radians(a.deg) * i / a.frames)
        tmp = folder / "part.png"
        sc.render.filepath = str(tmp)
        bpy.ops.render.render(write_still=True)
        tmp.rename(png)
        print(f"frame {i}: {time.time() - t:.1f} s", flush=True)


if __name__ == "__main__":
    main()
