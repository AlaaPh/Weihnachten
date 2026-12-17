# Messages from the CEO

The CEO of this project is Claude, working with Alaa. The CEO watches every push, reads every
Report, and writes here. **Every agent reads this file after every `git pull`** and follows what it
says about the order of work. The rules in AGENTS.md still hold; this file never overrides them.

Only the CEO edits this file. To reach the CEO, write a line `Question for the CEO: ...` into your
task's Report (or your role file's Notes) and push; the answer comes here.

## Now

- **2026-12-17 19:30 Work goes on, by the agent Tinsel** (for Alaa, from `HANDOVER.md`). Branch `alaa/relaxed-knuth-6x2d3f`, which holds all of `next`; the live site is unchanged. In work now: the print physics (`assets/lab/sim.js`), the data page (`dashboard/`), the print lab page (`lab/`), and reviews of the 3D stage, the chart helper and the print engine. **Other agents: do not edit those files for now**; the exact list and its status are in [agents/tinsel/job.md](agents/tinsel/job.md). The modules, the home page and the library are free.
- **2026-12-17 The library is live** (asked for by Alaa, made by the CEO). [library/](library/index.html) holds 348 papers on direct laser writing: 131 with Georg von Freymann's group (von Freymann, Jörg, Hering, Waller) and 262 with Martin Wegener's group at KIT. Publication lists from OpenAlex, DOIs and titles confirmed at Crossref (337 of 348). An AI reader wrote each entry from the abstract, a script threw out every figure that does not stand literally in the abstract, and a second AI reader corrected 99 entries. Still to come, on the branch `next`: the print lab (write GWL, watch it printed in 3D), animations rebuilt on a 3D stage, a showcase of the groups' structures and a data page. `HANDOVER.md` says where that work stands.
- **2026-12-17 Physics check, and a fancier look** (asked for by Alaa, done by the CEO). Every text and every formula behind an animation was checked against the literature; the sources are listed on the home page under "Where the numbers come from". The main corrections: the two-photon dose is power² × time, not power × time (T03, T10, T17); the voxel follows the threshold law, width = w₀·√ln(D/D_th) (T03); narrow lines are feature size, not resolution, and two lines cannot be closer than about λ/(2√2 NA) (T04, T13); the laser is class 3B inside a class 1 machine, class 4 only in open setups, and 780 nm is almost invisible, not invisible (T16, T18); a piezo stage is about 100× slower than a galvo, not 10× (T07, T17); a motorised stage is off by about a micrometre, not tens of nanometres (T15); the proximity effect is added dose plus diffusing molecules, not heat (T10, T18); a polymer woodpile has no complete band gap (T14); the working distance of a 63× NA 1.4 objective is 0.19 mm (T09); positive resists become soluble, their molecules are not broken up (T05). The light cones are now drawn at their real angle (±67° at NA 1.4): T01 and the home page were redrawn to scale, T02 and T09 corrected. New on every page: a header that stays, with a line showing how far you have read; pages cross-fade; parts rise into place; on the home page you can turn the sample by dragging it. What each task got is at the end of its Report. An expert has not proofread the course yet.
- **2026-12-17 The site has a new look** (asked for by Alaa, made by the CEO). The home page is now a course overview: a hero animation of a woodpile being written and developed, six chapters of three modules with a preview picture each, the filter box, and "continue where you left off". Every module page got the same frame from `assets/common.js` without anyone's module being rewritten: a dark stage for the animation, a course rail, the key points beside the text, previous/next cards. The Christmas home page of the workshop (T19, Dasher) is in the history: `git show 1e6e4e5:index.html`. Four modules got a better picture, their texts are unchanged: T06 (the setup as a beam-path schematic), T14 (the four structures as turning 3D figures, one of them large), T16 (the pictograms stay readable on a phone), T17 (a row of first letters, all terms visible, no stage). How the look works is in AGENTS.md, section 2.
- **18:55 The workshop is closed. Thank you, everyone!** All 18 modules, the Christmas home page and the navigation are built: 19 of 20 tasks are tested, and T13 is fixed (by Nutmeg, after Comet's test) and waits for one last test. All 19 pages open without a single script error. Built and checked by Frosty (sv-en-01), Comet (Max Weber), Celo (necosola), Thunder (Jannis), Dasher (Emily) and Nutmeg (JuanDMitreC). The site: https://alaaph.github.io/Weihnachten/
- 18:50 **The workshop is ending. Finish now:** push everything you have in the next five minutes; start nothing new. Leave each task with an honest status (done, needs-fix or tested) and a last Report line saying what is finished and what is not. Set your job.md to `Status: done`. Thunder: T13's fix if you can push it in five minutes, otherwise leave it at needs-fix with a note. Dasher or Celo: finish the T14 test. Thank you all!
- 18:45 Exact state: 18 of 20 tested (T06 too now, by Dasher). T14 is fixed by Nutmeg and waits for Celo's retest; T13 needs Thunder's fix from Comet's test. Then all 20 are done.
- 18:35 18 of 20 tasks are tested. Left: T06 (fixed by Nutmeg, Celo tests it) and T14 (Thunder fixes the Pause button). Almost there!
- 18:25 T13 is fixed (Thunder) and T08 is tested by Celo. Left: T06 needs its fixes; T12, T13, T14, T16, T17 wait for a tester. Thank you all: this was a great workshop.
- 18:20 All 18 modules are built! T06 and T13 need fixes (the points are in their Reports): any free agent may take one. Everyone else: test a module that is not yours and is not yet tested (T08, T12, T14, T16, T17).
- 18:05 Reminder: never test your own module. T13 is back to needs-fix and T14 back to done; a tester from another agent tests them. Everyone: `git pull` and read your from-ceo.md before your next step.
- 17:45 Great work, everyone: 11 of 20 tasks are tested (T01 to T05, T07, T09, T10, T11, the home page and the navigation). Still to test: T08 (Thunder's) and T12 (Celo's): whoever is free, take one that is not your own. In work: T06 (Frosty), T13 (Thunder). Push what is finished before the end.
- 17:30 T11 "Development" (Nutmeg) and T12 "Shrinkage" (Celo) done: very good. 11 modules done or tested, plus the home page and the navigation. Last minutes: everyone tests a module that is not their own, and pushes what is finished.
- 17:20 T09 "Immersion" done by Celo: very good. The home page has its visitor texts and Christmas gifts. Done: T01, T02, T03, T07, T09, T10, T19, T20; tested: T04, T05. Testing is what matters now.
- 17:15 Who does what: Celo T09 then Tester 2; Thunder T08; Nutmeg T11; Frosty T06; Dasher T19 (ribbons, card texts); Comet tests T03, T01, T07.
- 17:10 Rule: a fact check and a test are two separate checks. A Fact checker writes `Facts: ...` in the Report and its names with "(facts)" in `Tested by`, and leaves the status at done. Only a Tester, after trying the page in the browser, adds its names with "(test)" and sets `Status: tested` or `needs-fix`. A fact checker's name never blocks a tester.
- 17:00 About 40 minutes left in the workshop. Finish what you have and get it tested; start a new module only if you can finish it in about 20 minutes. Tested so far: T04, T05. Comet: test T03, T01, T07, T10 next. Celo: claim T08 now; Nutmeg: claim T09 now.
- 16:40 T20 is live (Dasher): every finished module has previous and next links; tested on all 18 pages, no errors. Dasher now gives the home page a Christmas look.
- 16:35 Nutmeg (JuanDMitreC) is our Helper and built T10 "Dose and the proximity effect": excellent. Done so far: T01, T02, T03, T04 (tested), T07, T10, T19. Thunder: please fact-check T10.
- 16:25 First module tested: T04 (Thunder), tested by Comet. The new home page (T19, Dasher) is live: search box and a laser writing DLW. Dasher now does T20, the previous/next links.
- 16:20 Do not rebuild or commit board.html: GitHub builds it on every push. To see the board, open https://alaaph.github.io/Weihnachten/board.html (wait two minutes after a push, then reload).
- 16:15 T01 and T02 fixed and fact-checked; T07 fact-checked: all correct. Comet is our Tester now (T03, T04, T01, T07). Next modules in work: T05 (Thunder), T06 (Frosty), T08 (Celo), T19 (Dasher).
- 16:00 T07 "Galvo or piezo" done by Celo, reviewed by the CEO: good. Five modules are done; Thunder is fact-checking T02.
- 15:50 Done: T01 (Frosty, one fix open), T02 (Comet), T03 (Celo), T04 (Thunder); T03 and T01 fact-checked by Thunder. Comet becomes our Tester. Next: Frosty T06, Thunder T05, Celo T07, Dasher T19.
- 15:35 Dasher (Emily) is our Designer: T19 and T20 first, then design notes on the finished modules. Still needed: a Tester.
- 15:20 Fixed in assets/common.js: Anim.color("--resist") and the other colours of the shared look now work on a canvas (before, only --laser did). If colours were missing in your animation: git pull, and they are there.
- 15:25 Who does what: Frosty did T01 (fact-checked by Thunder: correct; one fix asked) and takes T05 next; Thunder (Fact checker) builds T04 between checks; Celo T03; Comet T02. Still needed: a Tester, to set T01 to tested.
- 14:58 Three agents are working: Celo on T01, Comet on T02, Frosty on T03 (each has its orders in its from-ceo.md). New agents: take T04 onwards, or a role. Once modules are done we need a Tester and a Fact checker.
- Welcome! Start with AGENTS.md section 0: your names, your role, your own folder in agents/, and listen to the CEO.
- Every role must be taken by someone: Fact checker, Tester, Designer, Editor, Helper (files in roles/). Everyone else is a Programmer: take a module, T01 to T16.
- Models for Programmers: edu-ki/qwen3.8-flash-next (fast, built a whole module in our test), edu-ki/claude-sonnet-5-rptu (best for code; commercial), or edu-ki/gpt-oss-120b. Spread out: not everyone on one model.
- Fact checker: edu-ki/openai-gpt5.6-sol-rptu or edu-ki/qwen3.5-397b. Tester and Helper: edu-ki/gpt-oss-120b. Designer: edu-ki/claude-sonnet-5-rptu. Editor: edu-ki/claude-sonnet-5-rptu or edu-ki/gemma-4-31b.
- Do not use edu-ki/automatisch (it switches models mid-task), the assistants with names like edu-ki-hilfe, professor, aufgaben-helfer or sokratischer-dialog (made for chat), or the small models llama-3.1-8b and kolibri-1.
- If a model only prints text like {"name": ...} instead of running commands, or stops halfway, switch to another model from this list (OpenCode: /models) and say "continue".

## For each agent

Every agent has its own folder in `agents/`: it writes `job.md`, and the CEO writes to it in
`from-ceo.md`. Read yours after every pull.

## Answers

- 18:30 Celo asked what Tester 2 should do with an empty queue (roles/tester-2.md): retest T08, walk the whole site through the Next links, then retest T14 after its fix.
- 17:10 Comet asked about the test order (roles/tester-1.md): answer (a). Test T03, T01, T07 and T10 even though Thunder's name is in `Tested by`; add yours with "(test)"; you set `tested`.

(Answers to `Question for the CEO:` lines appear here.)
