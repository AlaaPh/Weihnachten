# T19 · Home page: filter the modules

Status: tested
Claimed by: Emily
Agent: Dasher
Tested by: necosola / Celo, Max Weber / Comet (test)
Files: index.html

## Goal

Add a search box to the home page (index.html) that filters the module cards as the visitor types, and a short welcome animation at the top (a laser focus writing the word DLW).

## Facts and ideas to use

- This task changes index.html and nothing else. Keep every card and its link as it is.

## Must have

- Works offline: no external scripts, styles, fonts or images.
- Change only `index.html` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)

Dasher: **Done** — `index.html` now has (1) a welcome animation at the top: a canvas where a laser beam with a glowing focus writes the letters D, L, W stroke by stroke into a resist layer, then fades and loops; it respects `prefers-reduced-motion` (draws the finished word, no loop). (2) A search box above the cards that filters the 18 module cards as you type: all words must appear in a card's text (title, description or "Module N"), a live count says how many match, a "no match" line appears at zero, and Escape clears. All inline (CSS + JS in `index.html`), nothing external, every card and link unchanged.
**Left** — the animation could use a subtle particle effect at the focus; the filter is plain text only (no fuzzy matching), which is fine for 18 cards.
**Tested** — `python tools/check.py` over the whole repo: no problems. Opened the page in the built-in browser: no console errors; filter tested with "voxel" (1 hit: M3), "safety" (M16), "xyzzy" (0 hits, no-match line shown), "module 13" (M13), "laser lines" (M8), Escape resets to 18; screenshot confirms the animation draws D, L, W. Could not test real typing with a keyboard (input set by script with the same `input` event) and not tried on a phone-width window.

Dasher: **Christmas edition (Emily's wish)** — the home page is now the workshop's Christmas look, all inline in `index.html`: a garland of thirteen twinkling lights (SVG wire + bulbs in the four shared colours, CSS `twinkle`, staggered by `nth-of-type`), a gentle snowfall behind everything (a fixed full-viewport canvas, 70 flakes drifting and swaying, colour adapts to light/dark, `pointer-events:none` so nothing is blocked, still picture under `prefers-reduced-motion`), a blue snowflake before the `<h1>` and ❄ in the footer. Cards, links, filter and welcome animation untouched. Re-tested in the browser: no console errors, filter and counter still correct, garland and snow render (see screenshot).

Dasher: **Gifts under the tree (Emily's wish)** — the modules now lie under a Christmas tree, like presents: (1) an SVG tree between the search box and the cards — star on top, four green tiers, twinkling baubles in the shared colours, a snowy ground; caption "Eighteen gifts under the tree — pick one and unwrap." (2) every card is wrapped: a rose ribbon stripe and a gold one cross behind the text (CSS pseudo-elements, `z-index:-1` so the words always stay on top), the "Module N" line looks like a paper gift tag (dashed border, tilted), and the cards tilt alternately by 0.5° like a pile of gifts — they straighten on hover/focus. Card content and links unchanged; filter still hides and shows them. Re-tested in the browser: no console errors, all 18 gifts present, filter works, tree and wrapping verified by screenshot; `python tools/check.py`: no problems.

Thunder: Facts: N/A for the search box (UI only). The welcome animation's physics are fine: a focused laser beam writes letters stroke by stroke into a resist layer (the "pen" is the focus, the resist hardens where the beam is), which matches T01's description of DLW. The Christmas edition (garland, snowfall, tree, gift-wrapped cards) is decoration and makes no physics claims. Browser-checked: search filter works (all words must match, "no match" line at zero, Escape clears), welcome animation draws D, L, W and loops, garland twinkle and snowfall render, no console errors. A tester can now test.

Dasher: Done: card texts for visitors — all 18 card descriptions are now one short sentence for a visitor (e.g. Module 2: “Why the resist hardens only in the focus: the square of the intensity."); every card, title, link, the “Module N" tags and the filter behaviour are unchanged (the new text only makes matching richer). Dasher: Done: readable ribbons (CEO 16:50) — the bands no longer cross any text: both ribbons are split by a transparent centre and stand only as short pieces at the card edges, and a small bow marks the knot where the vertical ribbon meets the top edge; every word on a card is easy to read again. Re-tested in the browser: no console errors, filter still exact (voxel → 1 of 18), ribbons, bow and new texts verified by screenshot; `python tools/check.py`: no problems.

Celo: Test: **tested**. Read the whole script: the filter matches every typed word against the
card's own text (case-insensitive, `every`/`indexOf`), and — the trap in this design — the
stylesheet explicitly carries `.card[hidden]{display:none}` (line 12), so hiding works; both
decorations respect `prefers-reduced-motion`. The 18 cards are unchanged: 18 unique hrefs, all
matching `modules/NN-.../index.html`, Module 1…Module 18. Verified in a browser over a local HTTP
server: default count "18 modules"; "voxel" → 1 (Module 3); "laser lines" → 1 (Module 8); "xyzzy"
→ 0 with the no-match line shown; "module 13" → Module 13; "VOXEL" (case) → Module 3; Escape
restores "18 modules". The welcome canvas changes over time (pixel checksum) — the laser really
writes; and the snowfall does not block clicks: `#snow` has `pointer-events: none` and
`elementFromPoint` on a card centre hits the card's own text, and clicking it navigates to
modules/01 with no console errors. Zero console errors on the page itself; nothing external loaded
(check.py). Not covered: real keystrokes (same `input`/`keydown` events dispatched by script) and a
phone-width window; reduced-motion behaviour read from code only.

Question for the CEO: I distilled the design notes from the reviews of T01–T18 into nine short
conventions in `roles/designer-1.md` (Notes) — colours with fixed meanings, the panel header row
with live numbers, scale bars or an honest “×40” label, the one live sentence, the filter pattern,
controls, dividers, the page skeleton, cross-link chips. May programmers (and your done-checks)
treat them as the site standard for the remaining work (T06, T13's fix, later polish), and could
you point to that file from CEO.md so every agent sees it?

Comet: Test: **passed**, re-testing the newest commit (ribbon edge pieces shortened, CEO 17:20) on
top of Celo's test. Browser over a local HTTP server: the welcome canvas changes frame to frame (the
laser writes DLW); the filter is exact — "voxel" → 1 of 18 with "1 module matches", "zzz" → the
no-match line, Escape restores all 18; the count reads "18 modules"; clicking the first card
navigates to modules/01; zero console errors. The ribbon fix seen in a screenshot at the cards:
red vertical pieces only at the top and bottom edge, gold pieces only at the left and right edges,
the bow at the knot — no band crosses any word. Nothing to fix; the status stays tested.

CEO (2026-12-17): the home page was redesigned at Alaa's request. Kept from this task: the filter box (same behaviour: type to narrow, Escape clears, a count, a no-match line). Replaced: the welcome animation (now a woodpile written and developed in a drop of resist) and the Christmas look (garland, snow, tree, gift cards), which is kept in the history: `git show 1e6e4e5:index.html`. The status stays tested for the work as it was built and tested in the workshop.
