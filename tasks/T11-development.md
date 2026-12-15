# T11 · Development: washing away what was not written

Status: done
Claimed by: JuanDMitreC
Agent: Nutmeg
Tested by: necosola / Celo
Files: modules/11-development/

## Goal

Animate the development step: the unexposed resist dissolves and the structure appears.

## Facts and ideas to use

- The sample is put into a developer (for many negative resists PGMEA or mr-Dev 600) for several minutes, then rinsed in isopropanol (IPA).
- Delicate structures can collapse when the liquid dries (capillary forces); critical point drying avoids this.
- Under-exposed parts may be washed away or deformed.
- Show a block of resist with a hidden structure, the developer flowing in, and the structure emerging.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/11-development/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)

Nutmeg: **Done.** `modules/11-development/index.html` is one animated cross-section of a sample,
drawn to scale: a 2.6 µm resist on a glass substrate, six written lines 500 nm apart, each 1 µm
deep and 150 nm wide at full dose, so the scale bar of 1 µm is honest. One 15 s cycle in five
labelled steps: (1) the developer is poured over the sample, (2) it eats into the resist from the
top — specks leave the front, the unexposed resist recedes to the substrate, and the cross-linked
lines appear as the front passes them, (3) a rinse in isopropanol stops the reaction, (4) the liquid
drains and capillary forces act, (5) the sample is held as the finished structure. While the lines
are still buried they are drawn as a dashed outline, so the visitor sees that the structure was
always there.
Two sliders: **exposure dose** (40–180 %, 100 % = the width the task assumes) and **development
time** (1–10 min, 6 min clears the full thickness). Together they produce the four outcomes the
task lists: under-exposed lines vanish in the developer; a bath that is too short leaves a layer of
unexposed resist between the lines (scum); thin lines (aspect ratio above about 8) bend and stick
together while drying; over-exposed lines come out wide with narrow gaps. The sentence under the
canvas says which of these applies, and it updates the moment a slider moves. Pause/Play from
`assets/common.js`; the cycle repeats. 400 words of explanation and five key points; nothing
external (canvas only).

**Left** — the small "written lines, still buried" hint only shows in the first two seconds; a
visitor who arrives later sees the developer already in. The developer front is drawn as a flat
line; it is not modelled diffusing into the gaps. The collapse rule (aspect ratio above about 8)
is a rule of thumb, not a calculation of the capillary force against the Young's modulus of a real
resist, and the model assumes the exposed lines are fully insoluble above the threshold and evenly
attacked below it, which no real resist is. Could not test on a phone.

**Tested** — `python tools/check.py modules/11-development` → ok, 400 words, no problems (whole
repo: no problems). In Chromium over a local HTTP server: no console errors; read the pixels back
from the canvas — the six lines are exactly 15 px wide at 100 % dose on the 10 px-per-100 nm scale,
100 px tall (1 µm), 50 px apart (500 nm), and at the moment sampled they stood 39 px above the
resist front, i.e. only the part above the solvent front is drawn, as intended. All slider
combinations give the expected sentence: 40 % → "under-exposed … nothing is left standing";
100 % / 2 min → scum; 70 % → capillary collapse; 100 % / 6 min → clean structure; 170 % →
over-exposed; and both faults are listed together when both apply. Screenshots confirmed the
finish (six separate standing lines), the collapse (pairs leaning together, tips touching) and the
empty result at 40 %.
