# The GWL teaching subset

`assets/lab/gwl.js` reads scripts in GWL, the "General Writing Language" of Nanoscribe's
two-photon printers, and turns them into a list of events that the print lab can draw:
lines, single spots, stage moves, pauses.

**This is a teaching simulation. It is not Nanoscribe's software.** It was built from public
sources only (see the end of this page); Nanoscribe's own command reference was not available. Rules
that the simulator had to choose are named as its own rule or as an inference.
A script that runs here is not thereby safe to run on a machine, and a script that a machine
accepts may be refused here. Where the public sources do not say what the real software does,
the interpreter takes one behaviour, says in a note that it did so, and this page lists it under
"Deliberately different or the simulator's own choice".

Contents: 1 the language · 2 the commands · 3 accepted but not simulated · 4 deliberately
different · 5 messages · 6 for builders (API) · 7 sources.

Each rule carries the grade the research gave it:

* **A**: syntax and meaning are in at least two independent public sources, one of them a job that
  was printed or a file written by DeScribe.
* **B**: the syntax is certain, but the meaning, a unit or a detail rests on one written source or
  on an inference. *Check this on your machine.*

Units, exactly as researched: coordinates, offsets and stage moves in **µm**; `LaserPower` in
**%**; `ScanSpeed` in **µm/s**; `LineDistance` in **nm**; `ExposureTime` and
`PiezoSettlingTime` in **ms**; `Wait` in **s**.

---

## 1. The language

### Lines and comments (A)

One statement per line. Empty lines and indentation do not matter. `%` starts a comment that runs
to the end of the line. Command names are not case sensitive (`AddZDrivePosition`,
`addzdriveposition` and `Addzdriveposition` are the same command). A command name that is not known is
an error, and its message names the line.

```
LaserPower 45   % adjust if needed
movestagex 10
```

### Numbers (A)

Decimal point, optional sign, optional exponent. A decimal comma is an error.

```
0.5 -1.75 3.465000e+01
var $twistrate = 7.5e-3
```

### Points and Write (A)

A line with three numbers is a point `x y z` in µm. Points are only collected; `Write` exposes
them and empties the list. Two points give one line, more points give one polyline. A `Write`
with no points does nothing. Points that never get a `Write` are not drawn (warning).

```
0 0 0
50 0 0
Write
```

A fourth number is a laser power in % for that point. It is used after `PowerValuesOn` and
ignored after `PowerValuesOff`; with neither, it is used and a note says that the start-up state
of a real machine is not public. Each value of a point is a number or a `$variable`, never a
calculation; spaces or tabs stand between them. Calculate first (`set $x = ...`).
To switch the power at a place, write the point twice, with the old and the new power.

```
PowerValuesOn
0 0 0 40
5 0 0 20
```

A line with a hole in it, written in one stroke:

```
0 0 0 40
4 0 0 40
4 0 0 0
6 0 0 0
6 0 0 40
10 0 0 40
Write
```

### Variables: var, local, set (A)

A name is `$` plus letters, digits and underscores. `var` creates a variable that included files
can see too; `local` creates one for the current file only; `set` changes an existing one.
A start value is required. Defining a name again overwrites it. `for` and `if` blocks do not
open a new scope. Names are compared without regard to case (that detail is grade B).

```
var $height = 10
set $height = $height + 0.5
```

```
local $r = 6
$r 0 0
```

### Expressions (A; some functions B)

`+ - * /`, unary minus and brackets with the usual precedence. Functions: `sin cos` (A) and
`tan abs sqrt pow mod floor ceil min` (B: one printed script each) and `max` (B: the counterpart of
`min`, an addition of the simulator). `min` and `max` take two values. Angles are in radians.
There is no built-in pi and no `^`. Expressions may stand right of `=`, as a command value, as
`for` limits and in conditions, but not in a point line.

```
var $twoPi = 3.1415926 * 2
set $x = $r * cos($phi)
```

```
AddXOffset -$side_length/2
MoveStageX -$numOfRamps * $xmove
```

```
set $left = max(-sqrt($r * $r - $y * $y), -$half)
AddZDrivePosition $layers * $dz
```

### Conditions (A; `not` B)

`== != < <= > >=` between two expressions, joined with `and`, `or`, `not` and brackets. Only
after `if`, `elif` and `while`; the result cannot be stored.

```
if $i == 0 or (mod($i, 2) == 1 and $z >= 5)
elif not $i > 10
```

### for (A)

`for $i = a to b [step s]` ... `end`. The end value is included; the step is 1 unless given;
limits and step may be fractions and expressions. A negative step counts down, and there the end
value is included too (one printed script; that the end value is included is an inference).

```
for $i = 0 to 0.5 step 0.25
end
```

### if / elif / else (A)

The first branch whose condition is true runs. Blocks nest; each needs its own `end`.

```
if $objective == 63
end
```

### while, break, continue (B)

`while` repeats as long as its condition is true. `break` leaves the innermost loop, `continue`
goes to its next pass. Known from one written description; no real script was found.

```
while $i < 5
set $i = $i + 1
```

### include (A)

Runs another file at this place. The name is written without quotation marks, may contain spaces,
uses backslashes for folders and cannot contain a variable. The included file sees every `var`
and all settings and may change them; the changes stay. Real scripts use this like a function call:
set the variables, include the part, set them anew, include it again. When a
full path is given, the simulator looks for the bare file name.

```
AddXOffset 40
include Marker_63x.gwl
```

### Text and formatting (A)

Text stands in double quotation marks. Values are inserted printf-style after a `#`; the brackets
may be left out for one value. Supported: `%d %u %05d %f %.0f %0.f %.1f %1.2f %2.1f`, and `%_2f` (printed
with two decimals, with a note). `\n` is a line break. A placeholder without a value is printed as
it stands (warning).

```
MessageOut "%d#%d" # ($LP, $counter)
WriteText "LP %d" # $LP
```

---

## 2. The commands

### Power

| Command | Unit | Grade | Example | What it does |
|---|---|---|---|---|
| `LaserPower <v>` | % (0 to 100) | A | `LaserPower 40` | Laser power as a share of the power scale. Above 100 is an error. |
| `PowerScaling <f>` | none | A | `PowerScaling 1.0` | Stretches the scale: 1.5 with `LaserPower 100` is 150 %. |
| `MultLaserPower <f>` | none | B | `MultLaserPower 1.20` | Multiplies the current LaserPower. |
| `PowerValuesOn` / `PowerValuesOff` | | A | `PowerValuesOn` | Use or ignore the fourth value of point lines. |

Power at the sample = reference power x PowerScaling x LaserPower / 100. The reference is 50 mW
here (two papers for the Photonic Professional GT); it is a calibration of each machine, and one
group reports 68 mW.

```
PowerScaling 1.0
LaserPower 40
```

### Speed and mode

| Command | Unit | Grade | Example | What it does |
|---|---|---|---|---|
| `ScanSpeed <v>` | µm/s | A | `ScanSpeed 10000` | Speed of the focus along a line. |
| `GalvoScanMode` | | A | `GalvoScanMode` | x and y by the mirrors around the optical axis, z by the piezo. |
| `PiezoScanMode` | | A | `PiezoScanMode` | x, y and z by the piezo; valid range 0 to 300 µm (warning outside). |
| `ContinuousMode` | | A | `ContinuousMode` | Points before a Write form one line, laser on. |
| `PulsedMode` | | A | `PulsedMode` | Every point is exposed on its own for ExposureTime. |
| `ExposureTime <v>` | ms | B | `ExposureTime 250` | Exposure of each point in PulsedMode. |

```
PulsedMode
ExposureTime 250
```

### Several lines per line

| Command | Unit | Grade | Example | What it does |
|---|---|---|---|---|
| `LineNumber <n>` | | B | `LineNumber 3` | n lines for each programmed line; stays until set back to 1. |
| `LineDistance <v>` | nm | A | `LineDistance 250` | Spacing of those lines, in nanometres. |
| `PolyLineMode <0\|1\|2>` | | B | `PolyLineMode 2` | Only 2 (centred, the default) is drawn. |

```
LineNumber 11
LineDistance 100
```

### Where things land

| Command | Unit | Grade | Example | What it does |
|---|---|---|---|---|
| `XOffset` `YOffset` `ZOffset <v>` | µm | A | `ZOffset 0` | Added to every following point. |
| `GalvoXOffset` `GalvoYOffset <v>` | µm | B | `GalvoXOffset -10` | Shifts the points inside the scan field, in GalvoScanMode only. |
| `AddXOffset` `AddYOffset` `AddZOffset <v>` | µm | A | `AddXOffset -20` | Changes the offset by the value. |
| `MoveStageX` `MoveStageY <d>` | µm | A | `MoveStageX 90` | Moves the stage by a distance, no exposure. |
| `StageGotoX` `StageGotoY <c>` | µm (assumed) | B | `StageGotoX 0` | Moves the stage to an absolute position. |
| `CenterStage` | | A | `CenterStage` | Stage back to (0,0). |
| `PiezoGotoX` `PiezoGotoY` `PiezoGotoZ <c>` | µm, 0 to 300 | B | `PiezoGotoX 150` | Moves the piezo, no exposure. |
| `AddZDrivePosition <d>` | µm | A | `AddZDrivePosition 200` | Moves the writing position with the z-drive; the sign depends on `InvertZAxis` (below). |
| `FindInterfaceAt <z>` | µm | A | `FindInterfaceAt 0.5` | Finds the substrate surface and calls its height z. The simulator replaces a negative value by 0 (its own rule). |
| `InvertZAxis <0\|1>` | | A | `InvertZAxis 1` | 1 for dip-in (DiLL), 0 for oil immersion. |

Height of a point above the substrate surface = z + ZOffset - (the FindInterfaceAt value) + (the
sum of the AddZDrivePosition moves since the interface was found).

**Which way the z-drive counts.** With `InvertZAxis` as the configuration needs it (1 for dip-in, 0
for oil), a positive `AddZDrivePosition` lifts the writing position away from the substrate. A
dip-in job can also be written with `InvertZAxis 0` (an inference: the command turns the axis); there a *negative* step
leads away from the substrate, and every layer is written at z = 0:

```
InvertZAxis 0
for $z = 0 to $height step $dz
include layer.gwl
AddZDrivePosition -$dz
set $n = $n + 1
end
AddZDrivePosition $n * $dz
```

The last line brings the drive back, so that the next part starts at the surface. The simulator turns
the sign when it knows the configuration of the lesson, and says so in a note.

**Writing beside the axis.** To keep clear of a vignetted edge of the field, shift the pattern in
the field and take the shift back with the piezo (an inference: a point is counted from the piezo position):

```
GalvoXOffset -10
PiezoGotoX 10
```

```
var $interfacePos = 0.5
FindInterfaceAt $interfacePos
```

```
MoveStageX 90
FindInterfaceAt 0.5
```

### Text

| Command | Unit | Grade | Example | What it does |
|---|---|---|---|---|
| `WriteText "<text>"` | | B | `WriteText "20 LP"` | Writes the text as lines. |
| `TextPositionX/Y/Z <v>` | µm | B | `TextPositionX 47` | Where the text starts. |
| `TextFontSize <v>` | µm | A | `TextFontSize 6` | Height of capitals (default 5, one source). |
| `TextLaserPower <v>` | % | A | `TextLaserPower 55` | Power for text; PowerScaling is fixed at 1.0. |
| `TextScanSpeed <v>` | µm/s | A | `TextScanSpeed 1000` | Speed for text. |
| `LineSpacingY <v>` | µm | B | `LineSpacingY -12` | Shift of the next text line at `\n`. |

```
TextFontSize 6
WriteText "5 LP"
```

### Messages and pauses

| Command | Unit | Grade | Example | What it does |
|---|---|---|---|---|
| `MessageOut "<text>"` | | A | `MessageOut "done"` | A line in the log. |
| `ShowVar $name` | | A | `ShowVar $i` | Name and value in the log. |
| `Wait <s>` | s | A | `Wait 0.5` | Rests for some seconds. |
| `Pause` | | A | `Pause` | The machine waits for the user; the simulator notes it and goes on. |
| `NewStructure` | | A | `NewStructure` | Marks a structure for the Skip button; no geometry. |

```
MessageOut "X center:"
ShowVar $centerX
```

### Stored, no effect on the geometry (A)

`PiezoSettlingTime <ms>`, `GalvoAcceleration <value>`, `StageVelocity <µm/s>`: every DeScribe
header writes them (10, 1 and 200). They are kept in the state; a stage move carries the
StageVelocity so that the travel time can be shown.

```
PiezoSettlingTime 10
StageVelocity 200
```

### Accepted, one line in the log, nothing in the picture (A)

`TimeStampOn`, `TimeStampOff`, `DebugModeOn`, `DebugModeOff`, `SaveMessages "<file>"`,
`CapturePhoto "<file>"`, `ShowParameter`, `ZDrivePosition`, `TiltCorrectionOff`,
`InterfaceAccuracyHigh`, `Recalibrate`, `ConnectPointsOn`, `ConnectPointsOff`, `PerfectShapeOff`,
`ResetInterface`.

```
TimeStampOn
CapturePhoto "LaserPower%d.tiff" # $LP
```

---

## 3. Accepted but not simulated, and why

These are recognized (no "unknown command"), get a note or a warning and are skipped. A warning is
used where the command would change the print on a real machine. `GWL.unsupported` holds the same
list for the page.

| Command(s) | Why not |
|---|---|
| `repeat` | The two sources disagree: the next line runs n or n + 1 times; no public job uses it. The next line runs once here. Use a `for` loop. (warning) |
| `PowerValues` | Listed next to On/Off; whether it takes a value is unclear. |
| `PolyLineMode 0`, `1` | Which side they mean is not explained in public; drawn like mode 2. (warning) |
| `MeanderOn`, `MeanderOff`, `LineStartMode` | One source; order of LineNumber lines in piezo modes; no visible effect documented. |
| `PointDistance`, `UpdateRate` | Interpolation between points in the piezo modes, not modelled. UpdateRate is in Hz; the start-up state is unknown. |
| `PerfectShape`, `PerfectShapeQuality`, `PerfectShapeIntermediate`, `PerfectShapeFast` | One source; trajectory accuracy that no public source puts into numbers. |
| `psPowerSlope`, `psLoadPowerProfiles`, `psPowerProfile(s)` | The only formula is an untested third-party guess; the profile file format is unknown. |
| `DefocusFactor`, `InterfacePosition`, `AddDefocus`, `MultDefocus` | One source for the meaning; would stretch heights. (warning; `DefocusFactor 1`, the default, is silent) |
| `TiltCorrectionOn`, `MeasureTilt`, `ManualTiltX`, `ManualTiltY` | One source; piezo modes only. The simulated substrate is flat. |
| `InterfaceMin`, `InterfaceMax`, `InterfaceAccuracyDefault`, `InterfaceAccuracyLow` | Inner settings of the interface finder. |
| `AddScanSpeed`, `AddLaserPower`, `AddExposureTime`, `AddPowerScaling`, `AddLineNumber`, `AddLineDistance`, `AddUpdateRate`, `AddPointDistance`, `MultScanSpeed`, `MultExposureTime`, `MultPowerScaling`, `MultLineNumber`, `MultLineDistance`, `MultUpdateRate`, `MultPointDistance`, `MultXOffset`, `MultYOffset`, `MultZOffset` | One general sentence in one source, no real use found. The setting is left as it is. (warning) |
| `GotoX`, `GotoY`, `PiezoXOffset`, `PiezoYOffset`, `PiezoZOffset`, `GalvoZOffset` | One source each; how they combine with XOffset and the scan mode is not explained. (warning; an offset of 0 is silent) |
| `StageScanMode` | Called deprecated by its only source. (warning) |
| `LogMode`, `DwellTime`, `SettlingTime`, `GalvoSettlingTime`, `AccelerationTime`, `DecelerationTime`, `Acceleration`, `Deceleration` | Old or single-source timing commands. `GalvoSettlingTime` is given in ms and `AccelerationTime` in s; others have no stated unit. |
| `SamplePosition` | Another substrate of a multi-sample holder; the simulator has one, so the structures of several samples fall on the same place. (warning) |
| `ChooseObjective`, `ManualControl`, `ReloadIni`, `StartServerMode`, `StopServerMode` | Hardware and maintenance; no meaning in a print simulation. |
| `TextPointDistance`, `LineSpacingX`, `LineSpacingZ` | One source; the unit of `TextPointDistance` is given as "%" there. |

Also not simulated:

* **Binary files `*.gwlb` and `*.gwlc`.** The formats are not public. An `include` of such a file
  becomes a placeholder (a `message` event with `placeholder: true`), unless the lesson supplies a
  text file under that name.
* **How the per-point power changes along a line.** One slicer author says the machine
  interpolates linearly between points; nothing else confirms it. The interpreter hands on one
  power per point.
* **LineNumber on text.** One job sets `LineNumber 2` before `WriteText`; whether the machine
  applies it to text is not documented. Text is written as single lines (note).
* **The old terminator `-999 -999 -999`.** Read as `Write`, with a note. Do not teach it.
* **Stage errors, tilt, drift.** The simulated stage is exact and the substrate is flat. On a real
  machine stage moves are accurate to micrometres, and the surface must be found again after a
  move; the interpreter gives a note when a script writes after a stage move without
  `FindInterfaceAt`.

---

## 4. Deliberately different, or the simulator's own choice

What the real software does in these cases is not documented in public. Every warning and error of
the interpreter is the simulator's own. These are its own rules:
an undefined variable ends the job when its line is reached, not before; an unknown command name
stops the job before it starts; and a negative `FindInterfaceAt` is replaced by 0.

**Errors stop the run.** The whole file is checked first and every line that cannot be read is
listed; then the script runs until the first such line (or the first error that only shows while
running, such as an undefined variable). What was written before is kept. A file whose blocks do
not match (a missing `end`) is not run at all. At most 200 problems are listed.

**Start values.** A real machine keeps whatever was set last, and its start-up values are not
public. A run here starts with: GalvoScanMode, ContinuousMode, LaserPower 40, ScanSpeed 10000,
ExposureTime 1 ms, TextLaserPower 40, TextScanSpeed 10000, LineNumber 1, LineDistance 0, all
offsets 0, stage at (0,0), piezo at (0,0,0). When a script uses one of the first group without
setting it, a note names the values that were assumed (text has a note of its own, because
WriteText does not follow LaserPower and ScanSpeed). Documented defaults are used as such:
PowerScaling 1.0, InvertZAxis 0, PolyLineMode 2, FindInterfaceAt 0, TextFontSize 5.

**LaserPower above 100** (also through `MultLaserPower` or the fourth value) is an error, with a
hint to use `PowerScaling`.

**Undefined variable:** an error. **`set` on an undefined name:** an error; what
the machine does is not known.

**Division by zero:** an error; what the machine does is not known.

**Points without Write:** not drawn, warning. **One point before a Write in ContinuousMode:**
nothing is drawn, warning.

**Offsets are added when the point line runs**; the stage position, the interface value and the
z-drive are applied when `Write` runs.

**`for`:** limits and step are worked out once, when the loop starts. The end test has a tolerance
of one millionth of the step, so that `for $phi = 0 to $twoPi step $twoPi / 48` makes 49 passes
and a circle closes. The counter takes exact multiples of the step. After the loop it holds the
first value that failed the test. An undefined counter is created (note). Step 0 is an error.

**`while`** is stopped after 100 000 passes, and any script after 2 000 000 steps or 200 000
events, so that a page cannot hang.

**`==`** compares exactly; rounding errors of fractions can make two "equal" values differ.
**`mod`** of a negative number returns a value between 0 and the divisor (note). **`%d`** rounds
a fraction to the nearest whole number (note).

**Functions that are not confirmed** (`exp`, `log`, `asin`, `acos`, `atan`, `round`, ...)
are refused, although a real machine may know them.

**FindInterfaceAt goes back to the surface.** Height added before with `AddZDrivePosition` is set
to zero, with a warning (one cleanroom guide says the stage "will reset to the interface
location").

**InvertZAxis** is stored and compared with the configuration of the lesson (warning on a
mismatch). When a dip-in job sets `InvertZAxis 0`, keeps every point at z = 0 and makes the height with
negative z-drive steps, the warning is only a note, because such a job is correct. On a mismatch the sign of `AddZDrivePosition` is turned (section 2), but the z of the points
is never mirrored; that is a design choice. In such a script a `ZOffset` therefore shows up above the
surface, although on the machine it probably leads into the substrate (an inference).

**GalvoXOffset and GalvoYOffset (B)** are added to the points together with XOffset and YOffset, in
GalvoScanMode only. That they add up is an inference; WriteText ignores them like the other offsets.

**LineNumber (B, an assumption).** The n lines are drawn side by side in the x-y plane, spaced by
LineDistance, centred on the programmed line, from the right of the direction of travel to the
left. Corners are mitred (the corner point lies at most three times as far out as the line itself),
and a loop whose ends meet within 0.1 nm is treated as closed. Where the machine really puts the lines is not described anywhere.
In PulsedMode LineNumber is ignored.

**WriteText (B, an approximation).** The letters are the simulator's own single-stroke font:
capitals, digits and ``. , : ; ! ? - + = _ / \ | # % * ( ) [ ] < > ' " ° µ``; small letters are
drawn as capitals at three quarters of the height; anything else is a box. The capital height is
TextFontSize. The first letter of the *last* line of a text sits at the text position, earlier
lines are shifted by -LineSpacingY each (this matches the one public preview). The X/Y/Z offsets
are not added; the height is TextPositionZ minus the FindInterfaceAt value. Without LineSpacingY,
lines are 1.5 font sizes apart.

**PiezoGoto (B).** In GalvoScanMode whatever is written afterwards lands shifted in x and y by
the piezo position, like after a stage move (so an equal and opposite piezo move cancels a
GalvoXOffset). The piezo starts at 0 and
is set back to 0 by `GalvoScanMode` (one source). In PiezoScanMode the position is only stored.

**StageGoto (B).** Micrometres, with (0,0) the centre of the sample position, which is where a
simulated job starts (unit and origin are assumed, as the research says).

**Per-point power and PowerScaling.** The fourth value is multiplied by PowerScaling like
LaserPower is (note); public sources do not say.

**PulsedMode with several points before one Write:** each programmed point is exposed once (note).

**Range checks.** Piezo coordinates outside 0 to 300 µm: warning in PiezoScanMode and for
PiezoGoto, note for z in GalvoScanMode. Points outside the scan field: warning, only when the page
passes the field diameter of the objective. Stage further than 50 mm from the centre: warning.

**Text without quotation marks** after `MessageOut` or `WriteText` is accepted with a warning,
because one tool sends it that way.

---

## 5. Messages

Every problem has `level` ("error", "warning" or "note"), `line` (1-based), `file` (null for the
main script), `message`, `hint`, and a stable `code`.

Errors a beginner makes, with their codes: a point with the wrong number of values
(`point-columns`), a calculation or a decimal comma in a point (`point-expression`,
`decimal-comma`), an unknown command with the nearest known name as a hint (`unknown-command`), an
undefined variable (`undefined-variable`), `set` without `var` (`set-undefined`), a missing or
extra `end` (`missing-end`, `end-without-block`), points never followed by Write
(`points-without-write`, a warning), LaserPower above 100 (`laserpower-range`), a loop that never
ends (`endless-loop`, `too-many-steps`), an include that does not exist (`include-missing`), a
quoted include name (`include-quotes`), `=` in place of `==` (`single-equals`), `else if`
(`else-if`), a comment that starts with `//` or `#` (`bad-comment`), a value given with `=` or
with a unit (`command-equals`, `bad-number`), a `...` copied from an example (`ellipsis`).

---

## 6. For builders

```
GWL.run(source, opts) -> { ok, events, problems, log, variables, settings, stats, assumed, stoppedAt }
```

`opts` (all optional):

* `files: { name: text }` for `include`. Names match exactly, then without regard to case and to
  `\` or `/`, then by the bare file name.
* `machine: { referencePowerMw: 50, fieldDiameter, configuration }`. `fieldDiameter` (µm) switches
  the scan-field warning on. `configuration` ("dip-in" or "oil") switches the InvertZAxis check on.
* `limits: { maxEvents: 200000, maxSteps: 2000000, maxLoopPasses: 100000, maxLog: 5000, maxProblems: 200 }`.
* `settings: { ... }` start values that replace those of `GWL.defaults()`; `name` for the main file.

Result:

* `ok` is false when there is at least one error. Warnings and notes never stop a run.
* `stoppedAt` is `{ line, file }` when the run ended early, otherwise null.
* `problems`: `{ level, line, file, message, hint, code, mainLine }`. `mainLine` is the line of the
  main script that was running (for a problem inside an included file: the include line).
* `log`: `{ line, file, text, kind }` with kind "message" (MessageOut), "var" (ShowVar), "text"
  (WriteText) or "info" (the simulator's own lines).
* `variables`: final values, keyed by name without the `$`.
* `settings`: the final modal state, keyed by command name: `ScanMode` ("galvo" or "piezo"),
  `ExposureMode` ("continuous" or "pulsed"), `LaserPower`, `PowerScaling`, `ScanSpeed`,
  `ExposureTime`, `PowerValues` (true, false or null), `XOffset`, `YOffset`, `ZOffset`,
  `GalvoXOffset`, `GalvoYOffset`, `StageX`,
  `StageY`, `ZDrive`, `InterfaceAt`, `InvertZAxis`, `PiezoX`, `PiezoY`, `PiezoZ`, `LineNumber`,
  `LineDistance`, `PolyLineMode`, `TextPositionX/Y/Z`, `TextFontSize`, `TextLaserPower`,
  `TextScanSpeed`, `LineSpacingY`, `PiezoSettlingTime`, `GalvoAcceleration`, `StageVelocity`,
  `ConnectPoints`, `Structures`. Replaying the `setting` events over `GWL.defaults()` gives the
  state at any moment.
* `stats`: `{ lines, points, paths, pathLength, dots, textPaths, steps, events, files }`; `lines`
  counts the lines of the main script, `points` the points of all path events plus the dots.
* `assumed`: `[{ name, value, line, file }]`, the start values that were used without being set.

Events, in execution order. Every event has `type`, `index`, `line`, `file` and `mainLine`.

| type | fields |
|---|---|
| `path` | `points [[x, y, z], ...]`, `power`, `powerMw`, `speed`, `scan`, `stage [sx, sy]`, `text`, `length`, `firstLine`; with LineNumber above 1 also `copy` (1 to n) and `of` |
| `dot` | `at [x, y, z]`, `power`, `powerMw`, `exposure` (ms), `scan`, `stage`, `firstLine` |
| `stage` | `from [sx, sy]`, `to [sx, sy]`, `velocity` (the StageVelocity in force, or null) |
| `interface` | `at` (the FindInterfaceAt value), `stage` |
| `zdrive` | `by`, `position` (the sum since the interface was found); positive is away from the substrate, whatever the sign in the script |
| `wait` | `seconds`; for Pause: `seconds: 0, pause: true` |
| `message` | `text`; for a binary block file also `placeholder: true`, `path`, `stage` |
| `setting` | `name`, `value` (a key of `settings` and its new value) |

x and y are in µm relative to `stage`, with the offsets already added. `stage` is where the origin
of the points lies on the substrate: the stage position, plus the piezo position in GalvoScanMode
(after a PiezoGoto). World position = point + `stage`. In GalvoScanMode x and y are also the
distance from the optical axis. **z is the height above the substrate surface**: z + ZOffset minus the
FindInterfaceAt value **plus the z-drive sum**. A consumer must not add the `zdrive` events
again. `line` of a path is the line of its `Write`; `firstLine` is the line of its first point.
`power` is in % of the reference power, after PowerScaling: one number, or one value per point
when a point of the path carried a fourth value.

```
GWL.tokenize(text) -> [[{ text, kind }, ...], ...]      one array per line
```

Kinds: "command", "keyword", "number", "variable", "function", "operator", "string", "comment",
"unknown", and "space" for white space. The token texts of a line, joined, give the line back, so
a page can wrap each token in a span. Never throws.

```
GWL.reference   -> [{ name, form, unit, grade, group, summary, note }]
GWL.unsupported -> [{ name, reason, kind }]              kind: "command" or "behaviour"
GWL.defaults()  -> the settings a run starts with
GWL.functions   -> ["sin", "cos", ...]
GWL.font.strokes(text, size, lineSpacingY) -> [[[x, y], ...], ...]   and   GWL.font.width(text, size)
```

Tests: `node tools/lab/test-gwl.js`.

---

## 7. Where the knowledge comes from

Everything above rests on `data/gwl.json`, a reference compiled and fact-checked on 2026-12-17
from public sources only: cleanroom manuals, open-source GWL generators and parsers, real job
files written by DeScribe, theses and papers. Nanoscribe's own command reference (NanoGuide, the
appendix of the 2017 user manual) could not be opened, so most command meanings rest on the
docstrings of one open-source library that paraphrases it; the grade B entries say where that
matters. The sources named there:

* <https://github.com/LMSC-NTappy/nanodescript/blob/master/nanodescript/describe_commands.py>: nanodescript (EPFL LMSC, N. Tappy, 2022): Python classes for the GWL commands; the docstrings paraphrase Nanoscribe's command reference. Constructor defaults there are ...
* <https://github.com/LMSC-NTappy/nanodescript/blob/master/nanodescript/describe_gwl_handler.py>: nanodescript: builds a DeScribe-style *_job.gwl header from a .recipe file.
* <https://github.com/SamDehaeck/TipSlicer/blob/master/TipSlicer.py>: TipSlicer (S. Dehaeck, ULB, 2018): open-source slicer for Photonic Professional GT that writes complete GWL jobs with variables, if/end, MessageOut, CapturePhoto, stage ...
* <https://github.com/JamesWhitehead5/nanoscribe-ms-compiler/blob/master/write_main.gwl>: nanoscribe-ms-compiler (J. Whitehead, 2019): job file 'generated with DeScribe 2.5.3 and manual edits'.
* <https://github.com/JamesWhitehead5/nanoscribe-ms-compiler/blob/master/MS1_main.gwl>: nanoscribe-ms-compiler: metasurface job with PiezoGotoX/Y/Z, Wait and per-field includes.
* <https://github.com/JamesWhitehead5/nanoscribe-ms-compiler/blob/master/gwl_generator.py>: nanoscribe-ms-compiler: Python generator; checks coordinates against a 300 µm piezo range.
* <https://github.com/psl-uillinois/scribe-calibration/blob/main/assemble_master_file.py>: scribe-calibration (Univ. of Illinois, 2023): assembles a master GWL file with text labels, includes and stage moves.
* <https://github.com/psl-uillinois/scribe-calibration/blob/main/output_gwl.py>: scribe-calibration: writes points with a fourth (laser power) column, Write, PiezoGotoX/Y, Recalibrate.
* <https://github.com/psl-uillinois/scribe-calibration/blob/main/calibration_settings.py>: scribe-calibration: the settings block written at the top of each GWL file.
* <https://github.com/RamR9/tinywiny_nano-v1RR/blob/main/tw-Slice-v1RR.py>: TinyWiny (2026): parametric slicer that writes *_job.gwl, *_data.gwl and a *_files folder like DeScribe.
* <https://github.com/mabl/nanowrite_wrapper/blob/master/nanowrite.py>: nanowrite_wrapper (2014): Python remote control of NanoWrite; piezo range (300, 300, 300).
* <https://mtav.github.io/script_inception_public/html/GWL.html>: script_inception GWL package (Univ. of Bristol): GWL reader/writer documentation, power compensation.
* <https://mtav.github.io/script_inception_public/html/_modules/GWL/GWL_parser.html>: script_inception GWL_parser source: the commands the parser understands, piezo range check 0..300.
* <https://www.epfl.ch/research/facilities/cmi/wp-content/uploads/2024/11/Describe_manual_2024.pdf>: EPFL CMi, DeScribe user manual (2024-11-20): STL import, slicing/hatching, job files, starting parameters.
* <https://www.epfl.ch/research/facilities/cmi/wp-content/uploads/2024/11/Nanoscribe_manual_2024.pdf>: EPFL CMi, Nanoscribe PPGT+ user manual (2024-11-19): machine operation, loading the _job.gwl file.
* <https://www.epfl.ch/research/facilities/cmi/wp-content/uploads/2024/11/PPGT_alignment_manual_2024.pdf>: EPFL CMi, PPGT+ alignment manual (2024-11-20): ManualControl in the GWL mini-script window, InvertZAxis per mode.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/Dose%20test/Cube_job.gwl>: Real training job (DeScribe 2.7, Nov 2025): laser-power dose test with WriteText labels and stage moves.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/Dose%20test/Cube_data.gwl>: Real DeScribe 2.7 *_data.gwl with the header comment block, FindInterfaceAt and a .gwlb include.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/cylinder/cylinder_JOB.gwl>: Real training job: ZOffset 1 and 'AddZOffSet -0.1' (mixed capitals) in a hand-edited DeScribe job.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/draft/Torus_job.gwl>: Real DeScribe 2.7 job with separate contour and solid parameters (variable exposure).
* <https://jrugelj.ijs.si/a/2025-11-03_Training/draft/Torus_data.gwl>: Real DeScribe 2.7 data file: 3x3 array split into blocks, MoveStage between blocks, FindInterfaceAt per block.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/chessboard2x2/job.gwl>: Real hand-edited job: WriteText labels and an include of a script-generated line pattern.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/chessboard2x2/out.gwl>: Line pattern written by a short Python script: two points and a lower-case 'write' per line.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/chessboard2x2/asd.py>: The Python script that generated out.gwl.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/teapot/utahteapot_job.gwl>: Real DeScribe 2.7 job: solid-only parameters, 40 % at 40000 µm/s.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/Dose%20test/Cube_job.recipe>: The DeScribe .recipe file that belongs to the dose-test job (key = value list of import settings).
* <https://confluence.cornell.edu/spaces/CNFUserWiki/pages/403223835/Two-photon+Lithography+with+the+Nanoscribe+GT2>: Cornell CNF user wiki, 'Two-photon Lithography with the Nanoscribe GT2': file hierarchy of a DeScribe job, multi-part and multi-sample master jobs, command explanations ...
* <https://zenodo.org/records/7405219>: Kurpiers, Hengsbach, Schwaiger (KIT), Zenodo 2022: DeScribe jobs (GWL files) of beams on springs for in-situ pyrolysis; hand-assembled jobs with PulsedMode springs ...
* <https://zenodo.org/records/15480741>: Huang, Buerger, Sun, Schmidt, Zenodo 2025: code for twisted hollow-core light cages; a 1165-line hand-written GWL script with nested for loops, if/else and the functions ...
* <https://zenodo.org/records/18403965>: Ziemczonok and Vanmol, Zenodo 2026: variable-dose slicer; 'Refractive index calibration print job at PPGT2' (main.gwl with nested for loops, WriteText formatting ...
* <https://github.com/DanielM-0/Automated-Alignment/blob/main/Alignment%20Markers/63x/Marker_63x.gwl>: Automated-Alignment (D. Maher et al., 2025): hand-written alignment marker with LineNumber and a circle drawn by a for loop with sin/cos.
* <https://github.com/DanielM-0/Automated-Alignment/blob/main/Alignment%20Markers/63x/Alignment_markers_63x.gwl>: Automated-Alignment: places four markers with AddXOffset/AddYOffset, include and AddZDrivePosition.
* <https://github.com/DanielM-0/Automated-Alignment/blob/main/Alignment%20Markers/max_square_calculator.gwl>: Automated-Alignment: a pure calculation script with local variables, if/elif/else/end, min() and formatted WriteText.
* <https://github.com/DanielM-0/Automated-Alignment/blob/main/Voxels/Voxel_IP-Dip.gwl>: Automated-Alignment: a single voxel exposed in PulsedMode (one point, ExposureTime, Write).
* <https://github.com/DanielM-0/Automated-Alignment/blob/main/Voxels/Voxel_IP-S.gwl>: Automated-Alignment: single voxel for IP-S with AddZDrivePosition moves around it.
* <https://github.com/DanielM-0/Automated-Alignment/blob/main/Example%20Print%20Jobs/Combined%20Jobs/Combined_Jobs.gwl>: Automated-Alignment: DeScribe 2.7 job for oil immersion (InvertZAxis 0) combining two jobs.
* <https://d-nb.info/1081551224/34>: N. Barth, Bachelor thesis, Univ. Konstanz 2012 (Photonic Professional, piezo only): describes LaserPower, pulsed and continuous mode, ConnectPoint, PointDistance ...
* <https://tingtsai.github.io/PrintableOptics/gwl/>: Tsai and Duh, Stanford ENGR 241 project 2021: hand-written 2D logo in GWL; the page shows a DeScribe screenshot (assets/img/gwl.png) with the code and the 3D preview.
* <https://nanoguide.stanford.edu/files/sections/diplayfiles/dd_jk_sop_for_positive_photoresist_on_nanoscribe.pdf>: Stanford SNF procedure for positive photoresist on the Nanoscribe: oil immersion, dose matrix with the DeScribe parameter sweep, edits to the generated GWL file.
* <https://tingtsai.github.io/PrintableOptics/Writing>: Tsai and Duh, Stanford ENGR 241: writing tips (stability, bubbles, staircase effect and slicing distance).
* <https://www.mdpi.com/2673-8023/1/2/13>: 'Micro 3D Printing by Two-Photon Polymerization: Configurations and Parameters for the Nanoscribe System', Micro 2021, 1(2), article 13 (open access): objectives ...
* <https://www.seas.upenn.edu/~nanosop/NanoScribe_3D_Printer.htm>: UPenn Quattrone Nanofabrication Facility SOP (2017): DeScribe import, piezo versus galvo scan mode, job files.
* <https://ncf.uic.edu/wp-content/uploads/sites/819/2022/04/Nanoscribe-3D-Lithography-System-Manual.pdf>: UIC Nanotechnology Core Facility manual: system specification (300 x 300 x 300 µm piezo range, 100 x 100 mm stage).
* <https://pmc.ncbi.nlm.nih.gov/articles/PMC6299732/>: Brigo et al., Advanced Science 2018, '3D Nanofabrication of SiOC Ceramic Structures': power calibration statement and hand-written GWL woodpiles.
* <https://arxiv.org/abs/2510.21444>: Schulz, Karkihalli Umesh, Enns, Vewinger, von Freymann (RPTU Kaiserslautern-Landau / Bonn), arXiv 2510.21444 (2025), '3D micro-printing: An enabling technique for ...
* <https://tuprints.ulb.tu-darmstadt.de/server/api/core/bitstreams/df224853-d9e3-4680-ba5a-21ccbe59c4ea/content>: Christ et al., 'Two-photon polymerization for inertial fusion energy target fabrication', Applied Physics A 131:543 (2025), doi 10.1007/s00339-025-08657-x (open-access ...
* <https://github.com/mtav/script_inception_public/blob/master/src/GWL/references/woodpile06um.gwl>: script_inception: reference woodpile file in the old GWL style, where a line '-999 -999 -999' ends each trajectory.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/Dose%20test/>: Directory listing of a real DeScribe 2.7 job: .stl, .recipe, *_job.recipe, *_job.gwl, *_data.gwl, *_files/ and gwlc/.
* <https://github.com/ishanina/G-Code-to-NanoScribe/blob/master/Usable/Slic3r_config_bundle.ini>: G-Code-to-NanoScribe (2014): Slic3r start block holding a GWL header for the Photonic Professional GT (GalvoScanMode, ContinuousMode, ConnectPointsOn, PerfectShapeOff ...
* <https://github.com/StrangiLab/NanoScribeRelated/blob/main/PrintingScriptGenerators/print_helper_fcn.m>: StrangiLab (Case Western Reserve Univ., 2021-22), MATLAB generators: job helper with TimeStampOn/Off, formatted MessageOut and WriteText, bracketed expressions as ...
* <https://github.com/StrangiLab/NanoScribeRelated/blob/main/PrintingScriptGenerators/PillarArray>: StrangiLab: pillar arrays in PulsedMode with ConnectPointsOff and ExposureTime; all points, then one Write.
* <https://github.com/StrangiLab/NanoScribeRelated/blob/main/PrintingScriptGenerators/archimedean_spiral.m>: StrangiLab: arrays of Archimedean spirals as polylines (ContinuousMode, ConnectPointsOn).
* <https://github.com/ms-saleh/SampleGenerators/blob/main/_job.gwl>: SampleGenerators (2021): two-part job with CenterStage, AddZDrivePosition, ZDrivePosition, CapturePhoto, NewStructure, DebugModeOn, TimeStampOn/Off and SaveMessages.
* <https://github.com/arhode2/Nanoscribe-arhode2/blob/master/generateScript_Torus.m>: Nanoscribe-arhode2 (2018-19), MATLAB generators for graded-index optics: 4-column points, text commands, StageGotoX/Y, ScanSpeed 40000.
* <https://tingtsai.github.io/PrintableOptics/Conditions>: Tsai and Duh, Stanford ENGR 241: laser power and scan speed sweep for microlenses.
* <https://tingtsai.github.io/PrintableOptics/File>: Tsai and Duh, Stanford ENGR 241: overhanging lenses, 'float writing' and how they split the job.
* <https://jrugelj.ijs.si/a/2025-11-03_Training/torus/Training_torus_60um_data.gwl>: Real DeScribe 2.7 data file: 4 x 4 array split into 120 x 120 x 50 µm blocks.
* <https://github.com/DanielM-0/Automated-Alignment/blob/main/User%20Manual.pdf>: Automated-Alignment (D. Maher et al., 2025), 'User Manual.pdf': explains XOffset/YOffset as a shift of the galvo scan field, AddXOffset/AddYOffset/AddZDrivePosition for ...
* <https://github.com/ms-saleh/SampleGenerators/blob/main/Class_buildSample.py>: SampleGenerators (2021), Class_buildSample.py: rewrites DeScribe job and data files; adds 'var $BlockNumbers', 'set $count = $count +1' and 'MessageOut "Print Progress = ...
* <https://jrugelj.ijs.si/a/2025-11-03_Training/Alignment/Amir/Total_job.gwl>: Real hand-assembled master job (DeScribe 2.7 header, Nov 2025): WriteText labels, lower-case movestagey, and unquoted includes of data files whose names contain spaces ...
