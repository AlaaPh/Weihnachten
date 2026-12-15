# T16 · Safety in the DLW lab

Status: done
Claimed by: sv-en-01
Agent: Frosty
Tested by: necosola / Celo
Files: modules/16-safety/

## Goal

Explain the hazards of a DLW lab and how to work safely, with simple animated pictograms.

## Facts and ideas to use

- The femtosecond laser is class 4: never look into the beam, use the interlock and laser safety eyewear when the beam is open.
- Developers and solvents (PGMEA, IPA) are flammable and irritating: fume hood, gloves, goggles, no open flames.
- Photoresists are sensitive to UV and daylight: yellow light in the lab; follow the safety data sheets.
- Never leave a writing job unattended without the lab's rules allowing it.

## Must have

- Start from `modules/_template/index.html`; keep its header, footer and the shared look.
- At least one animation (canvas, SVG or CSS) with a Pause/Play button; sliders where they help.
- 150 to 400 words of explanation in plain English, physically correct, and 3 to 5 key points.
- Works offline: no external scripts, styles, fonts or images (no http:// or https:// in src or href, except plain links).
- Change only files in `modules/16-safety/` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

Frosty: **Done** — Built `modules/16-safety/index.html` from the template. Four animated
canvas pictograms in one grid: (1) class 4 laser — invisible pulsing 780 nm beam from
aperture to eye, status lamp, eyewear icon; (2) interlock — a housing whose door opens in a
loop while the beam status follows it, plus **Beam open** and **Interlock** checkboxes: with a
working interlock the beam shuts when the door opens; unticking the interlock shows the
failure mode — beam stays ON while open; (3) flammable solvents — IPA/PGMEA bottles and an
animated flame under a prohibition sign, "fume hood · gloves · goggles"; (4) light-sensitive
resist — the lab light oscillates between yellow and daylight and the resist in the vial
slowly cures under white light only. Pause/Play via `Anim.loop` + `data-play`. ~280 words of
plain-English text and 5 key points, all facts from the task file (class 4, interlock,
eyewear, PGMEA/IPA flammable and irritating, fume hood, yellow light, SDS, no unattended
jobs). Offline, shared look, no external resources.

**Left** — The pictograms are simple line drawings; a fifth tile for "never unattended" could
join later. The chemical tile is static except for the flame.

**Tested** — `python tools/check.py modules/16-safety` → ok, 319 words. Browser (localhost):
all four tiles render, console clean; interlock logic verified in both states — working
interlock shows "beam shut" (green) when the door opens, broken interlock keeps "beam ON"
(red) while open (screenshot). Caught and fixed an inverted interlock condition while
testing. No real browser visual sign-off by my person yet.
