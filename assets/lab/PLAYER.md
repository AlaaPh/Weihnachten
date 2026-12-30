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

A page that studies the job itself (its own dose field, its own development, as the print lab
does) tells the player what it found with `player.setOutcome(...)`, so that the picture and the
page say the same; and it shows a problem of a script that did not run over the last picture
with `player.showProblem(...)` instead of loading the broken script. Both are described under
"One result for page and picture" and "Problems" below.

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
| `controls` | which controls to show, in this fixed order: `"play"`, `"time"`, `"views"`, `"cut"` (the button "Cut open", see "Cut open" below), `"speed"` (shown under the name "Playback"), `"open"`. `[]` shows none. The zoom buttons on the picture are always there | `["play", "time", "views"]` |
| `view` | `{ azimuth, elevation, zoom, target, size }` as in `Stage3D.create`. The angles are in the glass-down frame of the picture, for every objective: a positive elevation looks from above. A negative elevation (a page written when the dip-in picture still hung from the glass) is taken as the same angle from above | fitted to the job, azimuth 34°, elevation 19° |
| `phase` | where to start: `"write"`, `"dose"` or `"developed"` (the last starts at the end of the job) | `"write"` |
| `autoplay` | start playing as soon as the player is in view | `true` |
| `loop` | start again after the development | `false` |
| `develop` | `false`: playing stops when the writing ends, without developing | `true` |
| `duration` | seconds the writing takes on screen at speed 1 | 4 to 14 s, growing with the number of paths |
| `speed` | factor on the playback speed (the Playback control sets it too) | `1` |
| `box` | where the real dose field is computed: `"auto"`, a box `[[x0, y0, z0], [x1, y1, z1]]` in µm on the sample, or `false` for none (tubes only, no Dose view) | `"auto"` |
| `maxCells` | the most samples the dose field may have. The player takes 400 000 where they are enough for the job and goes up to this number only where the lines need it (see "Large jobs") | `1200000` |
| `cut` | cut the picture open: `"x"`, `"y"`, `"z"`, or `{ axis: "y", at: 1.2 }` with the place in µm on the sample; `null`: not cut. Without `at` the player takes the place near the middle where most is hollow. Left out of `load`: the picture stays cut as it is. See "Cut open" | `null` |
| `fine` | `false`: the plane of a cut keeps the samples of the job's dose field and is not worked out again on a finer grid | `true` |
| `field` | a `PrintSim.field` of this very job over its whole `job.fieldBox`, which the page fills anyway: the player uses it and does not work out the same dose twice. It counts for one `load`. When the picture needs an earlier moment of the job, the player makes a field of its own | `null` |
| `halo` | `false`: the Dose view without the clear shell at half the net dose that hardens | `true` |
| `labels` | the labels with leaders during the first seconds | `true` |
| `tags` | words at places of the finished print, at most four: `[{ at: [x, y, z], text: "light goes in here", side: "left" }]`, `at` in µm on the sample. They stand in the Developed picture with a thin leader until the visitor takes hold of the picture or moves the cut, and not in a picture narrower than 420 px. Left out of `load`: the tags of the call before are kept; a page passes `null` for a job without | `null` |
| `ground` | the word for what the print stands on, when it is not glass, e.g. `"mirror"`. It stands on the slab and in the key. The parts of lines that run below the surface, where nothing hardens, are then drawn in the Writing and Dose views, not in the Developed view (unless a line lies wholly in the ground). Only words and that trace: the simulation is the same. Left out of `load`: kept; a page passes `null` for glass | `null` |
| `caption` | a line of text below the controls; the note on the simulation follows it | `""` |
| `openHref` | where the "Open in the print lab" link of the `"open"` control leads | `lab/index.html` of the site, found from the address of `player.js` |
| `still` | what a visitor who asked for reduced motion sees: `"developed"`, `"write"` or `"dose"`, each at the end of the job | `"developed"` |
| `verdict` | the page's result line, an element or a CSS selector. When the page puts it so far below the picture that the two cannot be on screen together (the span from the top of the picture to the bottom of the line is taller than the window below the sticky header: on a phone), the player repeats its text in a line right under the canvas (`.pl-verdict`), follows it as it changes, and hides the copy from screen readers (the page's own line is still read). `false`: never | `"auto"`: the first of `[data-verdict]`, `#r-result`, `#voxel-state` in the player's `.animation` box |

**A script is run on the machine of the objective.** A player that gets script text runs it
with `machine.configuration` set from its objective (`"dip-in"` or `"oil"`) and with the
diameter of its writing field, as the print lab does. So a script whose `InvertZAxis` does not
fit the objective (none at all on a dip-in objective, or `InvertZAxis 1` on oil immersion) has
its x and z turned together here too (`GWL-SUBSET.md`: half a turn about y, no mirror image): its
positive z leads into the glass, the picture shows that, and the caption says why ("InvertZAxis is
not set (0) and the objective is dip-in, which expects 1: x and z of this script count the other way
round together ..."). A page
that passes the result of its own `GWL.run` decides this itself.

## The player

| call | what it does |
| --- | --- |
| `player.load(script, options)` | Replaces the job (GWL text, a `GWL.run` result, a `PrintSim.plan` job or `{ result, job }`) and, if given, any options. Returns a promise of the player. The story starts again in the view `options.phase` names (pass `{ phase: "developed" }` to stay on the finished print). The stage is made anew, so `player.stage` is another object afterwards; the visitor's viewing angle is kept. A result that stopped before its end but has exposures is drawn up to there (see "Problems"). `load` forgets the outcome and the problem of the job before. |
| `player.setOutcome(outcome)` | What the page's own study of the job found: from then on the status prints these numbers and the picture follows them. `null` returns to the player's own. See "One result for page and picture". Returns the player. |
| `player.showProblem(problem)`, `player.clearProblem()` | A card over the dimmed picture, which stays; and its removal. See "Problems". Both return the player. |
| `player.play()`, `player.pause()` | Like the button. Play always tells the story: the writing from where it stands (from the start when it had ended), then the development, then it stops. |
| `player.seek(fraction)` | Jumps to a fraction (0 to 1) of the writing. Returns a promise that resolves when the picture is up to date (the dose field is filled in slices). |
| `player.setCaption(text)` | Replaces the `caption` line below the controls, at once and for later loads: for a page whose sliders change what the picture shows (module 3: "a voxel hardens" against "nothing hardens"). |
| `player.setPhase(name)` | `"write"` (the path being written), `"dose"` (the dose surface) or `"developed"`. Returns a promise that resolves when the picture is up to date; for `"developed"` that is when the result is known, while the liquid is still draining on screen. |
| `player.setView(view, jump)` | `stage.setView`: any of `{ azimuth, elevation, zoom, target, size }`. |
| `player.cut(axis, at)` | Cuts the picture open across `"x"`, `"y"` or `"z"` at the place `at` (µm on the sample; without it the player chooses). `player.cut(null)` closes it. Returns the player. |
| `player.on(name, fn)`, `player.off(name, fn)` | Events, see below. |
| `player.dispose()` | Frees everything and removes what the player put into the page. |

| property | what it is |
| --- | --- |
| `player.result` | of `GWL.run` (`problems`, `log`, `events` ...), or `null` when a job was passed in |
| `player.job` | of `PrintSim.plan`; `null` while a script of which nothing was exposed has an error |
| `player.outcome` | what `setOutcome` was given, or `null` |
| `player.problem` | `{ level, line, title, text }` while a card of `showProblem` is shown, else `null` |
| `player.stopped` | `{ line, file, where, code, level, message }` when the job in the picture stopped before its end, else `null` |
| `player.report` | of `PrintSim.inspect`; renewed after every development (`"report"` event) |
| `player.developed` | of `PrintSim.develop` (`stats.keptVolume`, `washedParts` ...), once the Developed view was shown |
| `player.section` | `{ axis, at, min, max, top }` while the picture is cut: the place of the cut, the range of its slider, and the net dose at the bright end of the colours; else `null` |
| `player.field` | the dose field of `PrintSim.field`, or `null` (`box: false`) |
| `player.stage` | the `Stage3D` stage |
| `player.phase` | `"write"` or `"developed"` |
| `player.mode` | which view: `"writing"`, `"dose"` or `"developed"` |
| `player.fraction`, `player.time` | where the writing stands: 0 to 1 of the screen time, and seconds on the job clock |
| `player.playing` | is it playing? |
| `player.standing` | `true` when the finished print stands in the picture (the finer cut face may still come). The lab takes its still picture away then |
| `player.resting` | `false` while the picture is worked out, its cut face gets finer, or the visitor moves it. The lab waits for it with its own long work |
| `player.speed` | the speed factor; may be set |
| `player.objective`, `player.resist` | the keys in use |
| `player.flip` | `true` when the objective is a dip-in one. Only a flag: it does not turn the drawing (see "Which way is up") |

`PrintLab.player.GLASS_DOWN` is `true`: a page can read from it that this player draws every
configuration with the glass at the bottom. `PrintLab.player.pace` is `{ ms, slow }`: what one
picture costs to draw on this computer, measured while players run, and whether that is slow
(see "Speed" under "For builders").

| event | argument |
| --- | --- |
| `"time"` | `{ t, fraction, line, phase, view, developing }`: job clock in seconds, fraction of the writing, the source line being executed (or `null`), `"write"` or `"developed"`, the view, and 0 to 1 while the resist drains. Once per picture that differs |
| `"line"` | the number of the line of the main script that is now being executed (the `Write` of a path; for something inside an included file, the `include` line) |
| `"phase"` | `{ phase, view }` when the view changes |
| `"ready"` | the player, after every successful `load` |
| `"error"` | the first error of the script, as `GWL.run` gives it: `{ level, line, file, message, hint }`. Also sent when the job stopped at a late line and is drawn up to there |
| `"report"` | the new `player.report` after a development |
| `"cut"` | `{ axis, at, by }` when the picture is cut open, the cut is moved, turned or closed (`axis` is then `null`); `by`: `"visitor"` or `"page"` |
| `"section"` | `{ axis, at, samples }` when the plane of a resting cut was worked out on its fine grid |

`PrintLab.link(href, { script, objective, resist })` makes the address of the "Open in the print
lab" link (`href#gwl=...&objective=...&resist=...`, the script URL-encoded), and
`PrintLab.readLink(hash)` reads it back: `{ script, objective, resist }`, each `null` when absent.
The lab page calls `PrintLab.readLink()` to find the job it was opened with. It reads one more part, also behind
`#example=<id>`: `&cut=y,0.55` (the axis, and the place in µm, which may be left out) opens the picture finished and cut open there.

## One result for page and picture

Alone, the player works out what stays from its own dose field and says so in the status line.
A page that has studied the job itself must not let the picture say something else. Its print
report (`PrintSim.inspect`) starts with one verdict; the page passes that verdict, line by line,
and the player decides nothing for itself that the report has decided:

```js
player.setOutcome({
  job: job,                 // the plan this outcome is for: it is ignored for any other job
  resolved: true,           // false: the page's dose field cannot follow the lines, its numbers are estimates
  verdict: "part",          // "stands", "part", "nothing" or "unknown"
  basis: "field",           // what the verdict rests on: "field", "boxes", "lines" or "none"
  fates: fates,             // Uint8Array, one entry per job.segments: 1 stays, 0 is not there after development, 2 not known; or null
  dotFates: dotFates,       // the same, one entry per job.dots
  keptVolume: 3.7,          // µm³ of polymer that stay, the whole job; null where the report gives no figure
  estimate: false,          // true: the report calls that volume an estimate
  washedVolume: 0.44,       // µm³ that hardened and washed away
  washedParts: 1,           // loose parts ...
  partsCounted: true,       // ... false: the report does not count them, and nobody names a number
  keptAt: (x, y, z) => ..., // true where the page's development keeps polymer (µm on the sample); or null
  fills: [],                // hatched fills, see below; or absent
});
```

The shape is the same whether the page's field follows the lines or not. Every field is optional;
each is read on its own, and a field of the wrong shape is ignored. Also read when present:
`overVolume` (µm³ damaged by over-exposure) and `pending: true` (the page is still working: the
status says "working out what hardened…" until the next call, and nothing is said about fills).

| field | shape | what it does to the picture and the status |
| --- | --- | --- |
| `verdict` | the `facts.verdict` of the verdict item of `PrintSim.inspect`: `"stands"`, `"part"`, `"nothing"` or `"unknown"`; anything else reads as no verdict | The status of the Developed view is worded from it: "developed: the print stands, 0.49 µm³ of polymer", "... the print stands in part, ...", "... nothing stays on the glass". With `"nothing"` no volume is named (a film on the glass that the report does not count is no print), nothing is drawn standing, and no loose part or line is counted: the glass is empty. With `"unknown"` the status says "not judged" and gives no volume, nothing is said to wash away, and what hardened is drawn see-through, the surface inside a framed box too; without `fates` that holds for every line that hardens. Without a verdict it gives the numbers alone: "developed: 3.7 µm³ of polymer stay" |
| `fates` | the `facts.fates` of the same item: a `Uint8Array` with one entry per `job.segments`: 1 this line segment stays, 0 it is not there after development (it washes away, it is below the threshold, or it lies in the glass), 2 it is not known | The Developed view draws a 1 standing, a 0 not at all, a 2 see-through ("not known to be attached"). It holds for every line outside the glass, also for one below the threshold: a 1 is never drawn dashed in the Dose and Developed views, because it hardened with its neighbours. The status counts as washed away only what hardened. `dotFates` says the same of the point exposures. A list of another length is ignored |
| `keptVolume`, `estimate` | a number in µm³ or `null`; a boolean (`resolved: false` when absent) | Named after the verdict in the figures the report prints (112 µm³, 37.3 µm³, 1.24 µm³), an estimate with "about" and two significant figures (about 710 µm³): one volume, one number |
| `washedParts`, `partsCounted` | a number or `null`; a boolean | With `partsCounted: false`, 0 or `null`, and beside "nothing stays", the status names no loose parts: it says how many line segments wash away ("· 34 line segments washed away"), counted from `fates` |
| `resolved` | `false` when the page's dose field cannot follow the lines | The volume is given with "about" (unless `estimate` is `false`), and what the verdict rests on follows in brackets. `keptAt` is not taken, the status says neither "nothing stays" nor a number of loose parts on the strength of the numbers alone, and a framed box no longer counts polymer that leaves it as attached |
| `basis` | `"boxes"`, `"lines"` (the `facts.basis` of the same item), or a few words of the page's own | With `resolved: false`, the words in the brackets after a verdict. `"boxes"`: "estimated from the size of each line and from fine boxes of the dose field"; `"lines"`: "read from the size of each line"; other text is shown as it is. Without it (or with `"none"`, `"field"`): "the report's reading: the dose field is too coarse for these lines" |
| `keptAt` | a function of a place on the sample, or `null` | Which connected parts of the hardened surface stay, and what becomes of an exposure that has no fate (see below) |
| `fills` | an array of `{ flags, hatch, layer, closes, joins, attached }`: `flags` a `Uint8Array` with one entry per `job.segments` (1: a line of this fill), `hatch` and `layer` its distances in µm (`layer` 0, `null` or absent for a single layer), `closes` and `joins` `true`, `false` or `null` (nobody looked), `attached` a boolean | The hatched fills the report looked at. Where `closes` is true the lines harden together: outside the Writing view each is drawn at least 1.1 × `hatch` wide and 1.1 × `layer` tall, so that they are one body, and not dashed, also when each is below the threshold alone; they stay in the Developed view. `attached: false` draws them see-through instead ("not known to be attached"). With `closes: false` they are drawn as the separate lines they are, each with its own width; when `joins` is true (the layers join, the lines do not) each is as tall as 1.1 × `layer`, and the caption says that the fill is no solid body. (Where the surface of the dose field shows the whole job no line is drawn, and the caption speaks of the fill alone.) With several fills the caption says how many of them, and where the power or else the speed tells them apart also which: "The lines of 1 of the 2 hatched fills harden together (the one at 70 %)". With `closes: null`, and without a list, they are separate lines and nothing is claimed |

A line that is **not known to be attached** is drawn see-through (every second pixel) in the
Developed view, the key says "not known to be attached", and the status counts such lines
("· 330 line segments not known to be attached (drawn see-through)"). Status and picture come
from the same list. When `fates` and `fills` both speak about a line, `fates` decides whether it
stays and the fill only how it is drawn.

When the page says `resolved: false` and passes no `fates`, the player does not pretend to
know more than the report's estimate counts. In a detail view (the framed box) a line outside
the box then stands when its own size reaches the glass and is "not known to be attached"
otherwise, and the box no longer counts polymer that leaves it as attached. Where the
player's own field shows the whole job finely, its own picture stays.

Call it after `load()` of that job; it need not wait for the promise of `load`, and `load`
forgets it. What changes:

* **The status in the Developed view says the verdict and prints these numbers** as the report
  prints them: "developed: the print stands in part, 0.61 µm³ of polymer, 1 loose part washed away".
  For a job whose lines the page's field cannot follow: "developed: the print stands, about 44 µm³ of
  polymer (read from the size of each line)", or "developed: not judged: the dose field is too
  coarse for these lines to say what stays". Where the picture shows a detail box, the sentence starts with "developed, whole job:".
* **Lines that wash away are not drawn as standing**, inside and outside a detail box: every line
  when the verdict is `"nothing"`; else by `fates`; an exposure without a fate (a point exposure
  without `dotFates`, or `fates: null`) by `keptAt` along it.
* **The surface follows it.** With `keptAt`, every connected part of hardened polymer in the
  player's own field stays when `keptAt` is true at a tenth of its samples or more, and washes
  away otherwise. Without it such a part follows the exposures that run through it (`fates` and
  `dotFates`), and where lines that stay and lines that wash away run through one part (layers
  that the samples of the player's field show as touching) it is divided between them, each
  sample going with the nearest line. A detail box no longer counts what
  leaves it as attached, and keeps nothing when the verdict is `"nothing"`.
* **Before the end of the job** (the time slider moved back in the Developed view) the sentence is
  the player's own: "had the job stopped at 8.4 ms: 0.39 µm³ would stay". The page's result is
  for the whole job.

`player.setOutcome(null)` returns to the player's own numbers. Without a call everything is as
on a page that only embeds the player.

How a page builds the argument from one field `f` and its development `dev` (the lab's study):

```js
const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2];
const x = PrintSim.inspect(job, dev)[0].facts;            // the verdict is the first item of the report
player.setOutcome({
  job: job, resolved: f.resolved !== false, verdict: x.verdict, basis: x.basis, fates: x.fates, dotFates: x.dotFates, fills: x.fills,
  keptVolume: x.keptVolume, estimate: x.estimate, washedVolume: x.washedVolume, washedParts: x.washedParts, partsCounted: x.partsCounted,
  keptAt: function (x, y, z) {                           // kept polymer at the nearest sample or one beside it
    const i = Math.round((x - f.box[0][0]) / f.cell[0]), j = Math.round((y - f.box[0][1]) / f.cell[1]), k = Math.round((z - f.box[0][2]) / f.cell[2]);
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const ii = i + a, jj = j + b, kk = k + c;
      if (ii >= 0 && jj >= 0 && kk >= 0 && ii < nx && jj < ny && kk < nz && dev.kept[ii + nx * (jj + ny * kk)] > 0) return true;
    }
    return false;
  },
});
```

The two fields need not have the same samples; that is why `keptAt` looks one sample around.

## Problems

**A script that did not run, while a picture of the last job is there.** The page does not load
the broken script. It lays the problem over the picture:

```js
player.showProblem({ level: "error", line: 12, title: "Line 12: unknown command", text: "'Wibble' is not a GWL command the simulator knows." });
// later, when the script runs again:  player.load(result)   (or player.clearProblem())
```

`level` is `"error"` (the default; announced as an alert), `"warning"` or `"note"`; `line` and
`title` are optional (without a title the card is headed "Line 12"). Also read when present:
`file` (the included file that the line belongs to: "Line 12 of my-part.gwl"), `hint` (a second paragraph) and `code` (the text of that line of the script, shown with its
number). The card lies over the picture, which is dimmed and stays: nothing is given back, the
job, the time and the view are kept, the picture can still be turned, a film that was running
is paused (the button reads "Play"; the status is headed "the last job that ran · " while the
card is there, and a development that was under way is shown finished), and the controls go on
working. When a picture is there the card ends with "The picture behind this note shows the
last job that ran." `player.clearProblem()` takes the card away; so does the next `load()`.

**A job that stops at a late line** (`result.stoppedAt` of `GWL.run`, with or without
`ok: false`) has written what came before. `load()` draws that, and says where it ends: a line
on the picture ("the job stops at line 9: shown up to there"), the status at the end of the
writing ("... · the job stops here, line 9"), and the first sentence below the controls, with
the message of the error or of the simulator's limit. When it stops inside an included file all
three name the line of that file: "the job stops at line 35 of my-part.gwl". The `"error"` event
is sent as before; `player.stopped` holds `{ line, file, where, code, level, message }`: the line
of the main script, the included file or `null`, and the place in words.

**A script of which nothing was exposed** (an error before the first exposure) gets the card in
place of the picture, as before: the first error with its line number, its hint and the line
itself. `player.job` is `null` then, the stage is given back, the canvas is hidden (a browser
may paint a canvas that lost its WebGL context white) and the controls are disabled until the
next `load`. A page that wants to keep its last picture uses `showProblem` instead.

## What the picture shows

* **Which way is up.** Every configuration is drawn glass-down: the glass is at the bottom, z of
  the script points up from it, and the print stands on the glass, as one looks at the sample
  after development. That holds for oil immersion and for dip-in alike. Nothing is mirrored and
  the first view is never from below: x, y and z are the script's own right-handed frame, so a
  helix turns the same way on screen with every objective. On the machine a dip-in sample hangs
  under the glass with the objective below it; the picture is that scene turned over, and the
  caption of every dip-in picture says so once: "Dip-in: on the machine this hangs under the glass
  with the objective below it. Drawn here glass-down, as you look at the sample after
  development."
* **The glass** is a slab one can see: a disc just larger than the job, with its edge in the
  picture and the word "glass" on it in all three views (the label keeps to the side that faces the
  visitor). A small **x/y/z mark** at the bottom right shows how the axes of the script lie in the
  picture; it turns with the scene. Its z arm is the height above the glass. For a script whose x and z
  are turned (its `InvertZAxis` does not fit the objective) the arms are named −x and −z: that way the
  numbers of the script fall.
* **The structure fills the picture**: the region that is fitted is what is written, with the edge
  of the glass disc just inside it. The camera glides in when the player first comes into view.
  The liquid hides the mirror image in the glass (nearly the same refractive index); a faint one
  appears when the developer has washed the resist away.
* **The sample to scale**, with a scale bar: the glass, a puddle of liquid resist, and the light
  cone with the half angle `asin(NA / n)` of the objective (67° for the 63× objective). For oil
  immersion the cone comes from below, through the glass; for a dip-in objective from above,
  through the resist. The cone is faint and fades within about two heights of the part, so that
  it does not cover what is written. The focus is drawn with the width and height of the line it
  writes.
* **Writing**: every segment appears as the focus passes, with the width and height
  `PrintSim.plan` predicts for its dose, taken alone. Resist that was just exposed glows for a
  moment: a short spot behind the focus, never a whole long line (at most 0.3 s on screen and at
  most three line widths behind the focus). A line below the threshold is a thin dashed ghost; it
  will not survive. A line above the damage limit of the model is dark with glowing specks.
  Between two exposures the laser is off and the focus jumps.
* **Inside the glass.** A path the job puts below the glass surface hardens nothing. It is drawn
  as faint thin dashes inside the slab, the slab and the fitted region reach down to it, the key
  says "inside the glass: nothing hardens", and the status line says "inside the glass: nothing
  hardens here" while such a path is written and "all inside the glass: nothing hardened" at the
  end of a job that lies wholly there.
* **Stage moves** (`MoveStageX`, `StageGotoX` ...) slide the sample under the beam, which stays
  where it is. What was written before stays in the picture as long as the whole travel is not
  much larger than one field; otherwise the picture stays with the beam, a small map at the
  bottom left shows the whole sample from above (which parts are written, which one is being
  written, and a ring where the beam is), and the Developed view shows the whole sample.
  **`FindInterfaceAt`** is a short event: the focus comes down to the glass at low power and a
  ring marks the surface. A step of the **z-drive** (`AddZDrivePosition` ...) is said in the
  status line with the number the script wrote and the direction in the picture, for example
  "z-drive: 0.5 µm away from the glass (script: 0.5)" ("towards the glass", or "deeper into the
  glass" when the next path lies inside it). The interpreter gives the number as `written` and
  the direction as `away` on the event; an event without them is read from `by`.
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
  away and fades, and throws no shadow on the glass once it is gone. The status line and
  `player.report` say how much stays and what was lost, the player's own volume to two significant
  figures (a third would differ between two dose fields of the same job), and no loose part beside
  "nothing stays". Pressing "Developed" while
  the job is still being written takes the writing to its end first: the button asks for the
  result of the job. Moving the time slider in this view shows what would be left had the job
  stopped there, and the status says so ("had the job stopped at 8.4 ms: 0.39 µm³ would stay").
  While a result is being worked out the status says "working out what hardened…", never the
  sentence of the moment before; for a job of more than 2 000 exposures that takes longer than
  0.4 s it adds how far the work is ("working out what hardened… 40 %"). The picture is not
  drawn again until the result is there.
* **The status line** (bottom left) says what is happening, with the source line, the power and
  the speed. A line of an included file is named as the interpreter and the print report name it,
  by its number in that file and the file's name without folders ("writing · line 28 of
  my-part.gwl · 50 % · 10000 µm/s"); the `"line"` event still gives the line of the main script. Top left: the job clock (with jumps, stage moves and waiting), the time the laser
  is on in total, and how the playback relates to the machine ("shown 6700× slower than real
  time", "shown 14× faster than real time"; the factor follows the Playback control). A key
  appears when the job has lines below the threshold, over-exposed ones or paths inside the
  glass. The time is rounded before its unit is chosen ("laser on 1 ms", never "1000 µs").
  At the end of the job the Writing view says what was written ("written: 5 segments, still in
  the liquid"), and the Dose view counts the exposures that reach the threshold on their own,
  outside the glass: "dose above the threshold: 2 of 5 segments on their own, still in the
  liquid"; "0 of 2 segments, nothing hardens" when the filled dose field agrees; "0 of 12
  segments on their own, but together they reach it in places" when it does not. A job that
  exposes nothing (power 0 is "laser off") says "nothing is exposed in this job: the glass stays
  empty".
* **Large jobs.** The dose field needs cells of less than half the finest line, but the finest
  line counts as at least half of w0 (the 1/e² radius of the focus): a line just above the
  threshold is as thin as one likes, and one such line must not decide that a small job is too
  large. The player takes 400 000 samples where they are enough and up to `maxCells`
  (1.2 million, at most 400 a side) where the lines need it. When that is still too coarse, the
  surface is computed only in a box of a few micrometres: the **detail view**, drawn as a thin
  frame. The box goes where most of the writing lies within one side of it, among the lowest
  lines; the strokes of `WriteText` are left out (a label beside the structure is not what one
  wants to see finely), in an evenly hatched block the box sits in the middle, and of a few
  lines far apart it holds one, never the empty space between them. The key says "detail view:
  framed box", the caption starts with "Detail view: inside the framed box (a × b × c µm) ...",
  and the status says "developed, detail view: ... inside the framed box", or, with a page's
  result, "developed, whole job: ...". Everywhere else the lines stay tubes. (With the 63×
  objective and lines about 0.2 µm wide, a block of about 20 × 20 × 3 µm still fits as a whole;
  a long thin job may be longer.)
  **A hatched fill in a detail view.** A dense fill is the usual large job, and often each of
  its lines is below the threshold alone. The box shows whether they harden together. Lines are
  taken as one fill as the model finds a hatch: level, parallel, written one after the other
  with one power and one speed at one distance of at most 1.5 w0. When the box keeps polymer
  along nine of ten of such lines that cross it (eight or more), every line of that recipe at
  that distance belongs to the fill: outside the Writing view it is drawn solid, at least as
  wide as the hatch distance and as tall as the layer distance, and it stays. This is an
  inference from the box to the rest of the same fill, and the caption says so ("The lines of
  the hatched fill harden together ..."). Only a player without a page reads its box this way: once
  a page has called `setOutcome`, also with `pending: true`, its report says what became of the
  fill (`fills`, see "One result for page and picture").
* **Very large jobs and slow computers.** One picture of tens of thousands of tubes costs a
  computer without a graphics card seconds. The player therefore draws a new picture only when
  something in it changed, and works on the dose field in slices of 40 ms on a timer while the
  picture rests (one chain of timers, 4 ms apart), so that the page answers in between; while a
  film plays, its frames do that work, for as long as a picture takes to draw (12 to 250 ms).
  While Developed waits for its result nothing in the picture moves: the frames of a running
  film are then not drawn, and where the last two pictures took more than a second each no
  picture is drawn at all until the result is there (from 0.3 s a picture it waits a second and
  a half at most). The requests of the stage's own objects (the light, the resist, the labels)
  are taken back for that time (`stage.rest`, `ENGINE.md`).
  What the page cannot be spared is the picture itself: on a computer that draws in software
  one picture of 10 000 tubes takes about half a second, one of 20 000 about a second and one of
  200 000 three to four seconds (measured in headless Chromium without a graphics card, in a
  picture of 594 × 670 to 898 × 520 pixels, on a shared machine), and the page does not answer
  during it. What keeps it that short (see "Speed" under "For builders"): tubes of less than three
  pixels are drawn as prisms, those above 4 000 once for the depth alone before the colours,
  and where pictures are slow the shadow of more than 8 000 tubes and the smooth edges are left
  out. The film moves by the clock: where a picture takes longer than a tenth of a second it
  advances by the time that passed (at most a twelfth of the writing, a sixth of the
  development). When two pictures in a row took more than a second, or 0.4 s with a part of a
  large job in the picture that would take more than two seconds as a whole, the film is cut
  short and the job is shown written, with a line on the picture ("this computer draws too slowly to play this job as a
  film: it is shown written"); from 0.4 s a picture, or after one picture of more than a second
  while the result was worked out, the developer is not animated. The stage
  measures the cost of a picture (`stage.drawMs`) and steps its quality down after one or two
  such pictures (`ENGINE.md`, option `quality`). These counts were chosen on a computer that
  draws in software; they were not tuned on a graphics card.
* **Lines too thin for the field.** A line thinner than two cells would be a row of single
  samples in the surface, or nothing. It is drawn as a tube over the surface in the Dose and
  Developed views, with the cross-section it would have alone, and the caption says so. Alone,
  the player takes such a line to hold when its own size reaches the glass, when it touches
  polymer that stays, or when it shares an end with a thin line that holds; otherwise it washes
  away ("..., 1 thin line washed away"), and the volume is given as "about". With a page's
  result (`setOutcome`) these lines follow that result.

Controls: the Play/Pause button (`button[data-play]` with `data-state`, as everywhere on the
site), a time slider that scrubs (and pauses), three view buttons (`aria-pressed`), optionally the
playback speed ("Playback"; its tooltip and that of the slider say that jumps, stage moves, the
interface finder and waiting are shortened on screen) and the link to the lab. On the picture, at
the top right, three small buttons zoom in, zoom out and reset the view (in a narrow or low
picture they lie in a row; a narrow picture has its scale bar at the top right, and the row
stands 14 px under it, 5 px where the picture is also low and the x/y/z mark needs the room).
A short hint lies on the picture, on a dark plate beside the zoom buttons (a narrow picture has it under the key): "drag to turn ·
wheel or pinch to zoom · double-click to reset"; it goes away when the visitor first takes hold of the picture. While the
picture has the keyboard focus (reached with Tab, or a key pressed in it) it names the keys
instead: "arrow keys turn · + and − zoom · 0 or Home resets · Space plays and pauses". A
low picture (under 260 px) has none (it is not part of the caption, which would push a page's
own result line down). All are reachable with the
keyboard; on the picture the arrow keys
turn the scene, `+`/`-` zoom, `0` resets (the stage's keys) and the space bar plays and pauses.
A visitor who asked for reduced motion gets a paused player showing the developed print. The
player rests while it is scrolled out of view. Without WebGL the stage shows its notice and the
player adds the report of the job in words; nothing is written to the console.

An **error in the script** is shown in place of the picture only when nothing was exposed
before it; a job that stops at a late line is drawn up to there. See "Problems".

### Cut open

`player.cut("y")`, the option `cut`, or the button "Cut open" (control `"cut"`) takes away the half of
the part that faces the visitor and shows the plane between the halves. **Only the picture is cut.** The
job, its report, its numbers and its files stay whole, and the caption says so. Off unless a page asks.

- **Which half goes.** The one towards the visitor. When the picture is turned until the cut would look
  away, the other half is taken away instead, with a hold of some degrees so that it does not jump back and
  forth. A level cut (`"z"`) always takes away what is above it.
- **The colours of the cut face** say how strongly each place was written: the highest net dose it reached,
  as a multiple of the net dose that hardens. One blue from dark (1×) to light, on a logarithmic scale: equal steps of
  colour are equal factors. The key on the picture names both ends and the dose in the middle of the bar, which is the root of the largest
  one ("1× 5.5× 30×"), and the line under the picture says it in words. So the stronger cores in a weaker block stand out, and so do the walls
  between channels that got more light than the rest. Over-exposed places keep their own dark marks.
- **Where the face comes from.** While the slider moves, the face is the layer of the job's dose field at
  that place, between two samples. After the last move (0.2 s) the plane alone is worked out once more on a
  finer grid (a sample for every two pixels: 35 nm or half a cell of the job's field at the first look, down to 20 nm when the
  visitor comes nearer; at most about 300 000 samples, in slices of 24 ms), so that thin walls have clean
  edges. For a job of which only a framed box has a dose field, this plane goes through the whole job. What
  washes away in the developer is left out of the face, as it is of the surface.
- **In the Writing view** every line shows its own cross-section, coloured by its own net dose. The lines
  are not added up there: that is what the Dose and Developed views do.
- **How it is drawn.** Every surface leaves out the pixels beyond the plane, and one flat face lies in it: no
  geometry is rebuilt, so a step of the slider costs about a millisecond of work and one picture. The shadow is that of the cut part. The stage's extra shade in crevices is off while the part is
  cut (stage option `crevices`), because it would change colours that are read against a key.
- **What stays.** `load` keeps the cut and its place for a new run of a job; `load(job, { cut: null })` closes it.
  A place outside the new job is replaced by one the player chooses.
- **Keyboard and screen reader.** The button is a switch (`aria-pressed`) that opens a line with three buttons
  for the direction and a slider with the place in µm as its text; the description of the picture says where it is cut.

## What is simplified

On top of the simplifications of the model itself (`MODEL.md`, section 12):

* **Time on screen.** Writing keeps its proportions on the job clock. Jumps get at most 18 % of
  the screen time, a stage move 0.7 s, the interface finder 1 s, a wait 0.5 s (together at most
  half). The numbers on the clock are the model's. The line "shown N× slower than real time"
  compares the whole job with its time on screen, so it is a mean: the shortened parts run
  faster than it says.
* **The glow** of freshly exposed resist is a mark for the eye, not a result of the model: it
  shows where the focus is and where it has just been.
* **Not to scale:** the brightness of the light cone (as on every stage) and its length, the
  glass, which is cut to a disc just larger than the job (a cover slip is centimetres wide and
  far thicker than drawn), and the drop of resist, which in reality is millimetres across and
  high.
* **The frame of reference.** In x and y the picture is fixed to the beam: the galvo moves the
  focus and the stage moves the sample. In z it is fixed to the sample: the focus is drawn
  rising through the resist, although in the machine the sample moves along z. In
  `PiezoScanMode` the picture still moves the focus over a resting sample; in the machine it is
  the other way round. A dip-in sample is drawn glass-down although it hangs under the glass on
  the machine (see "Which way is up").
* **Tubes** show what each line would be alone. Whether lines merge, and whether a line below the
  threshold hardens because its neighbours help, is decided by the dose field: look at the Dose
  and Developed views. Outside a framed box (the detail view) only the tubes are known: alone,
  the player takes a line below the threshold to wash away there and every other line to stay,
  except the lines of a hatched fill that the box shows to harden together (see "Large jobs");
  with a page's result (`setOutcome`) the lines the page found washed away are not drawn as
  standing there either, and lines of which the page knows nothing are drawn see-through.
* **Inside a framed box**, hardened resist that reaches a side or the top of the box goes on
  outside it, where the field cannot follow: alone, the player counts it as attached. With a
  page's result it keeps only what that result confirms.
* **A page's result with `resolved: false`** rests on the size of each line and on fine boxes, not
  on a dose field of the whole job: the status says so in brackets, and gives the volume with
  "about".
* **Over-exposure** is the teaching rule of `MODEL.md`, section 7. The picture marks such lines,
  and the polymer they hardened; it does not simulate bubbles.
* **Below the glass surface nothing hardens**: a line written at z = 0 shows its upper half only,
  because the lower half of the focus lies in the glass, where there is no resist. A path that
  lies wholly in the glass is shown as faint dashes that mark where the focus went, not as
  material.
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
  glass surface at z = 0, for every objective. Nothing in the scene has a negative scale. The glass
  slab lies below z = 0 (`player.slab`: `{ r, thick }`), the puddle above it. A dip-in objective
  changes only the side the light cone comes from (`stage.laser({ from: "above" })`) and the
  caption.
* The paths inside the glass are a second pass of the same batch (a child of `paths.object`,
  drawn after the glass, as dashes, without writing depth); it exists only when the job has such
  paths. The depth pass of the batch, which draws the shadows, leaves out everything below
  z = 0 and, where the dose surface is drawn, every tube the surface replaces: the surface of
  what stays throws the shadow, so a line that washed away leaves none.
* The zoom buttons call `stage.zoomBy(factor)` (`assets/stage3d.js`): the goal zoom times the
  factor, within the zoom limits of the orbit, gliding like every change of the view.
* The x/y/z mark, the place of the word "glass" and the map of the sample are set after every
  picture (`stage.onDraw`), from the camera of that picture. The mark and the map are hidden
  from screen readers; the description of the canvas says "The glass is at the bottom and z
  points up from it."
* The dose field is created with the job and filled lazily: in the Dose and Developed views up to
  the present moment, and a little in every frame while the writing plays, so that the
  development at the end does not have to wait. When the stage does not draw (the player is out
  of view) a timer does this work, so the promises of `seek` and `setPhase` resolve anyway.
* In the Developed view the surface is drawn from the dose field with the washed cells set to
  zero, not from `develop().kept` directly: the surface then lies where the dose crosses the
  threshold, and is as smooth as in the Dose view.
* A line too thin for the field is flagged per instance (`aTube`, from `P.tube`): the shader
  does not cut such a tube out of the box of the dose surface, in the picture and in the shadow
  pass. When the field holds every tube and none is flagged, the batch is not drawn at all in
  the Dose and Developed views (`paths.show`).
* **Speed.** A tube has 12 sides and 3 rings up to 2 000 segments (168 triangles), 8 and 2 up to
  8 000 (80), 6 and 1 above (36). Above 2 000 there is a second shape in the same geometry, a prism
  with four sides and pointed ends (16 triangles), for tubes that are less than three pixels wide
  where the job comes nearest to the eye: before every pass the draw range is set for the present
  view (`paths._choose`), so that tubes are round again when the visitor zooms in. Above 40 000
  there is only the prism, open at its ends (8 triangles; with its ends when the job has point
  exposures, which have no length). Above 4 000 tubes a first pass writes the depth alone, so that
  the hidden tubes of a block are not shaded. Tubes that are drawn see-through get passes of
  their own there, after everything solid: their depth without the gaps, then the nearest ones
  with the gaps. In one pass every hidden tube behind a gap would be shaded in full (measured: 10 000
  such tubes, 3.5 s for a picture in one pass and 0.4 s in two). Behind a gap one then sees the
  solid lines and the surface, but not the glass.
  Where two pictures in a row took more than 0.3 s, more than 8 000 tubes throw no shadow from
  then on, and a film that is cut short tells the stage to leave the smooth edges out
  (`stage.smooth(false)`, `ENGINE.md`), both until the next job. A batch of more than 3 000 tubes is left out of the mirror image in the glass
  (`object.userData.noMirror`, which `Stage3D` honours for any object of the scene; so is the
  wire frame of the box), and above 8 000 the tubes take no shadows from each other. The
  player measures what a picture costs to draw (the time from one frame to the next that it
  asked for, less its own work): the work on the dose field gets a slice as long as that, from
  12 to 250 ms a frame, so that a result does not wait for twenty slow frames; while the
  writing plays on a computer that draws fast the slice is 5 ms. Where a picture costs more
  than about 100 ms (`PrintLab.player.pace.slow`: no graphics card) there is no mirror image at
  all. The surface of what washes away is built only when the visitor sees the developer carry
  it off, not for a result shown at once.
* `load()` disposes the stage and makes a new one (`Stage3D` fixes the size of the shadow region
  at creation). The canvas element stays.
* One WebGL context per player: a browser allows about 16.
