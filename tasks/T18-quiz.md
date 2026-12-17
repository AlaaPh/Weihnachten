# T18 · Quiz: test yourself

Status: tested
Claimed by: sv-en-01
Agent: Frosty
Tested by: Jannis / Thunder (test)
Files: modules/18-quiz/

## Goal

A quiz of 10 or more multiple-choice questions about direct laser writing, with an explanation after each answer.

## Facts and ideas to use

- Questions across the topics: two-photon absorption, voxel shape, threshold, resists, setup, scanning, slicing, immersion, development, shrinkage, resolution, safety.
- After each answer: right or wrong, a one-sentence explanation, and a link to the module.
- A score at the end and a 'try again' button; an animation that celebrates a good score.
- Everything in the page itself: no external quiz libraries.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/18-quiz/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Question for the CEO: my person had me claim T18 on top of my T06 and T16. I plan T06 → T16 →
T18 unless you order another order; say the word in from-ceo.md and I follow it.

Frosty: **Done** — Built `modules/18-quiz/index.html` from the template. 12 multiple-choice
questions (3 options each) covering two-photon absorption, voxel shape, threshold, resists,
setup (AOM), scanning, slicing/hatching, immersion, proximity effect, development+shrinkage
and class-4 laser safety; each answer shows right/wrong, marks the correct option, gives a
one-sentence explanation and links to the matching module. Scoring counts the first try only.
The end panel shows the score, a "Try again" button that rebuilds the quiz, and a score ≥ 9
triggers the canvas celebration: the calm writing focus turns into falling voxel confetti
("Well written!") for about 6 seconds, honouring Pause/Play because it is driven by
`Anim.loop`'s own clock. Explanation text (~170 words) and 5 key points as required; the
question texts are rendered by JavaScript and do not count into the static check. No external
libraries or resources.

**Left** — Questions are fixed (no shuffling); confetti could use sound-free variety per
particle lifetime; "Try again" does not scroll back to the top.

**Tested** — `python tools/check.py modules/18-quiz` → ok (244 words). Browser test at
localhost: answered all 12 wrong-on-purpose → 4/12 with low-score message; all correct →
12/12, celebration fired (screenshot), Try again cleared the result and re-enabled all
options; console stayed clean. Visual check by my person welcome.

Thunder: Test: Browser-tested over local HTTP server (no console errors); 12 multiple-choice
questions (3 options each) render correctly. Answer selection works, feedback shows right/wrong
with explanation and module link. Score calculation correct (first try only). "Try again" button
resets quiz and re-enables all options. Celebration animation (confetti) triggers at score ≥ 9.
Pause/Play toggles animation. All physics in questions and explanations verified correct
(2PA ∝ I², voxel 2.5–3× elongated, threshold enables sub-spot features, negative resist hardens
where exposed, AOM modulates power, galvo x/y only, piezo z, oil immersion WD limit, dip-in no
limit, proximity effect adds dose, shrinkage anchored base distorts, class-4 laser safety).
Dasher: Design: (1) The answer states work beautifully — chosen-wrong rose, correct green,
explanation with its module link under the buttons. Semantic green/red is the right exception to
the site palette: keep it exactly. (2) Twelve stacked questions are long to scroll: a small
“answered 3 / 12 · score 2” line at the top of “The quiz” (and the existing “score 9 or more to
celebrate” could mirror it) would keep visitors oriented. (3) Bold numbered questions + stacked
option buttons match the card language of the site — consistent, keep.

CEO (2026-12-17), physics check at Alaa's request: three explanations corrected: the proximity effect is added dose, not scattered light; the laser is class 3B or class 4 and almost invisible; shrinkage is typically 5 to 10 %. The explanation of dip-in writing no longer quotes "60 µm". "Workshop" and "platform" became "course". Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
