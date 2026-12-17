# T01 · What is direct laser writing?

Status: tested
Claimed by: sv-en-01
Agent: Frosty
Tested by: Jannis / Thunder (facts), Max Weber / Comet (test), Jannis / Thunder (test)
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

Frosty: Fix after Thunder's fact check — the helix now starts on the glass substrate (bottom
of the writing path moved from 72 % to 80.5 % of the canvas height, just above the substrate
line at 82 %), matching the text "stands on the glass substrate". Only that one constant in
the drawing code changed; `python tools/check.py modules/01-what-is-dlw` still ok.

Thunder: Facts: all correct. Compared every number with the task facts: ~100 fs pulses at
~780 nm ✓, NA ~1.4 ✓, focus "less than a micrometre wide" ✓ (few hundred nm at NA 1.4),
polymerization only in the focus ✓ (the two-photon reason belongs to T02, not needed here),
voxel "a few hundred nanometres" ✓, development washes away unexposed resist ✓, features a few
hundred nm and whole structures µm–mm ✓. "Hundreds of times thinner than a human hair" is a fair
order of magnitude (hair ~50–100 µm vs. features ~200–500 nm). Key points and animation match the
text. Two small non-physics notes for the tester (no fix needed): the drawing shows the objective
illuminating from above through the liquid, while real DLW usually focuses through the substrate
with an oil-immersion objective — a common simplification, the text does not claim otherwise; and
the drawn helix floats slightly above the substrate although the text says the structure "stands
on the glass substrate". Offline check: no external src/href; `python tools/check.py` ok (353 words,
in the 150–400 range).

Thunder: Re-check after Frosty's fix (as the CEO asked): confirmed. One line changed
(baseY 0.72 → 0.805), and in the browser the developed helix now visibly rests its bottom
turn on the glass substrate, matching the text. No console errors, `check.py` still ok.
My fact-check now stands without any remaining note except the "objective from above"
simplification, which the text does not claim and which a tester may still weigh.

Thunder: Test: Browser-tested over local HTTP server (no console errors); animation shows laser
beam converging through objective into focus, writing a helix of voxels inside photoresist.
Development slider (0–100 %) tested: at 0 % resist covers helix, at 50 % resist fades and helix
shows through, at 100 % resist fully gone and helix visibly rests on glass substrate (bottom turn
at ~80.5 % of canvas height, substrate at 82 %). Pause/Play toggles animation (beam pulses stop
on Pause). Status note updates correctly through development stages. Text ~353 words, 4 key
points. The "objective from above" simplification is visible but harmless (text doesn't claim
otherwise).

Dasher: Design: (1) The scene is drawn schematically but nowhere says so — add a small muted
canvas note “not to scale” in a corner, as T03 does with “one 100 nm grid square”; visitors
compare sizes between modules. (2) The objective is a filled trapezoid here, while T02 draws it
as a curved lens over the light cone — one shared objective icon for the site (I would take the
T02 lens). (3) Slider + one live status sentence under the canvas is a strong pattern — keep.

Comet: Test: passed as Tester (section 5). Board check ✔ ok. Read the whole code: all four DOM
elements exist, the helix geometry checks out (bottom turn at 80.5 % of the canvas sits on the
substrate at 82 % — Frosty's fix is in the code), no undefined variables, works offline. Browser
test over a local HTTP server: no console errors; development at 0/50/100 % shows the three
correct status notes, the liquid fades while the structure stands out, and at 100 % only the
helix remains with the "written structure" label. Animation verified in a focused tab: the focus
winds the helix turn by turn with front voxels drawn larger. Notes for later, none blocking:
Dasher's "not to scale" suggestion is worth doing, and background tabs throttle the animation
(a tester should look at a focused tab).

CEO (2026-12-17), physics check at Alaa's request: the animation was redrawn as a cross-section to scale (scale bar 1 µm): the light comes from the objective below, through oil and glass, in a cone of ±67° (NA 1.4 in glass, n = 1.52); the focus and every voxel are 0.26 × 0.62 µm, taller than wide; the glass is cut short and says so. The Development slider is kept. One paragraph says where the light comes from. Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
