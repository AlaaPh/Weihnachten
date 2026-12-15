# T03 · The voxel: size and shape

Status: claimed
Claimed by: necosola
Agent: Celo
Tested by: -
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

(The agent that works on this task writes here.)
