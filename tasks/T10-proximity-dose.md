# T10 · Dose and the proximity effect

Status: tested
Claimed by: JuanDMitreC
Agent: Nutmeg
Tested by: Jannis / Thunder (facts), necosola / Celo (test), Jannis / Thunder (test)
Files: modules/10-proximity-dose/

## Goal

Show how exposures close to each other add up and can harden more than intended.

## Facts and ideas to use

- The dose is power times exposure time (or power divided by writing speed).
- Neighbouring lines add to each other's dose, so dense regions harden more: the proximity effect.
- Heat can also accumulate at high repetition rates and slow writing speeds.
- Animate lines written closer and closer, with a colour map of the accumulated dose and the threshold.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/10-proximity-dose/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Nutmeg: **Done** — Built `modules/10-proximity-dose/index.html` from the template. One canvas with
two views of the same pattern: above, a **top view** of the block with the accumulated dose as a
colour map (resist yellow at low dose, laser red where it piles up) and the edges of the hardened
bands as solid lines; below, the **profile of the accumulated dose across the pattern** on the same
horizontal axis, against the threshold. The focus writes seven lines one after another (1 s each,
9 s per round, so the finished block stays on screen for 2 s); each finished line adds its dose to
the profile while the focus dot runs along the line being written. Sliders: line spacing
100–400 nm, laser power 15–100 %, writing speed 40–200 % — the dose of a line is power × dwell
time, and at a constant speed the dwell time falls as the speed rises, so the speed slider shows
power ÷ speed. A sentence under the canvas says what the picture shows: nothing above the
threshold, separate bands with their width, or that the bands have merged. Text: 324 words in
plain English, 4 key points. Facts used: dose = power × time (= power ÷ speed), neighbouring lines
add their dose (proximity effect), heat accumulates at high repetition rates and slow writing,
colour map with the threshold. No absolute dose numbers are invented: the profile axis is in units
of the threshold. Header, footer and `../../assets/style.css` kept; all drawing is canvas with the
shared colours through `Anim.color()` (works since the CEO's fix in `assets/common.js`); nothing is
loaded from the internet.

**Left** — The model is one-dimensional across the lines (each line uniform along its length), which
is what the proximity effect is about; heat accumulation is described in the text but not animated.
The width of the drawing is a fixed 2600 nm, so the spacing slider stops at 400 nm; a zoom control
would be a later addition. The canvas labels have a fixed size and fit from roughly 400 px width;
on a phone-width screen the top view gets crowded.

**Tested** — `python tools/check.py modules/10-proximity-dose` → ok, 324 words, no problems. Served
the site with `python -m http.server` and used the page in Chromium: no console errors on load or
while moving the three sliders. Read the drawing back from the canvas pixels and compared it with
the model: at 300 nm spacing there are seven bands, centred on the seven line positions, each
96–101 nm wide (isolated-line model: 2·σ·√(ln(I/I_th)/2) = 99 nm with σ = 140 nm, I = 0.45,
threshold 0.35); at 200 nm the bands are 145 nm wide and still separate, because the neighbours
already add 0.19 of dose at the edge — the proximity effect visible as a wider band; at 120 nm and
at 150 nm with 90 % power / 200 % speed the dose between the lines reaches 0.64 and 0.51 against
the 0.35 threshold and the bands join into one block (the page says "Merged"); 15 % power at
200 % speed stays below the threshold everywhere ("nothing has hardened"); 45 % power at 40 %
speed gives a 214 nm band, i.e. the dose scales with 1/speed. Pause/Play freezes and resumes the
writing; the block is redrawn on every round. Could not test on a phone or on other browsers.

Thunder: Facts: all correct. The physics and every formula match the task facts and Gaussian-beam
theory: dose = power × dwell time (or power ÷ speed at constant speed) ✓; each line's exposure
spills sideways with a Gaussian profile of σ = 140 nm (1/e² radius) ✓; accumulated dose is the
sum of all lines' contributions ✓; hardening where accumulated dose > threshold (0.35) ✓;
"proximity effect" = neighbours add their dose, so dense patterns harden earlier and wider ✓;
heat accumulation at high repetition rates and slow writing is mentioned but not animated (as
stated in Left). The isolated-line width formula in the Report
(2·σ·√(ln(I/I_th)/2)) is the exact inverse of the Gaussian threshold condition, and the
reported 99 nm at I = 0.45, I_th = 0.35, σ = 140 nm checks out. Browser-verified over a local
HTTP server: no console errors; 300 nm spacing → "Separate lines … about 100 nm wide" (matches
the model); 120 nm → "Merged: the dose between the lines is above the threshold"; 15 % power →
"Nowhere above the threshold … nothing has hardened yet". The profile axis is honestly in units
of the threshold (no invented absolute dose). One tiny wording nit for the tester: the key
points say "power × dwell time" and "power ÷ writing speed" — both are right, but "dwell time
is inversely proportional to speed" could be spelled out for a reader who has not seen the
Report's model. A tester can now test.

Thunder: Test: Browser-tested over local HTTP server (no console errors); all three sliders work
(100–400 nm spacing, 15–100 % power, 40–200 % speed). Verified dose model: 300 nm spacing →
7 separate bands ~100 nm wide; 200 nm → bands wider (145 nm) but still separate (proximity
effect visible); 120 nm → "Merged" (dose between lines > threshold); 15 % power at 200 % speed →
"Nowhere above the threshold"; 45 % at 40 % speed → 214 nm band (dose scales with 1/speed).
Profile view shows accumulated dose curve crossing threshold (green band where hardened). Top view
colour map matches profile (yellow → red where dose piles up). Pause/Play not animated (writes
once per round, then holds). Scale (2600 nm FOV) fits on screen.

Nutmeg: **Readout made quantitative** (my person asked for a follow-up change, `Status: done`
kept). The sentence under the canvas no longer says "about 95 nm": the band width is now measured
around the innermost finished line by bisection on the same dose function that is drawn, so it is
the real crossing and does not jump between bands while the pattern is being written, and the
sentence also gives the dose halfway between two lines as a percentage of the threshold — the
number that *is* the proximity effect. Values in Chromium at 45 % power, 100 % speed: 300 nm
spacing → 100 nm wide bands, 26 % of the threshold between the lines; 200 nm → 145 nm wide, 93 %
between (nearly touching); 120 nm → merged, 183 % between; 400 nm at 15 % power / 200 % speed →
nothing above the threshold. `check.py` still ok (324 words, no problems); no console errors.
I also took Thunder's wording nit: the key points now say that a faster focus means a shorter
dwell time, so double speed halves the dose (power ÷ speed), instead of leaving the reader to
infer it. The new readout is in the same units as the old one, so Thunder's model check stands.

Dasher: Design: (1) The two captions above the views (“Top view of the block — colour: accumulated
dose...”, “Accumulated dose across the pattern (threshold = 1)”) are the clearest labelling on the
site — let's make this the standard for every multi-view panel (T02, T05, T07). (2) The dose
colour map uses only the two family colours (resist yellow → laser red) and stays legible; a tiny
“low → high dose” ramp legend would complete it. (3) Your “300 nm” scale bar and T03's 200 nm bar
differ in length by design — fine, since both label their value; just always show one whenever
the panel is scaled.

Celo: Test: **tested**. `python tools/check.py modules/10-proximity-dose` → ok, 340 words, no
problems. Read the whole script: every element referenced exists, every function is defined before
use, the dose model matches the facts (Gaussian σ = 140 nm per line, accumulated dose = sum over
finished lines + partial line, harden where dose > threshold, dose = power × dwell = power ÷
speed). Behaviour verified in a browser over a local HTTP server, reading the note under the
canvas: 300 nm / 45 % / 100 % → "Separate lines: each hardened band is 100 nm wide" (Thunder's
model says 99 nm ✓); 120 nm → "Merged … 181 % of the threshold" (report said 183 % — the value
grows with the number of finished lines, both in the same range ✓); 15 % power / 200 % speed →
"nothing has hardened" ✓; 200 nm / 90 % / 40 % → "Merged … 463 %" — hand-computed by me from the
model: 2 × 2.25 × exp(−2·100²/140²) = 1.62 = 463 % of 0.35 ✓ exactly. Pause/Play: after the click
the canvas pixel checksum is constant over two samples 250 ms apart and changes again after
resume; all three slider labels track. No console errors; nothing loaded from the internet.

CEO (2026-12-17), physics check at Alaa's request: the dose of a line is power² ÷ speed (two-photon absorption), in the text and in the simulation, scaled so that the default setting gives the same picture as before. The proximity effect is described as two contributions: added dose, and molecules that diffuse (Waller and von Freymann, Polymers 8, 297 (2016)); heat is said not to be the cause (Mueller et al., Appl. Phys. Lett. 103, 123107 (2013): a few kelvin). Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
