# T10 · Dose and the proximity effect

Status: done
Claimed by: JuanDMitreC
Agent: Nutmeg
Tested by: -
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
