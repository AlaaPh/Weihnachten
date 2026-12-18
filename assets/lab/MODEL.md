# PrintSim: the physical model of the print lab

`assets/lab/sim.js` turns a list of exposures (the events of the GWL interpreter,
`assets/lab/gwl.js`) into the accumulated two-photon dose in space, into what hardens, and into
what survives development. This file states every equation, every constant with its origin and
every simplification, in the order a physicist would check them. The tests are in
`tools/lab/test-sim.js` (`node tools/lab/test-sim.js`).

**What it is.** A teaching simulation with a threshold model: the Gaussian focus of course module 3,
widened far from the focal plane to the light cone of the objective; dose = power² × time for
short exposures, with a floor below which nothing hardens however long the exposure; doses add;
resist hardens where the sum reaches a threshold. **A known limit, said at the start:** the floor
holds for one isolated exposure only. Separate passes each add their own share of the dose they
need, with no time between them and no recovery of the inhibitor, so two or more passes below the
floor power that fall on the same place can harden together, although one longer exposure with the
same light would not (two 1 ms points at 15 % harden in the model, one 2 ms point at 15 % does
not). `plan()` warns when weak passes add up like this (section 10). How much a real resist forgets
between passes is not in this repository (sections 5.2 and 6). **What it is not.** It is not
Nanoscribe's software (NanoWrite, DeScribe), it has no access to their models, and it does not
predict a real print: the powers at which things harden or burn are teaching values, and several
real effects are left out (section 12). `PrintSim.disclaimer` holds one sentence that says so;
`PrintSim.inspect` ends every report with it.

Contents: [1 Units](#1-units-and-coordinates) · [2 The focus](#2-the-focus) ·
[3 Other objectives](#3-other-objectives-a-scaling-rule) · [4 Dose](#4-dose) ·
[5 Threshold](#5-the-threshold-reciprocity-failure-and-how-a-resist-is-calibrated) · [6 Proximity](#6-doses-add-the-proximity-effect) ·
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

### 2.1 Near the focal plane: the Gaussian beam of module 3

The squared intensity of the focus, normalised to 1 in its centre, is a Gaussian in every plane:

    I²(r, z) = (w0 / w(z))⁴ · exp(−4 r² / w(z)²) = s(z)⁻² · exp(−4 r² / (w0² s(z))),      s(z) = (w(z) / w0)²

with r the distance from the axis and z the distance from the focal plane. Within two Rayleigh
lengths of the focal plane, |z| ≤ 2 zR, the width is that of a Gaussian beam, exactly as the
course teaches it:

    w(z) = w0 · √(1 + z² / zR²),      s(z) = 1 + z² / zR²

For the reference objective, **NA 1.4 in a medium of index 1.52 at 780 nm**:

| constant | value | origin |
| --- | --- | --- |
| w0 | 0.238 µm | course module 3 (`modules/03-voxel/index.html`): 1/e² radius of the intensity; a focus 280 nm wide (FWHM) = λ / (2 NA) |
| zR | 0.416 µm | course module 3: makes the squared focus about 2.7 times longer than wide |
| λ | 0.78 µm | laser of the Photonic Professional GT (`data/gwl.json`) |
| half angle θ | 67.1° | NA = n · sin θ |

Width and length of the squared focus at half its peak: 0.198 µm and 0.535 µm (ratio 2.70).

### 2.2 Far from the focal plane: the cone of the objective

A Gaussian beam with this w0 and zR spreads with a half angle of atan(w0 / zR) = 30° (1/e²
radius). The light of the objective fills a cone of 67°. So far from the focus a Gaussian beam is
too narrow and too intense. Sum the squared intensity over a plane at the distance z, for a beam
of power P:

    Gaussian beam, any width w:      ∫ I² dA = P² / (π w²)
    uniformly lit cone:              ∫ I² dA = P² / (π z² tan² θ)

With w = w0 z / zR the Gaussian beam has (tan θ · zR / w0)² times too much. This number is

    K² = (tan θ · zR / w0)²          K = 4.134, K² = 17.09 for the reference objective

The model therefore widens the beam beyond 2 zR until it fills the cone, and stays a normalised
Gaussian in every plane, so the power through every plane is the same:

    s(z) = 1 + u² · h(u),      u = |z| / zR
    h(u) = 1                                     for u ≤ 2
    h(u) = 1 + (K² − 1) · t² / (1 + t²),         t = (u − 2) / 2,      for u > 2

Far away s → K² u², that is w → z tan θ: the summed squared intensity is that of the uniformly
lit cone. On the axis the squared intensity is s⁻², as before.

| constant | value | origin |
| --- | --- | --- |
| K | tan θ · zR / w0 | derived above; follows the objective through the scaling rule of section 3 (25× in IP-S: 2.54) |
| start of the widening | 2 zR | **teaching value.** Up to here the hardened shapes of module 3 are exact (section 4) |
| width of the transition | 2 zR | **teaching value.** At 4 zR the summed dose is 1.9 times that of the cone, at 6 zR 1.23, at 10 zR 1.06, at 20 zR 1.01 (test group 4) |

**What this is, and what it is not.** It is an interpolation between the focus the course teaches
and the geometric light cone. It is not a diffraction calculation: no side lobes, no polarisation,
no aberrations. Three things a reader should know:

* Beyond about 0.3 zR the beam is never wider than the cone (nearer to the focal plane the waist
  is wider than the cone, as diffraction demands), but beyond 2.5 zR its edge runs outward more steeply
  than the cone (at most 73.5°, at 3.4 zR, then falling back towards 67°). No interpolation can
  avoid that: the Gaussian beam is narrower than the cone at 2 zR and has to catch up.
* A uniformly lit cone is itself an idealisation. A scalar Debye integral for an aplanatic lens of
  this NA (computed once while this model was revised, not part of the repository:
  E(r, z) = ∫ √cos ϑ · sin ϑ · J₀(k r sin ϑ) · exp(i k z cos ϑ) dϑ from 0 to θ) gives 1.9 to 2.1
  times the uniform-cone value at 5 to 20 zR, because such a lens puts more light near the axis.
  The model follows the uniform cone, so its far field may be about two times too weak. The same
  integral is already close to that level at 2 zR (2.4 times the cone), which is why the widening
  starts there, and its squared focus is 0.54 µm long at half its peak, as module 3's (0.535 µm).
  A scalar integral is itself only a rough guide at this NA.
* Between 1 and 2 zR nothing was changed: there the Gaussian beam of module 3 carries about three
  to six times the summed dose of that scalar integral (2.6 times at 1 zR, 5.7 times at 2 zR).
  The course teaches this focus, so the model keeps it; the proximity effect along z is therefore
  probably still overstated.

The axial integrals that the rest of the model needs, in units of zR (numerical; `optics()`
returns them): ∫ du / s = 2.459 (`axialLine`; π for a Gaussian beam) and ∫ du / s² = 1.530
(`axialPoint`; π / 2 for a Gaussian beam).

## 3. Other objectives: a scaling rule

`PrintSim.optics({ na, n, wavelength })` scales the reference:

    w0 = 0.238 µm · (λ / 780 nm) · (1.4 / NA)
    zR = 0.416 µm · (λ / 780 nm) · (1.52 − √(1.52² − 1.4²)) / (n − √(n² − NA²))
    half angle = asin(NA / n)

and the far field follows from them: K = tan(half angle) · zR / w0, with the same two teaching
values (start and width of the widening, 2 zR each).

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
simulator returns is **the dose of a pass divided by the dose that pass needs to harden** (a
"ratio"); 1 means threshold. For short exposures the dose needed is a constant, the threshold
dose D_th; for long ones it grows with the exposure time (section 5.2). Sections 4.2 to 4.6 are
about the shape of the dose in space and hold for any ratio ρ.

### 4.2 An exposure at rest: the voxel

Power P for a time t at one place gives D(r, z) = D₀ · I²(r, z) with D₀ = I_peak² · t. With
ρ = D₀ / D_th, the surface D = D_th is

    width  = w0 · √(ln ρ)                (at z = 0)
    length = 2 zR · √(√ρ − 1)            (on the axis)

These are the formulas of module 3 (threshold model of Serbin et al., Opt. Lett. 28, 301 (2003)).
`optics().voxel(ρ)` returns them, `null` for ρ ≤ 1. Module 3's numbers: ρ = 1.44 → 144 nm × 372 nm,
ρ = 5 → 302 nm × 925 nm (test group 1).

The length formula is exact while the voxel ends within 2 zR of the focal plane: up to ρ = 25.
Above that the wider beam of section 2.2 ends the voxel earlier; the length is then 2 · z with
s(z) = √ρ, found by bisection (`optics().reach(s)`). ρ = 100: 1.99 µm instead of 2.50 µm. The
width formula holds for every ρ.

### 4.3 A moving focus: the long straight line

The focus moves along x with speed v at constant height. Integrating over time is integrating over
x / v, and ∫ exp(−4 x² / w²) dx = w √π / 2, so at the distance y beside the line and z above it

    D_line(y, z) = D_peak · s^(−3/2) · exp(−4 y² / (w0² s)),      s = s(z) of section 2
    D_peak = I_peak² · τ,      τ = (√π / 2) · w0 / v

τ is the effective exposure time of a point on the line (21 µs at 10 mm/s for the reference
objective). So **the dose of a line goes with P² / v**. This closed form is exact at every height,
also in the far field, because the beam is a Gaussian in every plane. The hardened line, with ρ
the ratio of the pass:

    width  = w0 · √(ln ρ)                (the same expression as for the voxel)
    height = 2 zR · √(ρ^(2/3) − 1)       (exponent 2/3, not 1/2: one sideways direction is integrated away)

`optics().lineSize(ρ)` and `optics().lineDoseAt(ρ, y, z)`. Test group 3 compares these with the
plain time sum Σ P² · dt · I² (relative difference 10⁻¹⁵ near the focus, below 2 · 10⁻⁴ at 2.5 µm
above the line) and finds width and height by bisection on that sum.

The height formula is exact while the line ends within 2 zR of its plane: up to ρ = 5^1.5 = 11.2.
Above that the height is 2 · z with s(z) = ρ^(2/3), by bisection. ρ = 20: 1.87 µm instead of
2.10 µm; ρ = 50: 2.09 µm instead of 2.95 µm. Up to ρ = 11.2 nothing changed, not by a nanometre.

A remark on the shape. Above ρ = e^1.5 ≈ 4.5 the cross-section of a line is widest not at z = 0
but above and below it (for a voxel above ρ = e² ≈ 7.4): the contours of a Gaussian beam get a
waist. `width` is always the width at z = 0.

### 4.4 A straight segment of finite length

For a level segment from u₀ to u₁ along its direction, the dose at a point with along-track
coordinate u and sideways distance d is exact:

    D = D_peak · s^(−3/2) · exp(−4 d² / (w0² s)) · ½ · [erf(2 (u₁ − u) / w) − erf(2 (u₀ − u) / w)],   w = w0 √s,   s = s(z)

Two segments that meet end to end add up to the longer one without a seam. The error function
comes from a table (4096 steps up to 4, linear interpolation, error about 10⁻⁷).

### 4.5 A line that climbs

When the focus also moves in z there is no closed form. The time a point on a long line that
climbs at the angle θ spends in the focus, relative to a level line of the same speed, is
G(θ) / G(0) with

    G(θ) = ∫ s⁻² · exp(−4 x² cos² θ / s) dx,     s = s(z) at the height z = x · w0 · sin θ

(x: path length in units of w0). G(0) = √π / 2; G(90°) = (zR / w0) · ∫ du / s² = 1.530 zR / w0.
So the effective exposure time of **a vertical line is (2 / √π) · 1.530 · zR / w0 = 3.02 times**
that of a level line at the same speed (reference objective; 3.10 for a Gaussian beam without
the far field): the long focus overlaps itself for longer. For short exposures the dose grows by
the same factor; with the floor of section 5.2 it grows by less (1.97 at 10 000 µm/s for IP-Dip),
because a longer exposure needs more dose. `plan()` tabulates G in steps of 0.5° by Simpson's
rule, multiplies the exposure time of a segment by it, and uses that for `ratio` and `state`.
`width` and `height` of a climbing segment are the level-line formulas with this ratio: an
approximation for drawing. The dose field is computed properly:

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

## 5. The threshold, reciprocity failure, and how a resist is calibrated

### 5.1 The reference point

The resist hardens where the accumulated ratio reaches 1; below it nothing hardens. The threshold
is given the way a user meets it: "with its own objective, a long level line at the reference
speed just hardens at the threshold power". The dose of that line is the threshold dose

    D_th = (2 P_th / (π w0h²))² · τ_ref,      τ_ref = (√π / 2) · w0h / v_ref

with P_th = `thresholdPercent` / 100 · 50 mW, v_ref = `referenceSpeed`, and w0h the w0 of the
resist's own objective (`resist.objective`) in that resist. The percent values of the resist table
always refer to 50 mW; a machine with another reference power (`referencePowerMw`) delivers
correspondingly less or more at the same percent.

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
I_floor = 2 P_floor / (π w0h²), P_floor = `floorPercent` / 100 · 50 mW. τ is (√π / 2) · w0 / v
for a level line, times G(θ) / G(0) for a climbing one (section 4.5), and the exposure time for a
point. What the law does:

* **Short exposures**, τ much shorter than τ_floor = D_burn / I_floor²: ρ = P² · τ / D_burn, the
  rule dose = P² · t, and the threshold power rises with √v.
* **Long exposures**: P_th → P_floor. Below the floor power nothing hardens, however slowly one
  writes or however long one exposes, and ρ saturates at (P / P_floor)²: exposing longer changes
  nothing any more. `plan()` notes point exposures longer than 10 τ_floor.
* In between the threshold power rises with the speed more slowly than √v. With the teaching
  values below, the reference speed lies in this crossover (τ_floor = 59 µs for IP-Dip, 20 µs for
  IP-S; the reference lines last 21 µs and 7.4 µs).
* The power always enters squared: twice the power, four times the ratio, at any exposure time.

For another objective with the same resist the floor is an intensity, like the threshold:

    ρ = (2 P / (π w0²))² · τ / (D_burn + I_floor² · τ)

A wider focus needs more power for the same intensity: floor and threshold power go with w0².

**For one exposure this is exact** in the following sense. If the inflow is subtracted point by
point, a resting exposure hardens where (I_peak² · I²(x) − I_floor²) · t ≥ D_burn. That is the
surface ρ · I²(x) = 1 with the ρ above: module 3's voxel with ρ = (P / P_th(t))². A long exposure
at a power just above the floor therefore gives a small voxel, not a huge one.

**How the floor enters the accumulated dose of several exposures** is a choice, and the simplest
one is made: every pass contributes its own ratio ρ times its spatial profile (sections 4.2 to
4.6), and these shares add (section 6). So "ratio" means the same in `plan()`, `field()`,
`lineSize()`, `voxel()` and `inspect()`: the share of the dose it needs that an exposure (or the
sum of all exposures at a point) delivers. The price of this choice:

* the dose field of a single exposure has the right surface ρ · profile = 1, but inside and
  outside it the values are not the point-by-point net dose (which would be much larger in the
  centre of a long exposure and zero a little outside the surface);
* each pass is counted as if the inflow during the other passes did not exist. Passes below the
  floor power, which alone can never harden anything, still add their shares, so a pattern dense
  enough hardens below the floor power in this model. The block of section 13 hardens from 18.5 %,
  just above the floor of 18 %; with a finer hatching it would harden below it. A real resist
  that follows the floor law would not do that. The model has no time between passes (section 6),
  so it cannot know how much inhibitor comes back between them. The model therefore depends on
  how a job is programmed: one exposure of 2 ms at 15 % (IP-Dip, 63×) stays at ρ = 0.67, two
  exposures of 1 ms at the same place reach 1.31 and harden. `plan()` adds a warning when
  exposures below the threshold fall on the same place and add up to more than the threshold
  dose (section 10); `inspect()` repeats it and, with a developed field, names the point exposures
  that hardened only together. A consistent floor for any history (a local net dose) or a plain
  P² · t mode without a floor are possible replacements; each changes what modules 3, 8, 10 and 13
  show, so they are a decision for the course, not made here.

**Playing a point exposure in time.** While a print is played (`addUntil(t)` part way through a
point exposure of power P and time T), the share that has arrived after the time f·T is
ρ(P, f·T) / ρ(P, T) of the whole, not the linear share f. So what is in at a moment depends only
on the light up to that moment: a 60 % point sampled at 20 µs gives 2.83 × the threshold dose
whether the exposure lasts 20 µs or 1 ms (before this, the 1 ms job gave 0.21). The shares add up
to exactly ρ(P, T), so the end state is unchanged (test group "a point exposure played in time").
Lines need no such correction: each part of a line is a short exposure of its own.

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

**What the model gives for real values** (`data/gwl.json`; test group 6 checks every line):

| real value | model |
| --- | --- |
| IP-Dip, threshold at 100 µm/s: 13.6 mW (one group, their machine) | 9.1 mW (18.3 %). With P² / v alone it was 1.75 mW (3.5 %) |
| IP-Dip, marker voxel, 20 % for 250 ms | ρ = 1.23: a voxel of 109 nm × 277 nm. With P² · t alone it was ρ = 3870 and 0.68 µm × 6.5 µm |
| IP-Dip, starting recipe 40 % at 10 000 µm/s | ρ = 1.31, as before (the reference speed) |
| IP-Dip, KIT job: 35 % and 40 % at 3 000 µm/s | window 24 % to 85 %; ρ = 2.06 and 2.69 |
| IP-Dip, KIT springs: PulsedMode, 34.65 % for 0.1 ms | window 23 % to 85 %; ρ = 2.34 |
| IP-Dip, published sets 50 to 75 % at 10 000 to 20 000 µm/s | inside the window (46 % to 85 % at 20 000 µm/s) |
| a hand-written pattern, 55 % at 1 000 µm/s (resist not named) | window 20 % to 85 %; ρ = 7.3 |
| IP-S, starting recipe 70 % at 50 000 µm/s | ρ = 1.96 |
| IP-S, 100 % at 60 000 µm/s | ρ = 3.49, below the damage limit of 120 % |
| IP-S, marker voxel, 40 % for 500 ms | ρ = 2.37: 0.39 µm × 2.4 µm (EPFL table: below 0.6 µm × 3 µm). It was 1.4 µm × 47 µm |
| IP-S, dose test 20 / 40 / 60 % at 20 / 40 / 60 mm/s | straddles the threshold of a single line (37 % at 20 mm/s, 54 % at 60 mm/s) |

Not inside the window of a single line, and not expected to be: the training jobs with a solid
at 35 % at 10 000 µm/s and 40 % at 40 000 µm/s and a contour at 25 % (objective not named). They
are hatched solids, which harden below the threshold of a single line (section 6).

**How sure is this?** The form of the law is the simplest one with a floor; the paper reports
three regimes, the law has two, and this repository holds no measured curve to fit. The floor
powers are teaching values. Near the reference speed the model behaves as before; `plan()` adds a
note when a speed is more than ten times away from it.

## 6. Doses add: the proximity effect

Doses of separate exposures add, whenever they were written, and the sum is compared with the
threshold. This is all the model knows about proximity, and it is what makes close lines merge
(course modules 10 and 13).

Two equal level lines in one plane, a distance d apart, each with ratio ρ: the dose halfway
between them at z = 0 is 2 ρ exp(−d² / w0²). They merge when it reaches 1:

    d_merge = w0 · √(ln 2ρ)          (valid for ρ ≤ e^1.5 / 2 ≈ 2.24; above, they merge first above and below the plane)

`optics().mergeSpacing(ρ)`; at ρ = 1.5 it is 249 nm, although each line alone is only 152 nm wide.
Test group 8 computes this spacing from the model and finds one hardened region 8 % below it and
two 8 % above it. Whatever the dose, two such lines can only be separate if the sum of the two
profiles has a dip at all, which needs d > w0 / √2 = 168 nm; the course quotes λ / (2 √2 NA) ≈
200 nm for the same limit.

A filled volume, hatched with line distance h and slice distance Δz, collects in its middle about

    ρ_line · (√π w0 / (2 h)) · (2.459 zR / Δz)

(the dose of every line, integrated over its cross-section, spread over the cell h × Δz; 2.459 is
the axial integral of section 2.2, π for a Gaussian beam without the far field). For h = 0.2 µm
and Δz = 0.3 µm that is 3.6 times the dose of one line in a very large block (4.6 with the
Gaussian beam), and 3.5 times in the small block of section 13 (3.9): a block hardens at a much
lower power than a single line, and comes out larger than drawn.

**What the far field of section 2.2 changed here, and what it did not.** Far from a line, one
distant plane now gets up to 17 times less dose. But distant planes never carried much: of the
π of the Gaussian beam, 2.21 comes from within 2 zR of the line, where the model is module 3's
focus and was not touched, and 0.93 from beyond; the far field cut that 0.93 to 0.24. So the
middle of a hatched block fell by a tenth (5.1 times the threshold before, 4.6 times now, section
13), not by a factor. Between woodpile layers 0.2 to 0.5 µm apart (0.5 to 1.2 zR) nothing changed
at all. What changed most is the reach: the top of a block, tall lines above ρ = 11, and the
range over which layers feel each other (the dose of a recipe line falls below 1 % of the
threshold 1.16 µm above it, before 2.07 µm).

**Left out here:** the part of the proximity effect that depends on time. E. H. Waller and G. von
Freymann, "Spatio-Temporal Proximity Characteristics in 3D µ-Printing via Multi-Photon
Absorption", Polymers 8, 297 (2016), identify diffusing species (the inhibitor that is used up,
and radicals) as its cause: a line written milliseconds after its neighbour comes out wider than
one written much later. A sound model of that needs diffusion and reaction kinetics with
constants that are not in this repository, so **there is no time-dependent term**, not even a
switchable one. In this model the order of the exposures and the time between them change nothing
(tested). A real resist also forgets small doses (the inhibitor is replenished); the model never
forgets, a reason why it overstates the proximity effect in dense patterns. The floor of section
5.2 lowers the share of a slow pass, but it does not make the model forget between passes.

## 7. Over-exposure: a teaching rule

Above a damage limit the resist boils: bubbles and micro-explosions (course module 4). The rule
used here is **a plain limit on the power of a single pass, the same at every speed and for every
exposure time**:

    a pass is over-exposed when   P > P_dmg · (w0 / w0h)²

P_dmg = `damagePercent` / 100 · 50 mW. The factor (w0 / w0h)² makes it a limit on the intensity
when the resist is used with another objective than its own.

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
at the grid nodes, not averages over cells (test group 10).

* **Cut-off.** A pass adds dose only where the dose of that whole pass is at least `cut` = 1 % of
  the threshold dose (option `cut`). This bounds the work. The price: far tails of many passes
  are not summed. With the far field of section 2.2 the cut-off is reached sooner and matters
  less: a recipe line (ρ = 1.31) is cut 1.16 µm above and below its plane (2.07 µm with the
  Gaussian beam) and at most 0.45 µm to the side (unchanged). For the block of section 13,
  `cut: 0.001` raises the dose in the middle from 4.60 to 4.73 and moves the top surface up by
  0.01 µm (before the far field: by 0.12 µm). For one straight pass the error is at most the
  cut-off. A curve is cut piece by piece: where the far tails of many pieces meet (above and
  below the middle of a circle of 0.5 µm radius) up to 0.04 threshold doses are missing.
* **Glass.** Layers below `substrateZ` (default 0; `null` switches this off) stay zero.
* **Incremental.** `f.addUntil(t, budgetMs)` adds the exposure up to job time t and remembers how
  far it got; nothing is ever added twice. A segment that is being written at time t is added up
  to the place of the focus (exactly, for a level line: the error functions of section 4.4 join).
  With a budget the call returns `done: false` after about that many milliseconds and continues
  at the next call. Adding in slices gives the same field as adding at once (differences of
  10⁻⁵, test group 11). A point exposure arrives along its response in time, not linearly
  (section 5.2). To go back in time: `f.reset()`, then `addUntil` again. Because a pass
  now reaches fewer layers, `addUntil` is about twice as fast as with the Gaussian beam
  (section 15).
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
range of the course: module 12 reports about 10 % for IP-Dip from the papers collected for the
course (Frenzel et al. 2021), and that it changes with the dose (Qu et al. 2017). `PrintSim.shrunkBox(box, fraction, substrateZ)` returns the box of a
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
line alone over the dose it needs, for a long line: sections 4.3, 4.5 and 5.2), `width`, `height`
(0 below the threshold), `state`, `t0`, `t1`, `power` (percent), `speed`, `event`, `line`.

**Times** (`job.timeline`, `job.duration`). All of this is a simple teaching model of the machine:

| what | time | origin |
| --- | --- | --- |
| writing | length / ScanSpeed | definition |
| a point | its ExposureTime | definition |
| jump to the next path, laser off | distance / the scan speed of that path + settling time | teaching rule: the focus travels dark at the scan speed. Real galvo mirrors are faster and ramp up and down (GalvoAcceleration); not modelled |
| settling time | 10 ms when the jump changes z or in PiezoScanMode (PiezoSettlingTime), else 2 ms after a jump of the galvo mirrors | 10 ms: `data/gwl.json`, DeScribe headers write PiezoSettlingTime 10; a `setting` event `PiezoSettlingTime` changes it. 2 ms: **a teaching value.** Its only anchor is the command GalvoSettlingTime in `data/gwl.json` ("1-3 ms are recommended"), which rests on one source, is stated there for PulsedMode only and is listed under `do_not_implement_yet`; the model applies the pause to every galvo jump in ContinuousMode. The interpreter does not simulate GalvoSettlingTime, so a script cannot change the 2 ms (`machine.galvoSettlingMs` can). Check the real timing on your machine |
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
| below the threshold: "will wash away" | error when every exposure is below it and the pattern is sparse, else warning | ratio < 1. The hint names the power that would do at this speed and the speed that would do at this power; below the floor power it says that no speed is slow enough (section 5.2). The pattern counts as dense when the dose of all exposures, spread over the volume of the job, exceeds 0.1 threshold doses (`job.meanDose`): then neighbours may add enough, and the developed view decides |
| entirely inside the glass | note; warning when it is true of every exposure | top of the line (z + height/2) below 0. Jobs usually start a few hundred nanometres below the interface (`FindInterfaceAt 0.5`) so that the structure is anchored; the layers lost in the glass are normal |
| lowest hardened line does not touch the substrate | warning | lowest z − height/2 above 0.02 µm, judged for each line alone |
| outside the writing field | warning | galvo: √(x² + y²) > field/2 (63×: 200 µm across, 25×: 400 µm; EPFL CMi in `data/gwl.json`; not a hard limit) |
| outside the piezo range | warning | PiezoScanMode: x or y outside 0 to 300 µm (`data/gwl.json`) |
| higher than the piezo travels | warning | z > 300 µm, unless a z-drive move occurred |
| beyond the working distance | warning | oil immersion only: z > 190 µm |
| barely above the threshold | note | ratio between 1 and 1.12 |
| weak passes at the same place | warning | two or more exposures below the threshold whose ends (or point) fall in the same cell of w0/4 and whose ratios add up to at least 1: the model hardens them together, also below the floor power, because the floor holds for one isolated exposure only (section 5.2) |
| very long point exposure | note | longer than 10 τ_floor (0.59 ms for IP-Dip): exposing longer changes almost nothing, the power sets the size (section 5.2). This replaces the note "above 50 × threshold" |
| speed more than 10 × away from the reference speed | note | the threshold there comes from the law of section 5.2 with a teaching value in it; the note names it |
| PiezoScanMode faster than 1000 µm/s | note | published piezo jobs use 100 to 450 µm/s (`data/gwl.json`) |
| long print | note above 1 hour, warning above 24 hours | teaching values |

`PrintSim.inspect(job, developed | null)` turns the findings and, when given, the result of
`develop()` into the report a tutor would give: `[{ level: "good" | "note" | "warning" | "error",
title, text, line }]`. It also says what is good (all doses inside the window, with the size of a
line; the structure stands on the substrate), counts loose parts and traces them to the source
lines that wrote them (the exposures whose middle lies in a washed cell), names damaged polymer,
and points out the proximity effect when lines that are too weak alone hardened together, and the
same for point exposures ("Weak exposures that add up").

## 11. Presets, and where their numbers come from

Every preset carries a `sources` object with one note per number. "Teaching value" means: chosen
for this simulation, not measured.

**Objectives** (`PrintSim.objectives`):

| key | NA | immersion | n | field | working distance | origin |
| --- | --- | --- | --- | --- | --- | --- |
| `63x` | 1.4 | oil | 1.52 | 200 µm | 190 µm | NA, field and 190 µm: `data/gwl.json` (EPFL CMi; Bunea et al., Micro 1, 164 (2021)) and course module 9; n: the course's reference |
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
* The floor powers: **teaching values** bounded by real jobs (section 5.2).
* The damage limit does not depend on the speed (`damageExponent` 0): a teaching rule (section 7).
* The shrinkage: a teaching value (section 9).

**Machine** (`PrintSim.machine`): reference power 50 mW at 100 % (Photonic Professional GT,
`data/gwl.json`: confirmed by three sources), wavelength 0.78 µm, piezo range 300 µm, and the
times of section 10.

## 12. What the model leaves out

In one place, most important first:

1. **Diffusion and time between passes.** The inflow of inhibitor is in the model only as the
   floor of a single pass (section 5.2). Between passes nothing happens: no time-dependent
   proximity (Waller and von Freymann 2016), no forgetting of small doses, and passes below the
   floor power still add up.
2. **The real focus.** An interpolation between a Gaussian beam and the geometric cone instead
   of a vector-diffraction focus (section 2.2): between 1 and 2 zR probably too much dose, far
   away perhaps half of the real one, no side lobes, no aberrations from index mismatch, from
   depth or away from the axis of the field, no dependence on polarisation.
3. **The real law of reciprocity failure** (Yang et al. 2019 report three regimes; the model has
   a two-regime law with a teaching value for the floor): thresholds at speeds far from the
   reference speed are of the right order, not measured values (section 5.2).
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

Reference objective, IP-Dip, level lines at 10 000 µm/s (window 35 % to 85 %); unchanged by the
revision, because this is the reference speed and all four lines end within 2 zR:

| LaserPower | ratio | line width × height |
| --- | --- | --- |
| 40 % | 1.31 | 123 nm × 367 nm |
| 50 % | 2.04 | 201 nm × 649 nm |
| 60 % | 2.94 | 247 nm × 853 nm |
| 80 % | 5.22 | 306 nm × 1180 nm |

The threshold power of a level line against the speed (IP-Dip, 63×), before and after the
revision; the damage limit is 85 % in every row now:

| ScanSpeed | threshold now | threshold with P² / v alone | damage limit before |
| --- | --- | --- | --- |
| 100 µm/s | 18.3 % (9.1 mW) | 3.5 % (1.75 mW) | 54 % |
| 1 000 µm/s | 20.3 % | 11.1 % | 68 % |
| 3 000 µm/s | 24.4 % | 19.2 % | 75 % |
| 10 000 µm/s | 35 % | 35 % | 85 % |
| 20 000 µm/s | 46.1 % | 49.5 % | 91 % |
| 40 000 µm/s | 62.7 % | 70 % | 98 % |
| 100 000 µm/s | 96.6 % | 111 % | 107 % |

The window closes at 77 mm/s (before: 92 mm/s). A vertical line at 10 000 µm/s hardens from 25 %
(before: 20 %).

A block of 4 × 4 × 3 µm with the starting recipe (40 %, hatching 0.2 µm, slicing 0.3 µm), before
the revision and after it:

| | Gaussian beam, P² / v | now |
| --- | --- | --- |
| dose in the middle (default cut-off) | 5.1 times the threshold | 4.6 times the threshold |
| the same with `cut: 0.0001` | 5.16 | 4.75 |
| top surface above the last layer | 0.57 µm | 0.47 µm |
| sides outside the last line | 0.19 µm | 0.17 µm |
| the block hardens from | 17.7 % | 18.5 % |

(A single line would reach 0.18 µm up and 0.06 µm sideways.) The middle of the block changed by
a tenth only: most of its dose comes from lines within 2 zR, where the focus is module 3's
(section 6). At 18.5 % every single line is far below the threshold, and barely above the floor
of section 5.2.

The published woodpile of `data/gwl.json` (rods 0.6 µm apart, layers 0.212 µm apart, 12 layers):
a solid block from about 33 % up, an open lattice between about 28 % and 32 %, loose fragments
or nothing below (before the revision: solid from 32 %, open between 27 % and 30 %). All of that
is under the 35 % at which a single rod hardens: the rods exist only because their neighbours
help. The window of a dense 3D lattice is narrow in this model, and it probably lies lower than
in reality (sections 2.2, 5.2 and 6).

## 14. The API

    PrintSim.optics({ na, n, wavelength }) -> { w0, zR, halfAngle, na, n, wavelength, clamped,
        voxel(ratio) -> { width, length } | null,  lineSize(ratio) -> { width, height } | null,
        voxelDoseAt(ratio, r, z), lineDoseAt(ratio, y, z), mergeSpacing(ratio),
        + spread(z) = (w(z) / w0)², reach(s) (its inverse, µm), farFactor (K), farStart, farWidth (in zR),
          axialLine, axialPoint (section 2.2) }
    PrintSim.objectives, PrintSim.resists, PrintSim.machine      the presets of section 11
    PrintSim.model({ objective, resist, referencePowerMw }) -> { optics, objective, resist,
        lineRatio(percent, speed, slopeDeg), dotRatio(percent, ms),
        window(speed, slopeDeg) -> { threshold, damage }   in percent of the reference power,
        dotWindow(ms) -> { threshold, damage },  lineSize(percent, speed, slopeDeg), thresholdDose, ...,
        + ratioAt(mW, tau), thresholdMw(tau), floorMw, floorPercent, floorTime (s), burnDose, floorRate, intensityK;
          lineK and dotK are now the constants of short exposures (ratio = lineK P² / v only without the floor) }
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

Version 1.1 changed no name, argument or shape of version 1.0; the lines marked `+` are new
fields. A resist object without `floorPercent` has no floor (pure dose = P² · t).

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

`node tools/lab/test-sim.js` runs 16 groups with node's `assert` and prints one line each:
module 3's voxel numbers to the last digit, and its formulas exact up to 25 × (voxel) and 11.2 ×
(line) the threshold; the scaling rule and the sources of the presets; the closed form of the
line against the plain time sum; the far field (a normalised Gaussian in every plane, the summed
dose against the uniform cone at ten heights, the block's middle); P² / v for short exposures;
reciprocity failure (the threshold power over four decades of speed, and the real values of
section 5.2 inside their windows); the dose field against the time sum for short, slanted,
climbing and vertical lines, corners, curves and points; adding of doses and the merge spacing
of two lines; development; the layout of the field; incremental adding; the timeline; the
writing window and every finding; the report; a point exposure played in time (the same field at
20 µs whether the job ends then or at 1 ms, and the warning for weak passes that add up at one
place); the timings.

What changed in the tests with version 1.1: the reference focus written out in the test file has
the far field, and its time sum divides the dose of every pass by the dose that pass needs. The
group "dose goes with P² / v" now uses a resist without a floor for the exact rule and checks
the preset against (P / threshold power)². Expected numbers that changed with the physics: the
threshold at 40 000 µm/s (63 % instead of 70 %), the damage limit (85 % at every speed), the
speeds between which the window closes (60 and 90 mm/s instead of 80 and 120), vertical against
level (3.02 without the floor instead of 3.10), the long point exposure (a note that exposing
longer changes nothing, instead of "50 × the threshold"). Two groups are new (far field,
reciprocity).

Measured on the build machine (node 22, one core), with the Gaussian beam of version 1.0 on the
same machine in brackets:

| what | time |
| --- | --- |
| `plan()` for 200 000 segments | 0.10 to 0.20 s (the same) |
| a 120 × 120 × 60 field of a woodpile with 2.1 mm of straight path | 0.05 to 0.09 s, depending on the dose (0.10 to 0.23 s) |
| the same in slices of 8 ms | longest slice 8.1 ms |
| `develop()` on that field | 0.02 s |
| a field of 1.1 mm of gently climbing curve in 0.3 µm pieces | 0.22 s (0.49 s) |
| a field of 0.11 mm of steep helix (climbing at 56°), 61 × 61 × 461 | 0.013 s (0.026 s) |

The curve and the helix are not the jobs the first version timed (those were not kept), so
compare each number only with the one in its brackets.

Curves cost about 0.2 ms per micrometre of path at this resolution, five to ten
times more than straight level lines: every short piece adds to all cells within 1.5 beam radii
of its ends, and a steep line is a row of single exposures. A page should therefore always call
`addUntil` with a budget.
