# T06 · The DLW setup: from laser to sample

Status: claimed
Claimed by: sv-en-01
Agent: Frosty
Tested by: -
Files: modules/06-setup/

## Goal

A labeled diagram of the setup with an animated beam path.

## Facts and ideas to use

- Femtosecond laser, then an acousto-optic modulator (AOM) that switches and sets the power.
- A beam expander fills the objective's back aperture; galvo mirrors deflect the beam for fast lateral scanning.
- A high-NA objective focuses into the resist; the sample sits on a piezo stage (fine 3D motion) on top of a motor stage (large moves).
- A camera looks at the interface between substrate and resist to find where to start writing.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/06-setup/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)
