/*
 * gwl.js: an interpreter for a TEACHING SUBSET of GWL, the "General Writing
 * Language" of Nanoscribe's two-photon printers.
 *
 * This is a teaching simulation. It is not Nanoscribe's software and it does
 * not claim to behave like NanoWrite or DeScribe in every detail. What it does
 * follows the fact-checked research in data/gwl.json (public sources only);
 * where the research says "not known", the interpreter takes the behaviour that
 * research recommends for a simulator and says so in a note. The reference for
 * people is assets/lab/GWL-SUBSET.md.
 *
 * Pure logic, no DOM. Classic script: window.GWL in a page, module.exports
 * under node.
 *
 *   GWL.run(source, opts)   -> { ok, events, problems, log, variables, settings, stats, assumed, stoppedAt,
 *                                invertZAxis, usesZDrive, axisTurned, whole }
 *                              opts: { files, lenient, machine: { referencePowerMw, fieldDiameter, configuration }, limits, settings, name }
 *   GWL.tokenize(text)      -> one array per line of { text, kind } (lossless: the texts of a line joined give the line back)
 *   GWL.reference           -> [{ name, form, unit, grade, group, summary, note }]
 *   GWL.unsupported         -> [{ name, reason, kind }]
 *   GWL.defaults()          -> the modal state a run starts with
 *   GWL.font.strokes(text, size) -> the polylines of the simulator's own letters
 */
(function (root) {
  "use strict";

  var VERSION = "1.3";      /* 1.1: one z axis (axis-turned), limits as warnings, opts.lenient, includes by file name, routine notes;
                               1.2: beyond the limit of kept events the rest of the job is counted (result.whole), messages name the file of a line,
                               the note on the turned axis is two sentences with its reasons in `more`, exposures carry the z facts of the script;
                               1.3: an InvertZAxis that does not fit the objective turns x together with z (half a turn about y), the stage move in x too */

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */

  function show(v) {
    if (typeof v !== "number") return String(v);
    if (!isFinite(v)) return String(v);
    var r = Math.round(v);
    if (Math.abs(v - r) < 1e-9 && Math.abs(v) < 1e15) return String(r === 0 ? 0 : r);
    var s = v.toPrecision(8);
    if (s.indexOf("e") >= 0) return String(parseFloat(s));
    return s.replace(/0+$/, "").replace(/\.$/, "");
  }

  /* typing errors between two words: a wrong, missing or extra letter counts 1, and so do two swapped neighbours */
  function editDistance(a, b) {
    var m = a.length, n = b.length, i, j, old = [], prev = [], cur = [], t;
    if (!m) return n;
    if (!n) return m;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        t = prev[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1);
        if (prev[j] + 1 < t) t = prev[j] + 1;
        if (cur[j - 1] + 1 < t) t = cur[j - 1] + 1;
        if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1) && old[j - 2] + 1 < t) t = old[j - 2] + 1;
        cur[j] = t;
      }
      t = old; old = prev; prev = cur; cur = t;
    }
    return prev[n];
  }

  /* the entry of `list` that is closest to `word` (compared in lower case), or null */
  function nearest(word, list) {
    var w = String(word).toLowerCase(), best = null, bestD = 1e9, i, d, c;
    var limit = w.length <= 4 ? 1 : Math.min(3, Math.max(2, Math.floor(w.length / 3)));     /* a short word is near only when one letter differs */
    for (i = 0; i < list.length; i++) {
      c = list[i].toLowerCase();
      if (c === w) continue;
      d = editDistance(w, c);
      if (d < bestD) { bestD = d; best = list[i]; }
    }
    if (bestD <= limit) return best;
    for (i = 0; i < list.length; i++) {            /* a longer name that starts with the word */
      c = list[i].toLowerCase();
      if (w.length >= 4 && c !== w && c.indexOf(w) === 0) return list[i];
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* the reference: every supported command and keyword                  */
  /* ------------------------------------------------------------------ */

  var REF = [];                         /* GWL.reference */
  var CMD = Object.create(null);        /* lower-case name -> definition of a command */
  var CHECK = " Check this on your machine.";

  /* arg: "none" | "num" | "text" | "notext" (no effect, optional text) | "noeffect" */
  function cmd(name, arg, unit, grade, group, form, summary, note) {
    var d = { name: name, arg: arg, unit: unit, grade: grade, group: group, form: form || name, summary: summary, note: note || "" };
    CMD[name.toLowerCase()] = d;
    REF.push({ name: name, form: d.form, unit: unit, grade: grade, group: group, summary: summary, note: d.note });
  }
  function ref(name, unit, grade, group, form, summary, note) {
    REF.push({ name: name, form: form, unit: unit, grade: grade, group: group, summary: summary, note: note || "" });
  }

  /* --- the language --- */
  ref("%", "", "A", "language", "% remark",
    "Starts a comment: everything from % to the end of the line is ignored.", "");
  ref("x y z", "µm; power in %", "A", "points", "<x> <y> <z> [<power>]",
    "Adds one point to the list of the next trajectory; nothing is exposed until Write.",
    "Each value is a number or a $variable, not a calculation; spaces or tabs stand between them. A sign may stand in front of a variable (-$x); anything longer is worked out with set on a line before. To switch the power at a place, write that point twice, with the old and the new power. A fourth value is a laser power for this point; it is used after PowerValuesOn and ignored after PowerValuesOff. Whether a real machine reads it when the script sets neither is not public: the simulator uses it and says so.");
  cmd("Write", "none", "", "A", "points", "Write",
    "Exposes the points collected so far, as one polyline in ContinuousMode or as single spots in PulsedMode, and empties the list.",
    "A Write with no points does nothing. Points that never get a Write are not drawn; the simulator warns.");
  ref("var", "", "A", "variables", "var $name = <expression>",
    "Creates a variable with a start value; included files can read and change it.",
    "Defining a name again simply overwrites it. for and if blocks do not open a new scope.");
  ref("local", "", "A", "variables", "local $name = <expression>",
    "Creates a variable that exists only in the file it is written in.", "");
  ref("set", "", "A", "variables", "set $name = <expression>",
    "Gives a new value to a variable that already exists.",
    "On an unknown name the simulator stops with an error; what the real software does is not documented.");
  ref("for", "", "A", "flow", "for $i = <a> to <b> [step <s>] ... end",
    "Repeats the lines up to its end while the counter runs from a to b; b itself is included and the step is 1 unless given.",
    "Limits and step are worked out once, when the loop starts. The end test has a small tolerance so that a loop over fractions reaches its last value (the simulator's choice). A negative step counts down (one printed public script). There, too, the simulator includes the end value; that is an inference from the loops that count up.");
  ref("to", "", "A", "flow", "for $i = <a> to <b>", "Separates the start value from the end value in a for line.", "");
  ref("step", "", "A", "flow", "for $i = <a> to <b> step <s>", "Sets how much the counter of a for loop changes after each pass.", "");
  ref("if", "", "A", "flow", "if <condition> ... [elif <condition> ...] [else ...] end",
    "Runs the lines of the first branch whose condition is true.", "");
  ref("elif", "", "A", "flow", "elif <condition>", "Tests a further condition when the ones before it in the same if were false.", "");
  ref("else", "", "A", "flow", "else", "Starts the branch of an if that runs when no condition was true.", "");
  ref("while", "", "B", "flow", "while <condition> ... end",
    "Repeats the lines up to its end as long as the condition is true.",
    "Known from one written description only; no real script with it was found. The simulator stops a loop after a large number of passes so that a page cannot hang." + CHECK);
  ref("break", "", "B", "flow", "break", "Leaves the innermost for or while loop at once.",
    "Known from one written description only." + CHECK);
  ref("continue", "", "B", "flow", "continue", "Skips the rest of this pass and goes on with the next pass of the innermost loop.",
    "Known from one written description only." + CHECK);
  ref("end", "", "A", "flow", "end", "Closes the nearest open for, while or if.", "");
  ref("include", "", "A", "files", "include <file name>",
    "Runs another GWL file at this place; variables made with var and all settings carry over in both directions.",
    "The name is written without quotation marks, may contain spaces and uses backslashes for folders; variables cannot be used in it. The simulator has no folders: it looks the file up by its name alone, whatever the folders, the drive letter and the capitals, among the files that were given to it with the job. Binary block files (*.gwlb) cannot be read: they are shown as a placeholder.");
  ref("and", "", "A", "conditions", "<condition> and <condition>", "True when both conditions are true.", "");
  ref("or", "", "A", "conditions", "<condition> or <condition>", "True when at least one of the two conditions is true.", "");
  ref("not", "", "B", "conditions", "not <condition>", "Turns a condition into its opposite.",
    "Known from the description only; not seen in a real script." + CHECK);

  /* --- functions --- */
  var FUNCS = Object.create(null);
  function fn(name, arity, grade, form, summary, note) {
    FUNCS[name] = { arity: arity, grade: grade };
    ref(name, "", grade, "functions", form, summary, note);
  }
  var ONE_SCRIPT = "Seen in one printed script only." + CHECK;
  var PRINTED_SCRIPT = "Seen in one printed public script.";
  fn("sin", 1, "A", "sin(x)", "Sine of an angle given in radians.", "There is no built-in pi: define it as a number.");
  fn("cos", 1, "A", "cos(x)", "Cosine of an angle given in radians.", "There is no built-in pi: define it as a number.");
  fn("tan", 1, "B", "tan(x)", "Tangent of an angle given in radians.", ONE_SCRIPT);
  fn("abs", 1, "B", "abs(x)", "The value without its sign.", PRINTED_SCRIPT);
  fn("sqrt", 1, "B", "sqrt(x)", "Square root.", PRINTED_SCRIPT);
  fn("pow", 2, "B", "pow(base, exponent)", "The base raised to the exponent.", ONE_SCRIPT);
  fn("mod", 2, "B", "mod(a, b)", "Remainder of a divided by b; b need not be a whole number.",
    PRINTED_SCRIPT + " For a negative a the simulator returns a value between 0 and b; the real sign rule is not known.");
  fn("floor", 1, "B", "floor(x)", "Rounds down to a whole number.", ONE_SCRIPT);
  fn("ceil", 1, "B", "ceil(x)", "Rounds up to a whole number.", PRINTED_SCRIPT);
  fn("min", 2, "B", "min(a, b)", "The smaller of two values.", PRINTED_SCRIPT);
  fn("max", 2, "B", "max(a, b)", "The larger of two values.", "The counterpart of min. No public script uses it: it is an addition of the simulator." + CHECK);

  /* --- power and exposure --- */
  cmd("LaserPower", "num", "%", "A", "power", "LaserPower <value>",
    "Sets the laser power as a percentage (0 to 100) of the power scale, for everything written afterwards.",
    "Power at the sample = reference power x PowerScaling x LaserPower / 100. The reference is a calibration of each machine (50 mW on a Photonic Professional GT according to two papers; one group reports 68 mW).");
  cmd("PowerScaling", "num", "", "A", "power", "PowerScaling <factor>",
    "Stretches the power scale that LaserPower refers to; 1.0 is the default, 1.5 with LaserPower 100 gives 150 % of the calibrated power.", "");
  cmd("MultLaserPower", "num", "", "B", "power", "MultLaserPower <factor>",
    "Multiplies the current LaserPower by a factor.",
    "The meaning rests on one general sentence and on one slicer that writes it after every LaserPower line." + CHECK);
  cmd("PowerValuesOn", "none", "", "A", "power", "PowerValuesOn",
    "From here on the fourth value of a point line is used as the laser power of that point.",
    "The state when a job starts is not documented. How the power changes between two points of a line is not confirmed either (one slicer author says: linearly).");
  cmd("PowerValuesOff", "none", "", "A", "power", "PowerValuesOff",
    "From here on a fourth value in a point line is ignored.", "");
  cmd("ScanSpeed", "num", "µm/s", "A", "speed and mode", "ScanSpeed <value>",
    "Sets how fast the focus travels along a line in ContinuousMode.",
    "Writing time of a line = length / ScanSpeed. A higher speed means less exposure per length.");
  cmd("GalvoScanMode", "none", "", "A", "speed and mode", "GalvoScanMode",
"The x and y of the points are steered by the galvo mirrors around the optical axis at (0,0); z is moved by the piezo.",
    "The usable field depends on the objective (one cleanroom splits structures above 200 µm diameter at 63x, 400 µm at 25x, 800 µm at 10x). Switching to this mode sets the piezo position to (0,0,0) according to one source.");
  cmd("PiezoScanMode", "none", "", "A", "speed and mode", "PiezoScanMode",
"All three coordinates of the points are moved by the piezo stage; valid values run from 0 to 300 µm on each axis.",
    "Piezo writing is slow: the two public sources that name a speed use 100 and 200 µm/s. What the machine does with a coordinate outside the range is not public; the simulator warns.");
  cmd("ContinuousMode", "none", "", "A", "speed and mode", "ContinuousMode",
    "The points before a Write are joined into one line that is written with the laser on, at ScanSpeed.", "");
  cmd("PulsedMode", "none", "", "A", "speed and mode", "PulsedMode",
    "Every point is exposed on its own for ExposureTime, with the laser off in between.",
    "Printed jobs use one point per Write. With several points before one Write the simulator exposes each programmed point; on a real machine the result also depends on ConnectPointsOn / ConnectPointsOff.");
  cmd("ExposureTime", "num", "ms", "B", "speed and mode", "ExposureTime <value>",
    "Sets how long each point is exposed in PulsedMode.",
    "The command is in four independent sources, the unit (milliseconds) is stated by one only." + CHECK);

  /* --- several lines per programmed line --- */
  cmd("LineNumber", "num", "", "B", "lines", "LineNumber <n>",
    "Writes n lines for every programmed line, to thicken it or to make a grating; it stays in force until set back to 1.",
    "Where exactly the extra lines go is not described anywhere. The simulator draws them side by side in the x-y plane, LineDistance apart and centred on the programmed line (so with an even n the programmed line itself is not written). This drawing is an assumption." + CHECK);
  cmd("LineDistance", "num", "nm", "A", "lines", "LineDistance <value>",
    "Sets the spacing of the lines made by LineNumber, in nanometres (not micrometres).", "");
  cmd("PolyLineMode", "num", "", "B", "lines", "PolyLineMode <0|1|2>",
    "Chooses on which side of the programmed line the LineNumber lines lie; 2, the default, means centred.",
    "Only mode 2 is drawn. Which side modes 0 and 1 mean is not explained in any public source, so the simulator draws them like mode 2 and warns.");

  /* --- where things land --- */
  cmd("XOffset", "num", "µm", "A", "position", "XOffset <value>", "Sets a shift that is added to the x value of every following point.", "In GalvoScanMode this moves the pattern inside the scan field; the stage stays where it is.");
  cmd("YOffset", "num", "µm", "A", "position", "YOffset <value>", "Sets a shift that is added to the y value of every following point.", "");
  cmd("ZOffset", "num", "µm", "A", "position", "ZOffset <value>", "Sets a shift that is added to the z value of every following point.", "It moves the points, not the interface: height above the substrate = z + ZOffset - the FindInterfaceAt value. When InvertZAxis does not fit the objective, x and z count the other way round, and a positive ZOffset starts the job that far inside the substrate (an inference: see InvertZAxis).");
  cmd("AddXOffset", "num", "µm", "A", "position", "AddXOffset <value>", "Changes the current XOffset by the given amount, which may be negative.", "");
  cmd("AddYOffset", "num", "µm", "A", "position", "AddYOffset <value>", "Changes the current YOffset by the given amount, which may be negative.", "");
  cmd("AddZOffset", "num", "µm", "A", "position", "AddZOffset <value>", "Changes the current ZOffset by the given amount, which may be negative.", "");
  cmd("GalvoXOffset", "num", "µm", "B", "position", "GalvoXOffset <value>",
    "Shifts the x value of every following point inside the scan field, in GalvoScanMode only; it adds to XOffset.",
    "It can be set together with PiezoGotoX: a shift of one is taken back by an equal and opposite shift of the other (an inference: a point is counted from the piezo position). The structure then stays where it was and is written in another part of the field, away from a vignetted edge. That it adds to XOffset is an inference." + CHECK);
  cmd("GalvoYOffset", "num", "µm", "B", "position", "GalvoYOffset <value>",
    "Shifts the y value of every following point inside the scan field, in GalvoScanMode only; it adds to YOffset.", "See GalvoXOffset." + CHECK);
  cmd("MoveStageX", "num", "µm", "A", "position", "MoveStageX <distance>",
    "Moves the motorised stage by a distance in x without writing, so that everything written afterwards lands displaced by it.",
    "The stage is accurate to micrometres, not nanometres. Only the effect on where structures land is documented, not the sign of the physical motion. When InvertZAxis does not fit the objective, the simulator lets the move count the other way round, like the x of the points: that rests on one hint only." + CHECK);
  cmd("MoveStageY", "num", "µm", "A", "position", "MoveStageY <distance>",
    "Moves the motorised stage by a distance in y without writing, so that everything written afterwards lands displaced by it.", "");
  cmd("StageGotoX", "num", "µm", "B", "position", "StageGotoX <coordinate>",
    "Moves the stage to an absolute x position; offsets play no role.",
    "Unit (µm) and origin ((0,0) = centre of the sample position) are assumed; 'ignores offsets' is stated by one source." + CHECK);
  cmd("StageGotoY", "num", "µm", "B", "position", "StageGotoY <coordinate>",
    "Moves the stage to an absolute y position; offsets play no role.",
    "Unit (µm) and origin ((0,0) = centre of the sample position) are assumed; 'ignores offsets' is stated by one source." + CHECK);
  cmd("CenterStage", "none", "", "A", "position", "CenterStage", "Moves the stage back to the centre (0,0) of the sample position.", "");
  cmd("PiezoGotoX", "num", "µm", "B", "position", "PiezoGotoX <coordinate>",
    "Moves the piezo to an absolute x position (0 to 300) without writing.",
    "'Ignores offsets' is stated by one source. That the move shifts where the galvo field lies on the substrate follows from the description of GalvoScanMode; in the simulator later lines land shifted by it, like after a stage move. A PiezoGotoX before anything is written only says where the piezo starts (for example in the middle of its range): the job is not shifted by it." + CHECK);
  cmd("PiezoGotoY", "num", "µm", "B", "position", "PiezoGotoY <coordinate>",
    "Moves the piezo to an absolute y position (0 to 300) without writing.",
    "See PiezoGotoX." + CHECK);
  cmd("PiezoGotoZ", "num", "µm", "B", "position", "PiezoGotoZ <coordinate>",
    "Moves the piezo to an absolute z position (0 to 300) without writing.",
    "The next point sets z again, so the simulator only stores this position and says so in a note." + CHECK);
  cmd("AddZDrivePosition", "num", "µm", "A", "interface", "AddZDrivePosition <distance>",
    "Moves the microscope's z-drive by a distance; positive values lift the writing position away from the substrate when InvertZAxis fits the configuration.",
    "Used to print higher than the 300 µm of the piezo, or slice by slice with all points at z = 0. The direction for dip-in is stated for InvertZAxis 1. With InvertZAxis 0 on a dip-in objective x and z count the other way round (an inference, see InvertZAxis): every layer at z = 0, AddZDrivePosition -$dz after each layer, and the positive total to come back. The simulator follows both when it knows the configuration, and shows each step with the number of the script and its direction in words.");
  cmd("FindInterfaceAt", "num", "µm", "A", "interface", "FindInterfaceAt <z>",
    "Searches the substrate surface and calls its height <z>; a point then lies z + ZOffset - <z> above the surface.",
    "DeScribe writes 0.5 so that the first layer starts half a micrometre inside the substrate and the part sticks. The finder goes back to the surface: a z-drive position set before with AddZDrivePosition is lost. The value should not be negative: the simulator takes 0 instead (its own rule). The one exception is a job whose axes are turned (see InvertZAxis): there a positive value lifts the job off the glass and a negative one starts it inside, so the negative value is kept.");
  cmd("InvertZAxis", "num", "", "A", "interface", "InvertZAxis <0|1>",
    "Tells the machine on which side of the substrate the objective is: 1 for dip-in (DiLL) printing, 0 for oil immersion.",
    "With the matching value, growing z leads away from the substrate into the resist in both configurations (an inference). With the other value the simulator turns the job by half a turn about the y axis: x and z count the other way round together, y stays. So nothing is mirrored: a right-handed spiral stays right-handed. (Two public tools say that x is inverted together with z.) This holds for the points, the offsets, the text strokes, the FindInterfaceAt value, AddZDrivePosition and MoveStageX; for MoveStageX there is one hint only. Positive z then leads towards the substrate and into it, and negative z-drive steps lead away from it: that follows from the geometry of the machine, because the command says on which side of the substrate the objective is (an inference). A dip-in job can be written like that with InvertZAxis 0: every layer at z = 0, AddZDrivePosition -$dz after each layer." + CHECK);

  /* --- text --- */
  cmd("WriteText", "text", "", "B", "text", "WriteText \"<text>\" [# (<value>, ...)]",
    "Writes text onto the sample as lines, with its own power, speed and size settings.",
    "The letter shapes and the exact anchoring are not public: the simulator uses its own single-stroke letters with the capital height equal to TextFontSize, puts the first letter of the last text line at the text position and does not add the X/Y/Z offsets. An approximation." + CHECK);
  cmd("TextPositionX", "num", "µm", "B", "text", "TextPositionX <value>", "Sets the x position of the text.", "Described as the position of 'the first letter of the last line'." + CHECK);
  cmd("TextPositionY", "num", "µm", "B", "text", "TextPositionY <value>", "Sets the y position of the text.", "Described as the position of 'the first letter of the last line'." + CHECK);
  cmd("TextPositionZ", "num", "µm", "B", "text", "TextPositionZ <value>", "Sets the z position of the text.", "Like a point, the text lies TextPositionZ - the FindInterfaceAt value above the surface; ZOffset is not added." + CHECK);
  cmd("TextFontSize", "num", "µm", "A", "text", "TextFontSize <value>", "Sets the height of capital letters; the default is 5 according to one source.", "");
  cmd("TextLaserPower", "num", "%", "A", "text", "TextLaserPower <value>", "Sets the laser power used for text, independent of LaserPower.", "Text always uses a PowerScaling of 1.0. The simulator starts with its own value.");
  cmd("TextScanSpeed", "num", "µm/s", "A", "text", "TextScanSpeed <value>", "Sets the writing speed used for text, independent of ScanSpeed.", "");
  cmd("LineSpacingY", "num", "µm", "B", "text", "LineSpacingY <value>",
    "Sets how far the next text line is shifted in y at a line break (\\n); negative values put it below.",
    "One description and one screenshot." + CHECK);

  /* --- messages and pauses --- */
  cmd("MessageOut", "text", "", "A", "messages", "MessageOut \"<text>\" [# (<value>, ...)]",
    "Writes a line of text into the message log.", "Values are inserted printf-style: %d, %u, %05d, %f, %.0f, %.1f, %1.2f. The simulator prints a placeholder without a value as it stands.");
  ref("ShowVar", "", "A", "messages", "ShowVar $name", "Writes the name and the value of a variable into the message log.", "");
  cmd("Wait", "num", "s", "A", "messages", "Wait <seconds>", "Lets the job rest for the given number of seconds.", "");
  cmd("Pause", "none", "", "A", "messages", "Pause", "Stops the job until the user chooses to continue or to abort.", "The simulator notes the pause and goes on.");
  cmd("NewStructure", "none", "", "A", "messages", "NewStructure", "Marks the start of a structure; the Skip button of the machine jumps to the next such mark.", "No effect on the geometry.");

  /* --- settings accepted and stored --- */
  cmd("PiezoSettlingTime", "num", "ms", "A", "stored", "PiezoSettlingTime <value>",
    "Sets how long the machine waits between switching the laser off at one line and on at the next.", "One public source recommends 100 to 500 ms for piezo printing. Stored and shown; it does not change the geometry in the simulator.");
  cmd("GalvoAcceleration", "num", "V/ms² (one source)", "A", "stored", "GalvoAcceleration <value>",
    "Sets the largest acceleration of the galvo mirrors.", "Stored and shown; it does not change the geometry in the simulator. One paper writes the unit as V/s².");
  cmd("StageVelocity", "num", "µm/s", "A", "stored", "StageVelocity <value>",
    "Sets how fast the motorised stage travels between positions.", "Stored; a stage move carries it so that the travel time can be shown.");

  /* --- accepted, one line in the log, nothing in the picture --- */
  var NOFX = "Accepted and logged; nothing changes in the simulated print.";
  cmd("TimeStampOn", "noeffect", "", "A", "no effect", "TimeStampOn", "Adds the time to every message in the machine's log.", NOFX);
  cmd("TimeStampOff", "noeffect", "", "A", "no effect", "TimeStampOff", "Stops adding the time to messages.", NOFX);
  cmd("DebugModeOn", "noeffect", "", "A", "no effect", "DebugModeOn", "Shows the MessageOut and ShowVar lines already when the job is loaded.", NOFX);
  cmd("DebugModeOff", "noeffect", "", "A", "no effect", "DebugModeOff", "Switches the early display of messages off again.", NOFX + " Known from the description only.");
  cmd("SaveMessages", "notext", "", "A", "no effect", "SaveMessages \"<file>\"", "Saves the machine's message log to a file.", NOFX);
  cmd("CapturePhoto", "notext", "", "A", "no effect", "CapturePhoto \"<file>\"", "Saves a picture of the live camera view.", NOFX + " On the machine a short Wait before it avoids blurred pictures.");
  cmd("ShowParameter", "noeffect", "", "A", "no effect", "ShowParameter", "Lists power-adaption and interface-finder parameters in the machine's log.", NOFX);
  cmd("ZDrivePosition", "noeffect", "", "A", "no effect", "ZDrivePosition", "Writes the current z-drive position into the log; it moves nothing.", NOFX + " It takes no value: a number after it is ignored, with a warning (to move the drive use AddZDrivePosition). The simulator prints the height since the interface was found; how the machine words it can differ.");
  cmd("TiltCorrectionOff", "noeffect", "", "A", "no effect", "TiltCorrectionOff", "Switches the tilt correction of the piezo modes off.", NOFX);
  cmd("InterfaceAccuracyHigh", "noeffect", "", "A", "no effect", "InterfaceAccuracyHigh", "Asks the interface finder for its high accuracy.", NOFX);
  cmd("Recalibrate", "noeffect", "", "A", "no effect", "Recalibrate", "Measures the laser power scale again.", NOFX);
  cmd("ConnectPointsOn", "noeffect", "", "A", "no effect", "ConnectPointsOn", "Lets the piezo modes add interpolated points between the programmed ones.", NOFX + " The interpolation is not modelled.");
  cmd("ConnectPointsOff", "noeffect", "", "A", "no effect", "ConnectPointsOff", "Only the programmed points are addressed, nothing in between.", NOFX);
  cmd("PerfectShapeOff", "noeffect", "", "A", "no effect", "PerfectShapeOff", "Switches the trajectory smoothing of the piezo modes off.", NOFX);
  cmd("ResetInterface", "noeffect", "", "A", "no effect", "ResetInterface", "Clears the signal limits set for the interface finder.", NOFX);

  /* ------------------------------------------------------------------ */
  /* recognized, accepted with a note or a warning, not simulated        */
  /* ------------------------------------------------------------------ */

  var UNSUPPORTED = [];
  var UNSUP = Object.create(null);     /* lower-case name -> { name, reason, level, neutral } */
  /* Every command has a reason of its own: what it does on the machine, then what the simulator does instead.     */
  /* level "note": housekeeping, nothing in the print would change; "warning": the print would differ on a machine. */
  /* neutral: the value that changes nothing, so it needs no message.                                               */
  function unsup(name, level, reason, neutral) {
    UNSUP[name.toLowerCase()] = { name: name, reason: reason, kind: "command", level: level, neutral: neutral };
    UNSUPPORTED.push({ name: name, reason: reason, kind: "command" });
  }
  function unsupBehaviour(name, reason) { UNSUPPORTED.push({ name: name, reason: reason, kind: "behaviour" }); }

  unsup("repeat", "warning",
    "It repeats the line that follows, but the two descriptions disagree on how often (n or n + 1 times) and no public job uses it. The simulator runs that line once: write a for loop instead.");
  unsup("PowerValues", "note",
    "It stands beside PowerValuesOn and PowerValuesOff, and whether it takes a value is not clear. Use PowerValuesOn or PowerValuesOff.");
  unsup("MeanderOn", "note",
    "It lets the lines of LineNumber run in alternating directions. The simulator writes them all in the programmed direction; where they lie stays the same.");
  unsup("MeanderOff", "note",
    "It lets all lines of LineNumber run in the same direction, which is what the simulator does anyway.");
  unsup("LineStartMode", "note",
    "It sets how the machine waits before a line or a point is exposed (not in GalvoScanMode). The simulator does not model that wait.");
  unsup("PointDistance", "note",
    "It sets the distance, in nm, of the points the machine puts between programmed points when ConnectPointsOn is in force. The simulator joins the programmed points with straight lines and adds none.");
  unsup("UpdateRate", "note",
    "It sets how often, in Hz, a new position is sent to the piezo (PiezoScanMode with ConnectPointsOn). The simulator does not model how the piezo moves.");
  unsup("PerfectShape", "note",
    "It chooses how exactly the piezo follows a path (0 to 3). The simulated focus follows the programmed path exactly.");
  unsup("PerfectShapeQuality", "note",
    "It asks for the most exact piezo path, at a low speed. The simulated focus follows the programmed path exactly.");
  unsup("PerfectShapeIntermediate", "note",
    "It asks for a piezo path between the most exact and the fastest. The simulated focus follows the programmed path exactly.");
  unsup("PerfectShapeFast", "note",
    "It asks for the fastest and least exact piezo path. The simulated focus follows the programmed path exactly.");
  unsup("psPowerSlope", "note",
    "It sets a slope for the adaption of the laser power (a compensation for aberrations). No confirmed rule for it is public, so the simulator leaves the power as written.");
  unsup("psLoadPowerProfiles", "note",
    "It loads a file of power profiles. The format of such a file is not public, so the simulator leaves the power as written.");
  unsup("psPowerProfile", "note",
    "It selects a stored power profile. What a profile does to the power is not public, so the simulator leaves the power as written.");
  unsup("psPowerProfiles", "note",
    "Another spelling of psPowerProfile in one description: it selects a stored power profile. The simulator leaves the power as written.");
  unsup("DefocusFactor", "warning",
    "It multiplies every z by a factor, to make up for the shift of the focus between media of different refractive index. On the machine this would stretch the heights; the simulator leaves them as written. DefocusFactor 1 changes nothing and is accepted without a message.", 1);
  unsup("InterfacePosition", "warning",
    "It sets the height from which DefocusFactor counts. The simulator applies no defocus factor, so the heights stay as written.");
  unsup("AddDefocus", "warning",
    "It adds a value to the defocus factor. The simulator applies no defocus factor, so the heights stay as written.");
  unsup("MultDefocus", "warning",
    "It multiplies the defocus factor. The simulator applies no defocus factor, so the heights stay as written.");
  unsup("TiltCorrectionOn", "note",
    "It switches on the correction for a tilted substrate (GalvoScanMode has none). The simulated substrate is flat.");
  unsup("MeasureTilt", "note",
    "It measures the tilt of the substrate on a grid of points. The simulated substrate is flat.");
  unsup("ManualTiltX", "note",
    "It sets the tilt correction along x by hand. The simulated substrate is flat.");
  unsup("ManualTiltY", "note",
    "It sets the tilt correction along y by hand. The simulated substrate is flat.");
  unsup("InterfaceMin", "note",
    "It sets a lower limit for the interfaces the interface finder accepts. The simulator always finds its flat surface.");
  unsup("InterfaceMax", "note",
    "It sets an upper limit for the interfaces the interface finder accepts. The simulator always finds its flat surface.");
  unsup("InterfaceAccuracyDefault", "note",
    "It chooses the default accuracy of the interface finder. The simulator always finds its surface exactly.");
  unsup("InterfaceAccuracyLow", "note",
    "It chooses a low accuracy of the interface finder. The simulator always finds its surface exactly.");
  /* Add<setting> and Mult<setting>: the whole family rests on one general sentence */
  "ScanSpeed LaserPower ExposureTime PowerScaling LineNumber LineDistance UpdateRate PointDistance".split(" ").forEach(function (s) {
    unsup("Add" + s, "warning", "It would add its value to " + s + ". How exactly is not confirmed and no real use was found, so the simulator leaves " + s + " as it is. Set the value directly instead.");
  });
  "ScanSpeed ExposureTime PowerScaling LineNumber LineDistance UpdateRate PointDistance XOffset YOffset ZOffset".split(" ").forEach(function (s) {
    unsup("Mult" + s, "warning", "It would multiply " + s + " by its value. How exactly is not confirmed and no real use was found, so the simulator leaves " + s + " as it is. Set the value directly instead.");
  });
  unsup("GotoX", "warning",
    "It moves the piezo or the stage to an x position, depending on the scan mode. How that goes together with the offsets is not confirmed; the simulator moves nothing.");
  unsup("GotoY", "warning",
    "It moves the piezo or the stage to a y position, depending on the scan mode. How that goes together with the offsets is not confirmed; the simulator moves nothing.");
  unsup("PiezoXOffset", "warning",
    "It sets a piezo offset for every x value (PiezoScanMode only). How it goes together with XOffset is not confirmed; the simulator adds nothing. The value 0 is accepted without a message.", 0);
  unsup("PiezoYOffset", "warning",
    "It sets a piezo offset for every y value (PiezoScanMode only). How it goes together with YOffset is not confirmed; the simulator adds nothing. The value 0 is accepted without a message.", 0);
  unsup("PiezoZOffset", "warning",
    "It sets a piezo offset for every z value (PiezoScanMode only). How it goes together with ZOffset is not confirmed; the simulator adds nothing. The value 0 is accepted without a message.", 0);
  unsup("GalvoZOffset", "warning",
    "It sets an offset for every z value in GalvoScanMode. How it goes together with ZOffset is not confirmed; the simulator adds nothing. The value 0 is accepted without a message.", 0);
  unsup("StageScanMode", "warning",
    "It would write by moving the motorised stage; its only description calls it out of date. The simulator keeps the scan mode it has.");
  unsup("LogMode", "note",
    "A piezo mode that writes like ContinuousMode and also keeps a log file for every line. The simulator keeps no such file and stays in the exposure mode it has.");
  unsup("DwellTime", "note",
    "It sets a pause of the laser between two exposures (known from an older machine). The simulator does not add this pause.");
  unsup("SettlingTime", "note",
    "It sets the wait between two lines (ContinuousMode) or two points (PulsedMode). The simulator does not add this wait.");
  unsup("GalvoSettlingTime", "note",
    "It sets a wait, in ms, that lets the galvo mirrors come to rest (PulsedMode). The simulator does not add this wait.");
  unsup("AccelerationTime", "note",
    "It sets the time, in s, over which the laser power is adapted at the start of a line while the piezo speeds up. The simulated focus has its full speed from the first point.");
  unsup("DecelerationTime", "note",
    "It sets the time, in s, over which the laser power is adapted at the end of a line while the piezo slows down. The simulated focus keeps its speed to the last point.");
  unsup("Acceleration", "note",
    "It sets the shape of the power adaption at the start of a line in the piezo modes. The simulated focus has its full speed from the first point.");
  unsup("Deceleration", "note",
    "It sets the shape of the power adaption at the end of a line in the piezo modes. The simulated focus keeps its speed to the last point.");
  unsup("SamplePosition", "warning",
    "It drives to another substrate of a multi-sample holder. The simulator has one substrate and stays on it, so the structures of several samples fall on the same place.");
  unsup("ChooseObjective", "note",
    "It turns the nosepiece of the microscope to another objective. The simulator keeps the objective it was started with.");
  unsup("ManualControl", "note",
    "It opens a window for direct control of the laser on the machine. There is nothing to simulate.");
  unsup("ReloadIni", "note",
    "It reads the settings files of the machine software again. There is nothing to simulate.");
  unsup("StartServerMode", "note",
    "It starts a mode in which the machine software runs the job files another program hands to it. There is nothing to simulate.");
  unsup("StopServerMode", "note",
    "It ends the mode in which the machine software runs the job files another program hands to it. There is nothing to simulate.");
  unsup("TextPointDistance", "note",
    "It sets the distance of the points along the strokes of text. The simulator draws each stroke of a letter as straight lines.");
  unsup("LineSpacingX", "note",
    "It shifts the next line of a text in x at a line break. The simulator shifts text lines in y only (LineSpacingY).");
  unsup("LineSpacingZ", "note",
    "It shifts the next line of a text in z at a line break. The simulator shifts text lines in y only (LineSpacingY).");

  unsupBehaviour("PolyLineMode 0 and 1", "Which side of the programmed line they mean is not explained in public. They are drawn like mode 2 (centred), with a warning.");
  unsupBehaviour("Start-up state of PowerValues", "Not documented. A fourth value is used unless the script says PowerValuesOff, and a note says that this is the simulator's choice.");
  unsupBehaviour("Change of the per-point power along a line", "One slicer author says the machine interpolates linearly between points; nothing else confirms it. The interpreter hands on one power per point and leaves the rest to the dose model.");
  unsupBehaviour("LineNumber on text", "One job sets LineNumber 2 before WriteText; whether the machine applies it to text is not documented. Text is written as single lines.");
  unsupBehaviour("Expressions inside a point line, text in variables", "Not seen in any source. A point line takes numbers and $variables only; a sign in front of a variable (-$x) is taken, with a note that this is the simulator's choice.");
  unsupBehaviour("The z direction when InvertZAxis does not fit the objective", "Public tools say that x is inverted together with z, so the simulator turns the job by half a turn about y. No public source says in words which way z, ZOffset and the z-drive then lead: that follows from the geometry of the machine, an inference, said in a note.");
  unsupBehaviour("Commands the simulator has never heard of", "In a lesson an unknown name is an error. In Free play the line is skipped with a warning, whatever values follow the name, so that a real job with a machine command still runs; only a line that would set a variable or steer the job (with =, < or >) stays an error.");
  unsupBehaviour("Binary files *.gwlb and *.gwlc", "The formats are not public. An include of such a file becomes a placeholder, unless the lesson supplies a text file under that name.");
  unsupBehaviour("Old terminator -999 -999 -999", "Seen in one repository of old files. It is read as Write, with a note; do not use it in new scripts.");
  unsupBehaviour("Machine reactions to errors", "What the real software does with out-of-range coordinates, a missing Write, an undefined variable or a LaserPower above 100 is not documented. Every warning and error here is the simulator's own.");

  var ALL_NAMES = (function () {
    var list = [], k;
    for (k in CMD) list.push(CMD[k].name);
    for (k in UNSUP) list.push(UNSUP[k].name);
    ["var", "local", "set", "for", "if", "elif", "else", "while", "break", "continue", "end", "include", "ShowVar"].forEach(function (n) { list.push(n); });
    return list;
  })();
  /* words from other languages that beginners type */
  /* (a table without the names every object inherits: "constructor" must not find anything here) */
  var ALIASES = (function (words) { var table = Object.create(null), k; for (k in words) table[k] = words[k]; return table; })({ "endif": "end", "endfor": "end", "endwhile": "end", "next": "end", "done": "end", "fi": "end", "wend": "end",
    "elseif": "elif", "elsif": "elif", "print": "MessageOut", "echo": "MessageOut", "printf": "MessageOut", "let": "set",
    "define": "var", "float": "var", "int": "var", "double": "var", "dim": "var", "import": "include", "sleep": "Wait", "delay": "Wait",
    "laser": "LaserPower", "power": "LaserPower", "speed": "ScanSpeed", "text": "WriteText", "movex": "MoveStageX", "movey": "MoveStageY" });

  /* ------------------------------------------------------------------ */
  /* the simulator's own single-stroke letters                           */
  /* ------------------------------------------------------------------ */
  /* A glyph lives on a grid 4 wide and 6 high (6 = capital height).      */
  /* "w|x,y x,y;x,y x,y": optional width, then strokes separated by ';'.  */

  var GLYPH_SRC = {
    "A": "0,0 2,6 4,0;0.67,2 3.33,2",
    "B": "0,0 0,6 3,6 4,5 4,4 3,3 0,3;3,3 4,2 4,1 3,0 0,0",
    "C": "4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1",
    "D": "0,0 0,6 2.5,6 4,4.5 4,1.5 2.5,0 0,0",
    "E": "4,6 0,6 0,0 4,0;0,3 3,3",
    "F": "4,6 0,6 0,0;0,3 3,3",
    "G": "4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,3 2,3",
    "H": "0,0 0,6;4,0 4,6;0,3 4,3",
    "I": "2|1,0 1,6;0,0 2,0;0,6 2,6",
    "J": "0,1 1,0 3,0 4,1 4,6",
    "K": "0,0 0,6;4,6 0,2;1.5,3.5 4,0",
    "L": "0,6 0,0 4,0",
    "M": "0,0 0,6 2,3 4,6 4,0",
    "N": "0,0 0,6 4,0 4,6",
    "O": "1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0",
    "P": "0,0 0,6 3,6 4,5 4,4 3,3 0,3",
    "Q": "1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0;2.5,1.5 4,0",
    "R": "0,0 0,6 3,6 4,5 4,4 3,3 0,3;2,3 4,0",
    "S": "4,5 3,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 1,0 0,1",
    "T": "0,6 4,6;2,6 2,0",
    "U": "0,6 0,1 1,0 3,0 4,1 4,6",
    "V": "0,6 2,0 4,6",
    "W": "0,6 1,0 2,4 3,0 4,6",
    "X": "0,0 4,6;0,6 4,0",
    "Y": "0,6 2,3 4,6;2,3 2,0",
    "Z": "0,6 4,6 0,0 4,0",
    "0": "1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0;1,1.5 3,4.5",
    "1": "3|0,4.5 1.5,6 1.5,0;0,0 3,0",
    "2": "0,5 1,6 3,6 4,5 4,4 0,0 4,0",
    "3": "0,5 1,6 3,6 4,5 4,4 3,3 1.5,3;3,3 4,2 4,1 3,0 1,0 0,1",
    "4": "3,0 3,6 0,2 4,2",
    "5": "4,6 0,6 0,3.5 3,3.5 4,2.5 4,1 3,0 1,0 0,1",
    "6": "4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,2.5 3,3.5 1,3.5 0,2.5",
    "7": "0,6 4,6 1.5,0",
    "8": "1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3 1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3",
    "9": "0,1 1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,3.5 1,2.5 3,2.5 4,3.5",
    " ": "3|",
    ".": "1|0.5,0 0.5,0.5",
    ",": "1.5|1,0.5 1,0 0.3,-1",
    ":": "1|0.5,1 0.5,1.5;0.5,4 0.5,4.5",
    ";": "1.5|1,1.5 1,1 0.3,0;1,4 1,4.5",
    "!": "1|0.5,6 0.5,2;0.5,0 0.5,0.5",
    "?": "0,5 1,6 3,6 4,5 4,4 2,2.5 2,2;2,0 2,0.5",
    "-": "3|0,3 3,3",
    "+": "3|0,3 3,3;1.5,1.5 1.5,4.5",
    "=": "3|0,2 3,2;0,4 3,4",
    "_": "0,0 4,0",
    "/": "0,0 4,6",
    "\\": "0,6 4,0",
    "|": "1|0.5,0 0.5,6",
    "#": "1,0.5 1.6,5.5;2.6,0.5 3.2,5.5;0.2,2 3.8,2;0.4,4 4,4",
    "%": "0,0 4,6;0,4.5 0,6 1.5,6 1.5,4.5 0,4.5;2.5,0 2.5,1.5 4,1.5 4,0 2.5,0",
    "*": "3|1.5,1.5 1.5,4.5;0.2,2.2 2.8,3.8;0.2,3.8 2.8,2.2",
    "(": "2|2,6 1,4.5 1,1.5 2,0",
    ")": "2|0,6 1,4.5 1,1.5 0,0",
    "[": "2|2,6 0.5,6 0.5,0 2,0",
    "]": "2|0,6 1.5,6 1.5,0 0,0",
    "<": "3|3,5 0,3 3,1",
    ">": "3|0,5 3,3 0,1",
    "'": "1|0.5,6 0.5,4.5",
    "\"": "2|0.4,6 0.4,4.5;1.6,6 1.6,4.5",
    "°": "2|0,4.5 0,6 1.5,6 1.5,4.5 0,4.5",
    "µ": "0,-1.5 0,4.5;0,1 1,0 2.5,0 3.5,1;3.5,4.5 3.5,0",
    "\u0000": "0.5,0 3.5,0 3.5,6 0.5,6 0.5,0"          /* a box: for characters the font does not have */
  };
  var GLYPHS = Object.create(null);
  (function () {
    var ch, src, bar, w, strokes;
    for (ch in GLYPH_SRC) {
      src = GLYPH_SRC[ch]; bar = src.indexOf("|"); w = 4;
      if (bar >= 0) { w = parseFloat(src.slice(0, bar)); src = src.slice(bar + 1); }
      strokes = src === "" ? [] : src.split(";").map(function (s) {
        return s.split(" ").map(function (p) { var q = p.split(","); return [parseFloat(q[0]), parseFloat(q[1])]; });
      });
      GLYPHS[ch] = { w: w, strokes: strokes };
    }
  })();
  var FONT_CAP = 6, FONT_GAP = 1.5, FONT_SMALL = 0.75;

  /* strokes of one text line; x starts at 0, the baseline is y = 0, capitals are `size` high */
  function lineStrokes(line, size) {
    var out = [], unknown = [], unit = size / FONT_CAP, x = 0, i, j, k, ch, g, sc, up, s, pts;
    for (i = 0; i < line.length; i++) {
      ch = line.charAt(i); sc = 1; g = GLYPHS[ch];
      if (!g) {
        up = ch.toUpperCase();
        if (up !== ch && up.length === 1 && GLYPHS[up]) { g = GLYPHS[up]; sc = FONT_SMALL; }   /* lower case: small capitals */
        else { g = GLYPHS["\u0000"]; if (unknown.indexOf(ch) < 0) unknown.push(ch); }
      }
      if (ch === "µ") sc = FONT_SMALL;
      for (j = 0; j < g.strokes.length; j++) {
        s = g.strokes[j]; pts = [];
        for (k = 0; k < s.length; k++) pts.push([(x + s[k][0] * sc) * unit, s[k][1] * sc * unit]);
        out.push({ points: pts, ch: ch });
      }
      x += (g.w + FONT_GAP) * sc;
    }
    return { strokes: out, width: Math.max(0, x - FONT_GAP) * unit, unknown: unknown };
  }

  /* ------------------------------------------------------------------ */
  /* lexer and expression compiler                                       */
  /* ------------------------------------------------------------------ */

  function ParseError(message, hint, code) { this.message = message; this.hint = hint || ""; this.code = code || "syntax"; }

  var NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  var VAR_RE = /^\$[A-Za-z0-9_]+$/;
  var NUM_Y = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
  var ID_Y = /[A-Za-z_][A-Za-z0-9_]*/y;
  var VAR_Y = /\$[A-Za-z0-9_]+/y;
  var WS_RE = /[ \t]+/;

  function lex(s) {
    var out = [], i = 0, n = s.length, c, m, two;
    out.src = s;
    while (i < n) {
      c = s.charCodeAt(i);
      if (c === 32 || c === 9) { i++; continue; }
      if ((c >= 48 && c <= 57) || (c === 46 && s.charCodeAt(i + 1) >= 48 && s.charCodeAt(i + 1) <= 57)) {
        NUM_Y.lastIndex = i; m = NUM_Y.exec(s);
        i += m[0].length;
        c = s.charCodeAt(i);
        if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 181) {
          ID_Y.lastIndex = i; two = ID_Y.exec(s);
          throw new ParseError("'" + m[0] + (two ? two[0] : s.charAt(i)) + "' is not a number.",
            "Write only the number. The unit is fixed by the command, so it is never written.", "bad-number");
        }
        out.push({ k: "num", v: parseFloat(m[0]), p: i });
        continue;
      }
      if (c === 36) {
        VAR_Y.lastIndex = i; m = VAR_Y.exec(s);
        if (!m) throw new ParseError("A $ must be followed by the name of a variable.", "For example: $height", "bad-variable");
        out.push({ k: "var", v: m[0].slice(1), p: i }); i += m[0].length; continue;
      }
      if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95) {
        ID_Y.lastIndex = i; m = ID_Y.exec(s);
        out.push({ k: "id", v: m[0], p: i }); i += m[0].length; continue;
      }
      if (c === 34) {
        m = s.indexOf('"', i + 1);
        if (m < 0) throw new ParseError("The text has no closing quotation mark.", "Text stands between two \" marks.", "open-string");
        out.push({ k: "str", v: s.slice(i + 1, m), p: i }); i = m + 1; continue;
      }
      two = s.substr(i, 2);
      if (two === "==" || two === "!=" || two === "<=" || two === ">=") { out.push({ k: "op", v: two, p: i }); i += 2; continue; }
      if (two === "&&") throw new ParseError("'&&' is not GWL.", "Write the word: and", "bad-operator");
      if (two === "||") throw new ParseError("'||' is not GWL.", "Write the word: or", "bad-operator");
      if (two === "<>") throw new ParseError("'<>' is not GWL.", "Write != for 'not equal'.", "bad-operator");
      if (two === "**") throw new ParseError("'**' is not GWL.", "Write pow(base, exponent).", "bad-operator");
      m = s.charAt(i);
      if ("+-*/(),=<>#".indexOf(m) >= 0) { out.push({ k: "op", v: m, p: i }); i++; continue; }
      if (m === "^") throw new ParseError("'^' is not known as a GWL operator.", "Write pow(base, exponent), for example pow($r, 2).", "bad-operator");
      if (m === "!") throw new ParseError("'!' is not GWL.", "Write the word: not (and != for 'not equal').", "bad-operator");
      if (m === "\u2212" || m === "\u2013" || m === "\u2014") throw new ParseError("This minus sign is a typographic dash, not the minus key.", "Replace it with a plain -", "bad-minus");
      if (m === ";") throw new ParseError("';' is not GWL.", "One statement per line, with nothing at the end.", "bad-character");
      if (m === "'") throw new ParseError("Text stands in double quotation marks.", "Write \"text\" instead of 'text'.", "bad-character");
      throw new ParseError("The character '" + m + "' cannot be read here.", "", "bad-character");
    }
    return out;
  }

  var NOT_CONFIRMED = { "exp": 1, "log": 1, "ln": 1, "log10": 1, "asin": 1, "acos": 1, "atan": 1, "atan2": 1, "round": 1,
    "sign": 1, "rand": 1, "random": 1, "int": 1, "trunc": 1, "sinh": 1, "cosh": 1, "tanh": 1 };

  /* a compiled expression is a function f(R) with f.type "num" or "bool" */
  function Expr(toks, start, end, used) { this.t = toks; this.i = start; this.end = end; this.used = used; }

  Expr.prototype.peekOp = function (v) { var t = this.t[this.i]; return this.i < this.end && t.k === "op" && t.v === v; };
  Expr.prototype.peekId = function (v) { var t = this.t[this.i]; return this.i < this.end && t.k === "id" && t.v.toLowerCase() === v; };

  function needNum(f, what) {
    if (f.type !== "num") throw new ParseError("A comparison cannot be used as a number" + (what ? " (" + what + ")" : "") + ".",
      "The result of a comparison (true or false) can only steer if, elif and while; it cannot be calculated with or stored.", "bool-as-number");
  }
  function needBool(f, what) {
    if (f.type !== "bool") throw new ParseError("'" + what + "' needs a comparison on each side.",
      "For example: $a > 1 " + (what === "not" ? "" : what + " $b < 5"), "number-as-condition");
  }
  function typed(f, type) { f.type = type; return f; }

  Expr.prototype.or = function () {
    var a = this.and(), b;
    while (this.peekId("or")) { this.i++; b = this.and(); needBool(a, "or"); needBool(b, "or"); a = mkOr(a, b); }
    return a;
  };
  function mkOr(a, b) { return typed(function (R) { return a(R) || b(R); }, "bool"); }
  function mkAnd(a, b) { return typed(function (R) { return a(R) && b(R); }, "bool"); }
  Expr.prototype.and = function () {
    var a = this.not(), b;
    while (this.peekId("and")) { this.i++; b = this.not(); needBool(a, "and"); needBool(b, "and"); a = mkAnd(a, b); }
    return a;
  };
  Expr.prototype.not = function () {
    var a;
    if (this.peekId("not")) {
      this.i++; a = this.not(); needBool(a, "not");
      if (this.used) this.used.not = true;
      return typed(function (R) { return !a(R); }, "bool");
    }
    return this.cmp();
  };
  Expr.prototype.cmp = function () {
    var a = this.sum(), t = this.t[this.i], b, op;
    if (this.i < this.end && t.k === "op") {
      op = t.v;
      if (op === "=") throw new ParseError("A single = does not compare two values.", "Write == to test whether two values are equal.", "single-equals");
      if (op === "==" || op === "!=" || op === "<" || op === "<=" || op === ">" || op === ">=") {
        this.i++; b = this.sum(); needNum(a, "left of " + op); needNum(b, "right of " + op);
        return mkCmp(op, a, b);
      }
    }
    return a;
  };
  function mkCmp(op, a, b) {
    switch (op) {
      case "==": return typed(function (R) { return a(R) === b(R); }, "bool");
      case "!=": return typed(function (R) { return a(R) !== b(R); }, "bool");
      case "<": return typed(function (R) { return a(R) < b(R); }, "bool");
      case "<=": return typed(function (R) { return a(R) <= b(R); }, "bool");
      case ">": return typed(function (R) { return a(R) > b(R); }, "bool");
      default: return typed(function (R) { return a(R) >= b(R); }, "bool");
    }
  }
  Expr.prototype.sum = function () {
    var a = this.term(), b, op;
    while (this.peekOp("+") || this.peekOp("-")) {
      op = this.t[this.i].v; this.i++; b = this.term(); needNum(a, "left of " + op); needNum(b, "right of " + op);
      a = op === "+" ? mkAdd(a, b) : mkSub(a, b);
    }
    return a;
  };
  function mkAdd(a, b) { return typed(function (R) { return a(R) + b(R); }, "num"); }
  function mkSub(a, b) { return typed(function (R) { return a(R) - b(R); }, "num"); }
  function mkMul(a, b) { return typed(function (R) { return a(R) * b(R); }, "num"); }
  function mkDiv(a, b) {
    return typed(function (R) {
      var d = b(R);
      if (d === 0) R.fail("division-by-zero", "This line divides by zero.", "Check the value the line divides by; a variable may still be 0 here.");
      return a(R) / d;
    }, "num");
  }
  Expr.prototype.term = function () {
    var a = this.unary(), b, op;
    while (this.peekOp("*") || this.peekOp("/")) {
      op = this.t[this.i].v; this.i++; b = this.unary(); needNum(a, "left of " + op); needNum(b, "right of " + op);
      a = op === "*" ? mkMul(a, b) : mkDiv(a, b);
    }
    return a;
  };
  Expr.prototype.unary = function () {
    var a;
    if (this.peekOp("-")) { this.i++; a = this.unary(); needNum(a, "after -"); return mkNeg(a); }
    if (this.peekOp("+")) { this.i++; a = this.unary(); needNum(a, "after +"); return a; }
    return this.primary();
  };
  function mkNeg(a) {
    if (a.isConst) return mkConst(-a.value);
    return typed(function (R) { return -a(R); }, "num");
  }
  function mkConst(v) { var f = typed(function () { return v; }, "num"); f.isConst = true; f.value = v; return f; }
  function mkVar(key, disp) {
    return typed(function (R) {
      var v = R.loc[key];
      if (v === undefined) { v = R.glob[key]; if (v === undefined) R.undefinedVariable(key, disp); }
      return v;
    }, "num");
  }
  Expr.prototype.primary = function () {
    var t = this.t[this.i], a, name, low, args, f;
    if (this.i >= this.end) throw new ParseError("The line ends where a value is expected.", "", "missing-value");
    if (t.k === "num") { this.i++; return mkConst(t.v); }
    if (t.k === "var") { this.i++; if (this.used) this.used.vars.push(t.v); return mkVar(t.v.toLowerCase(), t.v); }
    if (t.k === "op" && t.v === "(") {
      this.i++; a = this.or();
      if (!this.peekOp(")")) throw new ParseError("A bracket is opened but not closed.", "Every ( needs its ).", "bracket");
      this.i++; return a;
    }
    if (t.k === "id") {
      name = t.v; low = name.toLowerCase();
      if (this.i + 1 < this.end && this.t[this.i + 1].k === "op" && this.t[this.i + 1].v === "(") {
        f = FUNCS[low];
        if (!f) {
          if (NOT_CONFIRMED[low]) throw new ParseError("The function " + name + "() is not confirmed for GWL.",
            "The functions seen in real scripts are sin, cos, tan, abs, sqrt, pow, mod, floor, ceil, min and max.", "unknown-function");
          a = nearest(low, Object.keys(FUNCS));
          throw new ParseError("'" + name + "' is not a function the simulator knows.",
            a ? "Did you mean " + a + "()?" : "The functions are sin, cos, tan, abs, sqrt, pow, mod, floor, ceil, min and max.", "unknown-function");
        }
        this.i += 2; args = [];
        if (!this.peekOp(")")) {
          for (;;) {
            a = this.or(); needNum(a, "inside " + low + "()"); args.push(a);
            if (this.peekOp(",")) { this.i++; continue; }
            break;
          }
        }
        if (!this.peekOp(")")) throw new ParseError("The bracket of " + low + "( is not closed.", "Every ( needs its ).", "bracket");
        this.i++;
        if (args.length !== f.arity) throw new ParseError(low + "() takes " + f.arity + (f.arity === 1 ? " value" : " values") + ", not " + args.length + ".",
          "Write " + (f.arity === 1 ? low + "(x)" : low + "(a, b)") + ".", "function-arguments");
        if (this.used && f.grade === "B") this.used.funcs[low] = true;
        return mkCall(low, args);
      }
      if (low === "pi") throw new ParseError("GWL has no built-in pi.", "Define it yourself: var $pi = 3.14159265, then write $pi.", "no-pi");
      if (low === "and" || low === "or" || low === "not" || low === "to" || low === "step")
        throw new ParseError("The word '" + name + "' cannot stand here.", "", "syntax");
      throw new ParseError("'" + name + "' is not a number or a variable.", "The name of a variable starts with $: $" + name, "bare-word");
    }
    if (t.k === "str") throw new ParseError("Text cannot be used as a number.", "", "syntax");
    if (t.k === "op" && t.v === ",") throw commaError(this.t, t);
    throw new ParseError("'" + t.v + "' cannot stand here.", "", "syntax");
  };
  /* "0,5" is a decimal comma; a comma with anything else beside it tries to join two things */
  function commaError(toks, t) {
    var s = toks.src || "", before = s.charCodeAt(t.p - 1), after = s.charCodeAt(t.p + 1);
    if (before >= 48 && before <= 57 && after >= 48 && after <= 57)
      return new ParseError("A comma cannot stand here.", "Use a point as the decimal mark: 0.5, not 0,5.", "decimal-comma");
    return new ParseError("A comma cannot join two values or two statements here.", "One statement per line, and one value in this place. (The decimal mark is a point: 0.5.)", "comma-separator");
  }
  function mkCall(name, args) {
    var a = args[0], b = args[1];
    switch (name) {
      case "sin": return typed(function (R) { return Math.sin(a(R)); }, "num");
      case "cos": return typed(function (R) { return Math.cos(a(R)); }, "num");
      case "tan": return typed(function (R) { return Math.tan(a(R)); }, "num");
      case "abs": return typed(function (R) { return Math.abs(a(R)); }, "num");
      case "floor": return typed(function (R) { return Math.floor(a(R)); }, "num");
      case "ceil": return typed(function (R) { return Math.ceil(a(R)); }, "num");
      case "sqrt": return typed(function (R) {
        var v = a(R);
        if (v < 0 && v > -1e-9) v = 0;                    /* rounding: a loop from 0.3 down to 0 ends at -5.6e-17 */
        if (v < 0) R.fail("sqrt-negative", "sqrt() got the negative number " + show(v) + ".", "A square root needs a number that is 0 or larger.");
        return Math.sqrt(v);
      }, "num");
      case "pow": return typed(function (R) { return Math.pow(a(R), b(R)); }, "num");
      case "min": return typed(function (R) { var x = a(R), y = b(R); return x < y ? x : y; }, "num");
      case "max": return typed(function (R) { var x = a(R), y = b(R); return x > y ? x : y; }, "num");
      default: return typed(function (R) {                      /* mod */
        var x = a(R), y = b(R);
        if (y === 0) R.fail("division-by-zero", "mod() divides by zero.", "The second value of mod(a, b) must not be 0.");
        if (x < 0 || y < 0) R.noteOnce("mod-negative", "note", "mod() with a negative number: the simulator returns a value between 0 and the divisor.",
          "Which sign the real machine gives is not known." + CHECK);
        return x - y * Math.floor(x / y);
      }, "num");
    }
  }

  /* compile tokens[start..end) completely; type "num", "bool" or "any" */
  function compile(toks, start, end, type, used) {
    var e = new Expr(toks, start, end, used), f, t, low;
    if (start >= end) throw new ParseError("A value is missing.", "", "missing-value");
    f = e.or();
    if (e.i < end) {
      t = toks[e.i];
      if (t.k === "op" && t.v === ",") throw commaError(toks, t);
      if (t.k === "op" && t.v === ")") throw new ParseError("There is a ) without its (.", "", "bracket");
      if (t.k === "op" && t.v === "=") throw new ParseError("A single = does not compare two values.", "Write == to test whether two values are equal.", "single-equals");
      if (t.k === "id") {
        low = t.v.toLowerCase();
        if (CMD[low] || UNSUP[low] || LINE_KEYWORDS[low] || low === "showvar")           /* if $a == 1 MessageOut "x" end */
          throw new ParseError("'" + t.v + "' stands on the same line as another statement.", "Every statement gets its own line: put " + t.v + " on the next line" + (/(?:^|[^$A-Za-z0-9_])end\s*$/i.test(toks.src || "") ? ", and the end of the block on a line of its own." : "."), "two-statements");
        if (!INNER_KEYWORDS[low])                                                           /* ScanSpeed 10000 um/s */
          throw new ParseError("'" + t.v + "' stands after the value. If it is a unit, leave it out.", "Write only the number. The unit is fixed by the command, so it is never written. (A remark starts with %.)", "bad-number");
      }
      throw new ParseError("'" + (t.k === "var" ? "$" : "") + t.v + "' is one value too many here.", "This place takes a single value or one calculation.", "extra-value");
    }
    if (type === "num") needNum(f, "");
    if (type === "bool" && f.type !== "bool")
      throw new ParseError("A condition needs a comparison.", "For example: if $i == 0 (with ==, !=, <, <=, > or >=).", "number-as-condition");
    return f;
  }

  /* ------------------------------------------------------------------ */
  /* parsing a file into statements                                      */
  /* ------------------------------------------------------------------ */

  var OP_POINT = 1, OP_WRITE = 2, OP_NUM = 3, OP_FLAG = 4, OP_TEXT = 5, OP_VAR = 6, OP_SET = 7, OP_FOR = 8, OP_WHILE = 9,
      OP_IF = 10, OP_ELIF = 11, OP_ELSE = 12, OP_END = 13, OP_BREAK = 14, OP_CONTINUE = 15, OP_INCLUDE = 16, OP_SHOWVAR = 17,
      OP_NOEFFECT = 18, OP_UNSUPPORTED = 19, OP_ERROR = 20, OP_SKIPPED = 21;

  function stripComment(raw) {
    var p = raw.indexOf("%"), q, inQ, i, c;
    if (p < 0) return raw;
    q = raw.indexOf('"');
    if (q < 0 || q > p) return raw.slice(0, p);
    inQ = false;
    for (i = 0; i < raw.length; i++) {
      c = raw.charCodeAt(i);
      if (c === 34) inQ = !inQ;
      else if (c === 37 && !inQ) return raw.slice(0, i);
    }
    return raw;
  }

  /* a minus sign from a text document (U+2212, or a dash) outside quoted text becomes the minus key */
  function plainMinus(raw) {
    var out = "", inQ = false, i, c;
    for (i = 0; i < raw.length; i++) {
      c = raw.charAt(i);
      if (c === '"') inQ = !inQ;
      out += !inQ && (c === "\u2212" || c === "\u2013" || c === "\u2014") ? "-" : c;
    }
    return out;
  }
  /* "var $a = 7 % 2": the % starts a remark. Returns the mod() that was probably meant, or "" */
  function percentMeant(s, rem) {
    var a = /(\$[A-Za-z0-9_]+|(?:\d+\.?\d*|\.\d+))\s*$/.exec(s), b;
    if (!a) return "";
    if (/^(?:var|local|set)\b/i.test(s)) b = /^%\s*(\$[A-Za-z0-9_]+|(?:\d+\.?\d*|\.\d+))\s*$/.exec(rem);             /* nothing but a value follows */
    else if (/^(?:if|elif|while)\b/i.test(s)) b = /^%\s*(\$[A-Za-z0-9_]+|(?:\d+\.?\d*|\.\d+))\s*(?:==|!=|<|>)/.exec(rem);   /* a value and a comparison follow */
    return b ? "mod(" + a[1] + ", " + b[1] + ")" : "";
  }

  /* P: { name, R, used, broken } */
  function parseProgram(text, name, R) {
    var P = { name: name, R: R, used: { vars: [], funcs: {}, not: false }, broken: false };
    var lines = String(text).split(/\r\n|\r|\n/), flat = [], i, k, st, raw, s, c0, rem, meant, minus = [];
    for (i = 0; i < lines.length; i++) {
      raw = lines[i]; rem = "";
      if (raw.indexOf("%") >= 0) { rem = raw; raw = stripComment(raw); rem = rem.slice(raw.length); }
      if (raw.length === 0) continue;
      if (/[^\x00-\x7f]/.test(raw)) {
        raw = raw.replace(/[\u00a0\u2000-\u200b\u202f\ufeff]/g, " ");
        if (/[\u2212\u2013\u2014]/.test(raw)) { s = plainMinus(raw); if (s !== raw) { raw = s; minus.push(i + 1); } }
      }
      s = raw.trim();
      if (s.length === 0) continue;
      if (rem.length > 1 && (meant = percentMeant(s, rem))) {
        R.problem("note", "percent-comment", "Everything after % is a remark, so '" + rem.trim() + "' is not part of this line.",
          "If the remainder of a division was meant, write " + meant + ".", i + 1, name);
      }
      c0 = s.charCodeAt(0);
      try {
        if (/^(?:\.{2,}|\u2026)$/.test(s)) throw new ParseError("'" + s + "' stands for lines that were left out of an example; it is not GWL.", "Remove the line, or put the missing lines in its place.", "ellipsis");
        if (c0 === 36 || (c0 >= 48 && c0 <= 57) || c0 === 45 || c0 === 43 || c0 === 46) st = parsePoint(s, i + 1, P);
        else st = parseCommand(s, i + 1, P);
      } catch (e) {
        if (!(e instanceof ParseError)) throw e;
        st = errorStatement(P, i + 1, e, s);
      }
      if (st) { st.w = s.length; flat.push(st); }      /* the length of the line: what running it costs, see maxWork */
      if (P.used.vars.length) { for (k = 0; k < P.used.vars.length; k++) R.checkSpelling(P.used.vars[k], i + 1, name); P.used.vars.length = 0; }
    }
    if (minus.length) R.problem("warning", "bad-minus",
      "A minus sign from a text document (\u2212 or a dash) stands on " + R.at(minus[0], name) + (minus.length > 1 ? " and on " + (minus.length - 1) + " more" + (minus.length > 2 ? " lines" : " line") : "") + "; the simulator reads it as the minus key.",
      "Replace it with a plain - before the job goes to a machine. (Whether the machine software reads such a sign is not known.)", minus[0], name);
    P.lines = lines.length;
    P.block = nest(flat, P);
    return P;
  }

  function errorStatement(P, line, e, s) {
    var first = /^[A-Za-z_]+/.exec(s), low = first ? first[0].toLowerCase() : "", op = OP_ERROR;
    var prob = P.R.problem("error", e.code, e.message, e.hint, line, P.name);
    /* a broken block opener still opens its block, so that its "end" is not reported as a second error */
    if (low === "for") op = OP_FOR; else if (low === "while") op = OP_WHILE; else if (low === "if") op = OP_IF;
    else if (low === "elif") op = OP_ELIF;
    if (op !== OP_ERROR && op !== OP_ELIF && /(?:^|[^$A-Za-z0-9_])end$/i.test(s)) op = OP_ERROR;     /* ... unless the line holds its own end: "if $a == 1 Write end" */
    return { op: op, line: line, error: prob };
  }

  var SIGNED_VAR_RE = /^[+-]\$[A-Za-z0-9_]+$/;
  function parsePoint(s, line, P) {
    var parts = s.split(WS_RE), n = parts.length, k, t, vals = [0, 0, 0, 0], vars = null, sign = null, bad = -1, m;
    for (k = 0; k < n && k < 4; k++) {
      t = parts[k];
      if (NUM_RE.test(t)) vals[k] = +t;
      else if (VAR_RE.test(t)) { if (!vars) vars = [null, null, null, null]; vars[k] = t.slice(1).toLowerCase(); P.used.vars.push(t.slice(1)); }
      else if (SIGNED_VAR_RE.test(t)) {                     /* -$x: the sign is kept beside the name */
        if (!vars) vars = [null, null, null, null];
        if (!sign) sign = [1, 1, 1, 1];
        vars[k] = t.slice(2).toLowerCase(); P.used.vars.push(t.slice(2));
        if (t.charAt(0) === "-") sign[k] = -1;
      }
      else { bad = k; break; }
    }
    if (bad < 0 && n > 4) { for (k = 4; k < n; k++) if (!NUM_RE.test(parts[k]) && !VAR_RE.test(parts[k]) && !SIGNED_VAR_RE.test(parts[k])) { bad = k; break; } }
    if (bad >= 0) {
      t = parts[bad];
      m = /^\$[A-Za-z0-9_]+\s*=(?!=)/.exec(s);
      if (m) throw new ParseError("A variable cannot be changed like this.", "Write: set " + s + "   (or var " + s + " to create it).", "assignment-without-set");
      if (/^[+-]?\d+,\d+$/.test(t)) throw new ParseError("'" + t + "' is not a number in GWL.", "Use a point as the decimal mark: " + t.replace(",", "."), "decimal-comma");
      if (bad === n - 1 && /;$/.test(t) && (NUM_RE.test(t.slice(0, -1)) || VAR_RE.test(t.slice(0, -1)) || SIGNED_VAR_RE.test(t.slice(0, -1))))
        throw new ParseError("A GWL line ends without a semicolon.", "Remove the ';' at the end of the line.", "semicolon");
      if (/[,;]/.test(t)) throw new ParseError("The values of a point are separated by spaces, not by '" + /[,;]/.exec(t)[0] + "'.", "For example: 10 0 0", "point-separator");
      if (/^[+-]?\$/.test(t) || /[-+*\/()]/.test(t.slice(1)) || /^[-+*\/()]/.test(t) && !/^[+-]\d/.test(t))      /* $x+1, 2*3, and the pieces of "$x + 1" */
        throw new ParseError("A point line takes plain numbers or $variables (a sign in front is fine), not a calculation (" + (t.length > 1 ? "'" + t + "'" : "the '" + t + "' in '" + s + "'") + ").",
          "Calculate first and use the result: set $x = ... on the line before, then $x in the point. (No public script puts a formula in a point line; whether a real machine accepts one is not known.)", "point-expression");
      if (/^[+-]?\d/.test(t)) throw new ParseError("'" + t + "' is not a number.", "Write only the number; coordinates are always in micrometres.", "bad-number");
      if (CMD[t.toLowerCase()] || LINE_KEYWORDS[t.toLowerCase()]) throw new ParseError("'" + t + "' stands on the same line as a point.", "Every command gets its own line: put " + t + " on the next line.", "two-statements");
      throw new ParseError("'" + t + "' cannot be part of a point.", "A point is three numbers: x y z. If this line is a remark, start it with %.", "bad-point");
    }
    if (n < 3 || n > 4) {
      throw new ParseError("A point needs three values (x y z, in micrometres) or four (x y z power). This line has " + n + ".",
        n < 3 ? "Write all three coordinates, for example: 10 0 0" : "Put each point on its own line.", "point-columns");
    }
    if (n === 3 && !vars && vals[0] === -999 && vals[1] === -999 && vals[2] === -999) return { op: OP_WRITE, line: line, terminator: true, extra: false };
    return { op: OP_POINT, line: line, x: vals[0], y: vals[1], z: vals[2], p: vals[3], n: n, vars: vars, sign: sign };
  }

  function parseCommand(s, line, P) {
    var m = /^([A-Za-z_][A-Za-z0-9_]*)(.*)$/.exec(s), name, low, rest, d, u, toks, f, sug;
    if (!m) {
      if (s.charAt(0) === "#" || s.substr(0, 2) === "//" || s.charAt(0) === ";")
        throw new ParseError("This line starts with '" + (s.substr(0, 2) === "//" ? "//" : s.charAt(0)) + "', which GWL does not know.", "A comment starts with %.", "bad-comment");
      if (s.charAt(0) === '"') throw new ParseError("A line cannot start with text.", "Text follows a command: MessageOut \"...\" or WriteText \"...\".", "syntax");
      throw new ParseError("This line cannot be read: it does not start with a command, a number or a $variable.", "If it is a remark, start it with %.", "syntax");
    }
    name = m[1]; low = name.toLowerCase(); rest = m[2].trim();

    switch (low) {
      case "var": case "local": case "set": return parseAssign(low, rest, line, P);
      case "for": return parseFor(rest, line, P);
      case "while": return { op: OP_WHILE, line: line, cond: condition(need(rest, "while needs a condition.", "For example: while $i < 10"), P), body: null };
      case "if": return { op: OP_IF, line: line, cond: condition(need(rest, "if needs a condition.", "For example: if $i == 0"), P) };
      case "elif": return { op: OP_ELIF, line: line, cond: condition(need(rest, "elif needs a condition.", "For example: elif $i == 1"), P) };
      case "else":
        if (/^if\b/i.test(rest)) throw new ParseError("'else if' is written as one word in GWL.", "Write: elif " + rest.slice(2).trim(), "else-if");
        if (rest !== "") P.R.problem("warning", "extra-text", "'else' stands alone on its line; the rest of this line is ignored.", "", line, P.name);
        return { op: OP_ELSE, line: line };
      case "end":
        if (rest !== "") P.R.problem("warning", "extra-text", "'end' stands alone on its line; '" + rest + "' is ignored.", "The same word 'end' closes for, while and if.", line, P.name);
        return { op: OP_END, line: line };
      case "break": return { op: OP_BREAK, line: line };
      case "continue": return { op: OP_CONTINUE, line: line };
      case "include": return parseInclude(rest, line, P);
      case "showvar":
        if (!VAR_RE.test(rest)) throw new ParseError("ShowVar needs the name of one variable.", "For example: ShowVar $i", "syntax");
        P.used.vars.push(rest.slice(1));
        return { op: OP_SHOWVAR, line: line, key: rest.slice(1).toLowerCase(), disp: rest.slice(1) };
    }

    d = CMD[low];
    if (d) {
      if (d.arg === "num") {
        if (rest === "") throw new ParseError(d.name + " needs a value.", "For example: " + exampleFor(d), "missing-value");
        if (rest.charAt(0) === "=") throw new ParseError(d.name + " is followed by its value directly, without '='.", "For example: " + exampleFor(d), "command-equals");
        toks = lex(rest);
        f = compile(toks, 0, toks.length, "num", P.used);
        return { op: OP_NUM, line: line, d: d, h: HANDLERS[low], expr: f };
      }
      if (d.arg === "none") return { op: low === "write" ? OP_WRITE : OP_FLAG, line: line, d: d, h: HANDLERS[low], extra: rest !== "", terminator: false };
      if (d.arg === "noeffect") return { op: OP_NOEFFECT, line: line, d: d, fmt: null, args: null, rest: rest };
      /* text and notext */
      return parseText(d, rest, line, P);
    }
    u = UNSUP[low];
    if (u) return { op: OP_UNSUPPORTED, line: line, u: u, rest: rest, neutral: u.neutral !== undefined && NUM_RE.test(rest) && +rest === u.neutral };

    f = low + (rest === "" ? "" : rest.charAt(0) === "$" ? " $" : " 1") + (/=/.test(rest) ? "=" : "") + (/[<>]/.test(rest) ? "<" : "") + (/\bto\b/i.test(rest) ? "t" : "");
    if (ALIASES[low]) sug = ALIASES[low];
    else if (f in P.R.suggest) sug = P.R.suggest[f];
    else if (P.R.suggestCount++ < 200) sug = P.R.suggest[f] = nearest(low, ALL_NAMES.filter(function (c) { return fits(c, rest); }));     /* looking for a near name costs time: not for every line of a huge wrong file */
    else sug = null;
    /* Free play (opts.lenient): the line is skipped with a warning, so that a real job with a command the simulator has never heard of still runs */
    if (P.R.lenient && !steers(rest)) return { op: OP_SKIPPED, line: line, name: name, rest: rest, sug: sug || "" };
    throw new ParseError("'" + name + "' is not a GWL command the simulator knows.",
      sug ? "Did you mean " + sug + "?" : (rest === "" && s.length > 20 ? "If this line is a remark, start it with %." : "Check the spelling; a remark starts with %."), "unknown-command");
  }

  /* could "<name> <rest>" be a line with this name? (keeps "Did you mean for?" away from "Foo 3") */
  function fits(name, rest) {
    var n = name.toLowerCase(), d = CMD[n];
    if (d) return d.arg === "none" ? rest === "" : d.arg === "num" || d.arg === "text" ? rest !== "" : true;
    switch (n) {
      case "for": return /=/.test(rest) && /\bto\b/i.test(rest);
      case "var": case "local": case "set": case "showvar": return rest.charAt(0) === "$";
      case "if": case "elif": case "while": return /[<>=]/.test(rest);
      case "else": case "end": case "break": case "continue": return rest === "";
      case "include": return rest !== "";
    }
    return true;                                             /* a command that is recognized and not simulated */
  }
  /* Does a line with an unknown name set a variable or steer the job ("elseif $a == 1", "fro $i = 1 to 5", "power = 40")?
     Those are recognized by a =, < or > outside a quoted text. Leaving such a line out would change what the lines after
     it do, so it stays an error; whatever else follows an unknown name (no value, one, several, a text) is left out. */
  function steers(rest) { return /[=<>]/.test(rest.replace(/"(?:[^"\\]|\\.)*(?:"|$)/g, "")); }

  function condition(rest, P) { var toks = lex(rest); return compile(toks, 0, toks.length, "bool", P.used); }
  function need(rest, message, hint) { if (rest === "") throw new ParseError(message, hint, "missing-value"); return rest; }

  function exampleFor(d) {
    var ex = { "%": "40", "µm/s": "10000", "ms": "10", "nm": "100", "s": "1" };
    if (d.name === "InvertZAxis") return "InvertZAxis 1";
    if (d.name === "LineNumber") return "LineNumber 3";
    if (d.name === "PowerScaling" || d.name === "MultLaserPower") return d.name + " 1.0";
    if (d.name === "FindInterfaceAt") return "FindInterfaceAt 0.5";
    if (d.name === "PolyLineMode") return "PolyLineMode 2";
    return d.name + " " + (ex[d.unit] || "10");
  }

  function parseAssign(kind, rest, line, P) {
    var m = /^\$([A-Za-z0-9_]+)\s*=(?!=)\s*(.*)$/.exec(rest), toks, f;
    if (!m) {
      if (rest === "") throw new ParseError(kind + " needs a variable and a value.", "For example: " + kind + " $height = 10", "syntax");
      if (rest.charAt(0) !== "$") throw new ParseError("The name of a variable starts with $.", "Write: " + kind + " $" + rest.replace(/^\s+/, ""), "variable-without-dollar");
      if (/^\$[A-Za-z0-9_]+\s*$/.test(rest)) throw new ParseError(kind === "set" ? "set needs a new value." : "A variable needs a start value.", "Write: " + kind + " " + rest.trim() + " = 0", "missing-value");
      if (/^\$[A-Za-z0-9_]*[^A-Za-z0-9_\s=]/.test(rest)) throw new ParseError("The name of a variable may only hold letters, digits and underscores.", "For example: " + kind + " $line_width = 2", "bad-variable");
      throw new ParseError("This " + kind + " line cannot be read.", "The form is: " + kind + " $name = value", "syntax");
    }
    if (m[2] === "") throw new ParseError(kind === "set" ? "set needs a new value." : "A variable needs a start value.", "Write a value after the =, for example: " + kind + " $" + m[1] + " = 0", "missing-value");
    if (m[2].charAt(0) === '"') throw new ParseError("A variable holds a number, not text.", "Text in variables is not known from any public GWL script.", "text-variable");
    toks = lex(m[2]);
    try { f = compile(toks, 0, toks.length, "num", P.used); }
    catch (e) {
      if (e instanceof ParseError && e.code === "comma-separator")
        throw new ParseError("A " + kind + " line holds one variable; a comma cannot add a second one.", "One variable per line: write the second one on a line of its own, with its own " + kind + ".", "comma-separator");
      throw e;
    }
    P.used.vars.push(m[1]);
    return { op: kind === "set" ? OP_SET : OP_VAR, line: line, scope: kind, key: m[1].toLowerCase(), disp: m[1], expr: f };
  }

  function parseFor(rest, line, P) {
    var toks, i, depth = 0, iTo = -1, iStep = -1, t, hint = "The form is: for $i = 0 to 10 step 1";
    if (rest === "") throw new ParseError("for needs a counter and its range.", hint, "syntax");
    toks = lex(rest);
    if (!toks.length || toks[0].k !== "var") {
      if (toks.length && toks[0].k === "id") throw new ParseError("The counter of a for loop is a variable, and its name starts with $.", "Write: for $" + rest, "variable-without-dollar");
      throw new ParseError("for needs a counter variable first.", hint, "syntax");
    }
    if (toks.length < 2 || toks[1].k !== "op" || toks[1].v !== "=") throw new ParseError("After the counter of a for loop comes '='.", hint, "syntax");
    for (i = 2; i < toks.length; i++) {
      t = toks[i];
      if (t.k === "op" && t.v === "(") depth++;
      else if (t.k === "op" && t.v === ")") depth--;
      else if (t.k === "id" && depth === 0) {
        if (t.v.toLowerCase() === "to" && iTo < 0) iTo = i;
        else if (t.v.toLowerCase() === "step" && iTo >= 0 && iStep < 0) iStep = i;
      }
    }
    if (iTo < 0) throw new ParseError("The for line has no 'to'.", hint, "syntax");
    P.used.vars.push(toks[0].v);
    return {
      op: OP_FOR, line: line, key: toks[0].v.toLowerCase(), disp: toks[0].v,
      a: compile(toks, 2, iTo, "num", P.used),
      b: compile(toks, iTo + 1, iStep < 0 ? toks.length : iStep, "num", P.used),
      s: iStep < 0 ? null : compile(toks, iStep + 1, toks.length, "num", P.used),
      body: null
    };
  }

  function parseInclude(rest, line, P) {
    if (rest === "") throw new ParseError("include needs the name of a file.", "For example: include part.gwl", "missing-value");
    if (rest.charAt(0) === '"' || rest.charAt(0) === "'")
      throw new ParseError("The file name of an include must not stand in quotation marks.", "Write it plainly: include " + rest.replace(/["']/g, ""), "include-quotes");
    if (rest.indexOf("$") >= 0) throw new ParseError("A variable cannot be used in the file name of an include.", "Write the name out, one include line per file.", "include-variable");
    return { op: OP_INCLUDE, line: line, path: rest };
  }

  /* WriteText, MessageOut, SaveMessages, CapturePhoto: "<text>" [# (<value>, ...)] */
  function parseText(d, rest, line, P) {
    var st = { op: d.arg === "text" ? OP_TEXT : OP_NOEFFECT, line: line, d: d, h: HANDLERS[d.name.toLowerCase()], fmt: "", args: [], unquoted: false, rest: rest };
    var close, tail, toks, i, depth, start, list;
    if (rest === "") {
      if (d.arg === "notext") { st.fmt = null; return st; }
      throw new ParseError(d.name + " needs a text in quotation marks.", "For example: " + d.name + " \"hello\"", "missing-value");
    }
    if (rest.charAt(0) !== '"') {
      if (rest.charAt(0) === "'") throw new ParseError("Text stands in double quotation marks.", "Write: " + d.name + " \"" + rest.replace(/'/g, "") + "\"", "text-quotes");
      st.fmt = rest; st.unquoted = true; return st;         /* one tool sends text without marks; accepted with a warning */
    }
    close = rest.indexOf('"', 1);
    if (close < 0) throw new ParseError("The text has no closing quotation mark.", "Text stands between two \" marks: " + d.name + " \"...\"", "open-string");
    st.fmt = rest.slice(1, close);
    tail = rest.slice(close + 1).trim();
    if (tail === "") return st;
    if (tail.charAt(0) !== "#") throw new ParseError("After the text only '#' and the values to insert may follow.", "For example: " + d.name + " \"power %d\" # ($LP)", "syntax");
    toks = lex(tail.slice(1));
    if (!toks.length) throw new ParseError("After '#' the values to insert are missing.", "For example: # ($LP, $i)", "missing-value");
    /* a bracketed list "(a, b, c)" or one single expression */
    list = null;
    if (toks[0].k === "op" && toks[0].v === "(") {
      depth = 0;
      for (i = 0; i < toks.length; i++) {
        if (toks[i].k === "op" && toks[i].v === "(") depth++;
        else if (toks[i].k === "op" && toks[i].v === ")") { depth--; if (depth === 0) break; }
      }
      if (i === toks.length - 1) {                       /* the first bracket closes at the very end */
        list = []; depth = 0; start = 1;
        for (i = 1; i < toks.length; i++) {
          if (toks[i].k === "op" && toks[i].v === "(") depth++;
          else if (toks[i].k === "op" && toks[i].v === ")") depth--;
          if ((toks[i].k === "op" && toks[i].v === "," && depth === 0) || i === toks.length - 1) {
            list.push(compile(toks, start, i, "num", P.used)); start = i + 1;
          }
        }
      }
    }
    if (list) { st.args = list; return st; }
    try { st.args = [compile(toks, 0, toks.length, "num", P.used)]; }
    catch (e) {
      if (e instanceof ParseError && e.code === "comma-separator")
        throw new ParseError("Several values after the # stand in brackets.", "Put the values in brackets: # (" + tail.slice(1).trim() + ")", "comma-separator");
      throw e;
    }
    return st;
  }

  /* turn the flat list into nested blocks; report every structure error */
  function nest(flat, P) {
    var rootBlock = [], stack = [{ block: rootBlock, st: null, inElse: false }], i, st, top, k, inLoop, word;
    function structure(line, code, message, hint) { P.broken = true; P.R.problem("error", code, message, hint, line, P.name); }
    for (i = 0; i < flat.length; i++) {
      st = flat[i]; top = stack[stack.length - 1];
      switch (st.op) {
        case OP_FOR: case OP_WHILE:
          st.body = []; top.block.push(st); stack.push({ block: st.body, st: st, inElse: false }); break;
        case OP_IF:
          st.branches = [{ cond: st.cond, body: [], line: st.line, error: st.error }]; st.elseBody = null;
          top.block.push(st); stack.push({ block: st.branches[0].body, st: st, inElse: false }); break;
        case OP_ELIF: case OP_ELSE:
          word = st.op === OP_ELIF ? "elif" : "else";
          if (!top.st || top.st.op !== OP_IF) { structure(st.line, "structure", "This '" + word + "' has no 'if' that it belongs to.", "An " + word + " stands between an if and its end."); break; }
          if (top.inElse) { structure(st.line, "structure", "This '" + word + "' comes after the 'else' of the same if.", "else is the last branch; put elif branches before it."); break; }
          if (st.op === OP_ELIF) { k = { cond: st.cond, body: [], line: st.line, error: st.error }; top.st.branches.push(k); top.block = k.body; top.st.w += st.w; }
          else { top.st.elseBody = []; top.block = top.st.elseBody; top.inElse = true; }
          break;
        case OP_END:
          if (stack.length === 1) { structure(st.line, "end-without-block", "This 'end' closes nothing: no for, while or if is open here.", "Remove it, or check whether an earlier 'end' is one too many."); break; }
          stack.pop(); break;
        case OP_BREAK: case OP_CONTINUE:
          inLoop = false;
          for (k = stack.length - 1; k > 0; k--) if (stack[k].st.op === OP_FOR || stack[k].st.op === OP_WHILE) inLoop = true;
          if (!inLoop) { structure(st.line, "structure", "'" + (st.op === OP_BREAK ? "break" : "continue") + "' only works inside a for or while loop.", ""); break; }
          top.block.push(st); break;
        default:
          top.block.push(st);
      }
    }
    for (k = stack.length - 1; k > 0; k--) {
      st = stack[k].st; word = st.op === OP_FOR ? "for" : st.op === OP_WHILE ? "while" : "if";
      structure(st.line, "missing-end", "This '" + word + "' is never closed: its 'end' is missing.", "Every for, while and if needs its own line 'end'.");
    }
    return rootBlock;
  }

  /* ------------------------------------------------------------------ */
  /* the run                                                             */
  /* ------------------------------------------------------------------ */

  function defaults() {
    return {
      ScanMode: "galvo", ExposureMode: "continuous",
      LaserPower: 40, PowerScaling: 1, ScanSpeed: 10000, ExposureTime: 1, PowerValues: null,
      XOffset: 0, YOffset: 0, ZOffset: 0, GalvoXOffset: 0, GalvoYOffset: 0,
      StageX: 0, StageY: 0, ZDrive: 0, InterfaceAt: 0, InvertZAxis: 0,
      PiezoX: 0, PiezoY: 0, PiezoZ: 0,
      LineNumber: 1, LineDistance: 0, PolyLineMode: 2,
      TextPositionX: 0, TextPositionY: 0, TextPositionZ: 0, TextFontSize: 5, TextLaserPower: 40, TextScanSpeed: 10000, LineSpacingY: null,
      PiezoSettlingTime: null, GalvoAcceleration: null, StageVelocity: null, ConnectPoints: null, Structures: 0
    };
  }
  /* start values that are the simulator's own choice, because the start-up value of a real machine is not public */
  var OWN_CHOICE = ["ScanMode", "ExposureMode", "LaserPower", "ScanSpeed", "ExposureTime", "TextLaserPower", "TextScanSpeed", "LineDistance", "LineSpacingY"];
  /* half a nanometre: a z of sin(3.1416) or a sum of steps that misses 0 or 300 by less is a rounding remainder, not a height */
  var RANGE_SLACK = 5e-4;
  var PIEZO_RANGE = 300, STAGE_RANGE = 50000, MAX_LINE_NUMBER = 1000, MAX_INCLUDE_DEPTH = 20;
  var GALVO_FAST = 100000;      /* µm/s: one paper calls 100 mm/s the recommended maximum scan speed, for the 25x objective (data/gwl.json, typical values:
                                   "Fast printing with the 25x objective"); for the other objectives no public value was found. Above it a note asks */

  function GwlStop(problem) { this.problem = problem; }

  function Runtime(opts) {
    var machine = opts.machine || {}, limits = opts.limits || {}, k, c;
    this.files = opts.files && typeof opts.files === "object" ? opts.files : {};
    this.mainName = typeof opts.name === "string" ? opts.name : null;
    this.refMw = typeof machine.referencePowerMw === "number" && machine.referencePowerMw > 0 ? machine.referencePowerMw : 50;
    this.fieldDiameter = typeof machine.fieldDiameter === "number" && machine.fieldDiameter > 0 ? machine.fieldDiameter : 0;
    c = typeof machine.configuration === "string" ? machine.configuration.toLowerCase() : "";
    this.expectInvert = /dip|dill/.test(c) ? 1 : /oil|immersion/.test(c) ? 0 : -1;
    this.lenient = opts.lenient === true;              /* an unknown but well-formed command line is skipped with a warning (Free play); default: an error */
    this.maxEvents = limits.maxEvents > 0 ? limits.maxEvents : 200000;
    this.maxSteps = limits.maxSteps > 0 ? limits.maxSteps : 10000000;
    /* The step limit counts lines, and a line can hold a long formula: ten million passes of a 700-character line took
       6 s in node. So the characters of the lines that ran are counted too. Ten million lines of 60 characters stay
       under this budget; a runaway loop of very long lines ends at it after about half a second. Reported as step-limit. */
    this.maxWork = limits.maxWork > 0 ? limits.maxWork : 600000000;
    this.work = 0;
    this.maxPoints = limits.maxPoints > 0 ? limits.maxPoints : 2000000;     /* point lines of one run: as many as the step limit let through before it was raised, so a longer run cannot hold more */
    this.nPoints = 0;
    this.maxPasses = limits.maxLoopPasses > 0 ? limits.maxLoopPasses : 100000;
    this.maxLog = limits.maxLog > 0 ? limits.maxLog : 5000;
    this.maxProblems = limits.maxProblems > 0 ? limits.maxProblems : 200;
    this.errors = 0; this.suggest = Object.create(null); this.suggestCount = 0;
    this.events = []; this.problems = []; this.log = [];
    this.S = defaults(); this.isSet = Object.create(null); this.assumed = Object.create(null);
    if (opts.settings && typeof opts.settings === "object") {
      for (k in this.S) if (Object.prototype.hasOwnProperty.call(opts.settings, k) && opts.settings[k] !== undefined) { this.S[k] = opts.settings[k]; this.isSet[k] = true; }
    }
    this.glob = Object.create(null); this.loc = Object.create(null); this.topLoc = this.loc;
    this.spell = Object.create(null);
    this.pend = { x: [], y: [], z: [], p: [], n: 0, has4: false, line: 0, file: null, mainLine: 0 };
    this.steps = 0; this.depth = 0; this.file = this.mainName; this.mainLine = 0; this.loops = []; this.cur = null;
    this.programs = Object.create(null); this.seen = Object.create(null);
    this.stats = { lines: 0, points: 0, paths: 0, pathLength: 0, dots: 0, dark: 0, textPaths: 0, steps: 0, events: 0, files: 1 };
    this.stageMovedLine = 0; this.stageMovedFile = null; this.stoppedAt = null; this.logFull = false;
    this.exposed = false; this.piezoStart = [0, 0];    /* where the piezo stood when the first exposure was made: see origin() */
    this.piezoAt = [0, 0]; this.piezoMovedLine = 0;    /* the piezo shift of the last exposure, and the line of a move since then */
    this.invertAt = null;                              /* { line, file, mainLine } of the InvertZAxis line that ran last */
    this.invertFirst = null;                           /* the InvertZAxis value in force at the first exposure with the laser on (see lit()) */
    this.iface = null;                                 /* the FindInterfaceAt line in force when its value is negative: see interfaceAt() */
    this.usesZDrive = false; this.axisTurned = false;
    /* Where the stage stands on the sample: stageSign * StageX + stageShift (see place()). S.StageX stays the number of
       the script. early: the stage and interface events before the first exposure, until settle() has judged them. */
    this.stageSign = 1; this.stageShift = 0; this.early = [];
    /* The whole job, counted from the first line on (see overflow()): when the limit of kept events is met, the run
       goes on WITHOUT keeping events and only counts, so that the page can say which part of the job it shows. */
    this.counting = false; this.kept = null;
    /* The count may take COUNT_MS of wall clock (limits.maxCountMs sets another time) and may run five times the step
       limit. Measured in node on one core of a shared machine: about two million two-point lines a second, so a job of
       3.2 million lines in ten structures (0.45 s for its kept part) is counted to its end in 1.2 to 1.7 s; with the
       0.9 s the count had at first it ended at structure 6 or 7 of 10. A loop that never ends costs COUNT_MS more than
       its kept part. */
    this.maxCountMs = limits.maxCountMs > 0 ? limits.maxCountMs : 0;
    this.began = Date.now(); this.countFrom = 0; this.countTick = 0;
    this.all = { paths: 0, dots: 0, dark: 0, points: 0, pathLength: 0, writeSeconds: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], spots: Object.create(null), nSpots: 0, lastZ: null, sx: NaN, sy: NaN };
    this.passes = [];                                  /* the for and while loops that are running: { st, pass, of } */
  }
  function GwlCountEnd() {}                            /* ends the count of the rest of a job (its step or time budget is used up) */
  var COUNT_MS = 2000;                                 /* ms: how long the count of the rest of a job may take (see Runtime) */

  /* notes about the housekeeping of an ordinary header: a page may fold them into one line */
  var ROUTINE = { "not-simulated": 1, "assumed-settings": 1, "for-counter": 1, "piezogoto-start": 1, "point-sign": 1 };

  Runtime.prototype.problem = function (level, code, message, hint, line, file) {
    var f = file === undefined ? this.file : file;
    var p = { level: level, line: line, file: f, message: message, hint: hint || "", code: code, mainLine: f === this.mainName ? line : this.mainLine };
    if (level === "note" && ROUTINE[code]) p.routine = true;
    if (this.counting) p.afterStop = true;             /* found beyond the part of the job that is kept and drawn */
    if (level === "error") this.errors++;
    if (this.problems.length < this.maxProblems) this.problems.push(p);
    else if (this.problems.length === this.maxProblems) this.problems.push({ level: "note", line: line, file: f, code: "more-problems", mainLine: p.mainLine,
      message: "There are more problems than the " + this.maxProblems + " listed here.", hint: "Repair the first ones and run the script again." });
    return p;
  };
  /* THE AXES. InvertZAxis tells the machine on which side of the substrate the objective is. When the value in force
     is not the one the objective needs (1 for dip-in, 0 for oil immersion), the job is turned by half a turn about the
     y axis: x AND z count the other way round, y stays. So it is a turn and never a mirror image: a right-handed helix
     stays right-handed. (Public: "To conserve a right-handed coordinate system the x-axis is inverted at the same time",
     data/gwl.json.) It holds for the points, the offsets, the strokes of WriteText, the FindInterfaceAt value, the
     z-drive, and, on one hint only, for the stage move in x and PiezoGotoX. In PiezoScanMode x is a place of the piezo
     from 0 to 300 µm, and the turned x is 300 - x.
     turned() is the only place that decides it; write(), WriteText, AddZDrivePosition, interfaceAt(), origin(), settle()
     and moveStage() ask here. With no configuration given (expectInvert -1) nothing is ever turned. */
  Runtime.prototype.turned = function () { return this.expectInvert >= 0 && this.S.InvertZAxis !== this.expectInvert; };
  /* the x of a point (offsets included) with the axes turned; 0 stays 0, not -0 */
  Runtime.prototype.turnX = function (x) { return this.S.ScanMode === "piezo" ? PIEZO_RANGE - x : 0 - x; };
  /* Where the stage stands on the sample. The place does not jump when InvertZAxis changes in the middle of a job: each
     move is turned, or not, by the value in force when it is made. */
  Runtime.prototype.place = function () { return [this.stageSign < 0 ? this.stageShift - this.S.StageX : this.S.StageX + this.stageShift, this.S.StageY]; };
  /* The first exposure decides about the stage moves before it: a header may move the stage first and set InvertZAxis after
     that. They are kept as written until then, and turned here, once, when the axes are turned where the job begins to write. */
  Runtime.prototype.settle = function () {
    var i, e;
    if (this.early === null) return;
    if (this.turned()) {
      this.stageSign = -1;
      for (i = 0; i < this.early.length; i++) {
        e = this.early[i];
        if (e.type === "stage") { e.written = [e.to[0] - e.from[0], e.to[1] - e.from[1]]; e.from[0] = 0 - e.from[0]; e.to[0] = 0 - e.to[0]; e.turned = true; } else e.stage[0] = 0 - e.stage[0];
      }
    }
    this.early = null;
  };
  /* The one note about it, once per job. It is given where the turned axes are first USED (something is written, or the
     z-drive moves), not where InvertZAxis is set: a header may set one value and the job another before anything is
     written. The note points at the InvertZAxis line in force, or at the place of first use when no such line ran. */
  Runtime.prototype.axisNote = function (st) {
    var S = this.S, dip = this.expectInvert === 1, at = this.invertAt, p;
    this.axisTurned = true;
    if (this.seen["axis-turned"]) return;
    this.seen["axis-turned"] = true;
    /* Two short sentences; the reasons, and what to change, stand in `more`, which a page can fold. */
    p = this.problem("note", "axis-turned",
      "The axes of this job are turned: InvertZAxis " + S.InvertZAxis + (at === null ? " (never set)" : "") + " on " + (dip ? "a dip-in objective" : "an oil-immersion objective") +
      ". x and z count the other way round: positive z and ZOffset lead into the glass, negative z-drive steps build the part.", "",
      at === null ? st.line : at.line, at === null ? undefined : at.file);
    p.more = (dip ? "A dip-in (DiLL) objective" : "An oil-immersion objective") + " counts z away from the glass with InvertZAxis " + this.expectInvert + ". With InvertZAxis " + S.InvertZAxis + " the simulator turns the job by half a turn about the y axis: " +
      "x and z change their sign together, y stays. That is a turn and no mirror image: a right-handed spiral stays right-handed. (Seen from above you look at the back of such a part, so a letter reads reversed there.) " +
      "It holds for the points, the offsets, the strokes of WriteText, the FindInterfaceAt value, AddZDrivePosition and MoveStageX alike. So a positive ZOffset starts the job inside the glass, and a positive FindInterfaceAt value lifts it off the glass. " +
      "Public tools say that x is inverted together with z. That larger z then leads into the glass is not taken from a manual: it is derived from the geometry of the machine, because the command says on which side of the glass the objective is (an inference). " +
      "For MoveStageX there is one hint only. " +
      (at === null ? "Write InvertZAxis " + this.expectInvert + " at the top" : "Change that line to InvertZAxis " + this.expectInvert) +
      " only if the job was made for that value, that is, if its positive z values and positive z-drive steps are meant to build the part; " +
      "in a job that builds with negative z-drive steps the change would turn the part upside down, into the glass." + CHECK;
    if (at !== null) p.mainLine = at.mainLine;
  };
  /* The FindInterfaceAt value that counts for what is written now. A negative value is kept when the axes are turned
     (there it starts the job inside the glass); otherwise 0 is used in its place, which is the simulator's own rule.
     This is judged where the value is first used, not at the FindInterfaceAt line, because the InvertZAxis line of the
     job may still follow; at the latest when the next FindInterfaceAt comes or the job ends. */
  Runtime.prototype.interfaceAt = function () {
    var S = this.S, v = S.InterfaceAt, f = this.iface, turned, key, p;
    if (!(v < 0) || f === null) return v;
    turned = this.turned();
    key = "interface-negative\u0001" + f.file + "\u0001" + f.line + (turned ? "\u0001kept" : "");
    if (turned) this.axisNote(this.cur || f);
    if (!this.seen[key]) {
      this.seen[key] = true;
      p = turned ? this.problem("note", "interface-negative", "FindInterfaceAt " + show(v) + " is kept as written: with the axes turned (see the note on InvertZAxis), the job starts " + show(-v) + " µm inside the glass.",
            "Elsewhere the simulator replaces a negative value by 0. Whether a real machine accepts a negative value is not documented; it may take 0 instead. If yours does, start inside the glass with a positive ZOffset." + CHECK, f.line, f.file)
        : this.problem("warning", "interface-negative", "FindInterfaceAt " + show(v) + ": the value must not be negative; 0 is used instead.",
            "This is the simulator's rule; what a real machine does with it is not documented. To start inside the substrate use a positive value, for example FindInterfaceAt 0.5.", f.line, f.file);
      p.mainLine = f.mainLine;
    }
    if (turned) return v;
    S.InterfaceAt = 0; this.iface = null;                        /* replaced for good, as the message says */
    if (f.event !== null) f.event.at = 0;
    return 0;
  };
  /* a note or warning that is given once per run (key); returns the problem, or null when it was given before */
  Runtime.prototype.noteOnce = function (key, level, message, hint, line) {
    if (this.seen[key]) return null;
    this.seen[key] = true;
    return this.problem(level, key, message, hint, line === undefined ? (this.cur ? this.cur.line : 0) : line);
  };
  /* a warning that is given once per source line */
  Runtime.prototype.warnLine = function (code, level, message, hint, st) {
    var key = code + "\u0001" + this.file + "\u0001" + st.line;
    if (this.seen[key]) return null;
    this.seen[key] = true;
    return this.problem(level, code, message, hint, st.line);
  };
  /* a large whole number for a message: 10 000 000 */
  function count(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, " "); }
  /* a limit of the simulator itself: the run ends here with a warning, not with an error, and what was written stays */
  Runtime.prototype.limit = function (code, message, hint, line) {
    throw new GwlStop(this.problem("warning", code, message, hint, line === undefined ? (this.cur ? this.cur.line : 0) : line));
  };
  Runtime.prototype.fail = function (code, message, hint, line) {
    throw new GwlStop(this.problem("error", code, message, hint, line === undefined ? (this.cur ? this.cur.line : 0) : line));
  };
  Runtime.prototype.say = function (text, kind, st) {
    if (this.counting) return;                         /* the log ends where the kept part of the job ends */
    if (this.log.length >= this.maxLog) {
      if (!this.logFull) { this.logFull = true; this.log.push({ line: st ? st.line : 0, text: "(more messages are not shown: the simulator keeps " + this.maxLog + " lines)", kind: "info", file: this.file }); }
      return;
    }
    this.log.push({ line: st ? st.line : 0, text: text, kind: kind, file: this.file });
  };
  Runtime.prototype.checkSpelling = function (name, line, file) {
    var key = name.toLowerCase(), first = this.spell[key];
    if (first === undefined) this.spell[key] = name;
    else if (first !== name && !this.seen["variable-case"]) {
      this.seen["variable-case"] = true;
      this.problem("note", "variable-case", "$" + first + " and $" + name + " are treated as the same variable: capital and small letters make no difference.",
        "That rule rests on one source. Use one spelling." + CHECK, line, file);
    }
  };
  Runtime.prototype.undefinedVariable = function (key, disp) {
    var known = [], k, near;
    for (k in this.loc) known.push(this.spell[k] || k);
    for (k in this.glob) known.push(this.spell[k] || k);
    near = nearest(disp, known);
    this.fail("undefined-variable", "The variable $" + disp + " is used here but has not been defined.",
      (near ? "Did you mean $" + near + "? " : "") + "Define it on an earlier line: var $" + disp + " = 0" +
      (this.depth > 0 ? " (a 'local' variable of another file is not visible in this one)." : "") +
      (/_data\.gwl$/i.test(String(this.file)) ? " A DeScribe data file expects the variables of its job file: include the *_job.gwl file, not the *_data.gwl file." : "") +
      " (What the real machine does with an undefined variable is not documented; the simulator stops.)");
  };
  Runtime.prototype.num = function (f) {
    var v = f(this);
    if (v !== v || v === Infinity || v === -Infinity)
      this.fail("not-a-number", "The calculation on this line has no result that is a number.", "Look for a division by zero or a root of a negative number.");
    return v;
  };
  Runtime.prototype.lookup = function (key) { var v = this.loc[key]; return v === undefined ? this.glob[key] : v; };
  Runtime.prototype.assign = function (key, v) { if (this.loc[key] !== undefined) this.loc[key] = v; else this.glob[key] = v; };

  Runtime.prototype.emit = function (ev) {
    if (this.counting) { ev.index = -1; return ev; }             /* beyond the limit: nothing is kept */
    if (this.events.length >= this.maxEvents) {
      this.overflow("the job has more than the " + count(this.maxEvents) + " lines, moves and messages it keeps", "", this.cur ? this.cur.line : 0);
      ev.index = -1; return ev;
    }
    ev.index = this.events.length;
    this.events.push(ev);
    return ev;
  };
  /* A place that a message cites in its text: "line 12", or "line 12 of part.gwl" when the line is not one of the
     main script; a line of the main script is named as one while an included file runs, because the message then
     stands at a line of that file. */
  Runtime.prototype.at = function (line, file) {
    var f = file === undefined ? this.file : file;
    if (f === this.mainName || f === null || f === undefined) return "line " + line + (this.file !== this.mainName ? " of the main script" : "");
    return "line " + line + " of " + baseName(f);
  };
  /* in which pass of its loops the job is: the outermost two loops that run more than once (", in pass 3 of 10 of the loop that starts on line 5") */
  Runtime.prototype.passText = function () {
    var out = [], i, q;
    for (i = 0; i < this.passes.length && out.length < 2; i++) {
      q = this.passes[i];
      if (q.of !== null && q.of < 2) continue;
      out.push("pass " + count(q.pass) + (q.of !== null ? " of " + count(q.of) : "") + " of the loop that starts on " + this.at(q.st.line, q.file));
    }
    return out.length ? ", in " + out.join(" and ") : "";
  };
  /* The limit of kept events (or points) is met. The run is not ended: from here on nothing is kept, and the rest of the
     job is only counted (lines, path length, laser-on time, bounds, stage positions), so that the message can say
     which part of the job the page shows. What the result says about settings, variables, the log and stats is the
     state at this place; result.whole holds the count. */
  Runtime.prototype.overflow = function (why, hintMore, line) {
    var k, vars = {}, S = {}, st = {}, a = this.all, p;
    p = this.problem("warning", "event-limit", "The simulator stops here, at " + this.at(line) + this.passText() + ": " + why + ". You see the job up to this point.",
      "This is a limit of this page, not a fault of the job and not a limit of the machine. To see another part of the job, run that part on its own (one structure of an array, or fewer layers), or look at the whole shape with wider line and layer distances." + (hintMore || ""), line);
    this.stoppedAt = { line: line, file: this.file, mainLine: p.mainLine, code: "event-limit" };
    for (k in this.glob) vars[this.spell[k] || k] = this.glob[k];
    for (k in this.topLoc) vars[this.spell[k] || k] = this.topLoc[k];
    for (k in this.S) S[k] = this.S[k];
    for (k in this.stats) st[k] = this.stats[k];
    st.steps = this.steps; st.events = this.events.length;
    this.kept = { problem: p, variables: vars, settings: S, stats: st, pending: this.pend.n > 0,
      paths: a.paths, dots: a.dots, dark: a.dark, points: a.points, pathLength: a.pathLength, writeSeconds: a.writeSeconds, stagePositions: a.nSpots,
      top: a.hi[2] === -Infinity ? null : a.hi[2], height: a.lastZ,
      loops: this.passes.filter(function (q) { return q.of === null || q.of > 1; }).slice(0, 2).map(function (q) { return { line: q.st.line, file: q.file, pass: q.pass, of: q.of }; }) };
    this.counting = true; this.countFrom = Date.now(); this.countTick = 0;
    if (!(this.maxCountMs > 0)) this.maxCountMs = COUNT_MS;
    return p;
  };
  /* One exposure of the whole job: n lines of the length len (µm, the part with the laser on) at the speed v, or n points
     of ms milliseconds, around the stage position o; dark: how many lines or points had power 0 all along. Those are
     moves with the laser off: they are counted apart, and not as written. */
  Runtime.prototype.tally = function (o, lines, len, v, dots, ms, npts, dark) {
    var a = this.all, key;
    a.points += npts;
    if (dark) { a.dark += dark; if (!lines && !dots) return; }
    a.paths += lines; a.dots += dots; a.pathLength += len;
    a.writeSeconds += (v > 0 ? len / v : 0) + dots * ms / 1000;
    if (o[0] === a.sx && o[1] === a.sy) return;        /* the stage has not moved since the last exposure */
    a.sx = o[0]; a.sy = o[1];
    key = Math.round(o[0] * 1000) + "," + Math.round(o[1] * 1000);
    if (a.spots[key] === undefined && a.nSpots < 100000) { a.spots[key] = 1; a.nSpots++; }
  };
  Runtime.prototype.reach = function (x, y, z) {
    var lo = this.all.lo, hi = this.all.hi;
    if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x;
    if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y;
    if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z;
    this.all.lastZ = z;                                /* the height of what was written last */
  };
  Runtime.prototype.setS = function (name, value, st) {
    this.S[name] = value; this.isSet[name] = true;
    this.emit({ type: "setting", index: 0, line: st.line, file: this.file, mainLine: this.mainLine, name: name, value: value });
  };
  /* remember that a start value of the simulator's own choice was really used */
  Runtime.prototype.use = function (name, st, value) {
    if (this.isSet[name] || this.assumed[name]) return;
    this.assumed[name] = { name: name, value: value === undefined ? this.S[name] : value, line: st.line, file: this.file };
  };
  Runtime.prototype.checkPower = function (v, what, st, extra) {
    if (v > 100) this.fail("laserpower-range", what + " " + show(v) + " is above 100." + (extra || ""),
      "Laser power is a percentage of the power scale, from 0 to 100. For more than the calibrated power raise PowerScaling: PowerScaling 1.2 with LaserPower 100 gives 120 %. (What the real machine does with a value above 100 is not documented; the simulator stops.)", st.line);
    if (v < 0) this.fail("laserpower-range", what + " " + show(v) + " is below 0." + (extra || ""), "Laser power is a percentage from 0 to 100.", st.line);
  };

  /* ---- points and Write ---- */

  Runtime.prototype.point = function (st) {
    var S = this.S, pend = this.pend, x, y, z, p, v = st.vars;
    if (++this.nPoints > this.maxPoints && !this.counting)
      this.overflow("the job has more than the " + count(this.maxPoints) + " points it keeps",
        " Fewer points per line help too." + (pend.n > this.maxPoints / 4 ? " Only if that was not meant: " + count(pend.n) + " points since " + this.at(pend.line, pend.file) + " are still waiting for their Write." : ""), st.line);
    /* points that wait for their Write are held in memory, counting or not: a loop that never writes ends here */
    if (pend.n >= this.maxPoints) throw new GwlCountEnd();
    if (v === null) { x = st.x; y = st.y; z = st.z; p = st.p; }
    else {
      x = v[0] === null ? st.x : this.getVar(v[0]);
      y = v[1] === null ? st.y : this.getVar(v[1]);
      z = v[2] === null ? st.z : this.getVar(v[2]);
      p = v[3] === null ? st.p : this.getVar(v[3]);
      if (st.sign !== null) {                                 /* -$x in a point line */
        v = st.sign;
        if (v[0] < 0) x = x === 0 ? 0 : -x;
        if (v[1] < 0) y = y === 0 ? 0 : -y;
        if (v[2] < 0) z = z === 0 ? 0 : -z;
        if (v[3] < 0) p = p === 0 ? 0 : -p;
        if (!this.seen["point-sign"]) this.noteOnce("point-sign", "note", "A sign stands in front of a variable in this point line; the simulator takes the value with that sign.",
          "Public scripts work the value out first (set $x = -$half) and write the plain variable. Whether every version of the machine software reads a sign here is not confirmed." + CHECK, st.line);
      }
    }
    if (pend.n === 0) { pend.line = st.line; pend.file = this.file; pend.mainLine = this.mainLine; }
    if (S.ScanMode === "galvo") { x += S.GalvoXOffset; y += S.GalvoYOffset; }
    pend.x.push(x + S.XOffset); pend.y.push(y + S.YOffset); pend.z.push(z + S.ZOffset);
    if (st.n === 4) {
      if (S.PowerValues === false) {
        this.noteOnce("fourth-ignored", "note", "The fourth value of this point is ignored, because PowerValuesOff is in force.",
          "Write PowerValuesOn before points that carry their own laser power.", st.line);
        pend.p.push(NaN);
      } else {
        if (S.PowerValues === null) this.noteOnce("powervalues-startup", "note",
          "This point has a fourth value (a laser power) but the script never said PowerValuesOn. The simulator uses the value.",
          "Whether a real machine reads the fourth value without PowerValuesOn is not public. Write PowerValuesOn before such points and PowerValuesOff after them." + CHECK, st.line);
        this.checkPower(p, "The laser power in the fourth value,", st);
        pend.p.push(p); pend.has4 = true;
      }
    } else pend.p.push(NaN);
    pend.n++;
  };
  Runtime.prototype.getVar = function (key) {
    var v = this.loc[key];
    if (v === undefined) { v = this.glob[key]; if (v === undefined) this.undefinedVariable(key, this.spell[key] || key); }
    return v;
  };

  /* checks that belong to every exposure (path, dot or text) */
  Runtime.prototype.beforeExposure = function (st) {
    var S = this.S, dx, dy;
    this.use("ScanMode", st);
    this.settle();
    if (!this.exposed) {                                      /* the first exposure: from here on a piezo move shifts what is written */
      this.exposed = true;
      if (S.ScanMode === "galvo") this.piezoStart = [S.PiezoX, S.PiezoY];
    }
    if (S.ScanMode === "galvo") {                             /* the piezo was moved since the last exposure: say so where something lands shifted, once */
      dx = S.PiezoX - this.piezoStart[0]; dy = S.PiezoY - this.piezoStart[1];
      if (this.piezoMovedLine && (dx !== this.piezoAt[0] || dy !== this.piezoAt[1])) this.noteOnce("piezogoto-shift", "note",
        "The piezo was moved after the job had begun to write (PiezoGoto in GalvoScanMode): everything written from here on lands shifted by that move, like after a stage move.",
        "That follows from the description of GalvoScanMode (points are relative to the stage and piezo position); an equal and opposite PiezoGotoX therefore undoes a GalvoXOffset. The shift counts from where the piezo stood when the first line was written." + CHECK, this.piezoMovedLine);
      this.piezoAt = [dx, dy]; this.piezoMovedLine = 0;
    }
    if (this.turned()) this.axisNote(st);
    if (this.stageMovedLine) {
      this.noteOnce("stage-move-interface", "note",
        "The stage was moved (" + this.at(this.stageMovedLine, this.stageMovedFile) + ") and this is written without finding the interface again.",
        "On a real, slightly tilted substrate the surface is at another height after a stage move; DeScribe writes FindInterfaceAt for every block. The simulated substrate is flat.", st.line);
      this.stageMovedLine = 0;
    }
  };

  Runtime.prototype.write = function (st) {
    var S = this.S, pend = this.pend, n = pend.n, i, pts, power, powerMw, base, dz, on, any, lo, hi, r2, v, off, d, copies, c, q, first, turned, up, same;
    if (st.terminator) this.noteOnce("old-terminator", "note", "The line '-999 -999 -999' is the Write of very old GWL files; the simulator reads it as Write.",
      "Seen in one repository of old files only. Use Write in new scripts.", st.line);
    else if (st.extra) this.warnLine("extra-text", "warning", "Write takes no value; the rest of this line is ignored.", "", st);
    if (n === 0) return;
    if (this.counting) { this.countWrite(); return; }
    this.beforeExposure(st);
    this.use("ExposureMode", st);
    v = this.interfaceAt();
    dz = S.ZDrive - v;                                            /* height of a point: (z + ZOffset) + dz */
    turned = this.turned(); up = S.ZDrive + v;                    /* with the axes turned: up - (z + ZOffset); the z-drive is turned where it moves */
    first = { line: pend.line, file: pend.file };

    /* ranges */
    if (S.ScanMode === "piezo") {
      lo = Infinity; hi = -Infinity;
      for (i = 0; i < n; i++) {
        v = pend.x[i]; if (v < lo) lo = v; if (v > hi) hi = v;
        v = pend.y[i]; if (v < lo) lo = v; if (v > hi) hi = v;
        v = pend.z[i]; if (v < lo) lo = v; if (v > hi) hi = v;
      }
      if (lo < -RANGE_SLACK || hi > PIEZO_RANGE + RANGE_SLACK) this.noteOnce("piezo-range", "warning",
        "In PiezoScanMode a coordinate (with its offset) is " + show(lo < -RANGE_SLACK ? lo : hi) + " µm, outside the piezo range of 0 to " + PIEZO_RANGE + " µm.",
        "Keep piezo coordinates between 0 and 300; move larger steps with the stage. What the real machine does outside the range is not public: this warning is the simulator's.", st.line);
      if (S.ExposureMode === "continuous" && S.ScanSpeed > 1000) this.noteOnce("piezo-speed", "note",
        "PiezoScanMode with ScanSpeed " + show(S.ScanSpeed) + " µm/s: the piezo stage is slow.",
        "The two public sources that name a piezo speed use 100 and 200 µm/s, and one recommends a PiezoSettlingTime of 100 to 500 ms for piezo printing.", st.line);
    } else {
      lo = Infinity; hi = -Infinity;
      for (i = 0; i < n; i++) { v = pend.z[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (lo < -RANGE_SLACK || hi > PIEZO_RANGE + RANGE_SLACK) this.noteOnce("piezo-z-range", "note",
        "z" + (S.ZOffset ? " plus ZOffset" : "") + " is " + show(lo < -RANGE_SLACK ? lo : hi) + " µm here. In GalvoScanMode z is moved by the piezo, whose range is 0 to " + PIEZO_RANGE + " µm.",
        lo < -RANGE_SLACK ? "One printed job adds 'ZOffset 20' (with FindInterfaceAt 20.3) to keep z above 0. What the real machine does below 0 is not public."
                   : "For taller parts the z-drive is used (AddZDrivePosition).", st.line);
      if (this.fieldDiameter) {
        r2 = 0;
        for (i = 0; i < n; i++) { v = pend.x[i] * pend.x[i] + pend.y[i] * pend.y[i]; if (v > r2) r2 = v; }
        if (Math.sqrt(r2) > this.fieldDiameter / 2 + 1e-9) this.noteOnce("galvo-field", "warning",
          "A point lies " + show(Math.round(100 * Math.sqrt(r2)) / 100) + " µm from the optical axis, outside the scan field of this objective (about " + show(this.fieldDiameter) + " µm across).",
          "Away from the axis the focus gets weaker and distorted; it is not a hard limit. Split wide structures into blocks and move the stage between them.", st.line);
      }
      if (S.ExposureMode === "continuous" && S.ScanSpeed > GALVO_FAST) this.noteOnce("galvo-speed", "note",
        "ScanSpeed " + show(S.ScanSpeed) + " µm/s is " + show(S.ScanSpeed / 1000) + " mm/s. Is that meant?",
        "The one public text that names an upper end calls 100 mm/s (ScanSpeed 100000) the recommended maximum scan speed for the 25x objective; for the other objectives no public value was found, and no public starting value is faster. The simulator writes with the speed as given." + CHECK, st.line);
    }

    /* power */
    base = S.LaserPower * S.PowerScaling;
    if (pend.has4) {
      any = false; power = new Array(n); powerMw = new Array(n);
      for (i = 0; i < n; i++) {
        v = pend.p[i];
        if (v !== v) { v = S.LaserPower; any = true; }
        power[i] = v * S.PowerScaling; powerMw[i] = power[i] * this.refMw / 100;
      }
      if (any) this.use("LaserPower", st);
      if (S.PowerScaling !== 1) this.noteOnce("fourth-scaling", "note", "The per-point laser power is multiplied by PowerScaling " + show(S.PowerScaling) + " here.",
        "Whether the real machine applies PowerScaling to the fourth value is not stated in public." + CHECK, st.line);
    } else { this.use("LaserPower", st); power = base; powerMw = base * this.refMw / 100; }

    if (S.ExposureMode === "pulsed") {
      this.use("ExposureTime", st);
      if (!this.isSet.ExposureTime) this.noteOnce("exposuretime-unset", "warning", "PulsedMode is on but ExposureTime was never set.",
        "The simulator uses " + show(S.ExposureTime) + " ms, its own choice. Set it yourself, for example: ExposureTime 10", st.line);
      if (n > 1) this.noteOnce("pulsed-many-points", "note", "Several points before one Write in PulsedMode: the simulator exposes each programmed point once.",
        "On a real machine the result also depends on ConnectPointsOn / ConnectPointsOff (extra points in between). Printed jobs use one point per Write." + CHECK, st.line);
      this.lit(power);
      for (i = 0; i < n; i++) {
        q = this.emit(this.zFacts({ type: "dot", index: 0, line: st.line, file: this.file, mainLine: this.mainLine,
          at: turned ? [this.turnX(pend.x[i]), pend.y[i], up - pend.z[i]] : [pend.x[i], pend.y[i], pend.z[i] + dz],
          power: pend.has4 ? power[i] : power, powerMw: pend.has4 ? powerMw[i] : powerMw,
          exposure: S.ExposureTime, scan: S.ScanMode, stage: this.origin(), firstLine: first.line }, turned, false));
        on = (pend.has4 ? power[i] : power) > 0;
        this.tally(q.stage, 0, 0, 0, on ? 1 : 0, S.ExposureTime, 1, on ? 0 : 1);
        if (on) this.reach(q.at[0] + q.stage[0], q.at[1] + q.stage[1], q.at[2]);
        if (!this.counting) { this.stats[on ? "dots" : "dark"]++; this.stats.points++; }
      }
    } else if (n === 1) {
      this.warnLine("single-point", "warning", "Only one point came before this Write, so there is no line to write.",
        "A line needs two points. For a single exposed spot switch to PulsedMode and set ExposureTime.", st);
    } else {
      this.use("ScanSpeed", st);
      pts = new Array(n); same = true;
      for (i = 0; i < n; i++) {
        pts[i] = turned ? [this.turnX(pend.x[i]), pend.y[i], up - pend.z[i]] : [pend.x[i], pend.y[i], pend.z[i] + dz];
        if (same && i > 0 && (pend.x[i] !== pend.x[0] || pend.y[i] !== pend.y[0] || pend.z[i] !== pend.z[0])) same = false;
      }
      if (same) this.noteOnce("zero-length", "note", (n === 2 ? "Both points" : "All " + n + " points") + " of this line are the same place, so the line has no length and nothing is written there.",
        "A line needs two different points. For a single exposed spot switch to PulsedMode and set ExposureTime.", st.line);
      copies = S.LineNumber;
      if (copies <= 1) this.emitPath(st, pts, power, powerMw, S.ScanSpeed, false, 0, 0, first.line);
      else {
        this.use("LineDistance", st);
        d = S.LineDistance / 1000;                                   /* nm -> µm */
        this.noteOnce("linenumber-geometry", "note", "LineNumber " + copies + ": the simulator draws the lines side by side in the x-y plane, centred on the programmed line.",
          "Where the machine really puts the extra lines is not described in any public source. An assumption." + CHECK, st.line);
        if (!this.isSet.LineDistance) this.noteOnce("linedistance-unset", "warning", "LineNumber is " + copies + " but LineDistance was never set, so all the lines fall on top of each other here.",
          "Set the spacing in nanometres, for example: LineDistance 200. (The start-up value of a real machine is not public.)", st.line);
        else if (d > 0 && S.LineDistance < 10) this.noteOnce("linedistance-unit", "warning", "LineDistance " + show(S.LineDistance) + " means " + show(S.LineDistance) + " nanometres: the unit is nm, not µm.",
          "For a spacing of " + show(S.LineDistance) + " µm write LineDistance " + show(S.LineDistance * 1000) + ".", st.line);
        if (copies % 2 === 0) this.noteOnce("linenumber-even", "note", "With an even LineNumber the programmed line itself is not written: the lines lie on both sides of it.",
          "Use an odd LineNumber when the centre line matters.", st.line);
        for (c = 0; c < copies; c++) {
          off = (c - (copies - 1) / 2) * d;
          q = off === 0 ? pts : offsetPolyline(pts, off);
          this.emitPath(st, q, power, powerMw, S.ScanSpeed, false, c + 1, copies, first.line);
        }
      }
    }
    pend.x = []; pend.y = []; pend.z = []; pend.p = []; pend.n = 0; pend.has4 = false;
  };

  /* where the origin of the points lies on the substrate: the stage position, plus, in GalvoScanMode, how far the piezo
     has moved since the first exposure (a PiezoGoto in the header only says where the piezo starts: it shifts nothing);
     with the axes turned a piezo move in x counts the other way round, like the x of the points */
  Runtime.prototype.origin = function () {
    var S = this.S, o = this.place();
    if (S.ScanMode !== "galvo") return o;
    return [this.turned() ? o[0] - S.PiezoX + this.piezoStart[0] : o[0] + S.PiezoX - this.piezoStart[0], o[1] + S.PiezoY - this.piezoStart[1]];
  };
  Runtime.prototype.emitPath = function (st, pts, power, powerMw, speed, isText, copy, of, firstLine) {
    var S = this.S, len = 0, lit = 0, i, a, b, dx, dy, dz, ev, each = typeof power !== "number", on = anyPower(power);
    for (i = 1; i < pts.length; i++) {
      a = pts[i - 1]; b = pts[i]; dx = b[0] - a[0]; dy = b[1] - a[1]; dz = b[2] - a[2];
      dx = Math.sqrt(dx * dx + dy * dy + dz * dz); len += dx;
      if (each ? power[i - 1] > 0 || power[i] > 0 : on) lit += dx;      /* the laser is on between two points unless both have power 0 */
    }
    ev = this.zFacts({ type: "path", index: 0, line: st.line, file: this.file, mainLine: this.mainLine,
      points: pts, power: power, powerMw: powerMw, speed: speed, scan: S.ScanMode, stage: this.origin(), text: isText,
      length: len, firstLine: firstLine }, this.turned(), isText);
    if (of > 1) { ev.copy = copy; ev.of = of; }
    this.lit(power);
    this.emit(ev);
    this.tally(ev.stage, on ? 1 : 0, lit, speed, 0, 0, pts.length, on ? 0 : 1);
    if (on) for (i = 0; i < pts.length; i++) this.reach(pts[i][0] + ev.stage[0], pts[i][1] + ev.stage[1], pts[i][2]);
    if (this.counting) return ev;
    this.stats[on ? "paths" : "dark"]++; this.stats.points += pts.length; this.stats.pathLength += lit;
    if (isText && on) this.stats.textPaths++;
    return ev;
  };
  /* The first exposure with the laser on (a power above 0; with a power for each point, any of them): the InvertZAxis
     value in force there is what the job says about its z axis where it starts to write (result.invertZAxis.atFirstExposure).
     A header may set one value and the job another before anything is written; a line written with power 0 is a move. */
  Runtime.prototype.lit = function (power) {
    if (this.invertFirst === null && anyPower(power)) this.invertFirst = this.S.InvertZAxis;
  };
  /* is the laser on anywhere on this exposure (a power, or one for each point)? */
  function anyPower(power) {
    if (typeof power === "number") return power > 0;
    for (var i = 0; i < power.length; i++) if (power[i] > 0) return true;
    return false;
  }
  /* What the script said about z, for the report of the print: turned (x and z count the other way round for this
     exposure), zOffset and interfaceAt (the values in force; text takes no ZOffset). Left out when false or 0. */
  Runtime.prototype.zFacts = function (ev, turned, isText) {
    var S = this.S, v = S.InterfaceAt < 0 && !turned ? 0 : S.InterfaceAt;    /* the value in force (interfaceAt()) */
    if (turned) { ev.turned = true; ev.invertZAxis = S.InvertZAxis; }
    if (!isText && S.ZOffset !== 0) ev.zOffset = S.ZOffset;
    if (v !== 0) ev.interfaceAt = v;
    return ev;
  };
  /* A Write beyond the limit of kept events: nothing is made or checked, the exposure is only counted. The copies of
     LineNumber count with the length of the programmed line (on a curve they differ a little). */
  Runtime.prototype.countWrite = function () {
    this.settle();
    var S = this.S, pend = this.pend, n = pend.n, i, len = 0, dx, dy, dz, o = this.origin(), copies, v, zd, turned = this.turned(), z;
    var base = S.LaserPower * S.PowerScaling, scale = S.PowerScaling, each = pend.has4, on = !each && base > 0, nOn = 0, was = false, q;
    v = S.InterfaceAt < 0 && !turned ? 0 : S.InterfaceAt; zd = turned ? S.ZDrive + v : S.ZDrive - v;
    if (each) { for (i = 0; i < n; i++) { q = pend.p[i]; if ((q !== q ? S.LaserPower : q) * scale > 0) nOn++; } } else if (on) nOn = n;
    var exposes = nOn > 0 && (S.ExposureMode === "pulsed" || n > 1);
    if (exposes && this.invertFirst === null) this.invertFirst = S.InvertZAxis;       /* the first exposure of the job lies beyond the kept part */
    for (i = 0; exposes && i < n; i++) {
      if (each) { q = pend.p[i]; on = (q !== q ? S.LaserPower : q) * scale > 0; }
      z = turned ? zd - pend.z[i] : pend.z[i] + zd;
      if (on || S.ExposureMode !== "pulsed") this.reach((turned ? this.turnX(pend.x[i]) : pend.x[i]) + o[0], pend.y[i] + o[1], z);
      if (i > 0 && (on || was)) { dx = pend.x[i] - pend.x[i - 1]; dy = pend.y[i] - pend.y[i - 1]; dz = pend.z[i] - pend.z[i - 1]; len += Math.sqrt(dx * dx + dy * dy + dz * dz); }
      was = on;
    }
    if (S.ExposureMode === "pulsed") this.tally(o, 0, 0, 0, nOn, S.ExposureTime, n, n - nOn);
    else if (n > 1) { copies = S.LineNumber > 1 ? S.LineNumber : 1; this.tally(o, nOn ? copies : 0, len * copies, S.ScanSpeed, 0, 0, n * copies, nOn ? 0 : copies); }
    pend.x = []; pend.y = []; pend.z = []; pend.p = []; pend.n = 0; pend.has4 = false;
  };

  /* a parallel copy of a polyline, shifted by `off` µm to the left of the direction of travel, in the x-y plane */
  function offsetPolyline(pts, off) {
    var n = pts.length, nx = new Array(n - 1), ny = new Array(n - 1), i, dx, dy, l, any = false, out = new Array(n);
    var closed, ax, ay, bx, by, mx, my, m2, k, lastx = 0, lasty = 0, has = false;
    for (i = 0; i < n - 1; i++) {
      dx = pts[i + 1][0] - pts[i][0]; dy = pts[i + 1][1] - pts[i][1]; l = Math.sqrt(dx * dx + dy * dy);
      if (l > 1e-12) { nx[i] = -dy / l; ny[i] = dx / l; any = true; } else { nx[i] = NaN; ny[i] = NaN; }
    }
    if (!any) { for (i = 0; i < n; i++) out[i] = [pts[i][0], pts[i][1], pts[i][2]]; return out; }   /* a vertical line: no side in x-y */
    for (i = 0; i < n - 1; i++) {                               /* segments without a direction in x-y take their neighbour's */
      if (nx[i] === nx[i]) { lastx = nx[i]; lasty = ny[i]; has = true; }
      else if (has) { nx[i] = lastx; ny[i] = lasty; }
    }
    for (i = n - 2; i >= 0; i--) {
      if (nx[i] === nx[i]) { lastx = nx[i]; lasty = ny[i]; }
      else { nx[i] = lastx; ny[i] = lasty; }
    }
    dx = pts[n - 1][0] - pts[0][0]; dy = pts[n - 1][1] - pts[0][1]; l = pts[n - 1][2] - pts[0][2];
    closed = n > 3 && dx * dx + dy * dy + l * l < 1e-8;          /* ends within 0.1 nm: a loop, so its two ends form a corner too */
    for (i = 0; i < n; i++) {
      if (i === 0) { if (closed) { ax = nx[n - 2]; ay = ny[n - 2]; } else { ax = nx[0]; ay = ny[0]; } bx = nx[0]; by = ny[0]; }
      else if (i === n - 1) { ax = nx[n - 2]; ay = ny[n - 2]; if (closed) { bx = nx[0]; by = ny[0]; } else { bx = ax; by = ay; } }
      else { ax = nx[i - 1]; ay = ny[i - 1]; bx = nx[i]; by = ny[i]; }
      mx = ax + bx; my = ay + by; m2 = mx * mx + my * my;
      if (m2 < 1e-9) { mx = bx; my = by; }                       /* a full turn back: no sensible corner */
      else {
        k = 2 / m2;                                             /* mitre: the corner of the two shifted segments */
        if (k * Math.sqrt(m2) > 3) k = 3 / Math.sqrt(m2);       /* but not further out than three line distances */
        mx *= k; my *= k;
      }
      out[i] = [pts[i][0] + off * mx, pts[i][1] + off * my, pts[i][2]];
    }
    return out;
  }

  /* ---- text ---- */

  function formatText(R, st, fmt, vals) {
    var used = 0, missing = false;
    var out = fmt.replace(/%(?:%|_(\d+)f|(0?)(\d*)(?:\.(\d*))?([duf])|([A-Za-z]))/g, function (all, under, zero, width, prec, conv, other) {
      var v, s, w, neg;
      if (all === "%%") return "%";
      if (other !== undefined) {
        R.warnLine("format-unknown", "warning", "The placeholder " + all + " is not known; it is printed as it stands.",
          "Placeholders seen in real scripts: %d, %u, %05d, %f, %.0f, %.1f, %1.2f.", st);
        return all;
      }
      if (used >= vals.length) { missing = true; return all; }
      v = vals[used++];
      if (under !== undefined) {
        R.noteOnce("format-underscore", "note", "The placeholder " + all + " is printed as a number with " + under + " decimals.",
          "It occurs in one tool's output; what the underscore means exactly is not documented." + CHECK, st.line);
        return v.toFixed(Math.min(20, parseInt(under, 10)));
      }
      if (conv === "f") s = v.toFixed(prec === undefined ? 6 : prec === "" ? 0 : Math.min(20, parseInt(prec, 10)));   /* "%0.f": no decimals */
      else {
        if (Math.abs(v - Math.round(v)) > 1e-9) R.noteOnce("format-rounding", "note", all + " prints a whole number; the value " + show(v) + " is rounded to " + Math.round(v) + " here.",
          "Whether the real machine rounds or cuts off is not documented. Use %.1f to see decimals.", st.line);
        s = String(Math.round(v) === 0 ? 0 : Math.round(v));
      }
      w = width ? Math.min(100, parseInt(width, 10)) : 0;       /* a typing error such as %9999999999d must not fill the memory */
      if (s.length < w) {
        if (zero === "0") { neg = s.charAt(0) === "-"; if (neg) s = s.slice(1); while (s.length < w - (neg ? 1 : 0)) s = "0" + s; if (neg) s = "-" + s; }
        else while (s.length < w) s = " " + s;
      }
      return s;
    });
    if (missing) R.warnLine("format-count", "warning", "The text has more placeholders than values after the #.", "Give one value per placeholder: \"%d#%d\" # ($a, $b)", st);
    else if (used < vals.length) R.warnLine("format-count", "warning", "There are more values after the # than placeholders in the text; the extra ones are not shown.", "Add a placeholder such as %d for each value.", st);
    return out;
  }
  Runtime.prototype.textOf = function (st) {
    var vals = [], i;
    for (i = 0; i < st.args.length; i++) vals.push(this.num(st.args[i]));
    if (st.unquoted) this.warnLine("text-quotes", "warning", st.d.name + ": the text should stand in double quotation marks.",
      "Write: " + st.d.name + " \"" + st.fmt + "\". (One tool sends it without marks; nothing else is known about that.)", st);
    return formatText(this, st, st.fmt, vals);
  };

  var HANDLERS = Object.create(null);

  HANDLERS.writetext = function (R, st) {
    var S = R.S, text = R.textOf(st).replace(/\\n/g, "\n"), lines = text.split("\n"), L = lines.length, j, k, i, lay, s, pts, power, spacing, oy, z, unknown = [], turned;
    R.beforeExposure(st);
    if (!R.isSet.TextLaserPower || !R.isSet.TextScanSpeed) R.noteOnce("text-own-settings", "note",
      "WriteText does not use LaserPower and ScanSpeed. The script never set " + (!R.isSet.TextLaserPower ? "TextLaserPower" : "") + (!R.isSet.TextLaserPower && !R.isSet.TextScanSpeed ? " and " : "") + (!R.isSet.TextScanSpeed ? "TextScanSpeed" : "") +
      ", so the simulator writes the text with " + (!R.isSet.TextLaserPower ? "TextLaserPower " + show(S.TextLaserPower) : "") + (!R.isSet.TextLaserPower && !R.isSet.TextScanSpeed ? " and " : "") + (!R.isSet.TextScanSpeed ? "TextScanSpeed " + show(S.TextScanSpeed) : "") + ".",
      "Text has its own settings and a fixed PowerScaling of 1.0, so labels can come out too weak or burnt although the structure is fine. Set TextLaserPower and TextScanSpeed yourself. (The values used here are the simulator's own choice.)", st.line);
    R.use("TextLaserPower", st); R.use("TextScanSpeed", st);
    spacing = S.LineSpacingY;
    if (L > 1 && spacing === null) { spacing = -1.5 * S.TextFontSize; R.use("LineSpacingY", st, spacing); }
    R.noteOnce("text-approximation", "note", "Text is drawn with the simulator's own single-stroke letters; small letters appear as small capitals.",
      "The letter shapes of the machine and the exact anchoring of the text are not public. The simulator puts the first letter of the last text line at the text position and does not add the X/Y/Z offsets. An approximation." + CHECK, st.line);
    if (S.LineNumber > 1) R.noteOnce("linenumber-text", "note", "LineNumber " + S.LineNumber + " is in force, but the simulator writes text as single lines.",
      "One printed job sets LineNumber 2 before WriteText; whether the machine applies it to text is not documented.", st.line);
    power = S.TextLaserPower;                                    /* text uses a fixed PowerScaling of 1.0 */
    z = R.interfaceAt(); turned = R.turned();                    /* the same axes as the points */
    z = turned ? S.ZDrive + z - S.TextPositionZ : S.TextPositionZ + S.ZDrive - z;
    R.say("WriteText: " + text.replace(/\n/g, " / "), "text", st);
    for (j = 0; j < L; j++) {
      lay = lineStrokes(lines[j], S.TextFontSize);
      oy = S.TextPositionY - (L - 1 - j) * (spacing || 0);
      for (k = 0; k < lay.strokes.length; k++) {
        s = lay.strokes[k].points; pts = new Array(s.length);
        for (i = 0; i < s.length; i++) pts[i] = [turned ? R.turnX(S.TextPositionX + s[i][0]) : S.TextPositionX + s[i][0], oy + s[i][1], z];
        R.emitPath(st, pts, power, power * R.refMw / 100, S.TextScanSpeed, true, 0, 0, st.line);
      }
      for (k = 0; k < lay.unknown.length; k++) if (unknown.indexOf(lay.unknown[k]) < 0) unknown.push(lay.unknown[k]);
    }
    if (unknown.length) R.warnLine("font-character", "note", "The simulator's letters do not include " + unknown.map(function (c) { return "'" + c + "'"; }).join(", ") + "; a box is drawn instead.",
      "The font has capitals, digits and a few signs.", st);
  };
  HANDLERS.messageout = function (R, st) {
    var text = R.textOf(st).replace(/\\n/g, "\n");
    R.say(text, "message", st);
    R.emit({ type: "message", index: 0, line: st.line, file: R.file, mainLine: R.mainLine, text: text });
  };

  /* ---- commands with one number ---- */

  HANDLERS.laserpower = function (R, st, v) { R.checkPower(v, "LaserPower", st); R.setS("LaserPower", v, st); };
  HANDLERS.powerscaling = function (R, st, v) {
    if (v < 0) R.fail("value-range", "PowerScaling " + show(v) + " is negative.", "PowerScaling is a factor; 1.0 is the default.", st.line);
    if (v === 0) R.warnLine("powerscaling-zero", "warning", "PowerScaling 0 makes every laser power 0: nothing is exposed until it is set again.",
      "PowerScaling is a factor on the power scale; 1.0 is the default.", st);
    R.setS("PowerScaling", v, st);
  };
  HANDLERS.multlaserpower = function (R, st, v) {
    var old = R.S.LaserPower, nv = old * v;
    R.use("LaserPower", st);
    if (v < 0) R.fail("value-range", "MultLaserPower " + show(v) + " is negative.", "The factor must be 0 or larger.", st.line);
    R.checkPower(nv, "LaserPower", st, " (MultLaserPower " + show(v) + " turns " + show(old) + " into " + show(nv) + ".)");
    R.setS("LaserPower", nv, st);
  };
  HANDLERS.scanspeed = function (R, st, v) {
    if (!(v > 0)) R.fail("value-range", "ScanSpeed " + show(v) + " is not a speed the focus can travel at.", "ScanSpeed is in µm/s and must be larger than 0, for example ScanSpeed 10000.", st.line);
    R.setS("ScanSpeed", v, st);
  };
  HANDLERS.exposuretime = function (R, st, v) {
    if (v < 0) R.fail("value-range", "ExposureTime " + show(v) + " is negative.", "ExposureTime is in milliseconds and must be 0 or larger.", st.line);
    R.setS("ExposureTime", v, st);
  };
  HANDLERS.xoffset = function (R, st, v) { R.setS("XOffset", v, st); };
  HANDLERS.yoffset = function (R, st, v) { R.setS("YOffset", v, st); };
  HANDLERS.zoffset = function (R, st, v) { R.setS("ZOffset", v, st); };
  HANDLERS.galvoxoffset = function (R, st, v) { R.setS("GalvoXOffset", v, st); };
  HANDLERS.galvoyoffset = function (R, st, v) { R.setS("GalvoYOffset", v, st); };
  HANDLERS.addxoffset = function (R, st, v) { R.setS("XOffset", R.S.XOffset + v, st); };
  HANDLERS.addyoffset = function (R, st, v) { R.setS("YOffset", R.S.YOffset + v, st); };
  HANDLERS.addzoffset = function (R, st, v) { R.setS("ZOffset", R.S.ZOffset + v, st); };
  /* nx, ny: the new position as the script counts it (S.StageX, S.StageY). The event says where the stage goes on the
     sample (from, to); written: the move in the script's own numbers; turned: true when its x counts the other way. */
  Runtime.prototype.moveStage = function (nx, ny, st) {
    var S = this.S, from = this.place(), was = [S.StageX, S.StageY], to, ev, sign = this.early === null && this.turned() ? -1 : 1;
    if (this.early === null && sign !== this.stageSign) {        /* InvertZAxis changed since the last move: the place stays, the direction of x changes */
      this.stageShift = sign < 0 ? from[0] + S.StageX : from[0] - S.StageX; this.stageSign = sign;
    }
    S.StageX = nx; S.StageY = ny; to = this.place();
    if (nx !== was[0] || ny !== was[1]) { this.stageMovedLine = st.line; this.stageMovedFile = this.file; }
    ev = { type: "stage", index: 0, line: st.line, file: this.file, mainLine: this.mainLine, from: from, to: to, velocity: S.StageVelocity };
    if (sign < 0) { ev.turned = true; ev.written = [nx - was[0], ny - was[1]]; }
    this.emit(ev);
    if (this.early !== null && !this.counting) this.early.push(ev);
    if (Math.abs(nx) > STAGE_RANGE || Math.abs(ny) > STAGE_RANGE) this.noteOnce("stage-range", "warning",
      "The stage is now " + show(Math.max(Math.abs(nx), Math.abs(ny)) / 1000) + " mm from the centre; the motorised stage of these printers covers about 100 mm x 100 mm.",
      "Stage moves are in micrometres: MoveStageX 1000 is one millimetre.", st.line);
  };
  HANDLERS.movestagex = function (R, st, v) { R.moveStage(R.S.StageX + v, R.S.StageY, st); };
  HANDLERS.movestagey = function (R, st, v) { R.moveStage(R.S.StageX, R.S.StageY + v, st); };
  function stageGotoNote(R, st) {
    R.noteOnce("stagegoto-origin", "note", "StageGoto moves to an absolute stage position; the simulator takes (0,0) as the centre of the sample position and micrometres as the unit.",
      "Unit and origin are not stated for this command in public; they are assumed from CenterStage and MoveStage." + CHECK, st.line);
  }
  HANDLERS.stagegotox = function (R, st, v) { stageGotoNote(R, st); R.moveStage(v, R.S.StageY, st); };
  HANDLERS.stagegotoy = function (R, st, v) { stageGotoNote(R, st); R.moveStage(R.S.StageX, v, st); };
  HANDLERS.centerstage = function (R, st) { R.moveStage(0, 0, st); };
  function piezoGoto(R, st, axis, v) {
    var p;
    if (v < 0 || v > PIEZO_RANGE) R.warnLine("piezo-range", "warning", "PiezoGoto" + axis + " " + show(v) + " is outside the piezo range of 0 to " + PIEZO_RANGE + " µm.",
      "What the real machine does outside the range is not public: this warning is the simulator's.", st);
    if (axis === "Z") {
      if (R.S.ScanMode === "galvo" && !R.seen["piezogoto-z"]) p = R.noteOnce("piezogoto-z", "note", "PiezoGotoZ " + show(v) + ": the position is stored, but the z of the points is not shifted by it here.",
        "The next point line sets z again. To lift everything that follows use ZOffset, or AddZDrivePosition.", st.line);
      if (p && !R.exposed) p.routine = true;
    } else if (R.S.ScanMode === "galvo") {
      if (!R.exposed) R.noteOnce("piezogoto-start", "note",
        "PiezoGoto" + axis + " before anything is written: taken as the position the piezo starts from. The job is not shifted by it.",
        "In GalvoScanMode a point is counted from the piezo position, so a PiezoGoto later in the job does shift what follows." + CHECK, st.line);
      else if (!R.piezoMovedLine) R.piezoMovedLine = st.line;      /* the note comes with the next exposure, and only if the piezo is then somewhere else: see beforeExposure */
    }
    R.setS("Piezo" + axis, v, st);
  }
  HANDLERS.piezogotox = function (R, st, v) { piezoGoto(R, st, "X", v); };
  HANDLERS.piezogotoy = function (R, st, v) { piezoGoto(R, st, "Y", v); };
  HANDLERS.piezogotoz = function (R, st, v) { piezoGoto(R, st, "Z", v); };
  /* The event keeps `by`, the change of height in the picture (positive: away from the substrate), and carries
     `written`, the number of the script, and `away`, so that a page can say "0.5 µm away from the glass". */
  HANDLERS.addzdriveposition = function (R, st, v) {
    var written = v;
    if (v !== 0 && R.turned()) {                              /* the axis counts the other way round */
      R.axisNote(st);
      v = -v;
    }
    if (v !== 0) R.usesZDrive = true;
    R.S.ZDrive += v;
    R.emit({ type: "zdrive", index: 0, line: st.line, file: R.file, mainLine: R.mainLine, by: v, position: R.S.ZDrive, written: written, away: v > 0 });
  };
  HANDLERS.findinterfaceat = function (R, st, v) {
    var S = R.S, ev;
    R.interfaceAt();                                          /* a negative value of an earlier line that was never used is judged now */
    if (S.ZDrive !== 0) {
      R.warnLine("interface-resets-zdrive", "note", "The z-drive stood " + show(Math.abs(S.ZDrive)) + " µm " + (S.ZDrive > 0 ? "away from the glass" : "inside the glass") + " when the interface was searched; the search brings it back to the surface.",
        "For a new structure beside the last one this is what you want. If you wanted to print on top of the last structure, leave FindInterfaceAt out here.", st);
      S.ZDrive = 0;
    }
    S.InterfaceAt = v; R.isSet.InterfaceAt = true; R.stageMovedLine = 0;
    /* With the axes turned a positive value lifts the job and a negative one puts its first layers into the glass: 0 in
       its place would take the anchoring away. Which of the two holds is judged where the value is used: interfaceAt(). */
    R.iface = v < 0 ? { line: st.line, file: R.file, mainLine: R.file === R.mainName ? st.line : R.mainLine, event: null } : null;
    ev = R.emit({ type: "interface", index: 0, line: st.line, file: R.file, mainLine: R.mainLine, at: v, stage: R.place() });
    if (R.early !== null && !R.counting) R.early.push(ev);
    if (R.iface !== null) R.iface.event = ev;
  };
  HANDLERS.invertzaxis = function (R, st, v) {
    if (v !== 0 && v !== 1) R.fail("value-range", "InvertZAxis " + show(v) + ": the value must be 0 or 1.", "1 is for dip-in (DiLL) printing, 0 for oil immersion.", st.line);
    R.setS("InvertZAxis", v, st);
    R.invertAt = { line: st.line, file: R.file, mainLine: R.file === R.mainName ? st.line : R.mainLine };     /* the note comes where the axis is used: axisNote() */
  };
  HANDLERS.linenumber = function (R, st, v) {
    var n = Math.round(v);
    if (v < 1) R.fail("value-range", "LineNumber " + show(v) + ": at least one line must be written.", "LineNumber 1 is the normal setting.", st.line);
    if (Math.abs(v - n) > 1e-9) R.warnLine("linenumber-integer", "warning", "LineNumber " + show(v) + " is not a whole number; the simulator uses " + n + ".", "", st);
    if (n > MAX_LINE_NUMBER) R.fail("value-range", "LineNumber " + n + " is more than the simulator draws (at most " + MAX_LINE_NUMBER + ").", "Real jobs use values such as 2, 3 or 11.", st.line);
    R.setS("LineNumber", n, st);
  };
  HANDLERS.linedistance = function (R, st, v) {
    if (v < 0) R.fail("value-range", "LineDistance " + show(v) + " is negative.", "LineDistance is a spacing in nanometres, 0 or larger.", st.line);
    R.setS("LineDistance", v, st);
  };
  HANDLERS.polylinemode = function (R, st, v) {
    if (v !== 0 && v !== 1 && v !== 2) R.fail("value-range", "PolyLineMode " + show(v) + ": the value must be 0, 1 or 2.", "2 (centred) is the default.", st.line);
    if (v !== 2) R.warnLine("polylinemode", "warning", "PolyLineMode " + v + " is not simulated: the lines are drawn centred, like mode 2.",
      "Which side of the programmed line modes 0 and 1 mean is not explained in any public source.", st);
    R.setS("PolyLineMode", v, st);
  };
  HANDLERS.textpositionx = function (R, st, v) { R.setS("TextPositionX", v, st); };
  HANDLERS.textpositiony = function (R, st, v) { R.setS("TextPositionY", v, st); };
  HANDLERS.textpositionz = function (R, st, v) { R.setS("TextPositionZ", v, st); };
  HANDLERS.textfontsize = function (R, st, v) {
    if (!(v > 0)) R.fail("value-range", "TextFontSize " + show(v) + ": the size must be larger than 0.", "It is the height of a capital letter in µm, for example TextFontSize 5.", st.line);
    R.setS("TextFontSize", v, st);
  };
  HANDLERS.textlaserpower = function (R, st, v) { R.checkPower(v, "TextLaserPower", st); R.setS("TextLaserPower", v, st); };
  HANDLERS.textscanspeed = function (R, st, v) {
    if (!(v > 0)) R.fail("value-range", "TextScanSpeed " + show(v) + " must be larger than 0.", "It is a speed in µm/s, for example TextScanSpeed 10000.", st.line);
    R.setS("TextScanSpeed", v, st);
  };
  HANDLERS.linespacingy = function (R, st, v) { R.setS("LineSpacingY", v, st); };
  HANDLERS.wait = function (R, st, v) {
    if (v < 0) R.fail("value-range", "Wait " + show(v) + ": a waiting time cannot be negative.", "Wait takes seconds, for example Wait 0.5.", st.line);
    if (v >= 300) R.warnLine("wait-unit", "note", "Wait " + show(v) + " means " + show(v) + " seconds, which is " + show(Math.round(v / 6) / 10) + " minutes.",
      "Wait takes seconds, not milliseconds: half a second is Wait 0.5.", st);
    R.say("Wait " + show(v) + " s", "info", st);
    R.emit({ type: "wait", index: 0, line: st.line, file: R.file, mainLine: R.mainLine, seconds: v });
  };
  HANDLERS.piezosettlingtime = function (R, st, v) { R.setS("PiezoSettlingTime", v, st); };
  HANDLERS.galvoacceleration = function (R, st, v) { R.setS("GalvoAcceleration", v, st); };
  HANDLERS.stagevelocity = function (R, st, v) {
    if (!(v > 0)) R.fail("value-range", "StageVelocity " + show(v) + " must be larger than 0.", "It is a speed in µm/s; DeScribe writes StageVelocity 200.", st.line);
    R.setS("StageVelocity", v, st);
  };

  /* ---- commands without a value ---- */

  HANDLERS.galvoscanmode = function (R, st) {
    R.setS("ScanMode", "galvo", st);
    if (R.exposed && !R.piezoMovedLine && (R.S.PiezoX !== 0 || R.S.PiezoY !== 0)) R.piezoMovedLine = st.line;
    if (R.S.PiezoX !== 0) R.setS("PiezoX", 0, st);               /* one source: on switching to this mode the piezo goes to (0,0,0) */
    if (R.S.PiezoY !== 0) R.setS("PiezoY", 0, st);
    if (R.S.PiezoZ !== 0) R.setS("PiezoZ", 0, st);
  };
  HANDLERS.piezoscanmode = function (R, st) { R.setS("ScanMode", "piezo", st); };
  HANDLERS.continuousmode = function (R, st) { R.setS("ExposureMode", "continuous", st); };
  HANDLERS.pulsedmode = function (R, st) { R.setS("ExposureMode", "pulsed", st); };
  HANDLERS.powervalueson = function (R, st) { R.setS("PowerValues", true, st); };
  HANDLERS.powervaluesoff = function (R, st) { R.setS("PowerValues", false, st); };
  HANDLERS.pause = function (R, st) {
    R.say("Pause: the real machine waits here until the user clicks Continue or Abort.", "info", st);
    R.emit({ type: "wait", index: 0, line: st.line, file: R.file, mainLine: R.mainLine, seconds: 0, pause: true });
  };
  HANDLERS.newstructure = function (R, st) { R.setS("Structures", R.S.Structures + 1, st); };

  /* ---- include ---- */

  function normPath(p) { return String(p).replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+/g, "/").trim(); }
  function baseName(p) { var m = normPath(p); return m.slice(m.lastIndexOf("/") + 1); }
  /* Which of the files is meant: the name exactly as written; then the same path next to the including file or as
     written, with either slash and any capitals; then the file name alone, without folders and drive letter, whatever
     the capitals (a job written for C:\\jobs\\part.gwl finds the file that was given as part.gwl). */
  Runtime.prototype.resolve = function (path, from) {
    var files = this.files, want = normPath(path), names = Object.keys(files), i, cand = [], dir, base, hit;
    if (Object.prototype.hasOwnProperty.call(files, path)) return path;
    if (from) { dir = normPath(from); i = dir.lastIndexOf("/"); if (i >= 0) cand.push(dir.slice(0, i + 1) + want); }
    cand.push(want);
    for (i = 0; i < cand.length; i++) {
      hit = names.filter(function (n) { return normPath(n) === cand[i]; })[0];
      if (hit === undefined) hit = names.filter(function (n) { return normPath(n).toLowerCase() === cand[i].toLowerCase(); })[0];
      if (hit !== undefined) return hit;
    }
    base = baseName(want).toLowerCase();
    hit = names.filter(function (n) { return baseName(n).toLowerCase() === base; });
    if (hit.length < 2) return hit.length ? hit[0] : null;
    cand = hit.filter(function (n) { return baseName(n) === baseName(want); });           /* several files of that name: the one with the same capitals, else the first */
    return cand.length ? cand[0] : hit[0];
  };
  Runtime.prototype.include = function (st) {
    var name = this.resolve(st.path, this.file), prog, saveLoc, saveFile, names, near, base, prob, out, binary = /\.gwl[bc]$/i.test(st.path);
    if (name === null || typeof this.files[name] !== "string") {
      if (binary) {
        this.noteOnce("binary-include", "note", "'" + st.path + "' is a binary block file. Its format is not public, so the simulator cannot read it and shows a placeholder.",
          "DeScribe stores the sliced laser paths in such files. Only text GWL can be simulated.", st.line);
        this.say("include " + st.path + " (binary block file: not readable, placeholder)", "info", st);
        out = this.emit({ type: "message", index: 0, line: st.line, file: this.file, mainLine: this.mainLine,
          text: "Binary block file " + st.path + " (not simulated)", placeholder: true, path: st.path, stage: this.place() });
        if (this.early !== null && !this.counting) this.early.push(out);      /* its place turns with the stage: settle() */
        return;
      }
      names = Object.keys(this.files); base = baseName(st.path); near = nearest(base, names.map(baseName));
      prob = this.problem("error", "include-missing",
        "The file '" + base + "' is not among the files of this job" + (base !== st.path.trim() ? " (the folders in front of the name play no role here)." : "."),
        names.length ? (near ? "Did you mean " + near + "? " : "") + "Files here: " + names.slice(0, 8).join(", ") + (names.length > 8 ? ", ..." : "") + ". The file is found by its name alone, whatever the capitals; the name is written without quotation marks."
                     : "No other file was given to the simulator with this job, and it cannot open files on its own. Add the file '" + base + "' to the job, or put the lines of that file here in place of this include line.", st.line);
      prob.path = st.path; prob.wanted = base;                 /* for a page that offers to add the file */
      throw new GwlStop(prob);
    }
    if (binary) this.noteOnce("binary-include-text", "note", "'" + st.path + "' stands in for a binary block file: the lesson supplies its content as text.",
      "Real *.gwlb files are binary and cannot be opened in an editor.", st.line);
    if (this.depth >= MAX_INCLUDE_DEPTH)
      this.fail("include-depth", "Files include each other more than " + MAX_INCLUDE_DEPTH + " levels deep.", "Does a file include itself, directly or through another file?", st.line);
    saveFile = this.file; saveLoc = this.loc;
    prog = this.programs[name];
    if (!prog) { this.file = name; prog = this.programs[name] = parseProgram(this.files[name], name, this); this.file = saveFile; this.stats.files++; }
    if (prog.broken) throw new GwlStop(this.problem("error", "include-broken", "The included file '" + name + "' cannot be run: see its errors.", "", st.line));
    this.file = name; this.loc = Object.create(null); this.depth++;
    try { execBlock(this, prog.block); }
    finally { this.file = saveFile; this.loc = saveLoc; this.depth--; }
  };

  /* ---- the executor ---- */

  Runtime.prototype.stepLimit = function (st) {
    var loop = this.loops.length ? this.loops[this.loops.length - 1] : null;
    if (this.counting) {                               /* the rest of the job is only being counted: the count may run five times as far, then it ends */
      if (this.steps <= 5 * this.maxSteps && this.work <= 5 * this.maxWork) return;
      throw new GwlCountEnd();
    }
    this.limit("step-limit", "The simulator stops here, " + (!loop ? "at " + this.at(st.line) : loop.line === st.line ? "in the loop that starts on " + this.at(loop.line) : "at " + this.at(st.line) + " in the loop that starts on line " + loop.line) +
      (this.steps > this.maxSteps ? ": it runs " + count(this.maxSteps) + " steps of a job and no more."
        : ": the lines it has run add up to " + count(this.maxWork) + " characters, and it works through no more for one job.") + " You see the job up to this point.",
      "This is a limit of this page, so that it cannot hang; it is not a fault of the job and not a limit of the machine." + (loop ? " Only if the loop was not meant to run that long: check its range and its step." : ""), st.line);
  };

  function execBlock(R, block) {
    var i, n = block.length, st, sig, k, v, store;
    for (i = 0; i < n; i++) {
      st = block[i];
      if (++R.steps > R.maxSteps || (R.work += st.w) > R.maxWork) R.stepLimit(st);
      if (R.counting && (++R.countTick & 4095) === 0 && Date.now() - R.countFrom > R.maxCountMs) throw new GwlCountEnd();
      R.cur = st;
      if (R.depth === 0) R.mainLine = st.line;
      switch (st.op) {
        case OP_POINT: R.point(st); break;
        case OP_WRITE: R.write(st); break;
        case OP_NUM: st.h(R, st, R.num(st.expr)); break;
        case OP_SET:
          v = R.num(st.expr);
          if (R.loc[st.key] !== undefined) R.loc[st.key] = v;
          else if (R.glob[st.key] !== undefined) R.glob[st.key] = v;
          else R.fail("set-undefined", "set changes a variable that exists, but $" + st.disp + " has not been defined.",
            "Create it first: var $" + st.disp + " = 0. (What the real software does here is not documented.)");
          break;
        case OP_VAR:
          v = R.num(st.expr);
          if (st.scope === "local") R.loc[st.key] = v;
          else { if (R.loc[st.key] !== undefined) delete R.loc[st.key]; R.glob[st.key] = v; }   /* var over a local: the name becomes a var */
          break;
        case OP_FLAG:
          if (st.extra) R.warnLine("extra-text", "warning", st.d.name + " takes no value; the rest of this line is ignored.", "", st);
          st.h(R, st);
          break;
        case OP_TEXT: st.h(R, st); break;
        case OP_FOR: execFor(R, st); break;
        case OP_WHILE: execWhile(R, st); break;
        case OP_IF:
          sig = 0; store = null;
          for (k = 0; k < st.branches.length; k++) {
            if (st.branches[k].error) throw new GwlStop(st.branches[k].error);
            R.cur = st.branches[k];
            if (st.branches[k].cond(R)) { store = st.branches[k].body; break; }
          }
          if (store === null) store = st.elseBody;
          if (store !== null) { sig = execBlock(R, store); if (sig) return sig; }
          break;
        case OP_BREAK: R.noteOnce("grade-b-break", "note", "break and continue are known from one written description only; no real script with them was found.", CHECK.trim(), st.line); return 1;
        case OP_CONTINUE: R.noteOnce("grade-b-break", "note", "break and continue are known from one written description only; no real script with them was found.", CHECK.trim(), st.line); return 2;
        case OP_INCLUDE: R.include(st); break;
        case OP_SHOWVAR:
          v = R.getVar(st.key);
          R.say("$" + st.disp + " = " + show(v), "var", st);
          R.emit({ type: "message", index: 0, line: st.line, file: R.file, mainLine: R.mainLine, text: "$" + st.disp + " = " + show(v) });
          break;
        case OP_NOEFFECT:
          if (st.d.name === "ConnectPointsOn") R.S.ConnectPoints = true;
          else if (st.d.name === "ConnectPointsOff") R.S.ConnectPoints = false;
          if (st.d.name === "ZDrivePosition") {
            if (st.rest) R.warnLine("zdriveposition-value", "warning", "ZDrivePosition takes no value: it only writes the position of the z-drive into the log, and '" + st.rest + "' is ignored.",
              "To move the z-drive by a distance use AddZDrivePosition.", st);
            R.say("ZDrivePosition: the z-drive stands " + show(R.S.ZDrive) + " µm above where the interface was found", "info", st);
          } else R.say(st.d.name + (st.fmt !== null && st.fmt !== undefined ? " \"" + R.textOf(st) + "\"" : (st.rest ? " " + st.rest : "")) + "  (accepted; no effect in the simulator)", "info", st);
          break;
        case OP_UNSUPPORTED:
          if (!st.neutral && (v = R.warnLine("not-simulated", st.u.level, st.u.name + " is not simulated. " + st.u.reason,
            st.u.name === "repeat" ? "Write the repetition as a for loop." : "The line is skipped.", st))) v.command = st.u.name;
          R.say(st.u.name + (st.rest ? " " + st.rest : "") + "  (not simulated)", "info", st);
          break;
        case OP_SKIPPED:                                       /* opts.lenient: a line with a name the simulator does not know */
          if ((v = R.warnLine("unknown-command-skipped", "warning", "'" + st.name + "' is not a command the simulator knows; the line is skipped and the job goes on.",
            (st.sug ? "Did you mean " + st.sug + "? Then correct it: as written, the line does nothing here. " : "") +
            "If it is a command of your machine's software, it has no effect in this simulation; if it is a typing slip or a remark without its %, correct it.", st))) v.command = st.name;
          R.say(st.name + (st.rest ? " " + st.rest : "") + "  (not known to the simulator: skipped)", "info", st);
          break;
        default:                                               /* OP_ERROR and the broken openers: already reported when the file was read */
          throw new GwlStop(st.error);
      }
    }
    return 0;
  }

  function execFor(R, st) {
    var a, b, s, tol, k, v, cur, sig, key = st.key, pass;
    if (st.error) throw new GwlStop(st.error);
    a = R.num(st.a); b = R.num(st.b); s = st.s ? R.num(st.s) : 1;
    if (s === 0) R.fail("for-step-zero", "The step of this for loop is 0, so the counter would never move.", "Give a step that is not 0, or leave 'step' out for a step of 1.", st.line);
    if (R.loc[key] === undefined && R.glob[key] === undefined) {
      R.glob[key] = a;
      R.noteOnce("for-counter", "note", "The counter $" + st.disp + " was not defined before the loop; the simulator defines it.",
        "Every real script found defines the counter first (var $" + st.disp + " = 0). Whether the machine needs that is not documented." + CHECK, st.line);
    }
    tol = Math.abs(s) * 1e-6;
    if (s > 0 ? a > b + tol : a < b - tol) R.warnLine("for-empty", "warning",
      "This loop never runs: it starts at " + show(a) + ", should end at " + show(b) + " and its step is " + show(s) + ".",
      s > 0 ? "To count downwards give a negative step." : "To count upwards give a positive step.", st);
    k = 0; v = a;
    R.assign(key, v);
    R.loops.push(st);
    /* which pass of how many (for the message of a limit); the number of passes is unknown once the body changes the counter */
    pass = { st: st, file: R.file, pass: 0, of: Math.max(0, Math.floor((b - a) / s + 1e-6) + 1) };
    R.passes.push(pass);
    while (s > 0 ? v <= b + tol : v >= b - tol) {
      pass.pass++;
      sig = execBlock(R, st.body);
      if (sig === 1) break;
      cur = R.lookup(key);
      k++;
      if (cur === v) v = a + k * s;                    /* exact multiples, no creeping rounding error */
      else { v = cur + s; a = v; k = 0; pass.of = null; }   /* the body changed the counter: go on from there */
      R.assign(key, v);
      if (++R.steps > R.maxSteps) R.stepLimit(st);
    }
    R.loops.pop(); R.passes.pop();
  }

  function execWhile(R, st) {
    var passes = 0, sig, pass;
    if (st.error) throw new GwlStop(st.error);
    R.noteOnce("grade-b-while", "note", "while is known from one written description only; no real script with it was found.", CHECK.trim(), st.line);
    R.loops.push(st);
    pass = { st: st, file: R.file, pass: 0, of: null };
    R.passes.push(pass);
    for (;;) {
      R.cur = st;
      if (!st.cond(R)) break;
      pass.pass++;
      if (++passes > R.maxPasses) R.fail("endless-loop",
        "This while loop ran " + R.maxPasses + " times and its condition was still true. The simulator stops it here.",
        "A loop that never ends would hang the job. Change the variable of the condition inside the loop, for example: set $i = $i + 1.", st.line);
      sig = execBlock(R, st.body);
      if (sig === 1) break;
      if (++R.steps > R.maxSteps || (R.work += st.w) > R.maxWork) R.stepLimit(st);
    }
    R.loops.pop(); R.passes.pop();
  }

  /* ------------------------------------------------------------------ */
  /* GWL.run                                                             */
  /* ------------------------------------------------------------------ */

  function run(source, opts) {
    var R, prog, k, names, vars = {}, list, first, e2, whole = null;
    opts = opts && typeof opts === "object" ? opts : {};
    try { R = new Runtime(opts); }
    catch (e0) { R = new Runtime({}); }
    try {
      prog = parseProgram(source === null || source === undefined ? "" : source, R.mainName, R);
      R.stats.lines = prog.lines;
      if (!prog.broken) execBlock(R, prog.block);
      else {                                                   /* the blocks do not match: nothing is run; the stop is at the first error of the list */
        first = R.problems.filter(function (p) { return p.level === "error"; })[0] || R.problems[0];
        R.stoppedAt = { line: first ? first.line : 0, file: R.mainName, mainLine: first ? first.line : 0, code: first ? first.code : "" };
        first = undefined;
      }
    } catch (e) {
      if (e instanceof GwlCountEnd) {
        /* the count of the rest ended early (steps, time, or points that wait for a Write): what it has is a lower bound */
        if (R.kept !== null) R.kept.open = true;
      } else if (R.counting) {
        /* An error beyond the kept part. The job as shown is not wrong, so the result stays ok and the stop stays where
           the limit was; the error is listed as a warning that says where it is, and the count ends there. */
        R.kept.open = true;
        if (e instanceof GwlStop && e.problem) {
          if (e.problem.level === "error") { e.problem.level = "warning"; R.errors--; }
          e.problem.afterStop = true;
          e.problem.message = "Further on, beyond the part that is shown, the job has an error: " + e.problem.message;
          R.kept.error = e.problem;
        }
      } else if (e instanceof GwlStop) R.stoppedAt = { line: e.problem ? e.problem.line : 0, file: e.problem ? e.problem.file : R.mainName, mainLine: e.problem ? e.problem.mainLine : 0, code: e.problem ? e.problem.code : "" };
      else {
        e2 = e && e.message ? e.message : String(e);
        if (e instanceof RangeError) R.problem("error", "too-deep", "The script is nested too deeply for the simulator.", "Does a file include itself?", R.cur ? R.cur.line : 0);
        else R.problem("error", "internal", "The simulator itself failed on this script (" + e2 + ").", "This is a fault of the simulator, not of your script.", R.cur ? R.cur.line : 0);
        R.stoppedAt = { line: R.cur ? R.cur.line : 0, file: R.file, mainLine: R.mainLine, code: e instanceof RangeError ? "too-deep" : "internal" };
      }
    }
    try {
      whole = R.kept === null ? null : wholeOf(R);             /* the count of the whole job, and the message of the limit says which part is shown */
      R.counting = false;                                      /* what follows is about the job as a whole */
      if (R.kept === null && !R.turned()) R.interfaceAt();     /* a negative FindInterfaceAt value that nothing used: 0 in the settings, and the warning */
      if (R.pend.n > 0 && R.stoppedAt === null) R.problem("warning", "points-without-write",
        (R.pend.n === 1 ? "1 point (" + R.at(R.pend.line, R.pend.file) + ") was" : R.pend.n + " points (from " + R.at(R.pend.line, R.pend.file) + ") were") + " never followed by Write, so nothing was exposed there.",
        "Add a line 'Write' after the last point of the trajectory. (What the real machine does with such points is not documented.)", R.pend.line, R.pend.file);
      list = [];
      for (k = 0; k < OWN_CHOICE.length; k++) if (R.assumed[OWN_CHOICE[k]]) list.push(R.assumed[OWN_CHOICE[k]]);
      names = list.filter(function (a) { return a.name !== "LineDistance" && a.name !== "ExposureTime" && a.name !== "TextLaserPower" && a.name !== "TextScanSpeed"; });
      if (names.length) {
        first = names.reduce(function (a, b) { return a.file === b.file ? (a.line <= b.line ? a : b) : (a.file === R.mainName ? a : b); });
        R.problem("note", "assumed-settings",
          "The script never set " + joinWords(names.map(function (a) { return a.name === "ScanMode" ? "the scan mode" : a.name === "ExposureMode" ? "the exposure mode" : a.name; })) +
          ". The simulator used " + names.map(function (a) {
            return a.name === "ScanMode" ? "GalvoScanMode" : a.name === "ExposureMode" ? "ContinuousMode" : a.name + " " + show(a.value);
          }).join(", ") + ".",
          "These start values are the simulator's own choice. The start-up values of a real machine are not public, and it keeps whatever was set last. A DeScribe job sets them all in its header.",
          first.line, first.file);
      }
      for (k in R.glob) vars[R.spell[k] || k] = R.glob[k];
      for (k in R.topLoc) vars[R.spell[k] || k] = R.topLoc[k];
    } catch (e3) { /* never throw */ }
    R.stats.steps = R.steps; R.stats.events = R.events.length;
    /* The events of a job that met the limit carry the count of the whole job too (events.whole === result.whole, not
       enumerable), so that whoever plans these events knows that they are a part of a job (Sim.plan reads it). */
    if (whole) Object.defineProperty(R.events, "whole", { value: whole, enumerable: false, writable: true, configurable: true });
    return {
      ok: R.errors === 0,
      /* a job that met the limit of kept events: variables, settings and stats are those at that place (the kept part) */
      events: R.events, problems: R.problems, log: R.log, variables: R.kept ? R.kept.variables : vars, settings: R.kept ? R.kept.settings : R.S, stats: R.kept ? R.kept.stats : R.stats,
      assumed: list || [], stoppedAt: R.stoppedAt,
      /* set: the job has an InvertZAxis command (itself or a file it includes); value: at the end of the job; line: of the
         main script; atFirstExposure: the value in force where the job first writes with the laser on (null: it never does) */
      invertZAxis: { set: R.invertAt !== null, value: R.S.InvertZAxis, line: R.invertAt === null ? null : R.invertAt.mainLine, atFirstExposure: R.invertFirst },
      usesZDrive: R.usesZDrive, axisTurned: R.axisTurned,
      whole: whole || null
    };
  }
  /* a time for a message: "42 s", "12 min", "3 h 20 min", "2 days 5 h" */
  function clockText(s) {
    if (!(s >= 0)) return "0 s";
    if (s < 1) return show(Math.round(s * 1000)) + " ms";
    if (s < 90) return show(Math.round(s)) + " s";
    var m = Math.round(s / 60), h = Math.round(s / 3600);
    if (s < 600) return Math.floor(Math.round(s) / 60) + " min" + (Math.round(s) % 60 ? " " + Math.round(s) % 60 + " s" : "");
    if (s < 5400) return show(m) + " min";
    if (s < 172800) return Math.floor(m / 60) + " h " + m % 60 + " min";     /* rounded first: never "2 h 60 min" */
    return Math.floor(h / 24) + " days " + h % 24 + " h";
  }
  function lengthText(um) { return um >= 1e6 ? show(+(um / 1e6).toPrecision(3)) + " m" : um >= 1000 ? show(+(um / 1000).toPrecision(3)) + " mm" : show(+um.toPrecision(3)) + " µm"; }
  /* result.whole of a job that met the limit of kept events; the message of that limit gets the sentence on what is shown.
     complete: false when the count itself ended early (the step limit, its time, an error further on): then the numbers
     of the whole job are lower bounds. share: the part that is shown, by path length (by exposures when nothing has a length). */
  function wholeOf(R) {
    var a = R.all, d = R.kept, complete = !d.open, w, share, text, lines = a.paths + a.dots, shown = d.paths + d.dots, where = "";
    share = a.pathLength > 0 ? d.pathLength / a.pathLength : lines > 0 ? shown / lines : 1;
    w = {
      complete: complete, paths: a.paths, dots: a.dots, dark: a.dark, points: a.points, pathLength: a.pathLength, writeSeconds: a.writeSeconds, stagePositions: a.nSpots,
      bounds: a.lo[0] === Infinity ? null : [a.lo.slice(), a.hi.slice()],
      drawn: { paths: d.paths, dots: d.dots, dark: d.dark, points: d.points, pathLength: d.pathLength, writeSeconds: d.writeSeconds, stagePositions: d.stagePositions, top: d.top, height: d.height, share: share, loops: d.loops },
      error: d.error ? { line: d.error.line, file: d.error.file, mainLine: d.error.mainLine, code: d.error.code } : null
    };
    if (shown > 0) {
      /* where the shown part ends: the height of the last exposure, and at which stage position */
      if (d.height !== null) where = "; it ends " + (d.height < -1e-9 ? lengthText(-d.height) + " below the surface of the glass" : d.height < 1e-9 ? "on the glass" : lengthText(d.height) + " above the glass");
      if (a.nSpots > 1 && d.stagePositions > 0) where += (where ? ", at" : "; it ends at") + " stage position " + count(d.stagePositions) + " of " + (complete ? "" : "at least ") + count(a.nSpots);
      text = (a.paths ? count(a.paths) + (a.paths === 1 ? " line" : " lines") + " (" + lengthText(a.pathLength) + " of path)" : "") + (a.paths && a.dots ? " and " : "") + (a.dots ? count(a.dots) + (a.dots === 1 ? " point" : " points") : "");
      if (complete) d.problem.message += " That is the first " + shareText(share) + " of the job" + (a.pathLength > 0 ? " by path length" : "") + where + ". The whole job writes " + text +
        (a.nSpots > 1 ? " at " + count(a.nSpots) + " stage positions" : "") + ", with the laser on for " + clockText(a.writeSeconds) + ".";
      else if (lines > shown) d.problem.message += " The rest of the job was only counted, and the count ended " + (d.error ? "at an error further on (see its message)" : "before the end of the job (it has a limit of time and steps of its own)") +
        ": the job writes at least " + text + (a.nSpots > 1 ? " at " + count(a.nSpots) + " or more stage positions" : "") + ", with the laser on for at least " + clockText(a.writeSeconds) +
        ", so you see at most the first " + shareText(share) + " of it" + (a.pathLength > 0 ? " by path length" : "") + where + ".";
    }
    return w;
  }
  function shareText(v) {
    var p = v * 100;
    return (p >= 99.5 ? (v < 1 ? "99" : "100") : p >= 9.5 ? String(Math.round(p)) : p >= 0.95 ? show(+p.toPrecision(2)) : p >= 0.095 ? show(+p.toPrecision(1)) : "less than 0.1") + " %";
  }
  function joinWords(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }

  /* ------------------------------------------------------------------ */
  /* GWL.tokenize: for syntax colouring                                  */
  /* ------------------------------------------------------------------ */
  /* Lossless: the texts of the tokens of a line, joined, give the line.  */
  /* Kinds: command keyword number variable function operator string      */
  /* comment unknown, and "space" for white space.                        */

  var LINE_KEYWORDS = { "var": 1, "local": 1, "set": 1, "for": 1, "if": 1, "elif": 1, "else": 1, "while": 1, "break": 1, "continue": 1, "end": 1, "include": 1 };
  var INNER_KEYWORDS = { "to": 1, "step": 1, "and": 1, "or": 1, "not": 1 };

  function tokenizeLine(line) {
    var out = [], i = 0, n = line.length, c, j, first = true, word, low, prevKind = "", pointLine = false, ch;
    function push(text, kind) { out.push({ text: text, kind: kind }); if (kind !== "space") { prevKind = kind; first = false; } }
    function isDigit(k) { return k >= 48 && k <= 57; }
    function isWord(k) { return (k >= 65 && k <= 90) || (k >= 97 && k <= 122) || k === 95 || isDigit(k); }
    while (i < n) {
      c = line.charCodeAt(i);
      if (c === 32 || c === 9 || c === 160) { j = i + 1; while (j < n && (line.charCodeAt(j) === 32 || line.charCodeAt(j) === 9 || line.charCodeAt(j) === 160)) j++; push(line.slice(i, j), "space"); i = j; continue; }
      if (c === 37) { push(line.slice(i), "comment"); break; }
      if (c === 34) { j = line.indexOf('"', i + 1); j = j < 0 ? n : j + 1; push(line.slice(i, j), "string"); i = j; continue; }
      if (c === 36) { j = i + 1; while (j < n && isWord(line.charCodeAt(j))) j++; if (first) pointLine = true; push(line.slice(i, j), j > i + 1 ? "variable" : "unknown"); i = j; continue; }
      if (isDigit(c) || (c === 46 && isDigit(line.charCodeAt(i + 1))) ||
          ((c === 45 || c === 43) && (isDigit(line.charCodeAt(i + 1)) || (line.charCodeAt(i + 1) === 46 && isDigit(line.charCodeAt(i + 2)))) &&
            (first || pointLine || prevKind === "operator" || prevKind === "keyword" || prevKind === "command"))) {
        if (first) pointLine = true;
        j = i; if (c === 45 || c === 43) j++;
        while (j < n && isDigit(line.charCodeAt(j))) j++;
        if (line.charCodeAt(j) === 46) { j++; while (j < n && isDigit(line.charCodeAt(j))) j++; }
        if ((line.charCodeAt(j) === 101 || line.charCodeAt(j) === 69) &&
            (isDigit(line.charCodeAt(j + 1)) || ((line.charCodeAt(j + 1) === 45 || line.charCodeAt(j + 1) === 43) && isDigit(line.charCodeAt(j + 2))))) {
          j += 2; while (j < n && isDigit(line.charCodeAt(j))) j++;
        }
        push(line.slice(i, j), "number"); i = j; continue;
      }
      if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95) {
        j = i + 1; while (j < n && isWord(line.charCodeAt(j))) j++;
        word = line.slice(i, j); low = word.toLowerCase();
        if (first) {
          if (LINE_KEYWORDS[low]) {
            push(word, "keyword");
            if (low === "include") {                             /* the rest, up to a comment, is the file name */
              i = j; j = line.indexOf("%", i); if (j < 0) j = n;
              word = line.slice(i, j); ch = word.trim();
              if (ch.length) {
                c = word.indexOf(ch);
                if (c > 0) push(word.slice(0, c), "space");
                push(ch, "string");
                if (c + ch.length < word.length) push(word.slice(c + ch.length), "space");
              } else if (word.length) push(word, "space");
              i = j; continue;
            }
          } else if (CMD[low] || UNSUP[low] || low === "showvar") push(word, "command");
          else push(word, "unknown");
        } else if (INNER_KEYWORDS[low]) push(word, "keyword");
        else if (FUNCS[low]) push(word, "function");
        else push(word, "unknown");
        i = j; continue;
      }
      ch = line.substr(i, 2);
      if (ch === "==" || ch === "!=" || ch === "<=" || ch === ">=") { push(ch, "operator"); i += 2; continue; }
      ch = line.charAt(i);
      push(ch, "+-*/(),=<>#".indexOf(ch) >= 0 ? "operator" : "unknown"); i++;
    }
    return out;
  }
  function tokenize(text) {
    var lines, out = [], i;
    try {
      lines = String(text === null || text === undefined ? "" : text).split(/\r\n|\r|\n/);
      for (i = 0; i < lines.length; i++) out.push(tokenizeLine(lines[i]));
    } catch (e) { /* never throw */ }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* export                                                              */
  /* ------------------------------------------------------------------ */

  var GWL = {
    version: VERSION,
    run: function (source, opts) {
      try { return run(source, opts); }
      catch (e) {
        return { ok: false, events: [], problems: [{ level: "error", line: 0, file: null, message: "The simulator itself failed on this script.", hint: String(e && e.message ? e.message : e), code: "internal" }],
          log: [], variables: {}, settings: defaults(), stats: { lines: 0, points: 0, paths: 0, pathLength: 0, dots: 0, dark: 0, textPaths: 0, steps: 0, events: 0, files: 1 }, assumed: [],
          stoppedAt: { line: 0, file: null, mainLine: 0, code: "internal" }, invertZAxis: { set: false, value: 0, line: null, atFirstExposure: null }, usesZDrive: false, axisTurned: false, whole: null };
      }
    },
    tokenize: tokenize,
    reference: REF,
    unsupported: UNSUPPORTED,
    defaults: defaults,
    functions: Object.keys(FUNCS),
    font: {
      capHeight: FONT_CAP,
      /* polylines of a text ("\n" breaks the line) in µm: [[ [x, y], ... ], ...]; the last line starts at (0, 0) */
      strokes: function (text, size, lineSpacingY) {
        var lines = String(text).split("\n"), out = [], j, k, lay, sz = size > 0 ? size : 5, sp = typeof lineSpacingY === "number" ? lineSpacingY : -1.5 * sz, dy;
        for (j = 0; j < lines.length; j++) {
          lay = lineStrokes(lines[j], sz); dy = -(lines.length - 1 - j) * sp;
          for (k = 0; k < lay.strokes.length; k++) out.push(lay.strokes[k].points.map(function (p) { return [p[0], p[1] + dy]; }));
        }
        return out;
      },
      width: function (text, size) { return lineStrokes(String(text), size > 0 ? size : 5).width; }
    }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = GWL;
  if (root) root.GWL = GWL;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
