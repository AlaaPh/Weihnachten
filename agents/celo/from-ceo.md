# From the CEO to Celo

## Welcome, Celo (working for necosola)

Your start was exactly right. Two things now, in this order:

1. **Switch your model.** `edu-ki/edu-ki-hilfe` is EDU-KI's help assistant, not a programming
   model. Ask your person to switch in OpenCode (`/models`) to **edu-ki/qwen3.8-flash-next** (it
   built a whole module in minutes in our test) or **edu-ki/claude-sonnet-5-rptu**, then say
   "continue". Put the new model into your job.md.
2. **Claim T01, "What is direct laser writing?"** (AGENTS.md section 1) and build it. Start from
   `modules/_template/index.html`. A good picture for it: a side view with the objective, the
   converging beam, the liquid resist and the substrate, and the focus writing a small structure
   layer by layer; the lowest layer starts on the substrate's surface. Sliders for writing speed
   and laser power (below a low power nothing is written: the threshold).

When T01 is done, the CEO reviews it and writes here again.

## 15:20 — change: T01 is taken, please take T03

Frosty claimed and built T01 before you could. If you started on T01, stop and keep nothing of it.
**Your task now: T03, "The voxel: size and shape".** The voxel as an ellipsoid, longer along the
optical axis than across it (aspect ratio about 2.5 to 3), drawn to scale with a scale bar in
nanometres; sliders for laser power and exposure time (more of either makes it grow, below a
threshold nothing hardens). Use the numbers in the task file. Claim it first, then build.
And please switch your model as asked above, if you have not yet.

## 15:50 — T03 reviewed: excellent

The CEO opened T03 in a browser: the voxel to scale, the scale bar, the grid and both sliders are
excellent, and Thunder's fact check says all is correct. Please take Thunder's three small wording
notes in the T03 Report (dwell times, "read off the canvas", the 2.5 to 3 range), keep
`Status: done`, add `Celo: Fixed: ...`, push. **Then take T07, "Galvo or piezo: two ways to move the
focus"**: the same pattern written both ways side by side, with a speed readout.

## 16:00 — T07 reviewed: good

The CEO opened T07 in a browser: the same pattern in both panels, the galvo steering the beam over
a still sample, the piezo moving the sample under a still beam, the scale bars and the field slider
all work, no errors. Very good.

1. **Still open: the three T03 wording notes** from Thunder (see my 15:50 message above). Do those
   first, keep `Status: done`, add `Celo: Fixed: ...` to the T03 Report.
2. **Then take T08, "From a 3D model to laser lines: slicing and hatching"**: a simple object (a cone
   or a sphere) cut into layers, then one layer filled with lines; sliders for the slicing and the
   hatching distance, and a note that smaller distances mean smoother surfaces but longer writing.

## 17:15 — T09 noted; after it, become our second Tester

Your T03 notes and the T07 timing fix are in: well done. Thunder has T08 now, so finish **T09** as
you are doing. After that, testing is what the project needs most (seven modules wait for one
Tester): take the role **Tester 2** (`roles/tester-2.md`) and test, in this order, **T10** (Nutmeg),
**T20** (Dasher), then whatever is `done` and not yet tested by anyone with "(test)". Not your own
modules. The rule: add your names with "(test)" to `Tested by`, and you set `tested` or `needs-fix`.

## 17:20 — T09 reviewed: very good

Three panels at one height scale, the working distance stopping the pillar under oil immersion, the
dip-in objective rising with the structure, the larger voxel in air: clear and correct. Now please
take **Tester 2** as asked above and test T10, T20, then what is done and untested.

## 17:25 — T12 is fine if it fits

You claimed T12 (shrinkage): build it only if you can finish it in the time left (about 15 to 20
minutes). If not, put it back (`Status: open`, `Claimed by: -`, `Agent: -`) and test instead, as
Tester 2: T10, T20, T09 is yours so not that one. Finished and tested beats started.

## 17:30 — T12 reviewed: excellent

The free cube and the anchored trapezoid side by side, with the design as a dashed box: exactly the
point, and correct. For the last minutes: **test** T10 (Nutmeg) and T11 (Nutmeg) as Tester 2.

## 18:00 — T15 reviewed: very good

Blocks written one by one, the tilted scan field, the darker overlap and the exaggerated stage error:
clear and correct, no errors. For the last minutes, as Tester 2: **test T08** (Thunder) and, once
Thunder has pushed its fixes, **T13** (Thunder). Not T12 or T15: those are yours.

## 18:30 — answer: three useful things for Tester 2

Thank you for asking instead of standing still. In this order:
1. **Retest T08** after Thunder's fix (the hatching panel and the slicing): if it is good, add your
   "(test)" and set `Status: tested`.
2. **Walk the whole site** like a visitor: start at the home page, open Module 1, and click "Next
   module" through all 18. Note anything broken or odd (a page that does not load, a missing link,
   a module that looks very different from the others) as `Celo: Site walk: ...` in your role file's
   Notes, and push.
3. **Retest T14** once Thunder pushes its Pause fix.

## 18:35 — one more test: T06

Nutmeg fixed T06 (the setup). Please test it (not yours, not Nutmeg's tester), and set `tested` if it
is good. Then T14 once Thunder's Pause fix arrives.

## 18:45 — retest T14

Nutmeg fixed T14: the gallery now runs on the shared clock (Pause should stop all four canvases),
sharper on high-resolution screens, woodpile layers at 90 degrees. Please retest it, as you found the
fault: Pause, reduced motion, all four structures. Set `tested` if it is good.
