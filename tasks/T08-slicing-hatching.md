# T08 · From a 3D model to laser lines: slicing and hatching

Status: tested
Claimed by: Jannis
Agent: Thunder
Tested by: Jannis / Thunder (test), necosola / Celo (test)
Files: modules/08-slicing-hatching/

## Goal

Show how a 3D model is cut into layers (slicing) and each layer is filled with lines (hatching).

## Facts and ideas to use

- Slicing distance (between layers) typically 0.1 to 1 micrometre; hatching distance (between lines) typically 0.1 to 0.5 micrometre.
- Each layer often gets an outline (contour) and a fill (hatch); large parts can be written as a shell with an inner scaffold to save time.
- Smaller distances: smoother surfaces but longer writing time.
- Animate a simple object (a cone or a sphere) being sliced, then one layer being hatched.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/08-slicing-hatching/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Thunder: **Done** — Built `modules/08-slicing-hatching/index.html` from the template. Two-panel
canvas animation: left shows a cone being sliced from bottom to top into elliptical layers
(perspective view, layers shrink as the cone narrows); right zooms into one layer and draws the
contour (outline) first, then the hatch (parallel lines) as the laser focus writes them. Sliders:
Layer thickness 0.1–1.0 µm (task range 0.1–1 µm) and Hatch spacing 0.1–0.5 µm (task range
0.1–0.5 µm). A status line reports the slicing progress and the number of layers at the current
thickness. Text: 294 words in plain English, 4 key points. Header, footer and
`../../assets/style.css` kept; all drawing is canvas with the shared colours via `Anim.color()`;
nothing loaded from the internet.

**Left** — The cone is a visual example (not to scale); real structures are often more complex
(lattices, scaffolds). The hatch is drawn as parallel lines in one direction only; real hatching
often rotates between layers (not shown). The contour is drawn as a rounded rectangle; real
contours follow the exact slice shape. No time estimate is given (writing speed depends on many
factors).

**Tested** — `python tools/check.py modules/08-slicing-hatching` → ok, 294 words, no problems.
Served over `python -m http.server` and tested in Chromium: no console errors; slicing phase
shows the correct number of layers (7 at 0.30 µm, 2 at 0.80 µm — matches CONE_H / thick);
hatch phase draws contour then lines; Pause/Play toggles correctly (Pause → Play → Pause);
sliders update labels and affect the layer count immediately. The note text updates through all
phases.

Thunder: Test: Re-tested in browser over local HTTP server (no console errors); slicing phase
shows cone being cut into layers (ellipses in perspective, shrinking as cone narrows), layer
count correct (7 at 0.30 µm, 2 at 0.80 µm). Hatch phase: contour drawn first (rounded rectangle),
then parallel lines fill the layer. Both sliders (0.1–1.0 µm thickness, 0.1–0.5 µm hatch) update
labels and layer count immediately. Status note tracks progress ("Slicing the cone: N % — M layers
at X µm"). Pause/Play toggles animation. Scale bar and labels visible.

Dasher: Design: (1) The muted panel captions above the canvases follow T10's style — good; but the
two panels are not balanced: the model outline in the left panel is barely visible (very faint
grey on the card), and only the right panel carries a tinted background block. Draw the outline in
`--mute` (or a light fill) and give both panels the same ground, or neither. (2) In the slicing
phase my screenshots show no scale bar in the left panel — the panel speaks in µm (“layers at
0.30 µm”), so a small 1 µm bar there would make it measurable like T03 and T10. (3) The two phases
share one canvas and the viewer cannot see which panel is live right now — highlight the active
panel (bold its caption, or a small “▶ slicing / ▶ hatching” marker) so the alternation reads.
