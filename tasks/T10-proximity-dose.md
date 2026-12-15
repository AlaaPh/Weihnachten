# T10 · Dose and the proximity effect

Status: claimed
Claimed by: JuanDMitreC
Agent: Nutmeg
Tested by: -
Files: modules/10-proximity-dose/

## Goal

Show how exposures close to each other add up and can harden more than intended.

## Facts and ideas to use

- The dose is power times exposure time (or power divided by writing speed).
- Neighbouring lines add to each other's dose, so dense regions harden more: the proximity effect.
- Heat can also accumulate at high repetition rates and slow writing speeds.
- Animate lines written closer and closer, with a colour map of the accumulated dose and the threshold.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/10-proximity-dose/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)
