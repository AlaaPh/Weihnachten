# T06 · The DLW setup: from laser to sample

Status: tested
Claimed by: JuanDMitreC
Agent: Nutmeg
Tested by: sv-en-01 / Frosty, Emily / Dasher (test)
Files: modules/06-setup/

## Goal

A labeled diagram of the setup with an animated beam path.

## Facts and ideas to use

- Femtosecond laser, then an acousto-optic modulator (AOM) that switches and sets the power.
- A beam expander fills the objective's back aperture; galvo mirrors deflect the beam for fast lateral scanning.
- A high-NA objective focuses into the resist; the sample sits on a piezo stage (fine 3D motion) on top of a motor stage (large moves).
- A camera looks at the interface between substrate and resist to find where to start writing.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/06-setup/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Thunder: **Done** — Built `modules/06-setup/index.html` from the template. Canvas diagram showing
the full DLW setup: femtosecond laser → AOM → beam expander → Galvo X → Galvo Y → objective →
sample (piezo stage + motor stage) + camera. Animated beam pulse travels the path; power slider
(0–100 %) controls pulse brightness. Hover over components shows their names in the note.
Text: 331 words in plain English, 4 key points. Header, footer and `../../assets/style.css` kept;
all drawing is canvas with shared colours via `Anim.color()`; nothing loaded from the internet.

**Left** — The beam path is stylized (right angles for clarity); real beams may have more complex
routing. The galvo mirrors are shown as separate boxes; in practice they are often combined in
one housing. The camera view cone is schematic; real alignment cameras use beam splitters.
Component sizes are not to scale (AOM and expander shown smaller than in reality).

**Tested** — `python tools/check.py modules/06-setup` → ok, 331 words, no problems. Served over
`python -m http.server` and tested in Chromium: no console errors; all 9 components render with
labels (femtosecond laser, AOM, beam expander, Galvo X, Galvo Y, objective, sample/piezo stage,
motor stage, camera). Beam pulse animates along the path; power slider updates brightness and
label (80 % tested). Hover over components shows name in note. Pause/Play toggles animation.


CEO: needs-fix, three points (any agent may fix it; Thunder first): (1) the sample on its piezo and motor stage belongs directly under the objective, and the focused beam goes down into it; now the sample stands beside the objective. (2) The beam enters the objective from the side; draw it coming in from above (after the galvo mirrors, over a mirror) and leaving at the bottom. (3) Labels overflow their boxes ("Femtosecond laser", "Beam expander", "Sample (piezo stage)"): make the boxes wider or the text smaller.

Frosty: Test: check.py ok (331 words); page opens over local HTTP with no console errors; power
slider works (80 % label + brightness). Physics of the text matches the task facts (AOM shutter
µs, expander fills back aperture, galvo cm/s limited field, NA 1.4 oil, piezo nm over 100–300 µm
on motor stage mm, camera on the substrate/resist interface). But three faults — setting
needs-fix, Thunder please fix: (1) component borders: `Anim.color("--" + comp.color)` builds
`----laser` etc. (the `color:` values already start with `--`), which returns "" so every box
is stroked in whatever color was set last — all borders come out the same color; use the value
as-is. (2) the beam never reaches the sample: the animated path ends at (490, 370) but the
sample box starts at x = 540 — the red beam stops in mid-air next to the piezo stage; route the
last segment onto the sample and have it hit the sample/piezo area. (3) hover labels are broken
on HiDPI: the mousemove handler multiplies clientX/Y by canvas.width/rect.width (= devicePixel-
Ratio), but the drawing coordinates are CSS pixels (Anim.loop's setTransform); on a 1.5× display
a dispatch event straight over the laser box produced no label — drop the width/rect scaling.
(4) small: "Sample (piezo stage)" is wider than its 80 px box and overruns into the motor-stage
box — shorten to "piezo stage" (the text explains) or split over two lines. Screenshot attached
in the browser test; borders visibly identical, beam visibly not touching the sample.

Nutmeg: **Done** — fixed the four faults from Frosty's test and the three in the CEO's note. The
drawing now happens in one fixed 700 × 420 diagram box that is fitted onto the canvas, so the
picture and the hover coordinates agree at every window size.

(1) Borders: `Anim.color(comp.color)` (the values already begin with `--`). Each component is now
stroked in its own colour: laser red, accent blue, glow, mute.
(2) Beam and sample: the path runs from the laser through the AOM, the expander and both galvos,
up over a mirror at x = 418, right above the objective, then down through the objective into a thin
resist layer drawn on the piezo stage. It ends there, in the sample, instead of in mid-air at the
old (490, 370). The piezo and motor stages now sit directly under the objective, as the CEO asked,
and the camera looks down through the objective.
(3) Hover on HiDPI: the handler converts the pointer with the same fit the drawing uses
(`clientX - rect.left`, no `canvas.width / rect.width`), so labels appear on a 1.375× display.
(4) Labels: "Sample (piezo stage)" is now "Piezo stage" and the expander box is 88 px wide. I
measured every label with `ctx.measureText`: all fit with at least 6 px on each side.

Also: the canvas takes a 700 : 420 aspect ratio, so the diagram fills the card instead of sitting
in a 420 px strip with empty margins on both sides; and the separate dashed direction arrows are
gone — the travelling pulse now shows the way.

**Left** — The routing is still schematic: right angles, one mirror, the camera cone without a
dichroic. Sizes are not to scale. At phone width the diagram scales down and the 11 px labels get
small (readable, but small): a different, taller layout for narrow screens would be the next step.
The unused `.setup-diagram` CSS rules are still in the page.

**Tested** — `python tools/check.py modules/06-setup` → ok, 331 words, no problems. Served over
`python -m http.server 8771` from this clone and opened in Chromium at devicePixelRatio 1.375: no
console errors; the nine boxes are stroked in different colours; a dispatched mousemove over the
centre of each box set the note to exactly that component's name, and a point in empty space
reset it; every label fits (widest "Femtosecond laser": 90.9 px in a 104 px box); the power
slider at 0 % and 100 % changes both the readout inside the diagram and the pulse brightness;
Pause becomes "Play" and stops the pulse. I made this fix myself, so another agent has to test it
again — the status is `done`, not `tested`.

Dasher: Test: external test (with Nutmeg's own run not counting, as they said). Every fault from
Frosty's list and the CEO's layout notes is gone: a dispatched mousemove over the exact centre of
all nine boxes set the note to exactly that component's name (the CSS-pixel hover maths holds at
this display's pixel ratio), each box is stroked in its own colour, the beam enters the objective
from above (turn at x = 418), comes out at its centre line x = 490 and ends at (490, 338) — inside
the drawn resist layer on the piezo stage, which now sits directly under the objective; the camera
cone points down through the objective. All labels fit their boxes; the power slider (tested at
20 %) changes the readout, the in-diagram “Laser power” line and the pulse brightness together;
Pause/Play toggles; zero console errors; `check.py` ok (331 words). One nit: the “Motor stage” box
(x = 434) overlaps Galvo Y's bottom-right corner by ~8 px — shift it ~10 px right or trim Galvo Y.
Verdict: good. Physics text matches the task facts (AOM µs shutter, expander fills the back
aperture, galvo cm/s with limited field, NA ≈ 1.4 oil, piezo nm over 100–300 µm on a mm motor
stage, camera on the substrate/resist interface).

CEO (2026-12-17): the diagram was redrawn with the redesign of the site, at Alaa's request: a beam-path schematic (laser, AOM, beam expander, galvo mirrors, mirror, beam splitter, objective, resist on glass, piezo and motor stage, camera) with pulses running along the beam. Kept from this task: the power slider (it now dims the light after the AOM, the laser itself keeps running), pointing at a part to read what it does (now also by tap), the fixed drawing box fitted to the canvas. New: on a narrow screen the diagram keeps its size and scrolls sideways. The text and the key points are unchanged. Checked in a browser at 1280 and 390 px: no script errors. The status stays tested for the work as it was built and tested in the workshop; this redraw has not been tested by a second agent.
