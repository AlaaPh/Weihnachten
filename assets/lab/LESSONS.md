# The lessons of the print lab

`lab/index.html` shows three tracks. Each has its own numbers and its own progress.

| track | file | lessons (ids) |
| --- | --- | --- |
| Basics | `assets/lab/lessons.js` | `line threshold speed proximity support loop woodpile curves array stitching sweep zdrive` |
| Build waveguides | `assets/lab/waveguide-lessons.js` (loaded first) | `wg-line wg-bend wg-row wg-helix wg-honeycomb wg-channel wg-block wg-select` |
| Build the infiltration base (`base`) | `assets/lab/waveguide-lessons.js` | `wg-stoptip wg-joint wg-cross feet wg-twobase` |

`LabLessons.tracks` holds the tracks, `LabLessons.lessons` all lessons in one list. The fields of a
lesson are described at the top of `lessons.js`. `needs` names the lessons to do first, `machine`
the objective and resist it is made for (the waveguide and base tracks and `zdrive` are dip-in: `63x-dill`, `ip-dip`),
`view` the places of the two cuts, `look` the first viewing angle, `note` a marked remark,
`figure` a drawing (`{ panels: [{ title, svg }], caption }`), `sizes` the table that compares the real
part with the lesson (`[name, real, here, mark, page, unit]`, mark `text`, `figure` or `chosen`).
`physics` may hold paragraphs, divided by an empty line.

## Links

* A lesson: `../../lab/index.html#lesson=wg-block` (from a module page). A bare number, as in
  `#lesson=4`, means a basic lesson.
* An example: `#example=wg-block`. Others of this track: `wg-bend`, `wg-row`, `wg-helix`, `wg-honeycomb`.

## How a waveguide lesson is checked

Never by the text of the script. The job is run and developed in the simulator, and the net dose
field (1 or more is polymer) is cut into sections (`LabLessons.tools`):

| tool | finds |
| --- | --- |
| `straightCore(study)` | length, width, height, gaps: cuts across the longest direction |
| `bend(study)` | arc, radius, and how far the middle of the core leaves the circle |
| `cores(study, axis)` | how many separate cores, where, how large |
| `helix(study)` | radius, turns, pitch and evenness of the way of the middle |
| `hollow(study)` | every channel followed up and down: `open`, `glass`, `closed`, `leak` or `joined`; its radius; pieces and enclosed bubbles of the block |
| `stopTip(study)` | a bar and the ramp at its end: width, height, length, evenness, overhang |
| `joint(study)` | two parts written one after the other: slope of the first end, overlap of the lines, gap in the print |
| `crossing(study)` | the four arms of a cross (ramp, bar, upright, missing), path in the middle, order of the layers |
| `feet(study)` | the room under a block, how many gaps lead out, their width |
| `rooms(study)` | openings of the ring, which channels a liquid from each opening reaches, a hole in the wall |
| `series(study)` | the blocks of a power series: power, frame, label, stays or not |
| `drive(study)` | steps and end of the z-drive, own heights of the points |
| `numbered(channels)`, `markOf(hollow)` | the numbers (along x, then row by row along y) and the corner with a mark: a fin or a missing corner |

The limits in the checks (a core of 0.8 to 1.2 µm, 0.03 µm off the circle, and so on) are choices of
the lessons. Spacing 1.65 µm, channel radius 0.37 µm, helix 0.36 / 72 µm and 468 µm of height are
those of Jörg et al., New J. Phys. 19 (2017), doi 10.1088/1367-2630/aa7c82.

## The two cuts

The waveguide and base lessons, `zdrive` and free play show a level and an upright cut through the developed field. The
channels carry their numbers there. The upright cut stands on the glass; the 3D picture of a dip-in
job hangs from it.

## The base track

The parts of the printed base that leads two liquids to different channels, after A. Bayazeed,
bachelor thesis, TU Kaiserslautern, 2020 (p. 31 to 40), at 1 : 10. The scripts and drawings are new.

* Every real size comes from `assets/lab/base.js` (see `BASE.md`) with its mark: given in the text,
  read from a figure, or chosen by us. The test compares lessons and drawings with that table.
* Success rates always come with the remark that the number of samples is not given.
* Not simulated: the liquids, the wetting, and the shadow that a finished part throws on the focus.
  `wg-joint` says so. It checks the slope, and its drawing shows our own estimate of the shadow:
  straight rays, even light, a cone of 67 degrees to each side (the test computes the shares again).
* The needle does not reach single channels. It is far too big and only brings a drop to the end of a
  tunnel; the base sorts the liquids. `wg-select` closes an end by its number, which is another way.
* `sweep`: the percent of one machine are not those of another, nor those of the simulator.
* `zdrive` uses `InvertZAxis 1` with positive steps, as public sources describe it. `InvertZAxis 0`
  with negative steps passes too.

## Tests

`node tools/lab/test-lab.js` (`--quick` leaves out the check of all pages): every starter fails, every
solution passes, wrong variants fail with a message that names the fault, other right ways pass, the
hints lead to a pass, the numbers in the texts agree with paper and model, and the page does the same.
