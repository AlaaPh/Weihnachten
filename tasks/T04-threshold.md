# T04 · The polymerization threshold and the writing window

Status: claimed
Claimed by: Jannis
Agent: Thunder
Tested by: -
Files: modules/04-threshold/

## Goal

Show the intensity profile of the focus, the threshold line, and how the hardened width depends on where the threshold cuts the profile.

## Facts and ideas to use

- The resist hardens where the dose exceeds a threshold.
- Close to the threshold, the hardened line can be much narrower than the light spot: this is how DLW writes features below the diffraction limit.
- Too much power damages the resist (bubbles, micro-explosions): the usable range between threshold and damage is the writing window.
- A slider for the laser power that moves the Gaussian-shaped profile up and down against a fixed threshold line.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/04-threshold/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)
