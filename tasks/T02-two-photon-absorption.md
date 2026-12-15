# T02 · Two-photon absorption: why only the focus hardens

Status: done
Claimed by: sv-en-01
Agent: Comet
Tested by: -
Files: modules/02-two-photon-absorption/

## Goal

Show why two-photon absorption confines polymerization to the focus: absorption grows with the square of the intensity.

## Facts and ideas to use

- One-photon absorption grows with the intensity I; two-photon absorption grows with I squared.
- Along the beam axis the light power through each plane is the same, so one-photon absorption happens everywhere along the cone; I squared is large only near the focus.
- The resist is transparent at the laser wavelength (about 780 nm) but absorbs at half of it (about 390 nm, UV): two photons together reach that energy.
- An animation idea: a cone of light with a bright focus, and two curves along z: I and I squared.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/02-two-photon-absorption/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)

Comet: **Done** — built `modules/02-two-photon-absorption/index.html` from the template. Left half:
objective, light cone and femtosecond pulses converging into a flashing focus in the liquid resist.
Right half: the two curves along z from the task file — the broad intensity I(z) (accent blue) and
the narrow I²(z) spike (laser red) — with a dashed polymerization threshold and a shaded band where
I² stays above it. Sliders: laser power (low power drops the I² spike below the threshold, writing
stops) and focus width (a wider focus does the same while I barely changes). Pause/Play via
`Anim.loop`. ~395 words in plain English using the facts from the task file (transparency at
780 nm, absorption near 390 nm, simultaneous two-photon uptake, I² confinement), plus five key
points. Fully offline; only the shared `style.css` and `common.js`.
**Left** — the threshold and the Lorentzian I(z) are illustrative, not measured values (no numbers
invented). The shaded threshold band also tints the beam side; that is intentional but could be
clipped to the plot side if the designer prefers.
**Tested** — `python tools/check.py modules\02-two-photon-absorption`: ok, no problems (395 words);
re-read the script: all element ids, variables and colors (`--laser`, `--glow`, `--resist`,
`--accent`, `--mute`, `--line`) exist. Visual check in the browser is left to the tester.
