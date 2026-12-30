# PrintSim: the physical model of the print lab

`assets/lab/sim.js` turns a list of exposures (the events of the GWL interpreter,
`assets/lab/gwl.js`) into the two-photon dose and the net dose in space (section 5.3), into what
hardens, and into what survives development. This file states every equation, every constant with its origin and
every simplification, in the order a physicist would check them. The tests are in
`tools/lab/test-sim.js` (`node tools/lab/test-sim.js`).

**Version 1.2.** What changed from 1.1: (1) the focus is computed by diffraction (a scalar Debye
integral, section 2) instead of the Gaussian beam of course module 3 with a widened far field; the
Gaussian beam stays available as the near-focus approximation (`optics().gauss`, section 2.3). (2)
The resist keeps a **net dose** at every point (section 5.3): light adds to it, and while the
light lasts the inflow of fresh inhibitor takes away a part at the rate the floor power sets. One
isolated exposure hardens at exactly the threshold of 1.1, so every threshold power and window
stays; cutting an exposure into pieces without a pause, or playing a print at any time step,
changes nothing; below the floor power nothing hardens, however often a point is exposed. In 1.1
each pass added its own ratio, whenever it was written. (3) **Memory `"fade"` (the default since
2026-12-18):** between exposures the net dose fades with a memory time of 300 ms, X → X · e^(−gap
/ 300 ms). 300 ms is a teaching value, chosen inside the "several hundreds of milliseconds" that
Waller and von Freymann (2016) measured for the widening of a line by its neighbour (section 5.3).
Before that date the default was memory `"recover"`, in which the net dose also falls at the floor
rate between exposures, so the resist forgot a pass within about 58 µs; `"recover"` and `"keep"`
(nothing is forgotten) stay as options.

**What it is.** A teaching simulation with a threshold model: the scalar diffraction focus of an
objective of high NA (section 2); dose = power² × time for short exposures, with a floor below
which nothing hardens however long, or however often, a point is exposed; a net dose that the light
raises and the inflow of inhibitor lowers while the light lasts, and that fades between
exposures; resist hardens where the net dose first reaches what it needs (section 5.3). **Known
limits, said at the start:** the memory time of 300 ms is chosen, not measured for IP-Dip or IP-S:
it lies inside the decay "within several hundreds of milliseconds" of one measurement in other
resists (theirs include IP-L and IP-G; Waller and von Freymann 2016, `data/facts.json`). The same measurement
saw the widening rise to its maximum within a few milliseconds and reach several micrometres; the
model has neither: its memory is largest right after the light, and the net dose stays where the
light fell (no diffusion, section 12). With this memory, lines written milliseconds apart add up
almost fully (lines of one layer of a part), lines a second apart hardly at all, and the starting
recipe (40 %, hatching 0.2 µm, slicing 0.3 µm) fills only small parts almost solid: in the cone of
course module 9 (3.6 µm across) a few samples between the lowest layers stay just below what
hardens. A larger layer takes longer, so a line has faded more when the line above it comes, and
at 40 % soft seams stay between the layers: a hatched block of 10 µm lines hardens through only
from 41.2 %, one of 50 µm lines from 44.1 % (section 6).
**What it is not.** It is not
Nanoscribe's software (NanoWrite, DeScribe), it has no access to their models, and it does not
predict a real print: the powers at which things harden or burn are teaching values, and several
real effects are left out (section 12). `PrintSim.disclaimer` holds one sentence that says so;
`PrintSim.inspect` ends every report with it.

Contents: [1 Units](#1-units-and-coordinates) · [2 The focus](#2-the-focus) ·
[3 Other objectives](#3-other-objectives-a-scaling-rule) · [4 Dose](#4-dose) ·
[5 Threshold and net dose](#5-the-threshold-reciprocity-failure-and-how-a-resist-is-calibrated) · [6 Proximity](#6-proximity-doses-add-net-doses-only-while-the-resist-remembers) ·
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

Version 1.2 computes the focus by diffraction. Version 1.1 used the Gaussian beam of course module
3, widened far from the focal plane to the light cone of the objective; that focus is kept, as the
near-focus approximation, in `optics().gauss` (section 2.3), and section 2.4 says how far the two
differ.

### 2.1 The scalar Debye focus

The field near the focus of an aplanatic lens with a uniformly lit pupil, in the scalar Debye
approximation (no polarisation, no aberrations; section 12), with t = cos ϑ:

    E(r, z) = ∫ √t · J₀(k r √(1 − t²)) · exp(i k z t) dt      from t = cos α to 1
    k = 2π n / λ,      α = asin(NA / n)  (the half angle of the cone),      E(0, 0) = (2/3)(1 − cos^(3/2) α)

r is the distance from the axis, z the distance from the focal plane; |E(r, −z)| = |E(r, z)|. The
factor √t is the aplanatic apodisation. Two photons are absorbed together, so what the resist
feels is the square of the intensity, normalised to 1 in the centre:

    point profile      P(r, z) = |E(r, z)|⁴ / |E(0, 0)|⁴                      (a resting exposure)
    effective length   lEff = ∫ P(x, 0, 0) dx                                  (along a line through the centre)
    line profile       L̃(y, z) = ∫ P(√(x² + y²), z) dx / lEff,   L̃(0, 0) = 1   (a long level line along x)
    effective area     aEff = ∫ |E(r, 0)|² dA / |E(0, 0)|² = (9/4) · 2π (1 − cos α) / (k² (1 − cos^(3/2) α)²)

aEff is the area by which the simulator divides the power to get the intensity in the centre:
I_peak = P / aEff (the closed form follows from Parseval's theorem over the pupil; the test
compares it with the numerical integral). Strictly, ∫ |E|² dA is not the power at high NA: the
power through a plane is the z-flux ∫ Re(E* ∂E/∂z) / k dA, which for each plane wave of the pupil
carries a factor cos ϑ. In this scalar model that gives π sin²α / (k² E(0, 0)²) = 0.0698 µm², a
factor 2 / (1 + cos α) smaller (1.44 at NA 1.4, 1.09 for the 25× in IP-S), and the factor between
the 25× and the 63× would be 3.99 instead of 3.013. The value above is kept because it lies close
to the peak intensity per unit power of the vectorial (Richards-Wolf) focus for linear
polarisation, π sin²α / (k² [∫ √t (1 + t) / 2 dt]²) over t from cos α to 1: 0.0946 µm² at NA 1.4
and 0.3019 µm² for the 25× (against 0.1005 and 0.3028 here), a factor of 3.19 between them. The
two agree to first order in (1 − cos α); polarisation itself is left out (section 12). A long level line written at speed v gives its centre the dose of a
resting exposure of the time τ = lEff / v (section 4.3).

For the reference objective, **NA 1.4 in a medium of index 1.52 at 780 nm**:

| constant | value | origin |
| --- | --- | --- |
| λ | 0.78 µm | laser of the Photonic Professional GT (`data/gwl.json`) |
| half angle α | 67.08° | NA = n · sin α |
| k | 12.244 µm⁻¹ | 2π n / λ |
| lEff | 0.2076 µm | computed (Gaussian beam of module 3: (√π / 2) w0 = 0.2109 µm) |
| aEff | 0.1005 µm² | computed (Gaussian beam: π w0² / 2 = 0.0890 µm²) |
| intensity at half its peak | 276 nm wide, 755 nm long | computed (`optics().fwhm.intensity`) |
| squared intensity at half its peak | 199 nm wide, 543 nm long (ratio 2.73) | computed (`optics().fwhm.squared`) |

So the focus of the course, "about 280 nm wide (FWHM) = λ / (2 NA)" for the intensity, is what
diffraction gives (276 nm), and the squared focus is about 0.2 × 0.55 µm: taller than wide, as
module 3 teaches. Side lobes are tiny: on the axis the first one is at 1.21 µm with
P = 0.0021, in the focal plane the first ring is at 0.44 µm with P = 0.0006. Module 2's numbers on
the axis 1 µm from the focus: intensity 2.3 % of the centre, squared intensity 0.052 % (Gaussian
beam of module 3: 14.8 % and 2.2 %). Summed over a plane 0.5 µm from the focal plane, the squared
intensity is 0.154 of the focal plane's (1.1: 0.409).

### 2.2 How it is computed

The profiles depend on the half angle only once lengths are measured in the scaled coordinates
r̂ = k r sin α and ẑ = k z (1 − cos α). `sim.js` therefore builds two tables per half angle at
first use, in the browser, from the integral above: P(r̂, ẑ) and L̃(ŷ, ẑ) on 193 × 193 points,
step 0.125, extent 24 in each scaled coordinate (63×: r ≤ 2.11 µm in steps of 11 nm, |z| ≤ 3.18 µm
in steps of 16.5 nm; 25× in IP-S: r ≤ 3.69 µm, |z| ≤ 12.6 µm). The integral over t is a 40-point
Gauss-Legendre rule, J₀ a rational approximation (Numerical Recipes, about 10⁻⁸). L̃ is the sum of P
along x in steps of half a grid cell. Look-ups are bicubic (Catmull-Rom), mirrored at r = 0 and
z = 0; beyond the table both profiles are 0 (near its edge P is below 4 · 10⁻⁵ and L̃ below
1.4 · 10⁻⁴ of the peak, so a sum of many far tails is slightly too small; section 8). Building one
pair of tables takes 10 to 30 ms; the 16 most recently used half angles are kept. Contours (voxel, line,
merge spacing) are found by bisection on the tables.

The test file holds an independent quadrature of the same integral (Simpson's rule in ϑ, J₀ from
its integral). Tables and quadrature agree to 10⁻⁴ of the peak at 17 sample points; lEff to 2 ·
10⁻⁶ µm; the widths and lengths of section 2.4 to 1 nm (test group 2).

### 2.3 The Gaussian beam of module 3: the near-focus approximation (`optics().gauss`)

Course module 3 teaches the focus as a Gaussian beam: the squared intensity, normalised to 1 in
its centre, is in every plane

    I²(r, z) = s(z)⁻² · exp(−4 r² / (w0² s(z))),      s(z) = (w(z) / w0)² = 1 + z² / zR²

with w0 = 0.238 µm (1/e² radius of the intensity; a focus 280 nm wide at half its peak =
λ / (2 NA)) and zR = 0.416 µm (makes the squared focus about 2.7 times longer than wide), both
from `modules/03-voxel/index.html`. Its threshold contours are module 3's formulas (section 4.2).
`optics().gauss` returns this focus complete, as version 1.1 used it: `w0`, `zR`, `voxel`,
`lineSize`, `voxelDoseAt`, `lineDoseAt`, `mergeSpacing`, and the far field of version 1.1. It is the
**near-focus approximation**: good within about one Rayleigh length of the focal plane and near the
threshold, poor farther out (section 2.4). Module 3 and the teaching formulas of the dashboard use
it; nothing in the print lab does.

The far field of `gauss`, for the record. A Gaussian beam spreads with a half angle of
atan(w0 / zR) = 30°, but the light fills a cone of 67°. Version 1.1 therefore widened the beam
beyond 2 zR until its summed squared intensity was that of a uniformly lit cone:

    s(z) = 1 + u² · h(u),      u = |z| / zR,      h(u) = 1 for u ≤ 2,
    h(u) = 1 + (K² − 1) · t² / (1 + t²),   t = (u − 2) / 2,   for u > 2,      K = tan α · zR / w0

(K = 4.134 for the reference objective; start and width of the widening, 2 zR each, were teaching
values). The axial integrals of that focus are ∫ du / s = 2.459 (`axialLine`) and ∫ du / s² =
1.530 (`axialPoint`), in units of zR. The old top-level names `w0`, `zR`, `spread`, `reach`,
`farFactor`, `farStart`, `farWidth`, `axialLine` and `axialPoint` of `optics()` are kept in 1.2 as
aliases of `gauss.*` so that no page breaks while it moves to the new names; they are deprecated.

### 2.4 How far the Gaussian beam and the diffraction focus differ

Measured with the reference objective (nm; test group 2 checks these to 1 nm). ρ is the ratio of
the exposure (section 4.1); the voxel is the contour ρ · P = 1, the line the contour ρ · L̃ = 1.

| ρ | voxel width, Debye / Gauss | voxel length, Debye / Gauss | line width, Debye / Gauss | line height, Debye / Gauss |
| --- | --- | --- | --- | --- |
| 1.1 | 74.6 / 73.5 | 204.3 / 183.8 | 72.9 / 73.5 | 206.6 / 213.1 |
| 1.306 (recipe) | 124.4 / 123.0 | 340.5 / 314.5 | 121.7 / 123.0 | 344.9 / 367.3 |
| 2 | 198.6 / 198.1 | 542.9 / 535.5 | 194.2 / 198.1 | 551.6 / 637.7 |
| 5 | 296.2 / 301.9 | 808.6 / 925.0 | 289.8 / 301.9 | 829.2 / 1154.1 |
| 25 | 402.9 / 427.0 | 1096.9 / 1664.0 | 395.0 / 427.0 | 1167.2 / 2286.1 |

(The Gaussian column uses module 3's formulas without the far field; with the far field of 2.3 the
line at ρ = 25 is 1930.5 nm tall.) Near the threshold the Gaussian beam gives the widths within
2 %, its line is 3 to 6 % too tall, and its voxel 8 to 11 % too short: the diffraction focus is
flatter on top along the axis. Above ρ ≈ 3 the Gaussian voxel is too long and its line much too
tall (28 % at ρ = 5). The diffraction voxel stays taller than wide: length / width 2.74 at
ρ = 1.1, 2.73 at ρ = 2, 2.72 at ρ = 25. Far from the focus the difference is larger still: 1 µm
from the focal plane on the axis the Gaussian beam's squared intensity is 42 times the
diffraction focus's (section 2.1).

## 3. Other objectives: a scaling rule

`PrintSim.optics({ na, n, wavelength })` computes the diffraction focus of section 2 for any
objective: the tables depend only on the half angle α = asin(NA / n), and lengths scale with
1 / k = λ / (2π n). No scaling rule is needed for the simulator. n is the index of the medium in
which the focus forms, which is the resist: NA = n · sin α is unchanged across every flat interface
on the way, so `plan()` uses the index of the resist (`resist.n`), in oil immersion as in dip-in.
What an index mismatch really does (spherical aberration, a longer and weaker focus) is left out.
If NA ≥ 0.98 n the NA is clamped to 0.98 n (`clamped: true`): a focus cannot have NA ≥ n.

The scaling rule of version 1.1 is kept for the Gaussian beam of module 3 only (`optics().gauss`):

    w0 = 0.238 µm · (λ / 780 nm) · (1.4 / NA)
    zR = 0.416 µm · (λ / 780 nm) · (1.52 − √(1.52² − 1.4²)) / (n − √(n² − NA²))

the diffraction limit λ / (2 NA) and the scalar expression for the length of a focus,
λ / (n − √(n² − NA²)), both normalised to the reference; the far field of `gauss` follows with
K = tan α · zR / w0 (25× in IP-S: 2.54).

Compare with the voxel sizes of the EPFL CMi table in `data/gwl.json` (a single line at twice the
threshold dose, ρ = 2; in brackets the Gaussian beam with its scaling rule, version 1.1):

| objective | model: single line at twice the threshold dose | EPFL CMi table |
| --- | --- | --- |
| 63× NA 1.4 | 0.19 µm × 0.55 µm (0.20 × 0.64) | < 0.2 µm × < 0.7 µm |
| 25× NA 0.8 (in IP-S, n 1.48) | 0.35 µm × 2.15 µm (0.35 × 2.52) | < 0.6 µm × < 3 µm |
| 10× NA 0.3 (n 1.5 assumed) | 0.94 µm × 16.7 µm (0.92 × 19.5) | < 1.2 µm × < 6 µm |

At low NA the diffraction focus, too, is about three times longer than the table. That is why
the presets stop at the 25× objective (section 11); `optics()` itself accepts any NA. 25× NA 0.8 in
IP-S: half angle 32.72°, lEff 0.374 µm, aEff 0.303 µm² (3.013 times the 63×'s), squared intensity
357 nm × 2119 nm at half its peak.

## 4. Dose

### 4.1 Definition

Two photons are absorbed together, so the rate of exposure goes with the square of the intensity.
The dose at a point x is

    D(x) = ∫ I_peak(t)² · P(x − x_focus(t)) dt,      I_peak = P / aEff

P (without arguments) is the time-averaged power in the focus, aEff the effective area of section
2.1. The pulse length and the repetition rate of the laser are fixed, so the factor between average
power squared and the true two-photon rate is a constant and disappears in the threshold dose
(section 5). Dose has the unit (mW/µm²)² · s. The ratios the simulator returns for a line or a point
are **the dose of that pass divided by the dose it needs to harden** (a "ratio"); 1 means threshold.
The field holds the net dose of section 5.3 in units of the dose needed; there too 1 means
hardened. For short
exposures the dose needed is a constant, the threshold dose D_th; for long ones it grows with the
exposure time (section 5.2). Sections 4.2 to 4.6 are about the shape of the dose in space and hold
for any ratio ρ.

### 4.2 An exposure at rest: the voxel

Power P for a time t at one place gives D(r, z) = D₀ · P(r, z) with D₀ = I_peak² · t. With
ρ = D₀ / D_th the hardened voxel is the contour ρ · P(r, z) = 1; `optics().voxel(ρ)` returns its
width (at z = 0) and length (on the axis), `null` for ρ ≤ 1, and `optics().voxelDoseAt(ρ, r, z)` =
ρ · P(r, z). Reference objective: ρ = 1.44 → 145 nm × 397 nm, ρ = 2 → 199 nm × 543 nm, ρ = 5 →
296 nm × 809 nm, ρ = 25 → 403 nm × 1097 nm, ρ = 100 → 465 nm × 1264 nm.

Module 3 teaches the same contour for the Gaussian beam in closed form (threshold model of Serbin
et al., Opt. Lett. 28, 301 (2003)):

    width  = w0 · √(ln ρ),      length = 2 zR · √(√ρ − 1)

`optics().gauss.voxel(ρ)` returns these, exactly as module 3 does (ρ = 1.44 → 144 nm × 372 nm,
ρ = 5 → 302 nm × 925 nm, test group 1); section 2.4 compares them with the diffraction focus.

The voxel's contour is one piece up to ρ ≈ 480 (the first side lobe on the axis has P = 0.0021).
Above ρ ≈ 123 it is no longer widest in the focal plane: the cone of light around the focus
reaches the threshold off the plane first. `width` is always the width at z = 0.

### 4.3 A moving focus: the long straight line

The focus moves along x with speed v at constant height. Integrating over time is integrating over
x / v, so at the distance y beside the line and z above it

    D_line(y, z) = D_peak · L̃(y, z),      D_peak = I_peak² · τ,      τ = lEff / v

with L̃ the line profile of section 2.1. τ is the effective exposure time of a point on the line
(20.8 µs at 10 mm/s for the reference objective; 21.1 µs with the Gaussian beam, (√π / 2) w0 / v).
So **the dose of a line goes with P² / v**. The hardened line is the contour ρ · L̃(y, z) = 1, with
ρ the ratio of the pass: `optics().lineSize(ρ)` returns its width (at z = 0) and height (on the
axis) and `optics().lineDoseAt(ρ, y, z)` = ρ · L̃(y, z). The recipe line (ρ = 1.306) is 121.7 nm ×
344.9 nm, a little narrower than the voxel of the same ratio (124.4 nm × 340.5 nm): one sideways
direction is integrated away. Test group 4 compares lineDoseAt with the plain time sum
Σ P² · dt · P (relative difference below 10⁻⁴ of the ratio) and finds width and height by
bisection on that sum (within 0.5 nm).

The Gaussian beam of module 3 gives width w0 · √(ln ρ) and height 2 zR · √(ρ^(2/3) − 1)
(`optics().gauss.lineSize`); its far field shortens tall lines above ρ = 11.2.

A remark on the shape. Above ρ ≈ 45 the cross-section of a line is widest not at z = 0 but above
and below it (the cone of light reaches the threshold off the plane first). `width` is always the
width at z = 0.

### 4.4 A straight segment of finite length

For a level segment from u₀ to u₁ along its direction, at a point with along-track coordinate u,
sideways distance d and height z above the segment:

    D = D_peak · L̃(d, z) · ½ · [erf(2 (u₁ − u) / w_x) − erf(2 (u₀ − u) / w_x)],      w_x = (2 / √π) · lEff · L̃(d, z) / Pₑ(d, z)

The profile along the track is replaced by a Gaussian with the same integral (so that the middle
of a long segment is exact) and the same peak. Pₑ is the point profile with its dark rings filled
in (the largest P at that height at any distance ≥ d), so that w_x stays finite where P itself is
0; inside the core Pₑ = P. Two segments that meet end to end add up to the longer one without a
seam, because both use the same w_x at a cell. Near the ends the shape is an approximation: the
largest error at the end of a recipe line is 0.5 % of its peak. The error function comes from a
table (4096 steps up to 4, linear interpolation, error about 10⁻⁷).

### 4.5 A line that climbs

When the focus also moves in z there is no closed form. The time a point on a long line that
climbs at the angle θ spends in the focus, relative to a level line of the same speed, is
G(θ) / G(0) with

    G(θ) = ∫ P(|s| cos θ, s sin θ) ds      (s: path length through the centre of the focus)

G(0) = lEff; G(90°) = ∫ P(0, z) dz = 0.568 µm. So the effective exposure time of **a vertical line
is 2.737 times** that of a level line at the same speed (reference objective; 3.018 with the
Gaussian beam and its far field): the long focus overlaps itself for longer. For short exposures
the dose grows by the same factor; with the floor of section 5.2 it grows by less (1.88 at
10 000 µm/s for IP-Dip), because a longer exposure needs more dose. `plan()` tabulates G in steps
of 0.5° by Simpson's rule (400 steps over the table), multiplies the exposure time of a segment by
it, and uses that for `ratio` and `state`. `width` and `height` of a climbing segment are the
level-line contour with this ratio: an approximation for drawing. The dose field is computed
properly:

* **Gently sloping** (stairs at least 2 w0 long per 0.1 zR of height, that is below about 5°; w0
  and zR are the Gaussian beam's lengths, used here as step sizes only): a staircase of level
  lines, each 0.1 zR high, written at the height of its middle with the formula of 4.4. The
  staircase leaves ripples off the line: a line climbing at 2° shows an error of 3 % of its peak
  dose 0.23 µm beside it (1.1: 2.7 %), on the line itself much less.
* **Steeper, and curves made of pieces shorter than 0.5 w0**: a row of exposures at rest with the
  point profile P, steps of at most 0.5 w0 sideways and 0.4 zR in height, two per step (two-point
  Gauss rule; one when the step is shorter than half of that), each lasting as long as the focus
  needs for its part of the path. Measured error below 0.2 % of the peak (0.6 % for short slanted
  pieces and corners). Version 1.1 used the staircase down to stairs of 0.25 w0; with the
  diffraction focus the error-function ends of such short stairs gave errors near 1 % of the peak,
  so they go to this row now.

### 4.6 Power that changes along a line

With per-point power (GWL `PowerValuesOn`) a segment whose two ends differ is cut into 2 to 8
pieces of constant power, the power taken to change **linearly** between the points. How NanoWrite
really interpolates is not known from public sources.

**A power of 0 is the laser switched off.** A piece of a path whose power is 0 (constant power 0,
or 0 at both of its ends with per-point power) is a move, not an exposure: it is not in
`job.segments`, it is not counted as "below the threshold", it has no dose and no size, and it
does not widen `job.bounds`. The focus still travels it at the scan speed, so its time counts: the
timeline gets an entry `{ kind: "jump", off: true }` (a point exposure with power 0 gets
`{ kind: "wait", off: true }` of its exposure time). `job.off` holds `{ n, points, length, time }`
and the report has one routine note for all of it (finding code `"laser-off"`). Only an exact 0 is
"off": a ramp from 50 % down to 0 % is exposed, in pieces of falling power. A job that sets the
power to 0 for a stretch of a path means a dark move, and the simulator takes it so (before
2026-12-24 such a stretch was a line "below the threshold" that "will wash away"). That the real
machine exposes nothing at a power of 0 is an inference from the meaning of the number, not a
measurement.

## 5. The threshold, reciprocity failure, and how a resist is calibrated

### 5.1 The reference point

A single exposure hardens the resist where its ratio reaches 1; below it nothing hardens (for
several exposures, section 5.3). The threshold
is given the way a user meets it: "with its own objective, a long level line at the reference
speed just hardens at the threshold power". The dose of that line is the threshold dose

    D_th = (P_th / aEff,h)² · τ_ref,      τ_ref = lEff,h / v_ref

with P_th = `thresholdPercent` / 100 · 50 mW, v_ref = `referenceSpeed`, and aEff,h and lEff,h those
of the resist's own objective (`resist.objective`) in that resist (section 2.1). IP-Dip with the 63×:
τ_ref = 20.76 µs (1.1: 21.09 µs). Because the threshold is set by a line of the home objective,
every percentage of a level line with that objective is the same as in version 1.1 (section 13).
The percent values of the resist table always refer to 50 mW; a machine with another reference
power (`referencePowerMw`) delivers correspondingly less or more at the same percent.

### 5.2 Reciprocity failure: the dose needed grows with the exposure time

If dose = P² · t were the whole story, the threshold power would fall as 1 / √t for ever, and any
power would harden the resist if one only waited long enough. Real resists do not do that.
L. Yang, A. Münchinger, M. Kadic, V. Hahn, F. Mayer, E. Blasco, C. Barner-Kowollik and M. Wegener,
"On the Schwarzschild Effect in 3D Two-Photon Laser Lithography", Adv. Optical Mater. 7, 1901040
(2019), measured the threshold power against the exposure time over seven orders of magnitude
(1 µs to 10 s), found three regimes, and explain the deviation at very long exposure times by
the diffusion of oxygen and photoinitiator (`data/papers.json`; known to this repository from
the abstract only). Waller and von Freymann (Polymers 8, 297 (2016), `data/facts.json`) state the
mechanism as a model: "The inhibition rate is proportional to the inhibitor concentration and
increases the effective threshold rate."

The model uses the simplest law with that behaviour. The inhibitor (oxygen) that is in the focus
has to be used up first; while the exposure lasts, fresh inhibitor flows in and has to be used up
as well. So the dose a pass needs grows with its exposure time τ:

    D_need(τ) = D_burn + I_floor² · τ

    ratio of a pass      ρ = I_peak² · τ / D_need(τ) = (P / P_th(τ))²
    threshold power      P_th(τ)² = P_floor² + (P_th,ref² − P_floor²) · τ_ref / τ        (own objective)

D_burn = D_th − I_floor² · τ_ref, so that the reference line of 5.1 still needs exactly D_th.
I_floor = P_floor / aEff,h, P_floor = `floorPercent` / 100 · 50 mW. τ is lEff / v
for a level line, times G(θ) / G(0) for a climbing one (section 4.5), and the exposure time for a
point. What the law does:

* **Short exposures**, τ much shorter than τ_floor = D_burn / I_floor²: ρ = P² · τ / D_burn, the
  rule dose = P² · t, and the threshold power rises with √v.
* **Long exposures**: P_th → P_floor. Below the floor power nothing hardens, however slowly one
  writes or however long one exposes, and ρ saturates at (P / P_floor)²: exposing longer changes
  nothing any more. `plan()` notes point exposures longer than 10 τ_floor.
* In between the threshold power rises with the speed more slowly than √v. With the teaching
  values below, the reference speed lies in this crossover (τ_floor = 57.7 µs for IP-Dip, 20.2 µs
  for IP-S; the reference lines last 20.8 µs and 7.5 µs).
* The power always enters squared: twice the power, four times the ratio, at any exposure time.

For another objective with the same resist the floor is an intensity, like the threshold:

    ρ = (P / aEff)² · τ / (D_burn + I_floor² · τ)

A wider focus needs more power for the same intensity: floor and threshold power go with aEff
(25× against 63×: 3.013 times; with the Gaussian scaling rule of version 1.1 it was (1.4 / 0.8)² =
3.06).

**For one exposure this is exact** in the following sense. If the inflow is subtracted point by
point, a resting exposure hardens where (I_peak² · I²(x) − I_floor²) · t ≥ D_burn. That is the
surface ρ · P(x) = 1 with the ρ above: the voxel of section 4.2 with ρ = (P / P_th(t))². A long exposure
at a power just above the floor therefore gives a small voxel, not a huge one.

**Several exposures** are the subject of section 5.3. Version 1.1 added the ratios of separate
passes, whenever they were written; passes below the floor power then hardened together (two 1 ms
points at 15 % did, one 2 ms point did not), and what was in the field part way through a point
exposure needed a correction. Version 1.2 keeps a net dose instead, which has neither problem.
"Ratio" (`segment.ratio`, `dot.ratio`, `lineRatio`, `dotRatio`, `voxel(ratio)`, `lineSize(ratio)`)
keeps its meaning: the dose one isolated exposure delivers over the dose it needs.

**The constants.**

| constant | IP-Dip | IP-S | origin |
| --- | --- | --- | --- |
| `thresholdPercent` at `referenceSpeed` | 35 % at 10 000 µm/s | 50 % at 50 000 µm/s | teaching values at the speed of the starting recipe (section 11) |
| `floorPercent` | 18 % (9 mW) | 26 % (13 mW) | **teaching values**, bounded by real jobs, see below |

IP-Dip: two real values in `data/gwl.json` bound the floor. A published job
(`Voxel_IP-Dip.gwl`) hardens a marker voxel at LaserPower 20 with ExposureTime 250, so the floor
is below 20 %. One group measured the threshold at 100 µm/s at 20 % of 68 mW = 13.6 mW, which is
27 % of 50 mW (dip-in, piezo writing, lines 100 nm apart). No floor satisfies both if the percent
scales of the two machines are taken at face value; percent-to-milliwatt is a per-system
calibration (`data/gwl.json`). 18 % lets the marker voxel harden and puts the threshold at
100 µm/s at 9.1 mW. IP-S: only one bound is known (a marker voxel at LaserPower 40 with
ExposureTime 500, so the floor is below 40 %); 26 % is the same share of the threshold power as
for IP-Dip.

**What the model gives for real values** (`data/gwl.json`; test group 7 checks every line):

| real value | model |
| --- | --- |
| IP-Dip, threshold at 100 µm/s: 13.6 mW (one group, their machine) | 9.1 mW (18.3 %). With P² / v alone it was 1.75 mW (3.5 %) |
| IP-Dip, marker voxel, 20 % for 250 ms | ρ = 1.23: a voxel of 111 nm × 303 nm (1.1, Gaussian beam: 109 nm × 277 nm). With P² · t alone it was ρ = 3870 and 0.68 µm × 6.5 µm |
| IP-Dip, starting recipe 40 % at 10 000 µm/s | ρ = 1.31, as before (the reference speed) |
| IP-Dip, KIT job: 35 % and 40 % at 3 000 µm/s | window 24 % to 85 %; ρ = 2.06 and 2.69 |
| IP-Dip, KIT springs: PulsedMode, 34.65 % for 0.1 ms | window 23 % to 85 %; ρ = 2.35 (1.1: 2.34) |
| IP-Dip, published sets 50 to 75 % at 10 000 to 20 000 µm/s | inside the window (46 % to 85 % at 20 000 µm/s) |
| a hand-written pattern, 55 % at 1 000 µm/s (resist not named) | window 20 % to 85 %; ρ = 7.3 |
| IP-S, starting recipe 70 % at 50 000 µm/s | ρ = 1.96 |
| IP-S, 100 % at 60 000 µm/s | ρ = 3.49, below the damage limit of 120 % |
| IP-S, marker voxel, 40 % for 500 ms | ρ = 2.37: 0.40 µm × 2.35 µm (EPFL table: below 0.6 µm × 3 µm; 1.1: 0.39 µm × 2.41 µm). With P² · t alone it was 1.4 µm × 47 µm |
| IP-S, dose test 20 / 40 / 60 % at 20 / 40 / 60 mm/s | straddles the threshold of a single line (37 % at 20 mm/s, 54 % at 60 mm/s) |

Not inside the window of a single line, and not expected to be: the training jobs with a solid
at 35 % at 10 000 µm/s and 40 % at 40 000 µm/s and a contour at 25 % (objective not named). They
are hatched solids. With the dose sum of version 1.1 such solids hardened below the threshold of
a single line; with the net dose of 1.2 neighbouring lines add only their net doses (with memory
`"fade"` and `"keep"`; not with `"recover"`), much less: a block hatched 0.2 µm and sliced 0.3 µm
hardens through from 40.0 % (`"fade"`) or 39.5 % (`"keep"`), so a solid at 35 % with that spacing
does not fill (section 6).

**How sure is this?** The form of the law is the simplest one with a floor; the paper reports
three regimes, the law has two, and this repository holds no measured curve to fit. The floor
powers are teaching values. Near the reference speed the model behaves as before; `plan()` adds a
note when a speed is more than ten times away from it.

### 5.3 The net dose: what the resist remembers

Section 5.2 says when one exposure hardens. This section says what happens when exposures follow
each other, and it is the rule `field()` and `plan()` use for everything.

**The rule** (memory `"fade"`, the default; a decision made for this simulator on 2026-12-18). At every point the
resist keeps a net dose X. Doses are counted in units of D_burn (the dose that uses up the
inhibitor that is there at the start) and the rate of light at the point is
a(t) = I_peak(t)² · P(x − x_focus(t)) / D_burn. While light reaches the point, the inflow of fresh
inhibitor takes away f = I_floor² / D_burn = 1 / τ_floor per second; between exposures the net
dose fades with the memory time T_mem:

    while the point is exposed:   dX/dt = a(t) − f,   X never falls below 0
    between exposures:            X(t + g) = X(t) · e^(−g / T_mem),   T_mem = 300 ms
    the point hardens the first time X reaches 1, and stays hard

For IP-Dip with its own objective τ_floor = 57.7 µs (IP-S, 25×: 20.2 µs). The field reports, at
every point, the highest X it reached ("× the net dose needed"); 1 or more means hardened.

**Light at or below the floor rate** (a ≤ f, the far tails of a pass) adds nothing, and with
`"fade"` the time it lasts counts as darkness: the net dose fades over it as between exposures.
This is a choice of this simulator, not a measurement. Taken literally, the short form of the rule
("while a point is exposed: dX/dt = a − f") lets any weak light take a stored net dose away at up
to the floor rate, all of the dose needed within 58 µs, while darkness takes 300 ms to remove 63 %
of it; the result then depends on the cut-off of section 8, below which tails are not added:
halfway between two hatched layers of recipe lines 0.35 µm apart the literal rule gives 0.93 to
1.24 with the default cut-off and 0.60 to 0.99 with `cut: 0.001` (samples 10 nm apart across the
lines). With weak light counted as darkness both give 0.93 to 1.55, and with an endless memory
time (`model({ memoryMs: Infinity })`) `"fade"` gives exactly what `"keep"` gives. For a point
that holds no net dose the two readings agree, so every statement about one exposure below is the
same for both.

**What the rule does.**

1. **One exposure** at a constant rate a for a time τ, starting from X = 0, ends at
   X = (a − f) · τ, so it hardens when a · τ ≥ 1 + f · τ: exactly the dose D_burn + I_floor² · τ of
   section 5.2. Every threshold power, ratio and window of section 5.2 stays as it was, and one
   exposure gives the same field with every memory (tested).
2. **Cutting an exposure into pieces without a pause changes nothing**, and so playing a print at
   any time step changes nothing: sampling only cuts passes into pieces that follow each other.
3. **Below the floor power nothing hardens** (a < f): X never grows, however long, however often
   and with whatever pauses a point is exposed.
4. **A pause of length g multiplies the net dose by e^(−g / T_mem).** Two exposures with net doses
   X1 and X2, g apart, reach max(X1, X1 · e^(−g / T_mem) + X2). After 300 ms 37 % is left, after
   1 s 3.6 %, after 2 ms 99.3 %.

A point exposure at 30 % (IP-Dip, 63×; a / f = (30 / 18)² = 2.78 at its centre), written with
`machine.galvoSettlingMs: 0` and pauses as `wait` events (test group "a point exposure played in
time"; `"recover"` for comparison, section "Memory" below):

| exposures | peak X at the centre, `"fade"` | `"recover"` |
| --- | --- | --- |
| one of 40 µs | 1.232 (hardens) | 1.232 |
| four of 10 µs, no pause | 1.232 | 1.232 |
| forty of 1 µs, no pause | 1.232 | 1.232 |
| four of 10 µs, 5 µs apart | 1.232 | 0.972 (does not harden) |
| four of 10 µs, 20 µs apart | 1.232 | 0.308 |
| two of 20 µs, 10 µs apart | 1.232 | 1.059 |
| two of 20 µs, 1 ms apart | 1.230 | 0.616 |
| two of 20 µs, 30 ms apart | 1.173 | 0.616 |
| two of 20 µs, 300 ms apart | 0.843 (does not harden) | 0.616 |
| two of 20 µs, 1 s apart | 0.638 | 0.616 |

Each `"fade"` value is 0.616 · (1 + e^(−g / 300 ms)) to 1e-5 (0.616: one 20 µs exposure). Four
exposures of 10 µs, each alone below the threshold, 20 ms apart reach 1.118 and harden together;
`plan()` names them and gives the same number (1.12). At 15 %, below the floor of 18 %, one point of
2 ms, two of 1 ms and twenty of 0.1 ms all give 0 with every memory (version 1.1: 0.675, 1.312 and
8.754). A 60 % point sampled at 20 µs gives 3.504 times the net dose needed whether it is
programmed to last 20 µs or 1 ms: what is in at a moment depends only on the light up to that
moment.

**How the field applies it: a rectangular window per cell (a convention).** A pass reaches a cell
with its dose ΔD at that cell. The model gives it to the cell as a rectangular window at the
highest rate the cell sees (when the focus is closest), lasting Δt = ΔD / a_cell, placed where
the focus passes the cell:

* a level line of centre rate A and exposure time τ = lEff / v: a_cell = A · Pₑ(d, z) (Pₑ the
  outer envelope of P in r, section 4.4) and the window of the whole line is τ · L̃(d, z) / Pₑ(d, z)
  long; the pieces of one pass, and of a straight path given as several points at one speed,
  fill that window one after the other, so they add exactly as the whole;
* a line that climbs, or a short one (rows of exposures at rest, section 4.5): a_cell is the
  larger of the rates at the closest point of the line and at the closest point with z shrunk by
  the ratio of the focus's axial to lateral width (2.73), and the rate of the exposure at rest
  itself; the field then agrees with the exact net dose of such a line within 1 % of its peak
  (tested on lines climbing at 30° and 90°);
* a point exposure: exact, a window of its own length at its own rate.

The window is placed by the time the focus passes the foot of the cell on the line, so a cell
behind the start of a line can get a window that begins before the line does; that changes
nothing. **This is a teaching simplification.** It keeps the calibration of section 5.1 by
construction (a cell gets one exposure at its own highest rate) and it is the same formula for
lines, rows and points. With the true time profile (the rate rises and falls as the focus passes)
the centre of the recipe line would reach 1.150 instead of 1.416, and the thresholds of section
5.2 would have to be set again. What the windows give:

* the centre of an isolated level line or point reaches ρ (1 + q) − q, q = τ / τ_floor (the
  recipe line: q = 0.3596, ρ = 1.306, centre 1.416; at ρ = 1 the centre is 1, so a single line
  starts to harden exactly where it did);
* the contour of a point is that of section 4.2 (P = 1 / ρ), unchanged;
* the contour of a line moves a little: the recipe line is 122.4 nm × 343.7 nm, against
  121.7 nm × 344.9 nm for its dose (`optics().lineSize(ratio, q)` gives the first, with q = 0 the
  second; `model().lineSize` gives the net contour);
* outside the core of a line its light comes at less than the floor rate and adds no net dose:
  the net dose of a recipe line is zero 0.15 µm to the side and 0.40 µm above its plane (its dose
  reaches 0.82 µm, section 6).

**Corners (a heuristic).** Within one run of exposures (each starting where and when the one
before ended: the segments of one path), a window that starts less than its own length after
the cell's last update follows on without a pause. With `"recover"` this matters: without the rule
a cell inside a 90° corner of two recipe lines, 0.1 µm from both, would recover for 4.2 µs between
the light of the two lines and reach 0.826; with it, 0.898. With `"fade"` a pause of 4.2 µs costs
nothing that shows (0.001 %), and the cell reaches 0.898 either way. Separate lines, with a jump
between them, never follow on.

**Memory: `"fade"`, `"recover"` or `"keep"`.** `model({ memory, memoryMs })`,
`plan(events, { memory })` and `field(job, { memory })` choose what happens between windows; while
light reaches a point the rule is the same in all three, so one exposure is the same in all three:

* `"fade"` (the default, a decision made for this simulator on 2026-12-18): between windows X fades with the
  memory time of the resist, X · e^(−g / T_mem); `resist.memoryMs` = 300 for both presets, with its
  source; `model({ memoryMs })` sets another value (`Infinity`: nothing fades, the numbers of
`"keep"`; 0, a negative value or no number: the resist's); light at or below the floor rate counts as
  darkness (above);
* `"recover"` (the default until that decision): between windows X falls at the floor rate, f per
  second, down to 0. The resist forgets all of the dose it needs to harden in τ_floor (58 µs);
* `"keep"`: every window adds max(0, ΔD − f · Δt) and nothing is forgotten. The order and the
  time between passes then change nothing, cutting an exposure into pieces changes nothing even
  with pauses, and light below the floor rate adds nothing. It is `"fade"` with an endless memory
  time.

Without a floor (a resist object without `floorPercent`) all three are the plain sum of doses.
`model().memoryAfter(x, g)` gives what is left of a net dose x after a pause g, `model().memoryTime`
the memory time in seconds (it travels as `job.memoryTime` and `f.memoryTime`).

**What `"fade"` means in practice.** After each galvo jump the model waits 2 ms (a teaching value,
section 10), and a 10 µm line itself takes 1 ms at 10 000 µm/s. So neighbouring lines of one layer
are written a few milliseconds apart and their net doses add almost fully (lines of 4 µm, 2.8 ms
apart: 99.1 % is left; lines of 10 µm, 4.0 ms apart: 98.7 %); a layer of a part takes tens to
hundreds of milliseconds, so a layer adds to the next one less (a line and the line above it
169 ms apart: 57 % is left); exposures a second apart hardly add (4 %). Two recipe lines
0.2 µm apart, the second 3.6 ms after the first: halfway 0.998 (`"keep"` 1.004, `"recover"` 0.502);
the same lines 1 s apart: 0.520. The starting recipe now fills small parts almost solid; in larger
layers it leaves soft seams between the layers at 40 % (section 6). The
highest value of a point that has hardened carries over too, so the highest value in a field can be
the sum of exposures written long apart; what hardens is not changed by that.

**What `"recover"` means in practice** (for comparison). A point that has not hardened has X < 1
and forgets it within τ_floor. So **separate lines never add up to harden a point**; only a pass
that comes back within tens of microseconds adds to itself (the turning point of a path that goes
there and back, a point exposed again at once). The highest value of a point that has already
hardened does carry over for X · τ_floor: the centre of a 60 % point of 1 ms reaches 175 and takes
10 ms to fall to zero, the centre of a line at 27 % and 50 µm/s reaches 89.9 and takes 5.2 ms.

**The assumption, and where its numbers come from.** While light reaches a point the model keeps
the inflow of inhibitor at the constant floor rate of one exposure (section 5.2): this is what
keeps every threshold of 1.1. Between exposures it lets the net dose fade with one chosen time.
That time is a **teaching value**, not a measurement of IP-Dip or IP-S: this repository holds no
measured memory or recovery time for them. It is chosen inside the one related measurement in
`data/`: E. H. Waller and G. von Freymann, "Spatio-Temporal Proximity Characteristics in 3D
µ-Printing via Multi-Photon Absorption", Polymers 8, 297 (2016) (`data/facts.json`), wrote a line
next to one written a known delay before (their resists include IP-L and IP-G; 100 µm/s, NA 1.4,
their own set-up) and measured how much wider it came out: "we notice a quick rise to a maximum value within
a few milliseconds (Figure 2b) and a slow decay within several hundreds of milliseconds"; in their
conclusions the effect "increases the linewidth on a spatial scale on the order of several
micrometers and on a temporal scale of several hundreds of milliseconds". 300 ms lies inside
"several hundreds of milliseconds"; another value of a few hundred milliseconds would be as well
founded.
**Left out:** (1) the rise: in their measurement the widening is largest a few milliseconds after
the first line, in the model the memory is largest right after it and only fades; (2) the spatial
scale: their widening reaches several micrometres, which needs diffusion of inhibitor or radicals
(they fit diffusion constants of several tens of µm²/s); in the model the net dose stays at the
point where the light fell, so a line adds to a neighbour only through the light that reaches it
(section 6). Their effect is also the widening of a line, which the model does not compute as
such; the model only lets net doses written within a fraction of a second add up. The time
τ_floor of `"recover"` follows from the teaching values of section 5.2; it is not a measurement
either. This is a teaching model of the floor and of the memory, consistent for any history of
exposures.

### 5.4 A calibration of your own (`thresholdPercent`, `damagePercent`)

The numbers of the resists are teaching values (section 11), and they stay as they are. Someone
who has measured a dose test on a machine can have a job judged against that instead:
`PrintSim.model(o)` and `PrintSim.plan(events, o)` take

* `o.thresholdPercent`: the power, in percent of the reference power, at which a single line
  hardens at the reference speed of the resist (10 000 µm/s for the presets). It replaces the
  resist's `thresholdPercent` (35 for IP-Dip);
* `o.damagePercent`: the power above which the resist counts as damaged. It replaces the resist's
  `damagePercent` (85 for IP-Dip).

Everything else scales as it does for a preset: the floor power moves in proportion with the
threshold (`floorPercent × thresholdPercent / the resist's thresholdPercent`), so the law of
section 5.2 keeps its shape and the same dose ratio writes the same line; the memory time, the
focus and the times of the machine are untouched. A value that is not a positive number is
ignored. The model then reports `calibrated: true`, `thresholdPercent`, `damagePercent` and
`calibration: { thresholdPercent, damagePercent, referenceSpeed, resistThresholdPercent,
resistDamagePercent }` (null for the one that was not given; `calibration` is null without a
calibration), and so does `job.model`. The findings and the report then say relative to what a
power is judged ("the threshold dose of your calibration (a single line hardens from 25 % at
10000 µm/s)"), and the report carries an item "Calibration" (code `"calibration"`) that names both
numbers beside the resist's. The report names them in the powers of the objective of the job
(`calibrationHere` in `sim.js`): a visitor who gives 25 % and 60 % for IP-S with a 63× objective
reads 25 % and 60 %, "with this objective", and once, in the item "Calibration", that the model
carries them over to 59.3 % and 179.7 % for the 25× objective the resist is made for, whose focus
has another size. A calibration moves two numbers; it does not make the model a
measurement of that machine: the form of the law, the memory time and the damage rule remain what
sections 5 to 7 say.

## 6. Proximity: doses add, net doses only while the resist remembers

Doses of separate exposures add, whenever they were written. In version 1.1 that sum was compared
with the threshold, and it was what made close lines merge (course modules 11 and 14). In version
1.2 the resist hardens on the net dose of section 5.3, and net doses add only as long as the resist
remembers them. This section first gives the dose (the light, and what a resist without a floor
would do), then the net dose.

**The dose.** Two equal level lines in one plane, a distance d apart, each with ratio ρ: the dose halfway
between them at z = 0 is 2 ρ L̃(d/2, 0). They merge when it reaches 1:

    2 ρ · L̃(d_merge / 2, 0) = 1

`optics().mergeSpacing(ρ)` solves this by bisection; at ρ = 1.5 it is 242 nm (1.1: 249 nm),
although each line alone is only 150 nm wide. More values: ρ = 1.21 (10 % above the threshold
power): 218 nm; the recipe, ρ = 1.306: 227 nm; ρ = 2.1025 (45 % above): 275 nm. In the diffraction
focus the largest dose halfway between the lines stays in their plane up to ρ ≈ 21 (tested at
ρ = 2, 5, 10 and 20), so the formula holds there; with the Gaussian beam it held only up to
ρ ≈ 2.24, and above that the lines merged first above and below their plane. Test group 9 computes
the spacing from the model and finds one hardened region 8 % below it and two 8 % above it.
Whatever the dose, two such lines can only be separate if the sum of the two profiles has a dip at
all, which needs d > about 170 nm (twice the inflection point of L̃: 171.5 nm from a direct
quadrature of the Debye integral, 169 nm from the simulator's interpolated table; Gaussian beam:
w0 / √2 = 168 nm); the course quotes λ / (2 √2 NA) ≈ 200 nm for the same limit.

A filled volume, hatched with line distance h and slice distance Δz, collects on average

    ρ_line · V_P / (lEff · h · Δz),      V_P = ∫ P dV = 0.0293 µm³ (reference objective, within the table)

(the dose of every line, integrated over its cross-section, ∫ L̃ dy dz = V_P / lEff = 0.141 µm²,
spread over the cell h × Δz). V_P is integrated over the simulator's table (r ≤ 2.1 µm,
|z| ≤ 3.2 µm, `optics().pointVolume`), which is what the code uses; the far field beyond it adds
about 3 % (0.0302 µm³ over all space, from an independent quadrature in the physics review of
version 1.2). For h = 0.2 µm and Δz = 0.3 µm that is 2.36 times the dose of one line in a very
large block within the table (2.43 over all space; 4.59 with the Gaussian beam of module 3 without
its far field, 3.60 with it), so 3.08 threshold doses at the recipe (3.17 over all space). In the small block of section 13 the value on a
line in the middle is 2.94 (default cut-off) to 3.17 (`cut: 0.0001`). Judged on this dose (the
rule of version 1.1), a block hardens at a much lower power than a single line and comes out
larger than drawn; judged on the net dose it does not, or much less (below).

**What the diffraction focus changed here.** Version 1.1 used the Gaussian beam of module 3 up to
2 zR from the focal plane and a widened beam beyond it. The diffraction focus carries much less
dose away from its own plane: a plane 0.5 µm from the focal plane gets 0.154 of the summed squared
intensity of the focal plane (1.1: 0.409). So the summed dose in the middle of a hatched block fell
from 4.6 times the threshold with the focus of the previous version to 2.9 times now (section 13),
and layers feel each other much less. Two hatched layers of recipe lines (0.2 µm apart, ρ = 1.306
each), summed dose in the plane halfway between them, minimum to maximum across the hatch (test
group 10):

| layer distance | diffraction focus | version 1.1 |
| --- | --- | --- |
| 0.7 µm | 0.92 to 1.02 | 1.61 to 1.62 |
| 1.0 µm | 0.40 to 0.42 | 1.13 |

On the summed dose such layers are joined everywhere up to 0.67 µm apart and do not touch at all
from 0.71 µm (1.1: 1.10 µm).
The dose of one recipe line falls below 1 % of the threshold 0.82 µm above it on its axis (1.1:
1.16 µm; Gaussian beam without far field: 2.07 µm).

**The net dose.** Net doses add only while the resist remembers them (section 5.3). With memory
`"fade"` (the default) that is for a fraction of a second, so lines of one layer add almost as with
`"keep"`, layers of a large part somewhat less; `"recover"` and `"keep"` are given for comparison:

* Two recipe lines 0.2 µm apart, written one after the other (the second passes the middle 3.6 ms
  after the first): halfway between them 0.998 with `"fade"` (0.502 · (1 + e^(−3.6 ms / 300 ms))),
  0.502 with `"recover"` (the net dose of one line alone: they do not merge) and 1.004 with
  `"keep"` (the sum of the two: they just merge). Written 1 s apart: 0.520 with `"fade"`. Their
  doses would add to 1.25.
* `model().mergeSpacing(percent, speed, gap)` gives the largest spacing at which two such lines
  still harden into one, for windows `gap` apart (default: the settling time, 2 ms). It tests every
  point between the two line centres, max(n1, memoryAfter(n1, gap) + n2), as module 11 does: after
  a long pause the first line has faded more, so the weakest point lies nearer to it, not halfway.
  Recipe lines: 200.1 nm with `"fade"` 2 ms apart (199.9 nm at 3.6 ms, 195.7 nm at 30 ms,
  151.1 nm at 300 ms, 125.3 nm at 1 s; the point halfway alone would give 196.4, 164.8 and
  128.0 nm), 200.4 nm with `"keep"` (where twice the net dose of one line
  halfway reaches 1), 122.3 nm with `"recover"` (the width of one line: they are separate whenever
  they do not overlap). `optics().mergeSpacing(ratio)` stays the spacing for the dose (242 nm at
  ρ = 1.5). Test group 9 finds one hardened region 8 % below each and two 8 % above.
* A hatched block (hatching 0.2 µm, slicing 0.3 µm, 10 000 µm/s, 5 layers of 7 lines of 4 µm), the
  lowest value in a unit cell in its middle, at 40 %: 0.998 with `"fade"`, 1.087 with `"keep"`,
  0.349 with `"recover"` (the net dose of the nearest line: walls with gaps between them; columns of
  lines join, because a line is 0.344 µm tall). The middle hardens through from 40.0 % (`"fade"`),
  39.5 % (`"keep"`) and 55.6 % (`"recover"`); with the rule of version 1.1 and the diffraction
  focus it hardened from 24 % (section 13). With `"fade"` the lines around the middle are written
  up to about 40 ms apart, which costs up to 13 % of their net doses.
* **The starting recipe fills a small part almost solid.** The cone of course module 9 (3.6 µm across,
  2.4 µm tall, its own GWL script: an outline and a hatch per layer) at 40 % and 10 000 µm/s,
  slicing 0.3 µm, hatching 0.2 µm, with `"fade"`: one piece on the glass, 110 % of the drawn
  volume; inside it (0.35 µm in from the surface), on the field's default grid, 34 of 16 152 samples
  stay just below the net dose needed (lowest 0.984), between the lowest layers, which are the
  largest and take longest (a finer grid finds a few more such samples, and lower values). At 41 %,
  or with hatching 0.1 µm (the page's default is 0.2 µm), it is solid throughout. With `"recover"` the
  same job leaves walls with gaps (62 % of the drawn volume; 7 780 of the 16 152 samples below 1).
  (Test group "memory fade: the recipe fills the small cone of module 9 nearly solid".)
* **Larger parts at 40 % keep soft seams between the layers.** Hatched blocks of 5 layers (hatching
  0.2 µm, slicing 0.3 µm, 10 000 µm/s), the lowest value in a unit cell in the middle, timing from
  `plan()`, memory `"fade"`:

  | block | line to the next line | line to the line above | lowest at 40 % | hardens through from |
  | --- | --- | --- | --- | --- |
  | lines of 4 µm, 7 a layer | 2.8 ms | 27.6 ms | 0.998 | 40.0 % |
  | lines of 10 µm, 51 a layer | 4.0 ms | 212 ms | 0.882 | 41.2 % |
  | lines of 20 µm, 51 a layer | 6.0 ms | 314 ms | 0.825 | 42.0 % |
  | lines of 50 µm, 101 a layer | 12.0 ms | 1.22 s | 0.696 | 44.1 % |

  With `"keep"` every one of them gives 1.087 and hardens through from 39.5 %. So the claim "the
  starting recipe fills solid parts" holds in this model only for parts whose layers take a few
  tens of milliseconds; larger parts need a little more power, or a model with a longer memory.
  (Test group "net dose (section 5.3)".)
* Two hatched layers of recipe lines (31 lines of 16 µm, 0.2 µm hatching), in the plane halfway
  between them: with `"keep"` 1.200 to 1.973 at 0.35 µm apart, 0.989 to 1.751 at 0.4 µm, and 0 at
  1 µm. With `"fade"` a line and the line above it are written 169 ms apart, so the line below has
  faded to 57 % when the line above it comes: 0.933 to 1.548 at 0.35 µm apart, 0 at 1 µm. With `"recover"` the value is that of
  the nearest line: 0 at 1 µm apart; at 0.3 µm 1.090 in the column right above each line and
  0.349 between the columns.

So with the default memory neighbours written within a fraction of a second help each other:
nine lines 150 nm apart, each alone at 0.97 × its threshold dose, harden together (1.040 halfway;
`"keep"` 1.047; with `"recover"` 0.96 at most, nothing hardens); a hatched block fills from 40 % instead of 55.6 %; and two
lines written milliseconds apart merge below about 200 nm, well above the width of one line (122 nm):
in the simulator the merge spacing of separately written lines is no longer the feature size. It
is not a measured resolution: it rests on the chosen memory time and on the teaching values of
section 5.2. With `"recover"` (before 2026-12-18) the merge spacing was the width of one line,
and the simulator could not show resolution as distinct from feature size.

**Left out here:** the part of the proximity effect that reaches beyond the light. E. H. Waller
and G. von Freymann, "Spatio-Temporal Proximity Characteristics in 3D µ-Printing via Multi-Photon
Absorption", Polymers 8, 297 (2016), identify diffusing species (the inhibitor that is used up,
and radicals) as its cause: a line written milliseconds after its neighbour comes out wider than
one written much later, and the effect reaches several micrometres. A sound model of that needs
diffusion and reaction kinetics with constants that are not in this repository, so diffusion is
not modelled. The only times in the model are those of section 5.3, at one point: with `"fade"`
net doses written within a fraction of a second add where the light of both reaches, and only
there; the rise of the widening within a few milliseconds and its reach of several micrometres are
not in the model.

## 7. Over-exposure: a teaching rule

Above a damage limit the resist boils: bubbles and micro-explosions (course module 4). The rule
used here is **a plain limit on the power of a single pass, the same at every speed and for every
exposure time**:

    a pass is over-exposed when   P > P_dmg · aEff / aEff,h

P_dmg = `damagePercent` / 100 · 50 mW. The factor aEff / aEff,h (section 2.1) makes it a limit on
the intensity when the resist is used with another objective than its own (1.1: (w0 / w0h)²).

Why this rule: micro-explosions are set off by the intensity during a pass, not by the sum of
doses of passes that are milliseconds or seconds apart, so the limit is on the power of the single
pass and not on the accumulated dose. **It is a teaching rule.** The earlier version let the limit
rise with the speed as v^0.1; that exponent had no source and is gone (`damageExponent` is 0 in
both presets; a resist object may still carry one, the limit is then P_dmg · (τ_ref / τ)^a).
Nothing in `data/` says how the damage power depends on the speed or the exposure time. The only
measured number in the repository is of another kind: Waller and von Freymann (Polymers 8, 297
(2016), `data/facts.json`) find, in their set-up and resist, the damage threshold "approximately
100% above the reference power" at which they write. The presets are compatible with that order
of magnitude (IP-Dip: recipe 40 %, limit 85 %), no more. Real damage also depends on what was
written before; a dense fill burns more easily than a single line, which this rule does not show.

Together with the threshold power, which rises with the speed, the limit gives the writing window
of module 4 and lets it close at high speed: for IP-Dip the threshold power reaches 85 % at
77 mm/s (with the old rule the window closed at 92 mm/s).

`segment.state` is `"over"` for such a pass (it wins over `"under"`). In the dose field the cells
that such a pass hardens by itself (an ellipse of its width and height around its path: for a line
the contour of its net dose, `segment.width` and `height`; for a point P ≥ 1 / ratio, where dose
and net dose agree) are marked
in `field.over`; `develop()` reports their volume as `overVolume`. The polymer is kept in the
result: it is damaged, not gone.

## 8. The dose field

`PrintSim.field(job, { box, cells })` samples on a grid the highest net dose each point reached
(section 5.3), in units of the net dose needed: 1 or more means hardened.

**Layout, exactly as `Stage3D.isosurface` expects** (`assets/ENGINE.md`: "x running fastest:
`field[x + nx * (y + ny * z)]`"; "bounds: where the first and the last sample are"):

    data[i + nx · (j + ny · k)]  is the value at  x = box[0][0] + i · cell[0],  y = box[0][1] + j · cell[1],  z = box[0][2] + k · cell[2]
    cell[a] = (box[1][a] − box[0][a]) / (dims[a] − 1)

so `stage.isosurface(f.data, f.dims, 1, f.box)` draws what hardens. The samples are point values
at the grid nodes, not averages over cells (test group 13).

* **State.** Besides `data` (4 bytes a cell) the field keeps, per cell, the net dose now (8 bytes,
  double precision, so that a pass added in hundreds of slices sums to what it gives at once), the
  job time it refers to (8 bytes; a job can last hours while windows last microseconds) and the
  exposure that touched it last (4 bytes, for the corner rule): 24 bytes a cell with memory
  `"fade"` or `"recover"`, 12 with `"keep"` (no times; version 1.1: 4). A job with climbing or short lines
  (rows of exposures at rest) adds 8 bytes a cell: the highest rate of the line at the cell, kept
  for all exposures of the row. A field of 864 000 cells takes 21 to 28 MB.
* **Cut-off.** A pass adds to a cell only where the dose of that whole pass is at least `cut` = 1 %
  of the threshold dose (option `cut`). For a level line this is decided on the dose of the whole
  line, ρ · L̃, not on that of a piece of it. This bounds the work. The price: far tails of many
  passes are not summed. A recipe line (ρ = 1.31) is cut at most 0.88 µm above and below its
  plane (0.82 µm on its axis; 1.16 µm in version 1.1) and at most 0.42 µm to the side. For the
  block of section 13, `cut: 0.001` raises the dose in the middle from 2.94 to 3.14 and moves the
  top surface up by 0.02 µm (1.1: from 4.60 to 4.73, and 0.01 µm). Beyond the tables of section 2.2
  nothing is added either, whatever the cut-off. For one straight pass the error is at most the
  cut-off. A curve is cut piece by piece: where the far tails of many pieces meet (above and
  below the middle of a recipe circle of 0.5 µm radius in 40 pieces) 0.017 threshold doses are
  missing (1.1: 0.013).
* **Glass.** Layers below `substrateZ` (default 0; `null` switches this off) stay zero.
* **Incremental.** `f.addUntil(t, budgetMs)` adds the exposure up to job time t and remembers how
  far it got; nothing is ever added twice. A segment that is being written at time t is added up
  to the place of the focus (exactly, for a level line: the error functions of section 4.4 join).
  With a budget the call returns `done: false` after about that many milliseconds and continues
  at the next call. Adding in slices gives the same field as adding at once (differences of
  0 in the tests, test groups 11 and 14): the net dose of section 5.3 does not depend on
  how a pass is cut. A point exposure is a window of its own length; played part way, it gives
  what the light so far gives. To go back in time: `f.reset()`, then `addUntil` again. Each layer of a pass
  costs one look-up in the tables of section 2.2 for its row of values. The error-function ends
  of a level piece are followed out to 2 w_x, so that the pieces of one pass fill their windows
  exactly. For jobs of level lines (a woodpile, a hatched block) the time is about 1.3 to 1.6
  times that of version 1.1; climbing pieces cost more (section 15).
* **The grid.** With `{ box, maxCells }` the grid gets cells of one size sideways and 1.5 times
  that in z (`zStretch`), at most `maxSide` samples a side (160). When the longer of x and y would
  need more samples than that, the cell grows for x and y alike, so the cells stay of one size
  sideways (until 2026-12-24 only the long side was stretched: a single line 300 µm long got cells
  of 1.9 µm along it and 0.03 µm across). Only z may still be stretched alone, for a job taller than `maxSide`
  cells. A side never has fewer than 2 samples, so across a box that is thinner than one cell the
  two samples lie on its faces.
* **Resolution: what the samples can follow** (`f.resolved`). A line narrower than two cells is
  drawn badly, its volume is rough, and whether it touches its neighbours or the glass is decided
  by where the samples happen to fall. The rule, for every exposure that is not lost in the glass:
  - its width is compared with the distance of the samples **across** it: dy for a line along x,
    dx for a line along y, √(e_y² dx² + e_x² dy²) for a line along the unit vector (e_x, e_y); for a
    point and for a line that climbs straight up it is the larger of dx and dy. Samples far apart
    along a straight line do no harm: the dose does not change along it;
  - a line is never taken to be finer than **half of w0** (0.119 µm at the 63×): a line just above
    the threshold is as thin as one likes, and no grid could follow it;
  - an exposure below the threshold counts, with half of w0, only where it can harden together
    with others: when the job is dense (`job.meanNet` above 0.1) and the resist adds the net doses
    of its passes (memory `"fade"` or `"keep"`). A weak line on its own leaves nothing to follow.
    So a fill in which no line hardens alone is no longer "resolved" whatever the cells;
  - in height the lowest line (never below half of w0 times the aspect of the focus) is compared
    with dz in the same way.
  `f.resolved` is false when the width so taken is below two samples across for any exposure (or
  the height below 2 dz). `f.finestLine` is the thinnest line that hardens alone (null when none
  does), `f.finest` the same but never below half of w0, `f.hardest` and `f.across` the width and
  the sample distance of the exposure that is hardest to follow, `f.finestHeight` the height used.
  A single 63× line (0.12 to 0.3 µm wide) needs cells of 0.1 µm or less: a 120 × 120 × 60 grid then
  covers 12 × 12 × 6 µm. What `inspect()` does with a field that is not resolved: section 10.

## 9. Development and shrinkage

`PrintSim.develop(f, { substrateZ: 0 })`: everything at or above the threshold that is connected,
through cells at or above the threshold, to the substrate stays; the rest is washed away. It is a
flood fill (six neighbours) that starts from the hardened cells of the first grid layer at or
above `substrateZ`. That layer has to lie within one cell of the substrate, otherwise the box
does not reach the glass and nothing can be attached (`reachesSubstrate: false`). A structure
that floats by less than one cell therefore counts as attached: the grid cannot tell.

**The contact of a single line is decided from its own size.** The samples next to the glass sit
on a grid, and a line whose lower end lies a few nanometres in the glass may have no hardened
sample in the first layer: from the samples alone it was washed away. So the flood fill also
starts from every exposure that hardens alone and reaches the glass by its own size (its z minus
half its height at most 0.5 nm above the glass; the same 0.5 nm that `plan()` uses for "Not
anchored", so that the finding and the development agree): the hardened samples within its own
cross-section, all along it, are seeds too. `seeded` is the number of such samples. This needs the job, which the field
remembers; `{ analytic: false }` switches it off (the samples alone, as before), and so does a
`threshold` other than 1. Seeds decide a contact only; they add no polymer. A line that ends above
the glass holds only where the summed dose of several strokes reaches the first layer of samples
(where strokes meet or cross); the report then says "Barely anchored".

Returned: `kept` (the dose where polymer stays, 0 elsewhere), `washed` (the dose of hardened cells
with no connection), both in the layout of section 8, and `stats`: `keptVolume`, `washedVolume`
(cells × cell volume, µm³), `washedParts` (number of separate loose pieces), `overVolume`
(section 7).

Left out: how strongly a part is attached (a contact of one cell holds as well as a wide foot),
under-exposed polymer that is attacked by the developer, bath time, capillary forces during
drying (course module 12). A line barely above the threshold stays in the model; `plan()` notes
that in a real resist it would not (ratio below 1.12, which is module 3's "80 nm" criterion at the
reference objective).

**Shrinkage is a display parameter only.** `resist.shrink` (0.07) is a teaching value inside the
range of the course: module 13 reports about 10 % for IP-Dip from the papers collected for the
course (Frenzel et al. 2021), and that it changes with the dose (Qu et al. 2017). `PrintSim.shrunkBox(box, fraction, substrateZ)` returns the box of a
field, made smaller uniformly around the middle of its foot on the substrate; pass it to
`stage.isosurface` as bounds to draw the developed part smaller. Nothing in the model depends on
it, and it does not show what module 13 teaches about an anchored base (which cannot shrink, so
walls lean inward).

## 10. plan(): from events to a job

`PrintSim.plan(events, { objective, resist, referencePowerMw, machine, applyZDrive, memory,
thresholdPercent, damagePercent })` (the last two: section 5.4). The events
are those of `GWL.run`: `path` (points relative to the stage position, z above the interface,
power in percent and `powerMw`, speed, `scan`, `stage`), `dot` (PulsedMode: `at`, power,
`exposure` in ms), `stage`, `interface`, `zdrive`, `wait`, `message`, `setting`. `powerMw` is used
when present, otherwise percent × `referencePowerMw`. The z of a point is taken as it comes: the
interpreter has already applied offsets, the interface position and the z-drive (checked against
`assets/lab/gwl.js` on 17 December 2026). A `zdrive` event therefore only costs time, unless
`applyZDrive: true` asks for its `by` to be added to all later z.

Each segment of a polyline becomes one entry of `job.segments` with `ratio` (peak dose of this
line alone over the dose it needs, for a long line: sections 4.3, 4.5 and 5.2), `width`, `height`
(0 when the line does not harden), `state`, `t0`, `t1`, `power` (percent), `speed`, `event`,
`line`, and `glass` (true when the whole line, with its size, lies below the interface: nothing
hardens there). A piece with power 0 is no segment (section 4.6). `job.bounds` and `job.lowest`
are those of what is exposed; `job.lowest` (the lower end of the lowest line that hardens alone)
leaves out lines lost in the glass and is null when there is none.

**One rule for "this line hardens on its own".** A line (or a voxel) hardens when its dose is above
the threshold, so that its contour has a size: `width > 0`. At exactly 1.00 × the threshold the
contour has no width yet. Such a line has `state: "under"`, `width: 0`, and counts as below the
threshold in every count, finding, report item and line state; the finding says "at the
threshold, not above it" (`atThreshold: true`, and the report item is titled "At the threshold").
Nothing in `plan()` or `inspect()` asks `ratio >= 1` any more.

**Lines that enter the glass.** A line lies wholly in the glass when its centre is more than half
its height below the surface. A segment that crosses that level (for a line that does not harden:
the surface itself) is cut there into two segments, so that the part below is an exposure in the
glass with its own length, time and `glass: true`, exactly as the picture shows it. A line that
hardens and is centred below the surface while its top still reaches into the resist has
`sunk: true` and `above` (µm of its height above the surface). Dots carry `glass`, `sunk` and
`above` in the same way.

**Lines of included files.** `line` is the line of the file the exposure was written in. When
that file is not the main script (the event of `GWL.run` has `file`), the segment, the dot, the
finding and the report item also carry `file` and `mainLine` (the line of the main script that
led there), and texts say "source line 28 of part.gwl".

**A job larger than the interpreter keeps.** When `GWL.run` met its limit of kept events it
counts the rest of the job (`result.whole`, GWL-SUBSET.md section 6) and its events carry that
count (`events.whole`). `plan()` puts it in `job.whole` (or takes `whole` from its options); it is
`null` for a job that was kept whole. `inspect()` then says which numbers are which: "The job"
starts "Shown here, and judged in this report, is the first 6 % of the job by path length: ..."
and ends "The whole job writes 3212010 lines (202 m of path) at 10 stage positions, with the laser
on for 2.8 h" ("at least", "or more" when the count itself ended early); the item has
`shown: { share, complete }`, the verdict starts "In the part of the job that is shown: " and its
facts carry the same `shown`.

**Times** (`job.timeline`, `job.duration`). All of this is a simple teaching model of the machine:

| what | time | origin |
| --- | --- | --- |
| writing | length / ScanSpeed | definition |
| a point | its ExposureTime | definition |
| jump to the next path, laser off | distance / the scan speed of that path + settling time | teaching rule: the focus travels dark at the scan speed. Real galvo mirrors are faster and ramp up and down (GalvoAcceleration); not modelled |
| settling time | 10 ms when the jump changes z or in PiezoScanMode (PiezoSettlingTime), else 2 ms after a jump of the galvo mirrors | 10 ms: `data/gwl.json`, DeScribe headers write PiezoSettlingTime 10; a `setting` event `PiezoSettlingTime` changes it. 2 ms: **a teaching value.** Its only anchor is the command GalvoSettlingTime in `data/gwl.json` ("1-3 ms are recommended"), which rests on one source, is stated there for PulsedMode only and is listed under `do_not_implement_yet`; the model applies the pause to every galvo jump in ContinuousMode. The interpreter does not simulate GalvoSettlingTime, so a script cannot change the 2 ms (`machine.galvoSettlingMs` can). Check the real timing on your machine. With memory `"recover"` this pause, 35 times τ_floor, is what makes separate lines independent; with `"fade"` it costs 0.7 % of a net dose (section 5.3) |
| jump to a point exposure | settling time only | teaching rule |
| stage move | distance / 200 µm/s | StageVelocity 200 in every DeScribe header seen (`data/gwl.json`); a `setting` event, or `velocity` on the stage event, changes it |
| interface finder | 3 s | teaching value: no public number |
| z-drive move | distance / 200 µm/s | teaching value: no public number |
| Wait | its seconds | definition |

`job.times` splits the duration: `{ write, jump, off, stage, zdrive, interface, wait }` in
seconds (`off`: moves and rests with power 0, section 4.6).

**Findings** (`job.findings`, each `{ level, line, message, hint, code }` in plain words, with the
first source line it concerns, and `file` and `mainLine` when that is a line of an included file;
`code` is a fixed word for programs, such as `"under"`, `"over"`, `"glass-start"`, `"sunk"`,
`"not-anchored"`, `"laser-off"`; `routine: true` marks a note that needs no attention). The
texts count what `job.segments` holds: the pieces of the paths are "line segments" (a path of n
points has n − 1; a Write line of the script is a "line" on the page), points are "point
exposures", and a job with both has "exposures":

| finding | level | rule |
| --- | --- | --- |
| above the damage limit | error | section 7 |
| below the threshold: "will wash away" | error when every exposure is below it, else warning; with memory `"fade"` or `"keep"` also a warning when the pattern is dense | the line does not harden (the rule above; at 1.00 × the text says "at the threshold, not above it"). The words are "such a line" or "such a point". The hint names the power that would do at this speed and the speed that would do at this power; below the floor power it says that no speed is slow enough, and no number of repeats (section 5.3). With `"recover"` the finding says that separate lines do not add up (the resist forgets the light of a pass within about τ_floor). With `"fade"` and `"keep"` the pattern counts as dense when the net dose of all exposures (each line's max(0, ρ(1 + q) − q) over its cross-section), spread over the volume of the job, exceeds 0.1 (`job.meanNet`): then neighbours may add enough, and the developed view decides; the clause "here other exposures lie within 476 nm" is added only when another exposure really lies within 2 w0 of one of the first forty weak ones. `job.meanDose` (the same for the dose) is still given |
| a thin start inside the glass | note (`glass-start`) | at most a third of the written path (and of the points) lies wholly in the glass, and no z-drive step led them there. Jobs usually start a few hundred nanometres below the interface (`FindInterfaceAt 0.5`) so that the structure is anchored; the layers lost in the glass are normal. When ZOffset or FindInterfaceAt put the start there, the note names the command and the depth |
| part of the job in the glass, beyond a thin start | warning (`part-in-glass`: more than a third; `most-in-glass`: half or more; `all-in-glass`: every exposure) | the amount is the share of the written path (of the points, for points); the title fits the number ("A part of the job is in the glass" below a third); the message gives the path ("94 % of the written path, 22.5 µm of 24.0 µm") when a line was cut at the glass or the two shares differ, else the count, and the depth of the lowest. The **cause** is told as far as the job tells it (`job.glass.cause`): `"z-drive"`: z-drive steps (`applyZDrive`) led at least half of them there, likely the sign of AddZDrivePosition or InvertZAxis; `"setting"`: every one of them lies there only because ZOffset or FindInterfaceAt put the start of the job that deep (the events of `GWL.run` carry `zOffset`, `interfaceAt` and `turned`), said as what the script asks for: "ZOffset 3 puts the start of this job 3.00 µm below the surface of the glass: of the 4.40 µm between its lowest and its highest line, 1.40 µm lie above the surface", with the advice to bring that command closer to 0; `"turned"`: x and z of the job are turned (InvertZAxis does not fit the objective), so its positive z leads into the glass, with the advice to write the other InvertZAxis value if the job counts upwards, and never "use positive z"; `"direction"`: none of these, so negative z values, and only here the guess "the z direction of this job does not fit the objective chosen". z-drive steps into the glass are a warning whatever the share |
| every hardening line is centred in the glass | `sunk`: warning when the cause is `"turned"` or `"z-drive"`, else note | no exposure that hardens is centred at or above the surface: only the tops of the lines reach into the resist ("at most 35 nm"), and only that part hardens. Among lines that stand above the surface a sunk first layer is the usual anchor and gets no finding |

`job.glass` is null when nothing lies in the glass and nothing is sunk, else `{ n, of, share
(exposures wholly in the glass), length, lengthShare (their path), depth, byDrive, bySetting,
setting ("ZOffset 3" or null), settingDepth, turned, cause, kind: "start" | "part" | "most" |
"all" | "sunk" | "none", sunk: { n, length, depth, above, all } | null }`.

| finding | level | rule |
| --- | --- | --- |
| power 0 | note, routine (`laser-off`) | section 4.6: one note for all dark stretches and points, with their number and length |
| lowest hardened line does not touch the substrate | warning | lowest z − height/2 more than 0.5 nm above the glass, judged for each line alone, lines lost in the glass left out (until 2026-12-24: 0.02 µm, which let a line 12 nm above the glass pass here and wash away in `develop()`). The finding names what lifted that line, from what its event carries (`zOffset`, `interfaceAt`, `turned`) and from the z-drive steps before it: "ZOffset 3 puts z = 0 of this job 3.00 µm above the surface of the glass (on this objective, 63× NA 1.4, oil immersion, it moves the job away from the glass)", "The z-drive (AddZDrivePosition) had moved the focus 4.00 µm away from the glass before this line was written". When nothing stays, the verdict names the same cause. The advice follows the cause; "Write the first layer at z = 0" is said only when the z value of the line itself lifts it. The glass can lie at another z of the script: a job for `InvertZAxis 0` on a dip-in objective may count down from `FindInterfaceAt 10`. Without that setting such a line would lie in the glass, so the setting is not blamed, and the advice names the z of the glass ("Write the first layer at z = 10") |
| outside the writing field | warning | galvo: √(x² + y²) > field/2 (63×: 200 µm across, 25×: 400 µm; EPFL CMi in `data/gwl.json`; not a hard limit) |
| outside the piezo range | warning | PiezoScanMode: x or y outside 0 to 300 µm (`data/gwl.json`) |
| higher than the piezo travels | warning | z > 300 µm, unless a z-drive move occurred |
| beyond the working distance | warning | oil immersion only: z > 190 µm |
| barely above the threshold | note | ratio between 1 and 1.12 |
| weak passes at the same place | warning | two or more exposures below the threshold at the same place: segments whose two ends fall in the same cells of w0/4 (w0 of section 2.3, as a length scale; written either way round), or points in the same cell. Each pass gives a window (a line: the centre dose of a long line, for its exposure time τ, where the focus passes the middle; a point: its dose and time), and the rule of section 5.3 runs over them in time order. When the net dose reaches 1 they harden together there. With `"fade"` this needs them to follow each other within a fraction of a second, with `"recover"` within about τ_floor; the finding says within what time they fell and names the memory. With `"fade"`, a window whose light is at or below the floor rate counts as darkness, as in the field. Pieces of one path that follow each other count as one pass. Below the floor power it never fires |
| very long point exposure | note | longer than 10 τ_floor (0.58 ms for IP-Dip): exposing longer changes almost nothing, the power sets the size (section 5.2). This replaces the note "above 50 × threshold" |
| speed more than 10 × away from the reference speed | note | the threshold there comes from the law of section 5.2 with a teaching value in it; the note names it |
| PiezoScanMode faster than 1000 µm/s | note | published piezo jobs use 100 to 450 µm/s (`data/gwl.json`) |
| long print | note above 1 hour, warning above 24 hours | teaching values |

`PrintSim.inspect(job, developed | null)` turns the findings and, when given, the result of
`develop()` into the report a tutor would give: `[{ level: "good" | "note" | "warning" | "error",
title, text, line, code }]`.

**The verdict comes first.** The first item has `code: "verdict"`: "The print stands", "The print
stands in part" (with the share of the hardened polymer that stays: kept ÷ (kept + washed)), "The
print stands, but the fill did not close" (below), "Nothing stays", "Nothing hardens", or, when
that cannot be said, "Too coarse for a verdict", "Not developed yet", "Nothing to print" (said
once: a job that exposes nothing has no second item of that name). Its `facts` are for programs:
`{ verdict: "stands" | "part" | "nothing" | "unknown" | "none", resolved, keptVolume, washedVolume,
washedParts, keptShare, estimate, partsCounted, lineVolume, basis, boxes, fills, sampleAcross,
sampleHeight, sunk, shown, film, fates, dotFates, fateCodes }` (`"none"`: not developed yet).
**The facts say what the verdict says**, whatever it rests on, so that a page, a picture and a
lesson that read them cannot contradict it:

| verdict | fates of the lines that harden | volumes and parts |
| --- | --- | --- |
| "nothing" | 0 for every line and point | `keptVolume` 0, no parts counted |
| "stands" | 1 for every one | `keptVolume`, or null with `lineVolume` |
| "part" | 1 for those that stay (at least one), 0 for the others | `keptVolume` is the volume of the lines that stay, or null with `lineVolume` |
| "unknown" | 2 for every one | `keptVolume` null, `lineVolume` what hardens; the text says that what stays is not judged |

`partsCounted` is always true or false: true only when loose parts were counted in the samples of
the whole job. `sampleAcross` and `sampleHeight` (µm) are the distances of the samples the report
prints; `PrintSim.lengthText(µm)` writes a length as the report does. `fills` lists the hatched
fills of the job (an empty list: there is none; absent: the report did not look): `{ closes: true |
false | null (not looked at), share, joins, attached: true | false | null (whether the fill holds on
the glass), hatch, layer (µm), power, speed, closesAt (the power, or null), lines, line, file?,
mainLine? }`, each with `flags`, a `Uint8Array` that marks its lines in `job.segments` (not
enumerable). Every fill is in the list; the first twelve recipes of a job get a fine box.
`fates` is the fate of every line as the verdict takes it, whatever the verdict rests on: a
`Uint8Array` with one entry for each of `job.segments`: 1 it stays, 0 it does not stay (it washes
away, does not harden, or lies in the glass), 2 not known. `dotFates` is the same for `job.dots`.
"The print stands" leaves no line that hardens at 2, "Nothing stays" and "Nothing hardens" are 0
throughout, and "N % of the written path washes away" marks exactly the segments with that share
of the path 0. So a picture or a table that draws from it shows what the report says. With the
basis `"field"` a line stays when at least a tenth of the places along it lie at a sample of
polymer that stays (or beside one), and a line too weak alone when at least half of it does; a line
thinner than the samples can follow is judged by its own size. `fateCodes` gives the reasons, for each segment and then each point: 0 it does not
harden, 1 it stays, 2 it washes away, 3 it lies in the glass, 4 it hardens and what holds it is
not decided, 5 too weak alone, and not looked at whether neighbours harden it. (The
three are not enumerable, so they are not printed with the facts.) **`basis` says what the verdict
rests on**: `"field"` the developed volume of the whole job; `"boxes"` fine boxes of the dose
field, listed in `boxes` as `{ what: "fill" | "join" | "anchor", at: [x, y, z], joins, line, gap,
size }`; `"lines"` the sizes of the lines alone; `"none"` there is no verdict. A page that shows
what stays elsewhere (a status line, a table of lines) can follow this one item and its basis. Two
special cases of a job in the glass: when every exposure lies wholly in the glass the verdict is
"Nothing hardens: the whole job lies inside the glass", the "Dose" item gives no line sizes, and
samples that harden in the surface plane only (where the light of neighbouring lines adds up) are
a film thinner than the samples lie apart in height: it is not counted as a print (`film`: its
volume; `keptVolume` 0). When every hardening line is centred below the surface and the turned
axes or the z-drive led there, the verdict is "The print stands in part: only the tops of the
lines are written in resist" (`verdict: "part"`, `sunk: true`); when the script asks for it itself
(negative z where InvertZAxis fits, ZOffset) it stays "The print stands", with the sentence on the
tops. Then errors, warnings, "The job" (with what the time is spent on: laser on, jumps, interface
finder, z-drive, stage, waiting), good news, notes, routine notes, and last "About this
simulation": one sentence that points to the section "What this is, and what it leaves out" of the
Print lab page (`href: "#about"`), with one more sentence only when the memory rule is not the
default. "Development" is a warning when more washes away than stays. A dose inside the window but
above what the damage limit allows at the reference speed (a slow, strong line) is a note, "the
model's window", not good news: the damage limit of section 7 is a power and does not see the
time. When the net dose in the volume exceeds what one pass at the damage limit leaves, although
no single pass is over it, a note "Passes on the same place" says that the damage rule looks at
single passes only. (What a climbing line leaves by itself is counted with its factor for the slope,
section 4.5: a single slow upright line is not a second pass.)

**A field that cannot follow the lines gives no verdict of its own** (`f.resolved === false`,
section 8). Then nothing is read from the samples that they cannot carry, and the verdict is
taken from the lines themselves and from fine boxes of the dose field that can follow them
(`linksOf` in `sim.js`; `facts.basis` is `"lines"` or `"boxes"`):

* An exposure that hardens alone and reaches the glass by its own size stays.
* Sure links need no dose field: the pieces of one path that follow each other; two exposures
  whose own cross-sections (width × height, as ellipses) overlap; the lines of a hatched fill
  that is solid or whose layers join in its fine box (below). Such a fill is one part whether or
  not it starts on the glass. Where the layers of a fill do not touch in its fine box, and every
  hardening line of the job belongs to it, its first layer stays and the others have no hold.
* A part that these leave without a hold is looked at where it comes closest to each of its
  neighbours, beside it and above or below it, and to the glass. Further away than 2.5 times the
  sizes of the two lines (`LINK_NEAR`), nothing joins. Closer, a fine box of the dose field there
  decides: the exposures near it are added at their true times, and the two hold on each other when
  hardened samples lead from one line to the other ("join"), or from the lowest line of the part
  down to the surface plane ("anchor"). Between two passes the net dose has a sharp minimum where
  the light of the second one sets in, so the samples lie about four times closer along the gap
  than across it, and a box that comes within 3 % of the threshold is taken again, twice as fine.
* Places with the same gap, the same doses and the same angle are one case. Within a case the time
  between the two passes decides, because the resist forgets (section 5.3): a wide plate, whose
  layers follow each other more slowly, joins less well than a narrow one written with the same
  recipe. The places are put in that order, a box is taken at the first and at the last, and halfway
  between a yes and a no, so a plate of thousands of lines needs a handful of boxes (at most 48 in
  all, `LINK_BOXES`). A gap at least as wide, between lines with at most the same dose, as one that
  did not join is taken not to join either, and the text says so.
* A part stays when a chain of joins leads from it to the glass, however many parts lie between.
* A line too weak alone hardens only where the net doses of others reach it. Light at or below the
  floor rate leaves nothing, so every pass has a last distance at which it still leaves a net dose.
  A weak line with no other pass within such reach stays liquid, in a job of any size. Where the
  reaches meet, fine boxes at three places of it (`weakOf`; equal surroundings are looked at once)
  say whether it hardens, and if it does, it needs a hold like any other line.
* The verdict text names what it rests on once: "Estimated from the size of each line and from
  2 fine boxes of the dose field, at (0.0, 0.0, 1.6) and (0.0, -7.5, 0.2) µm". For a job whose axes
  are turned (`InvertZAxis` does not fit the objective) x is the one of the job, and the text adds
  "(x and y as the job counts them, and the height above the glass)". A part without a
  hold is named with its share of the written path, its first source line, and the reason:
  "where it comes closest to what stays, the hardened lines do not join in a fine box of the dose
  field (they lie 1.00 µm apart there, centre to centre; each is 198 nm wide and 557 nm tall)",
  or "under its lowest line the hardened polymer does not reach the glass ...", or "nothing lies
  within 2.5 times its own size of it".
* A job too large for this look (more than 60 000 hardening exposures, or more than about 1.5
  million steps of one and a half line widths along its path) still gets its
  verdict where a few places decide: when no line reaches the glass by its own size, fine boxes
  under at most three of the lowest lines say whether the doses of neighbours reach it there
  (`groundOf`); if they do not, "Nothing stays", at any size, and a solid fill that starts a little
  above the glass and reaches it there stays.
* "Too coarse for a verdict" is left for what really is not decided: what the boxes leave open, and
  a job too large for this look that reaches the glass. The text then says which, and that a part of
  the job on its own gets a verdict.
* Volumes are estimates and are called so. What hardens comes from the samples ("An estimate from
  samples 70 nm apart: about ...") when at least one sample lies across a line, there is no fill, and
  the samples do not count more than a quarter above the lines themselves; otherwise line by line
  (cross-section × length above the glass; the lines of a fill with the share that hardens in its
  box). How much of it stays is never read from such samples, which run lines together that do not
  touch: it is divided by the lines that stay and those that do not.
* There is no item on loose parts, and no warning or error that rests on a count of them. A note
  "Coarse 3D view" gives the distance of the samples and what they would have to be.

Measured in node on one core of a shared machine (2026-12-24): the whole report, with this look at
the lines and its boxes, took 30 to 250 ms for sixteen jobs of 300 to 20 000 lines; a block 15 ×
15 × 3 µm whose first layer ends 3 nm above the glass gets "Nothing stays" from one box at the
glass, as the same block of 10 µm does from a field that follows its lines. A hatched fill that
did not close costs more, because its box is filled again for the three powers from which it
closes: 0.3 s for a plate of 20 × 20 µm in twelve layers, 0.9 s for a block of 60 × 60 µm.

**Two cases in which a field that follows its lines is not enough.** The neck between two layers
that only just touch is much narrower than a line: where no sample lies in it, the layers above
seem to float. So where such a field lets something wash away (up to 20 000 exposures), the lines
are asked as well, and when they hold, the verdict comes from them. And weak lines in a job with
much empty space do not count when the samples are judged (section 8); where they harden together
all the same, the verdict comes from the lines too. In both cases `facts.resolved` is false although
`f.resolved` is true, and the note "Coarse 3D view" says why.

How often this leaves a job open: of 480 square plates (3 to 60 µm wide, hatched 0.2 to 0.5 µm, layers
0.2 to 0.7 µm apart, 35 to 80 % at 10 000 µm/s, 63×, 4 to 6 layers) none is "Too coarse for a verdict"
(2026-12-25). The largest ones still are: 200 × 200 µm in eight layers hatched 0.5 µm is 640 mm of path, more
than the look at the lines takes.

**Every count of the report is a count of the job.** `inspect()` visits every segment and every
point (until 2026-12-24 it looked at every n-th of a job above 20 000 segments and printed the
counts of that sample as the job's, so that a job whose even and odd lines differ could be judged
from half of it).

**Fills.** A fill is a dense hatch written with one power and one speed: runs of at least five
neighbouring parallel lines (`FILL_RUN`) at most 1.5 w0 apart (0.36 µm at the 63×), which is where
lines are meant to merge; a grating, a row of single lines, or the two or three lines side by side
that make a rod of a woodpile are not one. Whether a fill closes is not read from the samples of
the whole volume, which beat with the hatch (samples 0.1 µm apart across lines 0.2 µm apart hit
the lines or the gaps between them, and give hundreds of "loose parts" or twice the volume). Two
ways out were considered: averaging sub-samples inside every coarse cell, and a fine box. The fine
box was chosen: sub-samples would cost a multiple of a field that is already at its budget, for
every cell of the job, while the question "does this hatch close" has one answer per fill and can
be asked where it is cheap. `inspect()` puts a box of two hatch distances by one layer distance in
the middle of the fill (17 × 17 × 25 samples; a thin slab along lines that follow x or y), adds
the exposures near it with their true times, and reads the share of its volume that hardens (from
the net dose between the samples, so that a contour that falls between two of them counts with its
place) and whether the hardened samples join one layer to the next. The box stands inside the
fill, between lines that have further lines of the fill on both sides: at the rim, or at the rim
of a hole, half of the neighbours are missing, and what closes there is not what closes the fill.
A hatch line may come in pieces: where a hole interrupts it, or where the laser is off for a part
of it, the pieces on one line count as one line. The layer distance of the box is the distance up
to the next layer of the fill whose lines pass over the place of the box, not the median of all
heights of the job (a layer hatched elsewhere, or the space a woodpile leaves open on purpose, is
no layer of that place). Closed means: the lowest sample reaches the threshold, or 97 % of the box
hardens. For an open fill the same box is filled again with the powers scaled up, and the power
from which it closes is found by bisection (below the damage limit), by the same measure. The
report then says "The fill did not close: ... In this model a fill hatched 200 nm by 300 nm closes
from about 41 % at 10000 µm/s with lines as long as these; here it is written at 36 %", names the
rules that ask for so much (below), and says that this power comes from the teaching values of the
model, not from a machine. When the layers join, the fill starts on the glass and nothing else is
lost, the job stands although it is no solid. The verdict is then "The print stands", with the
share that hardens, or, when that is less than half, "The print stands, but the fill did not
close" (a warning; `facts.verdict` is `"stands"` in both). A fill that hardens through nearly
everywhere but not in the seams is a note ("Soft seams in the fill"). When the threads of an open
fill are thinner than two samples, the field counts as unresolved for the report (above). A job
written with several recipes (a dose test) is looked at recipe by recipe; the fill that hardens
least without closing is named with its power and its source line, and what washes away of it is
given as a volume, not counted in parts.

*Which rule keeps a fill open.* The power from which a fill closes lies well above the threshold
of a single line, and that follows from two rules of section 5.3, not from the threshold. Take a
plate hatched 0.25 µm by 0.5 µm in IP-Dip at 45 % and 10 000 µm/s, lines 20 µm long, so 6.0 ms
from one line to the next and 495 ms from a line to the one above it. ρ = (45/35)² = 1.653 and
q = 0.360, so a line leaves n = L̃ (ρ (1 + q) − q / P) beside it (L̃ and P at that place, section
4.3), and a pause multiplies by e^(−g / 300 ms):

| place | one line leaves | the net dose, with fading | nothing forgotten | all light adds up |
| --- | --- | --- | --- | --- |
| halfway between two lines, in the plane | 0.354 | 0.70 | 0.71 | 1.50 |
| on a line, halfway to the layer above | 0.909 | 1.08 | 1.82 | 2.15 |
| halfway between the lines and between the layers | 0.057 | 0.14 | 0.23 | 1.46 |

The floor takes its part away from every pass: the weak light halfway between lines and layers
(1.46 times the threshold dose if it only added up) leaves 0.23, and the fading nearly halves that. The
fill closes at about 59 % (97 % of its volume; every point from 62 %); if nothing were forgotten,
at about 54 %; if all light simply added up, at about 37 %. Hatched 0.2 µm by 0.3 µm (lines 20 µm
long, layers 0.31 s apart) the three numbers are 41 %, 38 % and 24 %. `inspect()` finds the last
two by filling the box with memory `"keep"` and with a plain sum of the doses, and the finding
names the rules with them (`closeKeep`, `closeSum` of the fill).

A job with more than one fill also gets the
item "The fills of this job" (`code: "fills"`, `fills: [{ power, speed, a, b, share, closed,
joins, closeAt, lines, line }]`): each fill with what its box found ("at 35 % 51 % of the volume
hardens, the layers hold together; ... at 40 % solid"). The box spans a whole layer distance, so
it also sees liquid channels between the lines of a layer that a level cut at one height can
miss. In the same way loose lines thinner than two
samples are named with their volume and not counted (`uncounted: true` on the item, and
`partsCounted: false` in the facts of the verdict): the samples break them into pieces.

It also says what is good (all doses inside the window, with the size of a
line; the structure stands on the substrate), counts loose parts and traces them to the source
lines that wrote them (the exposures whose middle lies in a washed cell), names damaged polymer,
and, for lines too weak alone that lie in hardened polymer, says why: with `"fade"` and `"keep"`
their neighbours added the missing net dose ("Proximity effect", with the memory time for
`"fade"`); with `"recover"` other exposures hardened the polymer there, or passes followed each
other within about τ_floor ("Weak lines in
hardened polymer"). The same for point exposures ("Weak exposures that add up").

## 11. Presets, and where their numbers come from

Every preset carries a `sources` object with one note per number. "Teaching value" means: chosen
for this simulation, not measured.

**Objectives** (`PrintSim.objectives`):

| key | NA | immersion | n | field | working distance | origin |
| --- | --- | --- | --- | --- | --- | --- |
| `63x` | 1.4 | oil | 1.52 | 200 µm | 190 µm | NA, field and 190 µm: `data/gwl.json` (EPFL CMi; Bunea et al., Micro 1, 164 (2021)) and course module 10; n: the course's reference |
| `63x-dill` | 1.4 | dip-in | 1.52 | 200 µm | 360 µm | 360 µm: `data/facts.json` (Schulz et al., arXiv:2510.21444, the working distance of their objective); that it is the distance from lens to focus in dip-in use is the course's reading |
| `25x` | 0.8 | dip-in | 1.48 | 400 µm | 380 µm | NA and field: `data/gwl.json`; 380 µm and 1.48: not read at the source |

`objective.n` is the index of the immersion medium (for dip-in: of the resist the objective is
usually used with); the focus itself is computed with the index of the resist chosen (section 3).
The working distance limits the height of a print in oil immersion only. In dip-in writing other
limits remain: the travel of the stage (the piezo moves 300 µm in z, `data/gwl.json`; beyond that the
microscope z-drive and stitching), the supply of resist and the mechanical clearance.

Where the four numbers stand that the first version took from a web search summary:

| number | status |
| --- | --- |
| 360 µm, working distance of the 63× | in `data/facts.json`: Schulz et al., arXiv:2510.21444, section 2.4, "which in our case is 360 µm (Plan-Apochromat 63×/1.4 Oil DIC, Zeiss)". The quote does not say whether it is meant for dip-in or for immersion use (the paper uses both); the preset takes it as the distance in dip-in writing, which is our reading |
| 1.52, index of IP-Dip | in `data/facts.json`: "IP-DIP by Nanoscribe GmbH, n = 1.52" (Sci. Rep. 5, 13129 (2015)) and "(IP-DIP, Nanoscribe GmbH) (n = 1.52)" (Phys. Rev. Lett. 125, 253902 (2020)). Neither quote names the wavelength |
| 380 µm, working distance of the 25× | **not read at the source.** From a web search summary of the EPFL CMi equipment page on 17 December 2026; not in `data/gwl.json`, not in `data/facts.json` |
| 1.48, index of IP-S | **not read at the source.** From the same search summary (EPFL CMi, Utah Nanofab); not in `data/gwl.json`, not in `data/facts.json` |

The `sources` notes of the presets say the same. The pages named by the search:
`https://www.epfl.ch/research/facilities/cmi/equipment/photolithography/nanoscribe-photonic-professional-gt/`
and `https://www.nanofab.utah.edu/wp-content/uploads/2022/11/Objective-Table.pdf`. Someone
should read them before the two unread numbers are quoted anywhere else. The 190 µm of the oil
objective is also in `data/facts.json` ("NA = 1.4; WD = 190 µm; Zeiss", Adv. Mater. Technol.
2022, 10.1002/admt.202200801).

No 10× and no 20× air objective: the scaling rule of section 3 is poor at low NA, and focusing
from air into the resist adds an aberration the model does not have.

**Resists** (`PrintSim.resists`); percent of 50 mW:

| key | n | own objective | threshold | at speed | floor | damage | shrink | starting recipe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ip-dip` | 1.52 | `63x` | 35 % | 10 000 µm/s | 18 % | 85 % | 0.07 | 40 % at 10 000 µm/s, slicing 0.3, hatching 0.2 µm |
| `ip-s` | 1.48 | `25x` | 50 % | 50 000 µm/s | 26 % | 120 % | 0.07 | 70 % at 50 000 µm/s, slicing 1, hatching 0.5 µm |

* The starting recipes and their speeds are the EPFL CMi and Cornell CNF values in
  `data/gwl.json`.
* IP-Dip threshold 35 % and damage 85 %: **teaching values**, the two marks of the gauge in
  course module 4, placed at the speed of the recipe. They are compatible with the jobs in
  `data/gwl.json` (solid 35 to 40 % at 10 000 µm/s; published sets up to 75 % at 10 000 to
  20 000 µm/s) but are not measured thresholds.
* IP-S threshold 50 %: **teaching value**, chosen so that the recipe gives a line with twice the
  threshold dose. Damage 120 %: **teaching value**, above 100 % because a published job prints
  IP-S at 100 % and 60 000 µm/s (`data/gwl.json`).
* The floor powers: **teaching values** bounded by real jobs (section 5.2). With memory
  `"recover"` they also set how fast the resist forgets (τ_floor, section 5.3).
* The memory time `memoryMs`, 300 ms for both resists: **a teaching value, chosen** inside the
  "several hundreds of milliseconds" over which Waller and von Freymann (2016, `data/facts.json`)
  saw the widening of a line by its neighbour decay, in other resists (section 5.3).
* The damage limit does not depend on the speed (`damageExponent` 0): a teaching rule (section 7).
* The shrinkage: a teaching value (section 9).

**Machine** (`PrintSim.machine`): reference power 50 mW at 100 % (Photonic Professional GT,
`data/gwl.json`: confirmed by three sources), wavelength 0.78 µm, piezo range 300 µm, and the
times of section 10.

## 12. What the model leaves out

In one place, most important first:

1. **Diffusion, and a measured memory.** The inflow of inhibitor is in the model only at one
   point: at the constant floor rate while light falls there, and as a fading with one chosen
   memory time (300 ms) between exposures (sections 5.2 and 5.3). No diffusion of inhibitor or
   radicals from one place to another, so no widening of a line by a neighbour beyond the reach of
   its light (Waller and von Freymann 2016 measured several micrometres), no rise of that widening
   within a few milliseconds, and no memory time measured in IP-Dip or IP-S.
   The rate of light at a point is taken as a rectangular window at its highest value, not
   followed as it rises and falls while the focus passes (section 5.3). No reaction kinetics
   (radicals, their lifetime, oxygen as a species): the net dose stands for all of that.
2. **The real focus.** A scalar Debye focus of an aplanatic lens with a uniformly lit pupil
   (section 2): no polarisation (at high NA a real focus is wider in the direction of the
   polarisation; how much is not computed here), no aberrations from index mismatch, from depth or away from the axis of the field,
   no real filling of the pupil by the laser beam. Beyond the computed tables (63×: 2.1 µm to the
   side, 3.2 µm along the axis) the focus is taken as zero.
3. **The real law of reciprocity failure** (Yang et al. 2019 report three regimes; the model has
   a two-regime law with a teaching value for the floor): thresholds at speeds far from the
   reference speed are of the right order, not measured values (section 5.2).
4. **Resist chemistry.** The threshold is sharp and the same everywhere; the degree of
   cross-linking, which in reality rises smoothly with the dose and decides stiffness, shrinkage
   and what survives the developer, does not exist here. Polymer that already hardened does not
   change the light that comes later.
5. **Heat.** None. (In normal writing the focus warms the resist by a few kelvin only: Mueller et
   al. 2013, course module 11. Damage is a rule, section 7.)
6. **The machine.** Galvo acceleration and its effect on the dose at the ends of a line, the
   weaker and blurred focus towards the edge of the field, stitching errors, the accuracy of the
   interface finder, laser noise.
7. **Development and drying.** Connectivity only: no partial dissolution, no capillary collapse,
   no real shrinkage (section 9).
8. **Numerics.** The tables of the focus and their extent (section 2.2), the cut-off (section 8),
   a grid of point samples, the error-function ends of level pieces (section 4.4), the staircase
   for climbing lines (section 4.5).

## 13. Numbers the model gives

Reference objective, IP-Dip, level lines at 10 000 µm/s (window 35 % to 85 %). The ratios are
those of version 1.1, because the threshold is set at this speed with this objective (section
5.1); the sizes are the contours of the net dose and of the dose in the diffraction focus
(version 1.1, Gaussian beam, in brackets):

| LaserPower | ratio | centre net dose (section 5.3) | line width × height (net) | contour of the dose |
| --- | --- | --- | --- | --- |
| 40 % | 1.31 | 1.42 | 122 nm × 344 nm | 122 × 345 (1.1: 123 × 367) |
| 50 % | 2.04 | 2.42 | 198 nm × 557 nm | 197 × 559 (201 × 649) |
| 60 % | 2.94 | 3.64 | 241 nm × 680 nm | 240 × 684 (247 × 853) |
| 80 % | 5.22 | 6.74 | 295 nm × 834 nm | 294 × 840 (306 × 1180) |

The threshold power of a level line against the speed (IP-Dip, 63×), unchanged since version 1.1;
the damage limit is 85 % in every row:

| ScanSpeed | threshold | threshold with P² / v alone | damage limit of version 1.0 |
| --- | --- | --- | --- |
| 100 µm/s | 18.3 % (9.1 mW) | 3.5 % (1.75 mW) | 54 % |
| 1 000 µm/s | 20.3 % | 11.1 % | 68 % |
| 3 000 µm/s | 24.4 % | 19.2 % | 75 % |
| 10 000 µm/s | 35 % | 35 % | 85 % |
| 20 000 µm/s | 46.1 % | 49.5 % | 91 % |
| 40 000 µm/s | 62.7 % | 70 % | 98 % |
| 100 000 µm/s | 96.6 % | 111 % | 107 % |

The window closes at 77 mm/s. A vertical line at 10 000 µm/s hardens from 25.6 % (1.1: 25.0 %):
the diffraction focus is shorter, so a vertical line overlaps itself less (section 4.5).

A block of 4 × 4 × 3 µm with the starting recipe (40 %, hatching 0.2 µm, slicing 0.3 µm, 21 lines
of 4 µm in each of 11 layers), judged on the summed dose (the rule of version 1.1; with the net
dose of 1.2, below the table):

| | Gaussian beam, P² / v (1.0) | version 1.1 | diffraction focus (1.2) |
| --- | --- | --- | --- |
| dose in the middle (default cut-off) | 5.1 times the threshold | 4.6 times the threshold | 2.94 times the threshold |
| the same with `cut: 0.0001` | 5.16 | 4.75 | 3.17 |
| lowest dose in a unit cell in the middle | – | 4.38 | 2.62 |
| top surface above the last layer | 0.57 µm | 0.47 µm | 0.25 µm |
| sides outside the last line | 0.19 µm | 0.17 µm | 0.12 µm |
| the middle hardens from | 17.7 % | 18.8 % | 24.0 % |
| the block stands on the substrate from | – | 24 % | 28 % |

(A single line reaches 0.17 µm up and 0.06 µm sideways. Version 1.1's text gave 18.5 % for the
middle; recomputed with the 1.1 code it is 18.8 %. "Stands" means that `develop()` keeps it: the
bottom layer is written at z = 0, half in the glass, and below 28 % the lowest layers do not join
to it.) The block now collects about two thirds of the dose it did, because the diffraction focus
carries much less light to the layers above and below (section 6). At 24 % every single line is
far below the threshold.

With the net dose of version 1.2 (section 5.3), the same block at 40 %: the value on a line in the
middle is 1.80 with memory `"fade"` (a line and the line above it are written 67 ms apart, so 80 %
of the line below is left), 1.42 with `"recover"`
(the centre of one line) and 2.23 with `"keep"`; the lowest value in a unit cell in the middle is
0.99, 0.35 and 1.09; the middle hardens through from 40.2 %, 55.6 % and 39.5 %. The top surface
lies 0.17 µm above the last layer (that of a single line) with every memory; the sides 0.07 µm
(`"fade"`), 0.06 µm (`"recover"`) and 0.08 µm (`"keep"`) outside the last line.

The published woodpile of `data/gwl.json` (12 layers of rods 11 µm long, 0.6 µm apart, layers
0.212 µm apart, alternately along x and y, every second pair shifted by 0.3 µm; written at
10 000 µm/s), developed on a 61 × 61 × 61 grid over its middle:

| LaserPower | 1.2, memory `"fade"` | 1.2, `"recover"` | 1.2, `"keep"` | diffraction focus, summed dose | version 1.1 |
| --- | --- | --- | --- | --- | --- |
| 31 % | loose fragments, 1 % | nothing | loose fragments | an open lattice that stands, 20 % of the lattice volume hardened | (28 %: 41 %) |
| 35 % | loose fragments, 10 % | nothing (a single rod is just at its threshold) | loose fragments | open, 44 % | solid, 100 % |
| 37 % | an open lattice that stands, 19 % | fragments, 9 %, most of them loose | an open lattice that stands, 23 % | | |
| 40 % | open, 33 % | an open lattice that stands, 26 % | open, 36 % | open, 73 % | solid |
| 47 % | open, 56 % | open, 50 % | open, 60 % | solid (98 % and more) from about 47 % | solid from 33 % |
| 60 % | open, 84 % | open, 77 % | open, 90 % | solid | solid |

(Hardened share of the lattice volume between 0.3 and 2.0 µm above the glass.) With the net dose
the lattice stands from about 37 % (`"fade"` and `"keep"`) or 40 % (`"recover"`) and stays open up
to 60 %, the highest power computed: the rods harden mostly on their own light (they are 0.6 µm
apart, and at 40 % the net dose of one rod is zero 0.15 µm to its side, section 5.3; where rods
cross, the layers add), and with `"recover"` a rod
gets nothing from its neighbours. The window of a dense 3D lattice in this model depends on the teaching values
of section 5.2 and on the memory of section 5.3.

## 14. The API

    PrintSim.optics({ na, n, wavelength }) -> { focusModel: "debye", halfAngle, na, n, wavelength, clamped,
        k, lEff, aEff, fwhm { intensity { lateral, axial }, squared { lateral, axial } },
        pointProfile(r, z), lineProfile(y, z), pointAxis, pointVolume, tableExtent { r, z },
        voxel(ratio) -> { width, length } | null,  lineSize(ratio, q) -> { width, height } | null,
        voxelDoseAt(ratio, r, z), lineDoseAt(ratio, y, z), mergeSpacing(ratio),
        + pointEnvelope(r, z), lineNetAt(ratio, q, y, z), voxelNetAt(ratio, q, r, z)   (section 5.3; lineSize with
          q > 0 is the contour of the net dose, with q = 0 or none that of the dose),
        axisReach(level, point), planeReach(level, z, point),
        gauss: { focusModel: "gauss", w0, zR, voxel, lineSize, voxelDoseAt, lineDoseAt, mergeSpacing,
                 spread, reach, farFactor, farStart, farWidth, axialLine, axialPoint, na, n, wavelength,
                 clamped, halfAngle }  (section 2.3),
        w0, zR, spread, reach, farFactor, farStart, farWidth, axialLine, axialPoint   (deprecated aliases of gauss.*) }
    PrintSim.objectives, PrintSim.resists, PrintSim.machine      the presets of section 11
    PrintSim.model({ objective, resist, referencePowerMw, memory, memoryMs, thresholdPercent, damagePercent }) -> { optics, objective, resist,
        + thresholdPercent, damagePercent, calibrated, calibration (section 5.4),
        lineRatio(percent, speed, slopeDeg), dotRatio(percent, ms),
        window(speed, slopeDeg) -> { threshold, damage }   in percent of the reference power,
        dotWindow(ms) -> { threshold, damage },  lineSize(percent, speed, slopeDeg) (the net contour), thresholdDose, ...,
        + memory ("fade", the default | "recover" | "keep"), memoryTime (s; 0.3 from resist.memoryMs),
          memoryAfter(x, gap) (what is left of a net dose x after a pause), lineQ(speed, slopeDeg) (τ / τ_floor),
          lineNet(percent, speed, slopeDeg) (centre net dose of one line), mergeSpacing(percent, speed, gap) (section 6),
        + ratioAt(mW, tau), thresholdMw(tau), floorMw, floorPercent, floorTime (s), burnDose, floorRate, intensityK;
          lineK and dotK are now the constants of short exposures (ratio = lineK P² / v only without the floor) }
    PrintSim.plan(events, { objective, resist, referencePowerMw, machine, applyZDrive, memory, thresholdPercent, damagePercent, whole }) -> job
        job = { segments, dots, timeline, duration, length, bounds, findings }                (the contract)
              + writeTime, counts { ok, under, over }, ratios { min, max }, meanDose, meanNet, memory, memoryTime, lowest,
                fieldBox (a box for field(): the bounds with a margin, starting at the substrate),
                objective, resist (keys), optics { w0, zR, halfAngle, na, n, focusModel, fwhm, lEff }, model
              + times { write, jump, off, stage, zdrive, interface, wait }, off { n, points, length, time } (power 0, section 4.6),
                glass { n, of, share, length, lengthShare, depth, byDrive, bySetting, setting, settingDepth, turned, cause,
                kind, sunk } | null (section 10); segments and dots carry glass (true | false), sunk and above, and file
                and mainLine when they come from an included file;
                findings carry code (and routine, file, mainLine); timeline entries of dark stretches carry off: true
              + whole: the count of a job larger than the interpreter keeps (GWL.run's result.whole), or null
              + turnedX: null when the axes of the job fit the objective; else the x of the job is turnedX - x of the sample
                (0 in GalvoScanMode, 300 in PiezoScanMode)
    PrintSim.field(job, { box, cells } | { box, maxCells }) -> f        box defaults to job.fieldBox, maxCells to 864 000
        options: cut (0.01), substrateZ (0 | null), zStretch (1.5), maxSide (160), memory ("fade" | "recover" | "keep";
          that of the job)
        f.data, f.dims, f.box, f.cell, f.addUntil(t, budgetMs) -> { done, changed }, f.reset()
        + f.time, f.over (Uint8Array | null), f.sample(x, y, z), f.indexAt(x, y, z), f.resolved, f.finestLine, f.cut, f.firstLayer,
          f.memory, f.memoryTime
        + f.finest, f.hardest, f.across, f.finestHeight (section 8: what the samples are compared with)
    PrintSim.develop(f, { substrateZ, threshold, analytic }) -> { kept, washed, stats: { keptVolume, washedVolume, washedParts, overVolume },
        reachesSubstrate, substrateZ, threshold, field, + seeded (section 9) }
    PrintSim.inspect(job, developed | null) -> [{ level, title, text, line, code }]       the first item is the verdict
        (code "verdict", with facts: verdict, basis "field" | "boxes" | "lines" | "none", fates, fills, boxes, sunk, shown, ...);
        items may carry routine, estimate, uncounted, href, file, mainLine, fills, shown (section 10)
    PrintSim.shrunkBox(box, fraction, substrateZ) -> box
    PrintSim.lengthText(µm) -> "497 nm"                 a length as the report writes it
    PrintSim.volumeText(µm³, about) -> "37.3 µm³"       a volume as the report writes it (about: two figures, as after the word "about")
    PrintSim.disclaimer, PrintSim.reference, PrintSim.calibrationMw, PrintSim.version

Version 1.1 changed no name, argument or shape of version 1.0; the lines marked `+` are new
fields. Version 1.2 keeps every name of 1.1: `voxel`, `lineSize`, `voxelDoseAt`, `lineDoseAt` and
`mergeSpacing` of `optics()` now describe the diffraction focus, the Gaussian beam of 1.1 moved to
`optics().gauss`, and `w0`, `zR` and the other names of the Gaussian beam stay on `optics()` as
deprecated aliases (to be removed when no page uses them). `job.optics.w0` and `zR` are the
Gaussian beam's lengths too. With the net dose of section 5.3, `f.data` holds the highest net dose
instead of the summed ratio, `model().lineSize` gives the contour of the net dose, and
`optics().lineSize(ratio)` without q stays the contour of the dose. `segment.ratio` and
`dot.ratio` are unchanged. A resist object without `floorPercent` has no floor (pure dose =
P² · t). With memory `"fade"` (the default since 2026-12-18) the presets carry `memoryMs` (300,
with a source); a resist object without it keeps its net dose for ever under `"fade"`, as with
`"keep"`. Pages that read `model().floorTime` as the time in which the resist forgets describe
`"recover"`; under `"fade"` that time is `model().memoryTime`.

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

`node tools/lab/test-sim.js` runs 47 groups with node's `assert` and prints one line each. The
groups added on 2026-12-24 hold the rules of sections 4.6, 5.4, 8, 9 and 10: power 0,
exposures in the glass, the calibration options, the grid and what it can follow, the seeds of
`develop()`, the verdict and the order of the report, fills; then the one rule for "hardens", a
line cut where it enters the glass, lines centred in the glass, the cause of exposures in the
glass, lines of included files, counts of every segment (a job above 40 000 segments whose even
and odd lines differ), a fill as a run of five lines, the verdict from the lines and from fine
boxes, the list of fills, the numbers of a job larger than the interpreter keeps, the fate of
every line (`facts.fates`), a hatched plate with a hole (its weakest place against a sum by hand
with the quadrature of the test file), jobs of 4000, 9999 and 60 500 lines that end above the glass,
what lifted a job off the glass, and a calibration in the powers of the objective of the job. Three
groups added on 2026-12-25 hold the table of section 10 (the facts say what the verdict says) on
two dozen jobs, ordinary plates against the net dose in the neck between their layers, read from
samples 4 nm apart, and contours, weak lines and lifted jobs. The groups before them:
module 3's Gaussian voxel numbers to the last digit (`optics().gauss`, with its formulas exact up
to 25 × (voxel) and 11.2 × (line) the threshold); the diffraction focus against an independent
quadrature written out in the test file (centre field, lEff, aEff, 17 sample points of P and L̃,
FWHM, the sizes of section 2.4 to 1 nm, module 2's axis values, the table cache and its build
time); other objectives and the sources of the presets; the line profile against the plain time
sum; the far field of `gauss` and the hatched block; P² / v for short exposures; reciprocity
failure (the threshold power over four decades of speed, and the real values of section 5.2
inside their windows); the dose field against the time sum for short, slanted, climbing and
vertical lines, corners, curves and points (with a resist without a floor, where the net dose is
the dose); adding of doses and of net doses, and the merge spacing of two lines with either
memory; the diffraction focus in the model (the calibration kept, the recipe line, two hatched
layers 0.7 and 1 µm apart, with either memory, the reach of a line); the net dose (section 5.3:
one exposure as before, the field against an independent net-dose reference for a level line, a
line climbing at 30°, a vertical line and a point, the same field however a pass is cut or
played, the corner, one exposure the same with every memory, the memories, the pair of recipe
lines 3.6 ms and 1 s apart against the closed form of `"fade"`, the hatched block, the source of the
memory time); the larger hatched blocks; the cone of course module 9 with the recipe (its own GWL script, taken from the
page); development; the layout of the field;
incremental adding; the timeline; the writing window and every finding; the report; a point
exposure played in time and weak passes at one place (the pause table of section 5.3 for
`"fade"` against e^(−g / 300 ms) and for `"recover"`, 15 % in one, two or twenty pieces with every
memory, plan's peak against the field's, a path there and back); the timings against stated
baselines; the damaged cells of a slow
over-exposed line (the contour of its net dose); the remembered size of a line (equal copies, and
plan() of a curved 4000-segment helix in milliseconds).

What changed in the tests with version 1.2: the Gaussian reference of 1.1 stays for module 3 and
`gauss`; a direct quadrature of the Debye integral is new (group 2), and so are the group on the
diffraction focus in the model (group 10) and the group on the net dose (group 11). Expected
numbers that changed with the physics, each derived again in the test file: vertical against
level 2.737 (3.018), the dot of 60 % for 20 µs 2.859 (2.825), the recipe line 121.7 × 344.9 nm
for its dose (123.0 × 367.3) and 122.4 × 343.7 nm for its net dose, the merge spacing at 1.5 × the
threshold 242.2 nm (249.5), the middle of the block 2.94 (4.6), the marker voxel 111 × 303 nm
(109 × 277), the factor between the objectives for floor and damage 3.013 (3.06), the reach of a
recipe line 0.82 µm (1.16). With the net dose: the checks that compare the field with a sum of
doses use a resist without a floor; weak lines close together are an error with memory
`"recover"` and harden with `"keep"` and `"fade"`; a point exposure played part way gives 3.504 for any
programmed end (the test of the 1.1 correction is gone); the hardened part of a path there and
back lies 0.1 to 0.2 µm before its turning point. In the timings test the woodpile's rods now run
from −5.5 to 5.8 µm (before: to 5.5 µm): with the shorter diffraction focus the outermost shifted
rods, which hung 0.2 µm beyond the rods below them, no longer joined (the plain time sum agrees)
and the job fell apart into loose pieces; the timings are for a structure that stands.

With memory `"fade"` as the default (2026-12-18) the tests that expect the numbers of `"recover"`
ask for it by name; the default-memory checks expect those of `"fade"`.

**Timings.** The timings group checks each time against a baseline written in the test file: the
fastest run must stay below three times the baseline, so a slowdown of 3× fails (on a
slower machine set `PRINTSIM_TIMING_SCALE`). Three runs, and more (up to 60, or 3 s) while none is
within the limit: other work on the machine slows single runs, a real slowdown slows every run. The baselines, measured on the build machine (node 22)
on 2026-12-18 with memory `"fade"`, with version 1.1 on the same jobs in brackets:

| what | baseline |
| --- | --- |
| `plan()` for 200 000 segments | 125 ms |
| a 120 × 120 × 60 field of a woodpile with 2.15 mm of straight path | 100 ms (68 ms) |
| the same in slices of 8 ms | longest slice 8.2 ms |
| `develop()` on that field | 10 ms |
| 36 vertical posts 4 µm tall, 70 × 70 × 50 | 66 ms (28 ms; 74 ms before the rows of the focus were remembered) |
| a steep helix (radius 0.5 µm, pitch 3 µm, 4 turns), 40 × 40 × 120 | 37 ms (11 ms) |
| `plan()` of a steep helix of 4000 segments | 5 ms (220 ms before the sizes of lines were remembered) |
| a gentle helix (radius 3 µm, 0.5 µm a turn, 6 turns), 100 × 100 × 50 (not in the test) | 160 ms (60 ms) |
| building the tables for one half angle (section 2.2) | 0.01 to 0.03 s, once |

What made it faster after the code review of 1.2: `field()` remembers the rows of the focus at one
height and level (1024 slots found by a hash of the exact key, so no number changes; the 36 posts
ask 40 000 times for 1 110 different rows), and a step of a climbing line no longer fills rows it
does not read; `optics().lineSize(ratio, q)` finds the envelope of the focus on its axis without
filling a whole row (0.014 ms a size instead of 0.056 ms; the same numbers to the last digit), and
it remembers sizes by (ratio, q). With memory `"fade"` the field costs about the same as with
`"recover"` (within about 5 % on the jobs of the timing test; an exponential per window that
follows a pause).

Long steep lines were the slowest jobs of the page: their footprint is mostly dark. With memory
`"fade"`, a sample where the step itself and the highest rate of the whole line both lie at or below
the floor rate is now passed over before its light is worked out. The curve of lesson `wg-bend` with
its angle in degrees (5 mm of zigzag) takes 2.6 s instead of 4.0 s. No number changes: the fields of
all lessons, practice pieces and structures were compared bit by bit, whole and in slices, with all
three memories.

The net dose costs most where a job is made of short climbing pieces: each sample needs the
highest rate of each piece (two look-ups in the tables, section 5.3) and keeps a time and the
exposure that touched it last; the steep and vertical jobs still take about 2 to 3.6 times as
long as in version 1.1 (one run on the build machine: 36 posts 2.2 times, the steep helix 3.6
times; the baselines above give 2.4 and 3.4), the woodpile about 1.4 to 1.5 times. The gentle curve is slower than in 1.1 also because pieces
of 0.3 µm are now written as rows of exposures at rest (section 4.5). Curves cost about 0.1 ms per
micrometre of path at this resolution, more than straight level lines: every short piece adds to
all cells within reach of its ends, and a climbing line is a row of single exposures. A page
should therefore always call `addUntil` with a budget.
