# Handover: how to continue this work

This file is for the agent (or person) who takes over. It says what the owner asked for, what
exists, what is running, what comes next and how to do it. **Keep it true:** when you finish
something, tick it off in [the work queue](#5-the-work-queue) and change the "state" line below.

**State: 2026-12-30. Built on the branch `ag-structures` and not live: the structures of the group (see below). Live on
`main` since 2026-12-25: the Blender look and the repaired print lab** (Alaa said yes on 2026-12-23). Everything
that was on the branch `fancy-look` is in `main`; start new work from `main`, not from `next` or
older branches. Before going live all suites in `tools/qa/` and `tools/lab/` and
`tools/check.py` passed.

* **Also live since 2026-12-23: waveguides and infiltration** (Alaa: "Put now, when we have the files
  we add new build"). Modules `19-waveguides` and `20-infiltration`; the generator of the hollow
  block is `assets/lab/channels.js` (read `CHANNELS.md`); the lessons (eight then, nine on `ag-structures`) are in
  `assets/lab/waveguide-lessons.js` (read `LESSONS.md`).
* **Live since 2026-12-24** (Alaa agreed after seeing the pictures): the printed infiltration
  base of A. Bayazeed's bachelor thesis (TU Kaiserslautern, 2020). It is the centre of module 20 (3D
  scene, how the base grew, puzzle, recipes side by side; the anchor `#selective` stays), a third
  track of five lessons in the print lab, a card in the showcase and two Blender pictures. All its
  sizes live in one place, `assets/lab/base.js` (read `BASE.md`), each marked as given in the text,
  read from a figure, or chosen by us. **Public are only the method, sizes and success rates of the
  bachelor thesis, in our own words and drawings.** No photo, no copied figure, no original print
  file, no unpublished work.
* **Live since 2026-12-25: the print lab repaired** (Alaa: "The printing structures ... Somtimes it dos not
  make sense. Fix the problem in the playground for gwl"; published after Alaa had seen the pictures).
  What changed: a dip-in print is drawn standing on the glass and no longer hanging from above; the
  numbers are those of the whole job and no longer of a small box; a real job runs (commands the simulator
  does not know are skipped with a warning in free play, jobs may include files, a z-drive and offsets work);
  a job with an error is shown up to that line; free play chooses oil or dip-in from the job and says why;
  the picture, the table, the numbers and the lessons follow the verdict of the print report.
* **One page, one answer:** the first item of the report (`PrintSim.inspect`, facts of the item "verdict": verdict,
  fates, dotFates, fills, keptVolume) is the only source. The page hands it on in `outcomeOf()` of `lab.js`,
  the player reads `outcome`, the lessons read the facts. Never decide again somewhere else what stays.
  `node tools/lab/test-agree.js` compares all of them on about 220 jobs: run it after every change to the lab.
* **On the branch `lab-export`, built, reviewed and repaired, not live: GWL files for a real machine.** The card "Print it for
  real" under the print report of the lab, and "Save my script" beside "Copy link". It makes a power ladder, a dose test of the job
  and a print file (`assets/lab/export.js`, read `EXPORT.md`: the form, the z setting, the checks, and what is not known). **No file
  was tried on a machine or opened in DeScribe**, and no text may say more than that. Before it goes live, or at the latest before
  the first print, somebody with the machine should: open the four kinds of file in DeScribe (F5); compare the header and the
  direction of z with a job that printed well there, above all for InvertZAxis 0 on dip-in, where the files count z down from
  the glass (z = K - height, `FindInterfaceAt K`, never below 0); print the ladder first. Somebody whose NanoWrite does not know a line of
  our header can paste the top of an own job into the card; the files then begin with its settings (kept in the browser, in no link)
  and have `_own` in their names. A pasted `InvertZAxis 0` with a dip-in objective first gets the question whether that job was for oil.
* **Open about these files:** (a) With InvertZAxis 0 on dip-in `FindInterfaceAt K` brings the sample K µm nearer to the lens
  before the search. The lab asks above 10 µm and makes no file above 50 µm. Both are our own rule (largest public value that we can quote: 20.3): are these the right numbers? (b) The sign of `MoveStageX` with that value rests on one public hint. (c) The lessons
  start on the glass, public jobs about 0.5 µm inside: change the lessons or leave the check? (d) The limits marked "our own
  rule" in `EXPORT.md` section 6 want the eye of somebody who runs a machine.
* **On the branch `ag-structures` (2026-12-30), built and tested, not live: the structures of the group everywhere** (Alaa:
  "There is some structures you did thag make not a lot of sense. Make the structur we did in the ag"). It stands on the
  branch `lab-export`, so going live with it brings the files for a machine too. What is new:
  * **Print lab, free play:** a list of 19 structures of the group beside four practice pieces. Each is a job of its own with
    its paper, its real sizes (every number marked stated, computed, read from a picture, or chosen here), what the section
    leaves out, and the values that lead to the real sample. Read `assets/lab/GROUP.md`. The list: `assets/lab/group.js`; the jobs:
    `group-waveguides.js` (hollow blocks, two powers, test block, infiltration base) and `group-others.js` (couplers, crystals,
    potentials for light, calibration surfaces). A first visit opens `honeycomb-block`. Old links `#example=...` still open
    something (`DLWGroup.aliases`, else `honeycomb-block`). The page knows a structure by the **first comment line** of its job:
    that line must stay its own. Optional fields of a structure: `finished` (says that the numbers are finished sizes and the group
    wrote larger ones), `labels` (words in the picture), `ground` ("mirror"), `view.target` and `view.size`.
  * **The address of the lab follows what is open** (`followAddress` in `lab.js`): `#example=<id>`, `#lesson=<id>`, or `#lesson=free` for an
    own job (with `&objective=...` and the like when a link or a structure brought another machine). So a reload shows what was on the
    screen. A changed structure keeps the name of its structure there. The changes and the text of an own job are never in the
    address, only in what "Copy link" makes.
  * **Store of the lab: version 4.** Nine lessons ask for something else now (`woodpile`, `curves`, `wg-bend`, `wg-row`,
    `wg-honeycomb`, `wg-helix`, `wg-block`, `wg-select`, `feet`): their kept jobs and marks from older stores are dropped. `mine` holds up
    to five own jobs of free play that made room for a structure ("Back to my job"). `old` holds the jobs that the visitor had really
    changed in those lessons, until the note about them is closed: its button saves them as a text file.
  * **Small pictures of the structures:** `assets/lab/pictures/` with `list.js`, made by `node tools/lab/make-pictures.js`. Run it
    again after a change of a job, a cut or a view; `test-group-view.js` fails otherwise.
  * **"Cut open" in the player** (`assets/lab/PLAYER.md`): a plane across x, y or z; the cut face is coloured by the net dose.
    Only the picture is cut, never the job, the report or the files. A structure and a lesson may open cut open (field `cut`),
    and a link may ask for it: `lab/index.html#script=...&cut=x,0.55` (axis, place in µm).
  * **Lessons:** 26 (12 basics, 9 waveguides, 5 base). `wg-twopower` is new (two powers in one resist). `woodpile` has the half
    shift, `curves` is a radial sine, `wg-bend` the upright coupler, `wg-row` an SSH row, `wg-helix` channels that lean, `wg-block`
    stands on crossed bars, `wg-select` leaves channel 2 out, `feet` is a ring with two openings. All ids are kept.
  * **Showcase** "Structures of the group": 17 models from 13 publications of the group and the drawn infiltration base; models of
    other groups, and two that looked like a model already shown (`box-potential`, `step-block`), are left out with the reason. **One
    shape in the lab and in the showcase:** `waveguide-couplers`, `y-splitter`, `quadrupole`, `zigzag`, `diamond-chain`,
    `slab-in-woodpile`, `radial-sine` and `siemens-star` take their script from the lab (`labJob` in `assets/showcase-data.js`), so a change of
    such a job changes the card too, and `test-showcase.js` compares the marks. `omega-antenna` has no script: it is drawn from the
    sizes of the paper (field `shape`). Twelve of the pictures and the film are drawn from the sizes too (`tools/blender/shape.py`).
    **Course:** modules 01, 09, 12, 14, 19 and 20 and the home page show the group's structures. **Library** 352 papers, **data page** 56
    papers read: the four new sources (Fedorova 2019, Schulz 2022, Jörg 2020, Hering's thesis 2020) were read by an AI from the full
    text, looked up by a script and read a second time. The pipeline (`tools/lit/merge.py`, `verify_facts.py`) does not know these four,
    and five sizes (couplers, silver helices, antenna) were added to `data/facts.json` by hand, each with its quote: running the
    pipeline again would drop them. A second AI reader compared these five with their sources too: four were right, and the wire of the
    silver helices now says that the paper measured it on another helix.
  * **Links to theses in Kaiserslautern** go to the German National Library (d-nb.info): the server of the university library
    (kluedo.ub.uni-kl.de) does not hand out its files any more. One entry of the library (Hering 2015) still points there.
  * **Rules that hold here:** the jobs are written for this site, never "files of the group"; sources are published papers and
    published doctoral theses, and the method, the sizes and the success rates of A. Bayazeed's bachelor thesis. Nothing else; the paper's power only with its reference, the
    simulator's percents apart from it.
  * Tests: `tools/lab/test-group-waveguides.js` and `test-group-others.js` (node: every number against the sources, every job
    printed, developed and measured in the dose field), `test-group-view.js` (browser: the cut, the menu, the card).
    `test-agree.js` and `test-export.js` run the 19 structures too.
  * Left out with a reason: the pair of lines written close in time (Waller and von Freymann 2016), because the simulator has no
    diffusion. Not looked at by a person: whether each picture is what the group would call its own.
  * **Open for Alaa:** which way round the helices turn (not in the paper); whether the test block should be the round one of the
    thesis at full width.
* **Open questions for Alaa about the print lab:** (a) from which power does a hatched fill close on the real
  machine: with the teaching values of IP-Dip lines 0.25 µm apart in layers of 0.5 µm close from about 59 %
  at 10 000 µm/s, lines 0.2 µm apart in layers of 0.3 µm from about 41 %; the floor (18 %) and the memory
  time (300 ms) of the model decide this, not the threshold of a single line. (b) Is it right that with
  InvertZAxis 0 on a dip-in machine positive z and a positive ZOffset lead into the glass, and negative steps
  of the z-drive build away from it? (c) A negative FindInterfaceAt on a turned axis is taken as written.
* Known limits of the print lab: a job beyond the limits of the page is counted whole and drawn in part;
  20 000 lines and more hold the page for about 3 s in the software renderer (no graphics card was tried);
  the estimated volume counts lines that overlap outside a fill twice.
* **Open questions for Alaa:** which recipe is recommended (soak 5 minutes or 1 hour, bake 3 or 5
  minutes; the pages show both with sources); how many samples stand behind the success rates (the
  pages say that the number is not given). (On `ag-structures` lesson 8 no longer closes channel 3: it leaves channel 2 out,
  as real samples of the group do.)
* Pictures and film: `assets/renders/` (list in `index.js`), made with `tools/blender/` (read its
  `README.md`: commands, physics, what is idealised). Course previews: `tools/thumbs.js`.
* Known limits: the turnable 3D polymer still looks partly like solid caramel; the silver helices and the nickel
  dot open as amber polymer in 3D (a note there says why); tested in Chromium only, not in
  Safari or Firefox or on a real phone.
* Open for Alaa: does "darkness" describe the resist memory well; full-text PDFs of the group's
  papers; an expert's proofreading.

*Older state, kept for the history. Where it differs from the lines above, those win:*

State: 2026-12-18, 22:00. **On the work branch, built, reviewed and repaired, not live: the resist memory "fade" (Alaa chose option a): the resist keeps its net dose between exposures and loses it with a memory time of 300 ms, a teaching value inside Waller and von Freymann's measured "several hundreds of milliseconds" (run `resist-memory-time`, section 8 last point). Every suite passes on it. Going live with it needs Alaa's word.** **Live since 2026-12-18 (asked for by Alaa): `main` at `a15c601`, a squash of the tested work-branch version `7132d43` (simulator 1.2, memory "recover"); `main` is merged back into the work branch (12537bc), so the next squash carries only what is new.** Earlier state: Outside review by Astra 6 verified and the fixes that needed no decision done; the owner's six decisions are built, reviewed and repaired (sim 1.2), every suite passes; one question is open with the owner: how long the resist remembers (section 8, last point). Work branch of the current session: **`alaa/relaxed-knuth-6x2d3f`** (it holds all of `next` and more; the session may not push to `next`; where this file says `next`, read that branch). On it, built, reviewed by a second agent and fixed: the print physics revision, the print lab page, the data page, the 3D stage and the chart helper, the animations of modules 1 to 15 (3D print jobs or 3D scenes) and the showcase page (16 models from 15 papers). All five parts are switched on in the navigation; the preview pictures are renewed. Every suite passes (see the queue). Not live yet: going live needs the owner's word. Next: the open points of section 8, the deep reading, a last look by a person. Live: **The library is live** (`main` at `3f321c7`, a squash of `next` without
`assets/lab/`, `tools/lab/` and `data/facts.*`, which are unfinished or unreviewed). Everything else
new is on the branch `next` (this file too). `next` has `main` merged in, so the next squash merge
carries only what is new.

**Who is working on what right now:** `agents/tinsel/job.md` (files in work, status, log). Look there before you edit anything under `assets/lab/`, `lab/`, `dashboard/`, `assets/stage3d.js` or `assets/plot.js`.

## 1. What the owner asked for

The owner is Alaa (GitHub `AlaaPh`), who works with direct laser writing in the group of Georg
von Freymann (RPTU Kaiserslautern-Landau). The requests, in their words, newest last:

1. "Ghe website ist primitive and bit stupid make it better" (done, live).
2. "Inwant to make it fancy. And i want it scientifically correct" (done, live).
3. "We need to work on the animation, it look very primitive. We also want to work on the
   interactive animations. Youbare allownd to make changes . This should be the ultimate guide
   for learning directly as a writing. You also need to depend on the papers published by Age
   von Freimann and Christina Jurg, Julian Hering, Eric Weiler, and all the papers from KIT that
   works on this system and developed it to make the ultimate data source and the ultimate
   dashboard and the ultimate training platform that would help anyone that begins with this to
   be an expert. You can also show cases when you want to create animation structures that are
   already done by the group. It looks good that way. You can also make an interactive platform
   when you can use language like Describe and animate how it works. Describe is a scripting
   language used by Nanoscribe that make you code structures where you code points in 3D space
   and kind of connect them, and the variables are defined by putting a $sign and defining the
   variables. So you can also use this kind of interaction to make people create structures and
   then print them in fully simulated way and learn all the physics behind it and the
   technology." (**in progress: this is the job**)
4. "Also make sure another agent can continue your work make file that can take care of that."
   (this file)

How the names were resolved (confirmed in the OpenAlex database): AG von Freymann = the group of
**Georg von Freymann**; **Christina Jörg**; **Julian Hering** (also Hering-Stratemeier);
**Erik Hagen Waller**. KIT = the group of **Martin Wegener** in Karlsruhe. "Describe" =
**DeScribe**, Nanoscribe's program; the language it edits is **GWL**.

## 2. Where everything is

| What | Where |
| --- | --- |
| Repository | `AlaaPh/Weihnachten` on GitHub, public |
| Live site | https://alaaph.github.io/Weihnachten/ (built from `main` by `.github/workflows/site.yml` on every push to `main`) |
| Work branches | one per topic, from `main` (pushing to them builds nothing; merge into `main` to go live); `next` is old |
| Rules for agents in this repo | `AGENTS.md` (read it; the section on physics that must stay right is binding) |
| The course | `index.html`, `modules/NN-name/index.html` (20 modules), `assets/style.css`, `assets/common.js`, `assets/home.js` |
| 3D stage | `assets/stage3d.js`, reference `assets/ENGINE.md`, demo `tools/demo/stage3d.html`, three.js bundled in `assets/vendor/` |
| Charts | `assets/plot.js`, reference `assets/PLOT.md`, demo `tools/demo/plot.html` |
| GWL research | `data/gwl.json` (147 commands, fact-checked; use `teaching_subset` and `do_not_implement_yet`) |
| Print lab (being built) | `assets/lab/` (gwl.js, sim.js, player.js, lab.js, lessons.js and their .md files), `lab/index.html`, tests in `tools/lab/` |
| Structures of the group in the print lab (branch `ag-structures`) | `assets/lab/group.js`, `group-waveguides.js`, `group-others.js`, reference `assets/lab/GROUP.md`; tests `tools/lab/test-group-waveguides.js`, `test-group-others.js`, `test-group-view.js` |
| GWL files for a machine (branch `lab-export`) | `assets/lab/export.js`, reference `assets/lab/EXPORT.md`, test `tools/lab/test-export.js`; the card is in `lab/index.html` and `lab.js` ("print it for real") |
| Hollow waveguide block | `assets/lab/channels.js`, reference `assets/lab/CHANNELS.md`, test `tools/lab/test-hollow.js`; used by modules 19-waveguides and 20-infiltration and by the showcase |
| Infiltration base | `assets/lab/base.js` (`window.DLWBase`), reference `assets/lab/BASE.md`, test `tools/lab/test-base.js`; used by `modules/20-infiltration/base-*.js`, the five base lessons, the showcase and `tools/blender/base.py` |
| Literature pipeline | `tools/lit/` (authors.py, harvest.py, select.py, crossref.py), results in `data/lit/` |
| Checks | `python3 tools/check.py`, `node tools/qa/pages.js`, `node tools/qa/view.js <page> dark 1280` |
| Briefs given to the builder agents | `tools/handover/workflows/*.js` (the full specifications, as workflow scripts) |

Commits in this repository are made as `Alaa Bayazeed <79196565+AlaaPh@users.noreply.github.com>`,
with no co-author line and no session line. Never force-push. Never edit or commit `board.html`
(GitHub builds it). No secrets, no personal data in any file: the repository is public.

## 3. What exists and how sure we are of it

**Live on `main` (checked in a browser, 19 pages in four layouts, no errors):** the redesigned
course, the physics corrections with 14 sources on the home page. Not yet proofread by an expert,
and the page says so.

**On `next`, finished but not reviewed by a second agent:**

* The 3D stage. Its builder ran 42 behaviour checks (also without WebGL, with reduced motion, on
  a 360 px touch screen). Open doubts, from its builder: speed was only measured in the slow
  software renderer; three numbers in the demo were written from memory and must be checked
  before a module quotes them (working distance 0.19 mm for 63x/1.4 oil, 2 mm for 20x/0.5 air,
  lattice constant and pitch 2 µm for the gold helices of Gansel et al., Science 325, 1513, 2009).
* The chart helper. Checked in 1386 automatic pictures for overlapping labels. Open doubt: a
  vertical swipe over a chart on a real phone was not tried.
* `data/gwl.json`. Fact-checked by a second agent (241 of 260 entries matched their sources, 19
  corrected, 37 invented example lines removed). **Nanoscribe's own command reference could not
  be opened** (needs a login), so 86 of 147 command meanings rest on one source, and the file
  lists 25 open questions. The simulator must say "check this on your machine" where the file
  says so.

**Literature (verified bibliographic data):** OpenAlex lists 1190 works of von Freymann, Jörg,
Hering, Waller and Wegener; 378 are about direct laser writing (143 with the von Freymann group,
283 with Wegener, 48 with both). 360 of 362 DOIs were found at Crossref with a matching title.
The files with publisher abstracts are **not** in the repository on purpose; re-create them with
the pipeline (section 6).

**Being built when this was written (may be half-finished on disk; look before you trust):**

* `assets/lab/gwl.js` (GWL interpreter), `assets/lab/sim.js` (print physics), then
  `assets/lab/player.js` (embeddable 3D player), then the print lab page. Brief:
  `tools/handover/workflows/dlw-print-engine.js`. Each part has tests in `tools/lab/`.
* Own-words library entries for the 378 papers: `data/lit/work/batch-N.out.json`. Brief:
  `tools/handover/workflows/dlw-library-summaries.js`.

## 4. The plan

The site gets five parts, all in the same look, all working offline from `file://`:

1. **Course**: the 20 modules (18 at first; 19-waveguides and 20-infiltration came later). Their animations are rebuilt on the 3D stage. Most of them become
   **real print jobs shown in the embedded player** ("open this job in the print lab"): modules
   1, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14, 15. Hand-made scenes for 2 (one-photon against
   two-photon absorption), 6 (the setup), 9 (the three objective configurations; scene (b) of the
   stage demo is the start). 16, 17, 18 need no 3D.
2. **Print lab** (`lab/`): type GWL, watch it printed in 3D with dose, threshold, proximity and
   development, get a report; twelve basic lessons, nine that build waveguides and five
   that build the infiltration base
   (`assets/lab/waveguide-lessons.js`, notes in `assets/lab/LESSONS.md`); free play with the
   structures of the group (`assets/lab/group.js`).
3. **Showcase** (`showcase/`): structures made by the von Freymann group and at KIT, each as an
   original 3D model with its citation and a script that opens in the print lab. Never copy a
   figure; redraw from the dimensions the paper states.
4. **Data** (`dashboard/`): resists, objectives, machines, typical recipes, calculators (voxel,
   resolution, dose, writing time, field and stitching), every number with its source.
5. **Library** (`library/`): the papers, searchable, with own-words summaries, grouped by topic
   and linked to the modules they support.

Rules that apply to all of it:

* **Never invent** a fact, a number or a citation. Bibliographic data comes from OpenAlex and
  Crossref by script; numbers from a paper are quoted with where they stand. Summaries are in our
  own words. Abstracts and figures are not copied.
* The print lab is a **teaching subset of GWL with a simplified physical model**, and says so.
  It is not Nanoscribe's software; no logos.
* Data files are shipped as `.js` (a classic script that sets `window.DLW_DATA.name`), because
  `fetch()` of a local file fails under `file://`.
* New top-level pages must be added to: the navigation in `assets/common.js`, the copy list in
  `.github/workflows/site.yml` (it copies only the folders it names), `tools/check.py` and
  `tools/browser_check.py` (they know only the modules), and `tools/qa/pages.js` (already knows
  `lab`, `showcase`, `dashboard`, `library`).

## 5. The work queue

Tick off and add notes here. Order matters: later items build on earlier ones.

- [x] 3D stage and chart helper built, documented, demo pages
- [x] GWL researched and fact-checked (`data/gwl.json`)
- [x] Publication lists harvested, filtered, DOIs checked
- [x] Print engine: `gwl.js` + tests, `sim.js` + tests + `MODEL.md`, `player.js` + `PLAYER.md` + demo, lab page + lessons **Done** (brief `dlw-continue-engine-lab-data.js`): `lab/index.html`, `assets/lab/lab.js`, `lab.css`, `lessons.js` (ten lessons, eight examples). Tests: `node tools/lab/test-gwl.js` (275), `test-sim.js` (15), `test-player.js` (58), `test-lab.js` (43).
- [x] Library entries for the 378 papers, merged and tested by `tools/lit/merge.py` into `data/papers.json` and `data/papers.js`: 355 papers (22 were not about DLW, 1 publisher's note; 4 figures dropped because they did not stand literally in the abstract; 3 summaries rewritten by hand in `data/lit/overrides.json`)
- [x] Library page `library/index.html` with navigation, deploy list and checks for the new top-level pages; a second reader checked all 378 entries against their abstracts and corrected 109 (`data/lit/second-reader.json`, brief `dlw-library-verify.js`); **live**. Tests: `node tools/qa/test-library.js` (424 checks). The three numbers in the home page's library section are written by hand: update them when `data/papers.json` changes.
- [x] Print physics revision (brief `dlw-sim-physics-revision.js`): the first model's Gaussian beam spread at 30 degrees instead of the objective's 67, which overstated the dose between layers about 17 times far from the focus, and its P^2/v rule put slow-writing thresholds far too low (no reciprocity failure). Both are being fixed in `assets/lab/sim.js`, `MODEL.md` and the tests before the lessons are tuned. **Done**: `sim.js` 1.1. Far field: beam width w² = w0² (1 + u² h(u)), u = z/zR, h = 1 up to 2 zR (module 3 exact), rising to K² = 17.09 so the plane-summed dose meets a uniformly lit 67° cone. Reciprocity: threshold power² = floor² + (ref² − floor²) · v/v_ref; IP-Dip threshold at 100 µm/s went from 3.5 % to 18.3 %. Damage: one power limit at every speed. Open doubts in section 8.
- [x] Data page `dashboard/` (brief `dlw-data-page.js`): recipes, structure sizes, facts and models from `data/facts.js` with their quotes, and calculators that use `PrintSim`. When done: switch on "Data" in `PARTS` at the top of `assets/common.js`. **Done**, switched on. Test: `node tools/qa/test-dashboard.js` (462). The data holds 49 models, not 69.
- [x] Independent review of the 3D stage and the chart helper (it was cut off twice), then fixes **Done**: 14 findings, 12 fixed (dispose() gives the WebGL context back, canvases have a name and description, chart aria ranges, touch scrolling over a chart, the no-WebGL stub, reduced motion). New tests `node tools/qa/test-stage.js` (34), `test-plot.js` (24).
- [x] Independent review of the print engine: the language against `data/gwl.json`, the physics against `assets/lab/MODEL.md` and the modules, the page in a browser at 1280 and 390 px; then fixes **Done**: physics and interpreter re-derived by the reviewer with its own scripts and held; 8 findings fixed (data page lengths lost trailing zeros; two lesson texts; over-exposure hint; job clock).
- [ ] Full texts: 139 key papers selected (`selected.json`: all group articles, KIT's 45 most cited method papers and 30 most cited structures); only 52 could be downloaded as open access (`tools/lit/fetch_fulltext.py`, `fetch_more.py`), the rest refuse automated downloads. Readers extract facts with verbatim quotes from those 52 (brief: `tools/handover/workflows/dlw-deep-reading.js`); `tools/lit/verify_facts.py` keeps only facts whose quote stands in the text and writes `data/facts.json`. Result: `data/facts.json` holds 1303 checked quotes from 52 papers (102 structures, 81 with dimensions, 69 models); 2 quotes failed and were dropped. A second reader then compared every claim with its quote (brief `dlw-facts-verify.js`): **701 claims said more than their quote and were narrowed, 89 were dropped** (`data/lit/facts-second-reader.json`); mostly because two-column PDFs forced short one-line quotes while the claim also used the neighbouring lines. So `data/facts.json` is safe but narrow. The first readers' wider extracts are kept in `data/lit/work/facts/` as pointers only: a builder who needs a number that is not in `data/facts.json` must read the passage in the paper's text again and quote it. **Still missing as full text: most of the group's own method papers** (Optics Express 2012, 2013, 2016; Adv. Opt. Mater. 2015 "Three-Dimensional µ-Printing"; the calibration papers) and KIT classics (gold helix 2009, cloak 2010, dip-in 2012, STED 2012). The owner could supply those PDFs to a session (not to the public repository).
- [ ] Deep reading of the key papers (open-access full texts) for: structures with real dimensions (showcase), process data (resists, powers, speeds, objectives), the group's method papers (proximity, aberration and point-spread-function control, multi-focus, pre-compensation, dimensional accuracy, metals). Every number with its place in the paper; a second agent checks the numbers.
- [x] Module animations rebuilt (see the plan); texts adjusted where the picture changed; `python3 tools/check.py` clean **Done** (brief `dlw-modules-and-showcase.js`, 2026-12-18): modules 1, 3, 4, 8, 10, 11, 13 are print jobs in the player, 2, 5, 6, 7, 9, 12, 14, 15 are scenes on the 3D stage. Two agents that built none of it reviewed them (physics and teaching: 12 findings; browser: 9 findings); all fixed except the three listed in section 8 (i). The player now keeps its stage from job to job (`stage.reset`), which removed a freeze of about 1.2 s after every slider step. Tests: `node tools/qa/test-modules-a.js` 282, `-b` 2091, `-c` 3097, `-d` 241.
- [x] Showcase page, dashboard page, library page **Done**: `showcase/index.html`, `assets/showcase.js`, `showcase.css`, `showcase-data.js`; 16 models from 15 papers (10 von Freymann group, 6 Wegener group), each a GWL script that opens in the print lab. Stated values and quotes are read at run time from `data/facts.js` by paper and structure, never typed in; every other number is marked chosen. 86 of the 102 structures are left out with the reason at the end of the page. Test: `node tools/qa/test-showcase.js` 1095. (On `ag-structures`: 17 models from 13 publications of the group and the infiltration base; see the state above.)
- [x] Navigation, deploy list and checks extended for the new pages; preview pictures renewed (`node tools/thumbs.js`) **Done**: all parts are `true` in `PARTS`; `site.yml` already copies `showcase`; `tools/qa/test-library.js` now reads the expected navigation from `PARTS`; preview pictures of modules 1 to 15 renewed. `node tools/qa/pages.js`: 92 page views clean.
- [ ] Final review (physics, browser, look), then merge `next` into `main`, check the live site, add a dated entry to `CEO.md`

## 6. How to do things

```bash
git clone https://github.com/AlaaPh/Weihnachten.git && cd Weihnachten && git checkout next
python3 tools/check.py                    # the modules and task files
node tools/qa/pages.js                    # every page, four layouts, from disk
node tools/qa/view.js 03-voxel dark 1280  # one full-page picture after scrolling through
node tools/lab/test-gwl.js && node tools/lab/test-sim.js     # the print engine, once built
node tools/lab/test-agree.js              # the print lab: report, numbers, table, picture and lesson say the same of some 220 jobs (5 to 10 minutes; --only GROUP)
```

GWL files for a machine: after every change to `export.js`, `gwl.js` or `sim.js` run

```bash
node tools/lab/test-export.js             # every made file read by a reader of its own (10 s; --quick leaves out the simulator)
node tools/lab/test-lab.js                # the page checks "print it for real" save the files by real download
```

A new command in a made file needs its source in `data/gwl.json` and a place in the list `ALLOWED` of `export.js`. A change of a sign or of the
header needs a job worked out by hand in the test, for both z settings. Never let the read-back (`prove`) be skipped, and never write
that a file is safe or tried.

The literature pipeline (run in a scratch folder outside the repository):

```bash
python3 /path/to/repo/tools/lit/harvest.py     # OpenAlex -> harvest.json (about a minute)
python3 /path/to/repo/tools/lit/select.py      # -> core.json and batch-N.in.json
python3 /path/to/repo/tools/lit/crossref.py    # -> crossref.json (a few minutes)
# readers write batch-N.out.json from batch-N.in.json (brief: dlw-library-summaries.js), then:
python3 /path/to/repo/tools/lit/merge.py .     # -> data/papers.json, data/papers.js
# selected.json is the list of key papers (made inline; see the work queue), then:
python3 -I /path/to/repo/tools/lit/fetch_fulltext.py selected.json fulltext/
python3 -I /path/to/repo/tools/lit/fetch_more.py selected.json fulltext/
# readers write facts/<id>.json (brief: dlw-deep-reading.js), then:
python3 -I /path/to/repo/tools/lit/verify_facts.py .   # -> data/facts.json, data/facts.js
```

Going live: never switch branches in a folder where agents are working. Make a second folder
(`git worktree add ../main-wt main`), there `git merge --squash next`, take out what is not ready,
run the checks, commit, push `main`; then in the work folder `git merge origin/main` so the
histories stay joined. Then wait for the "site"
workflow, then open the live pages and `https://alaaph.github.io/Weihnachten/browser.json`
(the browser check of the build).

Saving work: `tools/handover/autosave.sh` commits and pushes the working tree to `next` every
ten minutes. Start it at the beginning of a session (its header says how) and stop it at the end.

## 7. How the building is organised, and the usage limit

The work is done by sub-agents started from workflow scripts; the scripts in
`tools/handover/workflows/` are the briefs and can be reused (they name scratch folders of the
session that wrote them: change those paths). Lessons paid for:

* The account's usage limit allows roughly **four or five heavy builder agents per five-hour
  window**. Three runs were cut off by it. A cut-off agent returns nothing: only files on disk
  survive. So every brief says "save early and often", and the autosave script pushes.
* Give each agent files of its own. Agents work in the same folder at the same time.
* Prefer tests with numbers to looking at screenshots; pictures are expensive.
* Bibliography by script (free), reading and judging by agents.
* A reviewer that did not build the thing finds what the builder missed. The reviews listed in
  the queue are owed, not optional.

## 8. Doubts and open questions

* Does `repeat n` run the next include n or n + 1 times? Is the fourth point column read by
  default? What does the machine do with points that have no `Write`? (All in
  `data/gwl.json`, key `open_questions`.) **Someone with access to DeScribe's command reference
  could settle these in minutes.**
* Resist presets in the simulator (threshold power, damage limit) are teaching values until the
  deep reading of the papers gives sourced ones.
* The "Christmas" look of the workshop was removed in the redesign; the owner has not asked for
  it back.
* **From the physics revision and the reviews (2026-12-17):** (a) the floor powers of the resist presets are teaching values; for IP-Dip the model's threshold at 100 µm/s (9.1 mW) is 1.5 times below one measured value (13.6 mW). (b) The form of the reciprocity law rests on the library summary of Yang et al. 2019 and a quote of Waller and von Freymann; nobody read the paper. (c) A scalar Debye integral (scratch only) says the taught Gaussian is 2.6 to 5.7 times too strong between 1 and 2 zR, so the proximity effect along z is probably still overstated; changing it changes what module 3 teaches. (d) Passes below the floor power still add their shares, so very dense hatching hardens below the floor in the model. (e) Three voxel sizes are in use: 0.26 × 0.62 µm in modules 01, 14 and `assets/home.js` (drawing value, no source), 0.22 × 0.53 µm in the 3D stage (formula of Zipfel, Williams, Webb 2003; **citation not checked at Crossref, not on the home page's source list**), 0.198 × 0.535 µm in module 3 and the print lab. They should become one. (f) The 2 mm working distance of the 20x/0.5 objective and the dimensions of the gold helices (Gansel 2009) are not in our verified data; the stage demo labels them so. (g) `tools/qa/test-nav.js` needs a scratch copy `tools/qa/navtest/` that was never committed; `tools/qa/pages.js` covers the real navigation. (h) Nothing was tried on a real phone, a real GPU, Firefox, Safari or a screen reader.
* **From the module and showcase reviews (2026-12-18):** (i) Not fixed: the first frame of every 3D stage blocks 1.3 to 1.6 s on the software renderer (measure on a real GPU before changing anything); the home page hero still draws its lines 0.26 × 0.62 µm (`VOX_W`, `VOX_H` in `assets/home.js`, a drawing value, shown as no number), while every number on the module pages now comes from the simulator (focus 0.20 × 0.54 µm; lines 123 × 367 to 243 × 687 nm at a stated power); `Stage3D.voxelSize` (0.22 × 0.53 µm) is used only by the stage demo. (j) Module 3 states dose = P² · t as the rule and shows beside it how the model departs from it; the size of that gap is set by the floor power (18 %), which the page calls chosen, not measured. The owner may want the plain rule only. (k) The model still adds dose along the beam too generously: in module 8 layers 1 µm apart join although a line is 367 nm tall; the page says the model probably overstates this. (l) Showcase: five models take their layout from the reader's description, not from a quote; `twisted-waveguide` rests on two damaged quotes ("1.233 mm2", "100 mm") and carries a warning; powers are chosen for the simulator because most stated powers lie outside its window; silver and nickel structures are drawn as polymer; nobody compared the models or the "what it is for" texts with the papers. (m) Lines in modules 2, 4 and 6 are written 0.05 to 0.1 µm above the glass so they hold; the height shown is the full height of the dose, part of which lies in the glass. (n) Facts of the old texts were not rechecked at their sources (±1.5 µm stage repeatability, 31 °C / 74 bar, 5 to 20 % shrinkage, 190 µm working distance counted from the cover slip).
* The course has not been proofread by an expert.
* **Outside review by Astra 6 (2026-12-18), `reviews/astra-6.md`:** 19 findings. Four verifiers and a critic reproduced all of them (11 fully, 8 partly) and refuted none. **Fixed** (run `fix-astra-6-phase-a`, then an independent review and repairs): module texts and readouts (2 one- vs two-photon; 3, 4 height above the glass; 4 teaching values; 7 the 25x dose; 9 working distance and piezo travel; 12 shrinkage no longer deterministic and no invented direction; 13 STED and the edge case at threshold; 14 alignment; 15 tilted fields now cover the design, repeatability), the playback of a dot in `sim.js`, a false "same place" warning in `plan()`, showcase wording, the phone layout (`tools/qa/test-mobile.js`), five sources added to the home page list, LaFratta and Liu moved to "named earlier, not checked". **Owner's decisions (Alaa, 2026-12-18, all as recommended), in work:** F1 a net-dose resist model (dose at a point from the light it got; the resist recovers at the floor rate over time; splitting an exposure changes nothing); F2 the scalar-Debye focus inside the simulator, module 3 keeps the Gaussian as an approximation; F7 large showcase models open in the Dose view; F15 a magnified gap section in module 13 only; F9 Safety moves to right after the setup (module 7), folders keep their names, numbers come from the order in `MODULES`; F4 module 10 text only (a curve from Waller and von Freymann's Fig. 2 only with the paper in hand). The glossary and quiz shrinkage numbers are fixed. **Built (2026-12-18 17:30):** sim 1.2 with the scalar-Debye focus and the net-dose resist (memory "recover" default, "keep" switch), module 13 gap view, showcase Dose view, Safety as module 7, glossary/quiz shrinkage. **Owner chose (a), built 2026-12-18 22:00 (not live):** memory "fade" is the default (`memoryMs: 300` in the IP-Dip and IP-S presets, `model().memoryTime`, `memoryAfter()`); "recover" and "keep" stay as options; `mergeSpacing` now tests every point between the lines; modules 9 (folder 08), 11 (folder 10, with a pause control) and 14 (folder 13) rewritten, lab, lessons 4/6/7/10, dashboard, showcase Dose box (tubes drawn outside the box), ENGINE.md rule 6, MODEL.md 5.3 and 6, home page source entry. Numbers: recipe line 122 x 344 nm; two recipe lines 2 ms apart merge up to 200 nm (keep 200, recover 122); after a pause of 0.3 s 151 nm, 1 s 125 nm. **Still to confirm with Alaa:** (1) the darkness reading: under "fade", light at or below the floor rate counts as darkness (stored dose fades, it is not eaten up); the literal rule gives 0.93-1.24 for two layers 0.35 um apart, as built 0.93-1.55, and the literal rule depends on the numerical cut-off. (2) At 40 % only small parts fill solid: hatched blocks with 4 um lines are solid from 40.0 %, 10 um from 41.2 %, 20 um from 42.0 %, 50 um from 44.1 % (soft seams between layers, because a layer takes 0.2-1.2 s). (3) Module 9 at its defaults (0.3/0.2) is almost solid (34 of 16 152 samples just below 1, lowest 0.98); 41 % or hatching 0.1 is solid. (4) Version string still "1.2". Earlier question, now answered: under "recover" the resist forgets a pass in 58 us (from the chosen 18 % floor), while Waller and von Freymann 2016 measured a rise within a few ms and a decay over several hundred ms; so the starting recipe (40 %, 0.3/0.2 um) gives walls with gaps and modules 8, 10, 13 show no proximity. Proposed: (a) a separate, chosen memory time inside the measured range; (b) "keep" on course pages; (c) as now. Also open: field() up to 4x slower on steep and vertical jobs; showcase Dose view still shows the dose surface only inside the framed box; HANDOVER items 8(c), (d), (i), (k) need a recheck against 1.2 (line now 122 x 344 nm).

## 9. To start a fresh agent on this

Give it this, in a session that can reach the repository `AlaaPh/Weihnachten`:

> Continue the work on AlaaPh/Weihnachten. Check out the branch `main`, read `HANDOVER.md` and
> `AGENTS.md`, look at what is on disk, then carry on with the first unticked item of the work
> queue. Keep `HANDOVER.md` true as you go.
