# The lessons of the print lab

`lab/index.html` shows two tracks. Each has its own numbers and its own progress.

| track | file | lessons (ids) |
| --- | --- | --- |
| Basics | `assets/lab/lessons.js` | `line threshold speed proximity support loop woodpile curves array stitching` |
| Build waveguides | `assets/lab/waveguide-lessons.js` (loaded first) | `wg-line wg-bend wg-row wg-helix wg-honeycomb wg-channel wg-block wg-select` |

`LabLessons.tracks` holds the tracks, `LabLessons.lessons` all lessons in one list. The fields of a
lesson are described at the top of `lessons.js`. `needs` names the lessons to do first, `machine`
the objective and resist it is made for (the waveguide track is dip-in: `63x-dill`, `ip-dip`),
`view` the places of the two cuts, `look` the first viewing angle, `note` a marked remark.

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
| `numbered(channels)`, `markOf(hollow)` | the numbers (along x, then row by row along y) and the corner with a mark: a fin or a missing corner |

The limits in the checks (a core of 0.8 to 1.2 µm, 0.03 µm off the circle, and so on) are choices of
the lessons. Spacing 1.65 µm, channel radius 0.37 µm, helix 0.36 / 72 µm and 468 µm of height are
those of Jörg et al., New J. Phys. 19 (2017), doi 10.1088/1367-2630/aa7c82.

## The two cuts

Waveguide lessons and free play show a level and an upright cut through the developed field. The
channels carry their numbers there. The upright cut stands on the glass; the 3D picture of a dip-in
job hangs from it.

## Selective infiltration

It is only announced, in `note` of `wg-select`. The details follow from a source that is still to
come. Do not add anything about the needle before that.

## Tests

`node tools/lab/test-lab.js` (`--quick` leaves out the check of all pages): every starter fails, every
solution passes, wrong variants fail with a message that names the fault, other right ways pass, the
hints lead to a pass, the numbers in the texts agree with paper and model, and the page does the same.
