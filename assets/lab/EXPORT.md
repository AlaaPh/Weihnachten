# EXPORT: GWL files for a real machine

`assets/lab/export.js` makes files from a job of the print lab that a Nanoscribe machine should be able to read.
`window.GWLExport` in the page, a module in node, no DOM, nothing is uploaded. Tests: `node tools/lab/test-export.js`.

**Nobody has printed one of these files yet.** They were made from public descriptions and checked against the lab's own
interpreter and against a second reader in the tests. That says that a file means what the job means, *if* the public
descriptions are right. It does not say what a machine does. Every file says so in its first lines, and no text of the lab may
say more. The way of a first file is: DeScribe (F5, the 3D preview), then the person in charge of the machine, then a print
with a person beside it.

## 1. The four files

| function | file | what it is |
|---|---|---|
| `script` | `name.gwl`, or `name.zip` with included files | exactly the text of the editor. Only signs that are not plain ASCII become plain ones (µ: u, ×: x, a long dash: -). It can always be saved, also with errors. |
| `print` | `name_dip-in_job.gwl` | the job as a header and then only plain points. |
| `series` | `name_dip-in_dose_test_job.gwl` | the same part n times (7), each at another power, with bars to count. |
| `ladder` | `power_ladder_63x_ip-dip_dip-in_job.gwl` | single lines at rising power, for the two numbers of the calibration box. It needs no job. |

Every name says `dip-in` or `oil`, because the two need opposite z settings and a load window shows only names. With the InvertZAxis
value that does not fit the objective `_z0` (or `_z1`) follows it, and with a pasted header (section 2) `_own`, so that the file made without it is not taken by
mistake. A ladder with powers of its own has them in the name (`_20-30`). The ending `_job.gwl` is
the one that manuals tell users to load. Every file is one file: nothing is included.

**The print file is made from what the interpreter did, not from the text.** Loops, variables, includes, offsets, `PowerScaling`,
`LineNumber` and `WriteText` are worked out before, so the file does not lean on a rule of the language that only one source
confirms. It keeps: the order, every point, power and speed, `FindInterfaceAt`, stage moves, z-drive steps, `Wait`, `Pause`,
`PiezoSettlingTime`, `GalvoAcceleration`, `StageVelocity`. It leaves out: lines at power 0, strokes that go nowhere, messages,
commands that the lab does not use (the check "Lines that the lab does not use" names them), and stage or z-drive moves after the
last line.

What it adds to the job, each with a remark in the file: `FindInterfaceAt` when the job has none before its first line; a z-drive
step back by what was stepped, before the glass is looked for again. A z-drive step before the first
`FindInterfaceAt` is left out, because the search for the glass ends it (a remark says so).

Each file also names the checks that were open when it was made ("The checks of the lab still ask about: ..."), and says that the
button "Invert Z-Axis" of NanoWrite has to match its first line.

## 2. The form

Plain ASCII, CR LF, one statement a line, at most 100 characters, a decimal point, at most three decimals (a nanometre), names as in
`data/gwl.json`. The header is always complete, because a job before may have left other values, and what a machine starts with is not public:

    InvertZAxis 1
    GalvoScanMode            (PiezoScanMode for a job that is written so)
    ContinuousMode
    PiezoSettlingTime 10     (the value of the job, if it has one; 100 in PiezoScanMode)
    GalvoAcceleration 1      (or the value of the job)
    StageVelocity 200        (or the value of the job)
    XOffset 0
    YOffset 0
    ZOffset 0
    PowerScaling 1.0
    PowerValuesOff
    LineNumber 1
    LaserPower ..
    ScanSpeed ..

This is the header that DeScribe 2.7 writes, plus `PowerValuesOff` and `LineNumber 1`. Every command used has evidence A in the lab's
language table, but two: `LineNumber` (its meaning is written in one source) stands there to end what a job before may have set;
`ExposureTime` (one source) is needed for `PulsedMode`. Both have a remark. The files never write `InterfaceMin`,
`InterfaceMax`, `ResetInterface`, `Recalibrate`, `ChooseObjective`, `ManualControl` or `ReloadIni`: staff may have set these on purpose, and one group warns
of damage to the objective from copied interface limits.

Power and speed are commands, written when they change. The fourth column stands only on lines whose power changes on the way,
between `PowerValuesOn` and `PowerValuesOff`. That the power runs evenly from point to point is said by one author only.

### The header of the visitor's own job

A machine PC may not know a line of our header, or a group may have settings of its own. So the card takes the top of a job that printed well on that machine
(`GWLExport.header(text)`, then `opts.header`), and the ladder, the dose test and the print file begin with it in place of our header.

* **Taken**: only the settings in the table `TAKE` of `export.js`, 50 commands of `data/gwl.json` (the scan and exposure modes, `ConnectPoints`, `PerfectShape`, settling times,
  accelerations, `StageVelocity`, offsets, `PowerScaling`, `LineNumber`, `PowerValues`, `InvertZAxis`, the accuracy of the interface finder, debug and time stamp lines). They keep
  their order and their values; variables and sums are worked out. The last value before the first point counts.
* **Left out**: remarks, points, moves, `FindInterfaceAt`, power and speed (the job in the lab has its own), interface limits, tilt and power profiles (they belong to one sample or one PC, or the
  lab cannot check them), unknown commands, and what stands in loops and conditions. A setting that one of these changes is not taken either, because the lab does not know which
  value holds. The card names what was left out. The file names the known commands among it and only counts the words that the lab does not know, because a line
  without its % may hold a name. `SamplePosition` gets a sentence of its own: the file does not drive to another sample.
* **`include` in the paste**: the lab does not have that file. A variable set before it is unsure after it, and two different values of `InvertZAxis` around it count as none:
  then the question about the z setting stays open.
* **Changed**, with a remark, because the file would mean another part or another dose: `PowerScaling 1.0`, `LineNumber 1`, every offset 0, `DefocusFactor 1`, and the scan and exposure mode of the job.
  In `PiezoScanMode` also `ConnectPointsOn` in place of `ConnectPointsOff`: a line stands in the file as its two ends, and with `Off` the piezo would go only to these.
* **Taken, but not worked out by the lab**: in `PiezoScanMode` `PointDistance`, `UpdateRate`, `SettlingTime`, `LineStartMode`, the accelerations and `PerfectShape` set how the piezo
  goes along a line and how much light its ends get. The proof cannot see that, so the check `header-piezo` and a remark name them.
* **Added** when the paste lacks it: `InvertZAxis`, the scan mode, `ContinuousMode`, `XOffset`, `YOffset`, `ZOffset`, `PowerScaling`; power and speed. `PiezoSettlingTime`, `GalvoAcceleration`,
  `StageVelocity`, `PowerValuesOff` and `LineNumber` are **not** added: that machine may not know them. A remark names them, because what a job before has set may still hold. The values
  of these that the job in the lab sets are not written either; the pasted header counts, and a remark says so. `PowerValuesOn` and `PowerValuesOff` still stand around a line
  whose power changes on the way: the file needs them, and the remark says that. `DefocusFactor` and the offsets of piezo and galvo are not reset, and a remark says that too.
* `InvertZAxis` in the paste answers the question about the z setting. Dip-in (1) with an oil objective is refused. A 0 with a dip-in objective is taken, but 0 is what the
  public guides use for oil: the card, the check `z-setting` and a remark ask first whether that job printed with oil. For an oil machine such a file would be wrong.
* With `PowerValuesOn` in the paste every point has four numbers, the fourth is the power, and `LaserPower` is written too.
* The text goes, only the clean lines are kept, in this browser (`state.real` of `lab.js`). No link holds them: "Copy link" of a made file that begins with them is refused.

With our own header the file says it in one sentence: "Does NanoWrite not know a line of the header? Paste the top of a job that printed well on this machine into the card of the lab, and make the file again."

## 3. The z setting

`InvertZAxis` 1 is for dip-in, 0 for oil immersion (several public guides). It turns **x and z together**: half a turn about y, never a
mirror image. NanoWrite also has a button for it, so a file that does not say it takes what is set. Every file says it first.

What is taken when nobody is asked: the value of the job; without one, 1 for dip-in. With oil the page always takes 0. An `InvertZAxis` in a pasted header (section 2) counts before both.

A job that never says `InvertZAxis` follows the picture of the page, with both values: x is where it is drawn, and on dip-in a larger z
leads into the glass, because the interpreter reads such a job as `InvertZAxis 0`. A machine whose button stands on 1 would print the
script itself the other way up. So the check `no-invert` and a remark say which way z goes and ask for the line; for a job that the
page reads as oil they say that the files are wrong for a dip-in machine.

With the value that does not fit the objective (0 on dip-in) the numbers of the file change, the part does not:

| | fits the objective | the other value |
|---|---|---|
| x | x | -x |
| y | y | y |
| z | a + height | K - height |
| `FindInterfaceAt` | a (the value of the job) | K |
| `MoveStageX d` | d | -d |
| `MoveStageY d` | d | d |
| `AddZDrivePosition d` | d | -d |
| x in `PiezoScanMode` | x | 300 - x |

**No z of a made file lies outside 0 to 300**, for either value: z is a place of the piezo, and that is its range. The proof refuses a file that
does (section 7).

* `K` is the smallest value, in steps of 0.5, that keeps every z at or above 0: the height of the part without what the z-drive does.
* `a` is the value of the job. It goes up (in steps of 0.1) only when a point would lie below 0.
* A job that is itself written for the other value keeps its `FindInterfaceAt`, its z and its z-drive steps when all its z lie between 0 and 300. Otherwise all its z
  move by the same amount, with a remark and the check `own-z`.

**`FindInterfaceAt K` costs working distance.** `GalvoScanMode` puts the piezo to 0, and `FindInterfaceAt K` starts the search from piezo z = K. With this
value a larger z brings the sample towards a dip-in lens, so the glass comes K µm nearer to it before the finder looks. Up to 10 µm the lab says nothing, up to 50 it
asks, above 50 it makes no file. Both limits are our own rule: the largest value that we can quote from a public job is 20.3 (`data/gwl.json`). The working distance is 360 µm (63x) or 380 µm (25x). A taller part needs z-drive steps
(`AddZDrivePosition`), and the lab writes them only when the job has them: where to cut a part is a choice for its writer. The script can always be saved, but it is saved
as it stands: neither the answer about `InvertZAxis` nor the pasted header is in it, and the page says so when they differ.
On oil, by the same geometry, a larger number takes the glass away from the lens, so there the check is a question at most.

What rests on what:

* x and z together: two public programs that talk to the machine or describe its commands.
* 300 - x for the piezo: one of them.
* `MoveStageX +d` takes the writing to larger x with `InvertZAxis 1`: read from two independent sets of files.
* `MoveStageX` with the other sign for the other value: **one hint in one program, and its author doubts it.** A wrong sign would put parts
  that must meet at the wrong side. The check and the remark say "check on your machine".
* The drive with the other sign, and z = K - height: geometry. No public dip-in job with `InvertZAxis 0` was found.
* That `FindInterfaceAt K` moves the piezo before the finder looks: read together from two public statements, not seen on a machine.

The interpreter of the lab (`gwl.js`) turns such a job in the same way, x and z together, so the picture of the job and that of its file show one and the same part.

## 4. Dose test

Seven copies (`opts.copies`), or the list `opts.powers`. A power of the list is that of the *main power* of the job, the one that writes the
longest way (the letters of `WriteText` do not count; with `PowerValuesOn` each piece of a line counts for the greater power of its two ends,
and the way with the laser off for nothing); all other powers of the job go up and down by the same factor. So with several powers the
best copy gives a factor, not a power: the page and the file say by what to divide. Without a list: from 0.7 to 1.3 times the power of the job, and never
above 100 %. **With the visitor's own two numbers the powers run from the first to the second**, at the speed of the job: the first
is worked out for that speed by the model, the second is taken as typed. Powers typed by hand are kept, and a check names the copies outside. A copy in which some line would pass 100 % is left out, and the file names it. The order is from low to high, so that bubbles
at the top end do not spoil the copies before.

A copy: move the stage, `FindInterfaceAt`, the bars, the part. The bars are n short walls, five in a row, below the part (towards smaller y). They
say which copy it is, because the camera view may be turned. When there is no room for them in the field of the objective, when the
part starts with a stage move, or when they would lie less than 20 µm (25x: 40) from a place where the glass is looked for, they get a
place of the stage of their own that is clear of all these places. The copies stand 20 µm apart (63x) or 40 µm (25x), or as far as
the part is high when that is more; the part, its bars and every place where the glass is looked for count as the size of a copy. More than ten copies
make a second row (`MoveStageY`).

The bars: two lines side by side in three layers, the first inside the glass; half the reference speed of the resist, 1.4 times the power
from which a single line hardens at that speed in the lab's model (about twice the dose it needs), at most three quarters of the damage limit.
With a calibration these are the visitor's own numbers. That they stand on every machine is not certain: before the first ladder they rest on
teaching values.

No dose test of a part higher than 300 µm: beside it the lens could touch it (section 6).

## 5. Power ladder

The calibration box of the lab asks for two numbers of one resist with one objective: the lowest power at which **a single level line at the
reference speed of the resist** still stands after development (10000 µm/s for IP-Dip, 50000 for IP-S), and the power above which it burns. The first
row of the ladder is at that speed, the second at half of it (`opts.speeds`). Steps from 10 to 100 % by 5 (`from`, `to`, `step`), at most 20.

A step is three single lines, 30 µm long (60 for 25x), 2 µm apart (4), focused one layer inside the glass, on it, and one layer above
it (0.3 µm; 1 µm for 25x). Three, because nobody can promise that the finder puts the glass exactly at zero, and in the model a line near the
threshold is so small that it washes away when it does not touch the glass. A step counts when one of the three stands. The bars below a step count it. The long bars at
the first step count the row.

The three heights forgive a finder that is about half a micrometre off (25x: 1.5 µm). Beyond that the ladder reads too high a first
number, and the bars start to wash away too. The file says so: when bars are missing, do not type numbers from this ladder. A row takes only
seconds, so nobody can stop inside it when bubbles appear; the file says that too, and asks to look at the resist after each row.

This test is our own. Public groups print the same small part with rising power (our dose test); no public manual was found that prescribes a
ladder of single lines. In the lab's own model the ladder gives back the two numbers of the model (a test checks it).

## 6. The checks

`check(ctx, opts)` gives a list, stops first. "stop": no print file; "look": the visitor decides; "fine".

| id | level | limit | where the number comes from |
|---|---|---|---|
| `error`, `no-steps`, `too-long` | stop | an error, nothing written, longer than the lab keeps, both scan modes or both z settings in one job | |
| `nothing` | stop for the print file only (`only: "print"`); a "look" in free play without the visitor's numbers | the print report says that nothing stays. Teaching values alone do not block a job that may print well elsewhere | the lab's model |
| `field` | look; stop at twice the field and in PiezoScanMode | 100 µm from the axis (63x), 200 (25x); stop above 200 and 400; 0 to 300 in PiezoScanMode | public tables of the field. It is a limit of quality, not of the machine: "The Galvo mode does not have a hard limit but laser intensity and aberration will start to be an issue" (EPFL, DeScribe manual). Twice the field is our own rule |
| `tall` | stop | z of the file outside 0 to 300 | the range of the piezo, public manuals |
| `distance` | stop | oil: 190 µm high | public tables |
| `deep` | stop | dip-in: a focus more than 5 µm inside the glass, points and z-drive together; the lens goes along | our own rule |
| `drive` | stop | the z-drive more than 5 µm towards the glass past the place where the glass was found | our own rule |
| `find-lens` | stop above 50, look above 10 | dip-in with `InvertZAxis 0`: `FindInterfaceAt` brings the sample nearer to the lens before the search (section 3) | geometry; 10 and 50 are our own rule; the largest value of a public job that we can quote is 20.3 |
| `own-z` | look | the z of the job itself lie below 0 or above 300; the files count them anew | the range of the piezo |
| `header` | stop, look, fine | a pasted header without a setting, or for dip-in with an oil objective; something in it was changed or not taken | section 2 |
| `header-piezo` | look | a `PiezoScanMode` job with a pasted header that sets how the piezo goes along a line | section 2; the lab does not work these settings out |
| `stage-range` | stop | the stage more than 100 mm from the start | the range of the stage in `data/gwl.json` |
| `lens` | stop | dip-in: going back down where a part stands more than 300 µm higher than the focus | our own rule, from the working distance (360 and 380 µm) |
| `power` | stop | above 100 % | the scale of the machine |
| `small-number` | stop | a scan speed or an exposure time that three decimals would change by more than 5 % | our own rule |
| `part`, `weak`, `strong` | look | the print report | the lab's model |
| `start` | look | the lowest line is not in the glass, or more than 2 µm deep in it. The advice follows the part: for a single layer one more layer below, for a higher part a larger `FindInterfaceAt` | public jobs start about 0.5 µm inside |
| `no-invert` | look | no `InvertZAxis` line in the job | section 3 |
| `no-interface`, `stage-interface` | look | `FindInterfaceAt` missing | DeScribe writes it for every block |
| `speed`, `piezo-speed` | look | 100000 µm/s; 20000 for 63x; 200 with the piezo | one paper; most published jobs |
| `z-stroke` | look | a stroke that climbs, in GalvoScanMode | z is moved by the piezo, not in step with the mirrors |
| `four` | look | the power changes along a line | section 2 |
| `glass`, `pair` | look | the glass that the interface finder needs; resist and objective | refractive index steps (EPFL) |
| `z-setting`, `find-high` | look | section 3. `z-setting` asks whether a pasted 0 comes from an oil job | |
| `high-part`, `long`, `time` | look | 300 µm; 250000 lines or 6 MB; 2 hours | our own; the longest public text job we could open; our own |
| `stage-far`, `series-far` | look | the job, or its dose test, moves the stage more than 5 mm (`series-far` stops the dose test above 100 mm) | our own rule |
| `settings` | look | `GalvoAcceleration`, `StageVelocity` or `PiezoSettlingTime` outside what public guides and jobs use, in the job or in the pasted header; the files keep the value | public guides |
| `numbers`, `series-powers` | look | the visitor's two numbers in the wrong order; copies outside them | |
| `skipped`, `no-line`, `stage-goto` | look | what is not, or not quite, in the print file. A setting that the pasted header writes is not counted as missing | |
| `calibration` | look | no numbers of the visitor yet | |

A job that is too tall does not get z-drive steps from us (section 3). The lab says so and offers the script.

## 7. The proof

Every file is read again before it is given out (`prove`): only the statements that a print file may hold (with a pasted header: its lines, and no other), plain ASCII, CR LF, every z
between 0 and 300; then the interpreter runs it, and each line is compared with the line of the job it stands for: every point within 2 nm, the order, the power, the speed or the
exposure time, and the place of the stage. For a dose test that is done for every copy and its bars. A file that fails is not given out; `why` says what
differed. For the script the proof only reports: a `µ` inside a `WriteText` becomes a `u`, so that text is written differently.

The proof uses the lab's interpreter. A mistake that the interpreter and the writer share would pass it. So `tools/lab/test-export.js` has a reader
of its own, which knows neither, and jobs that were worked out by hand. That reader also follows how far the lens goes towards the glass, and how
near to printed things the glass is looked for, and it runs through every lesson, every example, every structure of the group, 300 random jobs, dose tests and ladders for both z settings. Eleven headers,
written for the test, go through every kind of file. And the test breaks the writer in sixteen ways to see that the proof notices.

## 8. The API

    GWLExport.version
    GWLExport.defaults({ objective, resist, job, calibration }) -> opts      job: the result of GWL.run, or a study; with a job also
                                                                             powers, main (its main power), several (it has more than one)
    GWLExport.check({ result, job, report, objective, resist, calibration, lesson }, opts) -> [{ id, level, title, text, line, file, mainLine, only }]
    GWLExport.script({ script, files, name, date }) -> file
    GWLExport.print(ctx, opts) -> file
    GWLExport.series(ctx, opts) -> file + { powers, left, pitch, part }
    GWLExport.ladder(opts) -> file
    GWLExport.header(text) -> { ok, why, text (clean lines, what the page keeps), settings: [{ name, value, line }], invertZ (0, 1 or null), four, taken, changed, left, missed }
    GWLExport.headerSays(head, piezo) -> { taken, changed, missed }      the same lists for a job in PiezoScanMode (true) or GalvoScanMode (false)
    GWLExport.prove(text, expected, { objective, resist }, header) -> { same, worst, exposures, why }      header: what header() gave, when the file was made with one
    GWLExport.exposures(events) -> [{ p, w, v | ms, s, line, file }]     on the sample, x turned where the machine turns it

    opts   invertZ (0 | 1), name, copies, powers, speeds, from, to, step, header (a pasted text, or what header() gave, at least its { text, missed }); calibration (ladder only: for the power of the bars)
    ctx    result (GWL.run), job (PrintSim.plan), report (LabLessons.report), calibration: { threshold, damage } as typed in the box, lesson, name
    file   { ok, name, type, text or bytes, stats: { lines, points, size, seconds, copies, bytes }, remarks, marks: [{ n, power, speed, row }],
             proof: { same, worst (nm), exposures }, why (when not ok) }

`seconds` is the time of `PrintSim.plan` for the made file.

## 9. Not known

* Whether any of this prints. No file was tried.
* What NanoWrite sets anew when a job is loaded, and what a machine starts with.
* What it does with a job in which the interface finder fails half-way.
* Whether a machine prints dip-in with `InvertZAxis 0` as section 3 says.
* What else the machine of a pasted header has set, and whether that job printed well.
* In which order NanoWrite moves the piezo and starts the finder.
* `MoveStageX` with `InvertZAxis 0`; the camera view.
* Whether a machine takes the fourth column evenly, and whether `PowerScaling` works on it (the files keep it at 1.0).
* Per cent to milliwatt: 100 % is about 50 mW on many machines, and 68 mW was measured on one. A power holds for one machine, one resist, one
  objective and one substrate.
* Nanoscribe's own command reference (NanoGuide) needs a login and was not read.

Sources: `data/gwl.json` (the language, with a source for every command), and for the header, `InvertZAxis`, fields and distances:
EPFL CMi manuals 2024 (DeScribe, alignment, Photonic Professional GT) and equipment page; Utah Nanofab print options; UPenn LW-02 SOP;
UIC and CUNY user manuals; Texas A&M AggieFab manual; Stanford SNF reports; [nanodescript](https://github.com/LMSC-NTappy/nanodescript) and
[nanowrite_wrapper](https://github.com/mabl/nanowrite_wrapper) (`InvertZAxis`, z-drive, piezo); [TipSlicer](https://github.com/SamDehaeck/TipSlicer) and the
[DeScribe training files](https://jrugelj.ijs.si/a/2025-11-03_Training/) (header, direction of the stage); [Zenodo 18403965](https://zenodo.org/records/18403965)
with [arXiv:2602.12111](https://arxiv.org/pdf/2602.12111) (z kept above 0, the longest file); [arXiv:2607.13859](https://arxiv.org/pdf/2607.13859) (interface limits).
