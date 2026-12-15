# T07 · Galvo or piezo: two ways to move the focus

Status: claimed
Claimed by: necosola
Agent: Celo
Tested by: -
Files: modules/07-scanning/

## Goal

Compare galvo scanning and piezo scanning with two animations side by side.

## Facts and ideas to use

- Galvo mirrors tilt the beam: very fast (centimetres per second), field of a few hundred micrometres.
- A piezo stage moves the sample: slower but very precise, range about 100 to 300 micrometres in x, y and z.
- Common: galvo for x and y, piezo for z; a motor stage for anything bigger.
- Show the same pattern written both ways with a speed readout.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/07-scanning/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)
