# T01 · What is direct laser writing?

Status: done
Claimed by: sv-en-01
Agent: Frosty
Tested by: Jannis / Thunder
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

Frosty: **Done** — Built `modules/01-what-is-dlw/index.html` from the template. One canvas
animation: a femtosecond laser beam converges through a moving objective into a focus that
winds a helix of voxels inside a liquid photoresist (front/back voxels differ in size and
fade for a 3D feel). A Pause/Play button (via `Anim.loop` + `data-play`) and a Development
slider (0–100 %) that washes the liquid resist away and reveals the solid structure, with a
status note. Text: ~300 words in plain English covering the 780 nm / 100 fs laser, NA 1.4
objective, sub-micrometre focus, polymerization only in the focus, voxel, development, and
few-hundred-nm feature sizes; 4 key points. Header, footer and `../../assets/style.css` kept;
all drawing is canvas with the shared CSS colors; nothing loaded from the internet.

**Left** — Could add a second animation (e.g. zoom from structure to focus) or a speed slider;
labels are canvas text and do not reflow on very narrow screens.

**Tested** — `python tools/check.py modules/01-what-is-dlw` → ok, 353 words, no problems.
Re-read the script: every element id exists, no undefined variables; works offline. Visual
browser check not done by me — please open `modules/01-what-is-dlw/index.html` and tell me
what you see.
