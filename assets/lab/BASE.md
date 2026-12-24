# DLWBase: the infiltration base

`assets/lab/base.js` is the one source for the printed base that leads two liquid resists to
different channels of a waveguide block. Take every number, shape and channel list from it; do not
type a size of the base anywhere else. Tests: `node tools/lab/test-base.js`.

Rebuilt after A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020. It is a new drawing, not the
original file. Say this on every page that shows it. Page numbers below are pages of that thesis.

## Three marks for a size

| mark | meaning |
| --- | --- |
| `text` | written in the thesis |
| `figure` | read from a figure there: 2 to 3 µm (from axes) or 5 to 10 % (from photos) uncertain |
| `chosen` | chosen by us, because the thesis does not give it |

A page shows the three marks differently. `DLWBase.status` holds a sentence for each.
The success rates come **without the number of samples** (`DLWBase.successNote`): always say so.

## Use

```html
<script src="../../assets/stage3d.js"></script>
<script src="../../assets/lab/base.js"></script>
```
```js
const d = DLWBase.design("V4b");                      // the two-liquid base
const f = DLWBase.flood(d);                           // f.channels[i].liquid: "A", "B", "mixed", "closed", "dry"
const stage = await Stage3D.create("c", { size: 560, target: [0, 0, 15], crevices: false });
d.parts.forEach((p) => stage.mesh(DLWBase.geometry(stage.THREE, p.mesh), material));
stage.mesh(DLWBase.geometry(stage.THREE, DLWBase.liquid(f, "A", 150)), blue);   // the first 150 µm of way
```

Give the stage `crevices: false`: at this size the shade in crevices leaves faint straight lines on the
flat faces. Lengths are µm, the block centre is x = y = 0, the glass z = 0, bars lie along x,
tunnels along y. Liquid A comes from +y, B from -y.

| call | gives |
| --- | --- |
| `versions` | the story: `id, name, pages, figures, success, successPage, idea, problem, liquids` |
| `patterns` | `checkerboard`, `rows`, `island` for V5: `id, name, page, idea` |
| `sizes(version, pattern)` | the table: `key, value, status, page, name, note` |
| `design(version, options)` | `parts` (`id, kind, name, order, mesh`), `channels`, `sizes`, `table`, `block`, `bounds`, `size`. Options: `wall: false` (no separating wall or pattern), `crosses: false` (blunt bar ends; in V3a no stop tips), `pattern` (V5), `cut: true` (half of the block, so that one looks into five channels). `order` is the order of writing: ring, crosses, bars and tunnels, block |
| `flood(design, { z, cell })` | which liquid reaches which channel (below). `arrives.A`, `arrives.B`: way from the tunnel mouth in µm; `count`; `reach.A`: the longest way; `grid`, `solid`, `dist.A`, `dist.B` for a flat picture |
| `creep(design)` | `around`: can a liquid outside run round the end of a bar? `way`: how far that is; `grid`, `dist` for a picture |
| `liquid(flood, side, reach, options)` | the liquid as a mesh, up to `reach` µm of way. `{ first: true }` stops it where it meets the other one (use it without the wall) |
| `column(channel, z0, z1)` | the liquid in one channel |
| `geometry(THREE, mesh)` | a geometry with normals. That of a liquid has the attribute `way`: build it once and let a shader hide what lies behind the front |
| `obj(design)`, `volume(mesh)` | Wavefront OBJ text (z up, 1 unit = 1 µm); volume in µm³ |

For Blender: `node tools/lab/test-base.js --export <folder>` writes OBJ files (parts and liquids as
objects) and JSON files with sizes, marks and the channel list.

The parts are separate bodies that run into each other at the joints, as they do in the print. Draw
the printed parts opaque; for one single body use a boolean union in Blender. `design` takes about 10 ms,
`flood` and `creep` 10 to 90 ms: work them out once per change of a switch, not per picture.

## How the way of the liquid is found

Nothing is typed in. The parts are cut at one height, just below the block. From the mouth of each
tunnel the free cells (0.5 µm) are searched. A cell counts when the block is above it or when it lies
between two walls at most 35 µm apart. A channel gets a liquid when a searched cell lies under its open end.

* With the wall: 26 channels get A, 26 get B, the 13 of the middle row stand on the wall and stay empty.
* Without the wall both liquids reach all 65: they mix.

`creep` is a rule of ours, not physics: outside, a liquid follows the foot of a wall (within 4 µm) as
long as the wall beside it is at least 5 µm high. A ramp that falls to the glass ends its way. The test
shows that the answer does not hang on these two numbers. The rule draws what the thesis reports
(p. 31 to 35). It knows no drop size, no wetting and no speed, and it cannot give a success rate:
with it every cross always works, while in the experiment very large drops ran over (p. 37).

## The two-liquid base (V4b)

| key | µm | what | source | note |
| --- | --- | --- | --- | --- |
| `blockRadius` | 50 | outer radius of the block | figure, p. 26 | 93 to 103 across in several photos |
| `blockInner` | 40 | radius of the inner disc with the channels | figure, p. 26 | 75 to 78 across in Fig. 9 and 11; outside it the block was written with more power |
| `blockHeight` | 175 | height of the block | figure, p. 27 | at least this much: a fallen block in Fig. 10 is about 174 long. The design height is not given |
| `columns` | 13 | channels in one row | figure, p. 26 | counted in Fig. 9 |
| `rows` | 5 | rows of channels | figure, p. 26 | counted in Fig. 9 |
| `pitchX` | 5 | distance of the channels along a row | figure, p. 26 | 4.7 to 4.8 in Fig. 9 and 11, rounded |
| `pitchY` | 10 | distance of the rows | figure, p. 26 | 9.4 to 9.8 in Fig. 9 and 11, rounded |
| `diameters` | 1, 2, 3, 4, 5 | channel diameter, one per row | text, p. 26 | which row lies where is chosen by us |
| `drawnMax` | 4.4 | largest diameter that is drawn | chosen | at a distance of 5, holes of 5 would touch |
| `ringHeight` | 20 | height of the ring | text, p. 35 |  |
| `ringOuter` | 50 | outer radius of the ring | figure, p. 35 | about 107 across in Fig. 18, set equal to the block |
| `ringInner` | 40 | inner radius of the ring | chosen | so the ring is 10 thick |
| `opening` | 25 | width of the two openings | figure, p. 35 | two readings of Fig. 18: 19 to 22 and 23 to 26 |
| `wall` | 11 | thickness of the separating wall | figure, p. 35 | the wall is in the text (p. 36), its thickness is read from Fig. 18 |
| `overlap` | 3 | how deep the ring reaches into the block | figure, p. 36 | the block starts at a height of 17 in Fig. 19 |
| `flank` | 34 | how far the slanted flank of the ring reaches out on the glass | figure, p. 36 | Fig. 19; the ring is wider at the glass than at the top |
| `flankRise` | 23 | height over which the flank falls these 34 | figure, p. 36 | Fig. 19; about 34 degrees to the glass |
| `flankWidth` | 24 | width of the flank | chosen | a little wider than the bar that lies on it |
| `jointOverlap` | 13 | how far bar and flank are written into each other | figure, p. 36 | 13 to 19 in Fig. 19 |
| `barWidth` | 20 | width of the bars | figure, p. 36 | Fig. 19 |
| `barHeight` | 20 | height of the bars | figure, p. 36 | Fig. 19 |
| `tipLength` | 52 | length of the extra stop tip on the bar | figure, p. 36 | Fig. 19 |
| `tipHeight` | 40 | height of the bar where it meets the block | figure, p. 36 | Fig. 19 |
| `crossAt` | 250 | centre of the cross to centre of the block | figure, p. 36 | Fig. 19 and 20; about 200 in the photo Fig. 18 |
| `crossLength` | 100 | cross bar from tip to tip | figure, p. 36 | Fig. 19; 96 to 99 in Fig. 20 |
| `crossRamp` | 40 | length of the outer ramp, and of the ramp towards the bar | figure, p. 36 | Fig. 19 |
| `tunnelGap` | 15 | gap between the two walls of a tunnel | figure, p. 37 | 12 to 16 in Fig. 20, one value chosen |
| `tunnelWall` | 10 | thickness of a tunnel wall | figure, p. 37 | Fig. 20 |
| `tunnelEnd` | 230 | end of the tunnel to centre of the block | figure, p. 37 | 226 and 234 in Fig. 20 |
| `tunnelHeight` | 20 | height of the tunnel walls | chosen | not given; set equal to the ring |
| `tunnelStart` | 45 | where the tunnel walls start, at the top | chosen | inside the ring wall |
| `crossWidth` | 30 | width of the arms of the cross | text, p. 37 | about 23 in the photo Fig. 20 |
| `crossHeight` | 30 | height of the cross | text, p. 37 |  |
| `sideAt` | 200 | stop tips beside the tunnel: distance to the centre of the block | figure, p. 37 | Fig. 20 |
| `sideWidth` | 16 | stop tips beside the tunnel: width | figure, p. 37 | Fig. 20 |
| `sideFlat` | 15 | stop tips beside the tunnel: flat part | figure, p. 37 | 15 to 18 in Fig. 20 |
| `sideRamp` | 37 | stop tips beside the tunnel: ramp | figure, p. 37 | 37 to 41 in Fig. 20 |
| `wedgeWidth` | 16 | slanted joints at the openings: width | figure, p. 37 | 13 to 20 in Fig. 20 |
| `wedgeEnd` | 80 | slanted joints at the openings: end on the glass | figure, p. 37 | 28 to 32 beyond the block in Fig. 20 |
| `wedgeTop` | 50 | slanted joints at the openings: end at the top | chosen |  |
| `wedgeOverlap` | 5 | how far tunnel wall and slanted joint are written into each other | chosen |  |

Worked out from these: the whole is 610 x 460 µm (photo Fig. 20: about 600 x 460); the block stands from
z = 17 to 192; the slanted joint has about 34 degrees; the side ramps of the cross are 35 long, because the
arm is 30 wide and the cross bar 100 long; one half room holds about 35 000 µm³ (35 picolitres). In the
photo the ramps look equal: 35 and 40 cannot be told apart there.

## The story

| id | name | size, µm | success | pages |
| --- | --- | --- | --- | --- |
| V1 | A cross of two bars | 200 x 200 | not given | p. 31 |
| V2 | Longer bars | 400 x 400 | 30 %, p. 32 | p. 31 to 32 |
| V3a | Tunnel and stop tip | 240 x 260 | 80 %, p. 34 | p. 32 to 34 |
| V3b | The stop cross | 500 x 500 | 90 %, p. 35 | p. 34 to 35 |
| V4 | A ring with a wall | 600 x 450 | 80 %, p. 37 | p. 35 to 37 |
| V4b | Higher crosses, stop tips at the tunnels | 610 x 460 | 90 %, p. 37 | p. 37 |
| V5 | Floor plate and pattern | 740 x 700 | 100 %, p. 38 | p. 38 to 40 |

Many heights of V2, V3 and V5 are not in the thesis and are marked `chosen` in `sizes(id)`. V3a puts
two tests of the thesis on one sample. For V5 the thesis also gives 90 to 100 % for the patterns (p. 39).

## The patterns of V5

`checkerboard`: 8 x 7 channels, neighbours always differ (28 and 28). `rows`: 5 x 13, every second row
closed, the open rows in turn A and B (20, 15, 30 empty). `island`: 5 x 13, one liquid in the middle, the
other on three sides (24, 20, 21 empty). Number and distance of the channels are read from Fig. 23
(p. 40), and the closed channels are the ones that are dark there. The form and thickness of the walls
are ours. In the photo one corner channel of the checkerboard stayed empty; the drawing fills it.
For a puzzle: `flood(design("V5", { pattern }))` gives the solution, `design(...).parts` with
`kind: "pattern"` the wall.
