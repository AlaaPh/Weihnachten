export const meta = {
  name: 'dlw-render-engine',
  description: 'Build the shared rendering foundation of the DLW course: a WebGL stage for 3D scenes (three.js, vendored) and a 2D chart helper, each with a demo page, then an adversarial review and a fix round',
  phases: [
    { title: 'Build', detail: 'two builders: the 3D stage, the 2D charts' },
    { title: 'Review', detail: 'one adversarial reviewer per library' },
    { title: 'Fix', detail: 'fix what the reviewers confirmed' },
  ],
}

const REPO = '/home/user/weihnachten'
const SHOTS = '/tmp/claude-0/s/199096597615/scratchpad/engine'

const CONTEXT = `
THE PROJECT. ${REPO} is a public teaching site about direct laser writing (DLW, two-photon polymerization), plain HTML/CSS/JS, no build step, served by GitHub Pages and also opened straight from disk (file://), so: classic scripts only (no ES modules, no import maps), relative paths, and NOTHING loaded from the internet (fonts, scripts and images are all local). Read these first: ${REPO}/assets/style.css (the look: colour tokens, the dark "stage" every animation sits on, fonts Instrument Sans and IBM Plex Mono), ${REPO}/assets/common.js (the shared script: Anim.loop, Anim.color, the frame of every page), ${REPO}/assets/home.js (the hero animation of the home page: the visual language to keep and to surpass) and ${REPO}/modules/_template/index.html (how a module page is built).

THE VISUAL LANGUAGE. Every animation sits on a dark stage (#0a0d1b, a soft blue radial glow at the top) in the light theme and in the dark theme. The laser is #ff2e5f with a pink-white core, and it is the only red thing. Liquid photoresist is a translucent amber (#f2c94c at low opacity). Written polymer is a cool white with a violet shade (#7078e8 in the shade to #f2f5ff in the light). Glass is a faint blue-violet. Text is Instrument Sans; numbers and readouts are IBM Plex Mono. The goal is the look of a carefully lit scientific illustration, the kind a good journal cover has: soft light, real depth, glow where the laser is, nothing cartoonish, nothing that looks like a default demo scene.

THE PHYSICS THE PICTURES MUST RESPECT. z is the optical axis and points up. The light cone of an objective has the half angle asin(NA / n): for NA 1.4 in oil, glass or resist (n = 1.52) that is 67 degrees, very wide; for an air objective of NA 0.5 it is 30 degrees in air. A voxel (the volume one focus hardens) is taller than wide: about 0.26 µm wide and 0.62 µm tall at NA 1.4, and a written line has that cross-section. In the usual oil-immersion setup the light comes from BELOW, through the glass cover slip, and the structure grows upwards from the glass into the resist. A picture is to scale and carries a scale bar, or it says what is not to scale.

HOW TO WORK. Node 22 and Playwright are installed globally (require('playwright') works from any directory; chromium.launch() needs no options; WebGL2 works in it through SwiftShader). Test in a real browser page loaded from file://, take screenshots into ${SHOTS} (create it), LOOK at them with the Read tool, and iterate until the result is genuinely good: screenshots a person will see at deviceScaleFactor 2. Collect page errors and console errors in your test and get them to zero. Keep your scratch files (npm installs, test scripts) OUT of the repository, in ${SHOTS}. Do not commit, do not push, do not touch git. Do not edit files other than the ones named in your task; if you need CSS, inject a <style> element from your script (with an id, once) instead of editing assets/style.css. Write plain, well-commented code that a physicist who programs a little can read. Your final structured answer is a short report for the orchestrator.
`

const BUILD_RESULT = {
  type: 'object',
  properties: {
    files: { type: 'array', items: { type: 'string' } },
    api: { type: 'string', description: 'the public API in at most 40 lines: every function with its arguments, as a module author needs it' },
    screenshots: { type: 'array', items: { type: 'string' }, description: 'paths of the final screenshots that show the result best' },
    notes: { type: 'array', items: { type: 'string' }, description: 'decisions, known limits, what you could not do' },
  },
  required: ['files', 'api', 'screenshots', 'notes'],
}

const BUILDERS = [
  {
    key: 'stage3d',
    prompt: CONTEXT + `
YOUR TASK: build the shared 3D stage that all future animations of the course will use, so that they stop looking primitive.

1. Vendor three.js. In a scratch directory outside the repository, npm-install a pinned three.js release and esbuild, and bundle ONE classic script ${REPO}/assets/vendor/three.min.js (format iife, minified) that defines window.THREE with the core plus the add-ons you use (OrbitControls; EffectComposer, RenderPass, UnrealBloomPass and OutputPass or a lighter glow of your own; RoomEnvironment; anything else you need) attached to it. Put the MIT licence text next to it (assets/vendor/LICENSE-three.txt) and a script ${REPO}/tools/build-three.sh that rebuilds the bundle from the pinned versions. Keep the bundle as small as you can (tree-shake: import only what is used).

2. Write ${REPO}/assets/stage3d.js: window.Stage3D, a thin, well-documented layer for DLW scenes. It must load the three.js bundle ITSELF, on demand (inject the script tag, resolve the path from its own src), so a page only includes stage3d.js. Required behaviour:
   - Stage3D.create(canvas, options) returns a promise of a stage. z is up. Options: the size of the region to fit, the point to look at, azimuth and elevation, orbit (drag to turn, wheel or pinch to zoom within limits, double-click to reset; vertical touch drags must still scroll the page), autoRotate, units and scale of the scale bar.
   - It honours the conventions of Anim.loop in assets/common.js: a <button data-play> in the same .animation toggles play/pause with the labels Pause/Play and data-state playing/paused; it starts paused under prefers-reduced-motion; it stops rendering while the canvas is scrolled out of view; it renders on demand when nothing moves (no wasted frames); device pixel ratio capped (2, lower for very large canvases); it resizes with its element; stage.dispose() frees everything.
   - stage.onFrame((t, dt) => ...) with t in seconds that only advances while playing; stage.invalidate() to ask for one more frame.
   - No WebGL: Stage3D.create resolves to a harmless stub with the same methods, the canvas shows a short readable notice drawn in 2D, and NOTHING is written to the console as an error (three.js logs console.error when a context cannot be created: test for WebGL yourself before constructing a renderer). The site has an automatic check that fails a page on any console error.
   - The DLW kit, all in micrometres or any unit the page chooses: stage.substrate({ shape: disc or slab, size, thickness, material: glass | silicon | fibre, grid }) ; stage.resist({ shape, size, height }) with setLevel(h) and setOpacity(a) so that development can drain it; stage.laser({ na, n, from: 'below' | 'above' }) with focusAt([x, y, z]), setPower(0..1), and a correct cone (half angle asin(na / n)) and a focus that has the shape of the voxel and really glows; stage.lines({ width, height, material }) : an instanced batch of written lines with an ELLIPTICAL cross-section (width across, height along z), add(a, b), clear(), setProgress(n) to show the first n segments (fractional: the last one partly), a per-segment state between "latent in the resist" (faint, amber-tinted), "just exposed" (hot, bright) and "developed polymer" (the cool white-violet), fast enough for 50 000 segments; stage.spheres(...) for voxels or cells; stage.mesh(geometry, material) for anything else, with ready-made materials Stage3D.materials.polymer / latent / glass / resist / gold / silver / silicon; stage.isosurface(field, [nx, ny, nz], isoValue, bounds) that turns a 3D scalar field (a Float32Array of dose values) into a smooth shaded surface with marching cubes, updatable, fast for 96 cubed (this is for a print simulator: the hardened volume is where the dose exceeds the threshold); stage.label([x, y, z], text, { leader }) : crisp HTML labels in the site's fonts that follow a 3D point; the scale bar as an HTML or canvas overlay that is always right for the current zoom, with a sensible round length; stage.project([x, y, z]) for custom overlays.
   - Lighting and look: an environment for soft reflections, a key light with soft shadows or a contact shadow on the substrate, tone mapping, a restrained bloom for emissive things (the focus), transparency that sorts correctly for the resist volume. Transparent canvas background, so the stage's CSS gradient shows through.
   - Colours come from the look (read the tokens above; do not hard-code a different palette).

3. Write the reference ${REPO}/assets/ENGINE.md for the people and agents who will write modules with it: every function with its arguments, two complete short examples, the performance rules, and the physics rules above.

4. Write the demo page ${REPO}/tools/demo/stage3d.html (it uses ../../assets/style.css, common.js and stage3d.js and the .animation markup of a module) with at least four scenes: (a) a woodpile being written from below in a film of resist on glass and then developed (rods 1 µm apart, layers sqrt(2)/4 µm apart, each rod 0.26 x 0.62 µm, 8 layers); (b) the three objective configurations side by side or switchable (oil immersion from below, dip-in, air objective) with their real cone angles; (c) an isosurface of a dose field: two parallel lines 0.3 µm apart whose doses add up, with a slider for the threshold, so that the lines merge or separate; (d) 50 000 segments (a large lattice) to show that it stays smooth; (e) a gold helix array and labels with leaders. Each scene with Pause and at least one slider.

Judge your own screenshots hard: if a scene looks like a default three.js demo (flat grey, harsh light, aliased, no depth), it is not done.`,
  },
  {
    key: 'plot',
    prompt: CONTEXT + `
YOUR TASK: build the shared 2D chart helper of the course, so that the many plots in the modules (intensity and its square along the beam, the focus profile against the threshold, accumulated dose across neighbouring lines, voxel size against power, resolution against NA) stop being hand-drawn canvases with tiny labels. If a skill named "dataviz" is available to you, load it first and follow it.

Write ${REPO}/assets/plot.js: window.Plot, plain canvas 2D, no dependency.
   - Plot.create(canvas, { x: { label, unit, min, max, log }, y: { ... }, aspect or height, legend }) returns a plot. It draws on the dark stage, with the site's fonts (Instrument Sans for labels, IBM Plex Mono for numbers; wait for document.fonts before the first draw so the text does not jump), crisp at any device pixel ratio, and it re-lays out when its element changes size (it must be readable at 320 px width: fewer ticks, shorter labels).
   - plot.curve(points or function, { color, width, dash, fill, label }) ; plot.area(...) ; plot.hline(y, { label }) and plot.vline ; plot.band(x0, x1, { color, label }) ; plot.marker(x, y, { label }) ; plot.annotate(x, y, text, { leader }) ; nice round ticks, a light grid, axis labels with units, direct labels at the curves that never overlap each other (move them apart), and a legend only when direct labels do not fit.
   - plot.set(name, newData, { animate }) : changing a curve tweens smoothly (for sliders), unless the visitor asked for reduced motion.
   - Interaction: a crosshair that follows the pointer (and a finger), a readout of the values of all curves at that x in mono, keyboard arrows when the canvas is focused, and plot.onHover(callback). role="img" and an aria-label that describes the chart; a function to set it.
   - Colours: take them from the look through Anim.color (assets/common.js): laser, glow, resist, accent, ink, mute, line. Provide a small fixed series palette that works on the dark stage and is distinguishable for colour-blind readers, and say in the reference which colour means what in the course (red: laser intensity; amber: dose in the resist; violet-white: polymer; dashed: thresholds and limits).
   - It honours the conventions of Anim.loop: no drawing while scrolled out of view; reduced motion means no tweening.
Write the reference ${REPO}/assets/PLOT.md (every function, two complete examples, the conventions above).
Write the demo page ${REPO}/tools/demo/plot.html (it uses ../../assets/style.css, common.js and plot.js and the .animation markup of a module) with four real charts of the course, each with sliders: (a) intensity I and I squared along the optical axis of a focus (Lorentzian, Rayleigh length 416 nm), each scaled to its peak, with the threshold on I squared and the hardened length shaded; (b) the two-photon dose profile across a line, D(x) = D0 exp(-4 x^2 / w0^2) with w0 = 238 nm, against the threshold, with a power slider (dose proportional to power squared) and the line width w0 sqrt(ln(D0/Dth)) marked and printed; (c) seven lines with a spacing slider (100 to 600 nm): the accumulated dose, the threshold, the hardened bands, and the dose between the lines; (d) voxel width and length against the dose ratio on a logarithmic axis: width = w0 sqrt(ln R), length = 2 zR sqrt(sqrt(R) - 1), w0 = 238 nm, zR = 416 nm, with the aspect ratio.
Judge your own screenshots hard, at 1280 px and at 360 px wide and in both colour themes of the page: if labels overlap, if text is smaller than 11 px on a phone, if it looks like a default chart, it is not done.`,
  },
]

const FINDINGS = {
  type: 'object',
  properties: {
    verdict: { type: 'string', description: 'one sentence: is this good enough to build 18 modules on?' },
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

function reviewPrompt(b, built) {
  return CONTEXT + `
YOUR TASK: you are the adversarial reviewer of a library that another developer just built: ${b.key === 'stage3d' ? 'assets/stage3d.js (the 3D stage), assets/vendor/three.min.js, assets/ENGINE.md, tools/demo/stage3d.html' : 'assets/plot.js (the 2D chart helper), assets/PLOT.md, tools/demo/plot.html'} in ${REPO}. Eighteen course modules and a print simulator will be built on it, so every defect you miss is multiplied. Do NOT edit the library; find what is wrong. The developer reported this API:
${built && built.api ? built.api : '(no report: read the files)'}

Test it yourself in headless Chromium with Playwright, from file://, and look at your own screenshots (save them in ${SHOTS}/review-${b.key}).
- Does every scene of the demo page render, at 1280 px and at 360 px wide, at device pixel ratio 1 and 2, in the light and the dark theme of the page (colorScheme)? Zero page errors and zero console errors?
- Is it BEAUTIFUL, by the standard in "the visual language" above? Say exactly what looks cheap: flat lighting, aliasing, banding, wrong transparency order, glow that washes out, illegible or overlapping labels, text below 11 px, a scale bar with an odd length, anything that looks like a library default.
- Is the physics of the pictures right (see "the physics the pictures must respect")? Measure angles and proportions in the code or the screenshots.
- Conventions: the Pause button, reduced motion (emulate it), nothing rendered while scrolled out of view (count frames), resize, vertical scrolling by touch over the canvas, keyboard access.
- ${b.key === 'stage3d' ? 'Robustness: with WebGL unavailable (launch Chromium with --disable-gpu --disable-software-rasterizer, or make canvas.getContext return null before the script runs) the page must show the notice and log NO console error. Several stages on one page; dispose and re-create twenty times without leaking contexts; 50 000 segments: measure the time per frame; the isosurface at 96 cubed: measure the update time.' : 'Robustness: empty data, one point, NaN and Infinity in the data, a logarithmic axis with zero or negative values, min equal to max, a canvas that is 0 px wide at creation and shown later, twenty plots on one page; measure the time per frame while a slider is dragged.'}
- The API: write a small new scene or chart of your own with it, using only the reference file. Note everything the reference does not say, every awkward call, every missing piece a module author will want.
Report at most 15 findings, the worst first, each with evidence and a concrete fix. Report only what you verified.`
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

const out = await pipeline(
  BUILDERS,
  (b) => agent(b.prompt, { label: 'build:' + b.key, phase: 'Build', schema: BUILD_RESULT, agentType: 'general-purpose' }),
  (built, b) => agent(reviewPrompt(b, built), { label: 'review:' + b.key, phase: 'Review', schema: FINDINGS, agentType: 'general-purpose' })
    .then((review) => ({ built, review }), (e) => ({ built, review: null, error: String(e && e.message || e) })),
  (state, b) => {
    const findings = state.review && state.review.findings ? state.review.findings : []
    if (!findings.length) return { key: b.key, built: state.built, review: state.review, fix: null }
    return agent(CONTEXT + `
YOUR TASK: you maintain ${b.key === 'stage3d' ? 'assets/stage3d.js, assets/vendor/three.min.js (rebuild with tools/build-three.sh if the set of add-ons changes), assets/ENGINE.md and tools/demo/stage3d.html' : 'assets/plot.js, assets/PLOT.md and tools/demo/plot.html'} in ${REPO}. An adversarial reviewer tested it and reported the findings below. Reproduce each one first; fix every one that is real (blockers and majors without exception, minors where the fix is clean); keep the public API stable unless a finding is about the API itself, and then update the reference and the demo. After fixing, run the demo page again in headless Chromium at 1280 and 360 px, look at fresh screenshots (save them in ${SHOTS}/fixed-${b.key}), and confirm zero page errors and zero console errors. Edit only those files.

THE REVIEWER'S VERDICT: ${state.review.verdict}
THE FINDINGS:
${findings.map((f, i) => (i + 1) + '. [' + f.severity + '] ' + f.what + '\n   evidence: ' + f.evidence + '\n   suggested fix: ' + f.fix).join('\n')}`, { label: 'fix:' + b.key, phase: 'Fix', schema: FIX_RESULT, agentType: 'general-purpose' })
      .then((fix) => ({ key: b.key, built: state.built, review: state.review, fix }), (e) => ({ key: b.key, built: state.built, review: state.review, fix: null, error: String(e && e.message || e) }))
  },
)

return out.filter(Boolean).map((r) => ({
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
}))
