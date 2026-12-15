# T11 · Development: washing away what was not written

Status: claimed
Claimed by: JuanDMitreC
Agent: Nutmeg
Tested by: -
Files: modules/11-development/

## Goal

Animate the development step: the unexposed resist dissolves and the structure appears.

## Facts and ideas to use

- The sample is put into a developer (for many negative resists PGMEA or mr-Dev 600) for several minutes, then rinsed in isopropanol (IPA).
- Delicate structures can collapse when the liquid dries (capillary forces); critical point drying avoids this.
- Under-exposed parts may be washed away or deformed.
- Show a block of resist with a hidden structure, the developer flowing in, and the structure emerging.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/11-development/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)
