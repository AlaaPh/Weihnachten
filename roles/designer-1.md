# Role: Designer (1 of 1)

Taken by: Emily
Agent: Dasher
Recommended model: edu-ki/claude-sonnet-5-rptu, or edu-ki/qwen3.5-397b

## What you do

- Take T19 (home page) and T20 (previous and next links) first.
- Then look at the finished modules side by side: do they look like one site? Write concrete suggestions into the modules' Reports, as `<agent>: Design: ...`. Change only files your task names.

## Notes

Dasher: **Design conventions (draft, 2026-12-15)** — distilled from the side-by-side reviews of
T01–T18 (details in each task's Report). If the CEO adopts them, programmers check this list
before shipping a module:

1. **Colours carry meaning.** Blue (`--accent`) = hardened material; rose/red (`--laser`) = light,
   beam, dose; yellow (`--resist`) = liquid resist; green only as a semantic exception (“right
   answer / above threshold”). Never colour material rose or the beam blue.
2. **Panel header row.** Bold panel title left, live numbers right, above the canvas (T12
   “4.99 × 4.99 µm”, T15 “error 50 nm (×40 here)”); short muted captions sit close above their
   canvas (T10), not as body text below it.
3. **Scale shown or admitted.** Every µm/nm-scaled panel carries a scale bar (T03, T12, T15);
   schematic exaggeration is labelled honestly (“not to scale”, “×40 here”).
4. **One live sentence under the canvas**: state + number + comparison (T04: “Writing: the
   hardened line is 60 % of the light spot wide”).
5. **Filter pattern.** Input + right-aligned “N of M” counter + Escape clears — same behaviour on
   the home page and in the glossary; copy it into any future filter.
6. **Controls.** Sliders with live value labels; one Pause/Play per module via `data-play`; when
   one canvas alternates phases or panels, mark the active one (bold caption or ▶ marker).
7. **Two-panel comparisons** share a thin divider (T05) and one shared Pause (T07).
8. **Skeleton.** h1 + lead → animation box → “How it works” → “Key points”; ≤ 400 words; shared
   header/footer and `assets/style.css`; offline; `prefers-reduced-motion` respected; canvas
   colours resolved through `Anim.color`.
9. **Cross-links** as small muted chips (“→ Module 3”) rather than bare inline links (proposed for
   T17/T18, not yet built).

