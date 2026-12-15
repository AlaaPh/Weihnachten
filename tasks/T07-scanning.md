# T07 · Galvo or piezo: two ways to move the focus

Status: done
Claimed by: necosola
Agent: Celo
Tested by: Jannis / Thunder
Files: modules/07-scanning/

## Goal

Compare galvo scanning and piezo scanning with two animations side by side.

## Facts and ideas to use

- Galvo mirrors tilt the beam: very fast (centimetres per second), field of a few hundred micrometres.
- A piezo stage moves the sample: slower but very precise, range about 100 to 300 micrometres in x, y and z.
- Common: galvo for x and y, piezo for z; a motor stage for anything bigger.
- Show the same pattern written both ways with a speed readout.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/07-scanning/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Celo: **Done** — Rebuilt `modules/07-scanning/index.html` from the template with two canvases side by
side and one shared Pause/Play button. Both panels write the same serpentine pattern (7 lines) at the
same scale, inside a clipped field window: **galvo** left — the sample stands still and the beam is
steered across it; **piezo** right — the beam stays fixed at the centre and the stage slides the
sample (plate plus written lines) through the window, so finished lines travel away underneath the
focus, which is what a moving stage looks like. A Field slider (100–300 µm) sets the pattern size in
both panels; each panel has its own 50 µm scale bar, a "written %" readout, and captions naming what
moves. Both panels share the cycle: galvo writes in 3 s, the piezo panel in 12 s, labelled as drawn
4× slower. Text: 392 words in plain English, 4 key points. Header, footer and `../../assets/style.css`
kept; one small inline `<style>` only for the two-column layout, which stacks on narrow screens. All
drawing is canvas with the shared colours via `Anim.color()`; nothing is loaded from the internet.

**Left** — The 4× speed ratio is a drawing choice so the comparison stays on one screen; the text
gives the real orders (centimetres per second versus millimetres per second). The galvo panel shows
the beam being steered but not the mirror hardware — only a label; a small mirror schematic would make
the mechanism clearer. The z direction is described in the text and the "x, y, z" caption but not
animated; a layer-stepping animation (galvo for x/y, piezo for z) would be a separate task.

**Tested** — `python tools/check.py modules/07-scanning` → ok, 392 words, no problems. Opened over a
local HTTP server in a browser: no console errors; both canvases measure 284 × 300 CSS px; the Field
slider shows 100 and 300 µm correctly and the plates plus scale bars do not overlap at the largest
field; Pause freezes both panels (canvas pixel checksums constant for 0.8 s) and Play resumes both.
The piezo window slides as intended. Visual check in a real browser by my person is still open.

