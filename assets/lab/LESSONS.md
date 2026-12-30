# The lessons of the print lab

`lab/index.html` shows three tracks. Each has its own numbers and its own progress.

| track | file | lessons (ids) |
| --- | --- | --- |
| Basics | `assets/lab/lessons.js` | `line threshold speed proximity support loop woodpile curves array stitching sweep zdrive` |
| Build waveguides | `assets/lab/waveguide-lessons.js` (loaded first) | `wg-line wg-bend wg-channel wg-row wg-honeycomb wg-helix wg-block wg-select wg-twopower` |
| Build the infiltration base (`base`) | `assets/lab/waveguide-lessons.js` | `wg-stoptip wg-joint wg-cross feet wg-twobase` |

`LabLessons.tracks` holds the tracks, `LabLessons.lessons` all lessons in one list. The fields of a
lesson are described at the top of `lessons.js`. `needs` names the lessons to do first, `machine`
the objective and resist it is made for (all 26 lessons are dip-in jobs: `63x-dill`, `ip-dip`),
`view` the places of the two cuts, `look` the first viewing angle, `cut` `{ axis, at }` a place where the
3D picture opens cut open (`wg-helix`, `wg-block`, `wg-twopower`, `wg-twobase`: what they teach lies
inside), `note` a marked remark,
`figure` a drawing (`{ panels: [{ title, svg }], caption }`), `sizes` the table that compares the real
part with the lesson (`[name, real, here, mark, page, unit]`, mark `text`, `figure` or `chosen`).
`physics` may hold paragraphs, divided by an empty line.

## One idea each

Every lesson starts from a job that runs and shows its problem. The building track follows what the group
in Kaiserslautern prints. The key idea comes third: write everything except the core.

| lesson | one idea | the real thing behind it |
| --- | --- | --- |
| `woodpile` | every second pair of layers stands half a rod distance aside | the woodpile crystal: Deubel, von Freymann et al., Nature Materials 3, 444 (2004); J. Hering, doctoral thesis, 2020 |
| `curves` | a sine sets the height of round rings | the radial sine surface for the calibration of microscopes: Eifler, Hering et al., Optics Express 26, 16609 (2018); here 1 : 2.5 |
| `wg-bend` | an upright quarter circle: x and z change along the line | the coupler of Landowski et al., APL Photonics 2 (2017), doi 10.1063/1.4994806, at its real size |
| `wg-channel` | write everything except the core | the inverse of every hollow waveguide array of the group |
| `wg-row` | the distances of the channels are the design: short, long, short | the SSH chain of Fedorova, Jörg et al., Light Sci. Appl. 8 (2019), doi 10.1038/s41377-019-0172-8 |
| `wg-honeycomb` | a lattice is three numbers | the honeycomb of Jörg et al., New J. Phys. 19 (2017), doi 10.1088/1367-2630/aa7c82 |
| `wg-helix` | all holes move a little from layer to layer | the helices of the same paper: a short piece of one leans, it is no spiral |
| `wg-block` | the grid is written first, and lets the liquid out to all sides | the grid of crossed bars of the same paper |
| `wg-select` | a number and a mark name one channel, and it is left out | the blocks with a missing channel at the edge (same paper; C. Jörg, doctoral thesis, 2019) |
| `wg-twopower` | every place once, with the power it needs | cores and block in one resist: Schulz et al., Optics Express 30, 9869 (2022), doi 10.1364/OE.447921 |
| `feet` | a room needs a way in and a way out | the ring with two openings of the infiltration base, 1 : 10 |

The ids are older than some of the lessons, and they stay: links, other pages and the saved progress of a
learner use them. So `feet` is a ring with two openings, and `curves` holds the sine surface.

## Links

* A lesson: `../../lab/index.html#lesson=wg-block` (from a module page). A bare number, as in
  `#lesson=4`, means a basic lesson.
* An example: `#example=dose-series`. The lessons bring four of them, `LabLessons.examples`: `dose-series`,
  `merge`, `block` and `dots`, small pieces for practice. The structures of the group are in
  `assets/lab/group.js` (`DLWGroup`), and the page offers both.

## How a waveguide lesson is checked

Never by the text of the script. The job is run and developed in the simulator, and the net dose
field (1 or more is polymer) is cut into sections (`LabLessons.tools`):

| tool | finds |
| --- | --- |
| `straightCore(study)` | length, width, height, gaps: cuts across the longest direction |
| `bend(study)` | the upright coupler, seen from the side: does its foot stand on the glass, the radius of its quarter circle, how far the middle of the core leaves it, and the way down behind it |
| `cores(study, axis)` | how many separate cores, where, how large |
| `hollow(study, opts)` | every channel followed up and down: `open`, `glass`, `closed`, `leak` or `joined`, and below also `tight` (a way out that is too narrow or too low, with the measured `room`); its radius; the middle of the hole at every height (`way`); pieces and enclosed bubbles of the block. `null` when the print is too large for the search (see "The channel search") |
| `lean(hollow)` | from these ways: how far the channels go to the side per µm of height, how much this direction turns, and how far one channel leaves the way of the others |
| `outerWall(hollow)` | the thinnest wall between a channel and the outside of the block, over all heights, and whether it lies along x or y |
| `waysOut(study, hollow)` | the sides (+x, -x, +y, -y) to which a liquid can leave from under a block |
| `barsUnder(study, hollow)` | does a bar run through under the block along x, and one along y? Posts that stand alone are no bars |
| `strongCores(study)` | places with clearly more net dose than the block around them: number, radius, distance, how many times the dose, and the path written in the cores and around them |
| `stopTip(study)` | a bar and the ramp at its end: width, height, length (`long`: a ramp longer than half the bar is measured over the whole bar), evenness, overhang |
| `joint(study)` | two parts written one after the other: slope of the first end, overlap of the lines, gap in the print |
| `crossing(study)` | the four arms of a cross (ramp, bar, upright, missing), pieces that lie beside the bar without touching it (`apart`), path in the middle, order of the layers |
| `rooms(study)` | openings of the ring, which channels a liquid from each opening reaches (`from`: by a way of 0.3 µm; `seep`: by any way, a slit too), a hole in the wall |
| `series(study)` | the blocks of a power series: power, frame, label, and what is left of each: `solid` (a closed solid), `stands` (anything of it stays joined to the glass, loose lines of a grating too); `stays` is the old name of `solid` |
| `drive(study)` | steps and end of the z-drive, own heights of the points |
| `numbered(channels)`, `markOf(hollow)` | the numbers (along x, then row by row along y) and the corner with a mark: a fin or a missing corner |
| `missingOf(channels)` | which of the six places of the honeycomb of `wg-select` have no channel, by number, and where they are |

The limits in the checks (a core of 0.8 to 1.2 µm, 0.03 µm off the circle, and so on) are choices of
the lessons. A line that prints a measured number prints the limits it is judged by as well.

The numbers of real samples are those of the papers. Jörg et al. (2017) give two sets: spacing 1.65 µm,
channel radius 0.37 µm, helix 0.36 / 72 µm (`wg-honeycomb`, `wg-block`, `wg-select`), and spacing 1.4 µm,
radius 0.49 µm, helix 0.89 / 85 µm (`wg-helix`, because these channels lean twice as much); both are about
468 µm high. Fedorova et al. (2019): radius 0.52 µm, 1.42 and 1.69 µm apart (`wg-row`). Landowski et al.
(2017): radius 5 µm, core about 1 µm × 1 µm, way down 20 µm (`wg-bend`). Schulz et al. (2022): cores of 1.3 µm
radius, 4 µm apart, 75 % and 32 % where 100 % is 55 mW and 30 % the threshold (`wg-twopower`). The heights, the
number of channels, the bars of the grid and the line distances are chosen for the simulator, and so are all its
percents: 45 % for a closed block is a number of this model, not of the machine.

A check cannot be passed by the thing that a lesson replaced. Solid cores that stand free in the liquid are
named as what they are ("write the block around them"), a bend that lies flat on the glass is no coupler, a
stack of crossed rods is no woodpile, one shut end is no missing channel, single posts are no grid of bars, and
cores written on top of a finished block show in the dose. The test tries each of them.

A line that fails names the cause it can see. `curves`: one long spiral in place of rings is not cured by more
points, so the line says "close every ring, or write one last ring around it". `wg-helix`: a cosine without
`- $turn` carries all channels to one side of the block, and the line of the solid block says so.

A check line may carry `pending: true`: it cannot be judged yet (the lines of a core do not join, so nothing
is said about its middle; the channels do not lean as far as they should, so their turning is not asked; nothing lies under the block, so the order of writing is not asked; there are no two
parts, so no joint; the channel of `wg-channel` is closed at the top, so the liquid in it says nothing
about the walls). Such a line is never passed. `lesson.check()` hands the mark on; showing it as
waiting and not as failed is the matter of `LabLessons.grade` and of the page.

## The checklist and the print report

`LabLessons.grade` turns the lines of a check into the list on the page. The list says no more than the
print report beside it; both come from one call of `PrintSim.inspect` (`LabLessons.report(study)`). What
became of a line, of a fill and of the whole job is read from the facts of the report's first item (its
verdict), never worked out a second time: `facts.verdict`, `facts.fates` (for every line segment: 1 it
stays, 0 it is not there after development, 2 not known) and `facts.fills`.

* **Nothing there, nothing passed.** A job of which the report says that nothing hardens or nothing stays
  never passes, whatever a lesson asks for. The message of `grade` quotes the report, and where every
  line of the list would be ticked, one more line says that something of the print has to stay. `grade.nothing`
  is the title of that report; the page writes "Not yet: the print report says ..." from it, never "Nearly".
* **`says`.** A check line that says something about what is left of the print carries `says: "stays"`
  or `says: "hardens"`. "Stays" is ticked only when the verdict of the report lets everything stay that
  hardened, and neither is ticked when the report says that nothing is left or that the lines are centred
  in the glass (a dip-in job without its `InvertZAxis 1`). The dose test of `array` may have fields that
  never harden; what hardens there has to stay. Otherwise the line quotes the report. When the report
  cannot tell (a weak fill whose threads are thinner than the samples), the line reads "not judged", with
  the report's words. The list gives a number of loose parts only where the report counts them.
* **Too coarse.** Where the dose field cannot follow the single lines of a job (`study.fine === false`)
  no line is ticked: the first one says "not judged" with the reason, the others wait, and `grade`
  returns `judged: false, reason: "coarse"`. Three lessons do without that field and are judged at any
  size (`coarse: true`): `array` and `stitching` read the lines of the job, and `sweep` takes "solid"
  from the fine boxes of the print report. The distance of the samples in the first line is the one the
  report gives. In `sweep` a block whose filling the report did not look at is not judged; nor is, on a
  field that is too coarse, a block that the report does not count as a fill.
* **Too large.** A job that stops at a limit of the simulator, or that costs more than the page's budget
  for the dose field, is shown in part and not judged (`reason: "large"`). The first line says how many
  lines the job has and how many a lesson judges. When the same place is written over and over, that
  number depends on how close the lines lie: `study.cut.most` estimates it for lines like those of the
  job. A loop that does not end has no such number; the line says where the simulator stopped.
* **Solid** in `sweep` is a block whose filling the report calls closed (its item "The fills of this job":
  at least 97 of 100 samples of a fine box that spans a whole layer distance) and whose lines stay by the
  report's fates. A closed block that floats is named as one that washes away. A level cut at one height
  can look closed a little earlier; the list then names the block and says why it does not count.
* **No number, then words.** A line prints a measured size only when there is one. Where nothing hardens,
  or what hardens is too flat or too high to be measured, the first line says so; `grade` leaves out a
  remark that still holds a number that could not be worked out.
* **The order of writing** is a reason of its own. A block written before its grid stands in the model, which
  has no drift, and the report says so; `wg-block` leaves its line open and names the order.

What the simulator does not show, a check may still ask for, and then its line says so: `wg-block`
wants the grid written before the block, because a block begun before its grid would be written into
liquid. Lesson 5 (`support`) asks the same of its bar: "What carries is written before what is
carried". For that the job is developed once more as it stood when the bar had just been written; one
post that stands already is enough.

A number that is printed is the number that is judged: the widths of lesson 3 in whole nanometres, the
length of a ramp (`wg-stoptip`, `wg-cross`) with one decimal. Where a limit has a small tolerance for
the samples (a way out counts from 0.27 µm, the text asks for 0.3), a value in between is
printed with two decimals, so that an open line never shows the limit it asks for.

## The channel search

* **Budget.** `hollow()` takes a cut of the whole box of the print every 0.1 µm of height, with a
  sample every 0.04 µm. `tools.hollowCost(study)` counts these samples before any is taken; above
  `tools.hollowBudget` (8 million) the search is not done, `hollow()` and `rooms()` return `null`, and
  the checks say that the print is too large for the channel search of the page. Below the budget the
  step stays 0.04 µm. Measured (`node tools/lab/test-hollow.js` prints the numbers): the solutions
  need 0.3 million (`wg-channel`) to 3.7 million samples (`wg-twobase`), which took about 0.1 to
  0.25 s in node on the test machine; a job just below the budget took about half a second.
  `opts.budget` sets another limit for one call.
* **A way out for a liquid** is at least 0.3 µm wide and high (`tools.room`): a ball of that size has
  to pass. The same number holds in `hollow()` (the lower ends of the channels of a lifted block), in
  `waysOut()` (the ways between the bars of the grid) and in `rooms()` (the openings of the ring and the
  ways from them to the channels). The checks print what they measured ("only about 0.1 µm wide or high"). The
  0.3 µm are a choice of the lessons: no source gives the smallest way a liquid still takes, and the
  simulator knows no liquids.

## Finished sizes

The simulator does not shrink a print, so the lessons with channels write the sizes of the sample after development. The group
wrote larger ones (about 90 % is left sideways and 85 % in height, and the channels were 1.2 µm wide in the file: C. Jörg,
doctoral thesis, 2019, p. 40). The field `finished` of `wg-channel` to `wg-select` holds this in three sentences, and `export.js`
writes it into the head of every print file and dose test.

## The scripts

* Every script of the two building tracks begins with the same header: two comment lines that say
  that power and speed are simulator values, then `InvertZAxis 1` (dip-in: z counts away from the
  glass), the modes, `FindInterfaceAt 0` (the glass is found, its surface is z = 0), power and speed,
  each with a comment. Negative z is in the glass, and `wg-line` says so when lines are written there.
  The scripts of the basics carry the same commands in their header (`HEAD` in `lessons.js`).
* No line is longer than 40 characters and no comment behind a command longer than 20: the editor
  shows about 41 columns and does not wrap. Longer explanations stand on comment lines of their own,
  above the line they explain. The test measures every starter, solution and example.
* Up and down: the texts speak as the pictures are drawn, glass-down. Below means at the glass,
  up and above mean away from it, which is also the way z counts. That on the machine a dip-in print
  hangs under the glass, with the objective below it, is said once, in `wg-line`. "Up" and "down" are
  not used for directions in the plane; those are +y and -y.

## The two cuts

The waveguide and base lessons, `sweep`, `zdrive` and free play show a level and an upright cut through the developed
field, on the card "Two cuts through the print" (the texts of the lessons call it by that title). The
channels carry their numbers there in free play and in the lessons that `lab.js` lists for it
(`NUMBERED`: `wg-channel`, `wg-row`, `wg-honeycomb`, `wg-helix`, `wg-block`, `feet` and `wg-twobase`; not `wg-select`, where a missing
channel would shift the numbers of the finder). The upright cut stands on the glass, and so does the 3D picture:
every job is drawn glass-down, a dip-in job too. `view` gives the places of the cuts (`z`, `axis`,
`at`); in `feet` the upright cut stands across x = 0, where it runs through both openings. In the building
tracks the level cut of `view` meets polymer of the starter and of the solution (`wg-line`: 0.2 µm,
because the one layer of its starter is lower than 0.4 µm); the test looks.

## Two dose fields

Every lesson is studied on the common dose field of the page, the one the picture has too.
`OLD_FIELD` in `lessons.js` can pin a lesson to the coarser field of before (300 000 samples, at most
160 a side); the list is empty. `wg-cross` and `wg-stoptip` stood in it until their texts, solutions and
checks were tuned to hold on both fields, and the test still tries every one of their scripts on the
field the lesson does not have:

* `wg-cross`: the arms begin at y = 1 and -1, 0.1 µm beside the last line of the bar. From 1.1 the
  common field shows a slit between arm and bar (the end of a line gets less dose than its middle).
  The cross of the next step ($h = 3) is followed and judged on the common field; the field of
  before is too coarse for it, and there it is not judged.
* `wg-stoptip`: the ramp of the solution reads 3.5 µm on the common field and 3.6 µm on the field of
  before. With `$ramp = 1` the length (0.9 µm) is open on both. The line "falls evenly" is ticked
  on the common field and open on the field of before, which reads the steep end as a tip 0.8 µm
  high; the next step therefore speaks of the length alone.

The upright coupler of `wg-bend` is 25 µm long, so its samples lie 0.07 µm apart on the common field; the field of
before is too coarse for its lines, and says so. The numbers of its next step (about 0.09, 0.04 and 0.02 µm for
4, 6 and 8 pieces) also hold with 300 000 samples. `woodpile`, `feet`, `wg-twobase` and `wg-twopower` need more
than 300 000 samples as well.

## The base track

The parts of the printed base that leads two liquids to different channels, after A. Bayazeed,
bachelor thesis, TU Kaiserslautern, 2020 (p. 31 to 40), at 1 : 10. The scripts and drawings are new.

* Every real size comes from `assets/lab/base.js` (see `BASE.md`) with its mark: given in the text,
  read from a figure, or chosen by us. The test compares lessons and drawings with that table.
* `feet` and `wg-twobase` are one base in two steps: the solution of `feet`, the ring with two opposite openings,
  is the starter of `wg-twobase`, which adds the wall that keeps two liquids apart. The openings are 2.5 µm wide in the goal, in the
  table, in the hint ($open = 1.25 on each side) and in the list, which measures them as the chord at the outside of the ring.
* Success rates always come with the remark that the number of samples is not given.
* Not simulated: the liquids, the wetting, and the shadow that a finished part throws on the focus.
  `wg-joint` says so. It checks the slope, and its drawing shows our own estimate of the shadow:
  straight rays, even light, a cone of 67 degrees to each side (the test computes the shares again).
* `wg-joint`: `base.js` reads 13 to 19 µm from Fig. 19 as the length by which bar and flank are
  written into each other (`jointOverlap`, mark: figure). The lesson takes 1.3 µm at 1 : 10, and its
  table shows 13 beside 1.3. The check accepts 0.1 to 2 µm, so 1.3 and 1.9 µm pass, and it names the
  real range when the overlap is larger.
* `wg-stoptip`: the length of the ramp is judged in one line (2.8 to 5 µm on the print for the 4 µm
  asked for, as the list prints it, with one decimal) and its shape in the next. On the print a ramp
  is a little shorter than `$ramp`, because the layers lie at z = 0.1 to 1.9.
* The needle does not reach single channels. It is far too big and only brings a drop to the end of a
  tunnel; the base sorts the liquids. `wg-select` leaves a channel out by its number, as the group did in real
  samples; it does not shut one end of a channel, because nobody could see that from above.
* `sweep`: the percent of one machine are not those of another, nor those of the simulator.
* `zdrive` uses `InvertZAxis 1` with positive steps, as public sources describe it. `InvertZAxis 0`
  with negative steps passes too.

## The card "Print it for real"

It stands under the print report, in lessons and in free play, and makes GWL files for a machine (`export.js`, read `EXPORT.md`).
For the lessons this matters:

* No lesson was changed for it. The lessons teach with `FindInterfaceAt 0`, so their first line lies on the glass and not in it. Public
  jobs start about 0.5 µm inside. The check "The part starts on the glass, not in it" says so in every such lesson, and its advice was
  tried on the solutions: with it something still stands. For a job of one layer it is one more layer below, not a larger
  `FindInterfaceAt`, which would sink the only layer into the glass.
* A solution that leaves nothing on the glass gives no print file in a lesson, only a dose test. In free play without the visitor's
  own numbers that is a question, not a stop.
* Lessons keep the teaching values. The calibration box exists only in free play: step 2 of the card takes the job there.
* The waveguide and base lessons are small models. `wg-stoptip`, `wg-joint`, `wg-cross`, `feet` and `wg-twobase` show the real sizes on the card;
  the others say in one sentence that the part is not the finished part of a device.
* A power ladder or a dose test opened in the lab is a test: weak steps wash away and strong ones burn. The line above the editor says so,
  because the report below it is full of warnings then.
* The box below a button speaks of a file that the visitor has on disk by then. When the z setting, the objective or the resist changes afterwards, it
  says for what the file was made and asks to save it again.
* "Save my script" saves the text of the editor as it stands: the answer about `InvertZAxis` and a pasted header go only into the files of the card, and
  the page says so when they differ from the script. All scripts of the lessons say `InvertZAxis 1`.
* When a visitor changes that line to 0, x and z of the job turn together. The report, the cuts, the dose along a cut and the table then give the x of the job, and the axes in the
  picture are named -x and -z.

## Tests

`node tools/lab/test-lab.js` (`--quick` leaves out the check of all pages): every starter fails, every
solution passes, wrong variants fail with a message that names the fault, other right ways pass, the
hints lead to a pass, the numbers in the texts agree with paper and model, and the page does the same.
For the two building tracks it also holds the line lengths of the scripts, the header, the words for
up and down, the limits in the check lines, the lines that wait, and the budget of the channel search;
and it tries `wg-cross` and `wg-stoptip` on both dose fields (see "Two dose fields").

`node tools/lab/test-hollow.js` (section 7): the budget of the channel search with the measured
numbers of samples, and what counts as a way out, in `hollow()`, `waysOut()` and `rooms()`.
