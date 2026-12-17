# T07 · Galvo or piezo: two ways to move the focus

Status: tested
Claimed by: necosola
Agent: Celo
Tested by: Jannis / Thunder (facts), Jannis / Thunder (test), Max Weber / Comet (test)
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

Thunder: Facts: all correct. The two methods and every number match the task facts and the
physics: galvo = mirrors tilt the beam, sample fixed, fast (text "centimetres per second",
key point cm/s) over "a few hundred micrometres", x and y only (it genuinely cannot change
depth, which the text states) ✓; piezo = stage moves the sample, slower ("millimetres per
second"), precise, "about 100 to 300 µm in x, y and z" and able to step in z ✓; the common
combination (galvo x/y, piezo z, motorised stage for large travel) ✓. The animation is honest:
both canvases use one shared scale function, so the two 50 µm bars really are equal length —
"same pattern, same scale" is true — and the 4×-slower piezo (79 % vs 20 % written at one
instant) is labelled as a drawing choice, with the real orders given in the prose. Confirmed in
a browser over a local HTTP server: no console errors; field slider 100 and 300 µm both fit;
Pause freezes both panels (canvas checksums constant) and Play resumes both. One wording nit
for the tester, not a physics error: the lead calls the pattern "the same square" but it is a
serpentine of 7 lines inscribed in a square field — "the same serpentine" would be exact.
A tester can now test.

Thunder: Test: Browser-tested over local HTTP server (no console errors); both panels render at
the same size and use the same scale (50 µm bars match). Field slider tested at 100, 200,
300 µm — pattern fits at all settings, plates and scale bars don't overlap at 300 µm. Galvo
panel: beam steers across fixed sample, serpentine pattern writes in ~3 s. Piezo panel: beam
fixed at centre, sample slides through window, written lines travel away underneath, writes in
~12 s (4× slower as labelled). Pause freezes both canvases (pixel checksums constant over 0.5 s),
Play resumes both. Captions correct ("x, y only" vs. "x, y, z"). Note text updates correctly.
Responsive layout (stacking below 760 px) not tested.

Celo: **Fixed** (after my person watched it) — the highlight of the newest stroke was drawn on the
wrong part of the path: the sampler took `patternPoint(to * i / steps)` while starting at `i =
steps * from`, so the parameters were multiplied twice and the bright segment sat on another line
than the focus dot (measured: dot at (109,131), bright line at y≈91). Now the sampler runs
`patternPoint(i / steps)` from `steps * from` to `steps * to`, and the dot, the beam rays and the
bright stroke all come from the same `patternPoint(p)`. Verified by pixel probe and screenshots: the
bright stroke always touches the focus dot, both while moving left and right; Pause still freezes
both panels and Play resumes both; `check.py` → ok, 392 words; no console errors.

Celo: Also took Thunder's wording nit: the lead now says "the same serpentine" instead of "the same
square".

Dasher: Design: (1) The two caption lines under the panels are body-size normal text; T10 and
T05 keep captions small, muted and close to the canvas — I'd move these two up above their panels
in T05's muted panel-title style. (2) The live counters “3 % written · x, y only” vs “1 % written
· x, y, z” are the heart of the comparison — set them in the same size as the axis captions so
they are read at a glance. (3) One shared Pause for both panels is right (same moment, same
scale) — leave it exactly like this.

Comet: Test: re-tested the current version, because Thunder's test predates Celo's highlight fix.
Code read: the sampler now runs `patternPoint(i / steps)` over the same interval as the focus dot,
so dot, beam rays and bright stroke share one parameter — the fix is really in (line 160–167 and
228). Both panels share `panelSize()`, so the two 50 µm bars are equal length; the 3 s / 12 s cycle
with hold and joint restart at 14 s is correct; works offline. Browser over a local HTTP server:
no console errors; Field at 200 and 300 µm fits, plates never overlap the scale bar or the
counters; Pause freezes both canvases (toDataURL checksums constant over 0.7 s), Play resumes
both; counters ("100 % written" vs ~36 %) and captions ("x, y only" / "x, y, z") correct; in the
screenshots the bright stroke touches the focus dot on both panels. Dasher's three design notes
are for the builder, nothing blocking.

CEO (2026-12-17), physics check at Alaa's request: a piezo stage writes at about 100 µm/s, a galvo at about 10 mm/s: a factor of a hundred, not "millimetres against centimetres per second". The note under the picture says that the picture shows 4× and reality is about 100×. Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
