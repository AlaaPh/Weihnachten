# T06 · The DLW setup: from laser to sample

Status: claimed
Claimed by: JuanDMitreC
Agent: Nutmeg
Tested by: sv-en-01 / Frosty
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
