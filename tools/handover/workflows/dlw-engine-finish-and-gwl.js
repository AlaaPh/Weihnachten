export const meta = {
  name: 'dlw-engine-finish-and-gwl',
  description: 'Finish the interrupted 3D stage and chart helper (complete, review, fix) and research the GWL language of DeScribe with a fact-check',
  phases: [
    { title: 'Finish', detail: 'complete the two libraries from the saved work; research GWL' },
    { title: 'Review', detail: 'adversarial review of each library; fact-check of the GWL file' },
    { title: 'Fix', detail: 'fix what the reviewers confirmed' },
  ],
}

const REPO = '/home/user/weihnachten'
const SHOTS = '/tmp/claude-0/s/199096597615/scratchpad/engine'

const CONTEXT = `
THE PROJECT. ${REPO} (git branch "next") is a public teaching site about direct laser writing (DLW, two-photon polymerization), plain HTML/CSS/JS, no build step, served by GitHub Pages and also opened straight from disk (file://), so: classic scripts only (no ES modules, no import maps), relative paths, and NOTHING loaded from the internet (fonts, scripts and images are all local). Read these first: ${REPO}/assets/style.css (the look: colour tokens, the dark "stage" every animation sits on, fonts Instrument Sans and IBM Plex Mono), ${REPO}/assets/common.js (the shared script: Anim.loop, Anim.color, the frame of every page), ${REPO}/assets/home.js (the hero animation of the home page: the visual language to keep and to surpass) and ${REPO}/modules/_template/index.html (how a module page is built).

THE VISUAL LANGUAGE. Every animation sits on a dark stage (#0a0d1b, a soft blue radial glow at the top) in the light theme and in the dark theme. The laser is #ff2e5f with a pink-white core, and it is the only red thing. Liquid photoresist is a translucent amber (#f2c94c at low opacity). Written polymer is a cool white with a violet shade (#7078e8 in the shade to #f2f5ff in the light). Glass is a faint blue-violet. Text is Instrument Sans; numbers and readouts are IBM Plex Mono. The goal is the look of a carefully lit scientific illustration, the kind a good journal cover has: soft light, real depth, glow where the laser is, nothing cartoonish, nothing that looks like a default demo scene.

THE PHYSICS THE PICTURES MUST RESPECT. z is the optical axis and points up. The light cone of an objective has the half angle asin(NA / n): for NA 1.4 in oil, glass or resist (n = 1.52) that is 67 degrees, very wide; for an air objective of NA 0.5 it is 30 degrees in air. A voxel (the volume one focus hardens) is taller than wide: about 0.26 µm wide and 0.62 µm tall at NA 1.4, and a written line has that cross-section. In the usual oil-immersion setup the light comes from BELOW, through the glass cover slip, and the structure grows upwards from the glass into the resist. A picture is to scale and carries a scale bar, or it says what is not to scale.

HOW TO WORK. Node 22 and Playwright are installed globally (require('playwright') works from any directory; chromium.launch() needs no options; WebGL2 works in it through SwiftShader). Test in a real browser page loaded from file://, take screenshots into ${SHOTS} (it exists and holds the previous developer's scratch files and screenshots), LOOK at them with the Read tool, and iterate until the result is genuinely good: screenshots a person will see at deviceScaleFactor 2. Collect page errors and console errors in your test and get them to zero. Keep scratch files OUT of the repository, in ${SHOTS}. Do not commit, do not push, do not touch git. Do not edit files other than the ones named in your task; if you need CSS, inject a <style> element from your script (with an id, once) instead of editing assets/style.css. Write plain, well-commented code that a physicist who programs a little can read. SAVE OFTEN: your session can be cut off at any moment, so keep every file you own in a working state on disk at all times and write the reference file early, then keep it up to date. Your final structured answer is a short report for the orchestrator.
`

const SPEC_3D = `
THE SPECIFICATION of assets/stage3d.js (window.Stage3D), a thin, well-documented layer over a vendored three.js for DLW scenes:
   - It loads the three.js bundle ITSELF, on demand (assets/vendor/three.min.js, a classic script that defines window.THREE with the add-ons attached; rebuilt by tools/build-three.sh), so a page only includes stage3d.js.
   - Stage3D.create(canvas, options) returns a promise of a stage. z is up. Options: the size of the region to fit, the point to look at, azimuth and elevation, orbit (drag to turn, wheel or pinch to zoom within limits, double-click to reset; vertical touch drags must still scroll the page), autoRotate, units and scale of the scale bar.
   - It honours the conventions of Anim.loop in assets/common.js: a <button data-play> in the same .animation toggles play/pause with the labels Pause/Play and data-state playing/paused; it starts paused under prefers-reduced-motion; it stops rendering while the canvas is scrolled out of view; it renders on demand when nothing moves; device pixel ratio capped; it resizes with its element; stage.dispose() frees everything.
   - stage.onFrame((t, dt) => ...) with t in seconds that only advances while playing; stage.invalidate() to ask for one more frame.
   - No WebGL: Stage3D.create resolves to a harmless stub with the same methods, the canvas shows a short readable notice drawn in 2D, and NOTHING is written to the console as an error. The site has an automatic check that fails a page on any console error.
   - The DLW kit, in micrometres or any unit the page chooses: stage.substrate({ shape: disc or slab, size, thickness, material: glass | silicon | fibre, grid }) ; stage.resist({ shape, size, height }) with setLevel(h) and setOpacity(a) so that development can drain it; stage.laser({ na, n, from: 'below' | 'above' }) with focusAt([x, y, z]), setPower(0..1), a correct cone (half angle asin(na / n)) and a focus that has the shape of the voxel and really glows; stage.lines({ width, height, material }) : an instanced batch of written lines with an ELLIPTICAL cross-section, add(a, b), clear(), setProgress(n) (fractional), a per-segment state between "latent in the resist", "just exposed" and "developed polymer", fast enough for 50 000 segments; stage.spheres(...) for voxels or cells; stage.mesh(geometry, material) with ready-made materials Stage3D.materials.polymer / latent / glass / resist / gold / silver / silicon; stage.isosurface(field, [nx, ny, nz], isoValue, bounds) that turns a 3D scalar field (a Float32Array of dose values) into a smooth shaded surface with marching cubes, updatable, fast for 96 cubed (for a print simulator: the hardened volume is where the dose exceeds the threshold); stage.label([x, y, z], text, { leader }) : crisp HTML labels in the site's fonts that follow a 3D point; a scale bar that is always right for the current zoom, with a round length; stage.project([x, y, z]) for custom overlays.
   - Lighting and look: an environment for soft reflections, a key light with soft shadows or a contact shadow on the substrate, tone mapping, a restrained bloom for emissive things (the focus), transparency that sorts correctly for the resist volume, a transparent canvas background. Colours come from the look.
   - assets/ENGINE.md is the reference for the people and agents who will write modules with it: every function with its arguments, two complete short examples, the performance rules, and the physics rules above.
   - tools/demo/stage3d.html is the demo page with five scenes, each with Pause and at least one slider: (a) a woodpile written from below in a film of resist on glass and then developed (rods 1 µm apart, layers sqrt(2)/4 µm apart, each rod 0.26 x 0.62 µm, 8 layers); (b) the three objective configurations (oil immersion from below, dip-in, air objective), switchable, with their real cone angles; (c) an isosurface of a dose field: two parallel lines 0.3 µm apart whose doses add up, with a slider for the threshold, so that the lines merge or separate; (d) 50 000 segments (a large lattice) to show that it stays smooth; (e) a gold helix array and labels with leaders.`

const SPEC_PLOT = `
THE SPECIFICATION of assets/plot.js (window.Plot), plain canvas 2D, no dependency:
   - Plot.create(canvas, { x: { label, unit, min, max, log }, y: { ... }, aspect or height, legend }) returns a plot on the dark stage, with the site's fonts (it waits for document.fonts before the first draw), crisp at any device pixel ratio, re-laid out when its element changes size, readable at 320 px width.
   - plot.curve(points or function, { color, width, dash, fill, label }) ; plot.area ; plot.hline / plot.vline ; plot.band(x0, x1, { color, label }) ; plot.marker ; plot.annotate(x, y, text, { leader }) ; round ticks, a light grid, axis labels with units, direct labels at the curves that never overlap, a legend only when direct labels do not fit.
   - plot.set(name, newData, { animate }) tweens smoothly unless the visitor asked for reduced motion.
   - Interaction: a crosshair that follows the pointer and a finger, a readout of all curves at that x in mono, keyboard arrows when focused, plot.onHover(callback); role="img" with an aria-label and a function to set it.
   - Colours from the look through Anim.color; a small series palette that works on the dark stage and for colour-blind readers; the reference says which colour means what in the course (red: laser intensity; amber: dose in the resist; violet-white: polymer; dashed: thresholds and limits).
   - No drawing while scrolled out of view; reduced motion means no tweening.
   - assets/PLOT.md is the reference (every function, two complete examples, the conventions).
   - tools/demo/plot.html is the demo page with four charts with sliders: (a) intensity I and I squared along the optical axis (Lorentzian, Rayleigh length 416 nm), each scaled to its peak, the threshold on I squared, the hardened length shaded; (b) the two-photon dose profile across a line, D(x) = D0 exp(-4 x^2 / w0^2), w0 = 238 nm, against the threshold, a power slider (dose proportional to power squared), the line width w0 sqrt(ln(D0/Dth)) marked; (c) seven lines with a spacing slider (100 to 600 nm): accumulated dose, threshold, hardened bands, the dose between the lines; (d) voxel width and length against the dose ratio on a logarithmic axis: width = w0 sqrt(ln R), length = 2 zR sqrt(sqrt(R) - 1), w0 = 238 nm, zR = 416 nm, with the aspect ratio.`

const BUILD_RESULT = {
  type: 'object',
  properties: {
    files: { type: 'array', items: { type: 'string' } },
    api: { type: 'string', description: 'the public API in at most 40 lines: every function with its arguments, as a module author needs it' },
    screenshots: { type: 'array', items: { type: 'string' }, description: 'paths of the final screenshots that show the result best' },
    notes: { type: 'array', items: { type: 'string' }, description: 'decisions, known limits, what is still missing from the specification' },
  },
  required: ['files', 'api', 'screenshots', 'notes'],
}

const FINDINGS = {
  type: 'object',
  properties: {
    verdict: { type: 'string', description: 'one sentence: is this good enough to build 18 modules and a print simulator on?' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          what: { type: 'string', description: 'the defect, concretely, with how to reproduce it' },
          evidence: { type: 'string', description: 'a screenshot path, an error text, a measured number, or the code lines' },
          fix: { type: 'string', description: 'what to change' },
        },
        required: ['severity', 'what', 'evidence', 'fix'],
      },
    },
  },
  required: ['verdict', 'findings'],
}

const FIX_RESULT = {
  type: 'object',
  properties: {
    fixed: { type: 'array', items: { type: 'string' } },
    not_fixed: { type: 'array', items: { type: 'string' }, description: 'with the reason' },
    screenshots: { type: 'array', items: { type: 'string' } },
  },
  required: ['fixed', 'not_fixed', 'screenshots'],
}

const LIBS = [
  {
    key: 'stage3d',
    owns: 'assets/stage3d.js, assets/vendor/three.min.js (rebuild with tools/build-three.sh only if the set of add-ons must change; the npm build directory is ' + SHOTS + '/build), assets/ENGINE.md and tools/demo/stage3d.html',
    spec: SPEC_3D,
    state: 'assets/stage3d.js exists (about 1900 lines) and the bundle exists; the demo page has only scene (a), which already renders well; assets/ENGINE.md does not exist yet.',
    robustness: 'Robustness: with WebGL unavailable (make HTMLCanvasElement.prototype.getContext return null for webgl and webgl2 before the scripts run) the page must show the notice and log NO console error. Several stages on one page; dispose and re-create twenty times without leaking contexts; 50 000 segments: measure the time per frame; the isosurface at 96 cubed: measure the update time.',
  },
  {
    key: 'plot',
    owns: 'assets/plot.js, assets/PLOT.md and tools/demo/plot.html',
    spec: SPEC_PLOT,
    state: 'assets/plot.js exists (about 1300 lines) and the demo page has the four charts, which already render well; assets/PLOT.md does not exist yet.',
    robustness: 'Robustness: empty data, one point, NaN and Infinity in the data, a logarithmic axis with zero or negative values, min equal to max, a canvas that is 0 px wide at creation and shown later, twenty plots on one page; measure the time per frame while a slider is dragged.',
  },
]

function finishPrompt(l) {
  return CONTEXT + `
YOUR TASK: finish a library that another developer started; their session was cut off. You own ${l.owns} in ${REPO}. WHERE IT STANDS: ${l.state} Read what exists carefully FIRST and build on it; do not start over. Then go through the specification line by line, test each point in the browser, and complete or repair what is missing or wrong. Write the reference file early (it does not exist yet) and keep it true to the code. Finish the demo page so that it covers everything listed.
${l.spec}

Judge your own screenshots hard, at 1280 px and at 360 px wide: ${l.key === 'stage3d' ? 'if a scene looks like a default three.js demo (flat grey, harsh light, aliased, no depth), it is not done.' : 'if labels overlap, if text is smaller than 11 px on a phone, if it looks like a default chart, it is not done.'}`
}

function reviewPrompt(l, built) {
  return CONTEXT + `
YOUR TASK: you are the adversarial reviewer of a library that other developers just built: ${l.owns} in ${REPO}. Eighteen course modules and a print simulator will be built on it, so every defect you miss is multiplied. Do NOT edit the library; find what is wrong. The developer reported this API:
${built && built.api ? built.api : '(no report: read the reference file and the code)'}
${l.spec}

Test it yourself in headless Chromium with Playwright, from file://, and look at your own screenshots (save them in ${SHOTS}/review-${l.key}).
- Does every scene or chart of the demo page render, at 1280 px and at 360 px wide, at device pixel ratio 1 and 2, in the light and the dark theme of the page (colorScheme)? Zero page errors and zero console errors?
- Is it BEAUTIFUL, by the standard in "the visual language"? Say exactly what looks cheap: flat lighting, aliasing, banding, wrong transparency order, glow that washes out, illegible or overlapping labels, text below 11 px, a scale bar with an odd length, anything that looks like a library default.
- Is the physics of the pictures right (see "the physics the pictures must respect")? Measure angles and proportions in the code or the screenshots.
- Conventions: the Pause button, reduced motion (emulate it), nothing rendered while scrolled out of view (count frames), resize, vertical scrolling by touch over the canvas, keyboard access.
- ${l.robustness}
- The API: write a small new scene or chart of your own with it, using only the reference file. Note everything the reference does not say, every awkward call, every missing piece a module author will want.
Report at most 12 findings, the worst first, each with evidence and a concrete fix. Report only what you verified.`
}

function fixPrompt(l, review) {
  const findings = review.findings
  return CONTEXT + `
YOUR TASK: you maintain ${l.owns} in ${REPO}. An adversarial reviewer tested it and reported the findings below. Reproduce each one first; fix every one that is real (blockers and majors without exception, minors where the fix is clean); keep the public API stable unless a finding is about the API itself, and then update the reference and the demo. After fixing, run the demo page again in headless Chromium at 1280 and 360 px, look at fresh screenshots (save them in ${SHOTS}/fixed-${l.key}), and confirm zero page errors and zero console errors. Edit only those files.

THE REVIEWER'S VERDICT: ${review.verdict}
THE FINDINGS:
${findings.map((f, i) => (i + 1) + '. [' + f.severity + '] ' + f.what + '\n   evidence: ' + f.evidence + '\n   suggested fix: ' + f.fix).join('\n')}`
}

const GWL_FILE = REPO + '/data/gwl.json'
const GWL_FIND = `
You are doing research for an open online course and training platform about direct laser writing (two-photon polymerization), built for a university research group whose members use Nanoscribe printers. Everything must hold up against real sources.

YOUR BODY OF KNOWLEDGE: GWL ("General Writing Language"), the scripting language of Nanoscribe's 3D printers, which is edited and previewed in the program DeScribe. The platform will contain an educational simulator in which learners write GWL-style scripts (points in 3D space that are joined into lines by a write command, variables that start with a dollar sign, loops) and watch a simulated print. For that, the syntax and the meaning of the commands must be right.
Nanoscribe's own manual (NanoGuide) needs a login, so use what is public: university cleanroom wikis and manuals (EPFL CMi, Caltech KNI, Harvard CNS, UPenn Singh Center, Stanford SNF, Cornell CNF, UC Berkeley, Münster, OIST, DTU and others), PhD and master theses with GWL listings in the appendix, GitHub repositories that generate or parse GWL (search GitHub for "gwl nanoscribe", ".gwl", "GalvoScanMode", "ContinuousMode", "FindInterfaceAt", "PowerScaling", "PiezoScanMode", "var $"), journal supplementary files, and any public Nanoscribe material.

Hard rules: use web search and fetch pages; NEVER invent a command, an argument, a default or a number: every command you list has at least one source URL where you saw it, and a confidence ("two or more sources" / "one source" / "unsure"); where you could not find something, put it in "open_questions". Quote example scripts only briefly (the commands, not long comment blocks) and name the source. Write ONLY the file ${GWL_FILE} (valid JSON, UTF-8), and SAVE OFTEN: write the file as soon as you have the first ten commands and rewrite it after every few findings, so that an interruption loses little; check that it parses (python3 -c "import json;json.load(open('${GWL_FILE}'))"). Do not commit or push.

Find and document:
1. The basic data format: how points are written (x y z, units, an optional fourth column for power), how a line ends and is written ("Write"), comments (%), how separate lines and continuous polylines are told apart.
2. Variables and arithmetic: "var $x = ...", "local", "set", how variables are used in coordinates and commands, operators, functions (sin, cos, sqrt, ...), strings, "MessageOut".
3. Control flow: for ... to ... (step) ... end, while, if / else / end, "repeat", "include", how nesting works.
4. Writing parameters: LaserPower, ScanSpeed, PowerScaling, GalvoScanMode, PiezoScanMode, ContinuousMode, PulsedMode, ConnectPointsOn/Off, LineNumber, LineDistance, PointDistance, UpdateRate, ExposureTime, GalvoAcceleration, PiezoSettlingTime, GalvoSettlingTime, DefocusFactor, TiltCorrectionOn/Off, PerfectShape..., and others you find: units, typical values, defaults, what each does.
5. Coordinate system and motion: XOffset, YOffset, ZOffset, AddXOffset..., MoveStageX/Y, StageGotoX/Y, CenterStage, ZDrivePosition, AddZDrivePosition, PiezoGotoX/Y/Z, FindInterfaceAt, InvertZAxis (why and when: oil immersion versus dip-in), Wait, coordinate units (micrometres), the size of the piezo range and of the galvo field.
6. Text and helpers: WriteText, TextPositionX/Y/Z, TextFontSize, TextLaserPower, TimeStampOn, DebugModeOn, ShowParameter, CapturePicture, SaveMessages, NewStructure, Recalibrate.
7. How a job is organised: the *_job.gwl file, the *_data.gwl files produced by importing STL, includes; slicing distance and hatching distance; typical headers that DeScribe writes.
8. At least six complete, real example scripts (short): a single line, a line array with a power sweep (dose test), a woodpile, a helix or spiral, something with nested loops and variables, and a typical generated job file, each with its source URL.
9. Typical numbers: LaserPower in percent and what 100 percent means in milliwatts for common systems, ScanSpeed units (µm/s), typical values for the 63x and 25x objectives, PowerScaling.
10. The mistakes beginners make and the behaviours that result (forgetting Write, units, InvertZAxis, exceeding the piezo range), where a source says so.
Structure: { "basics": {...}, "commands": [ { "name", "syntax", "arguments", "units", "default", "meaning", "example", "sources": [urls], "confidence" } ], "examples": [ { "title", "code", "source", "what_it_makes" } ], "typical_values": [...], "beginner_mistakes": [...], "open_questions": [...] }. Aim for 60 or more commands. Your final structured answer is a short report for the orchestrator.`

const RESEARCH_RESULT = {
  type: 'object',
  properties: {
    file: { type: 'string' },
    entries: { type: 'number' },
    highlights: { type: 'array', items: { type: 'string' }, description: 'at most 12 lines: what a simulator must get right' },
    open_questions: { type: 'array', items: { type: 'string' } },
  },
  required: ['file', 'entries', 'highlights', 'open_questions'],
}

const libs = pipeline(
  LIBS,
  (l) => agent(finishPrompt(l), { label: 'finish:' + l.key, phase: 'Finish', schema: BUILD_RESULT, agentType: 'general-purpose' }),
  (built, l) => agent(reviewPrompt(l, built), { label: 'review:' + l.key, phase: 'Review', schema: FINDINGS, agentType: 'general-purpose' })
    .then((review) => ({ built, review }), (e) => ({ built, review: null, error: String(e && e.message || e) })),
  (state, l) => {
    const findings = state.review && state.review.findings ? state.review.findings.filter((f) => f.severity !== 'minor' || state.review.findings.length <= 6) : []
    if (!findings.length) return { key: l.key, built: state.built, review: state.review, fix: null, error: state.error }
    return agent(fixPrompt(l, { verdict: state.review.verdict, findings }), { label: 'fix:' + l.key, phase: 'Fix', schema: FIX_RESULT, agentType: 'general-purpose' })
      .then((fix) => ({ key: l.key, built: state.built, review: state.review, fix }), (e) => ({ key: l.key, built: state.built, review: state.review, fix: null, error: String(e && e.message || e) }))
  },
)

const gwl = agent(GWL_FIND, { label: 'find:gwl', phase: 'Finish', schema: RESEARCH_RESULT, agentType: 'general-purpose' })
  .then((found) => agent(`
You are an adversarial fact-checker. Another researcher wrote ${GWL_FILE}: a description of GWL, the scripting language of Nanoscribe's 3D printers (edited in DeScribe), for an educational print simulator. Assume it contains mistakes. Do not trust its "confidence" fields.
1. Read the file. For each command, open at least one of its source URLs and check that the command, its syntax, its arguments and units really appear there as described; search for a second independent source for the commands a simulator depends on most (the point format and Write, var/local/set, for/while/if, LaserPower, ScanSpeed, PowerScaling, GalvoScanMode/PiezoScanMode, ContinuousMode/PulsedMode, the offsets, MoveStage/StageGoto, FindInterfaceAt, InvertZAxis, LineNumber/LineDistance, WriteText).
2. Correct what is wrong, lower the confidence of what you could not confirm, remove what has no real source, and add commands or semantics you find that are missing. Check the example scripts against their sources.
3. Add a top-level "verification": { "checked": n, "confirmed": n, "corrected": n, "removed": n, "notes": [...] } and a top-level "teaching_subset": the list of commands, with exact syntax and semantics, that you are confident enough about to implement in a simulator, and a list "do_not_implement_yet" with the reason.
Write only ${GWL_FILE}, keep it valid JSON, save often, never invent anything. Do not commit or push. Your structured answer is a short report for the orchestrator.`, { label: 'verify:gwl', phase: 'Review', schema: RESEARCH_RESULT, agentType: 'general-purpose' })
    .then((verified) => ({ found, verified }), (e) => ({ found, verified: null, error: String(e && e.message || e) })),
  (e) => ({ found: null, verified: null, error: String(e && e.message || e) }))

const libResults = (await libs).filter(Boolean)
const gwlResult = await gwl

return {
  libraries: libResults.map((r) => ({
    key: r.key,
    files: r.built && r.built.files,
    api: r.built && r.built.api,
    screenshots: (r.fix && r.fix.screenshots && r.fix.screenshots.length ? r.fix.screenshots : r.built && r.built.screenshots),
    build_notes: r.built && r.built.notes,
    verdict: r.review && r.review.verdict,
    findings: r.review && r.review.findings ? r.review.findings.map((f) => '[' + f.severity + '] ' + f.what) : [],
    fixed: r.fix && r.fix.fixed,
    not_fixed: r.fix && r.fix.not_fixed,
    error: r.error,
  })),
  gwl: gwlResult,
}
