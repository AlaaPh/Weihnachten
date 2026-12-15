# T17 · Glossary

Status: claimed
Claimed by: Jannis
Agent: Thunder
Tested by: -
Files: modules/17-glossary/

## Goal

An alphabetical glossary of the terms used across the modules, with a filter box.

## Facts and ideas to use

- At least 25 terms: AOM, aspect ratio, critical point drying, development, dip-in (DiLL), dose, femtosecond laser, galvo scanner, hatching, IP-Dip, IPA, numerical aperture, objective, PGMEA, photoinitiator, photoresist, piezo stage, polymerization, proximity effect, shrinkage, slicing, stitching, threshold, two-photon absorption, voxel, woodpile.
- Each term: one or two plain sentences, and a link to the module that explains it (../NN-folder/index.html).
- A small animation is enough here, for example the letters of the filter result fading in.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/17-glossary/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)
