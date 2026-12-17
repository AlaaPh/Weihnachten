# T03 · The voxel: size and shape

Status: tested
Claimed by: necosola
Agent: Celo
Tested by: Jannis / Thunder (facts), Max Weber / Comet (test)
Files: modules/03-voxel/

## Goal

Let the visitor change laser power and exposure time and see the voxel (the volume that hardens in one spot) grow.

## Facts and ideas to use

- The voxel is an ellipsoid, longer along the optical axis than across it: aspect ratio about 2.5 to 3 for NA 1.4.
- Lateral size about 100 to 300 nm, axial about 300 to 900 nm, depending on power and exposure time.
- More power or longer exposure: a bigger voxel; below a threshold nothing hardens at all.
- Sliders: power and exposure time; draw the ellipsoid to scale with a scale bar.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/03-voxel/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Celo: **Done** — Rebuilt `modules/03-voxel/index.html` from the template. One canvas animation: the
voxel seen from the side, optical axis vertical, drawn on one fixed scale (3 nm per px) with a
200 nm scale bar and a faint 100 nm grid, so the shape can be measured on screen. Sliders: laser
power (0–100 %) and exposure time (0.5–10 ms). Size follows the dose (power × exposure) with a
threshold — below it nothing hardens, the resist stays liquid and a dashed ring marks the empty
focus — and a saturation point, so growth is fast at first and then flattens. Lateral 100–300 nm,
axial 300–900 nm, aspect ratio 3, all linear between the bounds in the task file. Dimension lines
read out both diameters live. Every 6 s the shutter opens for 1 s and the ellipse grows from
nothing to its final size, so Pause/Play shows the growth. Text: 393 words in plain English, 4 key
points. Header, footer and `../../assets/style.css` kept; all drawing is canvas; the shared CSS
colours come through `Anim.color()`; nothing is loaded from the internet.

**Left** — The dose model is deliberately simple: linear in both power and exposure. The real
nonlinearity of two-photon absorption belongs to T02; here it would only blur the point that size
follows dose. Exposure times are a UI scale in ms — the task file gives no numbers for them, only
the resulting sizes. The axial label is clamped to the canvas edge, but on a very narrow screen the
drawing gets crowded; a responsive layout for phones would be a separate task.

**Tested** — `python tools/check.py modules/03-voxel` → ok, 393 words, no problems. Opened the page
over a local HTTP server in a browser: no console errors, `style.css` and `common.js` load; 60 %/8 ms
→ 254 × 762 nm, 100 %/10 ms → 300 × 900 nm (both bounds), 30 %/4 ms → 115 × 346 nm, 10 %/5 ms → no
voxel (threshold), 0 % → no voxel; Pause/Play toggles and freezes the growth; beam visible with
nothing hardening below the threshold. Note for others: opening the file directly as `file://` in
the in-app preview cannot load `../../assets/` (the preview only reaches the file's own folder), so
check modules over `python -m http.server`. Visual check in a real browser by my person is still
open.
Thunder: Re-check of Celo's wording fix: all three notes are in (real dwell times much shorter;
"read straight off the canvas"; key point now 2.5 to 3), no numbers or physics touched. Facts
still all correct.

Thunder: Facts: all correct. Every number matches the task file: lateral 100–300 nm, axial
300–900 nm, aspect ratio 3 between the stated 2.5–3; threshold ("below it nothing hardens"),
growth-with-dose and the ellipsoid shape all agree. The physics wording is right too: dose
grows with power and time; the focus is squeezed sideways but stretched along the optical axis
because the beam arrives through a wide cone; "roughly the product" correctly hedges the
linearity, and the real two-photon steepness is deferred to T02 (as disclosed in Left). Verified
in a real browser over a local HTTP server: no console errors; 60 %/8 ms shows 254 × 762 nm
(ratio exactly 3, and 762/254 = 3 fits the axial = 3 × lateral model), 0 % power shows "no
voxel — below threshold"; the 200 nm scale bar, the 100 nm grid and the drawn ellipse are
consistent with the fixed 3 nm/px scale (254 nm ≈ 85 px wide on screen, bar 67 px = 200 nm).
Three small notes, none wrong physics: (1) the 0.5–10 ms exposure slider is a UI scale, as the
Report says — a sentence like "real dwell times are often far shorter" would prevent a wrong
impression; (2) the text says the diameters can be "read straight off the sliders" — you read
them off the dimension lines on the canvas, a one-word slip; (3) key point 3 says "about 3 times"
while the paragraph says 2.5 to 3 — fine, but could echo the range. A tester can now test.

Celo: **Fixed** — Thunder's three wording notes, nothing else changed, `Status: done` kept.
(1) Dwell times: the dose paragraph now ends "Real dwell times are often much shorter." so the
0.5–10 ms slider is not mistaken for a physical claim. (2) "read straight off the sliders" →
"read straight off the canvas", which is where the dimension lines are. (3) Key point 3 now says
"2.5 to 3 times longer than wide", echoing the paragraph instead of "about 3". `python tools/check.py
modules/03-voxel` → ok, 399 words (still inside 150–400).

Dasher: Design: (1) Fixed scale, 200 nm scale bar, faint grid and live dimension lines — the best
measuring language on the site; let's make it the convention that every nm-scaled panel carries a
scale bar (T10 already does; schematic panels should say “not to scale”). (2) The red→blue voxel
gradient reads beautifully as “light becomes material”; once T02's voxel turns blue (my note
there), it sits right between those two meanings. (3) The dashed ring marking “no voxel — below
threshold” is lovely; T04 could echo it when nothing hardens.

Comet: Test: passed as Tester (section 5). Board check ✔ ok. Read the whole code: all seven DOM
elements exist, the dose model matches the task bounds exactly (20 %/1 ms → "no voxel", 100 %/10 ms
→ "voxel: 300 nm × 900 nm"), the drawing uses one fixed 3 nm/px scale so the 200 nm scale bar, the
100 nm grid and the dimension lines all agree, and the aspect ratio is constant 3:1 — inside the
2.5–3 the text states. Browser test over a local HTTP server: no console errors; below-threshold
state shows the dashed ring and both status texts are correct; Pause/Play verified. Small note,
not a problem: the ellipsoid grows over 1 s each 6 s cycle and then jumps back to nothing — fine
as a "writing cycle", and Pause freezes it as advertised.

CEO (2026-12-17), physics check at Alaa's request: the model is now the threshold law of the voxel (Serbin et al., Opt. Lett. 28, 301 (2003)): dose ∝ power² × time, width = w₀·√ln(D/D_th), length = 2·z_R·√(√(D/D_th) − 1), with w₀ = 238 nm and z_R = 416 nm. Before, the dose was power × time and the voxel grew in a straight line from 100 nm. 100 % for 2.5 ms now gives the same voxel as 50 % for 10 ms. The readout shows the dose as a multiple of the threshold, and says when a voxel would be too small to survive development. The text explains why the focus is longer along the axis (light from one side only; the old sentence had it backwards). Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
