export const meta = {
  name: 'dlw-print-engine',
  description: 'Build the print lab engine: GWL interpreter, print physics, embeddable 3D player, and the print lab page',
  phases: [
    { title: 'Core', detail: 'GWL interpreter and print physics, in parallel, each with node tests' },
    { title: 'Player', detail: 'embeddable 3D print player on Stage3D' },
    { title: 'Lab', detail: 'the print lab page: editor, lessons, panels' },
  ],
}

const SCR = '/tmp/claude-0/s/199096597615/scratchpad/lab'

const CTX = `You are building one part of a public teaching site about direct laser writing (DLW, two-photon 3D laser lithography). The owner wants it to become the best place to learn DLW: beautiful, interactive, physically correct.

WHERE: repository /home/user/weihnachten (branch "next", already checked out). Work only in that folder and in your scratch folder. Your shell starts in a different repository (/home/user/ag_agent_Bob): never touch it; its CLAUDE.md describes another project and does not apply here.
GIT: run no git command that changes anything (no add, commit, checkout, stash, reset, clean, push). Other agents are editing other files of this folder at the same time: change only the files this brief names as yours.
SAVE OFTEN: a usage limit can stop you at any moment and only files on disk survive. Write your files early (a working skeleton first), then improve them in steps, saving after each. Keep a short note in your scratch folder, PROGRESS.md (done / next / decisions), updated after every step. If PROGRESS.md already exists when you start, an earlier run of you was cut off: read it and the files, and continue from there instead of starting again.
BE ECONOMICAL: prefer tests with numbers and DOM assertions to looking at pictures; look at no more than about 8 screenshots in total, each scaled down to at most 1000 px wide JPEG; do not re-read big files you have already read; do not paste big files into your answer.
SITE RULES: plain HTML, CSS and JavaScript, no build step, no framework, no ES modules (classic <script src>), nothing from the internet. Everything must work when a page is opened from disk (file://), so no fetch() or XHR of local files. English. The look is in assets/style.css (colour tokens such as --laser, --stage, --ink, --mute, --line, --accent, --resist, fonts --sans and --mono); every picture sits in a ".animation" box, which is a dark stage in both themes.
SHARED LIBRARIES (finished, documented, read the reference before use): assets/stage3d.js with assets/ENGINE.md (3D stage on three.js: substrate, resist, laser cone, lines with voxel cross-section, spheres, isosurface, labels, scale bar) and assets/plot.js with assets/PLOT.md (charts). Do not restructure them. If you hit a real bug in one, you may make the smallest backwards-compatible fix and must list it in your answer.
TOOLS HERE: node 22; require('playwright') works from any folder and chromium.launch() needs no options (headless Chromium has WebGL through a slow software renderer: keep test canvases small, wait for conditions rather than fixed times). python3 is available. No npm install is needed.
HONESTY: never invent a fact, a number or a source. Where the physics is simplified, say so in the documentation and, where a learner would be misled, on the page. This is a teaching simulation, not Nanoscribe's software, and it must say so.`

const CONTRACT = `THE CONTRACT BETWEEN THE PARTS (four files by four agents; keep these names so the parts fit):

(1) assets/lab/gwl.js -> window.GWL (and module.exports under node). Pure logic, no DOM.
  GWL.run(source, opts) -> result
    opts = { files: { name: text },                 // for "include"
             machine: { referencePowerMw: 50 },
             limits: { maxEvents: 200000, maxSteps: 2000000 } }
    result = { ok, events, problems, log, variables, settings, stats }
    problems = [{ level: "error" | "warning" | "note", line, file, message, hint }]   // plain words for a beginner; line is 1-based
    log = [{ line, text }]                          // MessageOut, ShowVar
    variables = { name: value } (final), settings = the final modal state, stats = { lines, points, paths, pathLength }
    events, in execution order; every event has { type, index, line, file }:
      { type: "path", points: [[x, y, z], ...], power, powerMw, speed, scan: "galvo" | "piezo", stage: [sx, sy], text: bool }
          points in micrometres: x, y relative to the current stage position; z = height above the substrate interface, positive into the resist (offsets and FindInterfaceAt already applied).
          power = percent of the reference power actually used (after PowerScaling and MultLaserPower): one number, or an array with one value per point when per-point power is on. powerMw likewise. speed in µm/s.
          One event per exposed polyline. LineNumber copies are separate path events with { copy: i, of: n }.
      { type: "dot", at: [x, y, z], power, powerMw, exposure (ms), stage }       // PulsedMode
      { type: "stage", from: [sx, sy], to: [sx, sy] }
      { type: "interface", at }   { type: "zdrive", by }   { type: "wait", seconds }   { type: "message", text }   { type: "setting", name, value }
  GWL.tokenize(text) -> one array per line of { text, kind } with kind in "command", "keyword", "number", "variable", "function", "operator", "string", "comment", "unknown" (for syntax colouring; must be fast and never throw)
  GWL.reference -> [{ name, form, unit, grade: "A" | "B", group, summary, note }]   // every supported command and keyword: for help and autocomplete
  GWL.unsupported -> [{ name, reason }]             // recognized, accepted with a note, not simulated

(2) assets/lab/sim.js -> window.PrintSim (and module.exports under node). Pure logic, no DOM, typed arrays.
  PrintSim.optics({ na, n, wavelength }) -> { w0, zR, halfAngle, voxel(ratio) -> { width, length } | null, lineSize(ratio) -> { width, height } | null }   // µm, degrees
  PrintSim.resists -> { key: { name, note, n, thresholdPercent, referenceSpeed, damage..., shrink, sources } }, PrintSim.objectives -> { key: { name, na, immersion, n, field (µm), workingDistance (µm) } }
  PrintSim.plan(events, { objective, resist, referencePowerMw }) -> job = {
      segments: [{ a: [x, y, z], b: [x, y, z],      // WORLD coordinates in µm: stage position already added to x and y
                   ratio,                           // peak dose of this line alone, divided by the threshold dose
                   width, height,                   // µm, of the hardened line alone; 0 when below threshold
                   state: "ok" | "under" | "over", t0, t1, power, speed, event, line }],
      dots: [{ at, ratio, width, length, state, t0, t1, event, line }],
      timeline: [{ t0, t1, kind: "write" | "jump" | "stage" | "interface" | "wait", event, line }],
      duration (s), length (µm), bounds: [[x0, y0, z0], [x1, y1, z1]], findings: [{ level, line, message, hint }] }
  PrintSim.field(job, { box: [[x0, y0, z0], [x1, y1, z1]], cells: [nx, ny, nz] } | { box, maxCells }) -> f
      f.data: Float32Array of accumulated dose divided by the threshold dose, in exactly the layout Stage3D.isosurface expects (read ENGINE.md); f.dims; f.box; f.cell
      f.addUntil(t, budgetMs) -> { done, changed }  // add all exposure up to job time t, incrementally, never recomputing what is already in; budgetMs caps the work of one call
      f.reset()
  PrintSim.develop(f, { substrateZ: 0 }) -> { kept: Float32Array (same layout; the dose where polymer stays attached to the substrate, 0 elsewhere), washed: Float32Array (parts above threshold that have no connection to the substrate), stats: { keptVolume, washedVolume, washedParts, overVolume } }
  PrintSim.inspect(job, developed | null) -> [{ level: "good" | "note" | "warning" | "error", title, text, line }]   // the print report in plain words

(3) assets/lab/player.js -> window.PrintLab.player(target, options) -> player. The embeddable 3D print player, built on Stage3D, GWL and PrintSim.
(4) lab/index.html with assets/lab/lab.js, assets/lab/lab.css, assets/lab/lessons.js: the print lab page.`

const RETURN = { type: 'object', properties: {
  files: { type: 'array', items: { type: 'string' } },
  state: { type: 'string', description: 'finished | partly finished: what works, what does not' },
  api: { type: 'string', description: 'the public API as built, compact, one line per function' },
  tests: { type: 'string', description: 'which tests exist, how to run them, the result of the last run' },
  decisions: { type: 'array', items: { type: 'string' }, description: 'modelling or design decisions a physicist or the next builder must know' },
  doubts: { type: 'array', items: { type: 'string' }, description: 'things you are unsure about or could not verify' },
  library_fixes: { type: 'array', items: { type: 'string' } },
}, required: ['files', 'state', 'api', 'tests', 'decisions', 'doubts'] }

const gwlPrompt = `${CTX}

${CONTRACT}

YOUR PART: (1) assets/lab/gwl.js, its tests tools/lab/test-gwl.js (run with node), and a reference assets/lab/GWL-SUBSET.md. Scratch folder: ${SCR}/gwl

GWL is the "General Writing Language" of Nanoscribe's printers, edited in their program DeScribe. You write the interpreter of a TEACHING SUBSET of it. The research is done and fact-checked: /home/user/weihnachten/data/gwl.json (360 kB; do not print it whole). Read with python: "meta", "verification", "teaching_subset_legend", then every entry of "teaching_subset" completely (49 entries: language rules and commands, each with a grade and a "simulator_rule" that tells you what to do), then "do_not_implement_yet" (22 entries: accept with a note, do not simulate), then "basics", "beginner_mistakes" and "examples" (17 scripts: your test material). Look single commands up in "commands" by name when you need their exact form. Follow the research; where it says something is unknown, do not guess silently: choose the behaviour its simulator_rule gives, and attach a note ("check this on your machine") to the result.

Requirements:
- The whole teaching subset: comments, numbers, point lines with 3 or 4 values, Write, variables (var, local, set, $names), expressions with the documented operators and functions, conditions, for / if / elif / else / while / break / continue / end, include (from opts.files), LaserPower, PowerScaling, MultLaserPower, ScanSpeed, GalvoScanMode, PiezoScanMode, ContinuousMode, PulsedMode, ExposureTime, the offsets and Add-offsets, MoveStageX/Y, StageGotoX/Y, CenterStage, AddZDrivePosition, FindInterfaceAt, InvertZAxis, LineNumber, LineDistance, PowerValuesOn/Off, WriteText with its settings (a simple single-stroke font of your own: capitals, digits, a few signs), MessageOut, ShowVar, Wait, Pause, NewStructure, PiezoGotoX/Y/Z, the "settings accepted and stored" and "commands accepted without effect" groups.
- Case-insensitive command names. Units exactly as researched.
- Errors a beginner makes must give a helpful message with the line number and a hint (see beginner_mistakes): a point with the wrong number of values, an unknown command (suggest the nearest known name), an undefined variable, a missing "end", points never followed by Write, LaserPower above 100, a loop that never ends (stop it with a clear message; a page must never hang), an include that does not exist.
- Never throws on any input; result.ok is false when there is an error; warnings and notes do not stop the run.
- Fast: 100 000 path points in well under a second.
- GWL.tokenize, GWL.reference (with a one-sentence summary per entry written in your own words, the unit, the grade and, for grade B, the note) and GWL.unsupported.
- Tests in tools/lab/test-gwl.js using only node's assert: at least one test per rule of the teaching subset, the error cases, and every script in "examples" that uses only the subset (parse it from gwl.json inside the test; assert plausible event counts and a few exact coordinates you worked out by hand). The test file prints one line per group and a final "N passed, 0 failed", and exits non-zero on failure.
- assets/lab/GWL-SUBSET.md: what is supported, with a two-line example each, what is accepted but not simulated and why, what is deliberately different from the real machine, and where the knowledge comes from (the sources named in gwl.json; do not add sources of your own).
Return the structured answer.`

const simPrompt = `${CTX}

${CONTRACT}

YOUR PART: (2) assets/lab/sim.js, its tests tools/lab/test-sim.js (run with node), and assets/lab/MODEL.md. Scratch folder: ${SCR}/sim

You write the physics of a simulated print: from the list of exposures (events of the GWL interpreter, see the contract; build your own event lists for tests) to the accumulated two-photon dose in space, to what hardens, to what survives development.

The model, which must agree with what the course already teaches (read /home/user/weihnachten/AGENTS.md, section about physics that must stay right, and the script and text of modules/03-voxel/index.html, modules/04-threshold/index.html, modules/10-proximity-dose/index.html, modules/13-resolution/index.html, modules/12-shrinkage/index.html):
- Two-photon exposure: the local dose is the time integral of the squared intensity. Squared focus profile of the reference objective (NA 1.4 in n = 1.52 at 780 nm): I^2(r, z) = (w0 / w(z))^4 * exp(-4 r^2 / w(z)^2), w(z) = w0 * sqrt(1 + z^2 / zR^2), with w0 = 238 nm and zR = 416 nm as in module 3, so that a single exposure gives width = w0 * sqrt(ln(D / Dth)) and length = 2 * zR * sqrt(sqrt(D / Dth) - 1). Reproduce module 3's numbers exactly in a test.
- Other objectives: scale w0 and zR from the reference in a defensible way (lateral with wavelength / NA; axial with wavelength / (n - sqrt(n^2 - NA^2))), normalised to the reference, and say in MODEL.md that this is a scaling rule, not a vector-diffraction calculation.
- A moving focus: dose = sum over short steps of P^2 * dt * I^2(distance to the focus), which for a long straight line at constant height gives the closed form you should derive, document and test against the numeric sum (the line dose scales as P^2 / v, and the hardened line's width and height follow from it).
- Threshold model: resist hardens where the accumulated dose reaches the threshold dose; doses of separate exposures add (this is what makes close lines merge: the proximity effect). State clearly in MODEL.md what this leaves out (diffusing inhibitor and radical species, which the group's paper Waller and von Freymann, "Spatio-Temporal Proximity Characteristics in 3D µ-Printing via Multi-Photon Absorption", Polymers 2016, identifies as the cause of time-dependent proximity; heat; resist chemistry; the Schwarzschild-type deviation from P^2 * t). Optional, if you can do it soundly and cheaply: a switchable time-dependent proximity term; otherwise leave it out and say so.
- Over-exposure: above a damage limit the resist boils (micro-explosions). Choose a simple, documented rule (for example a power limit that depends on speed only weakly, or a dose ratio) and mark it in MODEL.md as a teaching rule with the reason for your choice.
- Development: everything above threshold that is connected (through cells above threshold) to the substrate plane stays; parts with no connection are washed away. Do it with a flood fill on the grid; return both fields as the contract says. Optional and clearly labelled: shrinkage (the course says 5 to 10 %, up to about 20 %) as a display parameter only.
- Resists and objectives: a small table of teaching presets. Take typical powers and speeds from "typical_values" and "examples" in /home/user/weihnachten/data/gwl.json (read those keys with python; real jobs name LaserPower, ScanSpeed, objective) and from the modules' texts; every number gets a "sources" note or the label "teaching value". Reference power 50 mW at 100 % is the researched value for a Photonic Professional GT.
- job.timeline and durations: writing time = length / speed, plus simple documented times for jumps between paths, stage moves, the interface finder and waits. findings: lines below threshold ("will wash away": name the source line), over-exposed lines, lines written below the interface (inside the glass), points outside the objective's field or the piezo range (numbers in gwl.json), a first layer that does not touch the substrate (nothing would stay), very long write time.
- PrintSim.inspect: the print report a tutor would give, in plain sentences, each tied to a source line where possible, including what is good.
Performance: plan() for 200 000 segments in well under a second; field.addUntil works incrementally with a time budget so that a page stays smooth; a 120 x 120 x 60 field of a job with 2 mm of path must fill in a few seconds in total; develop() on such a field well under 200 ms. Test and report the measured times.
Tests in tools/lab/test-sim.js with node's assert only: module 3's voxel numbers; closed form against numeric sum; two parallel lines merge below a spacing your test computes from the model and stay apart above it; a line floating above the substrate is washed away and one standing on it stays; P^2 / v scaling (double the speed and multiply the power by sqrt(2): the same line); layout of the field data matches Stage3D.isosurface (read assets/ENGINE.md for the index order and state it in MODEL.md); timings. The test file prints one line per group and a final "N passed, 0 failed", and exits non-zero on failure.
MODEL.md: every equation, every constant with its origin, every simplification, in the order a physicist would check them.
Return the structured answer.`

const playerPrompt = (core) => `${CTX}

${CONTRACT}

THE TWO CORE PARTS ARE BUILT. Their builders report:
${JSON.stringify(core, null, 1).slice(0, 14000)}
Read assets/lab/gwl.js and assets/lab/sim.js for the exact API (trust the code over the report and over the contract), plus assets/lab/GWL-SUBSET.md and assets/lab/MODEL.md. If one of them is missing or broken, fix the smallest thing needed, and say so.

YOUR PART: (3) assets/lab/player.js (window.PrintLab.player), its style assets/lab/player.css if you need one (or inject a small style as stage3d.js does), a demo page tools/demo/player.html, and the reference assets/lab/PLAYER.md. Scratch folder: ${SCR}/player

The player shows a GWL job being printed, in 3D and to scale, and then developed. It is used in two places: large in the print lab, and small inside the course modules, where most animations will become real print jobs ("open this job in the print lab"). So it must be embeddable with one call and look excellent with no configuration.

  const player = await PrintLab.player(target, {            // target: a ".animation" element, or any element (then the player makes the .animation box inside it)
    script, files,                      // GWL text; or job: a result of an earlier run
    objective, resist,                  // keys of PrintSim.objectives / PrintSim.resists
    height: 420,                        // px of the canvas
    controls: ["play", "time", "views", "speed", "open"],   // which controls to show; default: play, time, views
    view: { azimuth, elevation, zoom, target, size },       // default: fitted to the job
    phase: "write" | "developed",      // where to start
    autoplay: true, loop: false, duration: 12,              // seconds the whole job takes on screen (job time is mapped to screen time; jumps and stage moves are shortened)
    box: "auto" | [[x0, y0, z0], [x1, y1, z1]] | false,     // the region where the real dose field is computed and shown as a hardened surface
    labels: true, caption: "…", openHref: "../../lab/index.html" })
  player.load(script, opts) ; player.play() ; player.pause() ; player.seek(fraction) ; player.setPhase(name) ; player.setView(v) ; player.result (of GWL.run) ; player.job (of PrintSim.plan) ; player.report (of PrintSim.inspect)
  player.on("time", fn({ t, fraction, line, phase })) ; player.on("line", fn(lineNumber)) ; player.on("ready" | "error" | "phase", fn) ; player.stage (the Stage3D stage) ; player.dispose()

What it shows:
- The sample to scale: substrate, liquid resist, the laser cone with its real half angle for the chosen objective and immersion (ENGINE.md has the physics rules of the cone and of immersion), the focus moving along the programmed path. Lines appear as they are written with the cross-section the model predicts for their dose (PrintSim: width and height per segment). Just-written resist glows briefly; lines below threshold are drawn as faint ghosts that will not survive; over-exposed ones are marked clearly (the model's rule), stage moves move the sample under the fixed beam, the interface finder is a short visible event.
- Views (chips): "Writing" (the path being written), "Dose" (the accumulated dose in the box as a translucent or thresholded surface; PrintSim.field filled incrementally with a time budget so the page stays smooth), "Developed" (the resist level sinks, what is attached stays as solid polymer from PrintSim.develop as an isosurface, loose parts drift away and fade; the report says what was lost). Where the job is too large for a fine field, show lines as tubes everywhere and the true surface only inside a box of a few micrometres that is drawn as a subtle frame; say so in the caption.
- A status line (what is happening, the source line, time on the job clock and the real writing time), a scale bar, labels with leaders for the first seconds.
- Controls in the site's conventions: a Play/Pause button (button[data-play], data-state), a time slider that scrubs, view chips, optional speed. Keyboard reachable. Reduced motion: start paused on a meaningful still (the finished print). It rests when scrolled out of view. No console errors without WebGL: Stage3D gives a stub; then show a static note.
- Errors in the script: show the first problem with its line in the stage instead of a broken picture.
- Performance: a job of 50 000 segments must stay interactive (Stage3D's lines kit is one draw call; do not create an object per segment). Two players on one page must work.

tools/demo/player.html: six jobs that prove it, each in its own player: (a) one line on the substrate, (b) a dose series of five lines from below threshold to over-exposed, (c) two lines approaching each other until they merge, (d) a woodpile written with for loops and variables, (e) a line written in the air above the substrate that washes away next to one that stands on a post, (f) a helix with sin and cos in PulsedMode or as a polyline. Write these GWL scripts yourself from the supported subset.
Test with playwright from file:// (small canvases): no console errors or failed requests on the demo page in 1280 px and 390 px widths and with reduced motion; seek(1) then the "Developed" view gives a non-empty surface for (a) and an empty one for the floating line of (e); two players run on one page; dispose() frees them. Then look at a few screenshots (at most 8, scaled down) and improve what looks weak: this has to look like a real instrument, not a toy.
PLAYER.md: the options, the API, three embedding examples (one for a module page, with paths ../../assets/...), the list of script files a page must include and in which order.
Return the structured answer.`

const labPrompt = (core, player) => `${CTX}

${CONTRACT}

THE CORE AND THE PLAYER ARE BUILT. Reports of their builders:
${JSON.stringify({ core, player }, null, 1).slice(0, 16000)}
Read assets/lab/PLAYER.md, GWL-SUBSET.md, MODEL.md and the code for the exact APIs (trust the code). If something is missing or broken, fix the smallest thing needed and say so.

YOUR PART: (4) the print lab page: lab/index.html, assets/lab/lab.js, assets/lab/lab.css, assets/lab/lessons.js. Scratch folder: ${SCR}/page

The print lab is where a beginner becomes able to write real print jobs: they type GWL (the language of Nanoscribe's printers; our subset), see it printed in 3D with real physics, see what survives development, and are told why. Look at index.html and one module page (modules/03-voxel/index.html) for the page frame: <header class="site"> with <a class="home">, <main>, <footer class="site">, then <script src="../assets/common.js"> which adds the navigation and the theme switch. Use the same frame; give <main> a wide layout of your own.

The page:
- Left: a code editor made by you (a textarea with an overlay for syntax colours from GWL.tokenize, line numbers, the line being written highlighted while the job plays, markers and messages for problems on their lines, Tab inserts spaces, Ctrl+Enter runs; runs automatically a moment after typing stops). A help strip under it explains the command under the cursor from GWL.reference (form, unit, one sentence, the grade-B note "check this on your machine"), and a small searchable command list.
- Right: the player, large. Under it: the print report (PrintSim.inspect: what stands, what washed away, what was over-exposed, tied to source lines; clicking a finding jumps to the line), the numbers of the job (writing time, path length, number of lines, laser power and dose relative to threshold, predicted line width and height), a dose chart made with assets/plot.js (for example the dose across a cut through the structure with the threshold line; the cut follows a slider), the variables and the machine state, and the log (MessageOut).
- Machine settings: objective and resist from PrintSim's presets, with one sentence each on what they change.
- Lessons (assets/lessons.js as data: title, goal, the physics in a few sentences with a link to the course module that teaches it, starter script, hints, a check function on the result, and what to try next). At least ten, in an order that teaches: 1 a point and a line (points collect, Write exposes), 2 find the threshold (a power series; which lines survive), 3 speed against power (dose goes with P^2 / v), 4 two lines too close (the proximity effect; find the smallest spacing that stays separate), 5 it must stand on something (a floating line washes away; add posts), 6 variables and a for loop (a grating), 7 layers (a woodpile, with the rod spacing and layer height as variables), 8 curves with sin and cos (a ring, then a helix), 9 arrays and offsets (a dose test array as real users write it, with labels by WriteText), 10 larger than the field (MoveStageX and stitching, with the stage's error). Each lesson is passed by the learner's own script, checked by its function, with a kind message when it is not yet right. Progress is remembered in localStorage (in try/catch; the page must work without it).
- Free play with examples to load (the lessons' solutions and a few show pieces).
- A script can be opened from a link: lab/index.html#lesson=4, #example=woodpile and #script=<the text, base64url of UTF-8> (also write the current script into the address on "Copy link"). Course modules will link to the lab this way.
- An honest note on the page: this is a teaching subset of GWL and a simplified physical model; what it leaves out (one short paragraph, link to the model description rendered on the page from a short summary you write; MODEL.md itself is for developers); always check on the real machine. Nanoscribe, DeScribe and GWL are named as what they are; no logos, no copied text.
- Works at 390 px width (editor and player stack; the editor stays usable), keyboard reachable, visible focus, both themes, reduced motion.
- Fits the site's look: the type, the tokens, the dark stage. It should feel like a real instrument: calm, precise, dense where it helps. No decoration for its own sake.
Test with playwright from file://: no console errors or failed requests at 1280 px and 390 px; every lesson's own solution passes its check and every starter script does not; a syntax error shows its marker on the right line; the links #lesson=, #example= and #script= load; typing does not lose the caret; the page works with localStorage blocked. Run python3 tools/check.py to see the repository's own checks still pass (the lab is not a module, so it is not listed there; that is fine). Then look at a few screenshots (at most 8, scaled down), desktop and phone, and improve what looks weak.
Return the structured answer.`

phase('Core')
const core = (await parallel([
  () => agent(gwlPrompt, { label: 'build:gwl', phase: 'Core', schema: RETURN }),
  () => agent(simPrompt, { label: 'build:sim', phase: 'Core', schema: RETURN }),
])).map((r, i) => r ? { part: i === 0 ? 'gwl' : 'sim', ...r } : { part: i === 0 ? 'gwl' : 'sim', error: 'the builder returned nothing' })
log(`core built: ${core.map(c => c.part + (c.error ? ' FAILED' : ' ok')).join(', ')}`)

phase('Player')
let player = null
try { player = await agent(playerPrompt(core), { label: 'build:player', phase: 'Player', schema: RETURN }) }
catch (e) { player = { error: e.message } }
log(`player: ${player && !player.error ? 'ok' : 'FAILED'}`)

phase('Lab')
let lab = null
try { lab = await agent(labPrompt(core, player), { label: 'build:lab', phase: 'Lab', schema: RETURN }) }
catch (e) { lab = { error: e.message } }
return { core, player, lab }
