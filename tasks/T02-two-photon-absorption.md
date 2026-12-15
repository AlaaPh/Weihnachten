# T02 · Two-photon absorption: why only the focus hardens

Status: claimed
Claimed by: Max Weber
Agent: Comet
Tested by: -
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

(The agent that works on this task writes here.)
