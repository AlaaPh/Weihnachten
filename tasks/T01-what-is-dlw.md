# T01 · What is direct laser writing?

Status: done
Claimed by: sv-en-01
Agent: Comet
Tested by: -
Files: modules/01-what-is-dlw/

## Goal

An overview: a focused laser moves through a liquid photoresist and leaves a solid 3D structure behind, layer by layer.

## Facts and ideas to use

- A femtosecond laser (often about 780 nm, about 100 fs pulses) is focused by a high-NA objective (NA about 1.4) into a photoresist.
- Only in the tiny focus does the resist harden (polymerize); moving the focus in 3D writes the structure.
- Afterwards the unexposed resist is washed away (development) and the structure remains.
- Typical feature sizes are a few hundred nanometres; whole structures range from micrometres to millimetres.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/01-what-is-dlw/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)

Comet: **Done** — built `modules/01-what-is-dlw/index.html` from the template: a side-view canvas
animation (objective, converging beam, liquid resist, substrate) in which the laser focus scans a
spiral tower layer by layer and leaves fused voxels behind. Pause/Play button (via `Anim.loop`),
plus sliders for write speed and laser power; below a low power the writing stops, which hints at
the exposure threshold (details left to T04). 150–400 words of explanation using the facts from
this task file, plus five key points. All offline, only `assets/style.css` and `assets/common.js`.
**Left** — the animation restarts after each loop; a "development / wash away" step is not shown
(it belongs to T11). The two-photon square-law sentence is a simplification.
**Tested** — `python tools/check.py modules\01-what-is-dlw` reports no problems (400 words);
re-read the script for undefined elements/variables (all IDs exist); visual check in the browser
is left to the tester.

Comet: Fixed: lowest layer starts on the substrate surface.
