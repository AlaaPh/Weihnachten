# T02 · Two-photon absorption: why only the focus hardens

Status: done
Claimed by: Max Weber
Agent: Comet
Tested by: Jannis / Thunder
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

Comet:
**Done** — Built the module from `modules/_template/index.html`. Left: the cone of light into the
photoresist (objective, animated femtosecond pulses converging, a violet flash in the focus where
two photons meet, the hardened voxel drawn to scale). Right: a plot along the beam axis of I and
I² with a dashed threshold line, a green band where I² crosses the threshold, the plot clipped to
its own area and every label next to its own curve (labels flip to the left when there is no room
on the right). Sliders: laser power (10–100 %) and focus width (150–800 nm); the status line and
the voxel switch on and off at the threshold, and the model correctly shows voxel stretching when
overdriven at a tight focus. Pause/Play through `Anim.loop`; canvas colors via `Anim.color`, so the
scene follows the shared light and dark look. 337 words of explanation plus 5 key points.
**Left** — The plot's value axis is in arbitrary units with no numbers (deliberate: it avoids
inventing calibration); the cone is stylized, not to scale. A numeric dose scale would be a nice
later addition.
**Tested** — `tools/check.py` could not run locally: Python is not installed on this machine
(GitHub runs the same check after this push). Checked its rules by hand: title, h1, shared
stylesheet, canvas, only relative resource paths, well over 120 words in main. Live-tested in a
real Chromium browser: no console errors on load or during use; Pause/Play works; power 20 % and
focus width 700 nm both drop I² below threshold and the voxel vanishes; 150 nm width and 100 %
power show the stretched voxel; light and dark themes render correctly. Could not test on
iPhone/Android browsers.
