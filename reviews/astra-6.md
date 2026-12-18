# Astra 6 — Independent review of the direct laser writing course

**Reviewed revision** [9e1c668](https://github.com/AlaaPh/Weihnachten/tree/9e1c66860c39434ea85b43cf5ad70d17840a68bc) on `alaa/relaxed-knuth-6x2d3f`. File locations and observations refer to this revision. This is review advice for future agents. No fixes are claimed here.

**Verdict.** The site is a good visual introduction to two-photon lithography. The focal dimensions are sound estimates. The resist model can give contradictory results for the same illumination history, and the animations lend undue certainty to predictions of which structures will survive. I would correct the high-severity findings before recommending the course for independent PhD training.

I read `HANDOVER.md` and `assets/lab/MODEL.md`, opened modules 1–15, the lab and the showcase in Chromium, exercised selected controls, inspected the implementation and ran independent calculations and exposure experiments. I checked four original showcase PDFs, including the typeset figures, against the scripts and rendered models. I did not use the builder's test results as evidence.

## Findings in descending order of severity

### 1. High — Exposure history depends on how the job is programmed

**File and place.** `assets/lab/MODEL.md` §§5–6, `assets/lab/sim.js` lines 347, 553 and 844–847 (`ratioAt`, point exposure and `addPart`), `modules/03-voxel/index.html` playback.

**Problem.** The model claims an inhibitor-related power floor. Each pass gets its own exposure-dependent denominator, then the field adds the normalized ratios. The floor only holds for an isolated pass. During playback the field also uses the eventual duration to determine the response at an earlier time.

**Evidence.** I ran stationary exposures at (0, 0, 0) in pulsed mode with power scaling 1, the reference 63× objective and IP-Dip. At 15% power, below the chosen 18% floor, I obtained the following results on a 51 × 51 × 51 grid.

| Commands at the same point | Peak ratio | Result after development |
| --- | ---: | --- |
| One 2 ms exposure | 0.675 | Nothing |
| Two 1 ms exposures | 1.312 | Polymer survives |

The model has no recovery between passes. The switch in outcome comes from resetting the normalization. The documentation acknowledges sub-floor accumulation, but the opening claim and the implied chemical mechanism conflict with it.

A separate test removes any ambiguity about pauses. I sampled the field at the origin after 20 µs at 60% power. A job programmed to end at 20 µs gave 2.825 times threshold. A job programmed to end at 1 ms gave 0.210 at the same elapsed time. The physical history up to that instant is identical. The point branch of `addPart` apportions the final ratio linearly even though the ratio is nonlinear in time.

**Suggested fix.** Track optical deposition separately from chemical state. For a single dot, calculate increments from the response at the two elapsed times. For multiple exposures, preserve state across command boundaries and model recovery if supported by data. A simpler alternative is a cumulative-dose teaching mode without a chemical floor. Add regression cases for equal histories, splitting an uninterrupted exposure, and introducing a real delay.

### 2. High — Axial dose can reverse a layer-joining prediction

**File and place.** `assets/lab/MODEL.md` §§2, 4 and 6, `assets/lab/sim.js` function `spread` and line deposition, `modules/08-slicing-hatching/index.html` lines 180–192.

**Problem.** The near-focus Gaussian keeps too much integrated squared intensity at intermediate axial distances. The cone interpolation starts beyond two Rayleigh lengths, so it leaves the most relevant part of this error untouched.

**Evidence.** In module 8 I selected 1.0 µm layers, 0.20 µm hatch, 40% power and 10 mm/s. Developed showed a connected three-tier object with 7.69 µm³ retained. An isolated line is only 367 nm tall. Overlap can genuinely join layers farther apart than an isolated line height, so I checked the magnitude independently.

I compared two extensive parallel hatch layers 1 µm apart, each at isolated-line peak ratio (40/35)². I normalized each focus to the same in-focus line integral. At the midplane, z = 0.5 µm from each layer, the site's Gaussian gives 1.126–1.127 times threshold across one hatch period. Numerical scalar diffraction gives 0.398–0.420. The two predictions are on opposite sides of threshold.

For reproduction, use the scalar integral in the optics section below. Integrate |E|⁴ along the scan axis, divide by the on-axis in-focus line integral, sum lines at 0.20 µm pitch, then multiply by two layers and the peak ratio. I used 2 nm along-track sampling and 10 nm transverse sampling. The Gaussian comparison uses s = 1 + (0.5/0.416)² and the line profile s⁻³ᐟ² exp[−4y²/(0.238²s)] with distances in µm. This is a sensitivity check on regular layers. The finite cone includes contours, changing radii and another layer. Its actual survival still requires experiment.

**Suggested fix.** Tabulate a diffraction-derived focus and check isolated lines, planes and layered structures against independent calculations and measured samples. Retain the warning beside the result. Distinguish model connectivity from experimental adhesion. In module 8, count connected components separately from total retained volume before declaring one solid piece.

### 3. High — Presets make the writing window appear calibrated

**File and place.** `assets/lab/sim.js` lines 151–180, `assets/lab/MODEL.md` §§5, 7 and 11, and the power controls in modules 03, 04, 07 and 10.

**Problem.** The thresholds, floors, damage limits and shrinkage are illustrative. Students can easily carry the percentages into an experiment. A speed-independent damage limit also conceals the difference between line and area exposure.

| Preset | Reference threshold | Floor | Damage | Shrinkage |
| --- | --- | --- | --- | --- |
| IP-Dip | 35% at 10 mm/s | 18% | 85% | 7% |
| IP-S | 50% at 50 mm/s | 26% | 120% | 7% |

**Evidence.** [Schulz et al., §2.4 and Fig. 4](https://arxiv.org/pdf/2510.21444) report IP-Dip thresholds at 100 µm/s of 20% for dip-in and 35% for immersion on their mirror system. Their 100% is 68 mW at the entrance pupil, giving 13.6 and 23.8 mW. The site gives 9.1 mW at that speed. The coating, exposure geometry and power reference differ. These figures demonstrate the danger of transferring a preset across systems. They cannot establish a universal correction factor. [Waller and von Freymann, experimental setup and Fig. 1](https://doi.org/10.3390/polym8080297) explicitly link both thresholds to dose per area and focus arrangement.

**Suggested fix.** Teach a power–speed matrix before presenting recipes. Identify the power measurement plane, optical transmission, pulse duration, repetition rate, pupil filling, material and geometry. Mark measured, fitted and chosen values at the controls and in exported reports. Avoid claims that a real resist must be damaged above the illustrative limit, including `modules/02-two-photon-absorption/index.html` line 208.

### 4. High — The proximity lesson omits scan history from the experiment

**File and place.** `modules/10-proximity-dose/index.html` seven-line demonstration and lines 130–163, `assets/lab/MODEL.md` §§6 and 12, `assets/lab/sim.js` field accumulation.

**Problem.** The prose describes diffusion, but changing the time between identical passes cannot change the final field. Students cannot explore a major measured effect of scan order.

**Evidence.** [Waller and von Freymann (2016), Figs. 2 and 6](https://doi.org/10.3390/polym8080297) measured broadening that rises to a maximum within milliseconds, shifts with separation and decays over hundreds of milliseconds. It extends over micrometres. The authors discuss oxygen and radical diffusion and explain why permanent dose addition alone cannot account for this transient broadening. These measurements concern particular resists and conditions. Module 10 sums the same spatial profiles regardless of delay.

**Suggested fix.** Add a two-line experiment varying order, separation and delay. Plot measured broadening alongside the optical-only model and name the resist used in each dataset. Avoid implying that a single diffusion constant applies to every formulation.

### 5. High — Tilting stitching borders deletes parts of the design

**File and place.** `modules/15-stitching/index.html` lines 95–171, especially `state`, `clip` and `build`.

**Problem.** Four fixed 60 µm fields rotate by 12° while the 120 µm square design stays fixed. The resulting fields miss the corners. The verdict only checks gaps across internal borders.

**Evidence.** I set stage error and overlap to zero and enabled tilted borders. Outer bars were visibly truncated while the status reported four blocks with no error. In the rotated frame the endpoint (56, 60) becomes approximately (67.25, 47.05) µm. It lies beyond the ±60 µm coverage. Even the maximum overlap of 6 µm only extends that edge to 63 µm.

**Suggested fix.** Recalculate the field layout to cover the rotated design. Compare the union of clipped paths against the original CAD paths at zero error. Highlight uncovered regions. Report normal gaps, transverse displacement and double exposure separately. Overlap alone cannot restore linewidth or registration.

### 6. High — Plane-integrated absorption is confused with local polymerization

**File and place.** `modules/02-two-photon-absorption/index.html` lines 43–61 and the absorption plot at lines 103–131.

**Problem.** The key points infer that one-photon absorption must harden the entire beam path because each plane receives the same power. The text also treats two 780 nm photons as interchangeable with a 390 nm photon for molecular excitation.

**Evidence.** For weak absorption, ∫I dA = P in each plane, but the Gaussian on-axis intensity is 2P/(πw²). It increases as the beam narrows. A local one-photon exposure can therefore cross threshold near focus while remaining below it elsewhere. For two-photon absorption ∫I² dA = P²/(πw²), and the on-axis rate scales as w⁻⁴. This supplies stronger intrinsic confinement. Equal total photon energy does not guarantee equal transition probabilities or selection rules.

**Suggested fix.** Show local I, local I², plane-integrated absorption and a local dose threshold separately. Preserve the useful side-by-side beams. Explain why repeated out-of-focus exposure is more problematic in linear writing.

### 7. Medium-high — Showcase dimensions mix design, paths and developed material

**File and place.** `assets/showcase.js` lines 111–114, 438 and 507–512, `assets/lab/player.js` lines 813–844, and the four entries in `assets/showcase-data.js` examined below.

**Problem.** The model dimensions use path bounds plus an isolated line width and half-height. Accumulated exposure changes the threshold boundary. Large models open in Developed with a fine dose surface in a small box and isolated tubes elsewhere. The visible object combines two different physical representations.

**Evidence.** I opened the four models and sampled their GWL jobs on fine cross-sections with 20 nm axial spacing. Reducing the cutoff from 0.01 to 0.0001 preserved the discrepancies. Coordinates are in the job frame.

| Model | Nominal or displayed dimension | Threshold boundary from the field |
| --- | --- | --- |
| Microdisc | ≈1.2 µm disc thickness | At x = 27, y = 20, z ≈ 3.88–5.32 µm, about 1.44 µm thick |
| Cube | 4.96 µm reported height | At x = y = 0, top at 5.24–5.26 µm |
| Woodpile | 3.78 µm reported height | At x = y = 0, uppermost occupied sample at 3.86–3.88 µm |

The microdisc's calculated box is only 7.17 µm across within a 20 µm disc. I saw a rectangular patch where the rendering changed. The woodpile's box is 6.32 µm across and the twisted guide's box is 8.86 µm long. The captions disclose this limitation and assume material leaving the box is attached. The default image still invites a whole-object interpretation.

**Suggested fix.** Open a clean reconstruction of published geometry by default. Give writing paths and computed development their own views. Show the region actually simulated, distinguish nominal from sampled dimensions, and avoid a whole-object survival verdict for a partial field.

### 8. Medium-high — The resolution criterion is presented as a universal limit

**File and place.** `modules/13-resolution/index.html` lines 54–87 and 155–179.

**Problem.** The distinction between linewidth and resolution is excellent. The statement that going below λ/(2√2 NA) requires STED is too strong.

**Evidence.** At 780 nm, NA 1.4, power factor 0.97 and spacing 190 nm, the live readout reported two 85 nm lines separated by 33 nm of liquid. Neither line hardens alone. At spacing d, the Gaussian midpoint ratio is 2ρ exp[−d²/w₀²] with ρ = 0.97². It is about 0.99 here, while both adjacent maxima exceed 1. This is a counterexample within the site's own equations. It is a marginal regime and gives no assurance of real survival.

**Suggested fix.** Define the resolution criterion and required process margin. Present 200 nm as a useful reference near the isolated-line threshold. Show linewidth, minimum gap, contrast and survival as separate outcomes. Introduce STED as one possible approach.

### 9. Medium-high — Students make process decisions before learning to calibrate them

**File and place.** `assets/common.js` chapter and module order, `modules/04-threshold/index.html` writing window, `modules/07-scanning/index.html` lines 96–98, `modules/08-slicing-hatching/index.html` controls, and `modules/10-proximity-dose/index.html` explanation.

**Problem.** A new PhD student can acquire vocabulary and still lack a way to choose or validate the first print. Objective selection and proximity arrive after the student has already chosen hatch and slice spacing. Essential safety appears late in the navigation.

**Evidence.** Module 7 changes from 40% at 10 mm/s to 20% at 100 µm/s. Under the simple P²/v rule that increases optical line dose by a factor of 25. The chosen resist correction changes the outcome substantially. There is no measured calibration exercise in modules 1–15 to explain how to choose those powers. Module 8 asks students to reason about overlapping lines before module 10 teaches that interaction.

**Suggested fix.** Introduce safety before practical work. Follow module 01 with 02, 05 and 03 for absorption, chemistry and voxels, then 04 and 13 for thresholds and resolution. Teach 06, 09 and 07 for equipment and objective choice. Insert a calibration exercise, then teach 10 before 08, followed by 11, 12, 15 and 14.

The practical exercise should take a student through the following steps.

1. Choose a resist, objective and substrate. Record laser wavelength, pulse energy, duration, repetition rate and power measurement location.
2. Locate the interface, establish the writing origin, and check tilt, pupil filling and depth-dependent aberration.
3. Write an isolated-line power–speed matrix. Identify the thresholds for visible polymer, survival and damage separately.
4. Repeat with gratings and multilayer blocks. Change delay, order, hatch and slice spacing.
5. Develop and dry the sample. Diagnose weak supports, trapped resist, delamination, collapse and overexposure.
6. Measure linewidth, gaps and height using appropriate SEM, AFM or confocal methods. Record uncertainty, compare with CAD, adjust and repeat.

### 10. Medium — Quoted line heights can include glass

**File and place.** `modules/04-threshold/index.html` lines 84–86 and 153–173, `modules/11-development/index.html` lines 185–194, `modules/13-resolution/index.html` lines 137–141 and 205, `modules/03-voxel/index.html` lines 149–151.

**Problem.** Several readouts give the full unconstrained dose contour as the height of polymer above the substrate. Module 3 also changes focus height while the student adjusts exposure.

**Evidence.** Module 11 defaults to a 201 × 649 nm isolated line centred 100 nm above the glass. Its top is 100 + 649/2 ≈ 425 nm above glass. The lower 225 nm of the contour falls in glass, where the model stores no polymer. Module 13 centres the lines at z = 0. Module 4 mentions clipping in the caption. Module 3 chooses z from 42% of the predicted voxel length with a 50 nm minimum, so exposure changes also move the focus.

**Suggested fix.** Report the free-space contour and the remaining above-glass height separately. Expose the anchoring adjustment in module 3 or let the student hold focus height fixed.

### 11. Medium — Working distance and usable height are conflated

**File and place.** `modules/09-immersion/index.html` lines 90–139 and 227–233, `assets/lab/MODEL.md` §11 and `assets/lab/sim.js` objective sources.

**Problem.** The air objective's result says nothing limits height. The 360 µm source is described as directly documenting dip-in use. The drawing assumes a particular relationship between the cover slip, oil clearance and focus.

**Evidence.** [Schulz et al., §2.4, Fig. 4a](https://arxiv.org/pdf/2510.21444) discuss 360 µm in the immersion configuration through a mirror substrate. The site's 170 + 190 = 360 µm schematic is plausible for matched media, but this passage alone cannot establish the clearance or usable print height of every setup. The air example itself assumes a finite 2 mm distance and omits aberrations.

**Suggested fix.** Label the reference surfaces and identify manufacturer, objective and substrate. Say whether a configuration reaches the selected 270 µm target within the drawing. Discuss mechanical clearance, stage range, resist supply and aberrations separately.

### 12. Medium — Shrinkage compensation is too deterministic

**File and place.** `modules/12-shrinkage/index.html`, anchored and free cube readouts, How it works and final key point.

**Problem.** The lesson suggests one measurement can correct a design at a given dose. The anchored example prescribes the wall shape and assumes full lateral shrinkage at the top.

**Evidence.** At 12% shrinkage the free 5 µm cube becomes 4.4 µm. Inverse scaling gives 5/0.88 ≈ 5.68 µm before drying. The animation itself shows why that scalar correction leaves an attached base too wide. The wall curve and constrained height are assumptions. Geometry, cross-link density, position and solvent history can vary within one nominal dose setting.

**Suggested fix.** Keep the dashed reference frame and side-by-side comparison. Teach calibration on representative geometries with repeats and directional measurements. Label the 5–10% and 20% numbers with material-specific evidence or as illustrative ranges.

### 13. Medium — Direct printing still requires alignment

**File and place.** `modules/14-structures/index.html` lines 80 and 96, fibre-tip microlens.

**Problem.** Both the text and summary say no alignment is needed.

**Evidence.** The illustration places the lens axis over the fibre core. A lateral writing-origin error transfers directly to the lens centre. Printing in place removes a separate component assembly step while leaving the registration problem.

**Suggested fix.** Show a core-location or fiducial step and let students introduce a lateral offset. Link the examples to documented devices and measured optical performance.

### 14. Medium — Stage repeatability is taught as a fixed error on every move

**File and place.** `modules/15-stitching/index.html` lines 50–78 and 99–121.

**Problem.** The lesson gives ±1.5 µm as typical, says every move is off by roughly a micrometre, and suggests alignment can reach 100 nm without specifying the system and measurement conditions.

**Evidence.** The animation uses four fixed displacement vectors scaled by a slider. It demonstrates one relative error pattern. If adjacent blocks have the same offset, their relative displacement is zero. Opposite offsets increase it. A repeatability specification by itself cannot determine a seam.

**Suggested fix.** Distinguish absolute accuracy, repeatability, systematic drift and relative registration. Source the figures or label them as examples. Allow alternative displacement patterns and show the overlap dose.

### 15. Medium — Several animations obscure the quantity being taught

**File and place.** `assets/lab/player.js` shared stage and controls, especially the animation panels in `modules/03-voxel/index.html`, `modules/08-slicing-hatching/index.html`, `modules/10-proximity-dose/index.html`, `modules/11-development/index.html` and `modules/13-resolution/index.html`.

**Problem.** The animations are genuine improvements in spatial explanation. The repeated amber cylinder, bright focus and oblique perspective make fine gaps and threshold contours hard to judge. The quantitative evidence often sits below the visible controls.

**Evidence.** I watched the helix grow, switched to developed views, changed spacing and power, and examined the worst stitching border. At 390 × 844 CSS pixels in module 13, the stage and four sliders occupied nearly the entire viewport. The chart and verdict were below it. The 33 nm gap in finding 8 was much easier to understand numerically than from the perspective view. Labels and low-contrast explanatory text compete with the glow. The showcase disc also reveals the change of rendering method described in finding 7.

**Suggested fix.** Keep the opening helix, the paired resist demonstration in 05, the equipment schematic in 06, the moving-sample comparison in 07 and the dashed frames in 12. Use the following views for the other questions.

| Module | Primary view to add |
| --- | --- |
| 02 | Linked local and plane-integrated absorption plots |
| 03 | XY and XZ intensity maps with a movable threshold contour |
| 04 | Exposure profile beside measured linewidths and uncertainty |
| 08 | Exploded slices, toolpaths and a cut through the resulting solid |
| 10 | Two-line broadening versus delay with scan order controls |
| 11 | Connectivity beside examples of dissolution and drying collapse |
| 13 | Magnified perpendicular section with the gap and criterion visible beside the sliders |
| 15 | CAD overlay, missing coverage and a magnified seam |

Keep the current result visible near mobile controls. Pair schematics with properly attributed links to microscopy figures so learners can recognize real failure modes.

## Independent optics checks supporting findings 2, 8 and 10

Reference values are vacuum wavelength λ = 0.780 µm, n = 1.52 and NA = 1.4. I used θ = asin(NA/n), k = 2πn/λ and a uniformly illuminated scalar aplanatic pupil. With t = cos ϑ the amplitude is proportional to

```text
E(r,z) = ∫[cos θ to 1] √t J₀(kr√(1−t²)) exp(ikzt) dt
```

I normalized E to its on-axis focal value, used Gauss–Legendre quadrature and found the half-maximum crossings of |E|² and |E|⁴. The axial and lateral full widths are twice the corresponding positive crossings. This comparison checks the optical scale independently of the material presets.

| Quantity | Website | Independent check |
| --- | ---: | ---: |
| Half-angle | 67° | 67.08° |
| λ/(2 NA) | 279–280 nm | 278.6 nm |
| Intensity lateral FWHM | ≈280 nm | 276.4 nm scalar diffraction |
| Squared intensity lateral FWHM | 198 nm | 198.6 nm scalar diffraction |
| Squared intensity axial FWHM | 535 nm | 542.9 nm scalar diffraction |
| Effective dwell at 10 mm/s | 21 µs | 21.1 µs |
| Stationary voxel at ratio 1.44 | 144 × 372 nm | 144 × 372 nm |
| Line at 40%, 10 mm/s | 123 × 367 nm | 123 × 367 nm |
| Merge spacing at 1.10 times threshold power | 224 nm | 223.7 nm |
| Merge spacing at 1.45 times threshold power | 285 nm | 285.2 nm |

The last five rows are analytical checks within the assumed Gaussian and calibration. With w₀ = 0.238 µm and zR = 0.416 µm, the effective dwell is √π w₀/(2v). For peak ratio ρ, lateral width is w₀√ln ρ. The stationary axial length is 2zR√(√ρ − 1). Integrating a long scan removes one Gaussian dimension and changes the height to 2zR√(ρ^(2/3) − 1) within the near-focus region. At the reference speed ρ = (40/35)² for the 40% line. The focal-plane two-line merging criterion gives d = w₀√ln(2ρ).

The site's distinction between a dot and a scanned line is worth preserving. The conventional paraxial Rayleigh length πnw₀²/λ would be 0.347 µm for this waist. The chosen 0.416 µm gives a better near-focus axial width here. Describe the pair as an empirical high-NA approximation. Agreement at half maximum does not validate the tails, resist thresholds or developed dimensions.

## Four primary-paper comparisons supporting finding 7

I found support for the quoted design dimensions in all four cases. The scripts often disclose assumptions well. The remaining issue is what a visitor can infer from the simulated surfaces. Each entry below gives its own location, evidence and recommended change.

### 16. Low — Twisted polarization rotator is a fair redrawing with an avoidable source warning

**File and place.** `assets/showcase-data.js` line 1109 onward, `twisted-waveguide`, especially `damaged`, `$thin`, `$wide` and `$len`.

**Problem.** The text extraction damaged the units and multiplication sign. The page leaves the correct interpretation in doubt. The blocks and writing paths simplify the optical transitions and fabrication.

**Evidence.** [Schumann et al. (2014), Fig. 3 and typeset p. 5](https://www.nature.com/articles/lsa201456.pdf) give a 1.2 × 3 µm² rectangular cross-section and 100 µm twist length, with 3 µm-high and 1.2 µm-high ends. The script's quarter turn and dimensions agree. Its 108 µm total includes two chosen 4 µm end blocks. The paper describes rectangular spiral slices, whereas the script uses longitudinal twisted paths. Figure 4 and p. 6 report finite polarization conversion efficiency.

**Suggested fix.** Cite the typeset page to settle the damaged units. Keep the end-block and scan-strategy disclosures. Distinguish the intended 90° rotation from measured efficiency.

### 17. Low — Twelve-layer woodpile is a fair architectural reconstruction

**File and place.** `assets/showcase-data.js` line 796 onward, `woodpile-12`, chosen layer spacing, shifts and simulated resist.

**Problem.** The phrase “real size” includes a height derived from chosen spacing. The substituted chemistry obscures the purpose of the experiment.

**Evidence.** [Gräfe et al. (2018), Fig. 2d and pp. 3, 5](https://www.nature.com/articles/s41467-018-05234-0.pdf) confirm 12 layers, a 20 × 20 µm footprint, 800 nm rod spacing, 50 µm/s and 5 mW. The woodpile used 97.5 mol% ISEA and 2.5 mol% PETA. The site discloses a 300 nm vertical pitch and half-period offsets as choices. It substitutes IP-Dip and 24% of 50 mW, or 12 mW.

**Suggested fix.** Label the footprint and layer count as published, the height as reconstructed, and the simulated recipe as a substitution. Explain why chemical removability matters in the paper.

### 18. Low — Microdisc design is faithful but its rim is visually misleading

**File and place.** `assets/showcase-data.js` line 858 onward, `microdisc`, disc layers and stem height.

**Problem.** The ribbed toolpath rim and rectangular central patch can be mistaken for features of the actual resonator.

**Evidence.** [Schell et al. (2013), Fig. 1, p. 2 and Methods on p. 4](https://www.nature.com/articles/srep01577.pdf) give a 20 µm disc, thickness about 1.2 µm and 10 µm stem diameter. All three are in the script. The 4 µm stem height is identified as chosen. The SEM shows a smoother rim. The nanodiamond-functionalized resist is central to the emitter application. The local simulated disc thickness was about 1.44 µm in finding 7.

**Suggested fix.** Render a nominal smooth disc separately, preserve the chosen stem label and explain the role of the rim and nanodiamonds. Keep the hatch and computed thickness in the simulation view.

### 19. Low — The fluorescence reference cube is faithful but misses a calibration lesson

**File and place.** `assets/showcase-data.js` line 1005 onward, `test-cube`, and its Developed view.

**Problem.** The page emphasizes the nominal 5 µm side and leaves the difference between design and simulated volume unexplained.

**Evidence.** [Shi et al. (2016), Fig. 2, p. 3](https://www.nature.com/articles/srep31135.pdf) confirm a 5 µm cube without nanodiamonds on silica glass for background fluorescence measurements. The script labels hatching, slicing and power as choices. The developed player reported 135 µm³ versus 5³ = 125 µm³ nominal, an 8% excess in the simulation. The paper's fluorescence excitation settings are separate from writing conditions.

**Suggested fix.** Show both volumes and invite the student to vary hatch spacing or power to investigate dimensional bias. Avoid suggesting that the paper measured this simulated excess.

## What I did not check

- The other 12 showcase reconstructions and their original papers.
- All 355 library summaries, the complete numerical facts database or every legacy citation.
- The full Yang et al. paper behind the reciprocity discussion.
- Every GWL command against Nanoscribe's proprietary DeScribe reference or real controller timing.
- Every objective specification, stage repeatability figure, alignment figure or machine power calibration.
- A vectorial Richards–Wolf calculation with polarization, measured pupil illumination, interfaces and aberrations.
- A full diffraction calculation for the finite module 8 cone, a calibrated reaction–diffusion model, mechanical strength, capillary collapse or experimentally measured shrinkage.
- Real Nanoscribe prints or dimensional metrology on newly fabricated structures.
- Every control combination, Safari, Firefox, a physical phone, hardware GPU performance, screen readers or a formal accessibility audit.
- A complete review of modules 16–18, the dashboard or the library interface.
- A controlled comparison with the previous animation build or a learner study with new PhD students.
