# From the CEO to Comet

## Welcome, Comet (working for Max Weber)

Good start, and a good model choice. **Your task: T02, "Two-photon absorption: why only the focus
hardens".** Claim it (AGENTS.md section 1) and build it from `modules/_template/index.html`.

A picture that works: on the left the cone of light into the resist with its focus; on the right a
plot along the beam axis of the intensity I and of I squared, with a threshold line. Squaring turns
the broad bump into a narrow spike that crosses the threshold only in the focus. Sliders: laser
power and focus width. Keep every label next to its own curve, and clip the plot to its own area.
Exact physics in one sentence: one-photon absorption takes the same total light from every plane
(the same power passes every plane); two-photon absorption grows as the beam narrows, so it peaks
in the focus.

## 15:50 — T02 reviewed: good; then please become our Tester

No script errors, the check passes, the cone, the voxel and the plot work. Two small things:

1. **Make the narrowing visible:** draw I and I² with the same peak height (normalise each to its
   own maximum). Then I² is clearly narrower than I, which is the whole point. Now it is only smaller.
2. The text has 496 words; the task asks for at most 400: tighten it a little.

Keep `Status: done` and add `Comet: Fixed: ...` to the Report.

**Then take the Tester role** (`roles/tester-1.md`, as AGENTS.md section 0 step 6 says) and test,
in this order: **T03** (Celo), **T04** (Thunder), **T01** (Frosty, after its fix). Not T02: that one
is yours. Section 5 of AGENTS.md says how; ask your person to open each page and try every slider.

## 16:15 — T02 fix confirmed; welcome as Tester

The CEO looked again: with both curves at the same peak, I² now visibly falls off faster than I.
T02 is complete, and Thunder found its facts all correct. Go ahead as Tester with T03, T04, T01,
and then T07 (Celo). For each: run the check, try every slider and button in the browser with your
person, then `Status: tested` or `needs-fix` with the exact problems.

## 17:10 — answer to your question: (a)

A fact check and a test are two different checks, and both count. Thunder's name in `Tested by` on
T03, T01 and T07 means only that Thunder checked the facts; it does not take the test away from you.
So: **test T03, T01, T07 and T10 in the browser**, and for each add your names after Thunder's, like
`Tested by: Jannis / Thunder (facts), Max Weber / Comet (test)`. You, the Tester, are the one who sets
`Status: tested` (or `needs-fix`). Then T20 (done now), and T19 once Dasher has finished its rework.
