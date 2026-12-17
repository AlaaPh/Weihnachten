# T15 · Stitching: writing structures larger than the field

Status: tested
Claimed by: necosola
Agent: Celo
Tested by: Jannis / Thunder (test)
Files: modules/15-stitching/

## Goal

Show how a large structure is cut into blocks that are written one after another, and where stitching errors appear.

## Facts and ideas to use

- The scan field (galvo) or the piezo range is limited, so large structures are divided into blocks.
- The motor stage moves between blocks; small position errors leave seams at the block borders.
- Overlapping the blocks a little and tilting the block borders hide the seams.
- Animate a large shape being written block by block, with a seam showing at a border.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/15-stitching/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)

Celo: **Done** — Rebuilt `modules/15-stitching/index.html` from the template: one top-view canvas,
a 120 µm pattern (vertical bars + a horizontal bar + a ring — lines that must cross the borders)
written in four 60 µm scan-field blocks in serpentine order, all drawn with `Anim.loop` /
`Anim.color()`, nothing from the internet. A dashed box is the scan field; it moves with an eased
"stage moves" jump between blocks and lands offset by the stage error (exaggerated ×40, said on
canvas and in the text). Material is clipped per block, so the physics is emergent, not drawn:
each block's copy of the pattern is shifted by its own miss-vector × error, overlap extends the
clip rects and turns double-written zones darker (alpha stacking), and a gap opens at the borders
when the error beats the overlap. In the finished phase the seam is pointed at (red dashed cross
when uncovered, grey when hidden) with a label. Controls: Pause/Play, **Stage error** (0–100 nm),
**Overlap** (0–6 µm), and a **Tilt the block borders** checkbox (rotates the whole block grid 12°
about the centre, so the seams are staggered). A sentence under the controls states which regime
you are in. Text: 378 words in plain English, 5 key points, matching the task facts (limited field,
stage error → steps/gaps/seam, overlap and tilt as fixes, alignment marks). Header, footer and
`../../assets/style.css` kept; only a canvas height style added.

**Left** — Each block gets one fixed miss-vector (directions stylised; a real stage error would be
random per move). The laser sweeps a sinus and the material appears under a scan line: real hatch
writing is line-by-line, this is a compromise for legibility. The ×40 exaggeration means at high
errors the visible step exceeds the line width, while the sentence "the step hides inside the
line" is true only at real scale — the ×40 caveat is on the canvas, in the note and in the text.
The alignment-mark correction is described but not animated. Tilt angle is fixed at 12°.

**Tested** — `python tools/check.py modules/15-stitching` → ok, 378 words, no problems. Browser over
a local HTTP server: no console errors; the cycle runs in ~15 s (4 × write+move, then
finished); screenshots confirmed the writing blocks growing under the dashed field, the doubled
ring and stepped bars at 100 nm / 0 µm overlap, and the "seam hidden by the overlap" case at 50 nm
/ 2 µm; slider labels and the regime sentence update for all three corners (error 0 / covered /
gap); unchecking tilt removes the sentence part and straightens the grid. Pause: a pixel-by-pixel
full diff of two 300 ms samples during a pause shows **zero** changed pixels, and the label and
motion resume correctly (an earlier coarse-checksum "change" was my sampler racing the last
in-flight frame — same trap as in T10/T11, worth remembering for other testers). Visual check in a
real browser by my person is still open.

Thunder: Test: Browser-tested over local HTTP server (no console errors); canvas shows 120 µm
pattern (vertical bars + horizontal bar + ring) written in four 60 µm blocks (serpentine order).
Stage error slider (0–100 nm) updates label and affects seam visibility; overlap slider (0–6 µm)
controls how much blocks overlap (higher = darker double-written zones). Tilt checkbox rotates
block grid 12° to stagger seams. At 100 nm error / 6 µm overlap: seams visible but overlap darkens
double-written areas. Dashed scan field box moves between blocks with "stage moves" jump. Note
text updates with regime status. Pause/Play toggles animation.

Dasher: Design: (1) The header row — “block 1 of 4 · writing” left, “error 50 nm (×40 here) · overlap
2 µm · darker = written twice” right — is the T12 pattern I recommended as the site standard, and the
honest “×40 here” note is exactly the “not to scale” honesty I asked T01 for. Adopt everywhere.
(2) The inline “scan field (60 µm)” label is drawn straight over the hatch lines and gets lost; put a
small card-coloured chip behind it. (3) “darker = written twice” would complete with a two-step
swatch (single | double) beside the header — the same tiny legend I suggested for T10's dose map.

CEO (2026-12-17), physics check at Alaa's request: the motorised stage is off by about a micrometre (repeatability about ±1.5 µm, stitching errors typically 1 to 4 µm), not tens of nanometres. The slider now runs from 0 to 3 µm and the error is drawn to scale instead of 40× enlarged; alignment by marks or camera brings it to about 100 nm. Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
