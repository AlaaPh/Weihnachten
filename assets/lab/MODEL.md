# PrintSim: the physical model of the print lab

`assets/lab/sim.js` turns a list of exposures (the events of the GWL interpreter,
`assets/lab/gwl.js`) into the accumulated two-photon dose in space, into what hardens, and into
what survives development. This file states every equation, every constant with its origin and
every simplification, in the order a physicist would check them. The tests are in
`tools/lab/test-sim.js` (`node tools/lab/test-sim.js`).

**What it is.** A teaching simulation with a threshold model: a Gaussian focus, dose = power² ×
time, doses add, resist hardens where the sum reaches a threshold. **What it is not.** It is not
Nanoscribe's software (NanoWrite, DeScribe), it has no access to their models, and it does not
predict a real print: the powers at which things harden or burn are teaching values, and several
real effects are left out (section 12). `PrintSim.disclaimer` holds one sentence that says so;
`PrintSim.inspect` ends every report with it.

Contents: [1 Units](#1-units-and-coordinates) · [2 The focus](#2-the-focus) ·
[3 Other objectives](#3-other-objectives-a-scaling-rule) · [4 Dose](#4-dose) ·
[5 Threshold](#5-the-threshold-and-how-a-resist-is-calibrated) · [6 Proximity](#6-doses-add-the-proximity-effect) ·
[7 Over-exposure](#7-over-exposure-a-teaching-rule) · [8 The dose field](#8-the-dose-field) ·
[9 Development](#9-development-and-shrinkage) · [10 The plan](#10-plan-from-events-to-a-job) ·
[11 Presets](#11-presets-and-where-their-numbers-come-from) · [12 Left out](#12-what-the-model-leaves-out) ·
[13 Numbers](#13-numbers-the-model-gives) · [14 API](#14-the-api) · [15 Tests](#15-tests-and-measured-times)

## 1. Units and coordinates

Micrometres, seconds, milliwatts, degrees. Laser power is given in percent of the reference power
(50 mW at 100 % on a Photonic Professional GT, `data/gwl.json`); scan speed in µm/s; exposure time
of a point in milliseconds, as in GWL.

z is the optical axis. z = 0 is the surface of the substrate, z grows into the resist. Below z = 0
is glass: no resist, so no dose is stored there and nothing hardens. x and y of a job are world
coordinates: the stage position of an event is added to its points.

## 2. The focus

The squared intensity of the focus, normalised to 1 in its centre, is that of a Gaussian beam:

    I²(r, z) = (w0 / w(z))⁴ · exp(−4 r² / w(z)²),      w(z) = w0 · √(1 + z² / zR²)

with r the distance from the axis and z the distance from the focal plane. For the reference
objective, **NA 1.4 in a medium of index 1.52 at 780 nm**:

| constant | value | origin |
| --- | --- | --- |
| w0 | 0.238 µm | course module 3 (`modules/03-voxel/index.html`): 1/e² radius of the intensity; a focus 280 nm wide (FWHM) = λ / (2 NA) |
| zR | 0.416 µm | course module 3: makes the squared focus about 2.7 times longer than wide |
| λ | 0.78 µm | laser of the Photonic Professional GT (`data/gwl.json`) |
| half angle | 67.1° | NA = n · sin(half angle) |

Width and length of the squared focus at half its peak: 0.198 µm and 0.535 µm (ratio 2.70).

**Simplification, and it matters.** A Gaussian beam with this w0 and zR spreads with a half angle
of atan(w0 / zR) = 30° (1/e² radius), not with the 67° of the real cone. The pair (w0, zR) is
chosen to give the *core* of the focus its right width and length. Far from the focal plane the
real light is spread over a much larger area. The dose integrated over a plane at distance z is
P² / (π w(z)²) for the Gaussian beam and about P² / (π z² tan² 67°) for a uniformly lit cone: at
large z the model has (tan 67° · zR / w0)² ≈ 17 times too much. Consequence: the dose that many
layers add to each other along z (section 6) is overstated. The core, and therefore a single voxel
and a single line, is not affected. No side lobes, no polarisation, no aberrations: this is not a
vector-diffraction calculation.

## 3. Other objectives: a scaling rule

`PrintSim.optics({ na, n, wavelength })` scales the reference:

    w0 = 0.238 µm · (λ / 780 nm) · (1.4 / NA)
    zR = 0.416 µm · (λ / 780 nm) · (1.52 − √(1.52² − 1.4²)) / (n − √(n² − NA²))
    half angle = asin(NA / n)

The lateral rule is the diffraction limit λ / (2 NA); the axial rule is the scalar expression for
the length of a focus, λ / (n − √(n² − NA²)). Both are **scaling rules normalised to the
reference**, not a calculation of the focus. For the reference values they return 0.238 and 0.416
exactly. n is the index of the medium in which the focus forms, which is the resist: NA = n · sin θ
is unchanged across every flat interface on the way, so `plan()` uses the index of the resist
(`resist.n`), in oil immersion as in dip-in. What an index mismatch really does (spherical
aberration, a longer and weaker focus) is left out. If NA ≥ 0.98 n the NA is clamped to 0.98 n
(`clamped: true`): a focus cannot have NA ≥ n.

How good is the rule? Compare with the voxel sizes of the EPFL CMi table in `data/gwl.json`:

| objective | model: single line at about twice the threshold dose | EPFL CMi table |
| --- | --- | --- |
| 63× NA 1.4 | 0.20 µm × 0.65 µm | < 0.2 µm × < 0.7 µm |
| 25× NA 0.8 (in IP-S, n 1.48) | 0.34 µm × 2.5 µm | < 0.6 µm × < 3 µm |
| 10× NA 0.3 (n 1.5 assumed) | 0.9 µm × 19 µm | < 1.2 µm × < 6 µm |

At low NA the rule gives a focus three times longer than the table. That is why the presets stop
at the 25× objective (section 11); `optics()` itself accepts any NA.

## 4. Dose

### 4.1 Definition

Two photons are absorbed together, so the rate of exposure goes with the square of the intensity.
The dose at a point x is

    D(x) = ∫ I_peak(t)² · I²(x − x_focus(t)) dt,      I_peak = 2 P / (π w0²)

P is the time-averaged power in the focus. The pulse length and the repetition rate of the laser
are fixed, so the factor between average power squared and the true two-photon rate is a constant
and disappears in the threshold dose (section 5). Dose has the unit (mW/µm²)² · s. Everything the
simulator returns is **dose divided by the threshold dose** (a "ratio"); 1 means threshold.

### 4.2 An exposure at rest: the voxel

Power P for a time t at one place gives D(r, z) = D₀ · I²(r, z) with D₀ = I_peak² · t. With
ρ = D₀ / D_th, the surface D = D_th is

    width  = w0 · √(ln ρ)                (at z = 0)
    length = 2 zR · √(√ρ − 1)            (on the axis)

These are the formulas of module 3 (threshold model of Serbin et al., Opt. Lett. 28, 301 (2003)).
`optics().voxel(ρ)` returns them, `null` for ρ ≤ 1. Module 3's numbers: ρ = 1.44 → 144 nm × 372 nm,
ρ = 5 → 302 nm × 925 nm (test group 1).

### 4.3 A moving focus: the long straight line

The focus moves along x with speed v at constant height. Integrating over time is integrating over
x / v, and ∫ exp(−4 x² / w²) dx = w √π / 2, so at the distance y beside the line and z above it

    D_line(y, z) = D_peak · s^(−3/2) · exp(−4 y² / (w0² s)),      s = 1 + z² / zR²
    D_peak = I_peak² · τ,      τ = (√π / 2) · w0 / v

τ is the effective exposure time of a point on the line (21 µs at 10 mm/s for the reference
objective). So **the dose of a line goes with P² / v**. The hardened line, with ρ = D_peak / D_th:

    width  = w0 · √(ln ρ)                (the same expression as for the voxel)
    height = 2 zR · √(ρ^(2/3) − 1)       (exponent 2/3, not 1/2: one sideways direction is integrated away)

`optics().lineSize(ρ)` and `optics().lineDoseAt(ρ, y, z)`. Test group 3 compares these with the
plain time sum Σ P² · dt · I² (relative difference 10⁻¹⁵) and finds width and height by bisection
on that sum.

A remark on the shape. Above ρ = e^1.5 ≈ 4.5 the cross-section of a line is widest not at z = 0
but above and below it (for a voxel above ρ = e² ≈ 7.4): the contours of a Gaussian beam get a
waist. `width` is always the width at z = 0.

### 4.4 A straight segment of finite length

For a level segment from u₀ to u₁ along its direction, the dose at a point with along-track
coordinate u and sideways distance d is exact:

    D = D_peak · s^(−3/2) · exp(−4 d² / (w0² s)) · ½ · [erf(2 (u₁ − u) / w) − erf(2 (u₀ − u) / w)],   w = w0 √s

Two segments that meet end to end add up to the longer one without a seam. The error function
comes from a table (4096 steps up to 4, linear interpolation, error about 10⁻⁷).

### 4.5 A line that climbs

When the focus also moves in z there is no closed form. The peak dose of a long line that climbs
at the angle θ, relative to a level line of the same power and speed, is G(θ) / G(0) with

    G(θ) = ∫ (1 + (x sin θ / ρ)²)^(−2) · exp(−4 x² cos² θ / (1 + (x sin θ / ρ)²)) dx,     ρ = zR / w0

(x: path length in units of w0). G(0) = √π / 2; G(90°) = π ρ / 2, so **a vertical line gets
√π · zR / w0 = 3.1 times the dose** of a level line at the same power and speed (reference
objective): the long focus overlaps itself for longer. `plan()` tabulates G in steps of 0.5° by
Simpson's rule and uses it for `ratio` and `state` of a segment. `width` and `height` of a climbing
segment are the level-line formulas with this ratio: an approximation for drawing. The dose field
is computed properly:

* shallow (level step per 0.1 zR of height at least 0.25 w0): a staircase of level lines, each
  0.1 zR high, written at the height of its middle with the formula of 4.4. Error below 0.5 % of
  the peak dose of the line (measured 0.3 %).
* steep, and curves made of pieces shorter than 0.5 w0: a row of exposures at rest, steps of at
  most 0.5 w0 sideways and 0.4 zR in height, two per step (two-point Gauss rule; one when the
  step is shorter than half of that), each lasting as long as the focus needs for its part of
  the path. Measured error below 0.2 %.

### 4.6 Power that changes along a line

With per-point power (GWL `PowerValuesOn`) a segment whose two ends differ is cut into 2 to 8
pieces of constant power, the power taken to change **linearly** between the points. How NanoWrite
really interpolates is not known from public sources.

## 5. The threshold, and how a resist is calibrated

The resist hardens where the accumulated dose reaches the threshold dose D_th; below it nothing
hardens. D_th is a property of the resist. It is given the way a user meets it: "with its own
objective, a long level line at the reference speed just hardens at the threshold power":

    D_th = (2 P_th / (π w0h²))² · (√π / 2) · w0h / v_ref

with P_th = `thresholdPercent` / 100 · 50 mW, v_ref = `referenceSpeed`, and w0h the w0 of the
resist's own objective (`resist.objective`) in that resist. The percent values of the resist table
always refer to 50 mW; a machine with another reference power (`referencePowerMw`) delivers
correspondingly less or more at the same percent.

From this, for any objective, power P and speed v:

    ratio of a level line  = (P / P_th)² · (v_ref / v) · (w0h / w0)³
    ratio of a point       = (P / P_th)² · (t / τ_ref) · (w0h / w0)⁴,     τ_ref = (√π / 2) · w0h / v_ref

The powers of w0 say that a wider focus has a lower intensity at the same power. Double the speed
and multiply the power by √2: the same line (test group 4). The threshold power rises with √v.

**Where this fails.** In real resists the rule dose = P² · t holds over a limited range only (the
"Schwarzschild effect": L. Yang et al., Adv. Opt. Mater. 7, 1901040 (2019), listed on the course's
home page). One published measurement in `data/gwl.json` finds the threshold of IP-Dip at
100 µm/s at 20 % of a 68 mW scale; the model, calibrated at 10 000 µm/s, says 3.5 % of 50 mW.
`plan()` therefore adds a note when a speed is more than ten times away from the reference speed,
and when a point exposure exceeds 50 times the threshold dose.

## 6. Doses add: the proximity effect

Doses of separate exposures add, whenever they were written, and the sum is compared with the
threshold. This is all the model knows about proximity, and it is what makes close lines merge
(course modules 10 and 13).

Two equal level lines in one plane, a distance d apart, each with ratio ρ: the dose halfway
between them at z = 0 is 2 ρ exp(−d² / w0²). They merge when it reaches 1:

    d_merge = w0 · √(ln 2ρ)          (valid for ρ ≤ e^1.5 / 2 ≈ 2.24; above, they merge first above and below the plane)

`optics().mergeSpacing(ρ)`; at ρ = 1.5 it is 249 nm, although each line alone is only 152 nm wide.
Test group 6 computes this spacing from the model and finds one hardened region 8 % below it and
two 8 % above it. Whatever the dose, two such lines can only be separate if the sum of the two
profiles has a dip at all, which needs d > w0 / √2 = 168 nm; the course quotes λ / (2 √2 NA) ≈
200 nm for the same limit.

A filled volume, hatched with line distance h and slice distance Δz, collects in its middle about

    ρ_line · (√π w0 / (2 h)) · (π zR / Δz)

(the dose of every line, integrated over its cross-section, spread over the cell h × Δz). For
h = 0.2 µm and Δz = 0.3 µm that is 4.6 times the dose of one line in a very large block, and 3.9
times in the small block of section 13: a block hardens at a much lower power than a single line,
and comes out larger than drawn. Because of the tails of section 2 the z part of this factor is
too large.

**Left out here:** the part of the proximity effect that depends on time. E. H. Waller and G. von
Freymann, "Spatio-Temporal Proximity Characteristics in 3D µ-Printing via Multi-Photon
Absorption", Polymers 8, 297 (2016), identify diffusing species (the inhibitor that is used up,
and radicals) as its cause: a line written milliseconds after its neighbour comes out wider than
one written much later. A sound model of that needs diffusion and reaction kinetics with
constants that are not in this repository, so **there is no time-dependent term**, not even a
switchable one. In this model the order of the exposures and the time between them change nothing
(tested). A real resist also forgets small doses (the inhibitor is replenished); the model never
forgets, another reason why it overstates the proximity effect in dense patterns.

## 7. Over-exposure: a teaching rule

Above a damage limit the resist boils: bubbles and micro-explosions (course module 4). The rule
used here is **a power limit that depends on the exposure time only weakly**:

    a pass is over-exposed when   P > P_dmg · (w0 / w0h)² · (τ_ref / τ)^a

P_dmg = `damagePercent` / 100 · 50 mW (the damage power for the reference line of section 5),
a = `damageExponent` = 0.1, τ the effective exposure time of the pass (τ = (√π/2) w0 G(θ)/G(0) / v
for a line, the exposure time for a point). The factor (w0 / w0h)² makes it a limit on the
intensity. For a level line the limit rises as v^0.1: twice the speed, 7 % more power.

Why this rule: micro-explosions are set off by the intensity during a pass, not by the sum of
doses of passes that are milliseconds or seconds apart, so the limit is on the power of the single
pass and not on the accumulated dose. Together with the threshold power, which rises as √v, it
gives the writing window of module 4 and lets it close at high speed (for IP-Dip above about
90 mm/s the threshold power is higher than the damage power). **It is a teaching rule.** The
exponent 0.1 is not taken from a measurement, and real damage also depends on what was written
before; a dense fill burns more easily than a single line, which this rule does not show.

`segment.state` is `"over"` for such a pass (it wins over `"under"`). In the dose field the cells
that such a pass hardens by itself (an ellipse of its width and height around its path) are marked
in `field.over`; `develop()` reports their volume as `overVolume`. The polymer is kept in the
result: it is damaged, not gone.

## 8. The dose field

`PrintSim.field(job, { box, cells })` samples the accumulated ratio on a grid.

**Layout, exactly as `Stage3D.isosurface` expects** (`assets/ENGINE.md`: "x running fastest:
`field[x + nx * (y + ny * z)]`"; "bounds: where the first and the last sample are"):

    data[i + nx · (j + ny · k)]  is the dose at  x = box[0][0] + i · cell[0],  y = box[0][1] + j · cell[1],  z = box[0][2] + k · cell[2]
    cell[a] = (box[1][a] − box[0][a]) / (dims[a] − 1)

so `stage.isosurface(f.data, f.dims, 1, f.box)` draws what hardens. The samples are point values
at the grid nodes, not averages over cells (test group 8).

* **Cut-off.** A pass adds dose only where the dose of that whole pass is at least `cut` = 1 % of
  the threshold dose (option `cut`). This bounds the work, and it removes the far tails that the
  focus of section 2 overstates anyway. The price: far tails of many passes are not summed. For
  the block of section 13, `cut: 0.001` moves the top surface up by another 0.12 µm. For one
  straight pass the error is at most the cut-off. A curve is cut piece by piece: where the far
  tails of many pieces meet (above and below the middle of a circle of 0.5 µm radius) up to
  0.04 threshold doses are missing.
* **Glass.** Layers below `substrateZ` (default 0; `null` switches this off) stay zero.
* **Incremental.** `f.addUntil(t, budgetMs)` adds the exposure up to job time t and remembers how
  far it got; nothing is ever added twice. A segment that is being written at time t is added up
  to the place of the focus (exactly, for a level line: the error functions of section 4.4 join).
  With a budget the call returns `done: false` after about that many milliseconds and continues
  at the next call. Adding in slices gives the same field as adding at once (differences of
  10⁻⁵, test group 9). To go back in time: `f.reset()`, then `addUntil` again.
* **Resolution.** A line narrower than two cells is drawn badly and its volume is rough. The field
  says so: `f.resolved` is false and `f.finestLine` holds the width. With `{ box, maxCells }` the
  grid gets cells of one size sideways and 1.5 times that in z (`zStretch`), at most 160 samples a
  side. A single 63× line (0.12 to 0.3 µm wide) needs cells of 0.1 µm or less: a
  120 × 120 × 60 grid then covers 12 × 12 × 6 µm. Larger jobs can be planned and timed in full
  and looked at in 3D one region at a time.

## 9. Development and shrinkage

`PrintSim.develop(f, { substrateZ: 0 })`: everything at or above the threshold that is connected,
through cells at or above the threshold, to the substrate stays; the rest is washed away. It is a
flood fill (six neighbours) that starts from the hardened cells of the first grid layer at or
above `substrateZ`. That layer has to lie within one cell of the substrate, otherwise the box
does not reach the glass and nothing can be attached (`reachesSubstrate: false`). A structure
that floats by less than one cell therefore counts as attached: the grid cannot tell.

Returned: `kept` (the dose where polymer stays, 0 elsewhere), `washed` (the dose of hardened cells
with no connection), both in the layout of section 8, and `stats`: `keptVolume`, `washedVolume`
(cells × cell volume, µm³), `washedParts` (number of separate loose pieces), `overVolume`
(section 7).

Left out: how strongly a part is attached (a contact of one cell holds as well as a wide foot),
under-exposed polymer that is attacked by the developer, bath time, capillary forces during
drying (course module 11). A line barely above the threshold stays in the model; `plan()` notes
that in a real resist it would not (ratio below 1.12, which is module 3's "80 nm" criterion at the
reference objective).

**Shrinkage is a display parameter only.** `resist.shrink` (0.07) is a teaching value inside the
range the course gives, 5 to 10 %, up to about 20 % for weakly exposed parts (module 12; LaFratta
and Baldacchini 2017). `PrintSim.shrunkBox(box, fraction, substrateZ)` returns the box of a
field, made smaller uniformly around the middle of its foot on the substrate; pass it to
`stage.isosurface` as bounds to draw the developed part smaller. Nothing in the model depends on
it, and it does not show what module 12 teaches about an anchored base (which cannot shrink, so
walls lean inward).

## 10. plan(): from events to a job

`PrintSim.plan(events, { objective, resist, referencePowerMw, machine, applyZDrive })`. The events
are those of `GWL.run`: `path` (points relative to the stage position, z above the interface,
power in percent and `powerMw`, speed, `scan`, `stage`), `dot` (PulsedMode: `at`, power,
`exposure` in ms), `stage`, `interface`, `zdrive`, `wait`, `message`, `setting`. `powerMw` is used
when present, otherwise percent × `referencePowerMw`. The z of a point is taken as it comes: the
interpreter has already applied offsets, the interface position and the z-drive (checked against
`assets/lab/gwl.js` on 17 December 2026). A `zdrive` event therefore only costs time, unless
`applyZDrive: true` asks for its `by` to be added to all later z.

Each segment of a polyline becomes one entry of `job.segments` with `ratio` (peak dose of this
line alone over the threshold dose, for a long line: sections 4.3 and 4.5), `width`, `height`
(0 below the threshold), `state`, `t0`, `t1`, `power` (percent), `speed`, `event`, `line`.

**Times** (`job.timeline`, `job.duration`). All of this is a simple teaching model of the machine:

| what | time | origin |
| --- | --- | --- |
| writing | length / ScanSpeed | definition |
| a point | its ExposureTime | definition |
| jump to the next path, laser off | distance / the scan speed of that path + settling time | teaching rule: the focus travels dark at the scan speed. Real galvo mirrors are faster and ramp up and down (GalvoAcceleration); not modelled |
| settling time | 10 ms when the jump changes z or in PiezoScanMode (PiezoSettlingTime), else 2 ms (GalvoSettlingTime) | `data/gwl.json`: DeScribe headers write PiezoSettlingTime 10; 1 to 3 ms are recommended for the galvo. `setting` events with these names change them |
| jump to a point exposure | settling time only | teaching rule |
| stage move | distance / 200 µm/s | StageVelocity 200 in every DeScribe header seen (`data/gwl.json`); a `setting` event, or `velocity` on the stage event, changes it |
| interface finder | 3 s | teaching value: no public number |
| z-drive move | distance / 200 µm/s | teaching value: no public number |
| Wait | its seconds | definition |

**Findings** (`job.findings`, each `{ level, line, message, hint }` in plain words, with the first
source line it concerns):

| finding | level | rule |
| --- | --- | --- |
| above the damage limit | error | section 7 |
| below the threshold: "will wash away" | error when every exposure is below it and the pattern is sparse, else warning | ratio < 1. The pattern counts as dense when the dose of all exposures, spread over the volume of the job, exceeds 0.1 threshold doses (`job.meanDose`): then neighbours may add enough, and the developed view decides |
| entirely inside the glass | note; warning when it is true of every exposure | top of the line (z + height/2) below 0. Jobs usually start a few hundred nanometres below the interface (`FindInterfaceAt 0.5`) so that the structure is anchored; the layers lost in the glass are normal |
| lowest hardened line does not touch the substrate | warning | lowest z − height/2 above 0.02 µm, judged for each line alone |
| outside the writing field | warning | galvo: √(x² + y²) > field/2 (63×: 200 µm across, 25×: 400 µm; EPFL CMi in `data/gwl.json`; not a hard limit) |
| outside the piezo range | warning | PiezoScanMode: x or y outside 0 to 300 µm (`data/gwl.json`) |
| higher than the piezo travels | warning | z > 300 µm, unless a z-drive move occurred |
| beyond the working distance | warning | oil immersion only: z > 190 µm |
| barely above the threshold | note | ratio between 1 and 1.12 |
| point exposure above 50 × threshold | note | section 5 |
| speed more than 10 × away from the reference speed | note | section 5 |
| PiezoScanMode faster than 1000 µm/s | note | published piezo jobs use 100 to 450 µm/s (`data/gwl.json`) |
| long print | note above 1 hour, warning above 24 hours | teaching values |

`PrintSim.inspect(job, developed | null)` turns the findings and, when given, the result of
`develop()` into the report a tutor would give: `[{ level: "good" | "note" | "warning" | "error",
title, text, line }]`. It also says what is good (all doses inside the window, with the size of a
line; the structure stands on the substrate), counts loose parts and traces them to the source
lines that wrote them (the exposures whose middle lies in a washed cell), names damaged polymer,
and points out the proximity effect when lines that are too weak alone hardened together.

## 11. Presets, and where their numbers come from

Every preset carries a `sources` object with one note per number. "Teaching value" means: chosen
for this simulation, not measured.

**Objectives** (`PrintSim.objectives`):

| key | NA | immersion | n | field | working distance | origin |
| --- | --- | --- | --- | --- | --- | --- |
| `63x` | 1.4 | oil | 1.52 | 200 µm | 190 µm | NA, field and 190 µm: `data/gwl.json` (EPFL CMi; Bunea et al., Micro 1, 164 (2021)) and course module 9; n: the course's reference |
| `63x-dill` | 1.4 | dip-in | 1.52 | 200 µm | 360 µm | 360 µm: facility tables (EPFL CMi equipment page, Utah Nanofab objective table) |
| `25x` | 0.8 | dip-in | 1.48 | 400 µm | 380 µm | NA and field: `data/gwl.json`; 380 µm: EPFL CMi equipment page |

`objective.n` is the index of the immersion medium (for dip-in: of the resist the objective is
usually used with); the focus itself is computed with the index of the resist chosen (section 3).
The working distance limits the height of a print in oil immersion only. The numbers 360 µm,
380 µm and the indices 1.52 (IP-Dip) and 1.48 (IP-S) come from **a web search summary of those
facility pages on 17 December 2026; the pages were not read in full**. They are not in
`data/gwl.json`. The pages named by the search:
`https://www.epfl.ch/research/facilities/cmi/equipment/photolithography/nanoscribe-photonic-professional-gt/`
and `https://www.nanofab.utah.edu/wp-content/uploads/2022/11/Objective-Table.pdf`. Someone
should read them before these four numbers are quoted anywhere else.

No 10× and no 20× air objective: the scaling rule of section 3 is poor at low NA, and focusing
from air into the resist adds an aberration the model does not have.

**Resists** (`PrintSim.resists`); percent of 50 mW:

| key | n | own objective | threshold | at speed | damage | exponent | shrink | starting recipe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ip-dip` | 1.52 | `63x` | 35 % | 10 000 µm/s | 85 % | 0.1 | 0.07 | 40 % at 10 000 µm/s, slicing 0.3, hatching 0.2 µm |
| `ip-s` | 1.48 | `25x` | 50 % | 50 000 µm/s | 120 % | 0.1 | 0.07 | 70 % at 50 000 µm/s, slicing 1, hatching 0.5 µm |

* The starting recipes and their speeds are the EPFL CMi and Cornell CNF values in
  `data/gwl.json`.
* IP-Dip threshold 35 % and damage 85 %: **teaching values**, the two marks of the gauge in
  course module 4, placed at the speed of the recipe. They are compatible with the jobs in
  `data/gwl.json` (solid 35 to 40 % at 10 000 µm/s; published sets up to 75 % at 10 000 to
  20 000 µm/s) but are not measured thresholds.
* IP-S threshold 50 %: **teaching value**, chosen so that the recipe gives a line with twice the
  threshold dose. Damage 120 %: **teaching value**, above 100 % because a published job prints
  IP-S at 100 % and 60 000 µm/s (`data/gwl.json`).
* The damage exponent and the shrinkage: teaching values (sections 7 and 9).

**Machine** (`PrintSim.machine`): reference power 50 mW at 100 % (Photonic Professional GT,
`data/gwl.json`: confirmed by three sources), wavelength 0.78 µm, piezo range 300 µm, and the
times of section 10.

## 12. What the model leaves out

In one place, most important first:

1. **Diffusion and time.** No inhibitor (oxygen) and no radicals that spread and decay: no
   time-dependent proximity (Waller and von Freymann 2016), no forgetting of small doses.
2. **The real focus.** A Gaussian beam instead of a vector-diffraction focus: tails along the
   axis about 17 times too strong far from the focal plane, no side lobes, no aberrations from
   index mismatch, from depth or away from the axis of the field, no dependence on polarisation.
3. **The limits of dose = P² · t** (Yang et al. 2019): thresholds at speeds far from the
   reference speed, and long point exposures, are wrong (section 5).
4. **Resist chemistry.** The threshold is sharp and the same everywhere; the degree of
   cross-linking, which in reality rises smoothly with the dose and decides stiffness, shrinkage
   and what survives the developer, does not exist here. Polymer that already hardened does not
   change the light that comes later.
5. **Heat.** None. (In normal writing the focus warms the resist by a few kelvin only: Mueller et
   al. 2013, course module 10. Damage is a rule, section 7.)
6. **The machine.** Galvo acceleration and its effect on the dose at the ends of a line, the
   weaker and blurred focus towards the edge of the field, stitching errors, the accuracy of the
   interface finder, laser noise.
7. **Development and drying.** Connectivity only: no partial dissolution, no capillary collapse,
   no real shrinkage (section 9).
8. **Numerics.** The cut-off (section 8), a grid of point samples, the staircase for climbing
   lines (section 4.5).

## 13. Numbers the model gives

Reference objective, IP-Dip, level lines at 10 000 µm/s (window 35 % to 85 %):

| LaserPower | ratio | line width × height |
| --- | --- | --- |
| 40 % | 1.31 | 123 nm × 367 nm |
| 50 % | 2.04 | 201 nm × 649 nm |
| 60 % | 2.94 | 247 nm × 853 nm |
| 80 % | 5.22 | 306 nm × 1180 nm |

The window at other speeds: 3 000 µm/s: 19 % to 75 %; 40 000 µm/s: 70 % to 98 %. A vertical line
at 10 000 µm/s hardens from 20 %.

A block of 4 × 4 × 3 µm with the starting recipe (40 %, hatching 0.2 µm, slicing 0.3 µm): the dose
in its middle is 5.1 times the threshold; its top surface lies 0.57 µm above the last layer and
its sides 0.19 µm outside the last line (a single line would reach 0.18 µm and 0.06 µm). The same
block hardens from about 19 %, where every single line is far below the threshold.

The published woodpile of `data/gwl.json` (rods 0.6 µm apart, layers 0.212 µm apart, 12 layers):
a solid block from about 32 % up, an open lattice only between about 27 % and 30 %, loose
fragments or nothing below. All of that is under the 35 % at which a single rod hardens: the rods
exist only because their neighbours help. The window of a dense 3D lattice is narrow in this
model, and it lies lower than in reality (sections 2 and 6).

## 14. The API

    PrintSim.optics({ na, n, wavelength }) -> { w0, zR, halfAngle, na, n, wavelength, clamped,
        voxel(ratio) -> { width, length } | null,  lineSize(ratio) -> { width, height } | null,
        voxelDoseAt(ratio, r, z), lineDoseAt(ratio, y, z), mergeSpacing(ratio) }
    PrintSim.objectives, PrintSim.resists, PrintSim.machine      the presets of section 11
    PrintSim.model({ objective, resist, referencePowerMw }) -> { optics, objective, resist,
        lineRatio(percent, speed, slopeDeg), dotRatio(percent, ms),
        window(speed, slopeDeg) -> { threshold, damage }   in percent of the reference power,
        dotWindow(ms) -> { threshold, damage },  lineSize(percent, speed, slopeDeg), thresholdDose, ... }
    PrintSim.plan(events, { objective, resist, referencePowerMw, machine, applyZDrive }) -> job
        job = { segments, dots, timeline, duration, length, bounds, findings }                (the contract)
              + writeTime, counts { ok, under, over }, ratios { min, max }, meanDose, lowest,
                fieldBox (a box for field(): the bounds with a margin, starting at the substrate),
                objective, resist (keys), optics { w0, zR, halfAngle, na, n }, model
    PrintSim.field(job, { box, cells } | { box, maxCells }) -> f        box defaults to job.fieldBox, maxCells to 864 000
        options: cut (0.01), substrateZ (0 | null), zStretch (1.5), maxSide (160)
        f.data, f.dims, f.box, f.cell, f.addUntil(t, budgetMs) -> { done, changed }, f.reset()
        + f.time, f.over (Uint8Array | null), f.sample(x, y, z), f.indexAt(x, y, z), f.resolved, f.finestLine, f.cut, f.firstLayer
    PrintSim.develop(f, { substrateZ, threshold }) -> { kept, washed, stats: { keptVolume, washedVolume, washedParts, overVolume },
        reachesSubstrate, substrateZ, threshold, field }
    PrintSim.inspect(job, developed | null) -> [{ level, title, text, line }]
    PrintSim.shrunkBox(box, fraction, substrateZ) -> box
    PrintSim.disclaimer, PrintSim.reference, PrintSim.calibrationMw, PrintSim.version

An objective or a resist may be given as a key (`"63x"`, `"ip-dip"`), as a name, or as an object
of the same shape as a preset.

A minimal use, with the 3D stage:

    const job = PrintSim.plan(GWL.run(source).events, { objective: "63x", resist: "ip-dip" });
    const f = PrintSim.field(job, { maxCells: 400000 });
    const solid = stage.isosurface(f.data, f.dims, 1, f.box);
    // in a frame callback, with t the job time shown:
    if (f.addUntil(t, 6).changed) solid.update(f.data, 1);
    // at the end:
    const dev = PrintSim.develop(f);
    solid.update(dev.kept, 1);
    const report = PrintSim.inspect(job, dev);

An isosurface of the stage keeps the dimensions it was made with: update it only with arrays of
the same field (`f.data`, `dev.kept`, `dev.washed`), and make a new one for a new field. This use
was run in headless Chromium from `file://`: a voxel placed off-centre in a 51 × 41 × 26 field
came out of `Stage3D.isosurface` centred on its coordinates to within 1 nm, and after `develop()`
only the line standing on the substrate was left.

## 15. Tests and measured times

`node tools/lab/test-sim.js` runs 13 groups with node's `assert` and prints one line each:
module 3's voxel numbers to the last digit; the scaling rule and the sources of the presets; the
closed form of the line against the plain time sum; P² / v; the dose field against the time sum
for short, slanted, climbing and vertical lines, corners, curves and points; adding of doses and
the merge spacing of two lines; development; the layout of the field; incremental adding; the
timeline; the writing window and every finding; the report; the timings.

Measured on the build machine (node 22, one core):

| what | time |
| --- | --- |
| `plan()` for 200 000 segments | 0.11 to 0.27 s |
| a 120 × 120 × 60 field of a woodpile with 2.1 mm of straight path | 0.10 to 0.24 s, depending on the dose |
| the same in slices of 8 ms | longest slice 8.4 ms |
| `develop()` on that field | 0.02 s |
| a field of 1.1 mm of gently climbing curve in 0.3 µm pieces | 0.9 s |
| a field of 0.11 mm of steep helix (climbing at 56°) | 0.13 s |

Curves and steep lines cost about 1 ms per micrometre of path at this resolution, five to ten
times more than straight level lines: every short piece adds to all cells within 1.5 beam radii
of its ends, and a steep line is a row of single exposures. A page should therefore always call
`addUntil` with a budget.
