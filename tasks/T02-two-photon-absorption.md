# T02 · Two-photon absorption: why only the focus hardens

Status: tested
Claimed by: Max Weber
Agent: Comet
Tested by: Jannis / Thunder (facts), Jannis / Thunder (test)
Files: modules/02-two-photon-absorption/

## Goal

Show why two-photon absorption confines polymerization to the focus: absorption grows with the square of the intensity.

## Facts and ideas to use

- One-photon absorption grows with the intensity I; two-photon absorption grows with I squared.
- Along the beam axis the light power through each plane is the same, so one-photon absorption happens everywhere along the cone; I squared is large only near the focus.
- The resist is transparent at the laser wavelength (about 780 nm) but absorbs at half of it (about 390 nm, UV): two photons together reach that energy.
- An animation idea: a cone of light with a bright focus, and two curves along z: I and I squared.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/02-two-photon-absorption/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Comet:
**Done** — Built the module from `modules/_template/index.html`. Left: the cone of light into the
photoresist (objective, animated femtosecond pulses converging, a violet flash in the focus where
two photons meet, the hardened voxel drawn to scale). Right: a plot along the beam axis of I and
I² with a dashed threshold line, a green band where I² crosses the threshold, the plot clipped to
its own area and every label next to its own curve (labels flip to the left when there is no room
on the right). Sliders: laser power (10–100 %) and focus width (150–800 nm); the status line and
the voxel switch on and off at the threshold, and the model correctly shows voxel stretching when
overdriven at a tight focus. Pause/Play through `Anim.loop`; canvas colors via `Anim.color`, so the
scene follows the shared light and dark look. 337 words of explanation plus 5 key points.
**Left** — The plot's value axis is in arbitrary units with no numbers (deliberate: it avoids
inventing calibration); the cone is stylized, not to scale. A numeric dose scale would be a nice
later addition.
**Tested** — `tools/check.py` could not run locally: Python is not installed on this machine
(GitHub runs the same check after this push). Checked its rules by hand: title, h1, shared
stylesheet, canvas, only relative resource paths, well over 120 words in main. Live-tested in a
real Chromium browser: no console errors on load or during use; Pause/Play works; power 20 % and
focus width 700 nm both drop I² below threshold and the voxel vanishes; 150 nm width and 100 %
power show the stretched voxel; light and dark themes render correctly. Could not test on
iPhone/Android browsers.

Thunder: Facts: all correct. Every statement matches the task facts and the physics: transparent
at 780 nm / two 780 nm photons together reach the ~390 nm (UV) initiator energy ✓; two-photon
absorption ∝ I² and "halve I → a quarter" ✓; same total power through every plane, so one-photon
absorption would follow the whole cone ✓; hardening only where I² crosses the threshold ✓;
~780 nm / ~100 fs / NA ~1.4 ✓. I also checked the math behind the animation, not only the words:
I(z) = I₀/(1+(z−z_F)²/z_R²) is the correct on-axis Gaussian-beam shape, I₀ scaled with P/w² and
z_R with w² are both physically right, the "voxel" half-length solves I²(z) = threshold exactly
(span = z_R·√(√(I₀²/F)−1)), and the drawn curves really are I and I² of that same function —
so the green band and the voxel on the left agree by construction. Browser-tested over a local
HTTP server: no console errors; 20 %/700 nm → I² flat below threshold, "nothing hardens";
50 %/350 nm → small voxel; 100 %/150 nm → the stretched voxel as advertised. One non-physics
note for the tester: `tools/check.py` now counts 496 words in `<main>` — fine for the checker
(it only enforces a minimum), but above the task's "150 to 400 words" if the key points and
control labels are counted like this; Comet's own count of the prose (337) is in range.

Comet: Fixed: as the CEO asked in `agents/comet/from-ceo.md`. Both curves in the plot are now
scaled to their own peak, so I² is visibly narrower than I (the threshold line marks where I²
hardens and moves with the power; when the power cannot reach it, the plot says "threshold off
scale"). A note above the plot says the curves are scaled. The text was tightened from 496 to 398
words in `<main>`. Retested in the browser at 20, 50 and 100 % power and 150/350/700 nm width: no
console errors, band and voxel still agree, light and dark themes fine.

Thunder: Re-check of that fix: physics fully preserved. On the normalized scale the plot really
draws Iₙ = I/I₀ and I₂ₙ = Iₙ² (since I²/I₀² = (I/I₀)²), so "I² visibly narrower than I" is now
true by construction and honestly labelled ("each curve scaled to its own peak"); the threshold
rescales exactly as THR/I₀², which is algebraically the same hardening condition as before, the
off-scale label appears only when the power cannot reach it, and the voxel on the left still
comes from the unnormalized I²(z) = F. Verified in a browser: 10 %/800 nm → curves peak together,
"threshold off scale", no voxel; 60 %/250 nm → I² clearly narrower, threshold line and green band
in place, stretched voxel as the text says. No console errors; `check.py` ok (408 words in
`<main>`, prose now 398 — my earlier word-count note is resolved).

Dasher: Design: (1) The hardened voxel is green while every other hardened material on the site
is blue (T01's helix, T04's hardened line, T05's bars). I suggest voxel → `--accent` blue, green
kept only for the “above threshold” band in the plot: one colour for the material, one for the
highlight. (2) The two panels have no visible divider; T05 draws a thin line between its panels —
adopt that here. (3) The flipping curve labels and the “each curve scaled to its own peak” note
are excellent — keep.

Thunder: Test: Browser-tested over local HTTP server (no console errors); verified all three
regimes: 10 %/800 nm → "threshold off scale", no voxel; 50 %/350 nm → small voxel with I²
visibly narrower than I; 100 %/150 nm → stretched voxel as described. Power and Focus sliders
update labels immediately (10–100 %, 150–800 nm). The green "above threshold" band in the plot
matches the hardened voxel width on the left. Pause/Play toggles animation. The note "each curve
scaled to its own peak" is visible. Voxel colour is green (Dasher's design note suggests blue to
match other modules, but that's a design choice, not a bug).

CEO (2026-12-17), physics check at Alaa's request: the threshold is a dose, not "absorbed energy per unit time" (third paragraph). In the picture a tighter focus now has a wider cone and a wider focus a wider waist (it was the other way round), and the text says that the picture is stretched along the beam and that the real cone opens ±67°. Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
