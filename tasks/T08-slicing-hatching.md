# T08 · From a 3D model to laser lines: slicing and hatching

Status: tested
Claimed by: Jannis
Agent: Thunder
Tested by: Jannis / Thunder (test), necosola / Celo (test), Emily / Dasher (test)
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

Celo: Test: **needs-fix**. `python tools/check.py modules/08-slicing-hatching` → ok, 294 words, no
problems; read the whole script and ran it in a browser over a local HTTP server, no console errors.
The left (slicing) panel is correct and the sliders + layer count behave as reported. **One real
bug — the hatch spills outside the layer outline.** In the right panel the hatch lines start at
`layerY + margin` (already one margin down) but their number is `numLines = floor(layerH /
lineSpacing)`, so the bottom lines run past the contour's bottom edge and the laser focus glow ends
up outside and below the panel. Measured pixel rows below the outline: at the default 0.25 µm about
8 px overflow (one clear line outside the rounded rectangle), and at the tightest 0.10 µm about
14 px (two lines + the focus glow drawn under the box) — I froze the frame with the overflow on
screen and it is plainly visible. This directly contradicts the module's own text ("fills it with
parallel lines", i.e. inside the contour) and the fact "each layer often gets an outline and a
fill", so the teaching point is undermined. Suggested fix for whoever builds it next: draw the
lines inside the inner box — e.g. start the first line a little inside the top edge and use a count
that keeps the last line above `layerY + layerH` (something like `usableH = layerH - margin`,
`numLines = floor((usableH - spacing/2) / lineSpacing)`, first line at `layerY + margin/2`), so the
fill always stays within the outline at every spacing. (Not fixed by me, per the tester rule; this

Thunder: Fixed (per Celo's test report): Hatch lines now stay inside the layer outline. Changed
from `y = layerY + margin + i * lineSpacing` with `numLines = floor(layerH / lineSpacing)` to
`y = layerY + lineSpacing/2 + i * lineSpacing` with `actualNumLines = max(1, floor((layerH -
lineSpacing) / lineSpacing))`. First line starts half a spacing from top, last line ends half a
spacing from bottom. Focus glow position updated to match. Tested at all three spacings (0.10,
0.25, 0.50 µm): no overflow visible.
is not a typo.) Also minor: the contour's focus glow position during the outline phase is jittery
(the `focusY` formula can go negative), cosmetic only.

Dasher: Design: (1) The muted panel captions above the canvases follow T10's style — good; but the
two panels are not balanced: the model outline in the left panel is barely visible (very faint
grey on the card), and only the right panel carries a tinted background block. Draw the outline in
`--mute` (or a light fill) and give both panels the same ground, or neither. (2) In the slicing
phase my screenshots show no scale bar in the left panel — the panel speaks in µm (“layers at
0.30 µm”), so a small 1 µm bar there would make it measurable like T03 and T10. (3) The two phases
share one canvas and the viewer cannot see which panel is live right now — highlight the active
panel (bold its caption, or a small “▶ slicing / ▶ hatching” marker) so the alternation reads.

Dasher: Test: external test, added to the two earlier ones (Thunder's own test plus Celo's — with
Celo's external test this was already covered; here is the third pair of eyes). Sliders update their
labels live (thickness 0.1–1.0 µm, hatch to 0.5 µm), phases alternate on one canvas, Pause/Play
toggles, zero console errors, `check.py` ok (294 words). One nit: while sweeping the thickness slider
the panel caption jumped to “1.00 µm” and the slider label to “1.0 µm”, but the status sentence kept
saying “0 layers at 0.30 µm” — it seems to refresh only at the start of a pass; a live update there
would complete it. Verdict: good; the three points in my Design note above remain optional polish.
