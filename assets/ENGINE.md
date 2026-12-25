# Stage3D: the 3D stage of the course

`assets/stage3d.js` draws the three-dimensional pictures of the course: a substrate, liquid
resist, a laser with its real cone, written lines with the cross-section of a voxel, a dose
isosurface, labels and a scale bar. It is a thin layer over three.js. This file is its reference,
for the people and agents who write modules. Every scene of the demo page
`tools/demo/stage3d.html` is a worked example; open it to see what the stage can do.

Contents: [Start](#start) · [Two examples](#two-complete-examples) · [The stage](#the-stage) ·
[The kit](#the-kit) · [Materials and colours](#materials-and-colours) ·
[The physics rules](#the-physics-rules) · [The performance rules](#the-performance-rules) ·
[For readers who do not see the picture](#for-readers-who-do-not-see-the-picture) ·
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
  `still` of the animation); the view then never glides: `setView`, `resetView`, a key and a drag
  all show the new view at once. It rests while the canvas is scrolled out of view (after one first
  picture, so that a printed page shows every stage), and it draws a picture only when something
  changed.
* Drag turns the scene, the wheel or a pinch zooms within limits, a double-click resets, the
  arrow keys, `+` (or `=`), `-` and `0` (or `Home`) do the same from the keyboard.
* The canvas is an image with a name for screen readers; give every stage a `label` (see
  [For readers who do not see the picture](#for-readers-who-do-not-see-the-picture)). On a touch screen a vertical drag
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
  const stage = await Stage3D.create("scene", { size: [8, 3], target: [0, 0, 1], azimuth: 30, elevation: 18, still: 5,
    label: "Five lines are written into a film of liquid resist on glass, then the resist is washed away." });
  stage.substrate({ shape: "disc", size: 8, material: "glass", grid: 1 });
  const resist = stage.resist({ shape: "disc", size: 8, height: 2.5 });
  const laser = stage.laser({ na: 1.4, n: 1.52, from: "below", length: 4 });
  const lines = stage.lines({ width: 0.26, height: 0.62 });            // a hardened line as the course draws it (physics rule 3)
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
  // the dose of one exposure: a Gaussian with the width and the height of the two-photon focus at
  // half its peak, as Stage3D.voxelSize estimates them: 0.22 um and 0.53 um for NA 1.4 at 780 nm
  const [W, H] = Stage3D.voxelSize({ na: 1.4, n: 1.52 });
  const N = 64, LO = [-0.6, -0.6, -0.8], HI = [0.6, 0.6, 0.8], field = new Float32Array(N * N * N);
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = LO[0] + (HI[0] - LO[0]) * i / (N - 1), y = LO[1] + (HI[1] - LO[1]) * j / (N - 1), z = LO[2] + (HI[2] - LO[2]) * k / (N - 1);
    field[i + N * (j + N * k)] = Math.exp(-4 * Math.LN2 * ((x * x + y * y) / (W * W) + (z * z) / (H * H)));
  }
  const stage = await Stage3D.create("dose", { size: 1.6, autoRotate: 8, units: "µm",
    label: "The volume one exposure hardens: an upright ellipsoid, taller than wide, that shrinks as the threshold rises." });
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
| `light` | `{ azimuth, elevation, intensity, shadow, rim }` of the key light; `shadow` is the darkness of shadows, 0…1; `rim` the strength of the lamp behind the scene. An `elevation` below 0 lights the scene from below (for a scene of the machine in which the structure hangs from the glass; the print player does not use it, it draws every job glass-down) | 72° to the left of the first view, 50° high, 2.7, 0.82, 2.6 |
| `intro` | `false`: no glide of the camera when the picture first comes into view (2.2 s, from a little farther away; never under reduced motion). `stage.view` is the final view from the first moment on | `true` |
| `fill` | `false`: keep exactly to `size`. Otherwise, on glass with a `soft` edge and when the page gave no `zoom`, the camera comes up to a third nearer, so that the structure and not the glass fills the picture. Worked out once, with the first picture; `setView` with a `size` or a `zoom` ends it | on |
| `crevices` | `false`: no shade in crevices (ambient occlusion) | on |
| `quality` | `"high"`: never simplify the picture. By default a stage that draws a dozen pictures in a row slower than 45 ms each takes fewer pixels and leaves out the shade in crevices, then the mirror image. A picture that took more than a quarter of a second counts for as many as its time holds quarters (at most twelve), so a scene that takes seconds to draw steps down after one or two pictures. A step alone asks for no picture: it holds from the next one that is drawn anyway. Where two pictures in a row took more than a second each, that scene goes on without smooth edges (one sample for each pixel, not four) until `reset()`; see also `stage.smooth`. `Stage3D.quality = "high"` says so for a whole page (for making pictures of it on a slow computer) | `"auto"` |
| `shadows`, `shadowSize` | `false` for none; the width of the region that gets shadows (give it when `setView` will later show a larger region than the first one) | on, 1.3 × the diagonal of `size` |
| `bloom`, `bloomThreshold` | the strength of the glow, 0 for none; and how many times brighter than white something must be to glow (the focus and a just-exposed line are 12 to 14, so they glow; a lamp mirrored in gold does not) | `0.8`, `4` |
| `exposure`, `ambient` | overall brightness; the strength of the soft light of the studio | `1`, `1` |
| `paused` | `true` to start paused | `false` |
| `still` | the time (seconds) shown when the visitor asked for reduced motion; choose a moment that shows the point of the picture | `0` |
| `maxPixels` | the most device pixels the picture may have (the pixel ratio is capped at 2 anyway) | 1.6 million |
| `label` | what the picture shows, in one sentence, for readers who do not see it: the `aria-label` of the canvas (see below) | `"3D picture."` |

### Time and frames

| call | what it does |
| --- | --- |
| `stage.onFrame((t, dt) => { ... })` | Your animation. `t` in seconds, advancing only while playing; `dt` the step (a long gap, such as a tab in the background, counts as 0.1 s at most). Also called once after `stage.invalidate()` (with `dt` 0), so one function serves the animation and the sliders. Return `false` when nothing changed and no picture is needed. |
| `stage.invalidate()` | Ask for one more frame: after a slider moved, or after you changed a three.js object yourself. Everything of the kit calls it for you. |
| `stage.rest(asked)`, `stage.asked()` | `rest()` takes back the requests for a picture that was not drawn yet (`invalidate()`, or an object of the kit that was changed): for a page that knows the next picture is not worth its cost yet, because more is about to change. What was changed is in the next picture that is drawn. A view that moves, a new size and a film that plays are drawn all the same. A label that is shown, hidden or moved asks for a redraw of its own kind: to take that back too, read `stage.asked()` before the changes and hand it to `rest()`; a redraw that was wanted before that moment stays. The print player uses it while it works out the result of a large job on a computer where one picture costs more than a second. |
| `stage.onDraw(() => { ... })` | Runs after every picture that was drawn, also when only the view changed: the place to move overlays of your own with `stage.project`. |
| `stage.play()`, `stage.pause()` | The same as the button. `stage.playing` tells which. |
| `stage.setTime(t)` | Jump to a moment (a time slider: `stage.pause(); stage.setTime(...)`). `stage.time` is the current one. |
| `stage.describe(text)` | Names the picture anew (the `label` option, later): when a slider or a button changed what it shows. |
| `stage.reset(options)` | Empties the stage for another scene of the same kind and keeps what is costly to make: the WebGL context, the studio light and the compiled shaders. Everything the kit made, every label and every `onFrame` and `onDraw` callback is taken out; build the new scene right after the call. `options`: `size`, `target`, `azimuth`, `elevation`, `zoom`, `orbit` (its limits), `shadowSize`, `light`, `paused`, `still`, `label`, as for `Stage3D.create`; what is left out stays. Use it instead of `dispose()` and a new stage when a slider changes the whole scene: a new stage blocks the page for a second or more. (The print player does this on every `load`.) |
| `stage.dispose()` | Frees everything: the memory on the graphics card, the listeners, the labels, and the WebGL context itself (it is lost on purpose, so that it no longer counts against the browser's limit). The canvas is left as it was found: the `tabindex`, `role`, `aria-label` and shape the stage gave it are taken away again. A new stage can be made on it: `Stage3D.create` asks for the context back first, which is why it resolves a moment later on such a canvas. Do not use the canvas for anything else in between. |

### The view

| call | what it does |
| --- | --- |
| `stage.setView({ azimuth, elevation, zoom, target, size }, jump)` | Any of them. The view glides there; pass `true` as the second argument to jump. Under reduced motion it always jumps. |
| `stage.resetView()` | Back to the first view (what a double-click does). |
| `stage.zoomBy(factor)` | Come nearer (a factor above 1) or step back (below 1), within `orbit.minZoom` and `orbit.maxZoom` (0.5 and 8 without an orbit). The view glides there. For buttons of a page: the print player's + and − call it with 1.25 and 0.8. |
| `stage.smooth(on)` | `smooth(false)` leaves the smooth edges out of the pictures of this scene, until `smooth(true)` or `reset()`: for a page that knows that the next picture will take seconds on this computer. In software drawing the four samples for each pixel are more than half of what a scene of a hundred thousand tubes costs. It asks for no picture, and with quality `"high"` it does nothing. The print player calls it when it cuts the film of a large job short. |
| `stage.project([x, y, z])` | → `{ x, y, depth, visible }`: where the point is on the canvas, in CSS pixels from its top left corner. For overlays of your own: put them into `stage.over` (a `<div>` that covers the canvas) and move them in `stage.onDraw`. |
| `stage.status(text, dot)` | A line at the bottom left in the monospaced face: what is happening right now. `dot` is a colour of the look (`"laser"`, `"resist"`, `"accent"`) or any CSS colour. |
| `stage.pxPerUnit` | How many CSS pixels one length unit is, at the distance of the target. It is set with every picture: read it in `stage.onDraw` (before the first picture it is undefined; without WebGL it is 0). |
| `stage.drawMs`, `stage.drawMsBefore` | What the last picture cost, and the one before it, in milliseconds: the time from the moment the stage has handed the picture over until the browser was ready for its next frame (the drawing is done on the graphics side, and where that is slow the next frame waits for it). Undefined before the first picture; a gap while the page was hidden is not counted. For a page with a large scene that must decide what it can afford: the print player cuts a film short when both are above 1000 (for a large job already from 400, when all of its lines together would take more than 2000). One slow picture alone may only have waited for a shader. |
| `stage.over`, `stage.wrap` | The `<div>` that covers the canvas (for overlays of your own), and the `<div class="s3d">` the stage wraps around the canvas. |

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
| `soft` | `true`: polished dark glass without a visible rim, which goes on beyond `size` and fades into the dark | `true` for a glass disc with neither `thickness` nor `fade: false` |
| `mirror` | how strongly the surface mirrors what stands on it, 0 for not at all. Under liquid resist it never does: the two have nearly the same refractive index | `1` on soft glass, else `0.7` |
| `fade` | `true`: the side wall fades out away from the surface, which says "this is far thicker than drawn" | `true` for glass |
| `center` | `[x, y]` | `[0, 0]` |
| `shadow` | the darkness of the shadows that fall on the surface, or `false` | 0.72 on soft glass, 0.5 on other glass, 0.6 on silicon |
| `look` | options for its material, e.g. `{ opacity: 0.16 }` | |

### `stage.resist(options)`: the liquid photoresist, a clear amber volume

| option | meaning | default |
| --- | --- | --- |
| `shape` | `"disc"`, `"slab"` or `"drop"` (a spherical cap, as a drop of resist really is) | `"disc"` |
| `size` | the diameter, or `[x, y]` of a slab | `10` |
| `height` | how high it stands | `4` |
| `at`, `side`, `center` | as for the substrate; `side: "bottom"` lets it hang below `at` | `0`, `"top"`, `[0, 0]` |
| `look` | options for its material, for another clear liquid: `{ color: "#aab4ff", opacity: 0.05 }` is immersion oil | amber, 0.016: almost clear, so that what is written inside can be seen |

A disc has a rounded rim. A disc and a slab absorb along the line of sight: golden where they are
thin, deep amber where one looks through more liquid. The strength of it is not a measured value.

`setLevel(h)` lowers the surface (development drains it; `resist.height` is the full height),
`setOpacity(a)` fades it (1 is the normal look, 0 is gone).

### `stage.laser(options)`: the focused beam

| option | meaning | default |
| --- | --- | --- |
| `na`, `n` | the numerical aperture, and the refractive index where the focus is. The half angle of the cone is `asin(na / n)` | `1.4`, `1.52` (67°) |
| `from` | `"below"` (through the substrate, the oil-immersion way) or `"above"` | `"below"` |
| `voxel` | `[width, height]` of the voxel at full power: the focus glows in this shape | `[0.26, 0.62]`, the course's drawing value (physics rule 3) |
| `length` | how far the cone is drawn towards the objective | the size of the view |
| `beyond` | how far past the focus, where the light spreads out again | 0.35 × `length` |
| `fade` | from this share of `length` on the cone fades out; 1 ends it sharply (at a lens) | `0.45` |
| `falloff` | how fast the cone gets fainter away from the focus; 0.5 keeps it visible all the way to a lens | `1.5` |
| `interfaces` | `[{ z, n }, ...]` (at most two): beyond the plane z, on the objective's side of it, the refractive index is n. The cone bends there as Snell's law says. An air objective below a cover slip whose top is at 0: `[{ z: -170, n: 1 }]` | none |
| `beam` | a factor on the light of the cone alone, next to the focus; the print player uses 1.2 for every job (it draws dip-in jobs glass-down too, with the cone from above) | `1` |
| `brightness`, `color` | a factor on the light; a colour of the look or of CSS | `1`, `"laser"` |

`focusAt([x, y, z])` moves the focus. `setPower(p)`, p from 0 to 1: the cone follows p, the glow of
the focus p squared, as two-photon absorption does. `show(false)` switches it off.
`angle(n)` is the half angle in degrees, in the medium of the focus or in one of index n.
`set({ na, n, voxel, length, beyond, fade, falloff, interfaces, brightness, beam })` changes any of these later.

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
| `width`, `height` | of the voxel | `0.26`, `0.62`, the course's drawing value (physics rule 3) |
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
| `setState(i, state, j)` | sets segments i to j by hand: `"latent"`, `"hot"` or `"polymer"` (or `[developed, hot]`, two numbers from 0 to 1) |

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
The text over the canvas (labels, status line, scale bar, the notice without WebGL) takes
`--ink`, `--mute`, `--accent` and `--stage` from the page too, always in their dark values.

| what | how it looks |
| --- | --- |
| the laser | `#ff2e5f` with a pink-white core. It is the only red thing in a picture |
| liquid resist | a clear amber made from `#f2c94c`, deeper where it is thicker, with a bright rim |
| written polymer | honey (`#ffb84a`), as in the Blender pictures and far stronger than in reality; a clear body: it shows the studio behind it, bent by n = 1.52 at the near surface only |
| latent polymer | warm amber with bright edges: exposed, but still in the liquid. In reality it is nearly invisible there; the colour is chosen to be seen |
| glass | a faint cool blue; soft glass is nearly black and mirrors what stands on it |
| metals | gold, silver, silicon with their real reflectance |

The light is a dark studio with a few bright lamps: a large soft one above and to the left, two
narrow cool strips behind, and one key light that is fixed to the scene and throws soft shadows on
the substrate. The studio and a rim light behind the scene walk around with the camera, so that a
turned scene is lit as well as the first view. The spot of the laser lights up what stands around it
(like the brightness of the cone, that is not to scale). Dry glass and silicon show a mirror image,
which costs a second drawing of the scene at half the size, only while there is one. A material of
your own that sets `onBeforeCompile` keeps the translucency of polymer by calling
`Stage3D.shade(shader)` first. Tone
mapping keeps the colours of the look as they are and compresses only what is brighter than white;
what is brighter than white (the focus, a hot line) gets a restrained glow.

### What `Stage3D` itself offers

| name | what it is |
| --- | --- |
| `Stage3D.create(canvas, options)` | → a promise of a stage (above) |
| `Stage3D.materials` | the material factories |
| `Stage3D.look` | the colours |
| `Stage3D.coneAngle(na, n)` | → the half angle of the light cone in degrees, `asin(na / n)` |
| `Stage3D.voxelSize({ na, n, wavelength })` | → `[width, height]` of the two-photon focus in the unit of the wavelength (default 0.78 µm): the full width at half maximum of the squared intensity, an estimate (physics rule 3). NA 1.4 in n = 1.52: 0.22 × 0.53 µm |
| `Stage3D.shade(shader)` | the translucency and the bright edges of polymer, for the `onBeforeCompile` of a `MeshStandardMaterial` of your own |
| `Stage3D.quality` | `"auto"`, or `"high"` (see the option `quality`) |
| `Stage3D.supported()` | → is there WebGL at all? |
| `Stage3D.THREE` | three.js, once a stage exists (the same as `stage.THREE`) |
| `Stage3D.version` | the version of the stage, a string: `"1.0"` (as `Plot.version`) |

A stage also has `stage.remove(item)` (takes out what a kit function returned, a label, or a
three.js object, and frees its memory) and `stage.material(name)` (the stage's shared material of
that name).

A stage and the objects of the kit carry more properties than this file names (`stage.view`,
`stage.goal`, `stage.home`, `stage.look`, `stage.options`, `stage.orbit`, `stage.fov`,
`stage.autoRotate`, `stage.region`, `stage.radius`, `stage.key`, `stage.pipeline`, the fields of a
laser, a batch of lines or a resist, everything that starts with `_`). **What is not listed in this
file is internal and may change**; read it if you must, do not write to it.

## The physics rules

A picture of the course is a scientific illustration. These rules are not negotiable.

1. **z is the optical axis and points up.**
2. **The cone is real.** The half angle of the light cone of an objective is `asin(NA / n)`:
   `Stage3D.coneAngle(na, n)` in degrees. NA 1.4 in oil, glass or resist (n = 1.52): 67°, very
   wide. An air objective of NA 0.5: 30° in air (and 19° once inside the glass). Never draw a
   narrow "laser pointer" beam for a high-NA objective. `stage.laser` does it right when it gets
   the right `na`, `n` and `interfaces`.
3. **The voxel is taller than wide.** Two different sizes are in use; keep them apart and say
   which one you mean.
   * **The focus**: `Stage3D.voxelSize({ na, n, wavelength })` → `[width, height]`, the full width
     at half maximum of the squared intensity, after the formula of Zipfel, Williams and Webb,
     Nat. Biotechnol. 21, 1369 (2003). NA 1.4 in n = 1.52 at 780 nm: 0.22 × 0.53 µm; NA 0.5:
     0.59 × 5.8 µm. It is an estimate from a formula, not a measurement, and this source is not
     yet on the home page's list "Where the numbers come from": write "estimated" beside it. Use
     it wherever a dose or an intensity is drawn (the Gaussian of an isosurface, example 2).
   * **A hardened line as the course draws it**: 0.26 µm wide and 0.62 µm tall at NA 1.4, the
     default of `stage.lines` and of the glow of `stage.laser`, the same numbers as on the home
     page (`assets/home.js`); the course modules (1 and 15 included) now take their line sizes from
     the simulator (`PrintSim`). It is a drawing value **without a measured source**: it lies
     inside "about 0.2 × 0.6 µm" (`AGENTS.md`) and close to the full width at 1/e of the formula
     above (0.26 × 0.63 µm), and it is not a width at half maximum. What really hardens depends on
     how far the dose is above the threshold (module 4), so never present 0.26 × 0.62 µm as
     "the" voxel size of an objective.
4. **In the usual oil-immersion setup the light comes from below**, through the glass cover slip,
   and the structure grows upwards from the glass into the resist: `from: "below"`, the first
   layer at z = half the voxel height. In dip-in writing the objective dips into the resist and the
   structure hangs from the substrate: `side: "bottom"`, for a scene that shows the machine (module 9).
   The print player draws a dip-in job glass-down all the same, as the sample is looked at after
   development, with the cone coming from above (`assets/lab/PLAYER.md`).
5. **A picture is to scale and carries the scale bar, or it says what is not to scale.** Keep the
   scale bar; give lengths in real units. What the stage itself draws out of scale: the brightness
   of the cone (in reality thousands of times weaker than the focus; here it fades gently so that
   it can be seen), and the thickness of a `fade` substrate (a cover slip is 170 µm thick). Say so
   in the caption when it matters.
6. **Draw what the simulator's field hardens (net dose ≥ 1).** The hardened volume is where the
   net dose of `PrintSim.field` reaches 1 (`stage.isosurface`; `assets/lab/MODEL.md`, section 5.3).
   With the default memory `"fade"` the net dose of a point fades between exposures with a chosen
   memory time (300 ms for the presets, a teaching value inside the "several hundreds of
   milliseconds" measured by Waller and von Freymann 2016): lines written milliseconds apart add
   almost all of their net doses and can join before they touch, lines written a second apart add
   only a few percent. Draw merged lines as one solid, not as two overlapping rods, and take the
   numbers from `PrintSim` (`model().memoryTime`, `model().memoryAfter(x, gap)`), never from this
   page. `"recover"` (the resist forgets within tens of microseconds) and `"keep"` (nothing is
   forgotten) remain options of the API.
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
7. **A page holds few stages** (a browser allows about 16 WebGL contexts; every living stage is
   one). Call `stage.dispose()` when you replace one or hide it for good: it gives the context
   back, also when the canvas stays in the page.
8. Labels are HTML: a dozen is fine, hundreds are not. For many marks use `stage.spheres`.

## For readers who do not see the picture

A stage is a canvas: a screen reader sees nothing of what is drawn. So the stage makes the canvas
an image with a name (`role="img"`, `aria-label`), and every stage needs one sentence that says
what the picture shows:

```js
const stage = await Stage3D.create("scene", { label: "A woodpile of eight layers on a glass disc." });
stage.describe("The same woodpile after development: the liquid resist is gone.");   // when it changed
```

* Without `label` the name is the `aria-label` the canvas already has, or else just "3D picture.".
* When the stage can be turned (`orbit` is not `false`) the canvas is a keyboard stop
  (`tabindex="0"`), and the keys are added to the name by themselves: "Arrow keys turn it, + and -
  zoom, 0 resets." With `orbit: false` it is no keyboard stop.
* Say what is to be seen, not how it looks ("two lines that merge into one", not "a white blob").
  What the picture teaches must also stand in the text of the page: the label is a caption, not a
  replacement. The labels (`stage.label`) and the status line are ordinary HTML text over the
  canvas.
* Without WebGL the name is the label followed by the notice that the picture cannot be drawn.

## Without WebGL

When the browser has no WebGL (or three.js cannot start), `Stage3D.create` still resolves: to a
stub with the same methods, all of which do nothing, and the canvas shows a short notice.
`stage.webgl` is `false` then. Nothing is written to the console as an error. A module needs no
special case for it; `Stage3D.supported()` tells in advance.

The stub also carries the properties this file names, so that code written for the real stage
runs through: `stage.canvas`, `stage.over` (a `<div>` that is in no page: what you append to it is
never shown), `stage.wrap` (`null`), `stage.pxPerUnit` (`0`), `stage.time` (`0`), `stage.playing`
(`false`), `stage.units`, `stage.unitScale`, `stage.options`, `stage.view`, `stage.home` and
`stage.goal` (plain objects with `azimuth`, `elevation`, `zoom` and `target` as an array),
`stage.look`, and `stage.scene`, `stage.camera`, `stage.renderer`, `stage.THREE` (objects that
accept every call and do nothing). `stage.project()` answers `{ x: 0, y: 0, depth: 0, visible:
false }`; everything of the kit returns an object that accepts every call. A stage also survives the loss of its
WebGL context (a phone that puts the browser to sleep): the picture is rebuilt when it returns.

## The three.js bundle

`assets/vendor/three.min.js` is three.js r187, tree-shaken to what the stage and the modules use and
bundled into one classic script that defines `window.THREE` (with `edgeTable` and `triTable` of the
marching-cubes add-on attached). It is rebuilt with `bash tools/build-three.sh`; to make another
class of three.js available, add it to the list in that script. Its licence is next to it
(`LICENSE-three.txt`). Do not include it in a page yourself: `Stage3D.create` loads it.
