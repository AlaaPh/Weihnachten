# Rendered pictures (tools/blender)

These scripts make the still pictures and the film in `assets/renders/`. The website never runs them:
it only shows the finished files.

**What the pictures are.** Computed pictures, not photographs. The shape comes from the site's own print
simulator (`assets/lab/sim.js`), run on the GWL script of the showcase entry. The light is path-traced in
Blender (Cycles). No shape is taken from a figure of a paper, with one exception: the infiltration base
(`base.py`, below) is rebuilt after a thesis. Say this next to a picture, in words such as:

> Computed picture. The shape is the site's dose model; the light is path-traced in Blender. Not a
> photograph: the smooth surface is idealised.

## Files

| File | What it does |
|---|---|
| `field.js` | runs the simulator for one entry and writes the net dose on a grid (`cache/<id>.f32`, `.json`) |
| `modules.js` | reads the print job a course module opens with, for `field.js --job` (the previews on the home page) |
| `presets.py` | material, grid, camera and light of every picture |
| `scene.py` | builds the surface and the scene, and renders a still or a turntable |
| `writing.py` | the picture "being written": half a woodpile in liquid resist, with the light cone |
| `infiltration.py` | the hollow waveguide block cut open, with some channels filled (module 20): the block is the simulator's, the cut and the blue cores are drawn |
| `base.py` | the two-liquid base (module 20): the whole sample while it fills, and with `--empty` the base alone. The parts come from `assets/lab/base.js`; the liquids are drawn |
| `publish.py` | makes the WebP files (1600 or 2400 px, and 640 px) and `assets/renders/index.js`, with the alt texts |

## How to run it

Node, and a Python with Blender as a module (used here: bpy 5.3 with numpy, scipy, scikit-image, Pillow).
From the root of the repository; keep `cache/` and the PNG files out of git:

```bash
node tools/blender/field.js waveguide-block --cell 0.045     # the grid spacing in µm stands in presets.py
python tools/blender/scene.py waveguide-block /tmp/out/waveguide-block.png --size 1600x900 --spp 56
node tools/blender/field.js chiral-woodpile --name writing --until 0.54467 --cell 0.05 --zmargin 3
python tools/blender/writing.py /tmp/out/writing.png --size 1600x900 --spp 80
python tools/blender/scene.py hero /tmp/out/film --size 1280x720 --spp 32 --frames 168   # resumes
ffmpeg -framerate 24 -i /tmp/out/film/%04d.png -c:v libx264 -preset veryslow -crf 19 -pix_fmt yuv420p \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -vf scale=out_color_matrix=bt709 \
  -movflags +faststart -an assets/renders/hero.mp4
python tools/blender/publish.py /tmp/out
```

The infiltration base needs no dose field, only Node for `base.js`:

```bash
python tools/blender/base.py /tmp/out/infiltration-base.png --size 1600x900 --spp 144
python tools/blender/base.py /tmp/out/infiltration-base-empty.png --size 1600x900 --spp 128 --empty
```

`omega-antenna` needs `--zmargin 4` (the voxel of the 25x objective is several µm high), and
`silver-helices` was made with `--margin 0.5`. `--set key=value` overrides a preset for one try.
A 1600 x 900 still takes 1 to 15 minutes on four processor cores. Use one Blender at a time.

**Cut open, and cores in a clear block.** Two keys of `presets.py` belong to the waveguide models:

* `cut=(axis, place, side)` cuts the picture open at the place that the showcase entry names (`cut` in
  `assets/showcase-data.js`). `cut_open` in `scene.py` cuts the finished surface by a plane and closes it with a flat face;
  the script and the dose field stay whole. The cut face is drawn matte (`ground`, `face`), so that the eye tells it from the
  smooth walls of the channels.
* `cores=(level, shine, smooth)` draws a second body where the net dose is above `level` (`cores.level` of the entry): the places that
  were written with more power. It is one field and one script; the second body is the same dose, cut off at a higher
  value. `shine` is a little light of its own, `smooth` the filter in nm. The block around it is clear (`CLEAR` in `presets.py`).

Say next to these pictures that the block is cut only in the picture, or that both parts are clear in reality and differ
only in the refractive index.

**Easier to read.** `haze` is the share of the light that the surface scatters like a matte body of the colour `tone`. A fully clear
block bends the light so much that holes and pits are lost; with a share of 0.2 to 0.45 they are seen at once. `side` turns the
key lamp, `bed` and `slide` are the colour and the roughness of the glass slide.

The previews of the course (`assets/thumbs`) for the modules that open with a print job:

```bash
node tools/blender/modules.js 03-voxel              # -> cache/03-voxel.job.json
node tools/blender/field.js 03-voxel --job tools/blender/cache/03-voxel.job.json --cell 0.008 --margin 0.5
python tools/blender/scene.py 03-voxel /tmp/previews/03-voxel.png --size 960x480 --spp 56
python tools/blender/infiltration.py /tmp/previews/20-infiltration.png --size 960x480 --set "fill=(.8,.84)"
python tools/blender/infiltration.py /tmp/previews/19-waveguides.png --size 960x480 --full --set az=33 --set el=44 --set "fill=(.8,.84)"
node tools/thumbs.js --renders /tmp/previews        # makes the JPEG files, and the pictures of the 3D stages
```

The film turns the four helices by 90 degrees. Each helix starts a quarter turn after its neighbour, so
the group then looks exactly as it did at the start, and the loop has no seam.

## The physics

**Shape.** The surface is where the net dose equals the dose that hardens the resist. Parts that are not
joined to the substrate are washed away, as in the simulator. The fine lines on the blocks and the toothed
edge of the nickel dot are the written lines of the simulator, not decoration.

**Refraction.** Polymer and glass have the refractive index 1.52 (IP-Dip; source in `assets/lab/MODEL.md`).
Reflection and refraction at every surface, and total reflection inside, follow from it (Snell, Fresnel). The one exception among the
showcase pictures is the clear block of `zigzag` and `diamond-chain`: it is drawn with 1.07, because with 1.52 a core
seems broken where two faces meet: one sees it once through the top and once more through the side.

**Metals.** Silver and nickel use their measured complex index at 650, 550 and 450 nm, from which the
reflectance at every angle follows. Values read from refractiveindex.info:

| | n (650 / 550 / 450 nm) | k (650 / 550 / 450 nm) | measured by |
|---|---|---|---|
| Silver | 0.052 / 0.060 / 0.040 | 4.409 / 3.597 / 2.648 | Johnson and Christy, Phys. Rev. B 6, 4370 (1972) |
| Nickel | 1.990 / 1.921 / 1.729 | 4.209 / 3.616 / 2.944 | Johnson and Christy, Phys. Rev. B 9, 5056 (1974) |

**Substrate.** The structure stands in optical contact with the substrate: there is no film of air below it.
For most pictures it is glass above darkness. For the two structures of the photon gas (`box-potential`,
`photon-chain`) it is a mirror, because the paper prints them on the mirror of a micro-cavity.

**Light cone** (`writing.py`). Half angle asin(NA / n) = asin(1.4 / 1.52) = 67 degrees, drawn at its real
angle. It opens upward because the objective of this print dips into the resist from above; behind the
focus the light spreads again at the same angle. The bright core has the shape of the voxel, 0.2 by 0.6 µm.
The place of the focus and the finished part are the simulator's at that moment of the job.

**Two-liquid base** (`base.py`). Drawn, not simulated. Parts, channels and the list "which channel gets which
liquid" come from `DLWBase` (`assets/lab/base.js`, `BASE.md`), rebuilt after A. Bayazeed, bachelor thesis, TU
Kaiserslautern, 2020. Some sizes are in the text there, some are read from its figures, some are chosen by us. The parts
are melted into one body on a grid of 0.35 µm and their edges rounded by about 1 µm (chosen). The surface of each liquid
solves the equation of Young and Laplace, curvature = pressure / surface tension, on a grid of 0.5 µm: high pressure in the
drop, low pressure in the tunnel. That difference is what draws the liquid in. The liquid holds on to the walls near
their upper edge, so its surface hangs through between them. The size of the drops and the pressures are chosen, so
the picture is no measurement. In a filled channel light passes from polymer (1.52) to liquid (1.59, SU-8), without air
between them; only the channels of the empty middle row have a wall towards air. Half of the block is cut away, and the
liquids stay as they stand under the whole block.

## What is idealised or only an illustration

* **The surface is smoother than a real one.** The dose is filtered with a Gaussian of 12 to 130 nm
  (`smooth_nm`; 40 nm for the helices, 130 nm for the large antenna ring) and the mesh with a Taubin filter
  (`rounds`). The threshold is then moved so that the hardened volume does not change. This takes away the
  grid of the calculation, and with it line roughness finer than the filter. Real silver and nickel from a
  resist are grainy, often porous, and reflect less.
* **The amber colour is much stronger than in reality.** A few µm of this polymer are almost clear.
  The absorption (`tint`, per µm) is chosen for each picture so that small and large structures both show the
  colour the site uses for resist. Do not compare thickness or material by the colour.
* **A matte share.** The pictures with `haze` in `presets.py` mix the clear polymer with a matte one. A real print is clear
  and nearly without colour. The cut faces are matte as if they had been ground; the cut is only in the picture.
* **Ray optics.** Light is traced as rays. Structures near the size of a wavelength also diffract light: a real
  woodpile or grating shows colours that these pictures do not have.
* **Metals and the simulator.** The simulator knows only polymer resists. For the silver and nickel entries it
  gives the path and the shape; the metal is put on that shape (see the note on each showcase card).
* **The lamps** are studio lamps chosen for the picture. The lamp below the slide is seen through the structure
  only, not on the bare glass.
* **Shrinkage, sagging and dirt** are left out.
* **The two liquids of the base.** Blue and green only mark them. The channel cores also shine a little by
  themselves, so that thin ones can be seen. Which channel diameter lies in which row is our choice. The base is shown filled
  up to the top of the block; a real filling takes time, and the picture says nothing about how often it works.
* **The beam in `writing`.** The near-infrared beam (780 nm) is close to invisible to the eye. That it can be seen, its red colour, how
  bright it is and how its brightness falls (a little flatter than the true 1/r²) are an illustration. The bright core is drawn as
  a solid glowing body. In liquid resist the finished polymer is almost invisible, because the two indices
  differ by very little; here it is drawn with an index step of 1.3 so that it can be seen.
* **Cores in a clear block** (`zigzag`, `diamond-chain`). In the papers the block is written with low power and the cores with
  high power, and the two differ in the refractive index by less than 0.01. The eye does not see that. The colour and
  the faint light of the cores are chosen, so that they can be seen, and they are drawn solid, not clear.
  The surface of a core lies where the net dose of the simulator is four times the dose that hardens.
* **Hollow blocks** (`helical-block`, `waveguide-block`, `ssh-chain`, `quadrupole`) are shown as printed. In the papers the channels are
  filled with a second polymer afterwards.
