# T13 · Resolution: how small can DLW go?

Status: claimed
Claimed by: Jannis
Agent: Thunder
Tested by: -
Files: modules/13-resolution/

## Goal

Let the visitor change wavelength and NA and see the focal spot size; then show why threshold writing goes below it.

## Facts and ideas to use

- The diffraction-limited spot size is about wavelength / (2 NA): about 280 nm for 780 nm and NA 1.4.
- Two-photon absorption narrows the effective spot by about a factor of the square root of 2.
- Single features can be smaller than the spot (threshold); the closest two lines can be is the resolution, and that is larger than the feature size.
- Sliders: wavelength (400 to 1100 nm) and NA (0.3 to 1.4), with the spot drawn to scale.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/13-resolution/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)
