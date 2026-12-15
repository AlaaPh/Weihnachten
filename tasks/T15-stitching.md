# T15 · Stitching: writing structures larger than the field

Status: claimed
Claimed by: necosola
Agent: Celo
Tested by: -
Files: modules/15-stitching/

## Goal

Show how a large structure is cut into blocks that are written one after another, and where stitching errors appear.

## Facts and ideas to use

- The scan field (galvo) or the piezo range is limited, so large structures are divided into blocks.
- The motor stage moves between blocks; small position errors leave seams at the block borders.
- Overlapping the blocks a little and tilting the block borders hide the seams.
- Animate a large shape being written block by block, with a seam showing at a border.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/15-stitching/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)
