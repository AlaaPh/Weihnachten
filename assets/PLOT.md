# Plot: the 2D chart of the course

`assets/plot.js` draws the charts of the course: curves against two axes, a threshold, the part
that hardens, a measure with its number, a readout under the pointer. It is plain canvas with no
dependency. This file is its reference, for the people and agents who write modules. The five charts
of the demo page `tools/demo/plot.html` are worked examples; open it to see what a chart can do.

Contents: [Start](#start) · [Two examples](#two-complete-examples) · [Making a chart](#making-a-chart) ·
[The parts](#the-parts-of-a-chart) · [Changing a chart](#changing-a-chart) ·
[Labels and legend](#labels-and-legend) · [Crosshair and readout](#crosshair-and-readout) ·
[Colours](#colours-what-means-what) · [Without seeing the picture](#for-readers-who-do-not-see-the-picture) ·
[Helpers](#helpers) · [What a chart does by itself](#what-a-chart-does-by-itself) · [Limits](#limits)

## Start

A page includes `assets/common.js` and then `assets/plot.js`: two classic scripts, both local. It
works from `file://` and on GitHub Pages; nothing comes from the internet. A chart is a `<canvas>`
in the dark stage of the look, with its sliders in the `.controls` row below it:

```html
<div class="animation">
  <canvas id="chart"></canvas>
  <div class="controls">
    <label>Laser power <input id="power" type="range" min="80" max="180" value="130"> <span id="value"></span></label>
  </div>
</div>
...
<script src="../../assets/common.js"></script>
<script src="../../assets/plot.js"></script>
<script>
const plot = Plot.create("#chart", {
  x: { label: "Distance from the centre of the line", unit: "nm", min: -450, max: 450 },
  y: { label: "Dose, in units of the threshold dose", min: 0, max: 3.5 },
});
plot.curve((x) => 1.69 * Math.exp(-4 * x * x / (238 * 238)), { name: "dose", label: "dose of one line", color: "dose", fill: true })
    .hline(1, { label: "threshold" });
</script>
```

The conventions:

* **The canvas needs no size.** It is as wide as its box; its height follows from `aspect` or
  `height` (see below). Do not paint a background: the stage shows through.
* **Every part has a name.** `plot.set(name, ...)` changes it later, from a slider. Give the name
  yourself (`name: "dose"`). Without one it is the label, when no other part has that name
  already; else the kind and its running number among **all** parts of that kind, named ones
  included, and an area counts as a curve: after a named curve and a named area, the first
  unnamed curve is `curve3`, not `curve1`. A part you want to change later needs a name of its own.
* **Every call returns the plot**, so calls can be chained.
* **Numbers are in the units of the axes**, never in pixels (the two exceptions, `dx` and `dy` of a
  note, say so).
* **The y-axis is titled at the top left**, horizontally, so nobody has to turn their head. Write
  the quantity as the label and the unit separately: `{ label: "Line width", unit: "nm" }` becomes
  "Line width (nm)".
* A chart that is not inside an `.animation` box gets a stage of its own (the same dark
  background, and a margin). Inside the box is the normal case.

## Two complete examples

### 1. A slider moves a curve: the dose across a line

The two-photon dose across a written line, D(x) = D₀ exp(−4x²/w₀²), against the threshold. The
part above the threshold hardens; its width, w₀ √ln(D₀/D_th), is measured in the picture.

```html
<div class="animation">
  <canvas id="dose"></canvas>
  <div class="controls">
    <label>Laser power <input id="power" type="range" min="80" max="180" value="130"> <span id="power-value"></span></label>
    <output id="result" for="power"></output>
  </div>
</div>
<details><summary>The curve as a table</summary><div id="dose-table"></div></details>
<script src="../../assets/common.js"></script>
<script src="../../assets/plot.js"></script>
<script>
const W0 = 238;                                            // nm: the 1/e² radius of the focus across the beam
const profile = (ratio) => (x) => ratio * Math.exp(-4 * x * x / (W0 * W0));

const plot = Plot.create("#dose", {
  x: { label: "Distance from the centre of the line", short: "Distance x", unit: "nm", min: -450, max: 450 },
  y: { label: "Dose, in units of the threshold dose", short: "Dose ÷ threshold", min: 0, max: 3.5 },
  label: "The two-photon dose across a written line, a Gaussian, in units of the threshold dose. " +
    "The part above the dashed threshold hardens: its width is the width of the line.",
});
plot.band(0, 0, { name: "hardened", label: "hardens", color: "white" })
    .curve(profile(1), { name: "dose", label: "dose of one line", short: "dose", color: "dose", fill: true })
    .hline(1, { name: "threshold", label: "threshold" })
    .span(0, 0, 0.45, { name: "width" });

const power = document.getElementById("power");
function show(event) {
  const p = power.value / 100, ratio = p * p;              // the dose grows with the square of the power
  const width = ratio > 1 ? W0 * Math.sqrt(Math.log(ratio)) : 0;
  const animate = !!event;                                 // glide when the slider moved, not on the first call
  plot.set("dose", profile(ratio), { animate })
      .set("hardened", [-width / 2, width / 2], { animate, hidden: !width })
      .set("width", [-width / 2, width / 2, 0.45], { animate, hidden: !width, label: Math.round(width) + " nm" });
  document.getElementById("power-value").textContent = p.toFixed(2) + " × threshold";
  document.getElementById("result").textContent = width ? "line width " + Math.round(width) + " nm" : "below the threshold: nothing hardens";
}
power.addEventListener("input", show);
show();
document.getElementById("dose-table").append(plot.table(13));
</script>
```

### 2. A logarithmic axis, points, a marker and the readout: the size of a voxel

Width and length of a voxel against the dose, w₀ √ln R and 2 z_R √(√R − 1). The chart reports what
the crosshair reads to the page (`plot.onHover`), and the page writes it under the chart.

```html
<div class="animation">
  <canvas id="voxel"></canvas>
  <div class="controls">
    <label>Dose <input id="dose" type="range" min="0" max="100" value="30"> <span id="dose-value"></span></label>
    <output id="under-pointer">Point at the chart to read both curves.</output>
  </div>
</div>
<script src="../../assets/common.js"></script>
<script src="../../assets/plot.js"></script>
<script>
const W0 = 238, ZR = 416;                                  // nm: the radius of the focus and its Rayleigh length
const width = (r) => (r >= 1 ? W0 * Math.sqrt(Math.log(r)) : NaN);            // NaN: no curve there
const length = (r) => (r >= 1 ? 2 * ZR * Math.sqrt(Math.sqrt(r) - 1) : NaN);
// a curve can also be a list of points [x, y], as a measurement or a simulation gives them:
const sampled = Array.from({ length: 60 }, (_, i) => { const r = Math.pow(20, i / 59); return [r, width(r)]; });

const plot = Plot.create("#voxel", {
  x: { label: "Dose, in units of the threshold dose", short: "Dose ÷ threshold", min: 0.5, max: 20, log: true },
  y: { label: "Size of the voxel", unit: "nm", min: 0, max: 1700 },
  aspect: 0.45,
});
plot.vline(1, { name: "threshold", label: "threshold" })
    .curve(length, { name: "length", label: "length, along the beam", short: "length", color: "polymer" })
    .curve(sampled, { name: "width", label: "width", color: "white" })
    .marker(2, length(2), { name: "dot", color: "polymer" })
    .annotate(10, width(10), "the width grows slowly", { short: "grows slowly", leader: true, dy: 34 });

const dose = document.getElementById("dose");
function show(event) {
  const r = Math.pow(20, dose.value / 100);                // the slider is logarithmic too: 1 to 20
  plot.set("dot", [r, length(r)], { animate: !!event, label: Math.round(length(r)) + " nm" });
  document.getElementById("dose-value").textContent = r.toFixed(2) + " × threshold";
}
dose.addEventListener("input", show);
show();

plot.onHover((info) => {                                   // info is null when the crosshair is gone
  const out = document.getElementById("under-pointer");
  if (!info) { out.textContent = "Point at the chart to read both curves."; return; }
  const [l, w] = info.values;                              // in the order the curves were added
  out.textContent = isFinite(l.y) ? "at " + info.x.toFixed(2) + " × threshold the voxel is " + (l.y / w.y).toFixed(2) + " times longer than wide"
    : "below the threshold nothing hardens";
});
</script>
```

## Making a chart

### `Plot.create(canvas, options)` → a plot

`canvas` is the element or a selector. All options are optional.

| option | meaning | default |
| --- | --- | --- |
| `x`, `y` | the two axes, see the next table | a range found from the data |
| `aspect` | height divided by width, kept between `minHeight` and `maxHeight` | `0.5` |
| `minHeight`, `maxHeight` | the limits for `aspect`, in CSS pixels | `280`, `460` |
| `height` | a fixed height in CSS pixels, instead of `aspect` | |
| `legend` | `true`: always a legend above the plot. `false`: never. Otherwise: direct labels, and a legend only when they do not fit | automatic |
| `label` | what a screen reader says for the chart (the `aria-label`). Without it the chart describes itself from its axes and curves | a summary |
| `pad` | a margin inside the canvas, in CSS pixels | `0` in an `.animation` box, `12` outside |
| `intro` | `false`: the curves are not drawn in from left to right the first time the chart is seen | `true` |

Instead of `aspect` or `height` the canvas may have a height in CSS (`style="height:260px"`).

An axis:

| option | meaning | default |
| --- | --- | --- |
| `label` | the quantity, "Line width" | none |
| `unit` | its unit, "nm". It is added to the title in brackets and to the readout | none |
| `short` | a shorter label for a narrow chart (under 480 px wide) or when the long one does not fit | the label |
| `min`, `max` | the range. Leave one out and it is found from the data: for x from the points, for y from what the curves reach in the x-range (starting at 0 when nothing is negative) | automatic |
| `log` | `true` for a logarithmic axis: ticks 1, 2, 5, 10 ..., fine grid lines, and curves have no value where they are not positive | `false` |
| `ticks` | a list of values, when the round ticks the chart finds are not the ones you want | automatic |
| `format` | a function from a value to its text, for the ticks and the readout | round numbers |

A curve given as a function needs `min` and `max` of the x-axis.

When the canvas is put on the page while hidden (in a closed `<details>`, a hidden tab) the chart
waits, and draws itself when it gets a width.

## The parts of a chart

Options that every part understands:

| option | meaning |
| --- | --- |
| `name` | the name for `plot.set` and `plot.remove`. Adding a part with a name that exists replaces that part |
| `label` | its text in the chart, in the legend and in the readout. `"z_R"` and `"I^2"` set a subscript and a superscript, see [Labels and legend](#labels-and-legend) |
| `short` | the label on a narrow chart (under 480 px wide). `short: ""` leaves the label out there |
| `color` | a colour of the course (`"laser"`, `"dose"`, `"polymer"`, `"white"`, `"teal"`, `"sea"`, `"ink"`, `"mute"`), see [Colours](#colours-what-means-what), or any CSS colour |
| `hidden` | `true`: not shown. Changing it with `plot.set` fades the part in or out |

### `plot.curve(data, options)`

`data` is a function `(x) => y`, or a list of points `[[x, y], ...]` (or `[{ x, y }, ...]`), which
are joined by straight lines. Where the function returns `NaN` the curve has a gap.

| option | meaning | default |
| --- | --- | --- |
| `color` | see above | the next colour of the series palette |
| `width` | the width of the line in CSS pixels | `2` |
| `dash` | `true` for a dashed line, or a pattern such as `[2, 3]` | solid |
| `fill` | `true`: a soft surface between the curve and its base line; a number sets how strong (0 to 1) | none |
| `base` | the base line of the fill: a number, or a function `(x) => y` (the fill then lies between two curves) | 0 (the lower end of a logarithmic axis) |
| `x0`, `x1` | draw the curve and its fill only between these two values of x | everywhere |
| `opacity` | 0 to 1, for a curve that should stay in the background | `1` |
| `glow` | `false`: no soft halo around the line | `true` |
| `core` | `true`: the pink-white core of the laser inside the line | only for `color: "laser"` |
| `labelAt` | the value of x at which the direct label should sit | where there is room |
| `readout` | `false`: the curve is left out of the readout and the table | `true` |
| `unit`, `format` | the unit and the number format of this curve in the readout, when they differ from the y-axis | those of the y-axis |

### `plot.area(data, options)`

A surface without a line: the same as a curve with `fill: 0.26` and no stroke (`line: true` adds
the line). Its colour is `"dose"` unless you say otherwise. With `base`, `x0` and `x1` it shades
exactly the tip of a curve above a threshold:

```js
plot.area(dose, { name: "tip", base: 1, x0: -86, x1: 86, color: "white" });
```

### `plot.hline(y, options)` and `plot.vline(x, options)`

A reference line across the whole plot. It is **dashed** unless you say `dash: false`, because
reference lines are thresholds and limits. Colour `"mute"`, width 1.5.

| option | meaning |
| --- | --- |
| `at: "left"` | (hline) the label prefers the left end of the line; otherwise the right end |
| `legend` | `true`: the label goes into the legend (which is then shown), not onto the line. `false`: it never does |

### `plot.band(x0, x1, options)`

A stretch of x shaded from top to bottom, with a hairline at each edge: "this part hardens".
`plot.band([[a, b], [c, d]], options)` shades several stretches as one part with one label, and
`plot.band([], options)` starts empty. Colour `"polymer"` unless you say otherwise; `opacity` makes
it fainter.

### `plot.marker(x, y, options)`

A dot with a little light around it. Options: `color` (default `"ink"`), `r` (radius, 4.5), `label`.
The label sits beside the dot.

### `plot.annotate(x, y, text, options)`

A note about the point (x, y).

| option | meaning | default |
| --- | --- | --- |
| `leader` | `true`: a thin line from the text to the point | `false` |
| `dx`, `dy` | where the text sits, in CSS pixels from the point (the centre of the text) | `0`, `-24`: above the point |
| `at` | instead of `dx`, `dy`: the place of the text in the units of the axes, `[x, y]` | |

A note is named by its text unless you give it a `name` (do that when the text changes).

### `plot.span(x0, x1, y, options)`

A measure: a horizontal bar from x0 to x1 at the height y, with end marks, and its `label` over
it ("168 nm"). Colour `"ink"`.

## Changing a chart

### `plot.set(name, data, options)`

Changes the part called `name`. `data` is what the part was made from:

| part | `data` |
| --- | --- |
| curve, area | a function or a list of points |
| hline, vline | a number |
| band | `[x0, x1]`, or a list of such pairs |
| marker | `[x, y]` |
| note | `[x, y]`, the point it is about |
| span | `[x0, x1, y]` |

`null` leaves the data as it is. Every option in `options` replaces the one given before:
`{ label: "172 nm" }`, `{ hidden: true }`, `{ color: "laser" }`, `{ x0: -86, x1: 86 }`.

`{ animate: true }` lets the part glide from what is shown to the new numbers in a quarter of a
second (`animate: 400` for 400 ms). A curve glides point by point, so the old and the new curve may
be different functions or different lists of points. Call it in the `input` listener of a slider;
pass `animate: false` (or nothing) on the first call. When the visitor asked the system for reduced
motion, or while the chart is out of view, the change is shown at once.

### The rest

| call | what it does |
| --- | --- |
| `plot.remove(name)` | takes a part out |
| `plot.domain({ x: [lo, hi], y: [lo, hi] }, { animate: true })` | another range for one or both axes; it glides when `animate` is set |
| `plot.redraw()` | measures all text anew and draws again. Normally never needed: the chart notices by itself when its data, its size or its place on the page changes |
| `plot.destroy()` | removes the listeners (also the one on the system's reduced-motion setting) and the observers. The canvas stays, with its last picture and its classes, but it is no chart any more: `role`, `aria-roledescription`, `aria-label` and `tabindex` go back to what the canvas had before, so it is no keyboard stop that does nothing |
| `plot.canvas` | the `<canvas>` element |

`plot._layout()` and `plot._join()` are on every plot too. They are internal (the first is for the
tests, the second is what `Plot.link` calls) and may change; so may anything else that is not
listed in this file.

## Labels and legend

The chart places every label itself.

* **A curve is labelled at the curve**, with a short piece of line in its colour in front of the
  text. The chart looks at many places along each curve (over it, under it, beside it) and takes
  the one with the most room: away from other curves, not in a shaded band, near the top of the
  curve. `labelAt` pins the place along x.
* **A reference line is labelled on the line**, at its right end (or the left one).
* **A band is labelled inside it at the top**, or beside it when it is too narrow.
* **A marker, a measure and a note** carry their text beside them. The label of a marker stays
  nearer to its own dot than to any other.
* **Labels never overlap, and never leave the plot.** A label whose places are all taken looks for
  the nearest free spot (a marker's or a note's label then gets a thin line back to its point; the
  label of a reference line moves only along its line).
  If there is no free spot at all, on a chart too small for all its labels, that label is left
  out: the readout and the table still carry it. Give long labels a `short` form for narrow charts.
* **A legend appears only when the direct labels do not fit**: when the label of a curve or a
  band would cover another label, leave the plot, or lie on a piece of a curve. Then all curves
  and bands are listed above the plot instead (beside the title when there is room, otherwise in
  rows of their own, and the canvas grows by these rows so that the plot keeps its size). A
  reference line whose label finds no place on its line joins the legend too. `legend: true` in
  `Plot.create` asks for the legend from the start, `legend: false` forbids it; then a curve
  label that does not fit takes the nearest free spot, even on a curve.
* The decision is made when the chart is at rest, not in the middle of a glide, and it stays
  until the chart gets another width or another part. So a legend does not come and go while a
  slider moves.
* A label that has to change its place glides there. The place it had gets a bonus, so that it
  does not jump back and forth.
* Numbers inside a label are set in IBM Plex Mono like every number of the course: write
  `"168 nm"`, `"1.69 × threshold"`, and the chart does the rest.
* **Symbols:** an underscore sets a subscript and a caret a superscript, in every label and
  title: `"z_R"`, `"D_th"`, `"w_0"`, `"I^2"`, and with braces for more than one word,
  `"t^{-1/2}"`. A screen reader and the table get the text without the mark-up.

## Crosshair and readout

* **Mouse or pen:** a crosshair follows the pointer. A box beside it reads the value of x and of
  every curve there, the numbers in the monospaced face, with the unit.
* **Finger:** a tap sets the crosshair (when the finger is lifted), a horizontal drag moves it. A
  vertical drag scrolls the page and leaves the chart as it was: no crosshair appears, and
  `plot.onHover` is not called. The crosshair stays until the visitor taps somewhere else.
* **Keyboard:** the chart can be focused with Tab. ← and → move the crosshair by a hundredth of the
  plot, with Shift by a tenth; Home and End jump to the ends; Esc takes it away. What it reads is
  also spoken by a screen reader.
* A curve with `readout: false` or without a label and a name of its own is left out.

`plot.onHover((info) => { ... })` calls your function whenever the crosshair moves:
`info` is `{ x, values: [{ name, label, y }, ...] }` with one entry per curve in the order they
were added, or `null` when the crosshair is gone. `plot.hover(x)` puts the crosshair at x yourself
(`plot.hover(null)` removes it) without calling the functions of `onHover`.

`Plot.link([plotA, plotB])` is for charts that stand one above the other with the same x-axis:
they get the same left and right margin, so that their axes line up, and one crosshair that moves
in all of them. Give only the lowest one a title on its x-axis.

## Colours: what means what

The series colours `laser`, `dose`, `polymer`, `ink` and `mute` come from the look
(`assets/style.css`) through `Anim.color`, so a chart changes with the look; so do the stage of a
chart that stands alone (`--stage`, `--stage-line`), the halo behind text (`--stage`) and the
focus ring, which is the site's (`--laser`). **Defined in `plot.js` itself**, because the look has
no token for them: `white`, `teal` and `sea`, the faint tint of the grid and of the axis, and the
box of the readout. Every chart is on the dark stage, in the light theme too. Use a colour for what it means
in the course, so that a reader who has seen one chart can read the next:

| name | colour | what it means in the course |
| --- | --- | --- |
| `"laser"` | red `#ff2e5f`, with a pink-white core | the laser and its intensity. The only red thing in a picture |
| `"dose"` (also `"resist"`) | amber `#f2c94c` | the dose the resist received, and the liquid resist itself |
| `"polymer"` (also `"accent"`) | violet `#8f97ff` | hardened polymer, in the shade |
| `"white"` | violet-white `#e8ebff` | hardened polymer, in the light; the stretch that hardens |
| `"teal"` `#4ad0ba`, `"sea"` `#1d97a2` | | a further quantity that is none of the above (a ratio, a second material) |
| `"ink"`, `"mute"` | light text, quiet text | measures and notes; reference lines |
| **dashed**, whatever the colour | | a threshold or a limit. Curves are solid; keep `dash` on a curve for a model beside a measurement |

A curve without a `color` takes the next one of the series palette, in this order: polymer, teal,
dose, white, sea, laser (`Plot.palette`). The six stay apart for readers with red-green colour
blindness: under simulated protanopia and deuteranopia (the model of Machado, Oliveira and
Fernandes, 2009) every pair differs by at least 13 units of ΔE in OKLab × 100, with normal vision
by at least 16. Against the stage every one has a contrast of at least 5.3 : 1. Colour is never the
only sign: every curve has its label at the curve or in the legend, and the readout names it.

More than six curves in one chart repeat the colours; that is the moment to draw two charts.

## For readers who do not see the picture

* The canvas has `role="img"` and an `aria-label`. Write it yourself, as one or two sentences that
  say what the chart shows and what to see in it: the `label` option of `Plot.create`, or
  `plot.describe(text)` later (for instance when a slider changed what the chart shows). Without
  it the chart says its axes, the ranges it shows (also when they were found from the data; the
  label is renewed when they change) and the names of its curves.
* `plot.table(rows)` returns a `<table>` with the same numbers (x and every curve, `rows` rows,
  9 unless you say otherwise; one row is the left end of the x-axis), and keeps it up to date. Put it into a `<details>` under the chart,
  as the demo page does.
* The keyboard crosshair speaks its readout through a live region.

## Helpers

| call | what it does |
| --- | --- |
| `Plot.above(f, level, x0, x1, steps)` | → `[[a, b], ...]`: the stretches between x0 and x1 where `f(x)` is at or above `level`, found to a fraction of a nanometre. For `plot.band`: "the resist hardens where the dose is above the threshold" |
| `Plot.color(name)` | the CSS colour behind a name of the table above, for a line of your own (the key beside a slider) |
| `Plot.palette` | the names of the series palette, in order |
| `Plot.link(plots)` | see [Crosshair and readout](#crosshair-and-readout) |
| `Plot.version` | the version of the helper, a string: `"1.0"` (as `Stage3D.version`) |

## What a chart does by itself

* It waits for the two typefaces of the look before its first picture (at most a second and a
  half), so that the text does not jump.
* It is crisp at any device pixel ratio and any zoom: hairlines lie on device pixels.
* It lays itself out again when its box changes size. Under 480 px of width it takes smaller type
  (never under 11 px), fewer ticks and the `short` labels; it stays readable at 320 px.
* It draws a picture only when something changed. There is no loop running all the time.
* It does not draw while it is scrolled out of view (the first picture excepted, so that a
  printed page has it), and catches up when it comes back.
* The first time it is seen its curves are drawn in from left to right, in under a second.
* When the visitor asked the system for reduced motion there is none of this: no drawing-in, no
  gliding, every change is shown at once.

## Limits

* One x-axis and one y-axis. Two quantities with different units go into two charts, one above the
  other, linked with `Plot.link`.
* An axis runs from the smaller value to the larger one (a reversed range is turned round), and a
  logarithmic axis starts above zero (a `min` of 0 becomes a thousandth of `max`).
* Ticks are written out in full: choose the unit so that the numbers are handy (nm, not m), or
  give the axis a `format`.
* Lines, surfaces, dots and text. No bars, no maps of colour, no error bars.
* The crosshair reads curves; it does not read markers, bands or notes.
* A curve is sampled about every 1.25 pixels. A function with a feature narrower than that (a
  resonance a nanometre wide in a plot a micrometre wide) needs a list of points that contains it.
