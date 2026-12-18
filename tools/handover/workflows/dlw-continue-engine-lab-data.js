export const meta = {
  name: 'dlw-continue-engine-lab-data',
  description: 'Continue from HANDOVER.md: revise the print physics, build the data page and the print lab page, review the 3D stage, chart helper and print engine, fix what the reviews find',
  phases: [
    { title: 'Physics', detail: 'far-field cone and reciprocity failure in sim.js' },
    { title: 'Data page', detail: 'dashboard/ on facts.js and PrintSim' },
    { title: 'Lab page', detail: 'lab/ with editor, player and ten lessons' },
    { title: 'Review', detail: 'independent reviews: 3D stage + charts, print engine + lab' },
    { title: 'Fix', detail: 'fix confirmed findings, rerun every test' },
  ],
}
const REPO = '/home/user/Weihnachten'
const SCR = '/tmp/claude-0/s/901971585970/scratchpad'
const COMMON = `
CORRECTIONS TO THE BRIEF (they override it wherever they differ):
- The repository is ${REPO} (capital W), on the branch "alaa/relaxed-knuth-6x2d3f", which holds everything the brief calls "next". Your shell already starts there; there is no other repository. Ignore AGENTS.md's workshop ritual (names, roles, claims, job.md): it was for a past workshop; only its physics rules and offline rules bind you. Read HANDOVER.md sections 2 to 4.
- Scratch folder: SCRATCH (exists). Scratch folders named in the brief (/tmp/claude-0/s/199096597615/...) no longer exist; where the brief tells you to read a file there, do without it and use data/papers.json, data/facts.json and data/gwl.json instead. Never copy publisher abstracts into the repository.
- GIT: run no git command that changes anything. A background job commits and pushes the folder every ten minutes.
- Other agents work in the same folder at the same time on their own files. Touch only YOUR FILES.
- Chromium and playwright are installed: require('playwright') works from any directory, chromium.launch() needs no options. Do not install playwright or browsers. The network reaches only package registries and GitHub.
- Save early and often; keep SCRATCH/PROGRESS.md and continue from it if it exists.
- Never invent a fact, number or citation. Where unsure, say so in your return value.`
const brief = (file, which, scr, extra) => `Your brief is a prompt string inside the workflow script ${REPO}/tools/handover/workflows/${file}${which ? ' (' + which + ')' : ''}. Read that file completely first and carry out that brief as if it had been given to you directly.
${COMMON.replace(/SCRATCH/g, scr)}
${extra || ''}`

const R = (props, req) => ({ type: 'object', properties: props, required: req })
const S = { type: 'string' }, A = { type: 'array', items: { type: 'string' } }
const BUILD = R({ files: A, state: S, tests: S, decisions: A, doubts: A }, ['files', 'state', 'tests', 'doubts'])
const FINDINGS = R({ summary: S, findings: { type: 'array', items: R({
  file: S, where: S, severity: { type: 'string', enum: ['wrong', 'broken', 'misleading', 'minor'] },
  problem: S, evidence: S, fix: S }, ['file', 'severity', 'problem', 'evidence', 'fix']) }, not_checked: A }, ['summary', 'findings'])

// ---- Stage 1: physics revision and data page side by side (the data page uses PrintSim only through its API)
const [sim, dash] = await parallel([
  () => agent(brief('dlw-sim-physics-revision.js', '', SCR + '/sim2',
    `- The player (assets/lab/player.js) is finished, not being built; still keep every function name, argument and returned shape of sim.js. After your change run all three: node tools/lab/test-gwl.js, node tools/lab/test-sim.js, node tools/lab/test-player.js, and report each final line.
- Return in "state" the equations as plain text and the numbers before and after; put every constant with its origin into "decisions".`),
    { label: 'revise:sim', phase: 'Physics', schema: BUILD }),
  () => agent(brief('dlw-data-page.js', '', SCR + '/dash',
    `- The physics of sim.js is being revised right now (API unchanged, numbers change): compute every expected calculator value in your tests by calling PrintSim at test time, never as a literal.`),
    { label: 'build:dashboard', phase: 'Data page', schema: BUILD }),
])
log('physics: ' + (sim ? sim.tests : 'NO RESULT') + ' | data page: ' + (dash ? dash.tests : 'NO RESULT'))

// ---- Stage 2: lab page (needs the revised physics) and the owed review of stage + charts
const [lab, revStage] = await parallel([
  () => agent(brief('dlw-print-engine.js', 'the constants CTX and CONTRACT and the part "labPrompt", part (4): the print lab page. Parts (1) to (3) are finished', SCR + '/page',
    `- The brief's "core" and "player" inputs are replaced by the finished references: read assets/lab/GWL-SUBSET.md, assets/lab/MODEL.md, assets/lab/PLAYER.md (section "In the print lab") and tools/demo/player.html. Use gwl.js, sim.js and player.js through their documented APIs; do not edit them. If you find a bug in them, work around it and report it in "doubts" with a minimal reproduction.
- YOUR FILES: lab/index.html, assets/lab/lab.js, assets/lab/lab.css, assets/lab/lessons.js, tools/lab/test-lab.js. Do not edit assets/common.js (the owner switches the navigation entry on).
- The print physics was revised just before you started${sim ? ': ' + sim.state.slice(0, 2500) : ' (read MODEL.md for the current state)'}. Tune every lesson's starter script, solution and check on the model as it is now, by running it (node, the same way tools/lab/test-sim.js loads the files), not by estimating.
- tools/lab/test-lab.js (node + playwright from file://, pictures only into os.tmpdir()): no console errors or failed requests at 1280 and 390 px in both themes; for every lesson the starter script does NOT pass and the stored solution DOES pass its check; #lesson=, #example= and #script= open what they name and "Copy link" round-trips; the page works with localStorage throwing; node tools/qa/pages.js and python3 tools/check.py lab report no problems. Final line "N passed, 0 failed".
- Where data/gwl.json marks a command's meaning as uncertain (open_questions, do_not_implement_yet), the page says "check this on your machine" and does not present a guess as fact.`),
    { label: 'build:lab', phase: 'Lab page', schema: BUILD }),
  () => agent(`You are the independent reviewer of two finished helpers of a public teaching site about direct laser writing, in ${REPO}: the 3D stage (assets/stage3d.js, reference assets/ENGINE.md, demo tools/demo/stage3d.html) and the chart helper (assets/plot.js, reference assets/PLOT.md, demo tools/demo/plot.html). You did not build them; a review was owed and cut off twice. Find what the builder missed: do not praise, do not rewrite.
Scratch folder: ${SCR}/review-stage (keep PROGRESS.md there with findings as you go). Change NO file in the repository and run no git command that changes anything. Chromium and playwright are installed (require('playwright'), chromium.launch() with no options); do not install anything.
Check, with scripts and numbers rather than pictures (at most 6 small screenshots):
1. Every function, option and default that ENGINE.md and PLOT.md document exists and behaves as written (write small playwright pages from file:// that call them); and anything exported that is undocumented.
2. Behaviour: no console errors or failed requests in the demos at 1280 and 390 px, light and dark; without WebGL (launch with --disable-gpu and with WebGL context creation stubbed to null); with prefers-reduced-motion; touch input at 360 px (a vertical swipe over a chart or a stage must scroll the page, not get swallowed: test with a CDP touch sequence); resize and orientation change; dispose() frees listeners, animation frames and GL contexts (create and dispose 30 stages in a loop: no "too many active WebGL contexts" warning, no rising listener count); keyboard access and visible focus of every control; aria labels.
3. Physics rules of AGENTS.md ("Physics that was wrong once and must stay right"): cones at the real angle, voxel taller than wide, pictures to scale with a scale bar or saying what is not to scale; the three demo numbers the builder wrote from memory (working distance 0.19 mm for 63x/1.4 oil, 2 mm for 20x/0.5 air, lattice constant and pitch 2 µm of the gold helices of Gansel et al., Science 325, 1513, 2009): compare with data/facts.json, data/papers.json and data/gwl.json; say for each whether our verified data supports it, contradicts it or is silent (if silent the fix is to label it "not read at the source" or remove it).
4. Colours come from the site's tokens (assets/style.css), nothing loaded from the internet, works from file://.
Report only findings you reproduced, each with evidence (the command or script and its output) and a concrete fix. List in not_checked what you could not check.`,
    { label: 'review:stage+charts', phase: 'Review', schema: FINDINGS }),
])
log('lab page: ' + (lab ? lab.tests : 'NO RESULT') + ' | stage review: ' + (revStage ? revStage.findings.length + ' findings' : 'NO RESULT'))

// ---- Stage 3: independent review of the print engine and both new pages
const revEngine = await agent(`You are the independent reviewer of the print engine and two new pages of a public teaching site about direct laser writing (two-photon 3D laser lithography), in ${REPO}. The owner works in Georg von Freymann's group and wants it scientifically correct. You built none of it. Find what the builders missed; do not praise, do not rewrite.
Scratch folder: ${SCR}/review-engine (keep PROGRESS.md with findings as you go). Change NO file in the repository and run no git command that changes anything. Chromium and playwright are installed (require('playwright'), chromium.launch() with no options); do not install anything.
What to review:
A. THE LANGUAGE: assets/lab/gwl.js and assets/lab/GWL-SUBSET.md against data/gwl.json (keys commands, teaching_subset, do_not_implement_yet, open_questions, examples, typical_values). For every command of the teaching subset: does the interpreter do what gwl.json says; is anything from do_not_implement_yet implemented as if certain; are open questions shown to the learner as "check this on your machine"? Write adversarial scripts (odd whitespace, comments, case, missing Write, nested loops, variables with $ redefined, division by zero, huge loops, unknown commands, includes) and run them in node the way tools/lab/test-gwl.js loads the file: no crash, no hang, a helpful message with a line number.
B. THE PHYSICS: assets/lab/sim.js against assets/lab/MODEL.md, the course (modules/03-voxel, 04-threshold, 10-proximity or the folders with those subjects, 13-resolution) and AGENTS.md's physics rules. Re-derive independently in a script of your own: voxel width w0 sqrt(ln(D/Dth)) and length 2 zR sqrt(sqrt(D/Dth) - 1) for NA 1.4 (about 0.2 x 0.6 µm); dose proportional to power squared times time at fast speeds; the far field (plane-integrated squared intensity against a uniformly lit cone of half angle asin(NA/n) = 67 degrees; power through each plane conserved); the reciprocity floor (threshold power against speed monotone, P^2/v at the fast end, flat at the slow end); doses add (two lines closer than resolved merge); units everywhere (µm, mW, µm/s, ms). Every constant in the presets must have a source that says what MODEL.md claims (check data/facts.json quotes and data/gwl.json) or carry the label "teaching value". Does MODEL.md say anything the code does not do?${sim ? '\nThe reviser reported: ' + sim.state.slice(0, 2000) + '\nIts own doubts: ' + JSON.stringify(sim.doubts).slice(0, 1500) : ''}
C. THE LAB PAGE: lab/index.html with assets/lab/lab.js, lessons.js, player.js in a browser from file:// at 1280 and 390 px, both themes: no console errors; do every one of the lessons as a beginner would (starter fails kindly, a correct solution of YOUR OWN writing passes, a plausible wrong one gets a message that helps); is each lesson's physics text correct and consistent with the course module it links; hash links (#lesson, #example, #script); keyboard use; the honest note about subset and simplified model present; no Nanoscribe logo or copied text; nothing loaded from the internet.${lab ? '\nThe builder reported doubts: ' + JSON.stringify(lab.doubts).slice(0, 1500) : '\n(The lab page builder returned nothing: check what is on disk and report how far it got.)'}
D. THE DATA PAGE: dashboard/index.html with assets/dashboard.js: counts equal data/facts.json; ten sampled quotes shown equal the data's quotes; calculators equal PrintSim for inputs of your choosing and state their formulas correctly (cone half angle from NA = n sin, two-photon Sparrow distance as module 13 teaches it); no invented numbers; 390 px; both themes.${dash ? '\nThe builder reported doubts: ' + JSON.stringify(dash.doubts).slice(0, 1500) : '\n(The data page builder returned nothing: check what is on disk and report how far it got.)'}
Run all existing tests too (node tools/lab/test-gwl.js, test-sim.js, test-player.js, test-lab.js; node tools/qa/test-dashboard.js, test-library.js, pages.js; python3 tools/check.py) and report any failure.
Report only findings you reproduced, each with evidence (script and output) and a concrete fix; severity "wrong" for physics or facts that would teach something false. List in not_checked what you could not check.`,
  { label: 'review:engine+pages', phase: 'Review', schema: FINDINGS })
log('engine review: ' + (revEngine ? revEngine.findings.length + ' findings' : 'NO RESULT'))

// ---- Stage 4: fixes, two fixers with separate files
const fStage = revStage ? revStage.findings : []
const fAll = revEngine ? revEngine.findings : []
const isPage = f => /dashboard|lab\/index|lab\.js|lab\.css|lessons/.test(f.file)
const fPages = fAll.filter(isPage), fCore = fAll.filter(f => !isPage(f))
const fixPrompt = (files, findings, tests) => `You fix reviewed findings in a public teaching site about direct laser writing, in ${REPO}. Read HANDOVER.md sections 2 to 4 and AGENTS.md's physics rules. Run no git command that changes anything (a background job commits). Chromium and playwright are installed; install nothing.
YOUR FILES: ${files}. Nothing else; other agents edit other files right now.
An independent reviewer reported the findings below. For each: reproduce it first. If it is real, fix it at the cause, add or extend a test that would have caught it, and update the reference .md if behaviour changed. If you cannot reproduce it or the fix proposed is wrong, do not change the code and say why. Never invent a number: where a value has no source, label it or remove it. Keep public APIs unchanged unless a finding requires otherwise (then say so loudly). Save working states only.
When done run: ${tests} and report each final line.
FINDINGS:
${JSON.stringify(findings, null, 1)}`
const FIX = R({ fixed: A, not_fixed: A, tests: S, doubts: A }, ['fixed', 'not_fixed', 'tests'])
const fixes = await parallel([
  () => (fStage.length + fCore.length) ? agent(fixPrompt('assets/stage3d.js, assets/ENGINE.md, tools/demo/stage3d.html, assets/plot.js, assets/PLOT.md, tools/demo/plot.html, assets/lab/gwl.js, assets/lab/sim.js, assets/lab/player.js, assets/lab/*.md, tools/demo/player.html, tools/lab/test-gwl.js, test-sim.js, test-player.js (you may add tools/qa/test-stage.js and tools/qa/test-plot.js)', fStage.concat(fCore), 'node tools/lab/test-gwl.js; node tools/lab/test-sim.js; node tools/lab/test-player.js; node tools/lab/test-lab.js; node tools/qa/test-dashboard.js; node tools/qa/pages.js'), { label: 'fix:engine+stage', phase: 'Fix', schema: FIX }) : Promise.resolve({ fixed: [], not_fixed: [], tests: 'nothing to fix' }),
  () => fPages.length ? agent(fixPrompt('lab/index.html, assets/lab/lab.js, assets/lab/lab.css, assets/lab/lessons.js, tools/lab/test-lab.js, dashboard/index.html, assets/dashboard.js, assets/dashboard.css, tools/qa/test-dashboard.js', fPages, 'node tools/lab/test-lab.js; node tools/qa/test-dashboard.js; node tools/qa/pages.js; python3 tools/check.py'), { label: 'fix:pages', phase: 'Fix', schema: FIX }) : Promise.resolve({ fixed: [], not_fixed: [], tests: 'nothing to fix' }),
])
return { sim, dash, lab, revStage, revEngine, fixes }
