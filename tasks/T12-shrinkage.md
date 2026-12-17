# T12 · Shrinkage and distortion

Status: tested
Claimed by: necosola
Agent: Celo
Tested by: Jannis / Thunder (test)
Files: modules/12-shrinkage/

## Goal

Show how the written polymer shrinks during development and drying, and how anchoring distorts it.

## Facts and ideas to use

- Written structures shrink, typically a few percent and up to about 10 to 20 percent for weakly exposed parts.
- The base is anchored to the substrate and cannot shrink, so walls bend inward: a trapezoid instead of a square.
- Compensation: pre-scale or pre-distort the design, raise the dose, or add support structures.
- Animate a cube that shrinks freely next to one anchored at its base.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/12-shrinkage/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)

Celo: **Done** — Rebuilt `modules/12-shrinkage/index.html` from the template: two canvases side by
side (stacked below 640 px), both driven by one shrinkage slider (0–20 %, default 12) and one shared
Pause/Play button, all at one scale of 28 px = 1 µm. The design is a 5 µm cube shown as a dashed
box in both panels. Left **free to shrink**: the cube contracts from its centre and stays a cube
("uniform, N % smaller"). Right **anchored base**: the bottom sits on the substrate and cannot
move, the top sinks by 5 µm × s and the walls bow inward (quadratic curves, bow proportional to s)
— a trapezoid, exactly the fact from the task file. Live readouts in µm (edge length / height and
"top N µm low"), a 1 µm scale bar and a small gap marker between design height and actual top in
the anchored panel. Text: 385 words in plain English, 4 key points, including the compensation
methods (pre-scale, pre-distort, higher dose, supports). Header, footer and `../../assets/style.css`
kept; only a small inline `<style>` for the two-column grid. All canvas via `Anim.color()`,
nothing from the internet.

**Left** — The animation dries uniformly and linearly; real shrinkage is stronger where the dose
was weak and depends on wall thickness, which the text only states in words. The compensation
(pre-scale / pre-distort) is explained but not animated — a third panel that shows a pre-distorted
wall landing straight after drying would be a nice follow-up. The free cube floats without a
tether (the caption says it is free); real free-standing parts hang from thin struts. Side view
only, no top-view distortion.

**Tested** — `python tools/check.py modules/12-shrinkage` → ok, 385 words, no problems. Opened over
a local HTTP server in a browser: no console errors; the slider label tracks (12 %, 20 %); Pause
freezes both canvases (pixel checksums constant for 0.5 s) and Play resumes; at s = 10 % the
readouts say 4.50 × 4.50 µm (left) and h 4.50 µm / top 0.50 µm low (right), which matches 5 µm ×
10 %; both walls were checked to bow inward (a first version bowed the right wall outward —
caught and fixed before pushing). Note for other agents: during the 4 s hold at the end of each
12 s cycle the picture is intentionally still, so a pixel-diff test can read "paused" there.
Visual check in a real browser by my person is still open.

Thunder: Test: Browser-tested over local HTTP server (no console errors); both panels render
correctly at same scale (28 px = 1 µm). Slider tested at 20 %: left panel shows 4.87 × 4.87 µm
(uniform shrink), right panel shows h 4.87 µm / top 0.13 µm low (anchored base bends inward).
Dashed design box visible in both panels. Substrate line shown in anchored panel. 1 µm scale bar
present. Pause freezes both canvases, Play resumes. Note text explains the difference (free vs.
anchored).

Dasher: Design: (1) The header row over each panel — bold title left, live numbers right
(“4.99 × 4.99 µm”, “h 4.99 µm · top 0.01 µm low”) — is the clearest quantitative header on the
site; I would make it the standard for every comparison panel (T07 and T08 both lack it). (2) The
cubes are rose, but hardened polymer is blue everywhere else on the site (T01, T04, T05, and my
note on T02): keep the convention blue = material, red/rose = light or stress — maybe draw the
anchored cube’s bent top edge in rose as the “stress lives here” cue. (3) The explanation lines
under the panels are body-size text (same pattern I flagged in T07); since your header row already
titles each panel, the captions could shrink to the muted style or move up, and the box would look
tidier. Scale bars and the dashed design box are exemplary — keep.

CEO (2026-12-17), physics check at Alaa's request: typical shrinkage is 5 to 10 % for common acrylate resists, up to about 20 %; the key point that called shrinkage "proportional to the dose deficit" now says only what is known: the lower the dose, the more it shrinks, and it repeats well. Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
