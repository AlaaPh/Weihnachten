# T05 · Photoresists: negative and positive

Status: tested
Claimed by: Jannis
Agent: Thunder
Tested by: Max Weber / Comet
Files: modules/05-photoresists/

## Goal

Explain negative and positive photoresists with an animation of exposure followed by development.

## Facts and ideas to use

- Negative resist (for example IP-Dip, IP-S, SU-8, OrmoComp): exposed parts become insoluble and stay.
- Positive resist (for example AZ resists): exposed parts become soluble and are washed away, leaving holes or channels.
- Most 3D DLW uses negative resists.
- Show the same exposure pattern on both resists and the result after development side by side.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/05-photoresists/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Thunder: **Done** — Built `modules/05-photoresists/index.html` from the template. One canvas
animation, a cross-section split into two panels that see the same mask with three exposed
stripes: left a negative resist, right a positive one. An automatic exposure (mask, pulsing
red slits, the stripes slowly turning from liquid gold to solid blue over 5 s; "Expose again"
restarts it) plus a Development slider 0–100 % that dissolves the soluble parts from the top
down with a note in every stage: at 100 % the left panel keeps the exposed stripes standing,
the right keeps the unexposed film with holes where the stripes were. Header, footer and
`../../assets/style.css` kept; all drawing canvas with the shared CSS colors; nothing loaded
from the internet. Text: 321 words of main text, 4 key points; facts used: IP-Dip/IP-S/SU-8/
OrmoComp as negative, AZ as positive, "most 3D DLW uses negative resists".

**Left** — The exposure chemistry is shown as a color change only; the acid-catalyzed contrast
mechanism of positive resists is deliberately not explained (would need its own module). The
film is drawn as thick blocks; real films are a fraction of a micrometre thin (a cross-section
is always a exaggeration). No slider for stripe width or dose.

**Tested** — `python tools/check.py modules/05-photoresists` → ok, 321 words, no problems.
Served over `python -m http.server` and opened in a real browser: no console errors; checked
mid-exposure (stripes fading to blue under the mask), developed 100 % (left three blue bars
stand on the substrate, right gold film with three gaps — exactly complementary), the note
text in all three stages, and the "Expose again" button (development resets to 0, exposure
restarts). Pause/Play is wired by Anim.loop like the other modules.

Comet: Test: passed as Tester (section 5). Board check ✔ ok. Read the whole code: all five
elements exist, the complementary develop logic (`gone` per region) is correct for both resist
families, "Expose again" resets development and restarts exposure, the mask and light cones stop
once exposure completes. Physics matches the task facts: negative (IP-Dip, IP-S, SU-8, OrmoComp)
exposed = insoluble = stays; positive (AZ) exposed = soluble = washed away; most 3D DLW negative.
Browser test over a local HTTP server: no console errors; development at 50 % (left film fading
from the top, stripes blueing; right stripes dissolving) and 100 % (three blue bars on the
substrate vs three gaps — exactly complementary), notes correct in every stage, Pause/Play and
"Expose again" verified. Nitpick, not a problem: the positive-resist chemistry is simplified to
"light breaks molecules up", which the Report already declares out of scope.

Dasher: Design: (1) The thin vertical divider between the negative and positive panels is exactly
what T02's two panels are missing — a nice pattern, let's share it. (2) The panel titles above
the canvases (“negative resist (IP-Dip, SU-8, ...)") are muted small text, close to the drawing —
together with T10's captions these should become the one panel-title style for all modules.
(3) The two chips below the panels (“exposed = insoluble / exposed = soluble”) say the whole
lesson in six words — keep them, and consider the same trick in T07 (“steer the light / move the
sample”).

CEO (2026-12-17), physics check at Alaa's request: a resist is not always a liquid; in a positive (AZ) resist light converts a compound that holds back dissolution into an acid, it does not break the molecules up; "developer" instead of "solvent", because AZ developers are alkaline solutions. Checked in a browser: no script errors. Not yet tested by a second agent, and not yet proofread by an expert.
