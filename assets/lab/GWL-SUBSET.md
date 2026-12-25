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
an error, and its message names the line. The option `lenient` (section 6) is made for Free play:
with it a line that is formed like a command (a name alone, a name with one value or
calculation, or a name with a quoted text) is skipped with a warning and the job goes on, so that
a real job with a machine command the simulator has never heard of can still be looked at.

```
LaserPower 45   % adjust if needed
movestagex 10
```

### Numbers (A)

Decimal point, optional sign, optional exponent. A decimal comma is an error. A minus sign pasted
from a text document (U+2212, or a dash) is read as the minus key, with one warning for the file.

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
A sign in front of a variable (`-$x $y 0`) is taken as written, with one note per job that says
this is the simulator's choice: public scripts work the value out first, and whether every
version of the machine software reads a sign there is not confirmed.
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
`for` limits and in conditions, but not in a point line (there only a sign in front of a variable).
`%` is not an operator: it starts a comment, so `var $a = 7 % 2` gives 7, with a note that points
to `mod(7, 2)`.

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
set the variables, include the part, set them anew, include it again.

The simulator has no folders and cannot open files on its own: it looks among the files that were
given to it with the job (`opts.files`). It takes the file whose name is exactly as written; else
the one with the same path, with either slash and any capitals; else the one with the same file
name alone, without folders and drive letter and whatever the capitals. So
`include C:\jobs\Part_A.gwl` finds a file that was given as `part_a.gwl`. A file that is not there
is an error that stops the run at that line; its message shows the file name without the folders.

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
| `MoveStageX` `MoveStageY <d>` | µm | A | `MoveStageX 90` | Moves the stage by a distance, no exposure. With the axes turned (below) the move in x counts the other way round. |
| `StageGotoX` `StageGotoY <c>` | µm (assumed) | B | `StageGotoX 0` | Moves the stage to an absolute position. |
| `CenterStage` | | A | `CenterStage` | Stage back to (0,0). |
| `PiezoGotoX` `PiezoGotoY <c>` | µm, 0 to 300 | B | `PiezoGotoX 150` | Moves the piezo, no exposure. Before anything is written it only says where the piezo starts; later it shifts what follows (section 4). |
| `PiezoGotoZ <c>` | µm, 0 to 300 | B | `PiezoGotoZ 150` | The position is stored. The z of the points is not shifted by it (note in GalvoScanMode). |
| `AddZDrivePosition <d>` | µm | A | `AddZDrivePosition 200` | Moves the writing position with the z-drive; the direction depends on `InvertZAxis` (below). |
| `FindInterfaceAt <z>` | µm | A | `FindInterfaceAt 0.5` | Finds the substrate surface and calls its height z. The simulator replaces a negative value by 0 (its own rule), except when the axes are turned (below). |
| `InvertZAxis <0\|1>` | | A | `InvertZAxis 1` | 1 for dip-in (DiLL), 0 for oil immersion. With the other value x and z are turned together (below). |

Height of a point above the substrate surface = z + ZOffset - (the FindInterfaceAt value) + (the
sum of the AddZDrivePosition moves since the interface was found).

**Which way x and z count.** With `InvertZAxis` as the objective needs it (1 for dip-in, 0 for oil),
growing z leads away from the substrate, and a positive `AddZDrivePosition` lifts the writing
position away from it. When the value in force is the other one, and that includes a script that
never sets it on a dip-in objective (the default is 0), the simulator reads the job **turned by
half a turn about the y axis: x and z together**, y stays. It is never a mirror image: a
right-handed helix stays right-handed, and a letter F stays an F when it is read from the same end
of the script's own z axis. (The picture is seen from above the glass. There one looks at the back of
such a part, so its letters read reversed.) It holds for the points, the offsets, the strokes of `WriteText`, the
`FindInterfaceAt` value, `AddZDrivePosition` and `MoveStageX` alike. Then

Height above the surface = (the z-drive steps, each with its sign turned) + (the FindInterfaceAt
value) - (z + ZOffset).

x on the sample = -(x + XOffset + GalvoXOffset) - (the sum of the MoveStageX moves) in
GalvoScanMode; in PiezoScanMode, where x is a place of the piezo from 0 to 300 µm,
300 - (x + XOffset) - (the sum of the MoveStageX moves). y is as written.

That x turns together with z is public: one description of the commands says that "to conserve a
right-handed coordinate system the x-axis is inverted at the same time", and one remote-control
program converts x to 300 - x and z to 300 - z, and leaves y alone. For the stage there is **one
hint only**: that program moves the piezo by d and the stage by minus d to stay at the same place,
with either value, which holds in both cases only if `MoveStageX` follows the x of the job. So check
on your machine where a block lands after a stage move in x. Whether the letters that the machine makes
itself for `WriteText` turn as well is not public either; here they do. The moves before the first exposure
follow the value in force at that exposure (a header may move the stage before its `InvertZAxis`
line), every later one the value in force when it is made.

So positive z and a positive `ZOffset` lead towards the glass and into it, negative z-drive steps
lead away from it, a positive `FindInterfaceAt` value lifts the job off the glass, and a negative
one, which is kept in this case, starts it inside. One note (`axis-turned`) says so, once per job,
in two short sentences ("The axes of this job are turned: InvertZAxis 0 on a dip-in objective. x
and z count the other way round: positive z and ZOffset lead into the glass, negative z-drive steps
build the part."); the reasons, and when to change the line, are in its field `more`, for a page to show on request.
It is given only when the turned axes are used (a `Write`, a `WriteText` or a z-drive step), and it
points at the `InvertZAxis` line in force, or, in a script without one, at the line that first used
the axis: an `InvertZAxis` line that is corrected before anything is written turns nothing and gets
no note.
**That larger z then leads into the glass is not taken from a manual.** It is derived from the geometry of the machine: the
command says on which side of the substrate the objective is. It is an inference; check it on your
machine. The page must tell the interpreter which objective is in use (`machine.configuration`);
without that nothing is ever turned. A dip-in job written for `InvertZAxis 0` keeps every layer at
z = 0 and steps away from the glass with a *negative* `AddZDrivePosition`:

```
InvertZAxis 0
for $z = 0 to $height step $dz
include layer.gwl
AddZDrivePosition -$dz
set $n = $n + 1
end
AddZDrivePosition $n * $dz
```

The last line brings the drive back, so that the next part starts at the surface. A `ZOffset 1.5`
in the header of such a job starts it 1.5 µm inside the glass, so that it sticks.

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
`ResetInterface`. `ZDrivePosition` takes no value: a number after it is ignored, with a warning
that points to `AddZDrivePosition`.

```
TimeStampOn
CapturePhoto "LaserPower%d.tiff" # $LP
```

---

## 3. Accepted but not simulated, and why

These are recognized (no "unknown command"), get a note or a warning and are skipped. A warning is
used where the command would change the print on a real machine; a note where it is housekeeping
(such a note carries `routine: true`, so that a page can fold the notes of an ordinary header into
one line). Every command has a reason of its own, in the message and in `GWL.unsupported`; the
table below is that list, and a test compares the two.

| Command | Level | What it does on the machine, and what the simulator does instead |
|---|---|---|
| `repeat` | warning | It repeats the line that follows, but the two descriptions disagree on how often (n or n + 1 times) and no public job uses it. The simulator runs that line once: write a for loop instead. |
| `PowerValues` | note | It stands beside PowerValuesOn and PowerValuesOff, and whether it takes a value is not clear. Use PowerValuesOn or PowerValuesOff. |
| `MeanderOn` | note | It lets the lines of LineNumber run in alternating directions. The simulator writes them all in the programmed direction; where they lie stays the same. |
| `MeanderOff` | note | It lets all lines of LineNumber run in the same direction, which is what the simulator does anyway. |
| `LineStartMode` | note | It sets how the machine waits before a line or a point is exposed (not in GalvoScanMode). The simulator does not model that wait. |
| `PointDistance` | note | It sets the distance, in nm, of the points the machine puts between programmed points when ConnectPointsOn is in force. The simulator joins the programmed points with straight lines and adds none. |
| `UpdateRate` | note | It sets how often, in Hz, a new position is sent to the piezo (PiezoScanMode with ConnectPointsOn). The simulator does not model how the piezo moves. |
| `PerfectShape` | note | It chooses how exactly the piezo follows a path (0 to 3). The simulated focus follows the programmed path exactly. |
| `PerfectShapeQuality` | note | It asks for the most exact piezo path, at a low speed. The simulated focus follows the programmed path exactly. |
| `PerfectShapeIntermediate` | note | It asks for a piezo path between the most exact and the fastest. The simulated focus follows the programmed path exactly. |
| `PerfectShapeFast` | note | It asks for the fastest and least exact piezo path. The simulated focus follows the programmed path exactly. |
| `psPowerSlope` | note | It sets a slope for the adaption of the laser power (a compensation for aberrations). No confirmed rule for it is public, so the simulator leaves the power as written. |
| `psLoadPowerProfiles` | note | It loads a file of power profiles. The format of such a file is not public, so the simulator leaves the power as written. |
| `psPowerProfile` | note | It selects a stored power profile. What a profile does to the power is not public, so the simulator leaves the power as written. |
| `psPowerProfiles` | note | Another spelling of psPowerProfile in one description: it selects a stored power profile. The simulator leaves the power as written. |
| `DefocusFactor` | warning | It multiplies every z by a factor, to make up for the shift of the focus between media of different refractive index. On the machine this would stretch the heights; the simulator leaves them as written. DefocusFactor 1 changes nothing and is accepted without a message. |
| `InterfacePosition` | warning | It sets the height from which DefocusFactor counts. The simulator applies no defocus factor, so the heights stay as written. |
| `AddDefocus` | warning | It adds a value to the defocus factor. The simulator applies no defocus factor, so the heights stay as written. |
| `MultDefocus` | warning | It multiplies the defocus factor. The simulator applies no defocus factor, so the heights stay as written. |
| `TiltCorrectionOn` | note | It switches on the correction for a tilted substrate (GalvoScanMode has none). The simulated substrate is flat. |
| `MeasureTilt` | note | It measures the tilt of the substrate on a grid of points. The simulated substrate is flat. |
| `ManualTiltX` | note | It sets the tilt correction along x by hand. The simulated substrate is flat. |
| `ManualTiltY` | note | It sets the tilt correction along y by hand. The simulated substrate is flat. |
| `InterfaceMin` | note | It sets a lower limit for the interfaces the interface finder accepts. The simulator always finds its flat surface. |
| `InterfaceMax` | note | It sets an upper limit for the interfaces the interface finder accepts. The simulator always finds its flat surface. |
| `InterfaceAccuracyDefault` | note | It chooses the default accuracy of the interface finder. The simulator always finds its surface exactly. |
| `InterfaceAccuracyLow` | note | It chooses a low accuracy of the interface finder. The simulator always finds its surface exactly. |
| `AddScanSpeed`, `AddLaserPower`, `AddExposureTime`, `AddPowerScaling`, `AddLineNumber`, `AddLineDistance`, `AddUpdateRate`, `AddPointDistance` | warning | It would add its value to *the setting*. How exactly is not confirmed and no real use was found, so the simulator leaves *the setting* as it is. Set the value directly instead. |
| `MultScanSpeed`, `MultExposureTime`, `MultPowerScaling`, `MultLineNumber`, `MultLineDistance`, `MultUpdateRate`, `MultPointDistance`, `MultXOffset`, `MultYOffset`, `MultZOffset` | warning | It would multiply *the setting* by its value. How exactly is not confirmed and no real use was found, so the simulator leaves *the setting* as it is. Set the value directly instead. |
| `GotoX` | warning | It moves the piezo or the stage to an x position, depending on the scan mode. How that goes together with the offsets is not confirmed; the simulator moves nothing. |
| `GotoY` | warning | It moves the piezo or the stage to a y position, depending on the scan mode. How that goes together with the offsets is not confirmed; the simulator moves nothing. |
| `PiezoXOffset` | warning | It sets a piezo offset for every x value (PiezoScanMode only). How it goes together with XOffset is not confirmed; the simulator adds nothing. The value 0 is accepted without a message. |
| `PiezoYOffset` | warning | It sets a piezo offset for every y value (PiezoScanMode only). How it goes together with YOffset is not confirmed; the simulator adds nothing. The value 0 is accepted without a message. |
| `PiezoZOffset` | warning | It sets a piezo offset for every z value (PiezoScanMode only). How it goes together with ZOffset is not confirmed; the simulator adds nothing. The value 0 is accepted without a message. |
| `GalvoZOffset` | warning | It sets an offset for every z value in GalvoScanMode. How it goes together with ZOffset is not confirmed; the simulator adds nothing. The value 0 is accepted without a message. |
| `StageScanMode` | warning | It would write by moving the motorised stage; its only description calls it out of date. The simulator keeps the scan mode it has. |
| `LogMode` | note | A piezo mode that writes like ContinuousMode and also keeps a log file for every line. The simulator keeps no such file and stays in the exposure mode it has. |
| `DwellTime` | note | It sets a pause of the laser between two exposures (known from an older machine). The simulator does not add this pause. |
| `SettlingTime` | note | It sets the wait between two lines (ContinuousMode) or two points (PulsedMode). The simulator does not add this wait. |
| `GalvoSettlingTime` | note | It sets a wait, in ms, that lets the galvo mirrors come to rest (PulsedMode). The simulator does not add this wait. |
| `AccelerationTime` | note | It sets the time, in s, over which the laser power is adapted at the start of a line while the piezo speeds up. The simulated focus has its full speed from the first point. |
| `DecelerationTime` | note | It sets the time, in s, over which the laser power is adapted at the end of a line while the piezo slows down. The simulated focus keeps its speed to the last point. |
| `Acceleration` | note | It sets the shape of the power adaption at the start of a line in the piezo modes. The simulated focus has its full speed from the first point. |
| `Deceleration` | note | It sets the shape of the power adaption at the end of a line in the piezo modes. The simulated focus keeps its speed to the last point. |
| `SamplePosition` | warning | It drives to another substrate of a multi-sample holder. The simulator has one substrate and stays on it, so the structures of several samples fall on the same place. |
| `ChooseObjective` | note | It turns the nosepiece of the microscope to another objective. The simulator keeps the objective it was started with. |
| `ManualControl` | note | It opens a window for direct control of the laser on the machine. There is nothing to simulate. |
| `ReloadIni` | note | It reads the settings files of the machine software again. There is nothing to simulate. |
| `StartServerMode` | note | It starts a mode in which the machine software runs the job files another program hands to it. There is nothing to simulate. |
| `StopServerMode` | note | It ends the mode in which the machine software runs the job files another program hands to it. There is nothing to simulate. |
| `TextPointDistance` | note | It sets the distance of the points along the strokes of text. The simulator draws each stroke of a letter as straight lines. |
| `LineSpacingX` | note | It shifts the next line of a text in x at a line break. The simulator shifts text lines in y only (LineSpacingY). |
| `LineSpacingZ` | note | It shifts the next line of a text in z at a line break. The simulator shifts text lines in y only (LineSpacingY). |

`PolyLineMode 0` and `1` are drawn like mode 2 (centred), with a warning: which side of the
programmed line they mean is not explained in public.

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
* **Commands the simulator has never heard of.** A real machine has more commands than any public
  source lists. An unknown name is an error. With the option `lenient`, made for Free play, the line
  is skipped with a warning (`unknown-command-skipped`), whatever follows the name (no value, one,
  several, a text): it has no effect in the simulation, whatever it does on the machine. A line
  that would set a variable or steer the job (`elseif $a == 1`, `fro $i = 1 to 5`: a `=`, `<` or
  `>` outside a quoted text) stays an error there too, because without it the lines after it would
  do something else.
* **Stage errors, tilt, drift.** The simulated stage is exact and the substrate is flat. On a real
  machine stage moves are accurate to micrometres, and the surface must be found again after a
  move; the interpreter gives a note when a script writes after a stage move without
  `FindInterfaceAt`.

---

## 4. Deliberately different, or the simulator's own choice

What the real software does in these cases is not documented in public. Every warning and error of
the interpreter is the simulator's own. These are its own rules:
an undefined variable and an unknown command name end the job when their line is reached, not
before; and a negative `FindInterfaceAt` is replaced by 0 (unless the axes are turned, section 2).

**What an error does: one rule.** The whole file is checked first and every line that cannot be
read is listed. Then the script runs until the first such line, or until the first error that only
shows while running (an undefined variable, a division by zero, a missing include). There the run
stops: `ok` is false, `stoppedAt` names the line, and **the events up to that line are in the
result**, so a page can draw what the job had written and say "the job stops here". Only a file
whose blocks do not match (a missing `end`) is not run at all. At most 200 problems are listed.

**The simulator's own limits are not errors.** A script is stopped after 10 000 000 steps
(`step-limit`), or when it holds 200 000 events or 2 000 000 points (`event-limit`), so that a page
cannot hang or run out of memory. That is a warning whose text blames the page, not the job: `ok`
stays true, `stoppedAt` names the line, and the events up to there are in the result.

**A job larger than the simulator keeps is still counted to its end.** At the limit of events or
points the run keeps nothing more, but it goes on reading the job and counts what it writes:
lines, points, path, the time with the laser on, the box it fills and its stage positions
(`result.whole`, section 6). The message then says where the picture ends and how much of the job
that is: "The simulator stops here, at line 10 of my-disc.gwl, in pass 1 of 10 of the loop that
starts on line 5 and pass 250 of 401 of the loop that starts on line 5 of my-disc.gwl: the job has
more than the 200 000 lines, moves and messages it keeps. You see the job up to this point. That
is the first 6.2 % of the job by path length; it ends 61.3 µm above the glass, at stage position 1
of 10. The whole job writes 3 212 010 lines (202 m of path) at 10 stage positions, with the laser
on for 2 h 48 min." The count has a budget of its own: 2 s of wall clock (`limits.maxCountMs`) and
five times the step limit. When it ends before the job does, the message says "the job writes at
least ...", "you see at most the first ..." and `whole.complete` is false: the numbers are lower
bounds, and how far a count gets in 2 s depends on the computer. Measured in node on one core of
a shared machine, the job above (ten hatched discs, 3.2 million lines) is counted to its end in
1.2 to 1.7 s. What the count meets beyond the kept part is listed with `afterStop: true`: notes
and warnings as they are, an error as the warning "Further on, beyond the part that is shown, the
job has an error: ..." (the part that is shown is not at fault, so `ok` stays true; the count
ends there, and `whole.error` names the line). The limit of 200 000 kept events itself was
measured again on 2026-12-24 and stays: with the job above, the interpreter, the plan of the
model, its dose field and the report took 3.6 s and 254 MB of memory in node at 200 000 kept
events, 6.5 s and 499 MB at 400 000, and 10.6 s and 988 MB at 800 000. The step
limit was 2 000 000; the point budget is what that old limit could let through, so no job that ran
before is cut by it. A step is one line that runs, and a line can hold a long formula, so the
characters of the lines that ran are counted as well: at 600 000 000 the run stops in the same way
(`step-limit`, with a text that names this number). Ten million lines of 60 characters stay below
it, so it only meets a loop of very long lines. Measured in node on the build machine, a runaway
loop ends at one of the limits after 0.03 to 1.1 s (eighteen different loops; the slowest is one
that works out a formula of 36 function calls in every pass); a loop that writes without end is
then counted for the 2 s of the count as well. Only a `while` whose condition never changes is still an error
(`endless-loop`, after 100 000 passes), because that is a mistake in the script. A page that
grades a job must look at `stoppedAt` as well as at `ok`.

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

**`while`** is stopped after 100 000 passes (an error), and any script after 10 000 000 steps,
600 000 000 characters of lines run, 200 000 events or 2 000 000 points (a warning, see above).

**`==`** compares exactly; rounding errors of fractions can make two "equal" values differ.
**`mod`** of a negative number returns a value between 0 and the divisor (note). **`%d`** rounds
a fraction to the nearest whole number (note).

**Functions that are not confirmed** (`exp`, `log`, `asin`, `acos`, `atan`, `round`, ...)
are refused, although a real machine may know them.

**FindInterfaceAt goes back to the surface.** Height added before with `AddZDrivePosition` is set
to zero (one cleanroom guide says the stage "will reset to the interface location"). A note says
how far the drive stood from the surface; for an array that finds the interface anew for every
structure that is what is wanted.

**InvertZAxis** is stored and compared with the objective the page names. When the two do not fit,
x and z are turned together in one place (section 2) and one note says so; there is no warning and
no special case for particular kinds of job. The value that counts is the one in force when a line
is written or the z-drive moves; the note is given then, and points at the `InvertZAxis` line in
force (at the line of first use when the script has none). The note does not simply tell the
reader to change the value: it says that this is right only for a job that was made for the other
value, because a job that builds with negative z-drive steps would be turned upside down by it.

**A negative FindInterfaceAt** is replaced by 0 with a warning; with the axes turned it is kept,
with a note, because there it is what starts the job inside the glass. Which of the two applies is
decided where the value is first used (the next `Write` or `WriteText`), because the `InvertZAxis`
line may stand after the `FindInterfaceAt` line; a value that is never used is judged at the next
`FindInterfaceAt` or at the end of the job. What a real machine does with a negative value is not
documented, and it may take 0 instead: check it on your machine, and use a positive `ZOffset` to
start inside the glass if yours refuses the value.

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
are not added; the height is TextPositionZ minus the FindInterfaceAt value plus the z-drive sum
(turned like the z of a point when the axis is turned). Without LineSpacingY,
lines are 1.5 font sizes apart.

**PiezoGoto (B).** In GalvoScanMode a point is counted from the piezo position. A `PiezoGotoX` or
`PiezoGotoY` before anything is written only says where the piezo starts, for example in the
middle of its range, as many headers do: the job is not shifted by it (a routine note). After the
first exposure, whatever is written lands shifted in x and y by how far the piezo has moved since
then, like after a stage move (so an equal and opposite piezo move cancels a GalvoXOffset); a note
says so where the first shifted line is written. The piezo starts at 0 and is set back to 0 by
`GalvoScanMode` (one source). In PiezoScanMode the position is only stored. `PiezoGotoZ` is only
stored in both modes: the next point sets z again.

**Lines that look like a slip** get a word instead of silence: a line whose points are all the
same place (note: nothing is written there), `PowerScaling 0` (warning: every power becomes 0), a
value after `ZDrivePosition` (warning), a `PiezoGotoZ` in GalvoScanMode (note: the z of the points
is not shifted), and a line written in GalvoScanMode with a `ScanSpeed` above 100000 µm/s (note,
once per job: is that meant?). The last number is the recommended maximum that one public text
names, 100 mm/s, for the 25x objective (for the other objectives no public value was found), and
the end of the public starting values; the simulator writes with the speed as given and the
machine may accept more.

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
main script), `message`, `hint`, and a stable `code`. A line that the text of a message cites carries
its file when that is not the file the message stands in ("line 7 of move.gwl", "line 2 of the main
script"). A note about the housekeeping of an ordinary header also has `routine: true`: a command
that is not simulated and would not change the print (`not-simulated`), the start values that were
assumed (`assumed-settings`), a loop counter that was not declared (`for-counter`), a piezo position
set before anything is written (`piezogoto-start`, and `piezogoto-z` in a header), a sign in front of
a variable in a point (`point-sign`). Warnings, errors and notes about the geometry never carry it.

Errors a beginner makes, with their codes: a point with the wrong number of values
(`point-columns`), a calculation or a decimal comma in a point (`point-expression`,
`decimal-comma`), a semicolon at the end of a point line (`semicolon`), an unknown command
(`unknown-command`; a near name is offered only when the line could be that command), an
undefined variable (`undefined-variable`), `set` without `var` (`set-undefined`), a missing or
extra `end` (`missing-end`, `end-without-block`), points never followed by Write
(`points-without-write`, a warning), LaserPower above 100 (`laserpower-range`), a `while` that
never ends (`endless-loop`), an include that does not exist (`include-missing`), a
quoted include name (`include-quotes`), `=` in place of `==` (`single-equals`), `else if`
(`else-if`), a comment that starts with `//` or `#` (`bad-comment`), a value given with `=`
(`command-equals`), a unit after a value, joined to it or after a blank (`bad-number`), a comma
that joins two variables or two values (`comma-separator`), two statements on one line, such as
`if $a == 1 Write end` (`two-statements`), a `...` copied from an example (`ellipsis`).

Messages that are not errors, with their codes: x and z are turned (`axis-turned`, note), the
interface search brought the z-drive back (`interface-resets-zdrive`, note), a negative
FindInterfaceAt (`interface-negative`, warning, or note when the axes are turned), a limit of the
simulator (`step-limit`, `event-limit`, warnings), a line skipped in lenient mode
(`unknown-command-skipped`, warning), a minus sign from a text document (`bad-minus`, warning), a
`%` that was probably meant as an operator (`percent-comment`, note), a piezo move that shifts
what follows (`piezogoto-shift`, note), a line of no length (`zero-length`, note),
`PowerScaling 0` (`powerscaling-zero`, warning), a value after ZDrivePosition
(`zdriveposition-value`, warning), a PiezoGotoZ in GalvoScanMode (`piezogoto-z`, note), a ScanSpeed
above every public value (`galvo-speed`, note).

---

## 6. For builders

```
GWL.run(source, opts) -> { ok, events, problems, log, variables, settings, stats, assumed, stoppedAt,
                           invertZAxis, usesZDrive, axisTurned, whole }
```

`opts` (all optional):

* `files: { name: text }` for `include`. A name matches exactly; then without regard to capitals
  and to `\` or `/`; then by the file name alone, without folders and drive letter and whatever the
  capitals (of several such files, the one with the same capitals, else the first).
* `lenient: true` (Free play): a line with an unknown command name is skipped with the warning
  `unknown-command-skipped`, whatever values follow the name, and the run goes on; only a line with
  a `=`, `<` or `>` outside a quoted text (it would set a variable or steer the job) stays the
  error `unknown-command`. Any other value of the option, and the default: every line with an
  unknown name is that error. Everything else is as strict as without it.
* `machine: { referencePowerMw: 50, fieldDiameter, configuration }`. `fieldDiameter` (µm) switches
  the scan-field warning on. `configuration` ("dip-in" or "oil") tells the interpreter which
  objective is in use: only then can it turn x and z when InvertZAxis does not fit (section 2).
* `limits: { maxEvents: 200000, maxSteps: 10000000, maxWork: 600000000, maxPoints: 2000000, maxLoopPasses: 100000, maxLog: 5000, maxProblems: 200 }`.
  Also `maxCountMs` (2000): the time the count of a job beyond `maxEvents` or `maxPoints` may take (section 4).
* `settings: { ... }` start values that replace those of `GWL.defaults()`; `name` for the main file.

Result:

* `ok` is false when there is at least one error. Warnings and notes never make it false. A limit
  of the simulator is a warning: it ends the run, but `ok` stays true.
* `stoppedAt` is `{ line, file, mainLine, code }` when the run ended early, otherwise null. `code`
  is the code of the problem that ended it ("step-limit" for the steps and "event-limit" for the
  events and the points, the simulator's limits; otherwise the code of an error); `mainLine` is the line of the main script. The events up
  to the stop are in `events` in both cases.
* `problems`: `{ level, line, file, message, hint, code, mainLine }`. `mainLine` is the line of the
  main script that was running (for a problem inside an included file: the include line). Some
  carry more: `routine: true` (section 5); `command`, the name as written, on `not-simulated` and
  `unknown-command-skipped`; `path` (as written) and `wanted` (the file name alone) on
  `include-missing`, for a page that offers to add the file; `more` on `axis-turned` (the reasons
  behind its two sentences); `afterStop: true` on a problem found beyond the part of the job that
  is kept (section 4).
* `invertZAxis`: `{ set, value, line, atFirstExposure }`. `set` says whether an InvertZAxis line
  ran; `value` is the value in force at the end (0 when never set); `line` is the line of the main
  script that set it last, or null. `atFirstExposure` is the value in force where the job first
  writes with the laser on (0 or 1; a line or a point with power 0 is a move and does not count; a
  first exposure beyond the kept part counts), or null when the job exposes nothing. It is the
  value a page should read to tell which machine a job was written for: `value` can come from a
  line after the last Write.
* `whole`: null for a job that was kept whole. For a job that met the limit of events or points
  (section 4): `{ complete, paths, dots, dark, points, pathLength, writeSeconds, stagePositions, bounds,
  drawn: { paths, dots, dark, points, pathLength, writeSeconds, stagePositions, top, height, share,
  loops: [{ line, file, pass, of }] }, error }`. The first numbers are those of the whole job (lower
  bounds when `complete` is false), `drawn` those of the part that is kept: `share` is its share of
  the job by path length (by exposures when nothing has a length), `height` the height of its last
  exposure above the glass, `top` its highest, `loops` the passes of the loops the stop lies in,
  outermost first. `paths`, `dots`, `dark` and `pathLength` count as in `stats` (a line with power 0
  is not a written line), `bounds` holds what is exposed, `writeSeconds` is the time with the laser on, without jumps, stage moves and waiting. `error` is
  `{ line, file, mainLine, code }` when the count ended at an error further on. The same object is
  `events.whole` (not enumerable), so that a consumer that is handed the events alone can tell that
  they are a part of the job.
* `usesZDrive`: true when an AddZDrivePosition with a value other than 0 ran.
* `axisTurned`: true when the job was read with x and z turned (the note `axis-turned`).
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
* `stats`: `{ lines, points, paths, pathLength, dots, dark, textPaths, steps, events, files }`; `lines`
  counts the lines of the main script, `points` the points of all path events plus the dots.
  `paths` and `dots` count what is written: lines and points with a laser power above 0 somewhere
  on them. Those with power 0 all along are moves with the laser off; they stay events (the focus
  travels there) and are counted in `dark`. `pathLength` (µm) is the length with the laser on.
* `assumed`: `[{ name, value, line, file }]`, the start values that were used without being set.

Events, in execution order. Every event has `type`, `index`, `line`, `file` and `mainLine`.

| type | fields |
|---|---|
| `path` | `points [[x, y, z], ...]`, `power`, `powerMw`, `speed`, `scan`, `stage [sx, sy]`, `text`, `length`, `firstLine`; with LineNumber above 1 also `copy` (1 to n) and `of`; what the script said about z, when it said something: `turned: true` and `invertZAxis` (the value in force) when x and z are turned, `zOffset` when ZOffset is not 0 (not on text), `interfaceAt` when the FindInterfaceAt value in force is not 0 |
| `dot` | `at [x, y, z]`, `power`, `powerMw`, `exposure` (ms), `scan`, `stage`, `firstLine`, and `turned`, `invertZAxis`, `zOffset`, `interfaceAt` as on a path |
| `stage` | `from [sx, sy]`, `to [sx, sy]` on the sample, `velocity` (the StageVelocity in force, or null); with the axes turned also `turned: true` and `written [dx, dy]`, the move in the numbers of the script |
| `interface` | `at` (the FindInterfaceAt value as it is used: 0 for a negative one that was replaced, the negative value when the axes are turned), `stage` |
| `zdrive` | `by` and `position` (the sum since the interface was found) in the frame of the picture: positive is away from the substrate, whatever the sign in the script; `written`, the number the script wrote; `away`, true when the step leads away from the substrate |
| `wait` | `seconds`; for Pause: `seconds: 0, pause: true` |
| `message` | `text`; for a binary block file also `placeholder: true`, `path`, `stage` |
| `setting` | `name`, `value` (a key of `settings` and its new value) |

x and y are in µm relative to `stage`, with the offsets already added. `stage` is where the origin
of the points lies on the substrate: the stage position, plus, in GalvoScanMode, how far the piezo
has moved since the first exposure (a PiezoGoto before that shifts nothing). World position =
point + `stage`. In GalvoScanMode x and y are also the
distance from the optical axis. **z is the height above the substrate surface**: z + ZOffset minus the
FindInterfaceAt value **plus the z-drive sum**, or, with the axes turned, the z-drive sum plus the
FindInterfaceAt value minus (z + ZOffset); x is then turned as well (section 2). The turn is already
in the numbers, those of `stage` included: a consumer must not add the `zdrive` events again and must
not mirror anything. `settings.StageX`, `XOffset` and `PiezoX` stay the numbers of the script. To show a z-drive step, print
`written` and say the direction from `away` ("0.5 µm away from the glass"). `line` of a path is the line of its `Write`; `firstLine` is the line of its first point.
`power` is in % of the reference power, after PowerScaling: one number, or one value per point
when a point of the path carried a fourth value. `turned`, `zOffset` and `interfaceAt` change no
number: they let a consumer say why an exposure lies where it lies ("ZOffset 3 puts the start of
this job 3 µm below the surface") without guessing.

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
