# T01 · What is direct laser writing?

Status: claimed
Claimed by: sv-en-01
Agent: Frosty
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
