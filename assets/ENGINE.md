# Stage3D: the 3D stage of the course

`assets/stage3d.js` draws the three-dimensional pictures of the course: a substrate, liquid
resist, a laser with its real cone, written lines with the cross-section of a voxel, a dose
isosurface, labels and a scale bar. It is a thin layer over three.js. This file is its reference,
for the people and agents who write modules. Every scene of the demo page
`tools/demo/stage3d.html` is a worked example; open it to see what the stage can do.

Contents: [Start](#start) · [Two examples](#two-complete-examples) · [The stage](#the-stage) ·
[The kit](#the-kit) · [Materials and colours](#materials-and-colours) ·
[The physics rules](#the-physics-rules) · [The performance rules](#the-performance-rules) ·
[Without WebGL](#without-webgl) · [The bundle](#the-threejs-bundle)

## Start

A module page includes `assets/common.js` and then **only** `assets/stage3d.js`. The stage loads
three.js by itself (`assets/vendor/three.min.js`, a classic script, local, about 600 kB), the first
time a stage is made. It works from `file://` and on GitHub Pages; nothing comes from the internet.

```html
<div class="animation">
  <canvas id="scene" style="height:360px"></canvas>
  <div class="controls">
    <button data-play>Pause</button>
    <label>Power <input id="power" type="range" min="0" max="100" value="80"></label>
  </div>
</div>
...
<script src="../../assets/common.js"></script>
<script src="../../assets/stage3d.js"></script>
<script>
(async function () {
  const stage = await Stage3D.create("scene", { size: [12, 4], target: [0, 0, 1] });
  stage.substrate({ size: 12 });
  ...
})();
</script>
```

The conventions, which are the same as those of `Anim.loop` in `assets/common.js`:

* **z is the optical axis and points up.** Lengths are in the unit the page chooses, micrometres
  unless it says otherwise (`units`, `unitScale`). The scale bar follows.
* The canvas is transparent; the dark stage of the look (the `.animation` box) shows through.
  Give the canvas a height in CSS (`style="height:360px"` or a rule); its width is 100 %.
* A `<button data-play>` in the same `.animation` toggles play and pause, with the labels
  Pause/Play and `data-state="playing"` or `"paused"`.
* It starts paused when the visitor asked the system for reduced motion (and shows the moment
  `still` of the animation), it rests while the canvas is scrolled out of view (after one first
  picture, so that a printed page shows every stage), and it draws a picture only when something
  changed.
* Drag turns the scene, the wheel or a pinch zooms within limits, a double-click resets, the
  arrow keys, `+`, `-` and `0` do the same from the keyboard. On a touch screen a vertical drag
  still scrolls the page (and leaves the scene as it was); drag sideways to turn. The wheel
  scrolls the page too, until the visitor has clicked or touched the stage (so that reading
  down a page never gets stuck in a picture).

## Two complete examples

### 1. A line is written, then developed

```html
<div class="animation">
  <canvas id="scene" style="height:340px"></canvas>
  <div class="controls">
    <button data-play>Pause</button>
    <label>Laser power <input id="power" type="range" min="20" max="100" value="100"></label>
  </div>
</div>
<script src="../../assets/common.js"></script>
<script src="../../assets/stage3d.js"></script>
<script>
(async function () {
  // micrometres; the region to fit is a disc 8 wide with 3 of height above it
  const stage = await Stage3D.create("scene", { size: [8, 3], target: [0, 0, 1], azimuth: 30, elevation: 18, still: 5 });
  stage.substrate({ shape: "disc", size: 8, material: "glass", grid: 1 });
  const resist = stage.resist({ shape: "disc", size: 8, height: 2.5 });
  const laser = stage.laser({ na: 1.4, n: 1.52, from: "below", length: 4 });
  const lines = stage.lines({ width: 0.26, height: 0.62 });            // the voxel of NA 1.4
  for (let i = -2; i <= 2; i++) lines.add([-2.5, i * 0.8, 0.31], [2.5, i * 0.8, 0.31]);
  stage.label([0, -4, 0], "glass cover slip", { leader: [30, 24] });

  const power = document.getElementById("power");
  power.addEventListener("input", () => stage.invalidate());           // one more frame, also while paused

  stage.onFrame((t) => {
    const cycle = t % 12;                                              // seconds
    const written = Math.min(lines.count, cycle / 1.2);                // one line every 1.2 s
    const writing = written < lines.count;
    lines.setProgress(written).setHot(writing ? 0.6 : 0);
    laser.show(writing).focusAt(lines.pointAt(written)).setPower(power.value / 100);
    const dev = Math.min(1, Math.max(0, (cycle - 7) / 3));             // development drains the resist
    resist.setLevel(2.5 * (1 - dev)).setOpacity(dev < 1 ? 1 : 0);
    lines.develop(0).developAbove(dev > 0 ? 2.5 * (1 - dev) : 1e9);
    stage.status(writing ? "writing" : dev > 0 ? "developing" : "written", writing ? "laser" : "resist");
  });
})();
</script>
```

### 2. What hardens: the surface where the dose reaches the threshold

```html
<div class="animation">
  <canvas id="dose" style="height:340px"></canvas>
  <div class="controls">
    <button data-play>Pause</button>
    <label>Threshold <input id="threshold" type="range" min="10" max="95" value="50"> <output id="value"></output></label>
  </div>
</div>
<script src="../../assets/common.js"></script>
<script src="../../assets/stage3d.js"></script>
<script>
(async function () {
  // the dose of one exposure: a Gaussian that is 0.26 um wide and 0.62 um tall at half its peak
  const N = 64, LO = [-0.6, -0.6, -0.8], HI = [0.6, 0.6, 0.8], field = new Float32Array(N * N * N);
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = LO[0] + (HI[0] - LO[0]) * i / (N - 1), y = LO[1] + (HI[1] - LO[1]) * j / (N - 1), z = LO[2] + (HI[2] - LO[2]) * k / (N - 1);
    field[i + N * (j + N * k)] = Math.exp(-4 * Math.LN2 * ((x * x + y * y) / (0.26 * 0.26) + (z * z) / (0.62 * 0.62)));
  }
  const stage = await Stage3D.create("dose", { size: 1.6, autoRotate: 8, units: "µm" });
  const slider = document.getElementById("threshold"), value = document.getElementById("value");
  const voxel = stage.isosurface(field, [N, N, N], slider.value / 100, [LO, HI]);
  const show = () => { voxel.setThreshold(slider.value / 100); value.textContent = slider.value + " % of the peak"; };
  slider.addEventListener("input", show);
  show();
})();
</script>
```

## The stage

### `Stage3D.create(canvas, options)` → a promise of a stage

`canvas` is the element, its id or a selector. All options are optional.

| option | meaning | default |
| --- | --- | --- |
| `size` | the region that must fit in the picture, around `target`: a number (a ball of this diameter), `[d, h]` (an upright cylinder of diameter d and height h: a disc and what stands on it) or `[x, y, z]` (a box) | `10` |
| `target` | the point the camera looks at, `[x, y, z]` | `[0, 0, 0]` |
| `azimuth` | degrees; 0 looks along +y with x to the right, larger values walk around the scene anticlockwise seen from above | `30` |
| `elevation` | degrees above the horizon | `22` |
| `zoom` | 1 fits `size`; 2 is twice as close | `1` |
| `orbit` | `true`, `false`, or `{ minElevation, maxElevation, minZoom, maxZoom, wheel }` with `wheel`: `"active"` (zooms once the visitor took hold of the stage), `"always"` or `"ctrl"` | `true` (−8°…89°, 0.5…8, `"active"`) |
| `autoRotate` | degrees per second while playing (`true` is 6). It waits 2.5 s after the visitor let go | `0` |
| `projection`, `fov` | `"perspective"` or `"orthographic"`; the opening angle in degrees | perspective, `24` |
| `units` | the unit of length of the scene, for the scale bar. Metric units are converted (0.2 µm is written 200 nm) | `"µm"` |
| `unitScale` | how many `units` one length unit of the scene is | `1` |
| `scaleBar` | `false` hides it | `true` |
| `light` | `{ azimuth, elevation, intensity, shadow }` of the key light; `shadow` is the darkness of shadows, 0…1 | 55° to the left of the first view, 52° high, 2.4, 0.82 |
| `shadows`, `shadowSize` | `false` for none; the width of the region that gets shadows (give it when `setView` will later show a larger region than the first one) | on, 1.3 × the diagonal of `size` |
| `bloom`, `bloomThreshold` | the strength of the glow, 0 for none; and how many times brighter than white something must be to glow (the focus and a just-exposed line are 12 to 14, so they glow; a lamp mirrored in gold does not) | `0.7`, `4` |
| `exposure`, `ambient` | overall brightness; the strength of the soft light of the studio | `1`, `1` |
| `paused` | `true` to start paused | `false` |
| `still` | the time (seconds) shown when the visitor asked for reduced motion; choose a moment that shows the point of the picture | `0` |
| `maxPixels` | the most device pixels the picture may have (the pixel ratio is capped at 2 anyway) | 1.6 million |

### Time and frames

| call | what it does |
| --- | --- |
| `stage.onFrame((t, dt) => { ... })` | Your animation. `t` in seconds, advancing only while playing; `dt` the step (a long gap, such as a tab in the background, counts as 0.1 s at most). Also called once after `stage.invalidate()` (with `dt` 0), so one function serves the animation and the sliders. Return `false` when nothing changed and no picture is needed. |
| `stage.invalidate()` | Ask for one more frame: after a slider moved, or after you changed a three.js object yourself. Everything of the kit calls it for you. |
| `stage.onDraw(() => { ... })` | Runs after every picture that was drawn, also when only the view changed: the place to move overlays of your own with `stage.project`. |
| `stage.play()`, `stage.pause()` | The same as the button. `stage.playing` tells which. |
| `stage.setTime(t)` | Jump to a moment (a time slider: `stage.pause(); stage.setTime(...)`). `stage.time` is the current one. |
| `stage.dispose()` | Frees everything: the memory on the graphics card, the listeners, the labels. The canvas is left as it was found, and a new stage can be made on it. |

### The view

| call | what it does |
| --- | --- |
| `stage.setView({ azimuth, elevation, zoom, target, size }, jump)` | Any of them. The view glides there; pass `true` as the second argument to jump. |
| `stage.resetView()` | Back to the first view (what a double-click does). |
| `stage.project([x, y, z])` | → `{ x, y, depth, visible }`: where the point is on the canvas, in CSS pixels from its top left corner. For overlays of your own: put them into `stage.over` (a `<div>` that covers the canvas) and move them in `stage.onDraw`. |
| `stage.status(text, dot)` | A line at the bottom left in the monospaced face: what is happening right now. `dot` is a colour of the look (`"laser"`, `"resist"`, `"accent"`) or any CSS colour. |
| `stage.pxPerUnit` | How many CSS pixels one length unit is, at the distance of the target. |

The camera stands as near as the region `size` allows from the height it is seen from, so the
region fills the picture however the visitor tilts the scene, on a wide screen and on a phone.

The scale bar is always right for the current zoom and has a round length (1, 2 or 5 times a power
of ten). It is exact at the distance of the target; with the default perspective, nearer things are
drawn a little larger. Use `projection: "orthographic"` where lengths must be comparable everywhere
in the picture.

`stage.scene`, `stage.camera`, `stage.renderer` and `stage.THREE` are the three.js objects, for what
the kit does not cover. After changing them yourself, call `stage.invalidate()`.

## The kit

Everything is made by the stage and returns an object. All of them have `show(false)` and
`show(true)`, and `stage.remove(item)` takes one out again for good. Methods return the object, so
calls can be chained.

### `stage.substrate(options)`: what the structure stands on

| option | meaning | default |
| --- | --- | --- |
| `shape` | `"disc"` or `"slab"` | `"disc"` |
| `size` | the diameter of a disc, `[x, y]` of a slab | `10` |
| `thickness` | how much of it is drawn | a sixth of the size |
| `material` | `"glass"`, `"silicon"` or `"fibre"` (the end of an optical fibre: glass with its core marked; `core` is the diameter of the core) | `"glass"` |
| `grid` | the spacing of a faint grid on the surface, 0 for none | `1` |
| `at` | the height z of the surface that carries the structure | `0` |
| `side` | `"top"`: the body lies below `at`. `"bottom"`: it lies above, and the structure hangs from it (dip-in writing) | `"top"` |
| `fade` | `true`: the side wall fades out away from the surface, which says "this is far thicker than drawn" | `true` for glass |
| `center` | `[x, y]` | `[0, 0]` |
| `shadow` | the darkness of the shadows that fall on the surface, or `false` | 0.34 on glass, 0.5 on silicon |
| `look` | options for its material, e.g. `{ opacity: 0.16 }` | |

### `stage.resist(options)`: the liquid photoresist, a clear amber volume

| option | meaning | default |
| --- | --- | --- |
| `shape` | `"disc"`, `"slab"` or `"drop"` (a spherical cap, as a drop of resist really is) | `"disc"` |
| `size` | the diameter, or `[x, y]` of a slab | `10` |
| `height` | how high it stands | `4` |
| `at`, `side`, `center` | as for the substrate; `side: "bottom"` lets it hang below `at` | `0`, `"top"`, `[0, 0]` |
| `look` | options for its material, for another clear liquid: `{ color: "#aab4ff", opacity: 0.05 }` is immersion oil | amber, 0.11 |

`setLevel(h)` lowers the surface (development drains it; `resist.height` is the full height),
`setOpacity(a)` fades it (1 is the normal look, 0 is gone).

### `stage.laser(options)`: the focused beam

| option | meaning | default |
| --- | --- | --- |
| `na`, `n` | the numerical aperture, and the refractive index where the focus is. The half angle of the cone is `asin(na / n)` | `1.4`, `1.52` (67°) |
| `from` | `"below"` (through the substrate, the oil-immersion way) or `"above"` | `"below"` |
| `voxel` | `[width, height]` of the voxel at full power: the focus glows in this shape | `[0.26, 0.62]` |
| `length` | how far the cone is drawn towards the objective | the size of the view |
| `beyond` | how far past the focus, where the light spreads out again | 0.35 × `length` |
| `fade` | from this share of `length` on the cone fades out; 1 ends it sharply (at a lens) | `0.45` |
| `falloff` | how fast the cone gets fainter away from the focus; 0.5 keeps it visible all the way to a lens | `1.2` |
| `interfaces` | `[{ z, n }, ...]` (at most two): beyond the plane z, on the objective's side of it, the refractive index is n. The cone bends there as Snell's law says. An air objective below a cover slip whose top is at 0: `[{ z: -170, n: 1 }]` | none |
| `brightness`, `color` | a factor on the light; a colour of the look or of CSS | `1`, `"laser"` |

`focusAt([x, y, z])` moves the focus. `setPower(p)`, p from 0 to 1: the cone follows p, the glow of
the focus p squared, as two-photon absorption does. `show(false)` switches it off.
`angle(n)` is the half angle in degrees, in the medium of the focus or in one of index n.
`set({ na, n, voxel, length, beyond, fade, falloff, interfaces, brightness })` changes any of these later.

The laser is not a mesh: a shader adds its light to the finished picture and knows the depth of the
scene, so a rod hides the light behind it. Its brightness is the one thing that is not to scale
(see the physics rules). Towards the edge of the canvas the cone fades out by itself.

### `stage.lines(options)`: what the focus has written

A batch of straight segments, drawn in one call. A segment is the volume the voxel sweeps on its
way from a to b: a horizontal line has the full ellipse as its cross-section (`width` across,
`height` along z), a vertical line is a round pillar of diameter `width`, and every end is rounded
like the voxel.

| option | meaning | default |
| --- | --- | --- |
| `width`, `height` | of the voxel | `0.26`, `0.62` |
| `material` | `"polymer"`, `"gold"`, ... or a `MeshStandardMaterial` of your own | `"polymer"` |
| `capacity` | how many segments to make room for at first; it grows by itself. Above 20 000 the cross-section gets 6 corners instead of 12 | `256` |
| `detail` | corners around the cross-section | 12, or 6 |
| `glow` | how bright a just-exposed segment is (white is 1) | `12` |

| method | what it does |
| --- | --- |
| `add(a, b)` | adds the segment from `a` to `b` (`[x, y, z]` each) and returns its number |
| `path(points, closed)` | adds a polyline; returns the number of its first segment |
| `clear()` | removes all segments |
| `setProgress(n)` | shows the first n segments, the last one partly when n is not whole (2.5: two and a half). Before the first call, all are shown |
| `pointAt(n)` | → `[x, y, z]`, where the head of the writing is at progress n (default: the current one): `laser.focusAt(lines.pointAt())` |
| `setHot(length)` | the last `length` segments behind the head glow as "just exposed"; 0 switches it off |
| `develop(u)` | all segments from latent (0: exposed, still in the liquid, faint amber) to developed polymer (1, the default) |
| `developAbove(z, soft)` | develops what lies above the height z, with a soft edge: pass the falling level of the resist |
| `setState(i, state, j)` | sets segments i to j by hand: `"latent"`, `"hot"` or `"polymer"` |

`lines.count` is the number of segments. The three states of a segment: **latent** (exposed, in the
liquid resist), **hot** (just exposed) and **polymer** (developed). A segment shows the most
advanced state that `setState`, `setHot`, `develop` and `developAbove` give it.

### `stage.spheres(options)`: many balls or ellipsoids in one draw call

Single voxels, cells, particles. `size`: the diameter, or `[width, height]` for an ellipsoid that is
longer along z (a voxel); `material`; `capacity`; `detail`.
`add([x, y, z], { scale, color })` returns its number, `move(i, [x, y, z], { scale, color })`
changes one, `setProgress(n)` shows the first n, `clear()` removes all.

### `stage.mesh(geometry, material, options)`: anything else

`geometry` is a geometry of three.js, built with `stage.THREE` (`new stage.THREE.TubeGeometry(...)`);
`material` is a name (`"gold"`), a factory (`Stage3D.materials.gold`) or a material of your own.
`options.at`: a list of points; the geometry is then drawn once at each of them, in one draw call
(an array of identical unit cells). `castShadow`, `receiveShadow`. `options.layer`: for a clear body
(`"glass"`, `"resist"`), the height z of its middle, so that it is drawn in the right order among the
other clear bodies. Returns the `THREE.Mesh`, which you may move, turn, scale and hide
(`mesh.visible = false`); call `stage.invalidate()` afterwards.

### `stage.isosurface(field, [nx, ny, nz], isoValue, bounds, options)`: what hardens

The surface on which a field has a given value, as a smooth shaded solid (marching cubes). For a
print simulator: the field is the dose, the value is the threshold, and the solid is everything
where the dose is **above** the threshold.

* `field`: a `Float32Array` of nx · ny · nz values, x running fastest: `field[x + nx * (y + ny * z)]`
* `bounds`: `[[x0, y0, z0], [x1, y1, z1]]`, where the first and the last sample are
* `options.material` (`"polymer"`); `options.closed` (`true`): where the solid reaches the edge of
  the field it gets a flat lid, so it never looks hollow (a line that sits on the glass)

`update(field, isoValue)` computes it again (pass `null` for the field to keep it);
`setThreshold(isoValue)` is `update(null, isoValue)`. The object has `iso` (the current value) and
`triangles` (the size of the result). The front of every triangle faces out of the solid, and the
normals follow the slope of the field, so the surface is shaded smoothly.

### `stage.label([x, y, z], text, options)`: text that follows a point

Crisp HTML in the fonts of the site. `options.leader`: `[dx, dy]` in pixels from the point to the
text (y points down): a thin line with a dot at the point; `true` stands for `[34, -26]`. Without a
leader the text sits just above the point. Where the text would leave the picture, the leader turns
to the other side. `options.mono`: the monospaced face, for numbers. `options.minWidth`: the label is
shown only when the canvas is at least this many CSS pixels wide; give it to the less important
labels, so that a phone shows only the essential ones.
In the text, `<b>` and `<output>` are monospaced, `<small>` is a second, fainter line; pass an
element instead of a string to use them.
`set(text)`, `moveTo([x, y, z])`, `show(true or false)`, `remove()`.

## Materials and colours

`Stage3D.materials.polymer()`, `.latent()`, `.glass()`, `.resist()`, `.gold()`, `.silver()`,
`.silicon()` each make a new physically based material (available once a stage exists). They take
the options of `THREE.MeshStandardMaterial`: `Stage3D.materials.gold({ roughness: 0.5 })`. Wherever
the kit asks for a material, the bare name is enough: `"gold"`.

Colours come from the look, never from a module: `Stage3D.look` holds them (`laser`, `glow`,
`resist`, `accent`, `ink`, `mute`, `stage` are read from `assets/style.css`; `polymer`,
`polymerShade`, `hot`, `latent`, `glass`, `gold`, `silver`, `silicon` belong to the 3D pictures).

| what | how it looks |
| --- | --- |
| the laser | `#ff2e5f` with a pink-white core. It is the only red thing in a picture |
| liquid resist | a translucent amber, `#f2c94c` at low opacity |
| written polymer | a cool white (`#f2f5ff`) with a violet shade (`#7078e8`); the shade comes from the light of the studio |
| latent polymer | a faint amber: exposed, but still in the liquid |
| glass | a faint blue-violet |
| metals | gold, silver, silicon with their real reflectance |

The light is a studio: a large soft lamp above and to the left, a violet wall opposite, a narrow
lamp behind for a rim on edges, and one key light that throws soft shadows on the substrate. Tone
mapping keeps the colours of the look as they are and compresses only what is brighter than white;
what is brighter than white (the focus, a hot line) gets a restrained glow.

### What `Stage3D` itself offers

| name | what it is |
| --- | --- |
| `Stage3D.create(canvas, options)` | → a promise of a stage (above) |
| `Stage3D.materials` | the material factories |
| `Stage3D.look` | the colours |
| `Stage3D.coneAngle(na, n)` | → the half angle of the light cone in degrees, `asin(na / n)` |
| `Stage3D.voxelSize({ na, n, wavelength })` | → `[width, height]` of the two-photon focus in the unit of the wavelength (default 0.78 µm): an estimate for objectives other than NA 1.4 |
| `Stage3D.supported()` | → is there WebGL at all? |
| `Stage3D.THREE` | three.js, once a stage exists (the same as `stage.THREE`) |

A stage also has `stage.remove(item)` (takes out what a kit function returned, a label, or a
three.js object, and frees its memory) and `stage.material(name)` (the stage's shared material of
that name).

## The physics rules

A picture of the course is a scientific illustration. These rules are not negotiable.

1. **z is the optical axis and points up.**
2. **The cone is real.** The half angle of the light cone of an objective is `asin(NA / n)`:
   `Stage3D.coneAngle(na, n)` in degrees. NA 1.4 in oil, glass or resist (n = 1.52): 67°, very
   wide. An air objective of NA 0.5: 30° in air (and 19° once inside the glass). Never draw a
   narrow "laser pointer" beam for a high-NA objective. `stage.laser` does it right when it gets
   the right `na`, `n` and `interfaces`.
3. **The voxel is taller than wide**: about 0.26 µm wide and 0.62 µm tall at NA 1.4. A written line
   has that cross-section; `stage.lines` and the glow of `stage.laser` default to it.
   `Stage3D.voxelSize({ na, n, wavelength })` → `[width, height]` estimates the two-photon focus
   for other objectives (full width at half maximum of the squared intensity; Zipfel, Williams and
   Webb, Nat. Biotechnol. 21, 1369 (2003)). What hardens also depends on how far the dose is above
   the threshold.
4. **In the usual oil-immersion setup the light comes from below**, through the glass cover slip,
   and the structure grows upwards from the glass into the resist: `from: "below"`, the first
   layer at z = half the voxel height. In dip-in writing the objective dips into the resist and the
   structure hangs from the substrate: `side: "bottom"`.
5. **A picture is to scale and carries the scale bar, or it says what is not to scale.** Keep the
   scale bar; give lengths in real units. What the stage itself draws out of scale: the brightness
   of the cone (in reality thousands of times weaker than the focus; here it fades gently so that
   it can be seen), and the thickness of a `fade` substrate (a cover slip is 170 µm thick). Say so
   in the caption when it matters.
6. **Dose adds up.** Neighbouring exposures add their doses; the hardened volume is where the sum
   exceeds the threshold (`stage.isosurface`). Do not draw merged lines as two overlapping rods.
7. The laser is the only red thing. Latent polymer is faint, because its refractive index differs
   from the liquid's by a few hundredths only.

## The performance rules

1. **One batch, not many objects.** Thousands of rods are one `stage.lines`, thousands of voxels
   one `stage.spheres`, an array of unit cells one `stage.mesh(geometry, material, { at })`. Never
   make one mesh per rod. 50 000 segments in one batch stay smooth.
2. **Animate with numbers, not with geometry.** `lines.setProgress`, `setHot`, `develop`,
   `developAbove`, `resist.setLevel`, `laser.focusAt` only change a few numbers on the graphics
   card. Do not `clear()` and `add()` again in every frame.
3. **Give a large batch its `capacity`** when it is made, so that it does not have to grow.
4. **Draw on demand.** While paused, nothing is drawn until something changes. A slider calls
   `stage.invalidate()`, or `stage.pause(); stage.setTime(...)`. Return `false` from an `onFrame`
   callback in frames in which nothing changed. Do not run a `requestAnimationFrame` loop of your
   own.
5. **An isosurface is recomputed in JavaScript**: 96 × 96 × 96 samples take 10 to 25 ms per
   update (more for a ragged surface), fine for a slider. Compute the field itself only when its
   inputs change, reuse the same `Float32Array`, and do not go beyond about 128 samples a side.
6. **Shadows are renewed only when the content changed**, not when the camera turns, and for a very
   large batch of lines at most six times a second. Turning the scene is always cheap.
7. **A page holds few stages** (a browser allows about 16 WebGL contexts; every stage is one).
   Call `stage.dispose()` when you replace one.
8. Labels are HTML: a dozen is fine, hundreds are not. For many marks use `stage.spheres`.

## Without WebGL

When the browser has no WebGL (or three.js cannot start), `Stage3D.create` still resolves: to a
stub with the same methods, all of which do nothing, and the canvas shows a short notice.
`stage.webgl` is `false` then. Nothing is written to the console as an error. A module needs no
special case for it; `Stage3D.supported()` tells in advance. A stage also survives the loss of its
WebGL context (a phone that puts the browser to sleep): the picture is rebuilt when it returns.

## The three.js bundle

`assets/vendor/three.min.js` is three.js r187, tree-shaken to what the stage and the modules use and
bundled into one classic script that defines `window.THREE` (with `edgeTable` and `triTable` of the
marching-cubes add-on attached). It is rebuilt with `bash tools/build-three.sh`; to make another
class of three.js available, add it to the list in that script. Its licence is next to it
(`LICENSE-three.txt`). Do not include it in a page yourself: `Stage3D.create` loads it.
