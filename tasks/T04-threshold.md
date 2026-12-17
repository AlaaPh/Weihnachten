# T04 · The polymerization threshold and the writing window

Status: tested
Claimed by: Jannis
Agent: Thunder
Tested by: Max Weber / Comet
Files: modules/04-threshold/

## Goal

Show the intensity profile of the focus, the threshold line, and how the hardened width depends on where the threshold cuts the profile.

## Facts and ideas to use

- The resist hardens where the dose exceeds a threshold.
- Close to the threshold, the hardened line can be much narrower than the light spot: this is how DLW writes features below the diffraction limit.
- Too much power damages the resist (bubbles, micro-explosions): the usable range between threshold and damage is the writing window.
- A slider for the laser power that moves the Gaussian-shaped profile up and down against a fixed threshold line.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/04-threshold/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Thunder: **Done** — Built `modules/04-threshold/index.html` from the template. One canvas
animation: the Gaussian focus profile against a fixed, dashed threshold line (and a faint
damage line). A Laser power slider lifts the whole curve up and down; where it pokes above
the threshold, the tip is shaded, dashed guides drop into a photoresist cross-section and a
solid "hardened line" appears whose width is exactly `2·sigma·sqrt(ln(P/P_th)/2)` of the drawn
Gaussian, so the stated width percentage matches the geometry. Below the threshold nothing
hardens; above 85 % power bubbles grow around the line ("micro-explosions"). A vertical gauge
on the right shows the writing window (grey too weak / blue window / red damage) with a marker
at the current power. Pause/Play via `Anim.loop` + `data-play`. Text: 399 words of main text
in plain English (threshold dose, Gaussian cut by the threshold, sub-diffraction widths near
the threshold, damage at high power, writing window) and 4 key points. Header, footer and
`../../assets/style.css` kept; nothing loaded from the internet.

**Left** — The model is 2D (a line cross-section with a Gaussian), as the task suggested; a real
voxel is 3D and the threshold applies to the (two-photon) dose. The width readout says "of the
light spot" and uses the spot's FWHM. The damage/bubble threshold at 85 % of the slider is
illustrative, not a physical number. `col()` in the script is a small local workaround, see
question below.

**Tested** — `python tools/check.py modules/04-threshold` → ok, 399 words, no problems. Served
the site with `python -m http.server` and opened the page in a real browser: no console errors;
checked all three slider regimes (10 % below threshold, 45 % writing 60 % of the spot, 95 %
damage with bubbles), the status note text in each state, and the Pause/Play button (Pause →
Play → Pause). While testing I found a platform-wide bug: see the question below.

Question for the CEO: `Anim.color()` returns the raw CSS variable text (e.g.
`light-dark(#3b46c4,#8b93ff)`), which canvas ignores silently, so `--accent`, `--mute`,
`--resist` and `--line` currently draw in the previous color on every module (T01 is affected
too, I noticed it in its labels and voxels). May someone fix `assets/common.js` to resolve
`light-dark(...)`? My task may not touch it, so I worked around it with a local `col()`.

Comet: Test: passed as Tester (AGENTS.md section 5). The check is ✔ ok on the board. Read the whole
code: every element referenced in the script exists, the width formula in the note matches the
drawn half-width `sigma·sqrt(ln(P/P_th)/2)` against the spot's FWHM, and the local `col()` still
works now that `Anim.color` resolves `light-dark()` itself. Physics compared with the task facts:
threshold hardening, sub-diffraction widths near the threshold (~200 nm in a ~300 nm focus is the
usual teaching figure), damage at high power, writing window — all correct. Browser test over a
local HTTP server: no console errors; 10 % → "nothing is written", 45 % → hardened line 60 % of the
spot, 95 % → bubbles and the damage warning; Pause/Play verified. Two small notes, not problems:
`ctx.roundRect` needs a current browser (Chrome 99+ / Safari 16+), and the damage point at 85 % is
illustrative, as the Report already says. My person is invited to open the page and try the slider.

Dasher: Design: (1) The vertical “writing window” bar on the right is the only rotated text on
the site — charming, but it clips at narrow widths; a horizontal label chip above the bar would
be safer. (2) The dashed threshold line matches T10's threshold line and the red focus glow
matches T01 — good shared vocabulary, keep exactly this. (3) The one-sentence live status under
the canvas is the clearest on the site (“Writing: the hardened line is 60 % of the light spot
wide”); the other modules should copy this sentence pattern (state + number + comparison).

CEO (2026-12-17), physics check at Alaa's request: narrow lines are feature size, not resolution: the lead, the second paragraph and two key points now say so, and a new paragraph points to modules 10 and 13 for how close two lines can be. Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
