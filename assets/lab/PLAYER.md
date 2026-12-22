# PrintLab.player: a print job in 3D

`assets/lab/player.js` shows a GWL job being printed, to scale, and then developed. One call puts
a complete, playable picture into a page: the glass, the drop of liquid resist, the light cone of
the objective with its real half angle, the focus moving along the programmed path, the lines
with the cross-section their dose predicts, the surface inside which the net dose reached what
hardens the resist, and what is left on the glass after development.

It is used large in the print lab (`lab/index.html`) and small inside the course modules. Six
worked examples: `tools/demo/player.html`. Tests: `node tools/lab/test-player.js`.

**This is a teaching simulation. It is not Nanoscribe's software**, and its powers and sizes are
those of a threshold model (`assets/lab/MODEL.md`), not of a real print. Every player says so in
its caption.

Contents: [Embedding](#embedding) · [Options](#options) · [The player](#the-player) ·
[What the picture shows](#what-the-picture-shows) · [What is simplified](#what-is-simplified) ·
[Scripts to include](#scripts-to-include) · [For builders](#for-builders)

## Embedding

### 1. In a course module (`modules/NN-name/index.html`)

```html
<div class="animation" id="first-line"></div>
...
<script src="../../assets/common.js"></script>
<script src="../../assets/lab/player.js"></script>
<script>
PrintLab.player("first-line", {
  script: [
    "LaserPower 50",
    "ScanSpeed 10000",
    "-3 0 0.2",
    "3 0 0.2",
    "Write",
  ].join("\n"),
  height: 360,
  controls: ["play", "time", "views", "open"],
  openHref: "../../lab/index.html",
  caption: "One line: two points and a Write.",
});
</script>
```

The player loads `assets/stage3d.js`, `assets/lab/gwl.js` and `assets/lab/sim.js` by itself when
the page has not included them (from the folder it was loaded from), so a module needs only the
one script tag. Everything works from `file://`.

### 2. In the print lab: one player, a new job on every run

```html
<div id="stage"></div>          <!-- any element: the player makes the .animation box inside it -->
<script src="../assets/common.js"></script>
<script src="../assets/stage3d.js"></script>
<script src="../assets/lab/gwl.js"></script>
<script src="../assets/lab/sim.js"></script>
<script src="../assets/lab/player.js"></script>
<script>
(async function () {
  const player = await PrintLab.player("stage", { script: editor.value, objective: "63x", resist: "ip-dip",
    height: 520, controls: ["play", "time", "views", "speed"], autoplay: false });
  player.on("line", (n) => highlightLine(n));                 // the source line that is being written
  player.on("report", (report) => showReport(report));        // PrintSim.inspect, again after development
  player.on("error", (problem) => showProblem(problem));      // the first error of the script
  runButton.onclick = () => player.load(editor.value, { objective: objectiveSelect.value }).then(() => player.play());
})();
</script>
```

### 3. A still of the finished print, with no controls

```html
<div class="animation" id="result"></div>
<script src="../../assets/lab/player.js"></script>
<script>
PrintLab.player("result", { script: woodpile, phase: "developed", autoplay: false, controls: [],
  view: { azimuth: 40, elevation: 28, zoom: 1.2 }, caption: "The woodpile after development." });
</script>
```

## Options

`PrintLab.player(target, options)` returns a promise of the player. `target` is an element, its id
or a selector. If it is a `.animation` box the player fills it; any other element gets a
`.animation` box made inside it.

| option | meaning | default |
| --- | --- | --- |
| `script` | the GWL text | |
| `files` | `{ name: text }` for `include` lines | none |
| `job` | instead of `script`: the result of an earlier `GWL.run`, a job of `PrintSim.plan`, or `{ result, job }` | |
| `objective` | a key of `PrintSim.objectives`: `"63x"` (oil immersion), `"63x-dill"`, `"25x"` (both dip-in) | `"63x"`, or the one the resist is made for |
| `resist` | a key of `PrintSim.resists`: `"ip-dip"`, `"ip-s"` | the one that belongs to the objective |
| `referencePowerMw` | the laser power that `LaserPower 100` stands for | 50 |
| `height` | of the picture in CSS pixels (never more than 96 % of the window width; in a window lower than 640 px, `assets/style.css` caps it at the window height less 170 px, at least 180 px, so that the result line fits under it) | `420` |
| `controls` | which controls to show, in this fixed order: `"play"`, `"time"`, `"views"`, `"speed"`, `"open"`. `[]` shows none | `["play", "time", "views"]` |
| `view` | `{ azimuth, elevation, zoom, target, size }` as in `Stage3D.create` | fitted to the job, azimuth 34°, elevation 19° (−12° for dip-in) |
| `phase` | where to start: `"write"`, `"dose"` or `"developed"` (the last starts at the end of the job) | `"write"` |
| `autoplay` | start playing as soon as the player is in view | `true` |
| `loop` | start again after the development | `false` |
| `develop` | `false`: playing stops when the writing ends, without developing | `true` |
| `duration` | seconds the writing takes on screen at speed 1 | 4 to 14 s, growing with the number of paths |
| `speed` | factor on the playback speed (the Speed control sets it too) | `1` |
| `box` | where the real dose field is computed: `"auto"`, a box `[[x0, y0, z0], [x1, y1, z1]]` in µm on the sample, or `false` for none (tubes only, no Dose view) | `"auto"` |
| `maxCells` | the size of the dose field in samples | `400000` |
| `halo` | `false`: the Dose view without the clear shell at half the net dose that hardens | `true` |
| `labels` | the labels with leaders during the first seconds | `true` |
| `caption` | a line of text below the controls; the note on the simulation follows it | `""` |
| `openHref` | where the "Open in the print lab" link of the `"open"` control leads | `lab/index.html` of the site, found from the address of `player.js` |
| `still` | what a visitor who asked for reduced motion sees: `"developed"`, `"write"` or `"dose"`, each at the end of the job | `"developed"` |
| `verdict` | the page's result line, an element or a CSS selector. When the page puts it so far below the picture that the two cannot be on screen together (the span from the top of the picture to the bottom of the line is taller than the window below the sticky header: on a phone), the player repeats its text in a line right under the canvas (`.pl-verdict`), follows it as it changes, and hides the copy from screen readers (the page's own line is still read). `false`: never | `"auto"`: the first of `[data-verdict]`, `#r-result`, `#voxel-state` in the player's `.animation` box |

## The player

| call | what it does |
| --- | --- |
| `player.load(script, options)` | Replaces the job (GWL text, a `GWL.run` result, a `PrintSim.plan` job or `{ result, job }`) and, if given, any options. Returns a promise of the player. The story starts again in the view `options.phase` names (pass `{ phase: "developed" }` to stay on the finished print). The stage is made anew, so `player.stage` is another object afterwards; the visitor's viewing angle is kept. |
| `player.play()`, `player.pause()` | Like the button. Play always tells the story: the writing from where it stands (from the start when it had ended), then the development, then it stops. |
| `player.seek(fraction)` | Jumps to a fraction (0 to 1) of the writing. Returns a promise that resolves when the picture is up to date (the dose field is filled in slices). |
| `player.setCaption(text)` | Replaces the `caption` line below the controls, at once and for later loads: for a page whose sliders change what the picture shows (module 3: "a voxel hardens" against "nothing hardens"). |
| `player.setPhase(name)` | `"write"` (the path being written), `"dose"` (the dose surface) or `"developed"`. Returns a promise that resolves when the picture is up to date; for `"developed"` that is when the result is known, while the liquid is still draining on screen. |
| `player.setView(view, jump)` | `stage.setView`: any of `{ azimuth, elevation, zoom, target, size }`. |
| `player.on(name, fn)`, `player.off(name, fn)` | Events, see below. |
| `player.dispose()` | Frees everything and removes what the player put into the page. |

| property | what it is |
| --- | --- |
| `player.result` | of `GWL.run` (`problems`, `log`, `events` ...), or `null` when a job was passed in |
| `player.job` | of `PrintSim.plan`; `null` while the script has an error |
| `player.report` | of `PrintSim.inspect`; renewed after every development (`"report"` event) |
| `player.developed` | of `PrintSim.develop` (`stats.keptVolume`, `washedParts` ...), once the Developed view was shown |
| `player.field` | the dose field of `PrintSim.field`, or `null` (`box: false`) |
| `player.stage` | the `Stage3D` stage |
| `player.phase` | `"write"` or `"developed"` |
| `player.mode` | which view: `"writing"`, `"dose"` or `"developed"` |
| `player.fraction`, `player.time` | where the writing stands: 0 to 1 of the screen time, and seconds on the job clock |
| `player.playing` | is it playing? |
| `player.speed` | the speed factor; may be set |
| `player.objective`, `player.resist` | the keys in use |

| event | argument |
| --- | --- |
| `"time"` | `{ t, fraction, line, phase, view, developing }`: job clock in seconds, fraction of the writing, the source line being executed (or `null`), `"write"` or `"developed"`, the view, and 0 to 1 while the resist drains. Once per picture that differs |
| `"line"` | the number of the line of the main script that is now being executed (the `Write` of a path; for something inside an included file, the `include` line) |
| `"phase"` | `{ phase, view }` when the view changes |
| `"ready"` | the player, after every successful `load` |
| `"error"` | the first error of the script, as `GWL.run` gives it: `{ level, line, file, message, hint }` |
| `"report"` | the new `player.report` after a development |

`PrintLab.link(href, { script, objective, resist })` makes the address of the "Open in the print
lab" link (`href#gwl=...&objective=...&resist=...`, the script URL-encoded), and
`PrintLab.readLink(hash)` reads it back: `{ script, objective, resist }`, each `null` when absent.
The lab page calls `PrintLab.readLink()` to find the job it was opened with.

## What the picture shows

* **The structure fills the picture**: the region that is fitted is what is written, not the glass and
  the puddle around it, which go on beyond the edge of the picture. The camera glides in when the
  player first comes into view. The liquid hides the mirror image in the glass (nearly the same
  refractive index); it appears when the developer has washed the resist away.
* **The sample to scale**, with a scale bar: a sheet of glass, a puddle of liquid resist, the light
  cone with the half angle `asin(NA / n)` of the objective (67° for the 63× objective), coming
  from below. With a dip-in objective the sample is drawn the other way up: the structure hangs
  from the glass into the resist, towards the objective.
* **Writing**: every segment appears as the focus passes, with the width and height
  `PrintSim.plan` predicts for its dose, taken alone. Resist that was just exposed glows for a
  moment. A line below the threshold is a thin dashed ghost; it will not survive. A line above the
  damage limit of the model is dark with glowing specks. Between two exposures the laser is off
  and the focus jumps.
* **Stage moves** (`MoveStageX`, `StageGotoX` ...) slide the sample under the beam, which stays
  where it is. What was written before stays in the picture as long as the whole travel is not
  much larger than one field; otherwise the picture stays with the beam and shows the whole
  sample only in the Developed view. **`FindInterfaceAt`** is a short event: the focus comes down to the glass at low
  power and a ring marks the surface.
* **Dose**: the surface inside which the net dose so far reached what hardens the resist
  (`PrintSim.field`, filled in slices of a few milliseconds so that the page stays smooth). The
  field holds the highest net dose each point reached (`MODEL.md`, section 5.3). With the memory
  `"fade"` (the default) the net dose of a line fades between exposures with a memory time of
  300 ms (a teaching value), so a neighbouring line written a few milliseconds later adds almost
  all of its net dose to it, one written a second later hardly any; with `"recover"` the resist
  forgets the light of a line within tens of microseconds (58 µs for IP-Dip with the 63×), so a
  neighbouring line adds nothing; with `"keep"` the net doses of all exposures add up. Around it
  lies a clear shell on which the net dose is half of what hardens: the resist got light there,
  but not enough to harden. Resist that an over-exposed pass hardened is dark with
  glowing specks, here and in the Developed view.
* **Developed**: the liquid drains; what is connected to the glass through hardened resist turns
  into solid polymer as the level passes it (`PrintSim.develop`); what is not connected drifts
  away and fades. The status line and `player.report` say how much stays and what was lost.
  Moving the time slider in this view shows what would be left had the job stopped there.
* **The status line** (bottom left) says what is happening, with the source line, the power and
  the speed. Top left: the job clock (with jumps, stage moves and waiting) and the time the laser
  is on in total. A key appears when the job has lines below the threshold or over-exposed ones.
* **Large jobs.** The dose field needs cells of less than half the finest line. When the whole
  job would need more than `maxCells` of them, the surface is computed only in a box of a few
  micrometres around the exposure nearest to the middle of the job, drawn as a thin frame, and
  the caption says so. Everywhere else the lines stay tubes. (With the 63× objective and lines
  about 0.2 µm wide, a block of about 10 × 10 × 3 µm still fits as a whole; a long thin job may be
  longer.)

Controls: the Play/Pause button (`button[data-play]` with `data-state`, as everywhere on the
site), a time slider that scrubs (and pauses), three view buttons (`aria-pressed`), optionally the
speed and the link to the lab. All are reachable with the keyboard; on the picture the arrow keys
turn the scene, `+`/`-` zoom, `0` resets (the stage's keys) and the space bar plays and pauses.
A visitor who asked for reduced motion gets a paused player showing the developed print. The
player rests while it is scrolled out of view. Without WebGL the stage shows its notice and the
player adds the report of the job in words; nothing is written to the console.

An **error in the script** is shown in place of the picture: the first error with its line
number, its hint and the line itself. `player.job` is `null` then and the controls are disabled
until the next `load`.

## What is simplified

On top of the simplifications of the model itself (`MODEL.md`, section 12):

* **Time on screen.** Writing keeps its proportions on the job clock. Jumps get at most 18 % of
  the screen time, a stage move 0.7 s, the interface finder 1 s, a wait 0.5 s (together at most
  half). The numbers on the clock are the model's.
* **Not to scale:** the brightness of the light cone (as on every stage), the thickness of the
  glass, and the drop of resist, which in reality is millimetres across and high.
* **The frame of reference.** In x and y the picture is fixed to the beam: the galvo moves the
  focus and the stage moves the sample. In z it is fixed to the sample: the focus is drawn
  rising through the resist, although in the machine the sample moves along z. In
  `PiezoScanMode` the picture still moves the focus over a resting sample; in the machine it is
  the other way round.
* **Tubes** show what each line would be alone. Whether lines merge, and whether a line below the
  threshold hardens because its neighbours help, is decided by the dose field: look at the Dose
  and Developed views. Outside a framed box only the tubes are known: there, a line below the
  threshold is taken to wash away and every other line to stay.
* **Inside a framed box**, hardened resist that reaches a side or the top of the box goes on
  outside it, where the field cannot follow: it counts as attached.
* **Over-exposure** is the teaching rule of `MODEL.md`, section 7. The picture marks such lines,
  and the polymer they hardened; it does not simulate bubbles.
* **Below the glass surface nothing is drawn**: a line written at z = 0 shows its upper half only,
  because the lower half of the focus lies in the glass, where there is no resist.
* **The interface finder** is drawn as a symbol. What the machine really does to find the
  interface is not part of the model.
* **Shrinkage** is not drawn.

## Scripts to include

In this order (the first is optional for the player, the next three are loaded by `player.js`
itself when they are missing):

```html
<script src="../../assets/common.js"></script>       <!-- the site's own script: navigation, theme -->
<script src="../../assets/stage3d.js"></script>      <!-- loads assets/vendor/three.min.js when the first stage is made -->
<script src="../../assets/lab/gwl.js"></script>
<script src="../../assets/lab/sim.js"></script>
<script src="../../assets/lab/player.js"></script>
```

The player brings its own few CSS rules (added to the page once); the look comes from
`assets/style.css` (`.animation`, `.controls`, the buttons).

## For builders

* The player draws lines with a batch of its own (`Paths` in `player.js`), because
  `stage.lines()` gives a whole batch one cross-section. It is one draw call for any number of
  segments, uses the same shader hooks as the stage's batch, and takes per segment: two half
  sizes, the screen-time window in which it is written, its kind (fine, below threshold,
  over-exposed) and whether it washes away. A frame costs a handful of uniforms; 50 000 segments
  need about 0.1 ms of JavaScript per frame.
* Scene coordinates: x, y as on the sample minus the stage position at that moment; z up from the
  substrate (down for dip-in, where the isosurface is mirrored with `scale.z = -1`).
* The dose field is created with the job and filled lazily: in the Dose and Developed views up to
  the present moment, and a little in every frame while the writing plays, so that the
  development at the end does not have to wait. When the stage does not draw (the player is out
  of view) a timer does this work, so the promises of `seek` and `setPhase` resolve anyway.
* In the Developed view the surface is drawn from the dose field with the washed cells set to
  zero, not from `develop().kept` directly: the surface then lies where the dose crosses the
  threshold, and is as smooth as in the Dose view.
* `load()` disposes the stage and makes a new one (`Stage3D` fixes the size of the shadow region
  at creation). The canvas element stays.
* One WebGL context per player: a browser allows about 16.
