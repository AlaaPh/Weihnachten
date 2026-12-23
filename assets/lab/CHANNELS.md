# DLWChannels: a block with open channels

`assets/lab/channels.js` holds one structure and what a page can do with it: a polymer block with
hollow channels, open at both ends, on a supporting grid. It is the inverse of a waveguide array.
When the channels are filled with a material of higher refractive index, the filled channels are
the waveguide cores. A page can print the block, look into it, choose single channels and fill
each of them from 0 to 1.

**This is a teaching simulation. It is not Nanoscribe's software.** Powers, line sizes and results
are those of the threshold model (`assets/lab/MODEL.md`).

Contents: [Start](#start) · [The structure](#the-structure) · [Functions](#functions) ·
[The view](#the-view) · [What is drawn and what is computed](#what-is-drawn-and-what-is-computed) ·
[For the selective step](#for-the-selective-step) · [Tests](#tests)

## Start

```html
<div class="animation">
  <canvas id="scene" style="height:min(560px, 100vw)"></canvas>
  <div class="controls" id="choose"></div>
</div>
<script src="../../assets/common.js"></script>
<script src="../../assets/stage3d.js"></script>
<script src="../../assets/lab/gwl.js"></script>
<script src="../../assets/lab/sim.js"></script>
<script src="../../assets/lab/channels.js"></script>
<script>
(async function () {
  const stage = await Stage3D.create("scene", { size: [10.5, 6.8], target: [0, 0, 3.2], azimuth: 40, elevation: 28,
    label: "A polymer block with twelve open channels on a supporting grid; one corner is cut away." });
  stage.substrate({ size: 14, grid: 1 });
  const block = DLWChannels.create(stage, { cut: { col: 3, row: 3 } });
  block.buttons("choose");
  block.on("select", () => block.fill("all", 0).fill("selected", 0.6));
})();
</script>
```

## The structure

| what | value | origin |
| --- | --- | --- |
| spacing and radius of the channels, radius and pitch of the helix | `weak`: 1.65, 0.37, 0.36, 72 µm; `strong`: 1.40, 0.49, 0.89, 85 µm | stated: Jörg et al., New J. Phys. 19 (2017), [doi:10.1088/1367-2630/aa7c82](https://doi.org/10.1088/1367-2630/aa7c82), quotes in `data/facts.json` (`W2609416912`) |
| height of the real sample | 6.5 and 5.5 pitches: 468 and 467.5 µm | stated as pitches |
| honeycomb lattice, all axes with the same helix, printed as the inverse, on a grid | | described there |
| number of channels (12), height of the model (5 µm), edge, shape and size of the grid, marker, power, speed, line and layer distances | | **chosen for this model** |

The model is a **short section with the true transverse scale**: the simulator cannot compute a
block about 500 µm high. Say so on the page: the default section is about one hundredth of the
height of the real sample (`design.real.share`), and in it a channel leans by about 0.16 µm
(weak set). The helix cannot be seen as a helix.

* **Numbers.** Channel 1 is at the marker, a small fin at one corner. The numbers run along x,
  then row by row along y. With 4 columns and 3 rows: 1 to 4, 5 to 8, 9 to 12.
* **The grid** is two layers of bars: on the glass along y, on top of them along x, between the
  rows of channels. So every lower opening leads into the grid, and the grid is open to its sides.
* **bottom** is the end of a channel at the grid, **top** is the free end. The view shows the
  block standing on the glass. While it is written (dip-in) it hangs from the glass.

## Functions

They need no page and work in node (`require("./channels.js")`).

| call | what it gives |
| --- | --- |
| `DLWChannels.sets` | `{ weak, strong }`: `spacing`, `radius`, `helixRadius`, `helixPitch`, `turns` |
| `DLWChannels.design(params)` | the block as numbers, see below |
| `DLWChannels.script(params)` | the block as a GWL job. All sizes are `$variables` at its top: `$spacing $radius $helixR $pitch $cols $rows $height $edge $gridH $bar $marker $slice $hatch $grow` |
| `DLWChannels.simulate(design, { cell })` | `{ run, job, field, develop() }` of `GWL` and `PrintSim`; fill it with `field.addUntil(Infinity, ms)`. Default block, 0.07 µm cells: about a million cells, 1.5 s |
| `DLWChannels.drawn(design, { cell, cellZ })` | the exact shape as a field `{ data, dims, box, cell }`, 1 on the surface; 0.1 s. With a large `cellZ` a block of the real height works too |
| `DLWChannels.check(design, field)` | is it hollow? `{ ok, open, closed, onePiece, parts, voids, radius: { min, mean, max }, channels: [{ number, open, bottom, top, leaks, radius }] }` |
| `DLWChannels.objective`, `.resist` | the presets the job is made for: `"63x-dill"`, `"ip-dip"`. Pass them to `PrintLab.player` and `PrintLab.link` |
| `DLWChannels.colors` | `{ liquid, solid }`, for a key in the page |

`params` (all optional): `set` (`"weak"`), `cols` (4), `rows` (3), `height` (5), `helix` (`false`:
straight), and any of `spacing`, `radius`, `helixRadius`, `helixPitch`, `edge`, `gridHeight`,
`bar`, `marker`, `power`, `speed`, `slice`, `hatch`, `grow`.

`design()` returns `params`, `count`, `channels` (each: `number`, `col`, `row`, `x`, `y`,
`radius`, `neighbours`, `at(z)`: the axis at height z), `block` (`[[x0, y0, z0], [x1, y1, z1]]`),
`grid`, `marker`, `wall` (polymer between two channels), `real` (`height`, `turns`, `share`),
`problems` (texts), `ok`, `script()`.

`problems` lists what is outside `DLWChannels.ranges`. Inside them the test proves the block open,
closed and solid. Two limits come from the model: with 40 % power, or in a block so large that a
layer takes longer than the resist remembers, bubbles stay in the walls.

To show the **writing** of the block, give the script to the player. The default block of either
set is just small enough for the player and the print lab to compute it whole; a larger one is
computed in a framed box only, unless the player gets more `maxCells`.

```js
const d = DLWChannels.design();
PrintLab.player("print", { script: d.script(), objective: DLWChannels.objective, resist: DLWChannels.resist });
```

## The view

`DLWChannels.create(stage, options)` returns the view at once. It shows the drawn shape first and
changes to the simulator's developed surface when that is ready (a few seconds).

| option | meaning | default |
| --- | --- | --- |
| `params` or `design` | the block | the default block |
| `source` | `"simulator"`, or `"drawn"` for the exact shape only (light; say on the page that it is drawn) | `"simulator"` |
| `cell`, `cellZ` | the size of the samples in µm (`cellZ` for the drawn shape only) | `0.07` |
| `select` | `"multi"`, `"single"` or `"none"` | `"multi"` |
| `labels` | the numbers beside the openings | `true` |
| `clear` | 0: polymer as in the other pictures; up to 1: more and more see-through | `0` |
| `cut` | as for `cutAway` | none |
| `side` | where the liquid enters: `"bottom"` or `"top"` | `"bottom"` |
| `budget` | milliseconds of computing at a time | `9` |

Methods return the view, so calls can be chained. `which` is a number, a list of numbers,
`"selected"` or `"all"`.

| call | what it does |
| --- | --- |
| `select(which)`, `toggle(n)`, `selected` | the chosen channels. `select([])` clears the choice |
| `buttons(element, label)` | puts one button per channel into the page: the way to choose with the keyboard and with a screen reader. Always offer it: a click in the picture is only the shortcut |
| `fill(which, u)`, `fills()` | how far the liquid stands, 0 to 1 of the length, with a meniscus at its front |
| `setSide(which, "bottom" or "top")` | the end at which it enters |
| `harden(which, u)` | from the colour of the liquid (0) to that of a solid core (1). Setting the fill to 0 resets it |
| `channel(n)` | `{ number, col, row, neighbours, radius, length, bottom, top, fill, side, solid, selected, hidden }`; `bottom` and `top` are the points of the two openings |
| `cutAway(cut)`, `cut` | `{ x }` takes away what lies beyond x, `{ y }` what lies before y, `{ z }` what lies above z; two together only the corner. `{ col: 3 }` cuts through the middle of column 3, `{ row: 3 }` between rows 2 and 3. `null` closes the block |
| `setClear(u)` | see `clear` |
| `pick(clientX, clientY)` | the number of the channel at a place of the window, or 0 |
| `ready` | a promise: the simulated surface is shown |
| `source`, `report` | `"drawn"` or `"simulator"`; the result of `check` for the simulated block |
| `dispose()` | takes everything out of the stage and the page |

Events, `on(name, fn)` and `off(name, fn)`: `"select"` (list of numbers), `"fill"` (list of
fills), `"source"`, `"progress"` (0 to 1 while the simulator works).

A click chooses a channel at its opening; in a cut or see-through block also at its side. A drag
turns the scene as always. Good views: `azimuth: 40, elevation: 28` for a cut with `col`;
`azimuth: -28, elevation: 30` for a see-through block, with channel 1 in front.

`fill` is the position of the liquid, not a time. How fast real channels fill is the page's
subject: compute the position there and pass it on, for example in `stage.onFrame`.

## What is drawn and what is computed

* The surface with `source: "simulator"` is the net dose of `PrintSim.field` at the threshold,
  after `PrintSim.develop`. Its ribs are the lines and layers of the job.
* The surface with `source: "drawn"` is geometry: no dose, no ribs.
* The cut faces are cut by the program, not printed.
* The liquid is **drawn**: a column of the radius of the channel with a meniscus for a contact
  angle of 25 degrees (chosen). Flow, wetting, shrinkage and trapped air are not simulated.
* The colours of liquid and solid core are chosen to be told apart. Both are nearly clear in reality.
* Shrinkage of the block is not drawn.

## For the selective step

Filling only chosen channels is ready in the state (`select`, `fill`, `setSide`, `harden` work per
channel). The tool that does it is **not drawn and not offered**. Its details follow from a source
that is still to come; do not invent them.

The hook: `view.setNeedle(object)`. The object gets `aim(list)` at once and whenever the choice or
the side changes. The list holds one entry per chosen channel:
`{ channel, side, opening: [x, y, z], direction: [0, 0, 1 or -1], radius }`. `opening` is the end
where the liquid enters, `direction` points into the channel. `setNeedle(null)` removes it. The
view draws nothing for it.

## Tests

`node tools/lab/test-hollow.js` (about 20 s; `--quick`: the two sets of the paper only;
`--browser`: also the 3D view, needs Playwright). It prints the block in the simulator for the
paper's sets and for parameters at the ends of `DLWChannels.ranges`, and searches the net dose:
every channel open from end to end, no way through a wall, one piece on the glass, no bubble, and
the radius within 0.035 µm of the stated one (0.015 µm on average).
