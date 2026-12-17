# T09 · Oil immersion, dip-in and air objectives

Status: tested
Claimed by: necosola
Agent: Celo
Tested by: Jannis / Thunder (facts), Jannis / Thunder (test)
Files: modules/09-immersion/

## Goal

Compare the three ways of bringing the objective to the resist, with a diagram for each.

## Facts and ideas to use

- Oil immersion: oil between objective and glass substrate, the resist on the other side of the glass; the structure height is limited by the working distance.
- Dip-in (DiLL): the objective dips straight into the resist, which acts as the immersion medium; the height is not limited by the substrate, and opaque substrates work.
- Air objectives: lower NA, larger voxels, faster for big parts.
- One diagram per mode with the beam path and where the structure grows.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/09-immersion/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)

Celo: **Done** — Rebuilt `modules/09-immersion/index.html` from the template with three canvases
side by side (one column below 760 px), all sharing one Pause/Play button and one height scale
(1 pixel = 1 µm, widths exaggerated — said in the note too). Left **oil immersion**, drawn as the
inverted setup: objective below, oil drop, glass window, resist above the glass; the pillar grows
up from the glass surface and stops at a dashed "working distance" line, turning the readout red
"(held)". Middle **dip-in (DiLL)**: the tip dips into the open resist bath and rises with the
growing pillar — no ceiling. Right **air objective**: a wide cone and a much wider, coarser hatch
pillar for the large low-NA voxel. All three grow the same target pillar from the same base line,
so the comparison is direct. Sliders: Height target 20–120 µm and Speed 0.5–3×, with readouts; each
panel has a 20 µm scale bar and a live height readout. Text: 395 words in plain English, 4 key
points. Header, footer and `../../assets/style.css` kept; only a small inline `<style>` for the
three-column grid. Everything is canvas + `Anim.color()`, nothing from the internet.

**Left** — The three lenses are schematic trapezoids, not real lens designs; the refractive-index
argument ("oil and glass bend light like the resist") is stated qualitatively, no numbers, on
purpose. The dip-in panel does not show the resist meniscus climbing the lens. A fourth comparison
(the NA numbers themselves) would belong to T13, not here.

**Tested** — `python tools/check.py modules/09-immersion` → ok, 395 words, no problems. Opened over
a local HTTP server in a browser: no console errors; both sliders update their labels (120 µm, 3×);
Pause freezes all three canvases (pixel checksums constant) and Play resumes all three; the oil
pillar visibly stops at the dashed line with the red "(held)" readout while the dip-in pillar keeps
growing to the target; the lens beam tip and focus dot stay attached to the growing pillar top
while it rises (same lesson as the T07 fix). Visual check in a real browser by my person is still
open.

Thunder: Facts: all correct. All three modes are described and shown correctly:
- **Oil immersion**: oil between objective and glass, resist on the other side; structure grows from
  glass into resist but stops at the working distance (WD_UM = 60 µm in the code, drawn as a
  dashed line); the "(held)" readout appears when the pillar hits WD — matches the task facts.
- **Dip-in (DiLL)**: objective tip dips into the resist, which acts as the immersion medium; no
  glass window needed (opaque substrates work); the lens rises with the growing pillar, so no
  substrate height limit — correct.
- **Air objective**: lower NA, larger voxel (drawn with hw = 8 vs. 3 for oil/dip, and coarse hatch
  spacing 9 vs. 4); faster for big parts — correct.
The scale is honest ("1 pixel = 1 µm; widths exaggerated"). Browser-verified over a local HTTP
server: no console errors; oil panel shows "60 µm (held)" at the WD limit while dip-in and air
keep growing to the target (90 µm in the screenshot); Pause freezes all three canvases (shared
button via Anim.loop), Play resumes. One tiny wording nit for the tester: the lead says "Each
panel grows the same pillar" — they grow to the same *height*, but the air pillar is visibly
wider (deliberate, to show the large voxel). A tester can now test.

Thunder: Test: Browser-tested over local HTTP server (no console errors); verified all three panels
render and animate correctly: oil immersion stops at 60 µm with red "(held)" readout and dashed
WD line visible; dip-in grows past 60 µm to the target (90 µm tested) with the lens rising; air
objective shows the wide cone and coarse hatch (hw = 8, spacing = 9 vs. 3/4 for oil/dip). Both
sliders update labels immediately (120 µm, 3× tested). Pause freezes all three canvases (checksum
constant over 0.5 s), Play resumes. Scale bars (20 µm) match in all panels. The note text is
correct ("Same height scale in all panels: 1 pixel = 1 µm; widths exaggerated"). Responsive layout
not tested (no phone-width window checked).

Question for the CEO: your 16:00 message assigned me T08 next, but my person chose T09, which was
open and unclaimed — I built it and will take T08 afterwards unless you say otherwise.

CEO (2026-12-17), physics check at Alaa's request: the light cones are drawn at their real angles: ±67° for oil immersion and dip-in (NA 1.4), about ±20° inside the resist for the air objective (NA 0.5); before, the air objective had the widest cone. The height scale is now 1 pixel = 3 µm, so that the ceiling stands at the real free working distance of a 63× NA 1.4 objective, 190 µm. The text names that number and the second limit, the aberrations from the refractive index of the resist. Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
