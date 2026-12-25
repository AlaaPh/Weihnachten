/*
 * Tests for assets/lab/gwl.js, the interpreter of the GWL teaching subset.
 * Run:  node tools/lab/test-gwl.js
 * Uses only node's assert. One line per group, then "N passed, 0 failed".
 * The groups follow the entries of "teaching_subset" in data/gwl.json, then
 * the beginner errors, the limits, the helpers and the example scripts.
 */
"use strict";
var assert = require("assert");
var path = require("path");
var GWL = require(path.join(__dirname, "..", "..", "assets", "lab", "gwl.js"));
var DATA = require(path.join(__dirname, "..", "..", "data", "gwl.json"));

var passed = 0, failed = 0, failures = [], remark = "";

function group(name, tests) {
  var ok = 0, bad = [], key;
  for (key in tests) {
    try { tests[key](); ok++; passed++; }
    catch (e) { failed++; bad.push(key + ": " + (e && e.message ? e.message.split("\n")[0] : e)); failures.push({ group: name, test: key, error: e }); }
  }
  if (bad.length) console.log("FAIL  " + name + "  (" + ok + " ok, " + bad.length + " failed)\n        " + bad.join("\n        "));
  else console.log("ok    " + name + "  (" + ok + ")" + (remark ? "  " + remark : ""));
  remark = "";
}

/* ---------- helpers ---------- */
function run(src, opts) { return GWL.run(Array.isArray(src) ? src.join("\n") : src, opts); }
function of(r, type) { return r.events.filter(function (e) { return e.type === type; }); }
function paths(r) { return of(r, "path"); }
function dots(r) { return of(r, "dot"); }
function codes(r, level) { return r.problems.filter(function (p) { return !level || p.level === level; }).map(function (p) { return p.code; }); }
function prob(r, code) { return r.problems.filter(function (p) { return p.code === code; })[0]; }
function near(a, b, eps) { assert.ok(Math.abs(a - b) <= (eps || 1e-9), a + " is not " + b); }
function nearPt(p, q, eps) { near(p[0], q[0], eps); near(p[1], q[1], eps); near(p[2], q[2], eps); }
function clean(r) { assert.strictEqual(r.ok, true, "not ok: " + JSON.stringify(r.problems.filter(function (p) { return p.level === "error"; }))); return r; }
function fails(r, code, line) {
  var p = r.problems.filter(function (q) { return q.level === "error" && q.code === code; })[0];
  assert.strictEqual(r.ok, false, "expected an error " + code);
  assert.ok(p, "no error with code " + code + ", got " + JSON.stringify(codes(r, "error")));
  if (line) assert.strictEqual(p.line, line);
  assert.ok(p.message.length > 10, "message too short");
  return p;
}
/* a limit of the simulator: a warning, the result stays ok, the place of the stop is in stoppedAt */
function limited(r, code) {
  var p = prob(r, code);
  assert.ok(p, "no problem with code " + code + ", got " + JSON.stringify(codes(r)));
  assert.strictEqual(p.level, "warning", code + " is a warning");
  assert.strictEqual(r.ok, true, "a limit of the simulator does not make the job wrong");
  assert.strictEqual(codes(r, "error").length, 0);
  assert.ok(r.stoppedAt && r.stoppedAt.line === p.line && r.stoppedAt.code === code, "stoppedAt: " + JSON.stringify(r.stoppedAt));
  assert.ok(/limit of this page/.test(p.hint) && /not a fault of the job/.test(p.hint), "the text blames the page: " + p.hint);
  assert.ok(/up to this point/.test(p.message), p.message);
  return p;
}
function value(expr, pre) { var r = clean(run((pre || "") + "\nvar $result = " + expr)); return r.variables.result; }
function cond(expr, pre) { var r = clean(run((pre || "") + "\nvar $hit = 0\nif " + expr + "\nset $hit = 1\nend")); return r.variables.hit === 1; }
var HEAD = "GalvoScanMode\nContinuousMode\nLaserPower 40\nScanSpeed 10000\n";      /* 4 lines */
function example(i) { return DATA.examples[i].code; }
function noDots(code) { return code.split("\n").filter(function (l) { return l.trim() !== "..."; }).join("\n"); }

/* ================================================================== */
/* the language rules                                                  */
/* ================================================================== */

group("rule: lines (comments, blank lines, case, spacing)", {
  "comment lines and trailing comments are ignored": function () {
    var r = clean(run(HEAD + "% a remark\n0 0 0   % start\n10 0 0\nWrite % done\n%Write"));
    assert.strictEqual(paths(r).length, 1);
    assert.deepStrictEqual(paths(r)[0].points, [[0, 0, 0], [10, 0, 0]]);
  },
  "empty lines and indentation with tabs or spaces are free": function () {
    var r = clean(run(HEAD + "\n\n\t0\t0\t0\n    10   0 \t 0   \n\n  Write\n"));
    assert.deepStrictEqual(paths(r)[0].points, [[0, 0, 0], [10, 0, 0]]);
  },
  "command names are not case sensitive": function () {
    var r = clean(run("galvoscanmode\nCONTINUOUSMODE\nLaserpower 30\nscanspeed 5000\nzoffset 1\nAddZOffSet -0.1\n0 0 0\n1 0 0\nwrite\nmovestagex 5\nlinenumber 1"));
    assert.strictEqual(paths(r).length, 1);
    near(paths(r)[0].points[0][2], 0.9);
    assert.strictEqual(r.settings.LaserPower, 30);
    assert.strictEqual(r.settings.StageX, 5);
  },
  "Windows line ends work and line numbers stay right": function () {
    var r = run("LaserPower 40\r\nScanSpeed 100\r\n0 0 0\r\n1 0 0\r\nWrite\r\nNoSuchCommand");
    assert.strictEqual(paths(r)[0].line, 5);
    fails(r, "unknown-command", 6);
  },
  "a % inside a quoted text is not a comment": function () {
    var r = clean(run('MessageOut "100 %d" # (5) % remark'));
    assert.strictEqual(r.log[0].text, "100 5");
  }
});

group("rule: numbers", {
  "decimal, signed and exponent notation": function () {
    var r = clean(run(HEAD + "0.5 -1.75 3.465000e+01\n7.5e-3 +2 .5\n1E2 -0.0 2.\nWrite"));
    assert.deepStrictEqual(paths(r)[0].points[0], [0.5, -1.75, 34.65]);
    assert.deepStrictEqual(paths(r)[0].points[1], [0.0075, 2, 0.5]);
    assert.strictEqual(paths(r)[0].points[2][0], 100);
    assert.strictEqual(paths(r)[0].points[2][2], 2);
  },
  "exponent numbers as command values": function () {
    var r = clean(run("Laserpower  3.465000e+01\nexposuretime  1.000000e-01\nvar $twistrate = 7.5e-3"));
    assert.strictEqual(r.settings.LaserPower, 34.65);
    assert.strictEqual(r.settings.ExposureTime, 0.1);
    assert.strictEqual(r.variables.twistrate, 0.0075);
  },
  "a decimal comma is explained": function () {
    var p = fails(run("0,5 0 0\nWrite"), "decimal-comma", 1);
    assert.ok(/0\.5/.test(p.hint));
  },
  "a number with a unit is explained": function () {
    fails(run("LaserPower 40mW"), "bad-number", 1);
    fails(run("10um 0 0"), "bad-number", 1);
  }
});

group("rule: variables", {
  "a variable stands for a coordinate, a command value and inside expressions": function () {
    var r = clean(run(HEAD + "var $LP = 25\nvar $x = 3\nLaserPower $LP\n$x 0 0\n$x $x 0\nWrite\nvar $y = $x * 2 + $LP"));
    assert.strictEqual(paths(r)[0].power, 25);
    assert.deepStrictEqual(paths(r)[0].points, [[3, 0, 0], [3, 3, 0]]);
    assert.strictEqual(r.variables.y, 31);
  },
  "names hold letters, digits and underscores": function () {
    var r = clean(run("var $side_length_2 = 40\nvar $b = $side_length_2 / 2"));
    assert.strictEqual(r.variables.b, 20);
  },
  "names are compared without regard to case, with a note": function () {
    var r = clean(run("var $Speed = 100\nvar $v = $speed + $SPEED"));
    assert.strictEqual(r.variables.v, 200);
    assert.strictEqual(prob(r, "variable-case").level, "note");
    assert.strictEqual(prob(r, "variable-case").line, 2);
    assert.deepStrictEqual(Object.keys(r.variables).sort(), ["Speed", "v"]);
  },
  "an undefined variable is an error with the line and a hint": function () {
    var p = fails(run(HEAD + "var $height = 5\n0 0 $heigth\n"), "undefined-variable", 6);
    assert.ok(/\$heigth/.test(p.message));
    assert.ok(/\$height/.test(p.hint), "suggests the near name");
    assert.ok(/var \$heigth = 0/.test(p.hint));
  },
  "variables are reported without the $ sign": function () {
    var r = clean(run("var $a = 1\nlocal $b = 2"));
    assert.deepStrictEqual(r.variables, { a: 1, b: 2 });
  }
});

group("rule: expressions", {
  "usual precedence, unary minus and brackets": function () {
    assert.strictEqual(value("1 + 2 * 3"), 7);
    assert.strictEqual(value("(1 + 2) * 3"), 9);
    assert.strictEqual(value("10 - 4 - 3"), 3);
    assert.strictEqual(value("12 / 3 / 2"), 2);
    assert.strictEqual(value("-2 * 3"), -6);
    assert.strictEqual(value("2 * -3"), -6);
    assert.strictEqual(value("-(2 + 3)"), -5);
    assert.strictEqual(value("10-0.5"), 9.5);
    assert.strictEqual(value("5+5"), 10);
    assert.strictEqual(value("($b - $a) / 1000", "var $a = 1\nvar $b = 3"), 0.002);
  },
  "sin, cos and tan take radians": function () {
    near(value("sin(3.14159265358979 / 2)"), 1, 1e-12);
    near(value("cos(3.14159265358979)"), -1, 1e-12);
    near(value("tan(3.14159265358979 / 4)"), 1, 1e-12);
  },
  "abs, sqrt, pow, mod, floor, ceil, min": function () {
    assert.strictEqual(value("abs(-2.5)"), 2.5);
    assert.strictEqual(value("sqrt(16)"), 4);
    assert.strictEqual(value("pow(2, 10)"), 1024);
    assert.strictEqual(value("pow(-1, 3)"), -1);
    assert.strictEqual(value("mod(7, 2)"), 1);
    near(value("mod(41.8, 39.8)"), 2, 1e-9);
    assert.strictEqual(value("floor(2.7)"), 2);
    assert.strictEqual(value("ceil(2.1)"), 3);
    assert.strictEqual(value("min(3, 2)"), 2);
    assert.strictEqual(value("min(1388 - 775, 775)"), 613);
  },
  "a long real expression": function () {
    var pre = "var $i = 2\nvar $base_od = 5\nvar $y = 3";
    assert.strictEqual(value("pow(-1, $i - 1) * sqrt(pow($base_od, 2) - pow($y, 2))", pre), -4);
  },
  "expressions as command arguments": function () {
    var r = clean(run("var $side_length = 40\nvar $numOfRamps = 3\nvar $xmove = 100\nAddXOffset -$side_length/2\nAddZDrivePosition 10-0.5\nMoveStageX -$numOfRamps * $xmove"));
    assert.strictEqual(r.settings.XOffset, -20);
    assert.strictEqual(r.settings.ZDrive, 9.5);
    assert.strictEqual(r.settings.StageX, -300);
  },
  "there is no built-in pi and no ^": function () {
    fails(run("var $a = 2 * pi"), "no-pi", 1);
    var p = fails(run("var $a = 2 ^ 3"), "bad-operator", 1);
    assert.ok(/pow/.test(p.hint));
  },
  "functions that are not confirmed for GWL are refused": function () {
    var p = fails(run("var $a = round(1.5)"), "unknown-function", 1);
    assert.ok(/min and max/.test(p.hint));
    fails(run("var $a = atan(1)"), "unknown-function", 1);
    fails(run("var $a = sinn(1)"), "unknown-function", 1);
    fails(run("var $a = pow(2)"), "function-arguments", 1);
  },
  "max is the counterpart of min, also with calculations inside and across line kinds": function () {
    var r = clean(run("var $a = 3\nvar $b = max(-sqrt($a * $a - 5), -$a / 2 - 1)\nvar $c = max(2, 1) - min(2, 1)\nvar $n = 0\nif max($a, 7) == 7 and min($a, 7) == 3\nset $n = 1\nend"));
    near(r.variables.b, -2, 1e-12); assert.strictEqual(r.variables.c, 1); assert.strictEqual(r.variables.n, 1);
    fails(run("var $a = max(1, 2, 3)"), "function-arguments", 1);
    assert.ok(GWL.functions.indexOf("max") >= 0);
    assert.strictEqual(GWL.tokenize("set $a = max($b, 1)")[0].filter(function (t) { return t.text === "max"; })[0].kind, "function");
  },
  "a formula may follow every command that takes a value, and tabs may stand anywhere": function () {
    var r = clean(run("var $w = 12\nvar $n = 4\nMoveStageX -100-20\nmovestagey -($w + $w/2 - 1)\nMoveStageY -2 * ($w)\nPiezoGotoX -$w+150\nAddZDrivePosition $n * 0.25\nif\t mod($w, 5) < 2 + 1\n\t\tset $n = 9\nend"));
    assert.strictEqual(r.settings.StageX, -120); assert.strictEqual(r.settings.StageY, -41); assert.strictEqual(r.settings.PiezoX, 138);
    assert.strictEqual(r.settings.ZDrive, 1); assert.strictEqual(r.variables.n, 9);
  },
  "a calculation inside a point line is refused, every form with the same words and the same advice": function () {
    /* changed on purpose (a sign in front of a variable is accepted): "-$x 0 0" is no longer in this list, see the next test */
    var p = fails(run("var $x = 1\n$x+1 0 0\nWrite"), "point-expression", 2), texts = {}, hints = {};
    assert.ok(/set \$x/.test(p.hint));
    ["$x+1 0 0", "$x + 1 0 0", "$x/2 0 0", "1-$x 0 0", "0 $x*2 0", "2*3 0 0", "0 0 ($x)", "- 1 0 0"].forEach(function (line) {
      var q = fails(run("var $x = 1\n" + line), "point-expression", 2);
      texts[q.message.replace(/\(.*\)\.$/, "")] = 1; hints[q.hint] = 1;
      assert.ok(/set \$x = \.\.\./.test(q.hint), line + " -> " + q.hint);
      assert.ok(!/var \$neg/.test(q.hint), "the advice that named a wrong sign is gone");
    });
    assert.strictEqual(Object.keys(texts).length, 1, "one text: " + Object.keys(texts).join(" | "));
    assert.strictEqual(Object.keys(hints).length, 1, "one hint");
  },
  "a sign in front of a variable in a point line is taken, with one routine note per job": function () {
    var r = clean(run(HEAD + "var $s = 2\nvar $h = 0.5\n-$s -$s $h\n+$s -$s $h\n$s $s -$h\n-$s\t$s  -$h\nWrite\n-$s 0 0\n$s 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].points, [[-2, -2, 0.5], [2, -2, 0.5], [2, 2, -0.5], [-2, 2, -0.5]]);
    assert.deepStrictEqual(paths(r)[1].points, [[-2, 0, 0], [2, 0, 0]]);
    var notes = r.problems.filter(function (q) { return q.code === "point-sign"; });
    assert.strictEqual(notes.length, 1, "said once"); assert.strictEqual(notes[0].level, "note"); assert.strictEqual(notes[0].routine, true);
    assert.strictEqual(notes[0].line, 7); assert.ok(/Check this on your machine/.test(notes[0].hint), "it is the simulator's reading, and says so");
    assert.strictEqual(r.problems.filter(function (q) { return q.level !== "note"; }).length, 0);
    /* the sign also works for the power in the fourth place, for a variable that is 0, and in piezo mode */
    r = clean(run(HEAD + "PowerValuesOn\nvar $p = -30\nvar $o = 0\n-$o 0 0 -$p\n1 0 0 -$p\nWrite"));
    assert.deepStrictEqual(paths(r)[0].power, [30, 30]); assert.ok(Object.is(paths(r)[0].points[0][0], 0), "minus zero never reaches a point");
    /* an unknown variable behind a sign is still caught, and a plain point costs nothing */
    fails(run("-$nobody 0 0\n1 0 0\nWrite"), "undefined-variable", 1);
    assert.strictEqual(prob(clean(run(HEAD + "var $s = 2\n$s 0 0\n-1 0 0\nWrite")), "point-sign"), undefined);
  },
  "division by zero and roots of negative numbers stop the run": function () {
    fails(run("var $z = 0\nvar $a = 1 / $z"), "division-by-zero", 2);
    fails(run("var $a = sqrt(-4)"), "sqrt-negative", 1);
    fails(run("var $a = mod(3, 0)"), "division-by-zero", 1);
    fails(run("var $a = pow(-8, 0.5)"), "not-a-number", 1);
  }
});

group("rule: conditions", {
  "the six comparisons": function () {
    assert.ok(cond("1 == 1")); assert.ok(!cond("1 == 2"));
    assert.ok(cond("1 != 2")); assert.ok(!cond("2 != 2"));
    assert.ok(cond("1 < 2")); assert.ok(!cond("2 < 2"));
    assert.ok(cond("2 <= 2")); assert.ok(!cond("3 <= 2"));
    assert.ok(cond("3 > 2")); assert.ok(!cond("2 > 2"));
    assert.ok(cond("2 >= 2")); assert.ok(!cond("1 >= 2"));
  },
  "and, or, not and brackets": function () {
    assert.ok(cond("1 == 1 and 2 == 2")); assert.ok(!cond("1 == 1 and 2 == 3"));
    assert.ok(cond("1 == 2 or 2 == 2")); assert.ok(!cond("1 == 2 or 2 == 3"));
    assert.ok(cond("not 1 == 2")); assert.ok(!cond("not 1 == 1"));
    assert.ok(cond("1 == 2 and 1 == 2 or 1 == 1"), "and binds tighter than or");
    assert.ok(!cond("1 == 2 and (1 == 2 or 1 == 1)"));
    assert.ok(cond("not (1 == 2 or 1 == 3)"));
  },
  "both sides may be arithmetic with function calls": function () {
    var pre = "var $z = 41\nvar $ring_switch = 1\nvar $ring_thickness = 5\nvar $base_thickness = 10\nvar $strand_r = 0.34";
    assert.ok(cond("$ring_switch == 1 and (mod($z, 39.8) <= $ring_thickness) and $z >= $base_thickness", pre));
    assert.ok(cond("ceil($strand_r / 0.1) - $strand_r / 0.1 > $strand_r / 0.1 - floor($strand_r / 0.1)", pre));
    assert.ok(cond("mod($z, 2) == 1", pre));
  },
  "a condition needs a comparison": function () {
    fails(run("var $a = 1\nif $a\nend"), "number-as-condition", 2);
    fails(run("var $a = 1\nwhile $a + 1\nend"), "number-as-condition", 2);
  },
  "the result of a comparison cannot be stored or calculated with": function () {
    fails(run("var $a = 1 > 0"), "bool-as-number", 1);
    fails(run("var $a = (1 > 0) + 1"), "bool-as-number", 1);
    fails(run("LaserPower 1 == 1"), "bool-as-number", 1);
  },
  "a single = and words from other languages are explained": function () {
    var p = fails(run("var $a = 1\nif $a = 1\nend"), "single-equals", 2);
    assert.ok(/==/.test(p.hint));
    fails(run("var $a = 1\nif $a == 1 && $a == 1\nend"), "bad-operator", 2);
  }
});

group("rule: text and formatting", {
  "%d and %u insert whole numbers": function () {
    var r = clean(run('var $LP = 30\nvar $counter = 2\nMessageOut "%d#%d" # ($LP, $counter)\nMessageOut "n=%u" # (7)'));
    assert.deepStrictEqual(r.log.map(function (l) { return l.text; }), ["30#2", "n=7"]);
  },
  "the brackets may be left out for one value": function () {
    var r = clean(run('var $LP = 30\nMessageOut "LP %d" # $LP\nMessageOut "LP %d"#$LP'));
    assert.deepStrictEqual(r.log.map(function (l) { return l.text; }), ["LP 30", "LP 30"]);
  },
  "%.0f and %0.f print no decimals": function () {
    assert.strictEqual(clean(run('MessageOut "%.0f µm, %0.f;%0.f" # (12, 7, 0)')).log[0].text, "12 µm, 7;0");
    assert.strictEqual(prob(run('MessageOut "%0.f" # (7)'), "format-unknown"), undefined);
  },
  "sqrt takes a rounding error below 0 as 0, but not a real negative number": function () {
    clean(run("var $z = 0\nvar $a = 9\nfor $z = 0.3 to 0 step -0.1\nset $a = sqrt($z)\nend"));
    fails(run("var $a = sqrt(-0.001)"), "sqrt-negative", 1);
  },
  "a huge width in a placeholder is cut to 100 characters": function () {
    assert.strictEqual(clean(run('MessageOut "%99999999999d" # (7)')).log[0].text.length, 100);
    assert.strictEqual(clean(run('MessageOut "%099999999999d" # (7)')).log[0].text.length, 100);
  },
  "a placeholder without a value is printed as it stands, with a warning": function () {
    var r = clean(run('MessageOut "Part %.0f done"'));
    assert.strictEqual(r.log[0].text, "Part %.0f done"); assert.ok(prob(r, "format-count") || r.problems.length === 0);
  },
  "%05d pads with zeros": function () {
    assert.strictEqual(clean(run('MessageOut "%05d|%05d" # (42, -42)')).log[0].text, "00042|-0042");
  },
  "%f, %.1f, %1.2f and %2.1f print decimals": function () {
    var r = clean(run('MessageOut "%f %.1f %1.2f %2.1f" # (1.5, 2.25, 2.345, 9.87)'));
    assert.strictEqual(r.log[0].text, "1.500000 2.3 2.35 9.9");
  },
  "plain numbers and expressions as values": function () {
    var r = clean(run('var $count = 3\nvar $BlockNumbers = 12\nMessageOut "Printing: Box %d of %d"#(3,12)\nMessageOut "Print Progress = %.1f." #($count/$BlockNumbers*100)'));
    assert.deepStrictEqual(r.log.map(function (l) { return l.text; }), ["Printing: Box 3 of 12", "Print Progress = 25.0."]);
  },
  "%_2f is printed with two decimals and a note": function () {
    var r = clean(run('var $locX = 1.23456\nvar $locY = -2\nMessageOut "locX %_2f locY %_2f" #($locX,$locY)'));
    assert.strictEqual(r.log[0].text, "locX 1.23 locY -2.00");
    assert.strictEqual(prob(r, "format-underscore").level, "note");
  },
  "\\n is a line break": function () {
    var r = clean(run('MessageOut "one\\ntwo"'));
    assert.strictEqual(r.log[0].text, "one\ntwo");
  },
  "a wrong number of values gives a warning, not an error": function () {
    var r = clean(run('MessageOut "%d and %d" # (1)'));
    assert.ok(codes(r, "warning").indexOf("format-count") >= 0);
    r = clean(run('MessageOut "%d" # (1, 2)'));
    assert.ok(codes(r, "warning").indexOf("format-count") >= 0);
  },
  "a non-integer under %d is rounded, with a note": function () {
    var r = clean(run('MessageOut "%u um" # (181.07)'));
    assert.strictEqual(r.log[0].text, "181 um");
    assert.strictEqual(prob(r, "format-rounding").level, "note");
  },
  "text needs its closing quotation mark": function () {
    fails(run('MessageOut "no end'), "open-string", 1);
    fails(run("MessageOut 'single'"), "text-quotes", 1);
  }
});

/* ================================================================== */
/* points and Write                                                    */
/* ================================================================== */

group("command: point", {
  "three values are x y z in micrometres": function () {
    var r = clean(run(HEAD + "1 2 3\n4 5 6\nWrite"));
    assert.deepStrictEqual(paths(r)[0].points, [[1, 2, 3], [4, 5, 6]]);
  },
  "points alone expose nothing": function () {
    var r = run(HEAD + "1 2 3\n4 5 6");
    assert.strictEqual(paths(r).length, 0);
  },
  "the current offsets are added": function () {
    var r = clean(run(HEAD + "XOffset 10\nYOffset 20\nZOffset 2\n1 1 1\nXOffset 100\n2 2 2\nWrite"));
    assert.deepStrictEqual(paths(r)[0].points, [[11, 21, 3], [102, 22, 4]]);
  },
  "a fourth value is the power of that point after PowerValuesOn": function () {
    var r = clean(run(HEAD + "PowerValuesOn\n0 0 0 20\n5 0 0 30\n10 0 0 40\nWrite"));
    assert.deepStrictEqual(paths(r)[0].power, [20, 30, 40]);
    assert.deepStrictEqual(paths(r)[0].powerMw, [10, 15, 20]);
    assert.strictEqual(codes(r).indexOf("powervalues-startup"), -1);
  },
  "the fourth value is ignored after PowerValuesOff": function () {
    var r = clean(run(HEAD + "PowerValuesOff\n0 0 0 20\n5 0 0 30\nWrite"));
    assert.strictEqual(paths(r)[0].power, 40);
    assert.strictEqual(prob(r, "fourth-ignored").level, "note");
  },
  "with neither switch set the value is used and a note says the start-up state is unknown": function () {
    var r = clean(run(HEAD + "0 0 0 20\n5 0 0 30\nWrite"));
    assert.deepStrictEqual(paths(r)[0].power, [20, 30]);
    var p = prob(r, "powervalues-startup");
    assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 5);
    assert.ok(/not public/.test(p.hint) && /Check this on your machine/.test(p.hint));
  },
  "the fourth value may be a variable": function () {
    var r = clean(run(HEAD + "PowerValuesOn\nvar $lp_out = 45\n0.75 111.90 0.00 $lp_out\n0.75 0 0 10\nWrite"));
    assert.deepStrictEqual(paths(r)[0].power, [45, 10]);
  },
  "points without a fourth value in the same line take LaserPower": function () {
    var r = clean(run(HEAD + "PowerValuesOn\n0 0 0 20\n5 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].power, [20, 40]);
  },
  "a wrong number of values is an error with the line": function () {
    var p = fails(run(HEAD + "0 0 0\n10 0\nWrite"), "point-columns", 6);
    assert.ok(/has 2/.test(p.message)); assert.ok(/10 0 0/.test(p.hint));
    fails(run("10\n"), "point-columns", 1);
    fails(run("1 2 3 4 5"), "point-columns", 1);
  }
});

group("command: Write", {
  "two points give one straight line": function () {
    var r = clean(run(HEAD + "0 0 0\n50 0 0\nWrite"));
    assert.strictEqual(paths(r).length, 1);
    assert.strictEqual(paths(r)[0].length, 50);
    assert.strictEqual(paths(r)[0].line, 7);
    assert.strictEqual(paths(r)[0].firstLine, 5);
  },
  "more points before one Write give one polyline": function () {
    var r = clean(run(HEAD + "0 0 0\n10 0 0\n10 10 0\n0 10 0\n0 0 0\nWrite"));
    assert.strictEqual(paths(r).length, 1);
    assert.strictEqual(paths(r)[0].points.length, 5);
    assert.strictEqual(paths(r)[0].length, 40);
  },
  "separate lines need one Write each and the list is emptied": function () {
    var r = clean(run(HEAD + "-10 -10 0\n10 10 0\nwrite\n-10 10 0\n10 -10 0\nwrite"));
    assert.strictEqual(paths(r).length, 2);
    assert.deepStrictEqual(paths(r)[1].points, [[-10, 10, 0], [10, -10, 0]]);
  },
  "a Write with no points does nothing (two in a row, one at the start)": function () {
    var r = clean(run(HEAD + "Write\n0 0 0\n1 0 0\nWrite\nWrite\nWrite"));
    assert.strictEqual(paths(r).length, 1);
    assert.strictEqual(codes(r, "warning").length, 0);
  },
  "points left without a Write are not drawn and give a warning": function () {
    var r = run(HEAD + "0 0 0\n1 0 0\nWrite\n5 5 5\n6 6 6\n7 7 7");
    assert.strictEqual(r.ok, true);
    assert.strictEqual(paths(r).length, 1);
    var p = prob(r, "points-without-write");
    assert.strictEqual(p.level, "warning"); assert.strictEqual(p.line, 8);
    assert.ok(/3 points/.test(p.message)); assert.ok(/Write/.test(p.hint)); assert.ok(/not documented/.test(p.hint));
  },
  "every path event has the fields of the contract": function () {
    var e = paths(clean(run(HEAD + "0 0 0\n1 0 0\nWrite")))[0];
    assert.strictEqual(e.type, "path"); assert.strictEqual(e.index, 4); assert.strictEqual(e.line, 7); assert.strictEqual(e.file, null);
    assert.strictEqual(e.power, 40); assert.strictEqual(e.powerMw, 20); assert.strictEqual(e.speed, 10000);
    assert.strictEqual(e.scan, "galvo"); assert.deepStrictEqual(e.stage, [0, 0]); assert.strictEqual(e.text, false);
    assert.ok(!("copy" in e));
  },
  "one point in ContinuousMode writes nothing and warns": function () {
    var r = clean(run(HEAD + "0 0 0\nWrite"));
    assert.strictEqual(paths(r).length, 0);
    assert.ok(/PulsedMode/.test(prob(r, "single-point").hint));
  }
});

/* ================================================================== */
/* variables and control flow                                          */
/* ================================================================== */

group("command: var", {
  "defines with a start value; the value is copied": function () {
    var r = clean(run("var $a = 5\nvar $b = $a\nset $a = 6"));
    assert.deepStrictEqual(r.variables, { a: 6, b: 5 });
  },
  "defining a name again overwrites it": function () {
    var r = clean(run("var $i = 1\nvar $i = 2\nvar $n = 0\nfor $n = 1 to 3\nvar $i = $n * 10\nend"));
    assert.strictEqual(r.variables.i, 30);
  },
  "blocks do not open a scope": function () {
    var r = clean(run("var $o = 63\nif $o == 63\nvar $pixel_size = 6.35\nend\nvar $d = 12 * $pixel_size"));
    near(r.variables.d, 76.2);
  },
  "a var is visible in an included file, and a var made there is visible afterwards": function () {
    var r = clean(run("var $LP = 33\ninclude part.gwl\nvar $c = $made + 1", { files: { "part.gwl": "LaserPower $LP\nvar $made = 7" } }));
    assert.strictEqual(r.settings.LaserPower, 33);
    assert.strictEqual(r.variables.c, 8);
  },
  "var over a local of the same name makes it a var with the new value": function () {
    var r = clean(run("local $i = 5\nvar $i = 1\ninclude a.gwl", { files: { "a.gwl": "var $seen = $i" } }));
    assert.strictEqual(r.variables.i, 1); assert.strictEqual(r.variables.seen, 1);
  },
  "a start value is required and the name needs its $": function () {
    fails(run("var $a"), "missing-value", 1);
    fails(run("var $a ="), "missing-value", 1);
    var p = fails(run("var a = 3"), "variable-without-dollar", 1);
    assert.ok(/var \$a = 3/.test(p.hint));
  }
});

group("command: local", {
  "works like var inside its own file": function () {
    var r = clean(run("local $d = 12\nlocal $r = $d/2\nset $r = $r + 1"));
    assert.strictEqual(r.variables.r, 7);
  },
  "is not visible in an included file": function () {
    var r = run("local $secret = 1\ninclude part.gwl", { files: { "part.gwl": "var $x = $secret" } });
    var p = fails(r, "undefined-variable", 1);
    assert.strictEqual(p.file, "part.gwl"); assert.strictEqual(p.mainLine, 2);
    assert.ok(/local/.test(p.hint));
  },
  "a local of an included file is gone afterwards": function () {
    var r = run("include part.gwl\nvar $y = $inner", { files: { "part.gwl": "local $inner = 3\nvar $outer = $inner" } });
    fails(r, "undefined-variable", 2);
    assert.strictEqual(r.variables.outer, 3);
  },
  "each run of an included file starts with fresh locals": function () {
    var r = clean(run("var $sum = 0\ninclude part.gwl\ninclude part.gwl", { files: { "part.gwl": "local $k = 5\nset $sum = $sum + $k" } }));
    assert.strictEqual(r.variables.sum, 10);
  }
});

group("command: set", {
  "gives a new value to an existing variable": function () {
    var r = clean(run("var $i = 0\nset $i = $i + 1\nset $i=$i+1"));
    assert.strictEqual(r.variables.i, 2);
  },
  "set on an undefined name is an error": function () {
    var p = fails(run("set $nothing = 1"), "set-undefined", 1);
    assert.ok(/var \$nothing = 0/.test(p.hint)); assert.ok(/not documented/.test(p.hint));
  },
  "assigning without set is explained": function () {
    var p = fails(run("var $x = 1\n$x = 5"), "assignment-without-set", 2);
    assert.ok(/set \$x = 5/.test(p.hint));
  },
  "a set in an included file changes the var of the main file": function () {
    var r = clean(run("var $n = 1\ninclude a.gwl", { files: { "a.gwl": "set $n = $n + 41" } }));
    assert.strictEqual(r.variables.n, 42);
  }
});

group("command: for", {
  "the end value is included and the step defaults to 1": function () {
    var r = clean(run("var $i = 0\nvar $n = 0\nfor $i = 0 to 1\nset $n = $n + 1\nend"));
    assert.strictEqual(r.variables.n, 2);
    r = clean(run("var $i = 0\nvar $s = 0\nfor $i = 1 to 3 step 1\nset $s = $s * 10 + $i\nend"));
    assert.strictEqual(r.variables.s, 123);
  },
  "limits and step need not be whole numbers": function () {
    var r = clean(run(HEAD + "local $i = 0\nfor $i = 0 to 0.5 step 0.25\n0 0 $i\n1 0 $i\nWrite\nend"));
    assert.deepStrictEqual(paths(r).map(function (p) { return p.points[0][2]; }), [0, 0.25, 0.5]);
  },
  "a loop over 48 fractions of two pi reaches its end value (49 passes)": function () {
    var r = clean(run("local $twoPi = 3.1415926 * 2\nlocal $phi = 0\nvar $n = 0\nfor $phi = 0 to $twoPi step $twoPi / 48\nset $n = $n + 1\nend"));
    assert.strictEqual(r.variables.n, 49);
  },
  "0.1 steps reach 1 (11 passes) and the counter holds exact multiples": function () {
    var r = clean(run("var $x = 0\nvar $n = 0\nvar $last = 0\nfor $x = 0 to 1 step 0.1\nset $n = $n + 1\nset $last = $x\nend"));
    assert.strictEqual(r.variables.n, 11);
    near(r.variables.last, 1, 1e-12);
  },
  "limits and step are expressions": function () {
    var r = clean(run("var $LPmin = 0\nvar $LPmax = 50\nvar $LPstep = 10\nvar $LP = 0\nvar $n = 0\nfor $LP = $LPmin to $LPmax step $LPstep\nset $n = $n + 1\nend\nvar $k = 0\nfor $k = 0 to 2 * 3 - 1 step (0.5) * 2\nset $n = $n + 1\nend"));
    assert.strictEqual(r.variables.n, 6 + 6);
  },
  "a negative step counts downwards, the end value included": function () {
    var r = clean(run("var $i = 0\nvar $s = 0\nfor $i = 3 to 1 step -1\nset $s = $s * 10 + $i\nend"));
    assert.strictEqual(r.variables.s, 321);
    assert.strictEqual(r.problems.length, 0);
    r = clean(run("var $p = 0\nvar $s = 0\nfor $p = 8 to 4 step -2\nset $s = $s * 10 + $p\nend"));
    assert.strictEqual(r.variables.s, 864);
    r = clean(run("var $x = 0\nvar $d = 0.5\nvar $n = 0\nfor $x = 1 to -1 step -$d\nset $n = $n + 1\nend"));
    assert.strictEqual(r.variables.n, 5);
  },
  "a step whose sign comes from pow(-1, $i), with swapped limits": function () {
    var r = clean(run("var $y = 0\nvar $i = 1\nvar $n = 0\nfor $y = 0.3 to 0 step (0.15) * pow(-1, $i)\nset $n = $n + 1\nend"));
    assert.strictEqual(r.variables.n, 3);
  },
  "step 0 is an error": function () { fails(run("var $i = 0\nfor $i = 0 to 3 step 0\nend"), "for-step-zero", 2); },
  "an undefined counter is defined, with a note": function () {
    var r = clean(run("var $n = 0\nfor $i = 1 to 4\nset $n = $n + $i\nend"));
    assert.strictEqual(r.variables.n, 10);
    var p = prob(r, "for-counter"); assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 2);
  },
  "a loop that cannot start gives a warning": function () {
    var r = clean(run("var $i = 0\nvar $n = 0\nfor $i = 5 to 1\nset $n = 1\nend"));
    assert.strictEqual(r.variables.n, 0);
    assert.strictEqual(prob(r, "for-empty").level, "warning");
  },
  "a counter changed inside the body goes on from the new value": function () {
    var r = clean(run("var $i = 0\nvar $n = 0\nfor $i = 0 to 10\nset $n = $n + 1\nset $i = $i + 1\nend"));
    assert.strictEqual(r.variables.n, 6);
  },
  "after the loop the counter holds the first value that failed the test": function () {
    assert.strictEqual(clean(run("var $i = 0\nfor $i = 1 to 3\nend")).variables.i, 4);
  },
  "limits are worked out once, at the start": function () {
    var r = clean(run("var $i = 0\nvar $n = 3\nvar $c = 0\nfor $i = 1 to $n\nset $n = 100\nset $c = $c + 1\nend"));
    assert.strictEqual(r.variables.c, 3);
  },
  "loops nest": function () {
    var r = clean(run("var $a = 0\nvar $b = 0\nvar $n = 0\nfor $a = 1 to 3\nfor $b = 1 to 4\nset $n = $n + 1\nend\nend"));
    assert.strictEqual(r.variables.n, 12);
  },
  "a broken for line is one error, not two": function () {
    var r = run("var $i = 0\nfor $i = 0 too 3\n0 0 0\nend");
    assert.strictEqual(codes(r, "error").length, 1);
    assert.strictEqual(r.problems[0].line, 2);
    fails(run("for i = 0 to 3\nend"), "variable-without-dollar", 1);
  }
});

group("command: if / elif / else", {
  "the first true branch runs": function () {
    function pick(o) {
      return clean(run("local $objective = " + o + "\nlocal $pixel_size = 0\nif   $objective == 63\n\tset $pixel_size = 6.35\nelif $objective == 25\n\tset $pixel_size = 2.55\nelif $objective == 10\n\tset $pixel_size = 1.0\nelse\n\tset $pixel_size = -1\nend")).variables.pixel_size;
    }
    assert.strictEqual(pick(63), 6.35); assert.strictEqual(pick(25), 2.55); assert.strictEqual(pick(10), 1); assert.strictEqual(pick(4), -1);
  },
  "without else nothing runs when no condition is true": function () {
    assert.strictEqual(clean(run("var $a = 0\nif 1 > 2\nset $a = 1\nend")).variables.a, 0);
  },
  "blocks nest, each with its own end": function () {
    var r = clean(run("var $w = 1\nvar $p = 1\nvar $n = 0\nif $p > 0\nif $w > 0\nset $n = $n + 1\nend\nset $n = $n + 10\nend"));
    assert.strictEqual(r.variables.n, 11);
  },
  "a missing end is reported at the line that opened the block": function () {
    var p = fails(run("var $a = 1\nif $a == 1\nLaserPower 10\n"), "missing-end", 2);
    assert.ok(/end/.test(p.hint));
    p = fails(run("var $i = 0\nfor $i = 0 to 2\nif $i == 1\nLaserPower 10\nend\n"), "missing-end", 2);
  },
  "nothing runs when the structure is broken": function () {
    var r = run(HEAD + "0 0 0\n1 0 0\nWrite\nvar $i = 0\nfor $i = 0 to 2\n");
    assert.strictEqual(r.ok, false); assert.strictEqual(r.events.length, 0);
  },
  "'end if' and 'end for' work, with a warning": function () {
    var r = clean(run("var $a = 0\nvar $i = 0\nfor $i = 1 to 2\nif $i == 1\nset $a = 5\nend if\nend for"));
    assert.strictEqual(r.variables.a, 5);
    assert.deepStrictEqual(r.problems.map(function (p) { return [p.level, p.code, p.line]; }), [["warning", "extra-text", 6], ["warning", "extra-text", 7]]);
  },
  "end, elif and else without their block are errors": function () {
    fails(run("LaserPower 10\nend"), "end-without-block", 2);
    fails(run("else\nend"), "structure", 1);
    fails(run("var $a = 1\nif $a == 1\nelse\nelif $a == 2\nend"), "structure", 4);
    var p = fails(run("var $a = 1\nif $a == 1\nelse if $a == 2\nend"), "else-if", 3);
    assert.ok(/elif/.test(p.hint));
  }
});

group("command: while", {
  "repeats while the condition is true": function () {
    var r = clean(run("var $i = 0\nvar $s = 0\nwhile $i < 5\nset $s = $s + $i\nset $i = $i + 1\nend"));
    assert.strictEqual(r.variables.s, 10);
    assert.strictEqual(prob(r, "grade-b-while").level, "note");
  },
  "a loop that never ends is stopped with a clear message, fast": function () {
    var t = Date.now();
    var r = run("var $i = 0\nwhile $i < 1\nLaserPower 10\nend\nLaserPower 20");
    var p = fails(r, "endless-loop", 2);
    assert.ok(/never ends/.test(p.hint) && /set \$i = \$i \+ 1/.test(p.hint));
    assert.deepStrictEqual(r.stoppedAt, { line: 2, file: null, mainLine: 2, code: "endless-loop" });      /* changed on purpose: stoppedAt now also says why (code) and where in the main script (mainLine) */
    assert.ok(Date.now() - t < 2000, "took " + (Date.now() - t) + " ms");
  },
  "the pass limit can be set": function () {
    var r = run("var $i = 0\nwhile $i < 1\nend", { limits: { maxLoopPasses: 10 } });
    assert.ok(/10 times/.test(fails(r, "endless-loop", 2).message));
  }
});

group("command: break / continue", {
  "break leaves the loop at once": function () {
    var r = clean(run("var $i = 0\nvar $n = 0\nfor $i = 1 to 10\nif $i == 4\nbreak\nend\nset $n = $n + 1\nend"));
    assert.strictEqual(r.variables.n, 3); assert.strictEqual(r.variables.i, 4);
  },
  "continue jumps to the next pass": function () {
    var r = clean(run("var $i = 0\nvar $s = 0\nfor $i = 1 to 5\nif mod($i, 2) == 0\ncontinue\nend\nset $s = $s + $i\nend"));
    assert.strictEqual(r.variables.s, 9);
  },
  "both work in while and only touch the innermost loop": function () {
    var r = clean(run("var $a = 0\nvar $b = 0\nvar $n = 0\nfor $a = 1 to 3\nset $b = 0\nwhile $b < 10\nset $b = $b + 1\nif $b > 2\nbreak\nend\nset $n = $n + 1\nend\nend"));
    assert.strictEqual(r.variables.n, 6);
    assert.strictEqual(prob(r, "grade-b-break").level, "note");
  },
  "outside a loop they are errors": function () {
    fails(run("break"), "structure", 1);
    fails(run("var $a = 1\nif $a == 1\ncontinue\nend"), "structure", 3);
  }
});

group("command: include", {
  "runs another file at this place": function () {
    var r = clean(run(HEAD + "include line.gwl\nMoveStageX 10\ninclude line.gwl", { files: { "line.gwl": "0 0 0\n5 0 0\nWrite" } }));
    assert.strictEqual(paths(r).length, 2);
    assert.strictEqual(paths(r)[0].file, "line.gwl"); assert.strictEqual(paths(r)[0].line, 3); assert.strictEqual(paths(r)[0].mainLine, 5);
    assert.strictEqual(paths(r)[1].mainLine, 7); assert.deepStrictEqual(paths(r)[1].stage, [10, 0]);
    assert.strictEqual(r.stats.files, 2);
  },
  "names with spaces, backslashes and other capitals": function () {
    var files = { "rectangle-y axix-200_data.gwl": "var $a = 1", "Data/+Balken_LP40_a5.gwl": "var $b = 2", "Sample1\\sample1_job.gwl": "var $c = 3" };
    var r = clean(run("include rectangle-y axix-200_data.gwl\ninclude Data\\+Balken_LP40_a5.gwl % remark\ninclude sample1\\SAMPLE1_job.gwl", { files: files }));
    assert.deepStrictEqual(r.variables, { a: 1, b: 2, c: 3 });
  },
  "settings changed inside the file stay in force afterwards": function () {
    var r = clean(run(HEAD + "include a.gwl\n0 0 0\n1 0 0\nWrite", { files: { "a.gwl": "AddXOffset 10\nLaserPower 22" } }));
    assert.strictEqual(paths(r)[0].points[0][0], 10); assert.strictEqual(paths(r)[0].power, 22);
  },
  "includes nest and resolve next to the including file": function () {
    var files = { "sub/job.gwl": "include data.gwl", "sub/data.gwl": "var $deep = 1" };
    assert.strictEqual(clean(run("include sub\\job.gwl", { files: files })).variables.deep, 1);
  },
  "a file that does not exist is an error with the line and the files that do": function () {
    var p = fails(run("LaserPower 10\ninclude cube_dat.gwl", { files: { "cube_data.gwl": "" } }), "include-missing", 2);
    assert.ok(/cube_dat\.gwl/.test(p.message)); assert.ok(/cube_data\.gwl/.test(p.hint));
    fails(run("include nothing.gwl"), "include-missing", 1);
  },
  "quotation marks and variables in the name are errors": function () {
    var p = fails(run('include "part.gwl"', { files: { "part.gwl": "" } }), "include-quotes", 1);
    assert.ok(/include part\.gwl/.test(p.hint));
    fails(run("var $n = 1\ninclude part$n.gwl"), "include-variable", 2);
  },
  "a binary block file becomes a placeholder, not an error": function () {
    var r = clean(run("MoveStageX 90\ninclude Torus_files\\Torus_1_1_0.gwlb"));
    var m = of(r, "message")[0];
    assert.strictEqual(m.placeholder, true); assert.deepStrictEqual(m.stage, [90, 0]); assert.strictEqual(m.line, 2);
    assert.strictEqual(prob(r, "binary-include").level, "note");
  },
  "a lesson may supply text for a block file": function () {
    var r = clean(run(HEAD + "include c_files\\c_0_0_0.gwlb", { files: { "c_files/c_0_0_0.gwlb": "0 0 0\n1 0 0\nWrite" } }));
    assert.strictEqual(paths(r).length, 1);
  },
  "errors inside an included file carry its name and line": function () {
    var r = run("LaserPower 10\ninclude bad.gwl", { files: { "bad.gwl": "ScanSpeed 100\nLaserPowr 5" } });
    var p = fails(r, "unknown-command", 2);
    assert.strictEqual(p.file, "bad.gwl"); assert.strictEqual(p.mainLine, 2);
    assert.strictEqual(r.settings.ScanSpeed, 100, "the file ran up to its bad line");
  },
  "a data file included without its job file gets a hint": function () {
    var p = fails(run("include Cube_data.gwl", { files: { "Cube_data.gwl": "FindInterfaceAt $interfacePos" } }), "undefined-variable", 1);
    assert.ok(/_job\.gwl/.test(p.hint));
  },
  "a file that includes itself is stopped": function () {
    fails(run("include a.gwl", { files: { "a.gwl": "include a.gwl" } }), "include-depth");
  }
});

/* ================================================================== */
/* power, speed, modes                                                 */
/* ================================================================== */

group("command: LaserPower", {
  "sets the power in percent and stays in force": function () {
    var r = clean(run("ScanSpeed 100\nLaserPower 45  % Adjust if needed.\n0 0 0\n1 0 0\nWrite\n0 1 0\n1 1 0\nWrite\nLaserPower 10\n0 2 0\n1 2 0\nWrite"));
    assert.deepStrictEqual(paths(r).map(function (p) { return p.power; }), [45, 45, 10]);
  },
  "power in mW = reference x PowerScaling x LaserPower / 100 (50 mW unless told otherwise)": function () {
    var src = "ScanSpeed 100\nLaserPower 40\n0 0 0\n1 0 0\nWrite";
    assert.strictEqual(paths(run(src))[0].powerMw, 20);
    near(paths(run(src, { machine: { referencePowerMw: 68 } }))[0].powerMw, 27.2, 1e-12);
  },
  "a value above 100 is an error with a hint about PowerScaling": function () {
    var r = run("ScanSpeed 100\nLaserPower 120\n0 0 0\n1 0 0\nWrite");
    var p = fails(r, "laserpower-range", 2);
    assert.ok(/above 100/.test(p.message)); assert.ok(/PowerScaling/.test(p.hint)); assert.ok(/not documented/.test(p.hint));
    assert.strictEqual(paths(r).length, 0);
    fails(run("LaserPower -5"), "laserpower-range", 1);
    fails(run("var $LP = 101\nLaserPower $LP"), "laserpower-range", 2);
  },
  "0 and 100 are allowed": function () { clean(run("LaserPower 0\nLaserPower 100")); },
  "a script that never sets it gets one note naming the simulator's start value": function () {
    var r = clean(run("0 0 0\n1 0 0\nWrite"));
    var p = prob(r, "assumed-settings");
    assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 3);
    assert.ok(/LaserPower 40/.test(p.message) && /ScanSpeed 10000/.test(p.message)); assert.ok(/own choice/.test(p.hint));
    assert.deepStrictEqual(r.assumed.map(function (a) { return a.name; }), ["ScanMode", "ExposureMode", "LaserPower", "ScanSpeed"]);
    assert.strictEqual(prob(clean(run(HEAD + "0 0 0\n1 0 0\nWrite")), "assumed-settings"), undefined);
  }
});

group("command: PowerScaling", {
  "stretches the scale: 1.5 with LaserPower 100 gives 150 %": function () {
    var e = paths(clean(run("ScanSpeed 100\nPowerScaling 1.5\nLaserPower 100\n0 0 0\n1 0 0\nWrite")))[0];
    assert.strictEqual(e.power, 150); assert.strictEqual(e.powerMw, 75);
  },
  "2 with LaserPower 75 gives the same": function () {
    assert.strictEqual(paths(clean(run("ScanSpeed 100\nPowerScaling 2\nLaserPower 75\n0 0 0\n1 0 0\nWrite")))[0].power, 150);
  },
  "the default is 1.0": function () {
    assert.strictEqual(GWL.defaults().PowerScaling, 1);
    assert.strictEqual(clean(run("PowerScaling 1.0")).settings.PowerScaling, 1);
  },
  "per-point power is scaled too, with a note that this is not stated in public": function () {
    var r = clean(run(HEAD + "PowerValuesOn\nPowerScaling 1.2\n0 0 0 50\n1 0 0 100\nWrite"));
    assert.deepStrictEqual(paths(r)[0].power, [60, 120]);
    assert.strictEqual(prob(r, "fourth-scaling").level, "note");
  }
});

group("command: ScanSpeed", {
  "sets the speed of the following lines in µm/s": function () {
    var r = clean(run("LaserPower 10\nScanSpeed 10000\n0 0 0\n1 0 0\nWrite\nScanSpeed 200\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r).map(function (p) { return p.speed; }), [10000, 200]);
  },
  "zero or a negative speed is an error": function () {
    fails(run("ScanSpeed 0"), "value-range", 1); fails(run("ScanSpeed -100"), "value-range", 1);
  }
});

group("command: GalvoScanMode", {
  "x and y are relative to the stage position, (0,0) on the axis": function () {
    var r = clean(run(HEAD + "MoveStageX 90\n-5 -5 0\n5 5 0\nWrite"));
    assert.strictEqual(paths(r)[0].scan, "galvo");
    assert.deepStrictEqual(paths(r)[0].points, [[-5, -5, 0], [5, 5, 0]]);
    assert.deepStrictEqual(paths(r)[0].stage, [90, 0]);
  },
  "with a field diameter given, points outside it give a warning": function () {
    var src = HEAD + "0 0 0\n120 0 0\nWrite";
    assert.strictEqual(prob(run(src), "galvo-field"), undefined);
    var p = prob(run(src, { machine: { fieldDiameter: 200 } }), "galvo-field");
    assert.strictEqual(p.level, "warning"); assert.strictEqual(p.line, 7); assert.ok(/120/.test(p.message));
    assert.strictEqual(prob(run(HEAD + "0 0 0\n100 0 0\nWrite", { machine: { fieldDiameter: 200 } }), "galvo-field"), undefined);
  },
  "it is the simulator's start mode, and switching back resets the piezo position": function () {
    assert.strictEqual(GWL.defaults().ScanMode, "galvo");
    var r = clean(run("PiezoGotoX 100\nGalvoScanMode"));
    assert.strictEqual(r.settings.PiezoX, 0);
  }
});

group("command: PiezoScanMode", {
  "points are piezo coordinates; the event says so": function () {
    var r = clean(run("PiezoScanMode\nContinuousMode\nLaserPower 30\nScanSpeed 200\n10 10 5\n290 10 5\nWrite"));
    assert.strictEqual(paths(r)[0].scan, "piezo");
    assert.deepStrictEqual(paths(r)[0].points, [[10, 10, 5], [290, 10, 5]]);
    assert.strictEqual(codes(r, "warning").length, 0);
  },
  "coordinates outside 0 to 300 give a warning": function () {
    var r = clean(run("PiezoScanMode\nLaserPower 30\nScanSpeed 200\n10 10 5\n310 10 5\nWrite"));
    var p = prob(r, "piezo-range"); assert.strictEqual(p.level, "warning"); assert.strictEqual(p.line, 6); assert.ok(/310/.test(p.message));
    r = clean(run("PiezoScanMode\nLaserPower 30\nScanSpeed 200\n-1 10 5\n10 10 5\nWrite"));
    assert.ok(/-1/.test(prob(r, "piezo-range").message));
    r = clean(run("PiezoScanMode\nLaserPower 30\nScanSpeed 200\nXOffset 295\n0 10 5\n10 10 5\nWrite"));
    assert.ok(prob(r, "piezo-range"), "the offset counts");
  },
  "a height that misses 0 by a rounding remainder is no height below 0": function () {
    // sin(3.1416) is -0.0000073: the end of an arch lies on the glass
    var arch = function (last) { return "InvertZAxis 1\nLaserPower 50\nScanSpeed 5000\nvar $x = 0\nvar $z = 0\nfor $a = 0 to " + last + " step 0.1309\nset $x = 6 * cos($a)\nset $z = 6 * sin($a)\n$x 0 $z\nend\nWrite"; };
    assert.strictEqual(prob(clean(run(arch(3.1416))), "piezo-z-range"), undefined);
    assert.ok(/^z is -0\.\d+ µm here/.test(prob(clean(run(arch(3.2725))), "piezo-z-range").message));
    assert.ok(/^z is -0\.001 µm here/.test(prob(clean(run("LaserPower 50\nScanSpeed 5000\n0 0 -0.001\n5 0 1\nWrite")), "piezo-z-range").message));
    assert.strictEqual(prob(clean(run("PiezoScanMode\nLaserPower 30\nScanSpeed 200\n-0.0001 10 5\n10 10 5\nWrite")), "piezo-range"), undefined);
  },
  "the distance from the axis is written with two decimals at most": function () {
    assert.ok(/^A point lies 141\.42 µm from the optical axis/.test(prob(run("LaserPower 50\nScanSpeed 5000\n100 100 0\n0 0 0\nWrite", { machine: { fieldDiameter: 200 } }), "galvo-field").message));
  },
  "a galvo speed in piezo mode gives a note": function () {
    var r = clean(run("PiezoScanMode\nLaserPower 30\nScanSpeed 10000\n10 10 5\n20 10 5\nWrite"));
    assert.strictEqual(prob(r, "piezo-speed").level, "note");
  }
});

group("command: ContinuousMode", {
  "trajectories are polylines written at ScanSpeed": function () {
    var r = clean(run("PulsedMode\nExposureTime 1\nContinuousMode\nLaserPower 10\nScanSpeed 3000\n0 0 0\n3 0 0\n3 4 0\nWrite"));
    assert.strictEqual(dots(r).length, 0); assert.strictEqual(paths(r).length, 1);
    assert.strictEqual(paths(r)[0].speed, 3000); assert.strictEqual(paths(r)[0].length, 7);
    assert.strictEqual(r.settings.ExposureMode, "continuous");
  }
});

group("command: PulsedMode", {
  "one point per Write gives one dot": function () {
    var r = clean(run("GalvoScanMode\nLaserPower 20\nExposureTime 250\nPulsedMode\nFindInterfaceAt 0\n0\t0\t0\nWrite"));
    assert.strictEqual(paths(r).length, 0);
    var d = dots(r)[0];
    assert.deepStrictEqual(d.at, [0, 0, 0]); assert.strictEqual(d.power, 20); assert.strictEqual(d.powerMw, 10);
    assert.strictEqual(d.exposure, 250); assert.deepStrictEqual(d.stage, [0, 0]); assert.strictEqual(d.line, 7);
  },
  "several points before one Write: each is exposed, with a note": function () {
    var r = clean(run("GalvoScanMode\nLaserPower 20\nExposureTime 2\nPulsedMode\n0 0 0\n1 0 0\n2 0 0\nWrite"));
    assert.strictEqual(dots(r).length, 3); assert.deepStrictEqual(dots(r)[2].at, [2, 0, 0]);
    var p = prob(r, "pulsed-many-points"); assert.strictEqual(p.level, "note"); assert.ok(/ConnectPoints/.test(p.hint));
  },
  "a dot takes offsets, interface and per-point power like a path point": function () {
    var r = clean(run("GalvoScanMode\nLaserPower 20\nExposureTime 2\nPulsedMode\nPowerValuesOn\nXOffset 5\nFindInterfaceAt 0.5\n1 1 1 33\nWrite"));
    assert.deepStrictEqual(dots(r)[0].at, [6, 1, 0.5]); assert.strictEqual(dots(r)[0].power, 33);
  }
});

group("command: ExposureTime", {
  "is the exposure of each point in milliseconds": function () {
    var r = clean(run("GalvoScanMode\nLaserPower 34.65\nPulsedMode\nexposuretime  1.000000e-01\n0 0 0\nWrite\nExposureTime 500\n1 0 0\nWrite"));
    assert.deepStrictEqual(dots(r).map(function (d) { return d.exposure; }), [0.1, 500]);
  },
  "PulsedMode without it warns and uses the simulator's value": function () {
    var r = clean(run("GalvoScanMode\nLaserPower 20\nPulsedMode\n0 0 0\nWrite"));
    assert.strictEqual(prob(r, "exposuretime-unset").level, "warning");
    assert.strictEqual(dots(r)[0].exposure, GWL.defaults().ExposureTime);
  },
  "a negative time is an error": function () { fails(run("ExposureTime -1"), "value-range", 1); }
});

/* ================================================================== */
/* positions                                                           */
/* ================================================================== */

group("command: XOffset / YOffset / ZOffset", {
  "an offset is added to every following point and replaced by the next one": function () {
    var r = clean(run(HEAD + "XOffset 50\nYOffset -5\nZOffset 2.6\n0 0 0\n1 0 0\nWrite\nXOffset 0\nYOffset 0\nzoffset 0\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].points, [[50, -5, 2.6], [51, -5, 2.6]]);
    assert.deepStrictEqual(paths(r)[1].points, [[0, 0, 0], [1, 0, 0]]);
  },
  "the stage stays where it is": function () {
    var r = clean(run(HEAD + "XOffset 50\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].stage, [0, 0]); assert.strictEqual(of(r, "stage").length, 0);
  },
  "each one is a setting event": function () {
    var s = of(clean(run("XOffset 1\nYOffset 2\nZOffset 3")), "setting");
    assert.deepStrictEqual(s.map(function (e) { return [e.name, e.value, e.line]; }), [["XOffset", 1, 1], ["YOffset", 2, 2], ["ZOffset", 3, 3]]);
  }
});

group("command: AddXOffset / AddYOffset / AddZOffset", {
  "the value is added to the current offset and may be negative": function () {
    var r = clean(run("XOffset 10\nAddXOffset 5\nAddXOffset -20\nAddYOffset 7\nZOffset 1\nAddZOffSet -0.1"));
    assert.strictEqual(r.settings.XOffset, -5); assert.strictEqual(r.settings.YOffset, 7); near(r.settings.ZOffset, 0.9);
  },
  "placing copies and undoing the moves": function () {
    var r = clean(run(HEAD + "local $s = 40\nAddXOffset -$s/2\ninclude m.gwl\nAddXOffset $s\ninclude m.gwl\nAddXOffset -$s/2", { files: { "m.gwl": "0 0 0\n1 0 0\nWrite" } }));
    assert.deepStrictEqual(paths(r).map(function (p) { return p.points[0][0]; }), [-20, 20]);
    assert.strictEqual(r.settings.XOffset, 0);
  }
});

group("command: GalvoXOffset / GalvoYOffset", {
  "they shift the points inside the scan field and add to XOffset": function () {
    var r = clean(run(HEAD + "XOffset 1\nGalvoXOffset -10\nGalvoYOffset 4\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].points, [[-9, 4, 0], [-8, 4, 0]]);
    assert.strictEqual(r.settings.GalvoXOffset, -10); assert.strictEqual(prob(r, "not-simulated"), undefined);
  },
  "an opposite PiezoGoto brings the structure back to its place on the substrate": function () {
    var r = clean(run(HEAD + "PiezoGotoX 100\nPiezoGotoY 100\n0 0 0\n1 0 0\nWrite\nvar $g = -10\nGalvoXOffset $g\nPiezoGotoX -$g+100\n0 0 0\n1 0 0\nWrite")), p = paths(r);
    assert.strictEqual(p[0].points[0][0] + p[0].stage[0], p[1].points[0][0] + p[1].stage[0]);
    assert.strictEqual(p[1].points[0][0], -10);
  },
  "they do nothing in PiezoScanMode": function () {
    var r = clean(run("PiezoScanMode\nContinuousMode\nLaserPower 40\nScanSpeed 100\nGalvoXOffset 5\n10 10 0\n11 10 0\nWrite"));
    assert.strictEqual(paths(r)[0].points[0][0], 10);
  }
});

group("command: MoveStageX / MoveStageY", {
  "relative moves, written as stage events": function () {
    var r = clean(run("MoveStageX 90\nMoveStageY -90\nmovestagex 10"));
    assert.deepStrictEqual(of(r, "stage").map(function (e) { return [e.from, e.to]; }), [[[0, 0], [90, 0]], [[90, 0], [90, -90]], [[90, -90], [100, -90]]]);
    assert.strictEqual(r.settings.StageX, 100); assert.strictEqual(r.settings.StageY, -90);
  },
  "what is written afterwards carries the new stage position": function () {
    var r = clean(run(HEAD + "0 0 0\n1 0 0\nWrite\nMoveStageX 50\nMoveStageY 5\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].stage, [0, 0]); assert.deepStrictEqual(paths(r)[1].stage, [50, 5]);
    assert.deepStrictEqual(paths(r)[1].points, [[0, 0, 0], [1, 0, 0]], "points stay relative to the stage");
  },
  "writing after a move without finding the interface again gives a note": function () {
    var r = clean(run(HEAD + "FindInterfaceAt 0.5\nMoveStageX 50\n0 0 0\n1 0 0\nWrite"));
    var p = prob(r, "stage-move-interface"); assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 9); assert.ok(/line 6/.test(p.message));
    r = clean(run(HEAD + "MoveStageX 50\nFindInterfaceAt 0.5\n0 0 0\n1 0 0\nWrite"));
    assert.strictEqual(prob(r, "stage-move-interface"), undefined);
  },
  "a line that a message cites in its text carries its file when that is not the file of the message": function () {
    var files = { "head.gwl": HEAD + "FindInterfaceAt 0", "move.gwl": "% a\n% b\nMoveStageX 20", "part.gwl": "% r\n-5 0 0\n5 0 0\nWrite" };
    var note = function (src) { var p = prob(clean(run(src, { files: files })), "stage-move-interface"); return [p.line, p.file, p.mainLine, p.message]; };
    // moved in one included file, written in another
    assert.deepStrictEqual(note("include head.gwl\ninclude part.gwl\ninclude move.gwl\ninclude part.gwl"), [4, "part.gwl", 4, "The stage was moved (line 3 of move.gwl) and this is written without finding the interface again."]);
    // moved in the main script, written in an included file: the line belongs to the main script, not to that file
    assert.deepStrictEqual(note("include head.gwl\nMoveStageX 20\ninclude part.gwl"), [4, "part.gwl", 3, "The stage was moved (line 2 of the main script) and this is written without finding the interface again."]);
    // moved in an included file, written in the main script; and both in the main script
    assert.strictEqual(note("include head.gwl\ninclude move.gwl\n0 0 0\n1 0 0\nWrite")[3], "The stage was moved (line 3 of move.gwl) and this is written without finding the interface again.");
    assert.strictEqual(note("include head.gwl\nMoveStageX 20\n0 0 0\n1 0 0\nWrite")[3], "The stage was moved (line 2) and this is written without finding the interface again.");
    // points of an included file that are never written; a minus sign from a text document in it
    var r = clean(run("include head.gwl\ninclude points.gwl", { files: { "head.gwl": HEAD, "points.gwl": "% r\n0 0 0\n\u22121 0 0" } }));
    assert.ok(/^2 points \(from line 2 of points\.gwl\) were never followed by Write/.test(prob(r, "points-without-write").message), prob(r, "points-without-write").message);
    assert.ok(/stands on line 3 of points\.gwl; the simulator/.test(prob(r, "bad-minus").message), prob(r, "bad-minus").message);
  },
  "the stage event carries StageVelocity when it was set": function () {
    assert.strictEqual(of(clean(run("StageVelocity 200\nMoveStageX 100")), "stage")[0].velocity, 200);
    assert.strictEqual(of(clean(run("MoveStageX 100")), "stage")[0].velocity, null);
  }
});

group("command: StageGotoX / StageGotoY", {
  "absolute stage position, offsets ignored": function () {
    var r = clean(run("XOffset 30\nMoveStageX 500\nMoveStageY 20\nStageGotoX -150\nStageGotoY 0"));
    assert.strictEqual(r.settings.StageX, -150); assert.strictEqual(r.settings.StageY, 0);
    var s = of(r, "stage"); assert.deepStrictEqual(s[2].from, [500, 20]); assert.deepStrictEqual(s[2].to, [-150, 20]);
  },
  "unit and origin are an assumption, said in a note": function () {
    var p = prob(clean(run("StageGotoX 10")), "stagegoto-origin");
    assert.strictEqual(p.level, "note"); assert.ok(/assumed/.test(p.hint));
  }
});

group("command: CenterStage", {
  "moves the stage to (0,0)": function () {
    var r = clean(run("MoveStageX 300\nMoveStageY -40\nCenterStage"));
    assert.deepStrictEqual(of(r, "stage")[2].to, [0, 0]); assert.strictEqual(r.settings.StageX, 0); assert.strictEqual(r.settings.StageY, 0);
  }
});

group("command: AddZDrivePosition", {
  "positive values lift what is written afterwards": function () {
    var r = clean(run(HEAD + "0 0 0\n1 0 0\nWrite\nAddZDrivePosition 200\n0 0 0\n1 0 0\nWrite\nAddZDrivePosition 200\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r).map(function (p) { return p.points[0][2]; }), [0, 200, 400]);
    assert.deepStrictEqual(of(r, "zdrive").map(function (e) { return [e.by, e.position]; }), [[200, 200], [200, 400]]);
  },
  "slice by slice with all points at z = 0": function () {
    var r = clean(run(HEAD + "var $z = 0\nvar $d_slice = 0.3\nfor $z = 0 to 0.9 step $d_slice\n0 0 0\n1 0 0\nWrite\naddzdriveposition $d_slice\nend"));
    var zs = paths(r).map(function (p) { return p.points[0][2]; });
    assert.strictEqual(zs.length, 4); near(zs[3], 0.9, 1e-12);
  },
  "a negative value starts inside the substrate": function () {
    var r = clean(run(HEAD + "FindInterfaceAt 0\nAddZDrivePosition -0.3\n0 0 0\n1 0 0\nWrite\nAddZDrivePosition 0.3"));
    assert.strictEqual(paths(r)[0].points[0][2], -0.3); assert.strictEqual(r.settings.ZDrive, 0);
  },
  "dip-in with InvertZAxis 0: negative steps build away from the substrate, the positive total comes back": function () {
    var src = HEAD + "var $z = 0\nvar $dz = 0.5\nfor $z = 0 to 1 step $dz\n0 0 0\n1 0 0\nWrite\nAddZDrivePosition -$dz\nend\nAddZDrivePosition 3 * $dz";
    var r = clean(run("InvertZAxis 0\n" + src, { machine: { configuration: "dip-in" } }));
    assert.deepStrictEqual(paths(r).map(function (p) { return p.points[0][2]; }), [0, 0.5, 1]);
    assert.strictEqual(r.settings.ZDrive, 0);
    assert.deepStrictEqual(of(r, "zdrive").map(function (e) { return e.by; }), [0.5, 0.5, 0.5, -1.5]);
    /* changed on purpose (one z axis): the note "zdrive-direction" is now the one note "axis-turned" */
    assert.strictEqual(prob(r, "axis-turned").level, "note");
    assert.strictEqual(r.problems.filter(function (q) { return q.code === "axis-turned"; }).length, 1, "said once");
    assert.strictEqual(prob(r, "zdrive-direction"), undefined); assert.strictEqual(prob(r, "invertz-mismatch"), undefined);
    assert.strictEqual(r.problems.filter(function (q) { return q.level === "warning"; }).length, 0);
  },
  "the z-drive event carries the number of the script and the direction in the picture": function () {
    var dip = { machine: { configuration: "dip-in" } };
    var z = of(clean(run("InvertZAxis 0\nAddZDrivePosition -0.5\nAddZDrivePosition 1.5\nAddZDrivePosition 0", dip)), "zdrive");
    assert.deepStrictEqual(z.map(function (e) { return [e.written, e.by, e.away, e.position]; }), [[-0.5, 0.5, true, 0.5], [1.5, -1.5, false, -1], [0, 0, false, -1]]);
    z = of(clean(run("InvertZAxis 1\nAddZDrivePosition 0.5\nAddZDrivePosition -0.2", dip)), "zdrive");
    assert.deepStrictEqual(z.map(function (e) { return [e.written, e.by, e.away]; }), [[0.5, 0.5, true], [-0.2, -0.2, false]]);
    z = of(clean(run("AddZDrivePosition 3")), "zdrive")[0];                       /* no configuration: nothing is ever turned */
    assert.deepStrictEqual([z.written, z.by, z.away, z.position], [3, 3, true, 3]);
    assert.ok(Object.is(of(clean(run("InvertZAxis 0\nAddZDrivePosition 0", dip)), "zdrive")[0].by, 0), "no minus zero");
  },
  "the z-drive keeps its sign when InvertZAxis fits, and when the configuration is not known": function () {
    var up = "AddZDrivePosition 2";
    [["InvertZAxis 1\n", "dip-in"], ["InvertZAxis 0\n", "oil"], ["InvertZAxis 0\n", undefined], ["InvertZAxis 1\n", undefined]].forEach(function (c) {
      var r = clean(run(c[0] + up, { machine: { configuration: c[1] } }));
      assert.strictEqual(r.settings.ZDrive, 2, c.join(" ")); assert.strictEqual(prob(r, "axis-turned"), undefined); assert.strictEqual(r.axisTurned, false);
    });
    assert.strictEqual(clean(run("InvertZAxis 1\n" + up, { machine: { configuration: "oil" } })).settings.ZDrive, -2);
  }
});

group("command: FindInterfaceAt", {
  "a point lies z + ZOffset - value above the interface": function () {
    var r = clean(run(HEAD + "var $interfacePos = 0.5\nFindInterfaceAt $interfacePos\n0 0 0\n1 0 1\nWrite"));
    assert.deepStrictEqual(paths(r)[0].points, [[0, 0, -0.5], [1, 0, 0.5]]);
  },
  "ZOffset 20 with FindInterfaceAt 20.3 puts z = 0 of the data 0.3 below the interface": function () {
    var r = clean(run(HEAD + "ZOffset 20\nFindInterfaceAt 20.3\n0 0 0\n1 0 0\nWrite"));
    near(paths(r)[0].points[0][2], -0.3, 1e-12);
  },
  "it is an event of its own, with the stage position": function () {
    var e = of(clean(run("MoveStageX 90\nFindInterfaceAt 0.5")), "interface")[0];
    assert.strictEqual(e.at, 0.5); assert.deepStrictEqual(e.stage, [90, 0]); assert.strictEqual(e.line, 2);
  },
  "it goes back to the surface: the z-drive height is given up, said in a note that fits an array": function () {
    var r = clean(run(HEAD + "FindInterfaceAt 0.5\nAddZDrivePosition 200\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite"));
    assert.strictEqual(paths(r)[0].points[0][2], 0);
    /* changed on purpose: a note, not a warning, and the advice no longer tells an array of structures to drop the search */
    var p = prob(r, "interface-resets-zdrive"); assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 7);
    assert.ok(/200 µm away from the glass/.test(p.message) && /brings it back/.test(p.message), p.message);
    assert.ok(/new structure beside the last one/.test(p.hint) && /on top of the last structure, leave FindInterfaceAt out/.test(p.hint), p.hint);
    /* three towers, each with its own search: the right picture, one note, no warning */
    r = clean(run("InvertZAxis 1\n" + HEAD + "var $t = 0\nvar $i = 0\nfor $t = 1 to 3\nFindInterfaceAt 0.5\nfor $i = 1 to 5\n0 0 0\n1 0 0\nWrite\nAddZDrivePosition 1\nend\nMoveStageX 20\nend", { machine: { configuration: "dip-in" } }));
    assert.deepStrictEqual(paths(r).map(function (q) { return q.points[0][2]; }), [-0.5, 0.5, 1.5, 2.5, 3.5, -0.5, 0.5, 1.5, 2.5, 3.5, -0.5, 0.5, 1.5, 2.5, 3.5]);
    assert.strictEqual(r.problems.filter(function (q) { return q.code === "interface-resets-zdrive"; }).length, 1);
    assert.strictEqual(r.problems.filter(function (q) { return q.level === "warning"; }).length, 0);
  },
  "a negative value is replaced by 0, with a warning": function () {
    var r = clean(run(HEAD + "FindInterfaceAt -0.2\n0 0 1\n1 0 1\nWrite")), p = prob(r, "interface-negative");
    assert.strictEqual(p.level, "warning"); assert.strictEqual(paths(r)[0].points[0][2], 1); assert.strictEqual(of(r, "interface")[0].at, 0);
    r = clean(run("InvertZAxis 1\n" + HEAD + "FindInterfaceAt -0.2\n0 0 1\n1 0 1\nWrite", { machine: { configuration: "dip-in" } }));
    assert.strictEqual(prob(r, "interface-negative").level, "warning"); assert.strictEqual(paths(r)[0].points[0][2], 1);
  },
  "with the z axis turned a negative value is kept: it anchors the job in the glass": function () {
    var dip = { machine: { configuration: "dip-in" } };
    var r = clean(run("InvertZAxis 0\n" + HEAD + "FindInterfaceAt -0.5\n0 0 0\n1 0 0\nWrite\nAddZDrivePosition -1\n0 0 0\n1 0 0\nWrite", dip)), p = prob(r, "interface-negative");
    assert.strictEqual(p.level, "note"); assert.ok(/kept as written/.test(p.message) && /0\.5 µm inside the glass/.test(p.message), p.message);
    assert.ok(/not documented/.test(p.hint), "what a machine does with it is not claimed");
    assert.strictEqual(of(r, "interface")[0].at, -0.5); assert.strictEqual(r.settings.InterfaceAt, -0.5);
    assert.deepStrictEqual(paths(r).map(function (q) { return q.points[0][2]; }), [-0.5, 0.5], "the first layer lies in the glass, the next one above it");
    /* a positive value lifts the job off the glass when the axis is turned */
    r = clean(run("InvertZAxis 0\n" + HEAD + "FindInterfaceAt 0.5\n0 0 0\n1 0 0\nWrite", dip));
    assert.strictEqual(paths(r)[0].points[0][2], 0.5); assert.strictEqual(prob(r, "interface-negative"), undefined);
  },
  "a negative value is judged where it is used, because the InvertZAxis line may follow it": function () {
    var dip = { machine: { configuration: "dip-in" } }, oil = { machine: { configuration: "oil" } }, line = "0 0 0\n1 0 0\nWrite\n";
    /* dip-in, FindInterfaceAt first and InvertZAxis 1 after it: the axis is NOT turned when the line is written, so 0 is used */
    var r = clean(run("FindInterfaceAt -0.5\nInvertZAxis 1\n" + HEAD + line, dip)), p = prob(r, "interface-negative");
    assert.strictEqual(p.level, "warning"); assert.strictEqual(p.line, 1); assert.ok(/0 is used instead/.test(p.message));
    assert.strictEqual(paths(r)[0].points[0][2], 0); assert.strictEqual(r.settings.InterfaceAt, 0); assert.strictEqual(of(r, "interface")[0].at, 0);
    assert.strictEqual(prob(r, "axis-turned"), undefined, "nothing was written with a turned axis"); assert.strictEqual(r.axisTurned, false);
    assert.strictEqual(r.problems.filter(function (q) { return q.code === "interface-negative"; }).length, 1);
    /* oil, the same order, InvertZAxis 1 turns the axis: the value is kept and the line lies in the glass, as the note says */
    r = clean(run("FindInterfaceAt -0.5\nInvertZAxis 1\n" + HEAD + line, oil)); p = prob(r, "interface-negative");
    assert.strictEqual(p.level, "note"); assert.ok(/kept as written/.test(p.message)); assert.strictEqual(paths(r)[0].points[0][2], -0.5);
    assert.strictEqual(r.settings.InterfaceAt, -0.5); assert.strictEqual(prob(r, "axis-turned").line, 2);
    assert.ok(r.problems.indexOf(prob(r, "axis-turned")) < r.problems.indexOf(p), "the note on the axis comes first: the other one refers to it");
    /* a value nothing ever used is still judged: at the next FindInterfaceAt, or at the end of the job */
    r = clean(run(HEAD + "FindInterfaceAt -1\nFindInterfaceAt 0.5\n" + line)); p = prob(r, "interface-negative");
    assert.strictEqual(p.level, "warning"); assert.strictEqual(p.line, 5); assert.deepStrictEqual(of(r, "interface").map(function (e) { return e.at; }), [0, 0.5]);
    assert.strictEqual(paths(r)[0].points[0][2], -0.5);
    r = clean(run("FindInterfaceAt -1")); assert.strictEqual(prob(r, "interface-negative").level, "warning"); assert.strictEqual(r.settings.InterfaceAt, 0); assert.strictEqual(of(r, "interface")[0].at, 0);
    r = run("InvertZAxis 0\nFindInterfaceAt -1", dip); assert.strictEqual(r.problems.length, 0, "turned, and nothing written: nothing to say"); assert.strictEqual(r.settings.InterfaceAt, -1);
    /* once per FindInterfaceAt line, also in a loop and in text */
    r = clean(run("InvertZAxis 0\n" + HEAD + "TextLaserPower 40\nTextScanSpeed 10000\nvar $i = 0\nfor $i = 1 to 3\nFindInterfaceAt -0.3\n" + line + "WriteText \"A\"\nMoveStageX 20\nend", dip));
    assert.strictEqual(r.problems.filter(function (q) { return q.code === "interface-negative"; }).length, 1);
    paths(r).forEach(function (q) { q.points.forEach(function (pt) { assert.strictEqual(pt[2], -0.3); }); });
    /* in an included file the message names that file */
    r = clean(run("include part.gwl\n" + HEAD + line, { files: { "part.gwl": "% a part\nFindInterfaceAt -2\n" } })); p = prob(r, "interface-negative");
    assert.strictEqual(p.file, "part.gwl"); assert.strictEqual(p.line, 2); assert.strictEqual(p.mainLine, 1);
  },
  "the default is 0": function () { assert.strictEqual(GWL.defaults().InterfaceAt, 0); }
});

group("command: InvertZAxis", {
  "0 and 1 are stored; the geometry is not mirrored": function () {
    var a = clean(run("InvertZAxis 1\n" + HEAD + "1 2 3\n4 5 6\nWrite")), b = clean(run("InvertZAxis 0\n" + HEAD + "1 2 3\n4 5 6\nWrite"));
    assert.strictEqual(a.settings.InvertZAxis, 1); assert.strictEqual(b.settings.InvertZAxis, 0);
    assert.deepStrictEqual(paths(a)[0].points, paths(b)[0].points);
  },
  "the value may be a variable; other values are errors": function () {
    assert.strictEqual(clean(run("var $DiLL = 1\nInvertZAxis $DiLL")).settings.InvertZAxis, 1);
    fails(run("InvertZAxis 2"), "value-range", 1);
  },
  "a value that does not fit the objective turns x and z together, said in one note": function () {
    /* changed on purpose (one z axis): the warning "invertz-mismatch" is gone; the job is read with the axes turned and ONE note says so */
    var r = clean(run("InvertZAxis 0\n" + HEAD + "0 0 0\n1 0 0\nWrite", { machine: { configuration: "dip-in" } })), p = prob(r, "axis-turned");
    assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 1); assert.strictEqual(p.routine, undefined, "this one matters: it is not folded away");
    /* changed on purpose: the note is two short sentences now; what stood in its hint (the reasons, and what to change) is in `more`, which the page folds */
    assert.strictEqual(p.message, "The axes of this job are turned: InvertZAxis 0 on a dip-in objective. x and z count the other way round: positive z and ZOffset lead into the glass, negative z-drive steps build the part.");
    assert.ok(p.message.split(/\s+/).length <= 36 && p.message.split(". ").length === 2, "two short sentences"); assert.strictEqual(p.hint, "");
    assert.ok(/derived from the geometry of the machine/.test(p.more) && /an inference/.test(p.more) && /Check this on your machine/.test(p.more), p.more);
    assert.ok(/ZOffset/.test(p.more) && /FindInterfaceAt/.test(p.more) && /AddZDrivePosition/.test(p.more) && /MoveStageX/.test(p.more), "one note covers the whole matter");
    /* changed on purpose (x turns with z): half a turn, no mirror image; what rests on one hint is said once */
    assert.ok(/half a turn about the y axis: x and z change their sign together, y stays/.test(p.more) && /no mirror image: a right-handed spiral stays right-handed/.test(p.more) && /For MoveStageX there is one hint only/.test(p.more), p.more);
    assert.strictEqual(r.axisTurned, true); assert.strictEqual(prob(r, "invertz-mismatch"), undefined);
    /* changed on purpose (second pass): the note is given where the turned axis is USED, so this case now writes a line */
    r = run("InvertZAxis 1\n" + HEAD + "0 0 0\n1 0 0\nWrite", { machine: { configuration: "oil" } }); p = prob(r, "axis-turned");
    assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 1); assert.ok(/InvertZAxis 1 on an oil-immersion objective/.test(p.message) && /no mirror image/.test(p.more));
    assert.strictEqual(prob(run("InvertZAxis 1\n" + HEAD + "0 0 0\n1 0 0\nWrite", { machine: { configuration: "dip-in" } }), "axis-turned"), undefined);
    r = run("InvertZAxis 0\n" + HEAD + "0 0 0\n1 0 0\nWrite");
    assert.strictEqual(prob(r, "axis-turned"), undefined, "no configuration given: nothing is turned"); assert.strictEqual(r.axisTurned, false);
  },
  "the note is given where the turned axis is used, not where InvertZAxis is set": function () {
    var dip = { machine: { configuration: "dip-in" } }, line = "0 0 0.5\n1 0 0.5\nWrite\n";
    /* a header sets one value and the job the other before anything is written: nothing is turned, so nothing is said */
    var r = clean(run("InvertZAxis 0\nInvertZAxis 1\n" + HEAD + line, dip));
    assert.strictEqual(prob(r, "axis-turned"), undefined); assert.strictEqual(r.axisTurned, false);
    assert.strictEqual(paths(r)[0].points[0][2], 0.5); assert.deepStrictEqual(r.invertZAxis, { set: true, value: 1, line: 2, atFirstExposure: 1 });
    assert.strictEqual(r.problems.length, 0, "a clean job");
    /* the line alone, with nothing written and no z-drive step, says nothing either */
    r = run("InvertZAxis 0", dip); assert.strictEqual(r.problems.length, 0); assert.strictEqual(r.axisTurned, false);
    r = run("InvertZAxis 0\nAddZDrivePosition 0", dip); assert.strictEqual(prob(r, "axis-turned"), undefined, "a step of 0 has no direction");
    /* a z-drive step is a use */
    r = run("InvertZAxis 0\nAddZDrivePosition -1", dip); assert.strictEqual(prob(r, "axis-turned").line, 1); assert.strictEqual(r.axisTurned, true);
    /* the value changes in the middle of the job: each line is read with the axis of its moment, one note, at the line that turned it */
    r = clean(run("InvertZAxis 0\n" + HEAD + line + "InvertZAxis 1\n" + line + "InvertZAxis 0\n" + line, dip));
    assert.deepStrictEqual(paths(r).map(function (q) { return q.points[0][2]; }), [-0.5, 0.5, -0.5]);
    assert.strictEqual(r.problems.filter(function (q) { return q.code === "axis-turned"; }).length, 1); assert.strictEqual(prob(r, "axis-turned").line, 1);
    /* set right first and wrong later: the note points at the line in force when the turned axis is first used */
    r = clean(run("InvertZAxis 1\n" + HEAD + line + "InvertZAxis 0\n" + line, dip));
    assert.deepStrictEqual(paths(r).map(function (q) { return q.points[0][2]; }), [0.5, -0.5]); assert.strictEqual(prob(r, "axis-turned").line, 9);
    /* in an included header the note names that file and the include line of the main file */
    r = clean(run("include head.gwl\n" + HEAD + line, { machine: { configuration: "dip-in" }, files: { "head.gwl": "% header\nInvertZAxis 0\n" } }));
    var p = prob(r, "axis-turned"); assert.strictEqual(p.file, "head.gwl"); assert.strictEqual(p.line, 2); assert.strictEqual(p.mainLine, 1);
    assert.deepStrictEqual(r.invertZAxis, { set: true, value: 0, line: 1, atFirstExposure: 0 });
  },
  "a part pasted without its header is read the same way: InvertZAxis never set": function () {
    var dip = { machine: { configuration: "DiLL" } };
    var body = HEAD + "var $i = 0\nfor $i = 1 to 3\n0 0 0\n1 0 0\nWrite\nAddZDrivePosition -0.5\nend";
    var a = clean(run(body, dip)), b = clean(run("InvertZAxis 0\n" + body, dip)), p = prob(a, "axis-turned");
    assert.ok(/never set/.test(p.message)); assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 9, "where the turned axis is first used");
    /* the advice must not break the job: the line is only for a job that was made for it, and the note says what it would do here */
    assert.ok(/Write InvertZAxis 1 at the top only if the job was made for that value/.test(p.more) && /would turn the part upside down, into the glass/.test(p.more), p.more);
    assert.ok(/Change that line to InvertZAxis 1 only if the job was made for that value/.test(prob(run("InvertZAxis 0\n" + body, dip), "axis-turned").more), "with a line in the job the advice names that line");
    assert.ok(/Change that line to InvertZAxis 0 only if/.test(prob(run("InvertZAxis 1\n" + body, { machine: { configuration: "oil" } }), "axis-turned").more));
    assert.deepStrictEqual(paths(clean(run("InvertZAxis 1\n" + body, dip))).map(function (q) { return q.points[0][2]; }), [0, -0.5, -1], "which is what the line does to this job");
    assert.ok(!/never set/.test(prob(b, "axis-turned").message));
    assert.deepStrictEqual(paths(a).map(function (q) { return q.points; }), paths(b).map(function (q) { return q.points; }), "the same picture with and without the line");
    assert.deepStrictEqual(paths(a).map(function (q) { return q.points[0][2]; }), [0, 0.5, 1]);
    [a, b].forEach(function (r) {
      assert.strictEqual(r.problems.filter(function (q) { return q.level === "warning"; }).length, 0, "no warning whose advice would break the job");
      assert.strictEqual(r.problems.filter(function (q) { return !q.routine; }).length, 1, "one message for the whole matter");
    });
    assert.deepStrictEqual(a.invertZAxis, { set: false, value: 0, line: null, atFirstExposure: 0 }); assert.deepStrictEqual(b.invertZAxis, { set: true, value: 0, line: 1, atFirstExposure: 0 });
    assert.strictEqual(a.usesZDrive, true); assert.strictEqual(a.axisTurned, true);
  },
  "the special case of the layer job is gone: every job with a turned axis gets the same one note": function () {
    /* replaces, on purpose, the test "a correct layer job in dip-in ... gets a note, everything else keeps the warning":
       the rule it tested (layerJob) no longer exists. Every case of that test is here again, with what holds now. */
    var dip = { machine: { configuration: "dip-in" } };
    var layers = function (z, dz) { return HEAD + "var $i = 0\nfor $i = 0 to 3\n0 0 " + z + "\n1 0 " + z + "\nWrite\nAddZDrivePosition " + dz + "\nend\n"; };
    var zs = function (r) { return paths(r).map(function (q) { return Math.round(q.points[0][2] * 1000) / 1000; }); };
    var one = function (r, why) {
      assert.strictEqual(r.problems.filter(function (q) { return q.code === "axis-turned"; }).length, 1, why);
      assert.strictEqual(prob(r, "axis-turned").level, "note", why);
      assert.strictEqual(r.problems.filter(function (q) { return q.level === "warning"; }).length, 0, why + ": no warning");
      return r;
    };
    var good = one(clean(run("InvertZAxis 0\n" + layers("0", "-0.3") + "AddZDrivePosition 1.2", dip)), "the layer job");
    assert.strictEqual(prob(good, "axis-turned").line, 1); near(good.settings.ZDrive, 0, 1e-12);
    assert.deepStrictEqual(zs(good), [0, 0.3, 0.6, 0.9]);
    assert.deepStrictEqual(zs(one(clean(run("InvertZAxis 0\n" + HEAD + "ZOffset 0.1\n" + layers("0", "-0.3").slice(HEAD.length), dip)), "a ZOffset for the whole job")), [-0.1, 0.2, 0.5, 0.8]);
    assert.deepStrictEqual(zs(one(clean(run("InvertZAxis 0\n" + layers("0", "0.3"), dip)), "the steps lead into the glass")), [0, -0.3, -0.6, -0.9]);
    assert.deepStrictEqual(zs(one(clean(run("InvertZAxis 0\n" + layers("0.1", "-0.3"), dip)), "a point has a height of its own")), [-0.1, 0.2, 0.5, 0.8]);
    assert.deepStrictEqual(zs(one(clean(run("InvertZAxis 0\n" + layers("0", "0"), dip)), "nothing makes the height")), [0, 0, 0, 0]);
    assert.deepStrictEqual(zs(one(clean(run("InvertZAxis 0\n" + HEAD + "AddZDrivePosition 0.3\n" + layers("0", "-0.3").slice(HEAD.length), dip)), "the first layer starts inside the glass")), [-0.3, 0, 0.3, 0.6]);
    assert.deepStrictEqual(zs(one(clean(run(layers("0", "-0.3"), dip)), "InvertZAxis was never set")), [0, 0.3, 0.6, 0.9]);
    assert.deepStrictEqual(zs(one(clean(run("InvertZAxis 1\n" + layers("0", "0.3"), { machine: { configuration: "oil" } })), "oil immersion, the other way round")), [0, -0.3, -0.6, -0.9]);
    var label = one(clean(run("InvertZAxis 0\n" + layers("0", "-0.3") + "TextPositionZ 1\nWriteText \"A\"", dip)), "a label at another height");
    assert.strictEqual(prob(label, "text-approximation").level, "note");
    assert.strictEqual(prob(run("InvertZAxis 1\n" + layers("0", "0.3"), dip), "axis-turned"), undefined);
  },
  "with the axis turned ZOffset, the z of a point and the z of text all lead into the glass": function () {
    var dip = { machine: { configuration: "dip-in" } }, oil = { machine: { configuration: "oil" } };
    /* the job of the finding: a positive ZOffset starts in the glass, negative z-drive steps build out of it */
    var src = "InvertZAxis 0\n" + HEAD + "ZOffset 1.5\nFindInterfaceAt 0\nvar $i = 0\nfor $i = 1 to 10\n-5 0 0\n5 0 0\nWrite\nAddZDrivePosition -0.6\nend\nAddZDrivePosition 6";
    var r = clean(run(src, dip)), z = paths(r).map(function (q) { return q.points[0][2]; });
    near(z[0], -1.5, 1e-9); near(z[9], 3.9, 1e-9);
    assert.ok(z[0] < 0 && z[2] < 0 && z[3] > 0, "the first layers are in the glass: the structure is anchored");
    near(r.settings.ZDrive, 0, 1e-9);
    /* a point with a z of its own, and text */
    r = clean(run("InvertZAxis 0\n" + HEAD + "TextLaserPower 40\nTextScanSpeed 10000\n0 0 0.3\n1 0 -0.2\nWrite\nTextPositionZ 0.5\nWriteText \"A\"\nPulsedMode\nExposureTime 1\n0 0 0.7\nWrite", dip));
    assert.deepStrictEqual(paths(r)[0].points, [[0, 0, -0.3], [-1, 0, 0.2]]);      /* changed on purpose: x turns with z */
    paths(r).filter(function (q) { return q.text; }).forEach(function (q) { q.points.forEach(function (pt) { assert.strictEqual(pt[2], -0.5); }); });
    assert.ok(paths(r).some(function (q) { return q.text; }));
    assert.strictEqual(dots(r)[0].at[2], -0.7);
    /* every height changes its sign at the glass: the same job with InvertZAxis 1 and every sign of z changed */
    var a = clean(run("InvertZAxis 0\n" + HEAD + "ZOffset 0.4\n0 0 0.5\n1 0 1\nWrite\nAddZDrivePosition -2\n0 0 0.5\n1 0 1\nWrite", dip));
    var b = clean(run("InvertZAxis 1\n" + HEAD + "ZOffset -0.4\n0 0 -0.5\n1 0 -1\nWrite\nAddZDrivePosition 2\n0 0 -0.5\n1 0 -1\nWrite", dip));
    assert.deepStrictEqual(paths(a).map(function (q) { return q.points.map(function (pt) { return Math.round(pt[2] * 1e6); }); }), paths(b).map(function (q) { return q.points.map(function (pt) { return Math.round(pt[2] * 1e6); }); }));
    assert.strictEqual(prob(b, "axis-turned"), undefined); assert.strictEqual(a.problems.filter(function (q) { return q.code === "axis-turned"; }).length, 1);
    /* the other case: oil immersion with InvertZAxis 1 */
    r = clean(run("InvertZAxis 1\n" + HEAD + "ZOffset 1\n0 0 0.5\n1 0 0.5\nWrite", oil));
    assert.strictEqual(paths(r)[0].points[0][2], -1.5);
    /* y, the range check of the piezo and the stored settings are not touched; x turns with z (changed on purpose) */
    r = clean(run("InvertZAxis 0\n" + HEAD + "ZOffset 1.5\n3 4 0\n5 6 0\nWrite", dip));
    assert.deepStrictEqual(paths(r)[0].points.map(function (pt) { return [pt[0], pt[1]]; }), [[-3, 4], [-5, 6]]); assert.strictEqual(r.settings.ZOffset, 1.5);
  },
  "the result says what InvertZAxis was and whether the z-drive was used": function () {
    var r = clean(run("LaserPower 10"));
    assert.deepStrictEqual(r.invertZAxis, { set: false, value: 0, line: null, atFirstExposure: null }); assert.strictEqual(r.usesZDrive, false); assert.strictEqual(r.axisTurned, false);
    r = clean(run("LaserPower 10\nInvertZAxis 1\nAddZDrivePosition 0"));
    assert.deepStrictEqual(r.invertZAxis, { set: true, value: 1, line: 2, atFirstExposure: null }); assert.strictEqual(r.usesZDrive, false, "a step of 0 is no use of the z-drive");
    r = clean(run("AddZDrivePosition 0.5"));
    assert.strictEqual(r.usesZDrive, true);
    r = clean(run("include head.gwl\nLaserPower 10", { files: { "head.gwl": "\n\nInvertZAxis 1" } }));
    assert.deepStrictEqual(r.invertZAxis, { set: true, value: 1, line: 1, atFirstExposure: null }, "set in an included file: the line of the include in the main script");
    r = run("InvertZAxis 0\nLaserPowr 3");
    assert.strictEqual(r.ok, false); assert.strictEqual(typeof r.invertZAxis.set, "boolean"); assert.strictEqual(typeof r.usesZDrive, "boolean");
    assert.strictEqual(r.invertZAxis.atFirstExposure, null, "a script that does not run exposes nothing");
  },
  "invertZAxis.atFirstExposure: the value in force where the job first writes with the laser on (null: it never does)": function () {
    var line = "0 0 0\n1 0 0\nWrite\n", at = function (src, opts) { return run(src, opts).invertZAxis.atFirstExposure; };
    /* nothing exposed: no line, points without a Write, a single point before a Write, a job that stops before it writes */
    assert.strictEqual(at("InvertZAxis 1\nLaserPower 40"), null);
    assert.strictEqual(at("InvertZAxis 1\n" + HEAD + "0 0 0\n1 0 0"), null);
    assert.strictEqual(at("InvertZAxis 1\n" + HEAD + "0 0 0\nWrite"), null);
    assert.strictEqual(at("InvertZAxis 1\nLaserPowr 3\n" + HEAD + line), null);
    /* the value at the first exposure, whatever is set before or after it */
    assert.strictEqual(at(HEAD + line), 0, "never set: 0, the value the simulator starts with");
    assert.strictEqual(at("InvertZAxis 1\n" + HEAD + line), 1);
    assert.strictEqual(at("InvertZAxis 0\nInvertZAxis 1\n" + HEAD + line), 1, "a header sets one value, the job the other before it writes");
    var r = run("InvertZAxis 1\n" + HEAD + line + "InvertZAxis 0\n" + line);
    assert.deepStrictEqual(r.invertZAxis, { set: true, value: 0, line: 9, atFirstExposure: 1 }, "value is the one at the end of the job");
    assert.strictEqual(at(HEAD + line + "InvertZAxis 1\n" + line), 0, "set only after the first line was written");
    /* it does not depend on the objective, and an included header counts */
    assert.strictEqual(at("InvertZAxis 1\n" + HEAD + line, { machine: { configuration: "oil" } }), 1);
    assert.strictEqual(at("include head.gwl\n" + HEAD + line, { files: { "head.gwl": "InvertZAxis 1\n" } }), 1);
    /* a line written with power 0 is a move with the laser off, not an exposure */
    assert.strictEqual(at("InvertZAxis 0\n" + HEAD + "LaserPower 0\n" + line + "InvertZAxis 1\nLaserPower 40\n" + line), 1);
    assert.strictEqual(at("InvertZAxis 1\n" + HEAD + "LaserPower 0\n" + line), null, "every power is 0: nothing is exposed");
    assert.strictEqual(at("InvertZAxis 1\n" + HEAD + "0 0 0 0\n1 0 0 30\nWrite"), 1, "a power for each point: one of them above 0 is an exposure");
    /* point exposures and text are exposures */
    assert.strictEqual(at("InvertZAxis 1\nPulsedMode\nExposureTime 1\nLaserPower 50\n0 0 0\nWrite"), 1);
    assert.strictEqual(at("InvertZAxis 1\nTextLaserPower 50\nTextScanSpeed 1000\nWriteText \"A\""), 1);
    /* a job whose first exposure lies beyond the part that is kept */
    r = run("InvertZAxis 1\n" + HEAD + "var $i = 0\nfor $i = 1 to 30\nMoveStageX 1\nend\n" + line, { limits: { maxEvents: 20 } });
    assert.strictEqual(paths(r).length, 0); assert.strictEqual(r.whole.paths, 1); assert.strictEqual(r.invertZAxis.atFirstExposure, 1);
  }
});

/* ------------------------------------------------------------------ x and z turn together --- */
var DIP = { machine: { configuration: "dip-in" } }, OIL = { machine: { configuration: "oil" } };
/* everything a run exposes, on the sample: points with the stage added, power, speed or time, in order */
function onSample(r) {
  return r.events.filter(function (e) { return e.type === "path" || e.type === "dot"; }).map(function (e) {
    return { p: (e.type === "dot" ? [e.at] : e.points).map(function (q) { return [q[0] + e.stage[0], q[1] + e.stage[1], q[2]]; }), w: e.power, v: e.type === "dot" ? e.exposure : e.speed, copy: e.copy || 0 };
  });
}
function samePart(a, b, why, eps) {
  assert.strictEqual(a.length, b.length, why + ": number of exposures"); assert.ok(a.length > 0, why);
  a.forEach(function (e, i) {
    assert.deepStrictEqual([e.w, e.v, e.copy, e.p.length], [b[i].w, b[i].v, b[i].copy, b[i].p.length], why + ": exposure " + i);
    e.p.forEach(function (q, k) { for (var c = 0; c < 3; c++) assert.ok(Math.abs(q[c] - b[i].p[k][c]) < (eps || 1e-9), why + ": exposure " + i + ", point " + k + ": " + q + " is not " + b[i].p[k]); });
  });
}
/* half a turn about y */
function halfTurn(list) { return list.map(function (e) { return { p: e.p.map(function (q) { return [-q[0], q[1], -q[2]]; }), w: e.w, v: e.v, copy: e.copy }; }); }
/* the hand of a curve: the sign of the sum of (a x b) . c over three steps in a row (positive: right-handed, like a cork screw) */
function hand(pts) {
  var s = 0, i, d = [];
  for (i = 1; i < pts.length; i++) d.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]]);
  for (i = 2; i < d.length; i++) s += (d[i - 2][1] * d[i - 1][2] - d[i - 2][2] * d[i - 1][1]) * d[i][0] + (d[i - 2][2] * d[i - 1][0] - d[i - 2][0] * d[i - 1][2]) * d[i][1] + (d[i - 2][0] * d[i - 1][1] - d[i - 2][1] * d[i - 1][0]) * d[i][2];
  return s;
}
/* A part as numbers, written for one of the two values. t: 1 when the value fits the objective, -1 when not. */
function num3(v) { return String(Math.round(v * 1e6) / 1e6); }
function helixScript(t, invert, extra) {
  var out = "InvertZAxis " + invert + "\n" + HEAD + (extra || "") + "FindInterfaceAt " + (t > 0 ? 0 : 12) + "\n", k, a, h;
  for (k = 0; k <= 60; k++) { a = 2 * Math.PI * k / 20; h = 0.1 * k; out += num3(t * (3 + 2 * Math.cos(a))) + " " + num3(1 + 2 * Math.sin(a)) + " " + num3(t > 0 ? h : 12 - h) + "\n"; }
  return out + "Write";
}
/* a letter F, two layers: stem, long arm, short arm */
var F_LINES = [[[1, 0], [1, 5]], [[1, 5], [4, 5]], [[1, 3], [3, 3]]];
function letterF(t, z, dz) {
  var out = "";
  [0, 1].forEach(function (k) { F_LINES.forEach(function (l) { l.forEach(function (p) { out += num3(t * p[0]) + " " + num3(p[1]) + " " + num3(z + k * dz) + "\n"; }); out += "Write\n"; }); });
  return out;
}
/* the hand of the F of one run: (arm x stem) . (from the first layer to the second); positive for an F read from the side of the second layer */
function handOfF(list) {
  var arm = [list[1].p[1][0] - list[1].p[0][0], list[1].p[1][1] - list[1].p[0][1]], stem = [list[0].p[1][0] - list[0].p[0][0], list[0].p[1][1] - list[0].p[0][1]];
  return (arm[0] * stem[1] - arm[1] * stem[0]) * (list[3].p[0][2] - list[0].p[0][2]);
}

group("InvertZAxis that does not fit turns x and z together: half a turn about y, never a mirror image", {
  "a right-handed helix stays right-handed, for both values and both configurations": function () {
    [[DIP, 1, 0], [OIL, 0, 1]].forEach(function (c) {
      var fits = clean(run(helixScript(1, c[1]), c[0])), other = clean(run(helixScript(-1, c[2]), c[0])), same = clean(run(helixScript(1, c[2]), c[0]));
      assert.strictEqual(fits.axisTurned, false); assert.strictEqual(other.axisTurned, true);
      samePart(onSample(other), onSample(fits), "the same helix written for " + c[2] + " and for " + c[1]);
      assert.ok(hand(paths(fits)[0].points) > 0 && hand(paths(other)[0].points) > 0, "right-handed on the sample");
      assert.ok(hand(paths(same)[0].points) > 0, "the same numbers with the other value: still right-handed");
      assert.strictEqual(Math.sign(hand(paths(same)[0].points)), Math.sign(hand(paths(fits)[0].points)));
      samePart(onSample(same), halfTurn(onSample(fits)), "the same numbers with the other value are the part after half a turn");
    });
  },
  "a letter F stays an F, read from the same end of the script's z axis": function () {
    var one = onSample(clean(run("InvertZAxis 1\n" + HEAD + letterF(1, 0, 0.3), DIP))), zero = onSample(clean(run("InvertZAxis 0\n" + HEAD + "FindInterfaceAt 1\n" + letterF(-1, 1, -0.3), DIP)));
    samePart(zero, one, "the F written for 0 and for 1");
    assert.ok(handOfF(one) > 0 && handOfF(zero) > 0);
    var plain = onSample(clean(run("InvertZAxis 0\n" + HEAD + letterF(1, 0, 0.3), DIP)));      /* the numbers for 1, read with 0: the F upside down in the glass, but an F */
    assert.ok(handOfF(plain) > 0, "no mirror image");
    assert.strictEqual(plain[1].p[1][0], -4); assert.ok(plain[3].p[0][2] < 0);
  },
  "offsets, galvo offsets, dots, four columns, LineNumber and z-drive steps: the part written for 0 and for 1 is the same": function () {
    var part = function (t, inv) {
      var x = function (v) { return num3(t * v); }, z = function (h) { return num3(t > 0 ? h : 5 - h); };
      return "InvertZAxis " + inv + "\n" + HEAD + "FindInterfaceAt " + (t > 0 ? 0 : 5) + "\nXOffset " + x(2) + "\nYOffset 1\nZOffset " + x(0.5) + "\nGalvoXOffset " + x(-7) + "\nGalvoYOffset 3\n" +
        x(0) + " 0 " + z(0) + "\n" + x(4) + " 2 " + z(1) + "\n" + x(6) + " 2 " + z(1) + "\nWrite\n" +
        "PowerValuesOn\n" + x(1) + " 1 " + z(0) + " 20\n" + x(5) + " 1 " + z(0) + " 45\nWrite\nPowerValuesOff\n" +
        "LineNumber 3\nLineDistance 200\n" + x(0) + " 0 " + z(0) + "\n" + x(3) + " 0 " + z(0) + "\n" + x(3) + " 3 " + z(0) + "\nWrite\nLineNumber 1\n" +
        "PulsedMode\nExposureTime 2\n" + x(1.5) + " 2 " + z(0.7) + "\nWrite\nContinuousMode\n" +
        "AddXOffset " + x(1) + "\nAddZDrivePosition " + x(2) + "\n" + x(1) + " 1 " + z(0.1) + "\n" + x(2) + " 1 " + z(0.1) + "\nWrite\nAddZDrivePosition " + x(-0.5) + "\n" + x(1) + " 1 " + z(0.1) + "\n" + x(2) + " 1 " + z(0.1) + "\nWrite";
    };
    var a = clean(run(part(1, 1), DIP)), b = clean(run(part(-1, 0), DIP));
    samePart(onSample(b), onSample(a), "dip-in"); assert.strictEqual(a.axisTurned, false); assert.strictEqual(b.axisTurned, true);
    samePart(onSample(clean(run(part(-1, 1), OIL))), onSample(clean(run(part(1, 0), OIL))), "oil with 1");
    near(b.stats.pathLength, a.stats.pathLength, 1e-9); assert.strictEqual(b.settings.XOffset, -3, "the settings stay the numbers of the script");
    assert.ok(dots(b).length === 1 && dots(b)[0].turned === true && !Object.is(dots(b)[0].at[0], -0));
    /* and the same numbers with the other value are the part after half a turn (the copies of LineNumber lie the same way, in the other order) */
    var c = onSample(clean(run(part(1, 0), DIP))), h = halfTurn(onSample(a));
    c = c.filter(function (e) { return !e.copy; }); h = h.filter(function (e) { return !e.copy; });
    samePart(c, h, "half a turn");
  },
  "stage moves: MoveStageX counts the other way round, MoveStageY and the stored numbers do not": function () {
    var job = function (t, inv) {
      var m = function (v) { return num3(t * v); }, f = "0 0 0\n" + m(4) + " 1 0\nWrite\n";
      return "InvertZAxis " + inv + "\n" + HEAD + "MoveStageX " + m(-50) + "\nMoveStageY 30\nFindInterfaceAt 0\n" + f + "MoveStageX " + m(100) + "\nFindInterfaceAt 0\n" + f + "StageGotoX " + m(20) + "\nStageGotoY -5\nFindInterfaceAt 0\n" + f + "CenterStage\nFindInterfaceAt 0\n" + f;
    };
    var a = clean(run(job(1, 1), DIP)), b = clean(run(job(-1, 0), DIP)), c = clean(run(job(1, 0), DIP));
    samePart(onSample(b), onSample(a), "written for 0 and for 1");
    samePart(onSample(c), halfTurn(onSample(a)), "the same numbers, half a turn");
    assert.deepStrictEqual(of(a, "stage").map(function (e) { return e.to; }), [[-50, 0], [-50, 30], [50, 30], [20, 30], [20, -5], [0, 0]]);
    assert.deepStrictEqual(of(b, "stage").map(function (e) { return e.to; }), of(a, "stage").map(function (e) { return e.to; }), "on the sample");
    assert.deepStrictEqual(of(b, "stage").map(function (e) { return e.from; }), of(a, "stage").map(function (e) { return e.from; }));
    assert.deepStrictEqual(of(b, "stage").map(function (e) { return e.written; }), [[50, 0], [0, 30], [-100, 0], [30, 0], [0, -35], [20, 5]], "written: the move in the numbers of the script");
    assert.ok(of(b, "stage").every(function (e) { return e.turned === true; }) && of(a, "stage").every(function (e) { return e.turned === undefined && e.written === undefined; }));
    assert.deepStrictEqual(of(b, "interface").map(function (e) { return e.stage; }), of(a, "interface").map(function (e) { return e.stage; }));
    b = clean(run("InvertZAxis 0\n" + HEAD + "MoveStageX 40\n0 0 0\n1 0 0\nWrite", DIP)); assert.strictEqual(b.settings.StageX, 40); assert.deepStrictEqual(paths(b)[0].stage, [-40, 0]);
  },
  "a stage move before the first exposure follows the InvertZAxis in force at that exposure; later changes do not make the sample jump": function () {
    var line = "0 0 0\n1 0 0\nWrite\n";
    var r = clean(run("MoveStageX 50\nInvertZAxis 1\n" + HEAD + line, DIP));                    /* the move stands before the line that fits: nothing is turned */
    assert.deepStrictEqual(paths(r)[0].stage, [50, 0]); assert.deepStrictEqual(of(r, "stage")[0].to, [50, 0]); assert.strictEqual(of(r, "stage")[0].turned, undefined); assert.strictEqual(r.axisTurned, false);
    r = clean(run("InvertZAxis 1\nMoveStageX 50\nInvertZAxis 0\nFindInterfaceAt 0\n" + HEAD + line, DIP));
    assert.deepStrictEqual(paths(r)[0].stage, [-50, 0]); assert.deepStrictEqual(of(r, "stage")[0].to, [-50, 0]); assert.deepStrictEqual(of(r, "interface")[0].stage, [-50, 0]);
    r = clean(run("InvertZAxis 0\n" + HEAD + "MoveStageX 10\n" + line + "InvertZAxis 1\n" + line + "MoveStageX 5\n" + line + "InvertZAxis 0\nMoveStageX 5\n" + line, DIP));
    assert.deepStrictEqual(paths(r).map(function (e) { return e.stage; }), [[-10, 0], [-10, 0], [-5, 0], [-10, 0]]);
    r = clean(run("InvertZAxis 0\nMoveStageX 10\ninclude a.gwlb\n" + HEAD + line + "include a.gwlb", DIP));      /* the placeholder of a binary block file stands where the stage stands */
    assert.deepStrictEqual(of(r, "message").map(function (e) { return e.stage; }), [[-10, 0], [-10, 0]]);
    r = clean(run("InvertZAxis 0\nMoveStageX 10", DIP)); assert.deepStrictEqual(of(r, "stage")[0].to, [10, 0], "a job that writes nothing has no direction"); assert.strictEqual(r.axisTurned, false);
  },
  "PiezoGotoX in the middle of a galvo job counts the other way round as well": function () {
    var line = "0 0 0\n1 0 0\nWrite\n", r = clean(run("InvertZAxis 0\n" + HEAD + "PiezoGotoX 150\n" + line + "PiezoGotoX 160\nPiezoGotoY 5\n" + line, DIP));
    assert.deepStrictEqual(paths(r).map(function (e) { return e.stage; }), [[0, 0], [-10, 5]]);
    r = clean(run("InvertZAxis 0\n" + HEAD + "PiezoGotoX 150\n" + line + "GalvoXOffset -10\nPiezoGotoX 160\n" + line, DIP));      /* "writing beside the axis": the shift and the piezo move cancel */
    near(onSample(r)[1].p[1][0], onSample(r)[0].p[1][0], 1e-9);
  },
  "PiezoScanMode: x becomes 300 - x, because it is a place of the piezo": function () {
    var P = "PiezoScanMode\nContinuousMode\nLaserPower 40\nScanSpeed 100\n";
    var a = clean(run("InvertZAxis 1\n" + P + "FindInterfaceAt 10\nMoveStageX 7\n100 20 10\n120 25 12\nWrite", DIP)), b = clean(run("InvertZAxis 0\n" + P + "FindInterfaceAt 250\nMoveStageX -7\n200 20 250\n180 25 248\nWrite", DIP));
    samePart(onSample(b), onSample(a), "piezo job written for 0 and for 1");
    assert.deepStrictEqual(paths(b)[0].points, [[100, 20, 0], [120, 25, 2]]); assert.strictEqual(prob(b, "piezo-range"), undefined);
    b = clean(run("InvertZAxis 0\n" + P + "XOffset 5\n100 20 0\n120 20 0\nWrite", DIP)); assert.deepStrictEqual(paths(b)[0].points, [[195, 20, 0], [175, 20, 0]]);
  },
  "the strokes of WriteText turn with the points; a label beside a part stays beside it": function () {
    var job = function (inv) { return "InvertZAxis " + inv + "\n" + HEAD + "TextLaserPower 40\nTextScanSpeed 10000\nTextPositionX 10\nTextPositionY 2\nTextPositionZ 0.5\n8 0 0.5\n9 0 0.5\nWrite\nWriteText \"F7\"\nMoveStageX 20\nWriteText \"F7\""; };
    var a = clean(run(job(1), DIP)), b = clean(run(job(0), DIP));
    samePart(onSample(b), halfTurn(onSample(a)), "half a turn");
    assert.ok(paths(b).filter(function (e) { return e.text; }).every(function (e) { return e.turned === true && e.points.every(function (q) { return q[0] <= -10 && q[2] === -0.5; }); }));
    var r = clean(run(job(0).replace("GalvoScanMode", "PiezoScanMode").replace("8 0", "108 0").replace("9 0", "109 0").replace("TextPositionX 10", "TextPositionX 110"), DIP));
    assert.ok(paths(r).filter(function (e) { return e.text; }).every(function (e) { return e.points.every(function (q) { return q[0] <= 190 && q[0] > 150; }); }));
  },
  "a job without the line counts as 0; a value that fits, and a run without a configuration, change nothing": function () {
    var body = HEAD + "XOffset 1\nMoveStageX 3\n1 2 0.5\n4 5 0.5\nWrite\nPulsedMode\nExposureTime 1\n2 2 0\nWrite";
    samePart(onSample(clean(run(body, DIP))), onSample(clean(run("InvertZAxis 0\n" + body, DIP))), "bare is 0"); assert.strictEqual(clean(run(body, DIP)).axisTurned, true);
    var plain = [[5, 2, 0.5], [8, 5, 0.5]];
    [["InvertZAxis 1\n", DIP], ["InvertZAxis 0\n", OIL], ["", OIL], ["InvertZAxis 0\n", undefined], ["InvertZAxis 1\n", undefined], ["", undefined]].forEach(function (c) {
      var r = clean(run(c[0] + body, c[1])); assert.deepStrictEqual(onSample(r)[0].p, plain); assert.strictEqual(r.axisTurned, false); assert.deepStrictEqual(of(r, "stage")[0].to, [3, 0]);
      assert.ok(r.events.every(function (e) { return e.turned === undefined && (e.type === "zdrive" || e.written === undefined); }));
    });
  },
  "beyond the limit of kept events the count turns x too": function () {
    var src = function (inv) { return "InvertZAxis " + inv + "\n" + HEAD + "var $i = 0\nfor $i = 1 to 40\n$i 0 0\n$i 1 0\nWrite\nend\nMoveStageX 100\n0 0 0\n5 0 0\nWrite"; };
    var a = run(src(1), { machine: DIP.machine, limits: { maxEvents: 20 } }), b = run(src(0), { machine: DIP.machine, limits: { maxEvents: 20 } });
    assert.deepStrictEqual([a.whole.bounds[0][0], a.whole.bounds[1][0]], [1, 105]); assert.deepStrictEqual([b.whole.bounds[0][0], b.whole.bounds[1][0]], [-105, -1]);
    assert.strictEqual(b.whole.stagePositions, 2);
    /* and when nothing at all was kept: the stage moves fill the list, the first line comes later */
    b = run("InvertZAxis 0\n" + HEAD + "var $i = 0\nfor $i = 1 to 30\nMoveStageX 1\nend\n0 0 0\n1 0 0\nWrite", { machine: DIP.machine, limits: { maxEvents: 20 } });
    assert.deepStrictEqual([b.whole.bounds[0][0], b.whole.bounds[1][0]], [-31, -30]);
  },
  "every lesson (starter and solution) and every example of the page, written again for 1 and for 0, dip-in and oil: the same exposures": function () {
    /* A writer of its own, from the events: the glass at z = 50, the part above it for the value that fits, below it for the other. */
    var again = function (r, inv, t) {
      var out = ["InvertZAxis " + inv, "GalvoScanMode"], at = [0, 0], n = function (v) { return v.toFixed(9); }, found = false;
      r.events.forEach(function (e) {
        var each, d;
        if (e.type === "stage") { d = [e.to[0] - at[0], e.to[1] - at[1]]; at = e.to; out.push("MoveStageX " + n(t * d[0]), "MoveStageY " + n(d[1])); found = false; }
        if (e.type !== "path" && e.type !== "dot") return;
        assert.strictEqual(e.scan, "galvo");
        if (!found) { out.push("FindInterfaceAt 50"); found = true; }
        each = Array.isArray(e.power); if (!each) out.push("LaserPower " + n(e.power));
        out.push(e.type === "dot" ? "PulsedMode" : "ContinuousMode", e.type === "dot" ? "ExposureTime " + e.exposure : "ScanSpeed " + e.speed, each ? "PowerValuesOn" : "PowerValuesOff");
        (e.type === "dot" ? [e.at] : e.points).forEach(function (q, k) { out.push(n(t * (q[0] + e.stage[0] - at[0])) + " " + n(q[1] + e.stage[1] - at[1]) + " " + n(50 + t * q[2]) + (each ? " " + n(e.power[k]) : "")); });
        out.push("Write");
      });
      return out.join("\n");
    };
    var L = require(path.join(__dirname, "..", "..", "assets", "lab", "lessons.js")), jobs = [], n = 0, lines = 0;
    L.lessons.forEach(function (l) { jobs.push([l.id + " starter", l.starter], [l.id + " solution", l.solution]); });
    L.examples.forEach(function (x) { jobs.push([x.id, x.script]); });
    jobs.forEach(function (j) {
      var r = run(j[1], DIP), want = onSample(r).map(function (e) { e.copy = 0; return e; });
      if (!want.length || want.length > 4000) return;
      n++; lines += want.length;
      [[1, 1, DIP], [0, -1, DIP], [0, 1, OIL], [1, -1, OIL]].forEach(function (c) {
        var q = clean(run(again(r, c[0], c[1]), c[2])), got = onSample(q);
        assert.strictEqual(q.axisTurned, c[1] < 0, j[0]);
        got.forEach(function (e, i) { if (typeof e.w === "number" && Math.abs(e.w - want[i].w) < 1e-8) e.w = want[i].w; else if (Array.isArray(e.w)) e.w = e.w.map(function (v, k) { return Math.abs(v - want[i].w[k]) < 1e-8 ? want[i].w[k] : v; }); });
        samePart(got, want, j[0] + ", InvertZAxis " + c[0] + (c[2] === OIL ? ", oil" : ", dip-in"), 1e-8);
      });
    });
    assert.ok(n >= 50, n + " jobs"); remark = n + " jobs of the page, " + lines + " exposures, each written four ways";
  },
  "the reference says it as it is": function () {
    var e = GWL.reference.filter(function (x) { return x.name === "InvertZAxis"; })[0];
    assert.ok(/half a turn about the y axis: x and z count the other way round together, y stays/.test(e.note) && /one hint only/.test(e.note), e.note);
    assert.ok(!/whole z axis|only z\b/.test(JSON.stringify(GWL.reference) + JSON.stringify(GWL.unsupported)));
  }
});

group("command: LineNumber", {
  "n copies of each programmed line, as separate path events": function () {
    var r = clean(run(HEAD + "LineNumber 3\nLineDistance 250\n0 0 0\n10 0 0\nWrite"));
    var p = paths(r);
    assert.strictEqual(p.length, 3);
    assert.deepStrictEqual(p.map(function (e) { return [e.copy, e.of]; }), [[1, 3], [2, 3], [3, 3]]);
    assert.deepStrictEqual(p[0].points, [[0, -0.25, 0], [10, -0.25, 0]]);
    assert.deepStrictEqual(p[1].points, [[0, 0, 0], [10, 0, 0]]);
    assert.deepStrictEqual(p[2].points, [[0, 0.25, 0], [10, 0.25, 0]]);
  },
  "the drawing is marked as an assumption": function () {
    var p = prob(clean(run(HEAD + "LineNumber 3\nLineDistance 250\n0 0 0\n10 0 0\nWrite")), "linenumber-geometry");
    assert.strictEqual(p.level, "note"); assert.ok(/assumption/i.test(p.hint)); assert.ok(/Check this on your machine/.test(p.hint));
  },
  "with an even number the programmed line itself is not written": function () {
    var r = clean(run(HEAD + "LineNumber 2\nLineDistance 100\n0 -3 0\n0 3 0\nWrite"));
    nearPt(paths(r)[0].points[0], [0.05, -3, 0]); nearPt(paths(r)[1].points[0], [-0.05, -3, 0]);
    assert.strictEqual(prob(r, "linenumber-even").level, "note");
  },
  "copies run parallel to a slanted line and keep their z": function () {
    var r = clean(run(HEAD + "LineNumber 3\nLineDistance 1000\n0 0 1\n3 4 2\nWrite"));
    nearPt(paths(r)[2].points[0], [-0.8, 0.6, 1]); nearPt(paths(r)[2].points[1], [2.2, 4.6, 2]);
  },
  "corners are mitred so that copies stay LineDistance apart": function () {
    var r = clean(run(HEAD + "LineNumber 3\nLineDistance 1000\n0 0 0\n10 0 0\n10 10 0\nWrite"));
    nearPt(paths(r)[2].points[1], [9, 1, 0]); nearPt(paths(r)[0].points[1], [11, -1, 0]);
    nearPt(paths(r)[2].points[0], [0, 1, 0]); nearPt(paths(r)[2].points[2], [9, 10, 0]);
  },
  "it stays in force until set back to 1": function () {
    var r = clean(run(HEAD + "LineNumber 2\nLineDistance 100\n0 0 0\n1 0 0\nWrite\n0 1 0\n1 1 0\nWrite\nLineNumber 1\n0 2 0\n1 2 0\nWrite"));
    assert.strictEqual(paths(r).length, 5); assert.ok(!("copy" in paths(r)[4]));
  },
  "values below 1 are errors": function () { fails(run("LineNumber 0"), "value-range", 1); }
});

group("command: LineDistance", {
  "the unit is nanometres": function () {
    var r = clean(run(HEAD + "linenumber  11\nLineDistance  100\n0 0 0\n10 0 0\nwrite"));
    near(paths(r)[0].points[0][1], -0.5, 1e-12); near(paths(r)[10].points[0][1], 0.5, 1e-12);
    near(paths(r)[1].points[0][1] - paths(r)[0].points[0][1], 0.1, 1e-12);
  },
  "a value that looks like micrometres gives a warning": function () {
    var p = prob(clean(run(HEAD + "LineNumber 3\nLineDistance 0.25\n0 0 0\n1 0 0\nWrite")), "linedistance-unit");
    assert.strictEqual(p.level, "warning"); assert.ok(/LineDistance 250/.test(p.hint));
  },
  "LineNumber without LineDistance warns": function () {
    assert.strictEqual(prob(clean(run(HEAD + "LineNumber 3\n0 0 0\n1 0 0\nWrite")), "linedistance-unset").level, "warning");
  }
});

group("command: PowerValuesOn / PowerValuesOff", {
  "they switch the use of the fourth value": function () {
    var r = clean(run(HEAD + "PowerValuesOn\n0 0 0 10\n1 0 0 20\nWrite\nPowerValuesOff\n0 0 0 10\n1 0 0 20\nWrite"));
    assert.deepStrictEqual(paths(r)[0].power, [10, 20]); assert.strictEqual(paths(r)[1].power, 40);
    assert.strictEqual(r.settings.PowerValues, false);
  },
  "the start state is 'not set'": function () { assert.strictEqual(GWL.defaults().PowerValues, null); },
  "a per-point power above 100 is an error": function () { fails(run(HEAD + "PowerValuesOn\n0 0 0 140"), "laserpower-range", 6); }
});

group("command: MultLaserPower", {
  "multiplies the current LaserPower": function () {
    var r = clean(run("var $Power1 = 30\nLaserPower $Power1\nMultLaserPower 1.50\nScanSpeed 100\n0 0 0\n1 0 0\nWrite"));
    assert.strictEqual(r.settings.LaserPower, 45); assert.strictEqual(paths(r)[0].power, 45);
  },
  "a result above 100 is an error": function () {
    assert.ok(/MultLaserPower/.test(fails(run("LaserPower 60\nMultLaserPower 2"), "laserpower-range", 2).message));
  }
});

/* ================================================================== */
/* text                                                                */
/* ================================================================== */

var TEXTHEAD = "TextLaserPower 55\nTextScanSpeed 1000\n";     /* 2 lines */

group("command: WriteText", {
  "text becomes strokes: path events marked as text": function () {
    var r = clean(run(TEXTHEAD + 'WriteText "L"'));
    assert.strictEqual(paths(r).length, 1);
    var e = paths(r)[0];
    assert.strictEqual(e.text, true); assert.strictEqual(e.power, 55); assert.strictEqual(e.powerMw, 27.5); assert.strictEqual(e.speed, 1000);
    assert.deepStrictEqual(e.points, [[0, 5, 0], [0, 0, 0], [5 * 4 / 6, 0, 0]]);
    assert.strictEqual(r.stats.textPaths, 1);
  },
  "it uses the text settings, not LaserPower, ScanSpeed or PowerScaling": function () {
    var r = clean(run(HEAD + "PowerScaling 2\n" + TEXTHEAD + 'WriteText "L"'));
    assert.strictEqual(paths(r)[0].power, 55); assert.strictEqual(paths(r)[0].speed, 1000);
  },
  "the offsets are not added": function () {
    var r = clean(run(TEXTHEAD + 'AddXOffset 50\nAddYOffset 50\nZOffset 3\nWriteText "L"'));
    assert.deepStrictEqual(paths(r)[0].points[1], [0, 0, 0]);
  },
  "values are inserted like in MessageOut": function () {
    var r = clean(run(TEXTHEAD + 'var $LP = 5\nvar $counter = 2\nWriteText "%d#%d" # ($LP, $counter)'));
    assert.strictEqual(r.log[0].text, "WriteText: 5#2");
    assert.strictEqual(paths(r).length, 1 + 4 + 1);     /* strokes of 5, # and 2 */
  },
  "capitals, digits and signs have glyphs; small letters are small capitals": function () {
    var all = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,:;!?-+=_/|#%*()[]<>'";
    var r = clean(run(TEXTHEAD + 'WriteText "' + all + '"'));
    assert.strictEqual(prob(r, "font-character"), undefined);
    assert.ok(paths(r).length > 70);
    var big = paths(clean(run(TEXTHEAD + 'WriteText "H"')))[0].points, small = paths(clean(run(TEXTHEAD + 'WriteText "h"')))[0].points;
    assert.strictEqual(big[1][1], 5); assert.strictEqual(small[1][1], 3.75);
  },
  "a character without a glyph is drawn as a box, with a note": function () {
    var r = clean(run(TEXTHEAD + 'WriteText "@"'));
    assert.strictEqual(paths(r).length, 1); assert.strictEqual(paths(r)[0].points.length, 5);
    assert.strictEqual(prob(r, "font-character").level, "note");
  },
  "it is labelled as an approximation": function () {
    var p = prob(clean(run(TEXTHEAD + 'WriteText "A"')), "text-approximation");
    assert.strictEqual(p.level, "note"); assert.ok(/approximation/i.test(p.hint)); assert.ok(/not public/.test(p.hint));
  },
  "LineNumber is not applied to text, and a note says so": function () {
    var r = clean(run(TEXTHEAD + 'Linenumber 2\nLineDistance 100\nWriteText "L"\nLinenumber 1'));
    assert.strictEqual(paths(r).length, 1); assert.strictEqual(prob(r, "linenumber-text").level, "note");
  },
  "the helper GWL.font.strokes gives the same shapes": function () {
    assert.deepStrictEqual(GWL.font.strokes("L", 6), [[[0, 6], [0, 0], [4, 0]]]);
    assert.strictEqual(GWL.font.strokes("A\nB", 6, -12).length, 2 + 2);
    assert.strictEqual(GWL.font.width("LL", 6), 4 + 1.5 + 4);
  }
});

group("command: TextPositionX / TextPositionY / TextPositionZ", {
  "the first letter starts at the text position": function () {
    var r = clean(run(TEXTHEAD + 'TextPositionX 47\nTextPositionY 35\nTextPositionZ 2\nWriteText "L"'));
    assert.deepStrictEqual(paths(r)[0].points[1], [47, 35, 2]);
  },
  "z counts from the interface like a point, without ZOffset": function () {
    var r = clean(run(TEXTHEAD + 'ZOffset 20\nFindInterfaceAt 20.3\nTextPositionZ 20\nWriteText "L"'));
    near(paths(r)[0].points[0][2], -0.3, 1e-12);
  },
  "letters advance along x": function () {
    var r = clean(run(TEXTHEAD + 'TextFontSize 6\nWriteText "LL"'));
    assert.strictEqual(paths(r)[1].points[1][0], 5.5);
  }
});

group("command: TextFontSize", {
  "is the height of capitals in µm; the default is 5": function () {
    assert.strictEqual(GWL.defaults().TextFontSize, 5);
    var r = clean(run(TEXTHEAD + 'TextFontSize 6\nWriteText "H"\nTextFontSize 18\nWriteText "H"'));
    assert.strictEqual(paths(r)[0].points[1][1], 6); assert.strictEqual(paths(r)[3].points[1][1], 18);
  },
  "zero is an error": function () { fails(run("TextFontSize 0"), "value-range", 1); }
});

group("command: TextLaserPower / TextScanSpeed", {
  "independent of LaserPower and ScanSpeed": function () {
    var r = clean(run(HEAD + 'TextLaserPower 20\nTextScanSpeed 5000\nWriteText "I"\n0 0 0\n1 0 0\nWrite'));
    assert.strictEqual(paths(r)[0].power, 20); assert.strictEqual(paths(r)[0].speed, 5000);
    assert.strictEqual(paths(r)[3].power, 40); assert.strictEqual(paths(r)[3].speed, 10000);
  },
  "unset, the simulator's values are used and a note explains that text has its own settings": function () {
    var p = prob(clean(run(HEAD + 'WriteText "I"')), "text-own-settings");
    assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 5);
    assert.ok(/TextLaserPower 40/.test(p.message) && /TextScanSpeed 10000/.test(p.message)); assert.ok(/PowerScaling of 1\.0/.test(p.hint));
    p = prob(clean(run(HEAD + 'TextLaserPower 30\nWriteText "I"')), "text-own-settings");
    assert.ok(!/TextLaserPower/.test(p.message) && /TextScanSpeed 10000/.test(p.message));
    assert.strictEqual(prob(clean(run(HEAD + 'TextLaserPower 30\nTextScanSpeed 100\nWriteText "I"')), "text-own-settings"), undefined);
  },
  "TextLaserPower above 100 is an error": function () { fails(run("TextLaserPower 150"), "laserpower-range", 1); }
});

group("command: LineSpacingY", {
  "a line break shifts by LineSpacingY; the last line sits at the text position": function () {
    var r = clean(run(TEXTHEAD + 'TextFontSize 6\nLineSpacingY -12\nTextPositionX 47\nTextPositionY 35\nWriteText "L\\nL"'));
    assert.deepStrictEqual(paths(r)[0].points[1], [47, 47, 0]);      /* first line, 12 above */
    assert.deepStrictEqual(paths(r)[1].points[1], [47, 35, 0]);      /* last line at the position */
  },
  "a text that ends with a line break stands one spacing above": function () {
    var r = clean(run(TEXTHEAD + 'TextFontSize 6\nLineSpacingY -12\nTextPositionY 35\nWriteText "L\\n"'));
    assert.strictEqual(paths(r)[0].points[1][1], 47);
  },
  "a positive value puts the next line above": function () {
    var r = clean(run(TEXTHEAD + 'LineSpacingY 10\nWriteText "L\\nL"'));
    assert.strictEqual(paths(r)[0].points[1][1], -10); assert.strictEqual(paths(r)[1].points[1][1], 0);
  }
});

/* ================================================================== */
/* messages and flow of the job                                        */
/* ================================================================== */

group("command: MessageOut", {
  "appends the text to the log and makes a message event": function () {
    var r = clean(run('LaserPower 10\nMessageOut "Pedestal printed" %Displays a message'));
    assert.deepStrictEqual(r.log, [{ line: 2, text: "Pedestal printed", kind: "message", file: null }]);
    var e = of(r, "message")[0]; assert.strictEqual(e.text, "Pedestal printed"); assert.strictEqual(e.line, 2);
  },
  "text without quotation marks is accepted with a warning": function () {
    var r = clean(run("MessageOut ***Separator***"));
    assert.strictEqual(r.log[0].text, "***Separator***"); assert.strictEqual(prob(r, "text-quotes").level, "warning");
  },
  "it needs a text": function () { fails(run("MessageOut"), "missing-value", 1); }
});

group("command: ShowVar", {
  "shows name and value in the log": function () {
    var r = clean(run("var $centerX = 0\nvar $h = 2.5\nShowVar $centerX\nshowvar $h"));
    assert.deepStrictEqual(r.log.map(function (l) { return l.text; }), ["$centerX = 0", "$h = 2.5"]);
    assert.strictEqual(r.log[0].kind, "var");
  },
  "an undefined variable is an error": function () { fails(run("ShowVar $nope"), "undefined-variable", 1); }
});

group("command: Wait", {
  "waits the given seconds: a wait event": function () {
    var r = clean(run("Wait 20\nwait 0.01"));
    assert.deepStrictEqual(of(r, "wait").map(function (e) { return e.seconds; }), [20, 0.01]);
  },
  "a negative time is an error": function () { fails(run("Wait -1"), "value-range", 1); },
  "a value that looks like milliseconds gets a note": function () {
    var p = prob(clean(run("Wait 500")), "wait-unit"); assert.strictEqual(p.level, "note"); assert.ok(/8\.3 minutes/.test(p.message));
    assert.strictEqual(prob(clean(run("Wait 20")), "wait-unit"), undefined);
  }
});

group("command: Pause", {
  "is noted and the run goes on": function () {
    var r = clean(run("Pause %Waits for user input\nLaserPower 10"));
    var e = of(r, "wait")[0]; assert.strictEqual(e.pause, true); assert.strictEqual(e.seconds, 0);
    assert.ok(/Continue or Abort/.test(r.log[0].text)); assert.strictEqual(r.settings.LaserPower, 10);
  }
});

group("command: NewStructure", {
  "counts structures and changes no geometry": function () {
    var r = clean(run(HEAD + "NewStructure\n0 0 0\n1 0 0\nWrite\nNewStructure\n0 0 0\n1 0 0\nWrite"));
    assert.strictEqual(r.settings.Structures, 2);
    assert.deepStrictEqual(paths(r)[0].points, paths(r)[1].points);
  }
});

group("command: PiezoGotoX / PiezoGotoY / PiezoGotoZ", {
  "the position is stored": function () {
    var r = clean(run("PiezoGotoX 150\nPiezoGotoY 100\nPiezoGotoZ 20"));
    assert.strictEqual(r.settings.PiezoX, 150); assert.strictEqual(r.settings.PiezoY, 100); assert.strictEqual(r.settings.PiezoZ, 20);
  },
  "in GalvoScanMode it shifts where the field lies, said in a note": function () {
    var r = clean(run(HEAD + "0 0 0\n1 0 0\nWrite\nPiezoGotoX 100\nPiezoGotoY 50\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[1].points, [[0, 0, 0], [1, 0, 0]], "points stay relative to the optical axis");
    assert.deepStrictEqual(paths(r)[1].stage, [100, 50], "the origin of the field moved with the piezo");
    assert.deepStrictEqual(paths(r)[0].stage, [0, 0]);
    assert.strictEqual(prob(r, "piezogoto-shift").level, "note");
    r = clean(run(HEAD + "MoveStageX 1000\nPiezoGotoX 100\nPiezoScanMode\nScanSpeed 200\n10 10 0\n20 10 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].stage, [1000, 0], "in PiezoScanMode the points are the piezo coordinates themselves");
  },
  "offsets do not change the piezo position": function () {
    assert.strictEqual(clean(run("XOffset 30\nPiezoGotoX 150")).settings.PiezoX, 150);
  },
  "outside 0 to 300 gives a warning": function () {
    assert.strictEqual(prob(clean(run("PiezoGotoX 301")), "piezo-range").level, "warning");
    assert.strictEqual(prob(clean(run("PiezoGotoZ -1")), "piezo-range").level, "warning");
    assert.strictEqual(prob(clean(run("PiezoGotoX 300\nPiezoGotoY 0")), "piezo-range"), undefined);
  }
});

group("commands: settings accepted and stored", {
  "a line that starts with a name every object has gets a sober hint": function () {
    ["__proto__", "constructor", "constructor 1", "hasOwnProperty", "toString", "valueOf", "__defineGetter__"].forEach(function (word) {
      var r = run(word + "\n"), p = prob(r, "unknown-command");
      assert.ok(p, word + ": no unknown-command problem");
      assert.ok(!/object Object|native code|function /.test(p.message + " " + p.hint), word + ": " + p.hint);
    });
    assert.ok(/Did you mean end\?/.test(prob(run("endif\n"), "unknown-command").hint), "the words of other languages still get their hint");
  },
  "PiezoSettlingTime, GalvoAcceleration and StageVelocity": function () {
    var r = clean(run("PiezoSettlingTime 10\nGalvoAcceleration 1\nStageVelocity 200"));
    assert.strictEqual(r.settings.PiezoSettlingTime, 10); assert.strictEqual(r.settings.GalvoAcceleration, 1); assert.strictEqual(r.settings.StageVelocity, 200);
    assert.deepStrictEqual(of(r, "setting").map(function (e) { return e.name; }), ["PiezoSettlingTime", "GalvoAcceleration", "StageVelocity"]);
  },
  "they do not change the geometry": function () {
    var a = paths(clean(run(HEAD + "0 0 0\n1 0 0\nWrite")))[0].points, b = paths(clean(run(HEAD + "PiezoSettlingTime 10\nGalvoAcceleration 1\nStageVelocity 200\n0 0 0\n1 0 0\nWrite")))[0].points;
    assert.deepStrictEqual(a, b);
  }
});

group("commands: accepted without effect", {
  "each writes one log line and nothing else": function () {
    var list = ["TimeStampOn", "TimeStampOff", "DebugModeOn", "DebugModeOff", 'SaveMessages "MyLogfile"', 'CapturePhoto "LaserPower.tiff"', "ShowParameter", "ZDrivePosition",
      "TiltCorrectionOff", "InterfaceAccuracyHigh", "Recalibrate", "ConnectPointsOn", "ConnectPointsOff", "PerfectShapeOff", "ResetInterface"];
    var r = clean(run(list.join("\n")));
    assert.strictEqual(r.events.length, 0); assert.strictEqual(r.log.length, list.length); assert.strictEqual(r.problems.length, 0);
    r.log.forEach(function (l, i) { assert.strictEqual(l.line, i + 1); assert.ok(l.text.indexOf(list[i].split(" ")[0]) === 0); assert.strictEqual(l.kind, "info"); });
  },
  "file names may be formatted": function () {
    var r = clean(run('var $LP = 40\nCapturePhoto "LaserPower%d.tiff" # $LP\nSaveMessages "MyLogfile Block%d" #($LP)'));
    assert.ok(/LaserPower40\.tiff/.test(r.log[0].text)); assert.ok(/Block40/.test(r.log[1].text));
  },
  "the picture is the same with and without them": function () {
    var a = clean(run(HEAD + "0 0 0\n1 0 0\nWrite")), b = clean(run(HEAD + "ConnectPointsOn\nPerfectShapeOff\nTiltCorrectionOff\nResetInterface\n0 0 0\n1 0 0\nWrite\nRecalibrate"));
    assert.deepStrictEqual(paths(a)[0].points, paths(b)[0].points); assert.strictEqual(paths(a)[0].power, paths(b)[0].power);
  }
});

/* ================================================================== */
/* not simulated                                                       */
/* ================================================================== */

group("not simulated: accepted with a note or a warning", {
  "every command of do_not_implement_yet is recognized and does not stop the run": function () {
    var names = ["repeat 3", "PolyLineMode 0", "MeanderOn", "MeanderOff", "LineStartMode 1", "PointDistance 100", "UpdateRate 300", "PerfectShape 1", "PerfectShapeQuality",
      "PerfectShapeIntermediate", "PerfectShapeFast", "psPowerSlope 1", "psLoadPowerProfiles", "psPowerProfile 1", "DefocusFactor 1.1", "InterfacePosition 0", "AddDefocus 1", "MultDefocus 1",
      "TiltCorrectionOn", "MeasureTilt 5", "ManualTiltX 0", "ManualTiltY 0", "InterfaceMin 1", "InterfaceMax 1", "InterfaceAccuracyDefault", "InterfaceAccuracyLow",
      "AddScanSpeed 1", "AddLaserPower 1", "AddExposureTime 1", "AddPowerScaling 1", "AddLineNumber 1", "AddLineDistance 1", "AddUpdateRate 1", "AddPointDistance 1",
      "MultScanSpeed 1", "MultExposureTime 1", "MultPowerScaling 1", "MultLineNumber 1", "MultLineDistance 1", "MultUpdateRate 1", "MultPointDistance 1", "MultXOffset 1", "MultYOffset 1", "MultZOffset 1",
      "GotoX 1", "GotoY 1", "PiezoXOffset 1", "PiezoYOffset 1", "PiezoZOffset 1", "GalvoZOffset 1",
      "StageScanMode", "LogMode", "DwellTime 1", "SettlingTime 1", "GalvoSettlingTime 1", "AccelerationTime 1", "DecelerationTime 1", "Acceleration 1", "Deceleration 1",
      "SamplePosition 4", "ChooseObjective 1", "ManualControl", "ReloadIni", "StartServerMode", "StopServerMode", "TextPointDistance 50", "LineSpacingX 1", "LineSpacingZ 1", "PowerValues"];
    names.forEach(function (line) {
      var r = run(line + '\nMessageOut "after"');
      assert.strictEqual(r.ok, true, line);
      assert.strictEqual(r.problems.length >= 1, true, line + " gives a problem entry");
      assert.ok(r.problems[0].level === "note" || r.problems[0].level === "warning", line);
      assert.strictEqual(r.problems[0].line, 1);
      assert.strictEqual(r.log[r.log.length - 1].text, "after", line + " does not stop the run");
    });
  },
  "every command name of the research is either in the reference or in the unsupported list": function () {
    var known = {};
    GWL.reference.forEach(function (e) { known[e.name.toLowerCase()] = 1; });
    GWL.unsupported.forEach(function (e) { known[e.name.toLowerCase()] = 1; });
    var missing = DATA.commands.map(function (c) { return c.name; }).filter(function (n) { return n !== "x y z [power]" && !known[n.toLowerCase()]; });
    assert.deepStrictEqual(missing, []);
  },
  "repeat runs the next line once and says to use a for loop": function () {
    var r = run('repeat 3\nMessageOut "hi"');
    assert.strictEqual(r.log.filter(function (l) { return l.text === "hi"; }).length, 1);
    var p = prob(r, "not-simulated"); assert.strictEqual(p.level, "warning"); assert.ok(/for loop/.test(p.message + p.hint));
  },
  "commands that would change the print give a warning, housekeeping a note": function () {
    assert.strictEqual(run("AddLaserPower 5").problems[0].level, "warning");
    assert.strictEqual(run("DefocusFactor 1.2").problems[0].level, "warning");
    assert.strictEqual(run("MeanderOn").problems[0].level, "note");
    assert.strictEqual(run("LaserPower 40\nAddLaserPower 5").settings.LaserPower, 40, "the setting is left alone");
  },
  "a value that changes nothing needs no message": function () {
    ["DefocusFactor 1", "GalvoZOffset 0", "PiezoXOffset 0"].forEach(function (l) { assert.strictEqual(clean(run(l)).problems.length, 0, l); });
    assert.strictEqual(run("GotoX 0").problems.length, 1);
    assert.strictEqual(clean(run("ShowParameter\nShowParameter")).problems.length, 0);
  },
  "PolyLineMode 2 is silent, 0 and 1 are drawn like 2 with a warning": function () {
    assert.strictEqual(clean(run("PolylineMode 2")).problems.length, 0);
    var r = clean(run(HEAD + "PolyLineMode 0\nLineNumber 3\nLineDistance 1000\n0 0 0\n1 0 0\nWrite"));
    assert.strictEqual(prob(r, "polylinemode").level, "warning"); assert.strictEqual(paths(r)[1].points[0][1], 0);
  },
  "the old terminator -999 -999 -999 is read as Write, with a note": function () {
    var r = clean(run(HEAD + "-5.5\t-5.1\t0\n5.5\t-5.1\t0\n-999\t-999\t-999"));
    assert.strictEqual(paths(r).length, 1); assert.strictEqual(prob(r, "old-terminator").level, "note");
  },
  "GWL.unsupported has a reason for every entry": function () {
    assert.ok(GWL.unsupported.length >= 70);
    GWL.unsupported.forEach(function (u) { assert.ok(u.name && typeof u.reason === "string" && u.reason.length > 20, u.name); assert.ok(u.kind === "command" || u.kind === "behaviour"); });
    assert.ok(GWL.unsupported.some(function (u) { return u.name === "repeat" && /for loop/.test(u.reason); }));
  }
});

/* ================================================================== */
/* beginner errors                                                     */
/* ================================================================== */

group("errors a beginner makes", {
  "an unknown command suggests the nearest known name": function () {
    [["LaserPowr 40", "LaserPower"], ["Wirte", "Write"], ["ScanSped 100", "ScanSpeed"], ["FindInterface 0.5", "FindInterfaceAt"], ["MovestageZ 5", "MoveStageX"],
     ["endif", "end"], ["endfor", "end"], ["elseif $a == 1", "elif"], ["print \"x\"", "MessageOut"], ["Writetxt \"A\"", "WriteText"], ["XOfset 5", "XOffset"], ["Pulsemode", "PulsedMode"]
    ].forEach(function (c) {
      var p = fails(run(c[0]), "unknown-command", 1);
      assert.ok(p.hint.indexOf(c[1]) >= 0, c[0] + " -> " + p.hint);
      assert.ok(p.message.indexOf(c[0].split(" ")[0]) >= 0);
    });
  },
  "comments of other languages are explained": function () {
    assert.ok(/%/.test(fails(run("// a remark"), "bad-comment", 1).hint));
    assert.ok(/%/.test(fails(run("# a remark"), "bad-comment", 1).hint));
  },
  "the place holder ... of an example is explained": function () {
    fails(run("0 0 0\n...\nWrite"), "ellipsis", 2);
  },
  "a command and a point on one line": function () {
    assert.ok(/next line/.test(fails(run("0 0 0 Write"), "two-statements", 1).hint));
  },
  "a command with '=' or with a missing or second value": function () {
    assert.ok(/LaserPower 40/.test(fails(run("LaserPower = 40"), "command-equals", 1).hint));
    assert.ok(/LaserPower 40/.test(fails(run("LaserPower"), "missing-value", 1).hint));
    fails(run("LaserPower 40 50"), "extra-value", 1);
    fails(run("XOffset 1,5"), "decimal-comma", 1);
  },
  "a typographic minus sign from a document is read as a minus, with one warning for the file": function () {
    /* changed on purpose: three errors, one of them the bare word "syntax" for a point line, become one
       warning that names the first line and counts the others; the job runs */
    var r = clean(run(HEAD + "var $a = \u22123\n\u22121 0 0\n1 \u22122 0\nWrite\nXOffset \u20135\nMessageOut \"a \u2212 b\""));
    assert.deepStrictEqual(paths(r)[0].points, [[-1, 0, 0], [1, -2, 0]]); assert.strictEqual(r.variables.a, -3); assert.strictEqual(r.settings.XOffset, -5);
    var w = r.problems.filter(function (q) { return q.code === "bad-minus"; });
    assert.strictEqual(w.length, 1, "one warning, not one per line"); assert.strictEqual(w[0].level, "warning"); assert.strictEqual(w[0].line, 5);
    assert.ok(/line 5/.test(w[0].message) && /3 more lines/.test(w[0].message), w[0].message);
    assert.ok(/plain -/.test(w[0].hint) && /not known/.test(w[0].hint), w[0].hint);
    assert.strictEqual(r.log[r.log.length - 1].text, "a \u2212 b", "inside quoted text the sign is left alone");
    assert.strictEqual(prob(clean(run('MessageOut "a \u2212 b"')), "bad-minus"), undefined);
    assert.strictEqual(clean(run("\u22125 0 0\n0 \u22125 0\nWrite")).problems.filter(function (q) { return q.code === "bad-minus"; }).length, 1);
    assert.ok(/on 1 more line;/.test(prob(run("\u22125 0 0\n0 \u22125 0\nWrite"), "bad-minus").message));
    assert.ok(!/more/.test(prob(run("XOffset \u22125"), "bad-minus").message));
  },
  "a comma that joins two things is told from a decimal comma": function () {
    var p = fails(run("var $a = 1, $b = 2"), "comma-separator", 1);
    assert.ok(/one variable/i.test(p.message + p.hint) && /line of its own/.test(p.hint), p.hint); assert.ok(!/decimal/.test(p.message + p.hint));
    p = fails(run('var $a = 1\nvar $b = 2\nMessageOut "x %d %d" # $a, $b'), "comma-separator", 3);
    assert.ok(/# \(\$a, \$b\)/.test(p.hint), p.hint);
    fails(run("LaserPower 40, 50"), "comma-separator", 1);
    /* the real decimal comma keeps its text */
    assert.ok(/decimal mark/.test(fails(run("XOffset 1,5"), "decimal-comma", 1).hint));
    assert.ok(/decimal mark/.test(fails(run("var $a = 0,5"), "decimal-comma", 1).hint));
    assert.ok(/decimal mark/.test(fails(run("0,5 0 0"), "decimal-comma", 1).hint));
    /* commas inside a function call and inside the brackets of MessageOut are fine */
    assert.strictEqual(clean(run("var $a = mod(7, 2)\nXOffset mod(7,2)")).variables.a, 1);
    assert.strictEqual(clean(run('MessageOut "%d %d" # (1, 2)')).log[0].text, "1 2");
  },
  "a semicolon at the end of a point line, and a unit after a value": function () {
    var p = fails(run("0 0 0;"), "semicolon", 1);
    assert.ok(/without a semicolon/.test(p.message) && !/separated by spaces/.test(p.message), p.message);
    assert.ok(/separated by spaces/.test(fails(run("0;0;0"), "point-separator", 1).message), "the other text stays for values joined by ;");
    p = fails(run("ScanSpeed 10000 um/s"), "bad-number", 1);
    assert.ok(/unit/.test(p.message) && /'um'/.test(p.message) && /only the number/.test(p.hint), p.message + " " + p.hint);
    fails(run("ScanSpeed 100 mm"), "bad-number", 1);
    fails(run("LaserPower 40 50"), "extra-value", 1);
  },
  "a block squeezed onto one line gets one error with the way out, not two": function () {
    var r = run('var $a = 1\nif $a == 1 MessageOut "x" end\nLaserPower 30'), errs = r.problems.filter(function (q) { return q.level === "error"; });
    assert.deepStrictEqual(errs.map(function (q) { return q.code + "@" + q.line; }), ["two-statements@2"], "no second error about a missing end");
    assert.ok(/MessageOut/.test(errs[0].message) && /next line/.test(errs[0].hint) && /end of the block on a line of its own/.test(errs[0].hint), errs[0].hint);
    errs = run("var $i = 0\nfor $i = 1 to 3 Write end").problems.filter(function (q) { return q.level === "error"; });
    assert.deepStrictEqual(errs.map(function (q) { return q.code; }), ["two-statements"]);
    errs = run("var $i = 0\nwhile $i < 3 set $i = $i + 1 end").problems.filter(function (q) { return q.level === "error"; });
    assert.deepStrictEqual(errs.map(function (q) { return q.code; }), ["two-statements"]);
    /* a broken opener WITHOUT its own end still opens its block: the end that follows is not a second error */
    errs = run("var $a = 1\nif $a = 1\nLaserPower 3\nend").problems.filter(function (q) { return q.level === "error"; });
    assert.deepStrictEqual(errs.map(function (q) { return q.code; }), ["single-equals"]);
    /* a variable that is called $end is not the keyword */
    assert.strictEqual(paths(clean(run(HEAD + "var $end = 3\nvar $i = 0\nfor $i = 1 to $end\n0 0 0\n1 0 0\nWrite\nend"))).length, 3);
  },
  "a % that was meant as an operator gets a note about mod()": function () {
    var r = clean(run("var $a = 7 % 2")), p = prob(r, "percent-comment");
    assert.strictEqual(r.variables.a, 7); assert.strictEqual(p.level, "note"); assert.strictEqual(p.line, 1);
    assert.ok(/remark/.test(p.message) && /mod\(7, 2\)/.test(p.hint), p.hint);
    r = run("var $b = 1\nif $b % 2 == 0\nend");
    assert.ok(/mod\(\$b, 2\)/.test(prob(r, "percent-comment").hint)); assert.strictEqual(prob(r, "percent-comment").line, 2);
    fails(r, "number-as-condition", 2);
    /* ordinary remarks stay silent */
    ["var $c = 3 % three layers", "var $c = 3 % 5 layers", "LaserPower 40 % 45", "var $c = 3 %", "0 0 0 % 1", "var $n = 10   % 10 lines", "var $c = 3 %2nd try"].forEach(function (l) {
      assert.strictEqual(prob(run(l), "percent-comment"), undefined, l);
    });
  },
  "all the errors of a file are listed at once, and the run stops at the first one it reaches": function () {
    var r = run(HEAD + "0 0 0\n1 0 0\nWrite\nLaserPowr 10\n0 0 0\n1 0 0\nWrite\nScanSped 5");
    assert.deepStrictEqual(r.problems.filter(function (p) { return p.level === "error"; }).map(function (p) { return p.line; }), [8, 12]);
    assert.strictEqual(paths(r).length, 1, "the line before the error was written");
    assert.deepStrictEqual(r.stoppedAt, { line: 8, file: null, mainLine: 8, code: "unknown-command" });   /* changed on purpose, as above */
    assert.strictEqual(prob(r, "points-without-write"), undefined);
  },
  "an error in a branch that never runs still makes the result not ok": function () {
    var r = run("var $a = 1\nif $a == 2\nLaserPowr 10\nend\nLaserPower 30");
    assert.strictEqual(r.ok, false); assert.strictEqual(r.settings.LaserPower, 30); assert.strictEqual(r.stoppedAt, null);
  },
  "every problem has level, line, file, message and hint": function () {
    var r = run("LaserPowr 1\n0 0\nfor\nend\ninclude x.gwl\n$a 0 0\n0 0 0 0 0\nvar\nset\nif\nend\nWriteText\nLaserPower 500", { files: {} });
    assert.ok(r.problems.length >= 8);
    r.problems.forEach(function (p) {
      assert.ok(p.level === "error" || p.level === "warning" || p.level === "note");
      assert.ok(typeof p.line === "number" && p.line >= 1, JSON.stringify(p));
      assert.ok(p.file === null || typeof p.file === "string");
      assert.ok(typeof p.message === "string" && p.message.length > 8); assert.strictEqual(typeof p.hint, "string"); assert.strictEqual(typeof p.code, "string");
    });
  },
  "units: an out-of-range stage move is noticed": function () {
    assert.strictEqual(prob(clean(run("MoveStageX 60000")), "stage-range").level, "warning");
  }
});

/* ================================================================== */
/* robustness, limits, speed                                           */
/* ================================================================== */

group("never throws", {
  "odd sources and options": function () {
    [undefined, null, 42, {}, [], "", "\n\n\n", "%", "\u0000", "$", "$$ $", "\"", "for", "if", "end end end", "0 0", "- - -", ". . .", "1e 2 3", "var $a = ((((", "var $a = )", "WriteText \"%",
      "MessageOut \"%d\" # (", "MessageOut \"%d\" # ()", "include", "include \\", "for $i = to", "for $i = 1 to to to", "while", "ShowVar", "LaserPower (", "LaserPower ,", "a".repeat(5000), "(".repeat(3000)
    ].forEach(function (src) {
      var r = GWL.run(src);
      assert.strictEqual(typeof r.ok, "boolean"); assert.ok(Array.isArray(r.events) && Array.isArray(r.problems) && Array.isArray(r.log));
    });
    [null, 5, "x", { files: 5 }, { files: { "a.gwl": 7 } }, { machine: null, limits: null }, { machine: { referencePowerMw: "x", configuration: 5 }, limits: { maxEvents: -1, maxSteps: "a" } }, { settings: 7 }].forEach(function (o) {
      var r = GWL.run("include a.gwl\n0 0 0\n1 0 0\nWrite", o);
      assert.strictEqual(typeof r.ok, "boolean");
    });
  },
  "random text built from GWL words": function () {
    var words = ["for", "$i", "=", "0", "to", "3", "step", "end", "if", "elif", "else", "while", "break", "continue", "var", "local", "set", "Write", "LaserPower", "ScanSpeed", "include", "a.gwl",
      "1.5", "-2", "(", ")", "+", "-", "*", "/", "==", "<", "and", "or", "not", "sin", "pow", ",", "\"txt\"", "#", "%", "WriteText", "MessageOut", "XOffset", "LineNumber", "PulsedMode", "\n", "\n", "\n", " ", "$x", "1e3", "..."];
    var seed = 12345, i, j, src, r, n = 0;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (i = 0; i < 1500; i++) {
      src = "";
      for (j = 0; j < 40; j++) src += words[Math.floor(rnd() * words.length)] + (rnd() < 0.7 ? " " : "");
      r = GWL.run(src, { files: { "a.gwl": "0 0 0\n1 1 1\nWrite" }, limits: { maxSteps: 20000, maxLoopPasses: 200 } });
      assert.strictEqual(typeof r.ok, "boolean");
      GWL.tokenize(src);
      n++;
    }
    assert.strictEqual(n, 1500);
  },
  "random bytes": function () {
    var seed = 99, i, j, src;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (i = 0; i < 500; i++) {
      src = "";
      for (j = 0; j < 80; j++) src += String.fromCharCode(Math.floor(rnd() * 300));
      assert.strictEqual(typeof GWL.run(src).ok, "boolean");
      assert.ok(Array.isArray(GWL.tokenize(src)));
    }
  }
});

group("limits: a page must never hang", {
  /* The four tests that follow were changed on purpose: a limit of the simulator
     is a warning that blames the page, not an error that blames the job. They used to ask for the errors
     "too-many-steps" and "too-many-events" with ok === false. */
  "a for loop that is far too long stops at the step limit, with a warning that blames the page": function () {
    var t = Date.now(), r = run("var $i = 0\nvar $n = 0\nfor $i = 0 to 1e12\nset $n = $n + 1\nend");
    t = Date.now() - t;
    var p = limited(r, "step-limit"); assert.ok(/line 3/.test(p.message), p.message);
    assert.ok(/10 000 000 steps/.test(p.message), "the default limit is ten million steps: " + p.message);
    assert.ok(/^The simulator stops here, in the loop that starts on line 3:/.test(p.message), p.message);
    assert.ok(t < 5000, "took " + t + " ms");
    remark = "(a runaway loop ends at the limit of 10 million steps in " + t + " ms)";
  },
  "the step limit can be set": function () {
    var r = run("var $i = 0\nfor $i = 0 to 1000\nLaserPower 1\nend", { limits: { maxSteps: 100 } });
    assert.ok(/100 steps/.test(limited(r, "step-limit").message)); assert.strictEqual(r.stats.steps, 101);
    assert.strictEqual(prob(clean(run("var $i = 0\nfor $i = 0 to 10\nLaserPower 1\nend", { limits: { maxSteps: 100 } })), "step-limit"), undefined);
    assert.strictEqual(GWL.run("LaserPower 1").stoppedAt, null);
  },
  "too many events stop the run: what was written is kept, and the result is still ok": function () {
    var r = run(HEAD + "var $i = 0\nfor $i = 1 to 100\n0 0 0\n1 0 0\nWrite\nend", { limits: { maxEvents: 50 } });
    var p = limited(r, "event-limit"); assert.strictEqual(r.events.length, 50); assert.strictEqual(p.line, 9);
    assert.strictEqual(paths(r).length, 46, "the paths before the limit are in the result");
    assert.deepStrictEqual(r.stoppedAt, { line: 9, file: null, mainLine: 9, code: "event-limit" });
    assert.strictEqual(prob(r, "points-without-write"), undefined, "no second message about the points that were on their way");
  },
  "an empty endless loop also stops": function () {
    var r = run("var $i = 0\nfor $i = 0 to 1 step 1e-12\nend\nLaserPower 77");
    limited(r, "step-limit"); assert.notStrictEqual(r.settings.LaserPower, 77, "nothing after the stop is run");
  },
  "a loop that writes is stopped with its lines kept, and the stop inside an included file is found in the main script": function () {
    var r = run(HEAD + "var $i = 0\nfor $i = 1 to 1000000\n0 $i 0\n5 $i 0\nWrite\nend", { limits: { maxSteps: 4000 } });
    var p = limited(r, "step-limit");
    assert.ok(paths(r).length > 900 && paths(r).length < 1100, paths(r).length + " paths"); assert.strictEqual(r.stats.paths, paths(r).length);
    assert.ok(/at line \d in the loop that starts on line 6/.test(p.message) && /4 000 steps/.test(p.message) && /check its range and its step/.test(p.hint), p.message + " " + p.hint);
    assert.ok(/^The simulator stops here, at line 3: it runs 2 steps/.test(limited(run("LaserPower 1\nLaserPower 2\nLaserPower 3", { limits: { maxSteps: 2 } }), "step-limit").message), "outside a loop");
    r = run("LaserPower 30\ninclude part.gwl", { files: { "part.gwl": "var $i = 0\nfor $i = 0 to 1e9\nLaserPower 1\nend" }, limits: { maxSteps: 500 } });
    p = limited(r, "step-limit");
    assert.strictEqual(r.stoppedAt.file, "part.gwl"); assert.strictEqual(r.stoppedAt.mainLine, 2); assert.strictEqual(p.mainLine, 2);
  },
  "a runaway loop of very long lines ends long before ten million steps: the characters of the lines run are counted too": function () {
    /* measured before this budget: ten million passes of this line took 6 s in node, and a page stood still that long */
    var long = [], k, r, p, cond = [];
    for (k = 0; k < 12; k++) long.push("sqrt(abs(sin($n + " + k + ") * cos($n / " + (k + 2) + ") + pow($n, 0.5)))");
    r = run("var $i = 0\nvar $n = 1\nfor $i = 0 to 1e12\nset $n = " + long.join(" + ") + "\nend"); p = limited(r, "step-limit");
    assert.ok(r.stats.steps < 2000000, r.stats.steps + " steps"); assert.strictEqual(p.line, 4);
    assert.ok(/the lines it has run add up to 600 000 000 characters/.test(p.message) && !/10 000 000 steps/.test(p.message), p.message);
    assert.ok(/a limit of this page/.test(p.hint) && /not a fault of the job/.test(p.hint), p.hint);
    assert.deepStrictEqual(r.stoppedAt, { line: 4, file: null, mainLine: 4, code: "step-limit" });
    /* the conditions of elif lines count for their if, and the condition of a while for every pass */
    for (k = 0; k < 8; k++) cond.push("mod($i + " + k + ", 7) == 9");
    r = run("var $i = 0\nfor $i = 1 to 10\nif $i < 0\nelif " + cond.join(" or ") + "\nend\nend", { limits: { maxWork: 600 } }); limited(r, "step-limit");
    assert.strictEqual(prob(clean(run("var $i = 0\nfor $i = 1 to 10\nif $i < 0\nelif $i < -1\nend\nend", { limits: { maxWork: 600 } })), "step-limit"), undefined);
    r = run("var $i = 0\nwhile $i < 1000 or " + cond.join(" or ") + "\nset $i = $i + 1\nend", { limits: { maxWork: 20000 } }); p = limited(r, "step-limit");
    assert.ok(r.variables.i < 200 && /20 000 characters/.test(p.message), r.variables.i + " passes");
    /* an ordinary runaway loop still ends at the step limit and says so; a long job of ordinary lines is not met by the budget */
    assert.ok(/10 000 000 steps/.test(limited(run("var $i = 0\nvar $n = 0\nfor $i = 0 to 1e12\nset $n = $n + sin($i) * cos($i)\nend"), "step-limit").message));
    r = clean(run(HEAD + "var $i = 0\nvar $x = 0\nvar $y = 0\nfor $i = 1 to 300000\nset $x = 20 * cos($i / 1000)\nset $y = 20 * sin($i / 1000)\n$x $y 0\nend\nWrite"));
    assert.strictEqual(r.stoppedAt, null); assert.strictEqual(r.stats.steps > 1200000, true); assert.strictEqual(paths(r)[0].points.length, 300000);
  },
  "a job of two million steps, which the old limit cut in the middle with an error, runs to its end": function () {
    /* 40 rings of 12 567 points each, worked out with sin and cos: 2.01 million steps */
    var r = clean(run(HEAD + "FindInterfaceAt 0\nvar $n = 0\nvar $a = 0\nvar $x = 0\nvar $y = 0\nfor $n = 1 to 40\nfor $a = 0 to 6.2832 step 0.0005\nset $x = 10 * cos($a)\nset $y = 10 * sin($a)\n$x $y 0\nend\nWrite\nAddZDrivePosition 0.5\nend"));
    assert.strictEqual(r.stoppedAt, null); assert.ok(r.stats.steps > 2000000, r.stats.steps + " steps");
    assert.strictEqual(paths(r).length, 40); assert.strictEqual(paths(r)[39].points.length, 12567); assert.strictEqual(paths(r)[39].points[0][2], 19.5);
    assert.strictEqual(r.problems.filter(function (q) { return q.level !== "note"; }).length, 0);
  },
  "the points of one run have a budget too, so that the higher step limit cannot fill the memory": function () {
    /* 2 000 000 point lines: exactly as many as the old step limit could let through, so no job that ran before is cut by it */
    var t = Date.now(), r = run(HEAD + "var $i = 0\nfor $i = 0 to 1e12\n$i 0 0\nend"), p = limited(r, "event-limit");
    t = Date.now() - t;
    assert.ok(/2 000 000 points/.test(p.message), p.message); assert.strictEqual(p.line, 7);
    assert.ok(/still waiting for their Write/.test(p.hint) && /since line 7/.test(p.hint), "a loop that never writes is told so: " + p.hint);
    assert.strictEqual(prob(r, "points-without-write"), undefined);
    assert.ok(t < 5000, "took " + t + " ms");
    r = run(HEAD + "var $i = 0\nfor $i = 1 to 100\n0 $i 0\n1 $i 0\n2 $i 0\nWrite\nend", { limits: { maxPoints: 10 } });
    p = limited(r, "event-limit");
    assert.strictEqual(paths(r).length, 3, "the lines before the limit are kept"); assert.ok(!/waiting for their Write/.test(p.hint));
    assert.strictEqual(prob(clean(run(HEAD + "0 0 0\n1 0 0\nWrite", { limits: { maxPoints: 2 } })), "event-limit"), undefined);
  },
  "a file whose blocks do not match: stoppedAt names the first error, not a warning that stands before it": function () {
    var r = run("XOffset \u22125\nvar $i = 0\nfor $i = 1 to 3\nLaserPower 3");
    assert.strictEqual(r.ok, false); assert.strictEqual(r.events.length, 0);
    assert.deepStrictEqual(r.stoppedAt, { line: 3, file: null, mainLine: 3, code: "missing-end" });
    assert.strictEqual(r.problems[0].code === "bad-minus" || r.problems[1].code === "bad-minus", true);
  },
  "an error while running also keeps what was written (as before), and is told apart from a limit by ok and stoppedAt.code": function () {
    var r = run(HEAD + "0 0 0\n1 0 0\nWrite\nvar $z = 0\nvar $a = 1 / $z\n0 0 0\n1 0 0\nWrite");
    assert.strictEqual(r.ok, false); assert.strictEqual(paths(r).length, 1);
    assert.deepStrictEqual(r.stoppedAt, { line: 9, file: null, mainLine: 9, code: "division-by-zero" });
  },
  "a huge LineNumber is refused": function () { fails(run("LineNumber 1000000"), "value-range", 1); },
  "a huge file that is not GWL at all is refused quickly and the list of problems is capped": function () {
    var lines = [], i, t;
    for (i = 0; i < 100000; i++) lines.push("G1 X" + i + " Y" + (i % 7) + " F1200 ; move " + i);
    t = Date.now(); var r = GWL.run(lines.join("\n")); t = Date.now() - t;
    assert.strictEqual(r.ok, false); assert.strictEqual(r.problems.length, 201); assert.strictEqual(r.problems[200].code, "more-problems");
    assert.ok(t < 1500, "took " + t + " ms");
    lines = [];
    for (i = 0; i < 20000; i++) lines.push("Cmd" + i + " 1");
    t = Date.now(); r = GWL.run(lines.join("\n")); t = Date.now() - t;
    assert.strictEqual(r.ok, false); assert.ok(t < 1500, "took " + t + " ms");
  },
  "the log is capped": function () {
    var r = clean(run('var $i = 0\nfor $i = 1 to 300\nTimeStampOn\nend', { limits: { maxLog: 100 } }));
    assert.strictEqual(r.log.length, 101);
  }
});

group("speed", {
  "100 000 path points in well under a second": function () {
    var lines = [HEAD], i, j, t, r, best = Infinity, k;
    for (i = 0; i < 1000; i++) {
      for (j = 0; j < 100; j++) lines.push((i * 0.1).toFixed(3) + " " + (j * 0.25).toFixed(3) + " " + (i % 7 * 0.3).toFixed(3));
      lines.push("Write");
    }
    var src = lines.join("\n");
    for (k = 0; k < 3; k++) { t = process.hrtime.bigint(); r = GWL.run(src); t = Number(process.hrtime.bigint() - t) / 1e6; if (t < best) best = t; }
    assert.strictEqual(r.ok, true); assert.strictEqual(r.stats.points, 100000); assert.strictEqual(paths(r).length, 1000);
    remark = "100 000 points parsed and run in " + best.toFixed(0) + " ms";
    assert.ok(best < 700, "took " + best.toFixed(0) + " ms");
  },
  "100 000 points made by a loop with sin and cos": function () {
    var src = HEAD + "var $i = 0\nvar $k = 0\nvar $x = 0\nvar $y = 0\nfor $i = 1 to 1000\nfor $k = 1 to 100\nset $x = 10 * cos($k * 0.0628)\nset $y = 10 * sin($k * 0.0628)\n$x $y $i\nend\nWrite\nend";
    var t = process.hrtime.bigint(), r = GWL.run(src);
    t = Number(process.hrtime.bigint() - t) / 1e6;
    assert.strictEqual(r.ok, true); assert.strictEqual(r.stats.points, 100000);
    remark += "; made by a loop in " + t.toFixed(0) + " ms";
    assert.ok(t < 700, "took " + t.toFixed(0) + " ms");
  },
  "tokenizing 50 000 lines": function () {
    var lines = [], i, t;
    for (i = 0; i < 50000; i++) lines.push(i % 3 ? "12.5 -3.25 0.5 40 % p" : "set $x = $r * cos($phi) + 1.5e-3");
    t = Date.now(); var toks = GWL.tokenize(lines.join("\n")); t = Date.now() - t;
    assert.strictEqual(toks.length, 50000); assert.ok(t < 700, "took " + t + " ms");
  }
});

/* ================================================================== */
/* the result object, tokenize, reference                              */
/* ================================================================== */

group("result: shape of the contract", {
  "result has ok, events, problems, log, variables, settings, stats": function () {
    var r = run(HEAD + "0 0 0\n3 4 0\nWrite\nPulsedMode\nExposureTime 5\n1 1 1\nWrite\nvar $a = 2");
    ["ok", "events", "problems", "log", "variables", "settings", "stats"].forEach(function (k) { assert.ok(k in r, k); });
    assert.strictEqual(r.stats.lines, 12); assert.strictEqual(r.stats.points, 3); assert.strictEqual(r.stats.paths, 1); assert.strictEqual(r.stats.pathLength, 5); assert.strictEqual(r.stats.dots, 1);
    assert.deepStrictEqual(r.variables, { a: 2 });
  },
  "events are in execution order and every one has type, index, line, file": function () {
    var r = clean(run('LaserPower 10\nScanSpeed 100\nMoveStageX 5\nFindInterfaceAt 0.5\nAddZDrivePosition 1\nWait 1\nMessageOut "m"\n0 0 0\n1 0 0\nWrite\nPulsedMode\nExposureTime 1\n0 0 0\nWrite'));
    assert.deepStrictEqual(r.events.map(function (e) { return e.type; }), ["setting", "setting", "stage", "interface", "zdrive", "wait", "message", "path", "setting", "setting", "dot"]);
    r.events.forEach(function (e, i) { assert.strictEqual(e.index, i); assert.strictEqual(typeof e.line, "number"); assert.ok("file" in e); });
    assert.deepStrictEqual(r.events.map(function (e) { return e.line; }), [1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 14]);
  },
  "replaying the setting events over the defaults gives the final settings": function () {
    var r = clean(run("LaserPower 10\nScanSpeed 100\nXOffset 5\nAddXOffset 2\nPulsedMode\nPiezoScanMode\nPowerValuesOn\nLineNumber 3\nMultLaserPower 2\nNewStructure\nTextFontSize 8"));
    var s = GWL.defaults();
    of(r, "setting").forEach(function (e) { s[e.name] = e.value; });
    assert.deepStrictEqual(s, r.settings);
    assert.strictEqual(r.settings.ScanMode, "piezo"); assert.strictEqual(r.settings.ExposureMode, "pulsed"); assert.strictEqual(r.settings.XOffset, 7); assert.strictEqual(r.settings.LaserPower, 20);
  },
  "opts.settings sets the state a run starts with": function () {
    var r = clean(run("0 0 0\n1 0 0\nWrite", { settings: { LaserPower: 33, ScanSpeed: 500, ScanMode: "galvo", ExposureMode: "continuous", XOffset: 4 } }));
    assert.strictEqual(paths(r)[0].power, 33); assert.strictEqual(paths(r)[0].points[0][0], 4); assert.strictEqual(r.problems.length, 0);
  },
  "opts.name names the main file": function () {
    var r = run("0 0 0\n1 0 0\nWrite\nBad", { name: "job.gwl" });
    assert.strictEqual(paths(r)[0].file, "job.gwl"); assert.strictEqual(r.problems[0].file, "job.gwl");
  },
  "module shape": function () {
    assert.strictEqual(typeof GWL.run, "function"); assert.strictEqual(typeof GWL.tokenize, "function");
    assert.ok(Array.isArray(GWL.reference) && Array.isArray(GWL.unsupported)); assert.strictEqual(typeof GWL.version, "string");
  },
  "it also loads as a classic browser script (window.GWL)": function () {
    var vm = require("vm"), fs = require("fs"), sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "..", "assets", "lab", "gwl.js"), "utf8"), sandbox);
    assert.strictEqual(typeof sandbox.window.GWL.run, "function");
    assert.strictEqual(sandbox.window.GWL.run("0 0 0\n1 0 0\nWrite").events.length, 1);
  }
});

group("GWL.tokenize", {
  "the tokens of a line, joined, give the line back": function () {
    var src = [example(9), example(5), example(12), example(10), "  \t  ", "", "MessageOut \"a %d\" # ($x)  % c", "include My Files\\part one.gwl   % x", "-1.5e-3\t$y  0 40", "??? @@"].join("\n");
    var toks = GWL.tokenize(src), lines = src.split("\n");
    assert.strictEqual(toks.length, lines.length);
    toks.forEach(function (t, i) { assert.strictEqual(t.map(function (k) { return k.text; }).join(""), lines[i]); });
  },
  "kinds": function () {
    function kinds(line) { return GWL.tokenize(line)[0].filter(function (t) { return t.kind !== "space"; }).map(function (t) { return t.kind + ":" + t.text; }); }
    assert.deepStrictEqual(kinds("LaserPower 40 % power"), ["command:LaserPower", "number:40", "comment:% power"]);
    assert.deepStrictEqual(kinds("laserpower $LP"), ["command:laserpower", "variable:$LP"]);
    assert.deepStrictEqual(kinds("-10 0.5 3.465000e+01 $p"), ["number:-10", "number:0.5", "number:3.465000e+01", "variable:$p"]);
    assert.deepStrictEqual(kinds("for $i = 0 to 0.5 step 0.25"), ["keyword:for", "variable:$i", "operator:=", "number:0", "keyword:to", "number:0.5", "keyword:step", "number:0.25"]);
    assert.deepStrictEqual(kinds("set $x = $r * cos($phi)"), ["keyword:set", "variable:$x", "operator:=", "variable:$r", "operator:*", "function:cos", "operator:(", "variable:$phi", "operator:)"]);
    assert.deepStrictEqual(kinds("if $a >= 1 and not $b == 2"), ["keyword:if", "variable:$a", "operator:>=", "number:1", "keyword:and", "keyword:not", "variable:$b", "operator:==", "number:2"]);
    assert.deepStrictEqual(kinds('WriteText "%d#%d" # ($LP, 2)'), ["command:WriteText", 'string:"%d#%d"', "operator:#", "operator:(", "variable:$LP", "operator:,", "number:2", "operator:)"]);
    assert.deepStrictEqual(kinds("include Data\\my part.gwl % c"), ["keyword:include", "string:Data\\my part.gwl", "comment:% c"]);
    assert.deepStrictEqual(kinds("AddZDrivePosition 10-0.5"), ["command:AddZDrivePosition", "number:10", "operator:-", "number:0.5"]);
    assert.deepStrictEqual(kinds("LaserPowr 40"), ["unknown:LaserPowr", "number:40"]);
    assert.deepStrictEqual(kinds("AddLaserPower 5"), ["command:AddLaserPower", "number:5"]);
    assert.deepStrictEqual(kinds("ShowVar $i"), ["command:ShowVar", "variable:$i"]);
    assert.deepStrictEqual(kinds("end"), ["keyword:end"]);
  },
  "only the documented kinds occur": function () {
    var allowed = { command: 1, keyword: 1, number: 1, variable: 1, "function": 1, operator: 1, string: 1, comment: 1, unknown: 1, space: 1 };
    DATA.examples.forEach(function (e) { GWL.tokenize(e.code).forEach(function (l) { l.forEach(function (t) { assert.ok(allowed[t.kind], t.kind); assert.ok(t.text.length > 0); }); }); });
  },
  "never throws": function () {
    [undefined, null, 5, {}, "", "\"", "$", "%%%", "\u0000\uffff"].forEach(function (x) { assert.ok(Array.isArray(GWL.tokenize(x))); });
    assert.deepStrictEqual(GWL.tokenize(""), [[]]);
  }
});

group("GWL.reference", {
  "every entry has name, form, unit, grade, group, one-sentence summary; grade B has a note": function () {
    assert.ok(GWL.reference.length >= 85);
    GWL.reference.forEach(function (e) {
      assert.ok(e.name && e.form && e.group, JSON.stringify(e));
      assert.strictEqual(typeof e.unit, "string");
      assert.ok(e.grade === "A" || e.grade === "B", e.name);
      assert.ok(/^[A-Z].*\.$/.test(e.summary), e.name + ": " + e.summary);
      assert.ok(e.summary.length < 220, e.name);
      assert.strictEqual(typeof e.note, "string");
      if (e.grade === "B") assert.ok(e.note.length > 20, e.name + " needs a note");
    });
  },
  "names are unique": function () {
    var seen = {};
    GWL.reference.forEach(function (e) { assert.ok(!seen[e.name.toLowerCase()], e.name); seen[e.name.toLowerCase()] = 1; });
  },
  "every command of the teaching subset is in it, with the researched grade": function () {
    var byName = {};
    GWL.reference.forEach(function (e) { byName[e.name.toLowerCase()] = e; });
    DATA.teaching_subset.forEach(function (entry) {
      if (!entry.syntax) return;
      entry.syntax.split("\n").forEach(function (line) {
        var m = /^\[?([A-Za-z]+)/.exec(line.trim());
        if (!m) return;
        var e = byName[m[1].toLowerCase()];
        assert.ok(e, m[1] + " is missing in GWL.reference");
        if (m[1] !== "end") assert.strictEqual(e.grade, entry.evidence, m[1] + " should have grade " + entry.evidence);
      });
    });
  },
  "units are the researched ones": function () {
    var u = {};
    GWL.reference.forEach(function (e) { u[e.name] = e.unit; });
    assert.strictEqual(u.LaserPower, "%"); assert.strictEqual(u.ScanSpeed, "µm/s"); assert.strictEqual(u.ExposureTime, "ms"); assert.strictEqual(u.LineDistance, "nm");
    assert.strictEqual(u.Wait, "s"); assert.strictEqual(u.XOffset, "µm"); assert.strictEqual(u.MoveStageX, "µm"); assert.strictEqual(u.AddZDrivePosition, "µm");
    assert.strictEqual(u.FindInterfaceAt, "µm"); assert.strictEqual(u.TextFontSize, "µm"); assert.strictEqual(u.TextLaserPower, "%"); assert.strictEqual(u.TextScanSpeed, "µm/s");
    assert.strictEqual(u.PiezoSettlingTime, "ms"); assert.strictEqual(u.StageVelocity, "µm/s"); assert.strictEqual(u.PiezoGotoX, "µm"); assert.strictEqual(u.PowerScaling, "");
  },
  "every command in the reference really runs": function () {
    var skip = { "%": 1, "x y z": 1, "to": 1, "step": 1, "elif": 1, "else": 1, "end": 1, "and": 1, "or": 1, "not": 1, "break": 1, "continue": 1 };
    GWL.reference.forEach(function (e) {
      var src;
      if (skip[e.name]) return;
      if (e.group === "functions") src = "var $a = " + e.name + (/,/.test(e.form) ? "(2, 3)" : "(1)");
      else if (e.name === "var" || e.name === "local") src = e.name + " $a = 1";
      else if (e.name === "set") src = "var $a = 1\nset $a = 2";
      else if (e.name === "for") src = "var $i = 0\nfor $i = 0 to 1\nend";
      else if (e.name === "if") src = "if 1 == 1\nend";
      else if (e.name === "while") src = "while 1 == 2\nend";
      else if (e.name === "include") src = "include a.gwl";
      else if (e.name === "ShowVar") src = "var $a = 1\nShowVar $a";
      else if (/"/.test(e.form)) src = e.name + ' "A"';
      else if (/</.test(e.form)) src = e.name + " 1";
      else src = e.name;
      var r = run(src, { files: { "a.gwl": "" } });
      assert.strictEqual(r.ok, true, e.name + ": " + JSON.stringify(r.problems));
    });
  }
});

/* ================================================================== */
/* the example scripts of the research (data/gwl.json, "examples")      */
/* ================================================================== */
/* "..." lines stand for parts the research left out; they are removed  */
/* or, where a script needs them, replaced by a stand-in that is marked */
/* as such here. Stand-in files and values are test material, not facts. */

var MARKER = noDots(example(9));

group("examples from the research", {
  "0: alignment cross (two lines)": function () {
    var r = clean(run(example(0)));
    assert.strictEqual(paths(r).length, 2);
    assert.deepStrictEqual(paths(r)[0].points, [[-10, -10, 0], [10, 10, 0]]);
    assert.deepStrictEqual(paths(r)[1].points, [[-10, 10, 0], [10, -10, 0]]);
    near(r.stats.pathLength, 2 * Math.sqrt(800), 1e-9);
  },
  "1: a single voxel in PulsedMode": function () {
    var r = clean(run(example(1)));
    assert.strictEqual(dots(r).length, 1); assert.strictEqual(paths(r).length, 0);
    var d = dots(r)[0];
    assert.deepStrictEqual(d.at, [0, 0, 0]); assert.strictEqual(d.power, 20); assert.strictEqual(d.powerMw, 10); assert.strictEqual(d.exposure, 250);
    assert.strictEqual(of(r, "interface").length, 1); assert.strictEqual(r.settings.InvertZAxis, 1); assert.strictEqual(r.settings.StageVelocity, 200);
    assert.strictEqual(codes(r, "warning").length, 0);
  },
  "2: outline as one polyline, with a text label": function () {
    var code = noDots(example(2)), nPoints = code.split("\n").filter(function (l) { return /^\s*[\d.]+\s+[\d.]+\s+[\d.]+\s*$/.test(l); }).length;
    var r = clean(run(code));
    var outline = paths(r).filter(function (p) { return !p.text; }), text = paths(r).filter(function (p) { return p.text; });
    assert.strictEqual(outline.length, 1); assert.strictEqual(outline[0].points.length, nPoints);
    assert.deepStrictEqual(outline[0].points[0], [78.75, 76.75, 0]);                  /* 28.75 + 50, 26.75 + 50 */
    assert.deepStrictEqual(outline[0].points[nPoints - 1], [78.75, 76.75, 0]);        /* the outline closes */
    assert.strictEqual(outline[0].power, 55); assert.strictEqual(outline[0].speed, 1000);
    /* "Stanford\n": the line stands 12 above the text position, and is not shifted by the offsets of 50 */
    assert.deepStrictEqual(text[0].points[0], [47 + 4, 47 + 5, 0]);                   /* first point of the S */
    /* " ENGR241": one space (3 + 1.5 units of 1 µm), then the E, on the text position */
    var E = text.filter(function (p) { return p.line === text[text.length - 1].line; })[0];
    assert.deepStrictEqual(E.points[0], [47 + 4.5 + 4, 35 + 6, 0]);
    assert.strictEqual(text[0].power, 55); assert.strictEqual(text[0].speed, 1000);
    assert.ok(text.length >= 8 + 7);
  },
  "3: line array written by a script": function () {
    var r = clean(run(noDots(example(3))));
    assert.strictEqual(paths(r).length, 3);
    assert.deepStrictEqual(paths(r).map(function (p) { return p.points; }), [[[0, 0, 0], [50, 0, 0]], [[0, 0.7, 0], [50, 0.7, 0]], [[0, 1.4, 0], [50, 1.4, 0]]]);
  },
  "4: dose test with labels, stage moves and a reused include": function () {
    /* stand-ins: the data file as the research describes it, and text in place of the binary block */
    var files = { "Cube_data.gwl": "% BLOCK 0|0|0\nFindInterfaceAt $interfacePos\ninclude Cube_files\\Cube_0_0_0.gwlb", "Cube_files/Cube_0_0_0.gwlb": "-2.5 -2.5 0\n2.5 -2.5 0\n2.5 2.5 0\n-2.5 2.5 0\n-2.5 -2.5 0\nWrite" };
    var r = clean(run(noDots(example(4)), { files: files }));
    var cubes = paths(r).filter(function (p) { return !p.text; }), labels = paths(r).filter(function (p) { return p.text; });
    assert.strictEqual(cubes.length, 2);
    assert.deepStrictEqual(cubes.map(function (p) { return p.power; }), [5, 10]);
    assert.deepStrictEqual(cubes.map(function (p) { return p.stage; }), [[10, -5], [70, -5]]);     /* a pitch of 60 µm */
    assert.deepStrictEqual(cubes[0].points[0], [-2.5, -2.5, -0.5]);                                /* 0.5 µm inside the substrate */
    assert.strictEqual(cubes[0].file, "Cube_files/Cube_0_0_0.gwlb"); assert.strictEqual(cubes[0].mainLine, 10);
    assert.deepStrictEqual([labels[0].stage, labels[labels.length - 1].stage], [[0, 0], [120, 0]]);
    assert.deepStrictEqual(r.log.filter(function (l) { return l.kind === "text"; }).map(function (l) { return l.text; }), ["WriteText: 5 LP", "WriteText: 10 LP", "WriteText: 20 LP"]);
    assert.strictEqual(of(r, "stage").length, 8); assert.strictEqual(of(r, "interface").length, 2);
    assert.strictEqual(r.settings.LaserPower, 20); assert.strictEqual(r.settings.StageX, 120); assert.strictEqual(r.settings.StageY, 0);
  },
  "5: power sweep with nested loops and formatted labels": function () {
    /* stand-in for the included file: one 4-column line as quoted by the research */
    var files = { "RI_calibration_step.gwl": "0.75 111.90 0.00 $lp_out\n0.75 0.00 0.00 $lp_in\nWrite" };
    var r = clean(run(noDots(example(5)), { files: files }));
    var steps = paths(r).filter(function (p) { return !p.text; });
    assert.strictEqual(steps.length, 18);                                       /* 6 powers x 3 copies */
    assert.strictEqual(of(r, "interface").length, 18); assert.strictEqual(r.settings.Structures, 18);
    var msgs = r.log.filter(function (l) { return l.kind === "message"; }).map(function (l) { return l.text; });
    assert.strictEqual(msgs.length, 18); assert.strictEqual(msgs[0], "0#1"); assert.strictEqual(msgs[4], "10#2"); assert.strictEqual(msgs[17], "50#3");
    assert.deepStrictEqual(steps[0].power, [45, 0]); assert.deepStrictEqual(steps[17].power, [45, 50]);
    near(steps[0].points[0][2], -0.3, 1e-12);                                   /* ZOffset 20, interface at 20.3 */
    assert.deepStrictEqual(steps[0].points[0].slice(0, 2), [0.75, 111.9]);
    assert.deepStrictEqual(steps.slice(0, 4).map(function (p) { return p.stage; }), [[0, 0], [100, 0], [200, 0], [20, 170]]);
    assert.strictEqual(r.settings.StageX, 120); assert.strictEqual(r.settings.StageY, 1020);
    assert.strictEqual(r.settings.LineNumber, 1); assert.strictEqual(r.settings.PowerValues, true);
    assert.strictEqual(codes(r).indexOf("powervalues-startup"), -1);
  },
  "6: woodpile in the old file style": function () {
    var r = run(noDots(example(6)));
    assert.strictEqual(r.ok, true); assert.strictEqual(paths(r).length, 3);
    assert.deepStrictEqual(paths(r)[0].points, [[-5.5, -5.1, 0], [5.5, -5.1, 0]]);
    assert.deepStrictEqual(paths(r)[2].points, [[5.1, 5.5, 0.212], [5.1, -5.5, 0.212]]);
    assert.strictEqual(prob(r, "old-terminator").level, "note");
    assert.strictEqual(prob(r, "points-without-write").line, 11);          /* the shortened example ends inside a rod */
  },
  "7: spring written voxel by voxel, with nested includes": function () {
    var parts = example(7).split(/^% (?:the included file|start of).*$/m);
    assert.strictEqual(parts.length, 3);
    var files = { "Spinne_+Balken_LP40_a10_Spring6.gwl": parts[1], "Stuetze1_+Balken_LP40_a10_Spring6.gwl": noDots(parts[2]) };
    var r = clean(run(parts[0], { files: files }));
    assert.strictEqual(dots(r).length, 12); assert.strictEqual(paths(r).length, 0);
    nearPt(dots(r)[0].at, [-5, 0, 2.6], 1e-12); nearPt(dots(r)[1].at, [-5, 0.2, 2.6], 1e-12);
    nearPt(dots(r)[5].at, [-4.998529, 0.018692, 2.620833], 1e-9);
    nearPt(dots(r)[6].at, [5, 0, 2.6], 1e-12);                             /* the second spring, 10 µm further */
    assert.strictEqual(dots(r)[0].power, 34.65); assert.strictEqual(dots(r)[0].exposure, 0.1);
    assert.strictEqual(dots(r)[0].file, "Stuetze1_+Balken_LP40_a10_Spring6.gwl");
    assert.strictEqual(r.settings.XOffset, 5, "the offset changed inside the included file stays in force");
  },
  "8: beam with LineNumber and per-point power": function () {
    var r = clean(run("continuousmode\nscanspeed  3000\nPowerValuesOn\n" + example(8) + "\nPowerValuesOff"));
    var p = paths(r);
    assert.strictEqual(p.length, 11 + 2 + 2);
    assert.deepStrictEqual(p[0].points, [[0, -0.5, 0], [5, -0.5, 0], [10, -0.5, 0]]);
    nearPt(p[5].points[2], [10, 0, 0], 1e-12); nearPt(p[10].points[0], [0, 0.5, 0], 1e-12);
    assert.deepStrictEqual(p[0].power, [40, 40, 40]); assert.strictEqual(p[0].speed, 3000);
    nearPt(p[11].points[0], [0.05, -3, 0], 1e-12); nearPt(p[12].points[1], [-0.05, 3, 0], 1e-12);
    nearPt(p[13].points[0], [10.05, -3, 0], 1e-12);
    assert.deepStrictEqual(p[14].power, [40, 40]);
    near(r.stats.pathLength, 11 * 10 + 4 * 6, 1e-9);
  },
  "9: circle drawn with a for loop, sin and cos": function () {
    var r = clean(run("LaserPower 40\nScanSpeed 10000\n" + MARKER));
    var p = paths(r);
    assert.strictEqual(p.length, 3 * 2 * 3);                              /* 3 heights x (line + circle) x LineNumber 3 */
    var circle = p[4];                                                    /* first height, the circle, middle copy */
    assert.strictEqual(circle.copy, 2); assert.strictEqual(circle.of, 3);
    assert.strictEqual(circle.points.length, 49);                         /* 0 to two pi in 48 steps, end included */
    nearPt(circle.points[0], [6, 0, 0], 1e-12); nearPt(circle.points[12], [0, 6, 0], 1e-6); nearPt(circle.points[24], [-6, 0, 0], 1e-6);
    nearPt(circle.points[48], [6, 0, 0], 1e-6);                           /* the circle closes */
    near(p[3].points[0][0], 6 + 0.25 / Math.cos(Math.PI / 48), 1e-6);     /* outer copy: 250 nm further out */
    near(p[5].points[0][0], 6 - 0.25 / Math.cos(Math.PI / 48), 1e-6);
    nearPt(p[1].points[0], [-1.75, 0, 0], 1e-12); nearPt(p[1].points[1], [-4.5, 0, 0], 1e-12);
    nearPt(p[0].points[0], [-1.75, 0.25, 0], 1e-12); nearPt(p[2].points[0], [-1.75, -0.25, 0], 1e-12);
    assert.deepStrictEqual([p[0].points[0][2], p[6].points[0][2], p[12].points[0][2]], [0, 0.25, 0.5]);
    near(circle.length, 48 * 2 * 6 * Math.sin(3.1415926 / 48), 1e-6);
    assert.strictEqual(r.settings.LineNumber, 1); assert.strictEqual(r.settings.LineDistance, 0);
    near(r.variables.r, 6); near(r.variables.twoPi, 6.2831852);
  },
  "10: calculation with if / elif and min()": function () {
    /* stand-ins: the marker diameter of the left-out header and one formula for the left-out lines */
    var code = "local $marker_diameter = 12\n" + example(10).replace(/^\.\.\.$/m, "local $side_length_max = 2 * $R_max_X / $pixel_size");
    var r = clean(run(code));
    near(r.variables.pixel_size, 6.35); near(r.variables.marker_dia_px, 76.2, 1e-9);
    near(r.variables.R_max_X, 613 - 38.1, 1e-9);                           /* min(1388 - 775, 775) - 76.2 / 2 */
    assert.strictEqual(r.log[0].text, "WriteText: Maximum square side length is approximately 181 um.");
    assert.strictEqual(of(r, "stage").length, 0);                         /* the markers do not overlap */
    assert.ok(paths(r).every(function (p) { return p.text; }));
    r = clean(run(code.replace("local $marker_diameter = 12", "local $marker_diameter = 500")));
    assert.strictEqual(of(r, "stage").length, 1); assert.strictEqual(r.log[1].text, "WriteText: Markers are overlapping.");
  },
  "11: twisted strands, six nested blocks": function () {
    /* stand-ins: the left-out header (values chosen for the test) and the mirror image of $x1 for the left-out $x2 */
    var pre = ["LaserPower 33", "ScanSpeed 10000", "var $z_start = 0", "var $z_end = 0.3", "var $d_slice = 0.3", "var $twistrate = 7.5e-3", "var $twistrate_a = 0", "var $twopi = 6.2831853",
      "var $deg2rad = 1 / 360 * $twopi", "var $phi = 0", "var $z = 0", "var $strand_switch = 1", "var $theta_deg = 0", "var $theta = 0", "var $strand_layer = 0", "var $strand_sublayer = 0",
      "var $strand_p = 7", "var $strand_r = 1", "var $d_hatch = 0.5", "var $y1_r = -1", "var $y2_r = 1", "var $y = 0", "var $x1 = 0", "var $x2 = 0", "var $y3 = 0"].join("\n") + "\n";
    var code = noDots(example(11)).replace("set $x2 = ...",
      "set $x2 = $strand_layer * $strand_p * cos($theta) + $strand_sublayer * $strand_p * cos($theta + 120 * $deg2rad) - pow(-1, $i - 1) * sqrt(pow($strand_r, 2) - pow($y, 2))");
    var r = clean(run(pre + code));
    var p = paths(r);
    assert.strictEqual(p.length, 2 * 6 * 6 * 5);        /* 2 slices x 6 angles x (1 + 2 + 3) strands x 5 hatch lines */
    nearPt(p[0].points[0], [7, -1, 0], 1e-9); nearPt(p[0].points[1], [7, -1, 0], 1e-9);
    nearPt(p[1].points[0], [7 + Math.sqrt(0.75), -0.5, 0], 1e-9); nearPt(p[1].points[1], [7 - Math.sqrt(0.75), -0.5, 0], 1e-9);
    nearPt(p[2].points[0], [6, 0, 0], 1e-9); nearPt(p[2].points[1], [8, 0, 0], 1e-9);            /* the direction alternates */
    near(p[180].points[0][2], 0.3, 1e-12);                                                       /* second slice: the z-drive moved */
    assert.deepStrictEqual(of(r, "zdrive").map(function (e) { return e.by; }), [0, 0.3, 0.3]);
    near(r.settings.ZDrive, 0.6, 1e-12);
  },
  "12: a generated job with its data file and binary blocks": function () {
    var parts = example(12).split(/^% ---- Torus_data\.gwl.*$/m);
    assert.strictEqual(parts.length, 2);
    var r = clean(run(parts[0], { files: { "Torus_data.gwl": noDots(parts[1]) } }));
    assert.strictEqual(paths(r).length, 0);
    assert.deepStrictEqual(r.variables, { contourLaserPower: 25, contourScanSpeed: 10000, solidLaserPower: 35, solidScanSpeed: 10000, interfacePos: 0.5 });
    assert.deepStrictEqual(of(r, "interface").map(function (e) { return [e.at, e.stage]; }), [[0.5, [0, 0]], [0.5, [0, -90]]]);
    var blocks = of(r, "message").filter(function (e) { return e.placeholder; });
    assert.deepStrictEqual(blocks.map(function (e) { return e.path; }), ["Torus_files\\Torus_1_1_0.gwlb", "Torus_files\\Torus_1_0_0.gwlb"]);
    assert.deepStrictEqual(blocks.map(function (e) { return e.stage; }), [[0, 0], [0, -90]]);
    assert.deepStrictEqual(of(r, "stage").map(function (e) { return e.to; }), [[0, -90], [90, -90]]);
    assert.strictEqual(r.settings.InvertZAxis, 1); assert.strictEqual(r.settings.PiezoSettlingTime, 10); assert.strictEqual(r.settings.GalvoAcceleration, 1);
    assert.strictEqual(r.settings.StageVelocity, 200); assert.strictEqual(r.settings.PowerScaling, 1);
    assert.strictEqual(codes(r, "warning").length, 0); assert.strictEqual(prob(r, "binary-include").level, "note");
  },
  "13: master job: two parts stacked with a for loop": function () {
    /* stand-ins for the two included jobs */
    var files = { "pedestal_job.gwl": "LaserPower 40\nScanSpeed 10000\n0 0 0\n10 0 0\nWrite", "statue_job.gwl": "0 0 0\n5 0 0\nWrite" };
    var r = clean(run(example(13), { files: files }));
    var p = paths(r);
    assert.strictEqual(p.length, 3);
    assert.deepStrictEqual(p.map(function (e) { return e.points[0][2]; }), [0, 200, 400]);        /* 200 µm and 400 µm above the substrate */
    assert.deepStrictEqual(r.log.filter(function (l) { return l.kind !== "info"; }).map(function (l) { return l.text; }), ["Pedestal printed", "X center:", "$centerX = 0", "Printing statue"]);
    assert.strictEqual(of(r, "wait").filter(function (e) { return e.pause; }).length, 1);
    assert.strictEqual(of(r, "stage").length, 4); assert.strictEqual(of(r, "zdrive").length, 2);
    assert.strictEqual(r.variables.i, 2);
  },
  "14: several samples in one run": function () {
    var files = { "Sample1/sample1_job.gwl": 'MessageOut "one"', "Sample2\\sample2_job.gwl": 'MessageOut "two"' };
    var r = clean(run(example(14), { files: files }));
    assert.deepStrictEqual(r.log.filter(function (l) { return l.kind === "message"; }).map(function (l) { return l.text; }), ["Start printing the 1st sample", "one", "Start printing the 2nd sample", "two"]);
    assert.deepStrictEqual(of(r, "wait").map(function (e) { return e.seconds; }), [20, 20]);
    assert.strictEqual(r.settings.Structures, 2);
    var w = r.problems.filter(function (q) { return q.code === "not-simulated"; });
    assert.deepStrictEqual(w.map(function (q) { return [q.level, q.line]; }), [["warning", 2], ["warning", 8]]);
  },
  "15: four copies placed with relative offsets": function () {
    var r = clean(run("LaserPower 40\nScanSpeed 10000\n" + example(15), { files: { "Marker_63x.gwl": MARKER } }));
    var p = paths(r);
    assert.strictEqual(p.length, 4 * 18);
    /* the programmed line of each marker (middle copy), 0.3 µm inside the substrate */
    nearPt(p[1].points[0], [-1.75 - 20, -20, -0.3], 1e-9); nearPt(p[18 + 1].points[0], [-1.75 + 20, -20, -0.3], 1e-9);
    nearPt(p[36 + 1].points[0], [-1.75 - 20, 20, -0.3], 1e-9); nearPt(p[54 + 1].points[0], [-1.75 + 20, 20, -0.3], 1e-9);
    nearPt(p[54 + 4].points[0], [26, 20, -0.3], 1e-9);                    /* the circle of the fourth marker */
    assert.strictEqual(r.settings.XOffset, 0); assert.strictEqual(r.settings.YOffset, 0); assert.strictEqual(r.settings.ZDrive, 0);
    assert.deepStrictEqual(of(r, "zdrive").map(function (e) { return e.by; }), [-0.3, 0.3]);
    assert.strictEqual(r.variables.DiLL, 0);
  },
  "16: the MATLAB generator is not GWL: errors, no crash": function () {
    var r = run(example(16));
    assert.strictEqual(r.ok, false); assert.strictEqual(r.events.length, 0);
  },
  "every example tokenizes losslessly": function () {
    DATA.examples.forEach(function (e) {
      var lines = e.code.split("\n");
      GWL.tokenize(e.code).forEach(function (t, i) { assert.strictEqual(t.map(function (k) { return k.text; }).join(""), lines[i]); });
    });
  }
});

/* ================================================================== */
/* Free play: real jobs                                               */
/* ================================================================== */

group("lenient mode: a line with an unknown command is skipped with a warning", {
  "the default is strict: an unknown name is an error, as in every lesson": function () {
    fails(run("Monitoring\nLaserPower 30"), "unknown-command", 1);
    fails(run("Monitoring\nLaserPower 30", { lenient: false }), "unknown-command", 1);
    fails(run("Monitoring\nLaserPower 30", { lenient: 1 }), "unknown-command", 1);          /* only the value true switches it on */
  },
  "with opts.lenient the line is skipped, the job goes on, and the warning names the command": function () {
    var r = clean(run("SomeLogging\n" + HEAD + "StageTrimOn\nStageTrimX 1.0002\nNoteToSelf \"layer %d\" # (3)\n0 0 0\n5 0 0\nWrite", { lenient: true }));
    assert.strictEqual(paths(r).length, 1, "the job is drawn");
    var w = r.problems.filter(function (q) { return q.code === "unknown-command-skipped"; });
    assert.deepStrictEqual(w.map(function (q) { return [q.level, q.line, q.command]; }), [["warning", 1, "SomeLogging"], ["warning", 6, "StageTrimOn"], ["warning", 7, "StageTrimX"], ["warning", 8, "NoteToSelf"]]);
    assert.ok(/'SomeLogging' is not a command the simulator knows/.test(w[0].message) && /skipped/.test(w[0].message), w[0].message);
    assert.ok(/no effect in this simulation/.test(w[0].hint), w[0].hint);
    assert.ok(!/Did you mean/.test(w[0].hint), "a correctly spelled machine command gets no guess: " + w[0].hint);
    assert.strictEqual(r.stoppedAt, null);
    assert.ok(r.log.some(function (l) { return /SomeLogging/.test(l.text) && /skipped/.test(l.text); }), "the log says so too");
  },
  "a near name is still offered when the line looks like a slip": function () {
    var r = clean(run("LaserPowr 50\nLaserPower 30", { lenient: true })), p = prob(r, "unknown-command-skipped");
    assert.ok(/Did you mean LaserPower\?/.test(p.hint) && /does nothing here/.test(p.hint), p.hint);
    assert.strictEqual(r.settings.LaserPower, 30);
  },
  "whatever follows the unknown name, the line is skipped with the same one warning: no value, one, several, words, a text": function () {
    ["FooBar", "FooBar 1", "FooBar 2 3", "FooBar 1 2 3 4", "FooBar 1, 2, 3", "FooBar abc", "FooBar on 5", "FooBar $x", "FooBar $nobody +", "FooBar \"a text\" 3", "FooBar \"a = b\"", "FooBar \"open",
      "this is a remark without its percent sign", "G1 X10 Y20 F1200"].forEach(function (line) {
      var r = clean(run("var $x = 2\n" + HEAD + line + "\n0 0 0\n5 0 0\nWrite", { lenient: true })), w = r.problems.filter(function (q) { return q.code === "unknown-command-skipped"; });
      assert.deepStrictEqual([paths(r).length, w.length, w[0] && w[0].level, w[0] && w[0].line, w[0] && w[0].command], [1, 1, "warning", HEAD.split("\n").length + 1, line.split(" ")[0]], line);
      fails(run("var $x = 2\n" + HEAD + line + "\n0 0 0\n5 0 0\nWrite"), "unknown-command", HEAD.split("\n").length + 1);      /* a lesson stays strict */
    });
  },
  "a line that would set a variable or steer the job stays an error, also in lenient mode: without it the lines after it would do something else": function () {
    fails(run("Foo = 3", { lenient: true }), "unknown-command", 1);
    fails(run("var $a = 1\nif $a == 2\nLaserPower 30\nelseif $a == 1\nLaserPower 40\nend", { lenient: true }), "unknown-command", 4);
    fails(run("var $i = 0\nfro $i = 1 to 3\nLaserPower 1\nend", { lenient: true }), "unknown-command", 2);
  },
  "everything else stays as strict as before": function () {
    fails(run("LaserPower", { lenient: true }), "missing-value", 1);
    fails(run("LaserPower 140", { lenient: true }), "laserpower-range", 1);
    fails(run("0 0\nWrite", { lenient: true }), "point-columns", 1);
    fails(run("include nothing.gwl", { lenient: true }), "include-missing", 1);
    fails(run("var $i = 0\nfor $i = 1 to 3\nLaserPower 1", { lenient: true }), "missing-end", 2);
  },
  "the warning is given once per line, also in a loop, and a skipped line inside an included file names the file": function () {
    var r = clean(run("var $i = 0\nfor $i = 1 to 50\nKeepAlive\nend\ninclude head.gwl", { lenient: true, files: { "head.gwl": "LaserPower 20\nShowEverything" } }));
    var w = r.problems.filter(function (q) { return q.code === "unknown-command-skipped"; });
    assert.deepStrictEqual(w.map(function (q) { return [q.line, q.file, q.mainLine]; }), [[3, null, 3], [2, "head.gwl", 5]]);
  },
  "a branch that never runs gives no warning, and a huge file of unknown lines does not freeze the page": function () {
    assert.strictEqual(clean(run("var $a = 1\nif $a == 2\nNeverHere\nend", { lenient: true })).problems.length, 0);
    var lines = [], i, t, r;
    for (i = 0; i < 20000; i++) lines.push("Cmd" + i + " 1");
    t = Date.now(); r = GWL.run(lines.join("\n"), { lenient: true }); t = Date.now() - t;
    assert.strictEqual(r.ok, true); assert.strictEqual(r.problems.length, 201); assert.ok(t < 1500, "took " + t + " ms");
  },
  "the list of what is not simulated says how unknown names are treated": function () {
    assert.ok(GWL.unsupported.some(function (u) { return u.kind === "behaviour" && /never heard of/.test(u.name) && /Free play/.test(u.reason) && /skipped with a warning/.test(u.reason); }));
  }
});

group("include: the file is found by its name alone", {
  "folders, a drive letter and capitals in the include line play no role": function () {
    var one = function (line, files) { return clean(run(line, { files: files })).variables.a; };
    assert.strictEqual(one("include C:\\Users\\me\\jobs\\Header_63x.gwl", { "header_63x.gwl": "var $a = 1" }), 1);
    assert.strictEqual(one("include \\\\server\\share\\jobs\\part.gwl", { "part.gwl": "var $a = 2" }), 2);
    assert.strictEqual(one("include jobs/PART.GWL", { "Part.gwl": "var $a = 3" }), 3);
    assert.strictEqual(one("include part.gwl", { "sub/dir/Part.gwl": "var $a = 4" }), 4, "the file itself was given with folders");
    assert.strictEqual(one("include my file.gwl", { "My File.gwl": "var $a = 5" }), 5);
  },
  "the exact name wins, then the same path, then the name alone": function () {
    var one = function (line, files) { return clean(run(line, { files: files })).variables.a; };
    assert.strictEqual(one("include part.gwl", { "old/part.gwl": "var $a = 9", "part.gwl": "var $a = 1" }), 1);
    assert.strictEqual(one("include old/part.gwl", { "old/part.gwl": "var $a = 2", "part.gwl": "var $a = 9" }), 2);
    assert.strictEqual(one("include x/Part.gwl", { "a/part.gwl": "var $a = 9", "b/Part.gwl": "var $a = 3" }), 3, "two files of that name: the one with the same capitals");
    assert.strictEqual(one("include x/part.gwl", { "a/part.gwl": "var $a = 4", "b/part.gwl": "var $a = 9" }), 4, "else the first");
  },
  "an include inside an included file is found the same way": function () {
    var r = clean(run("include sub/job.gwl", { files: { "job.gwl": "include data\\points.gwl", "points.gwl": "var $deep = 1" } }));
    assert.strictEqual(r.variables.deep, 1); assert.strictEqual(r.stats.files, 3);
  },
  "a missing file with no files at all: a text that fits a page with one editor": function () {
    var p = fails(run("LaserPower 10\ninclude block_data.gwl"), "include-missing", 2);
    assert.ok(/'block_data\.gwl' is not among the files of this job\.$/.test(p.message), p.message);
    assert.ok(/Add the file 'block_data\.gwl' to the job/.test(p.hint) && /in place of this include line/.test(p.hint), p.hint);
    assert.ok(!/written exactly as the file is called/.test(p.hint) && !/This job has no other files/.test(p.hint), "the old advice is gone: " + p.hint);
    assert.strictEqual(p.wanted, "block_data.gwl"); assert.strictEqual(p.path, "block_data.gwl");
  },
  "a missing file with a long path: the message shows the name, not the path": function () {
    var p = fails(run("include \\\\server\\share\\group\\jobs\\my_header.gwl"), "include-missing", 1);
    assert.ok(/'my_header\.gwl'/.test(p.message) && !/server/.test(p.message) && /folders in front of the name play no role/.test(p.message), p.message);
    assert.strictEqual(p.wanted, "my_header.gwl"); assert.ok(/server/.test(p.path), "the page still gets the path as written");
  },
  "a missing file among other files: the near name and the list, as before": function () {
    var p = fails(run("include D:\\x\\cube_dat.gwl", { files: { "cube_data.gwl": "", "other.gwl": "" } }), "include-missing", 1);
    assert.ok(/Did you mean cube_data\.gwl\?/.test(p.hint) && /Files here: cube_data\.gwl, other\.gwl/.test(p.hint), p.hint);
  },
  "the run stops at the missing file and keeps what was written before it": function () {
    var r = run(HEAD + "0 0 0\n1 0 0\nWrite\ninclude gone.gwl\n0 0 0\n1 0 0\nWrite");
    assert.strictEqual(r.ok, false); assert.strictEqual(paths(r).length, 1);
    assert.deepStrictEqual(r.stoppedAt, { line: 8, file: null, mainLine: 8, code: "include-missing" });
  }
});

/* ================================================================== */
/* quiet about routine, loud about what matters                        */
/* ================================================================== */

group("routine notes are marked, and each command that is not simulated has a reason of its own", {
  "an ordinary long header: every note is routine, nothing is shifted, no warning": function () {
    var head = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nUpdateRate 1000\nPointDistance 50\nSettlingTime 100\nGalvoSettlingTime 2\nPiezoGotoX 150\nPiezoGotoY 150\nTextPointDistance 50\n" +
      "AccelerationTime 0.1\nDecelerationTime 0.1\nPowerScaling 1\nLaserPower 40\nScanSpeed 10000\n";
    var r = clean(run(head + "var $i = 0\nfor $i = 1 to 3\n-8 $i 0\n8 $i 0\nWrite\nend", { machine: { configuration: "dip-in" } }));
    assert.strictEqual(r.problems.length, 8, "seven settings without effect and the start position of the piezo");
    r.problems.forEach(function (q) { assert.strictEqual(q.level, "note", q.code); assert.strictEqual(q.routine, true, q.code + " is routine"); });
    assert.deepStrictEqual(r.problems.filter(function (q) { return q.code === "not-simulated"; }).map(function (q) { return q.command; }),
      ["UpdateRate", "PointDistance", "SettlingTime", "GalvoSettlingTime", "TextPointDistance", "AccelerationTime", "DecelerationTime"]);
    paths(r).forEach(function (q) { assert.deepStrictEqual(q.stage, [0, 0], "centring the piezo in the header does not move the job"); });
    assert.strictEqual(r.settings.PiezoX, 150); assert.strictEqual(r.settings.PiezoY, 150);
  },
  "what matters is never marked routine": function () {
    var r = clean(run("InvertZAxis 0\nDefocusFactor 1.2\nMeanderOn\n" + HEAD + "FindInterfaceAt -1\n0 0 0\n1 0 0\nWrite\nPiezoGotoX 10\nAddZDrivePosition 1\n0 0 0\n1 0 0\nWrite\nFindInterfaceAt 0", { machine: { configuration: "dip-in" } }));
    var by = {}; r.problems.forEach(function (q) { by[q.code + "/" + q.level] = q.routine === true; });
    assert.deepStrictEqual(by, { "axis-turned/note": false, "not-simulated/warning": false, "not-simulated/note": true, "interface-negative/note": false, "piezogoto-shift/note": false, "interface-resets-zdrive/note": false });
    /* warnings and errors never carry the mark */
    GWL.run("LaserPowr 1\nAddLaserPower 5\nrepeat 2\nLaserPower 3").problems.forEach(function (q) { assert.strictEqual(q.routine, undefined, q.code); });
  },
  "the start values the simulator assumed and an undeclared loop counter are routine notes": function () {
    var r = clean(run("for $i = 1 to 2\n0 $i 0\n1 $i 0\nWrite\nend"));
    assert.deepStrictEqual(r.problems.map(function (q) { return [q.code, q.level, q.routine]; }), [["for-counter", "note", true], ["assumed-settings", "note", true]]);
  },
  "every command has a reason of its own, in one or two sentences about that command": function () {
    var cmds = GWL.unsupported.filter(function (u) { return u.kind === "command"; }), seen = {};
    assert.ok(cmds.length >= 69);
    cmds.forEach(function (u) {
      assert.ok(!seen[u.reason], u.name + " shares its reason with " + seen[u.reason]); seen[u.reason] = u.name;
      assert.ok(/^(It |A |Another )/.test(u.reason), u.name + ": the reason starts with what the command does: " + u.reason);
      assert.ok(!/^They\b|\b(these commands|Old or single-source|One source|one source|single-source|public source|sources)\b/.test(u.reason), u.name + ": no text of a group, no remark about sources: " + u.reason);
      assert.ok(u.reason.length < 330, u.name + " is short (" + u.reason.length + ")");
    });
  },
  "the message is the name and its own reason": function () {
    var p = prob(run("UpdateRate 1000"), "not-simulated");
    assert.ok(/^UpdateRate is not simulated\. It sets how often/.test(p.message), p.message); assert.strictEqual(p.hint, "The line is skipped.");
    p = prob(run("SettlingTime 100"), "not-simulated");
    assert.ok(/between two lines/.test(p.message) && !/GalvoSettlingTime|AccelerationTime/.test(p.message), "it explains itself, not its neighbours: " + p.message);
    p = prob(run("TextPointDistance 50"), "not-simulated");
    assert.ok(!/odd/.test(p.message) && !/%/.test(p.message), p.message);
  }
});

group("PiezoGotoX / PiezoGotoY before the first exposure is where the piezo starts", {
  "in the header it shifts nothing and gets one routine note": function () {
    var r = clean(run(HEAD + "PiezoGotoX 150\nPiezoGotoY 150\n-8 0 0\n8 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].stage, [0, 0]); assert.deepStrictEqual(paths(r)[0].points, [[-8, 0, 0], [8, 0, 0]]);
    var n = r.problems.filter(function (q) { return q.code === "piezogoto-start"; });
    assert.strictEqual(n.length, 1); assert.strictEqual(n[0].level, "note"); assert.strictEqual(n[0].routine, true); assert.strictEqual(n[0].line, 5);
    assert.ok(/not shifted/.test(n[0].message), n[0].message);
    assert.strictEqual(prob(r, "piezogoto-shift"), undefined);
  },
  "a move after the first exposure shifts what follows by the distance moved, as before": function () {
    var r = clean(run(HEAD + "PiezoGotoX 150\nPiezoGotoY 150\n0 0 0\n1 0 0\nWrite\nPiezoGotoX 160\n0 0 0\n1 0 0\nWrite\nPiezoGotoX 150\nPiezoGotoY 100\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r).map(function (q) { return q.stage; }), [[0, 0], [10, 0], [0, -50]]);
    assert.strictEqual(prob(r, "piezogoto-shift").level, "note"); assert.strictEqual(prob(r, "piezogoto-shift").routine, undefined); assert.strictEqual(prob(r, "piezogoto-shift").line, 10);
    assert.strictEqual(r.problems.filter(function (q) { return q.code === "piezogoto-shift"; }).length, 1, "once per job");
    /* a header that is repeated for every block brings the piezo back to where it started: nothing lands shifted, so nothing is said */
    var block = "GalvoScanMode\nContinuousMode\nLaserPower 40\nScanSpeed 10000\nPiezoGotoX 150\nPiezoGotoY 150\n0 0 0\n1 0 0\nWrite\n";
    r = clean(run(block + "MoveStageX 50\n" + block));
    assert.deepStrictEqual(paths(r).map(function (q) { return q.stage; }), [[0, 0], [50, 0]]); assert.strictEqual(prob(r, "piezogoto-shift"), undefined);
    /* a move at the very end, with nothing written after it, shifts nothing either */
    assert.strictEqual(prob(clean(run(block + "PiezoGotoX 0")), "piezogoto-shift"), undefined);
    /* a job that never centred its piezo behaves exactly as it did */
    r = clean(run(HEAD + "0 0 0\n1 0 0\nWrite\nPiezoGotoX 100\nPiezoGotoY 50\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r).map(function (q) { return q.stage; }), [[0, 0], [100, 50]]);
  },
  "an equal and opposite PiezoGotoX still undoes a GalvoXOffset, with or without a centred piezo": function () {
    ["", "PiezoGotoX 150\n"].forEach(function (pre) {
      var r = clean(run(HEAD + pre + "0 0 0\n1 0 0\nWrite\nGalvoXOffset 30\nPiezoGotoX " + (pre ? 120 : -30) + "\n0 0 0\n1 0 0\nWrite"));
      var a = paths(r)[0], b = paths(r)[1];
      assert.strictEqual(a.points[0][0] + a.stage[0], b.points[0][0] + b.stage[0], pre || "no centring");
    });
  },
  "in PiezoScanMode nothing changes: the points are the piezo coordinates": function () {
    var r = clean(run("PiezoScanMode\nPiezoGotoX 100\nContinuousMode\nLaserPower 40\nScanSpeed 200\n10 10 0\n20 10 0\nWrite"));
    assert.deepStrictEqual(paths(r)[0].stage, [0, 0]); assert.strictEqual(prob(r, "piezogoto-start"), undefined);
    /* a job that starts in piezo mode and turns to the galvo later: the piezo position counts in full, as before */
    r = clean(run("PiezoScanMode\nContinuousMode\nLaserPower 40\nScanSpeed 200\n10 10 0\n20 10 0\nWrite\nGalvoScanMode\nPiezoGotoX 100\nScanSpeed 10000\n0 0 0\n1 0 0\nWrite"));
    assert.deepStrictEqual(paths(r)[1].stage, [100, 0]); assert.strictEqual(prob(r, "piezogoto-shift").line, 9);
  }
});

group("lines that do nothing or look like a slip no longer pass without a word", {
  "PiezoGotoZ in GalvoScanMode: stored, the z of the points is not shifted, said in a note": function () {
    var r = clean(run(HEAD + "0 0 0\n1 0 0\nWrite\nPiezoGotoZ 5\n0 0 0\n1 0 0\nWrite\nPiezoGotoZ 6")), n = r.problems.filter(function (q) { return q.code === "piezogoto-z"; });
    assert.strictEqual(r.settings.PiezoZ, 6); assert.strictEqual(paths(r)[1].points[0][2], 0);
    assert.strictEqual(n.length, 1, "once per job"); assert.strictEqual(n[0].level, "note"); assert.strictEqual(n[0].line, 8);
    assert.ok(/not shifted/.test(n[0].message) && /ZOffset/.test(n[0].hint), n[0].message + " " + n[0].hint);
    assert.strictEqual(n[0].routine, undefined, "after the first exposure it may be a slip");
    assert.strictEqual(prob(clean(run("PiezoGotoZ 150\n" + HEAD + "0 0 0\n1 0 0\nWrite")), "piezogoto-z").routine, true, "in a header it is housekeeping");
    assert.strictEqual(prob(clean(run("PiezoScanMode\nPiezoGotoZ 5")), "piezogoto-z"), undefined, "in PiezoScanMode it is a plain move");
  },
  "a value after ZDrivePosition is not dropped silently": function () {
    var r = clean(run("ZDrivePosition 100")), p = prob(r, "zdriveposition-value");
    assert.strictEqual(p.level, "warning"); assert.ok(/takes no value/.test(p.message) && /AddZDrivePosition/.test(p.hint), p.message);
    assert.strictEqual(r.settings.ZDrive, 0); assert.strictEqual(of(r, "zdrive").length, 0, "nothing moves");
    assert.strictEqual(clean(run("ZDrivePosition")).problems.length, 0);
  },
  "a line of no length gets a note; the event is still there": function () {
    var r = clean(run(HEAD + "0 0 0\n0 0 0\nWrite\n3 3 1\n3 3 1\n3 3 1\nWrite")), n = r.problems.filter(function (q) { return q.code === "zero-length"; });
    assert.strictEqual(n.length, 1, "once per job"); assert.strictEqual(n[0].level, "note"); assert.strictEqual(n[0].line, 7);
    assert.ok(/Both points/.test(n[0].message) && /nothing is written/.test(n[0].message) && /PulsedMode/.test(n[0].hint), n[0].message);
    assert.strictEqual(paths(r).length, 2); assert.strictEqual(paths(r)[0].length, 0);
    assert.strictEqual(prob(clean(run(HEAD + "0 0 0\n1 0 0\n0 0 0\nWrite")), "zero-length"), undefined, "there and back has a length");
    assert.strictEqual(prob(clean(run(HEAD + "0 0 0\n0 0 0.1\nWrite")), "zero-length"), undefined, "a line along z has a length");
    assert.strictEqual(prob(clean(run(HEAD + "PulsedMode\nExposureTime 1\n0 0 0\n0 0 0\nWrite")), "zero-length"), undefined, "two dots at one place are two exposures");
  },
  "PowerScaling 0 is said out loud": function () {
    var r = clean(run(HEAD + "PowerScaling 0\n0 0 0\n1 0 0\nWrite")), p = prob(r, "powerscaling-zero");
    assert.strictEqual(p.level, "warning"); assert.strictEqual(p.line, 5); assert.ok(/every laser power 0/.test(p.message), p.message);
    assert.strictEqual(paths(r)[0].powerMw, 0);
    assert.strictEqual(prob(clean(run("PowerScaling 1.2")), "powerscaling-zero"), undefined);
  },
  "a ScanSpeed far above every public value gets a question, once; the usual speeds get none": function () {
    var line = "0 0 0\n1 0 0\nWrite\n", head = "GalvoScanMode\nContinuousMode\nLaserPower 40\n";
    var r = clean(run(head + "ScanSpeed 1000000\n" + line + line)), n = r.problems.filter(function (q) { return q.code === "galvo-speed"; });
    assert.strictEqual(n.length, 1, "once per job"); assert.strictEqual(n[0].level, "note"); assert.strictEqual(n[0].line, 7, "where the first line is written with it");
    assert.ok(/1000 mm\/s/.test(n[0].message) && /100 mm\/s/.test(n[0].hint) && /as given/.test(n[0].hint), n[0].message + " " + n[0].hint);
    assert.strictEqual(paths(r)[0].speed, 1000000, "the speed is used as written");
    /* the number comes from the research data, not from the air */
    assert.ok(DATA.typical_values.some(function (t) { return /100 mm\/s the recommended maximum scan speed/.test(t.context); }), "data/gwl.json still holds the sentence the note rests on");
    assert.ok(DATA.typical_values.some(function (t) { return /ScanSpeed 100000/.test(t.value); }), "and a public starting value of 100000");
    [100000, 60000, 10000, 100].forEach(function (s) { assert.strictEqual(prob(clean(run(head + "ScanSpeed " + s + "\n" + line)), "galvo-speed"), undefined, "ScanSpeed " + s); });
    assert.strictEqual(prob(clean(run("ScanSpeed 1000000")), "galvo-speed"), undefined, "set and never used: nothing to ask");
    assert.strictEqual(prob(clean(run("GalvoScanMode\nPulsedMode\nExposureTime 1\nLaserPower 40\nScanSpeed 1000000\n0 0 0\nWrite")), "galvo-speed"), undefined, "PulsedMode does not use ScanSpeed");
    assert.strictEqual(prob(clean(run("PiezoScanMode\nContinuousMode\nLaserPower 40\nScanSpeed 1000000\n" + line)), "galvo-speed"), undefined, "PiezoScanMode has its own note");
  }
});

group("suggestions for an unknown name", {
  "a name is only offered when the line could be that command": function () {
    var hint = function (line) { return fails(run(line), "unknown-command").hint; };
    assert.ok(!/Did you mean/.test(hint("Foo 3")), "not 'for': " + hint("Foo 3"));
    assert.ok(!/Did you mean/.test(hint("Fir 3")), "'for' needs '=' and 'to'");
    assert.ok(/Did you mean for\?/.test(hint("fro $i = 1 to 3")));
    assert.ok(/Did you mean end\?/.test(hint("ned")));
    assert.ok(!/Did you mean end\?/.test(hint("ned 3")), "'end' takes nothing");
    assert.ok(/Did you mean Write\?/.test(hint("Wirte")));
    assert.ok(!/Did you mean Write\?/.test(hint("Wirte 5")), "Write takes nothing");
    assert.ok(/Did you mean var\?/.test(hint("vra $a = 1")));
    assert.ok(/Did you mean if\?/.test(hint("iff $a == 1")));
    assert.ok(!/Did you mean if\?/.test(hint("iff 3")), "'if' needs a comparison");
  },
  "two swapped letters count as one slip": function () {
    assert.ok(/LaserPower/.test(fails(run("Lsaerpower 30"), "unknown-command").hint));
    assert.ok(/Write/.test(fails(run("Wrtie"), "unknown-command").hint));
    assert.ok(/end/.test(fails(run("edn"), "unknown-command").hint), "also in a word of three letters");
    assert.ok(/MessageOut/.test(fails(run('MessageOtu "x"'), "unknown-command").hint));
  },
  "a short name is not bent into another": function () {
    ["Run", "Go 3", "Halt", "Fast 3"].forEach(function (l) { assert.ok(!/Did you mean/.test(fails(run(l), "unknown-command").hint), l + " -> " + fails(run(l), "unknown-command").hint); });
  }
});

group("GWL-SUBSET.md says what the code does", {
  "the table of commands that are not simulated is the list of the interpreter, word for word": function () {
    var doc = require("fs").readFileSync(path.join(__dirname, "..", "..", "assets", "lab", "GWL-SUBSET.md"), "utf8");
    var rows = {}, family = /^(Add|Mult)(ScanSpeed|LaserPower|ExposureTime|PowerScaling|LineNumber|LineDistance|UpdateRate|PointDistance|XOffset|YOffset|ZOffset)$/;
    doc.split("\n").forEach(function (l) { var m = /^\| (`[^|]+`) \| (note|warning) \| (.*) \|$/.exec(l); if (m) m[1].split(", ").forEach(function (n) { rows[n.replace(/`/g, "")] = { level: m[2], text: m[3] }; }); });
    GWL.unsupported.filter(function (u) { return u.kind === "command"; }).forEach(function (u) {
      var row = rows[u.name], p = prob(run(u.name + " 7"), "not-simulated") || prob(run(u.name), "not-simulated");
      assert.ok(row, u.name + " is missing in section 3 of GWL-SUBSET.md");
      assert.strictEqual(row.level, p.level, u.name + ": the level in the document");
      if (family.test(u.name)) assert.strictEqual(row.text.split("*the setting*").join(u.name.replace(/^(Add|Mult)/, "")), u.reason, u.name);
      else assert.strictEqual(row.text, u.reason, u.name + ": the reason in the document");
    });
    assert.strictEqual(Object.keys(rows).length, GWL.unsupported.filter(function (u) { return u.kind === "command"; }).length, "no row for a command the interpreter does not list");
  },
  "it names the codes, options and fields of this round, and the sentences that were wrong are gone": function () {
    var doc = require("fs").readFileSync(path.join(__dirname, "..", "..", "assets", "lab", "GWL-SUBSET.md"), "utf8");
    ["axis-turned", "step-limit", "event-limit", "unknown-command-skipped", "comma-separator", "semicolon", "two-statements", "percent-comment", "bad-minus", "piezogoto-start", "piezogoto-shift",
     "piezogoto-z", "zero-length", "powerscaling-zero", "zdriveposition-value", "point-sign", "interface-resets-zdrive", "interface-negative", "include-missing", "endless-loop",
     "lenient: true", "maxSteps: 10000000", "maxWork: 600000000", "600 000 000 characters", "galvo-speed", "maxPoints: 2000000", "invertZAxis", "usesZDrive", "axisTurned", "routine: true", "`written`", "`away`", "`wanted`", "mainLine, code",
     "atFirstExposure", "`whole`", "`events.whole`", "maxCountMs", "afterStop: true", "`more`", "`zOffset`", "`interfaceAt`", "`turned: true`", "for the 25x objective"
    ].forEach(function (w) { assert.ok(doc.indexOf(w) >= 0, "GWL-SUBSET.md does not mention " + w); });
    ["stops the job before it starts", "too-many-steps", "too-many-events", "after 2 000 000 steps", "maxSteps: 2000000", "is never mirrored", "invertz-mismatch", "zdrive-direction", "Old or single-source"
    ].forEach(function (w) { assert.ok(doc.indexOf(w) < 0, "GWL-SUBSET.md still says: " + w); });
    /* every code the document names in backticks with a hyphen is one the interpreter can give (checked against the source) */
    var src = require("fs").readFileSync(path.join(__dirname, "..", "..", "assets", "lab", "gwl.js"), "utf8");
    (doc.slice(doc.indexOf("## 5. Messages"), doc.indexOf("## 6. For builders")).match(/`[a-z]+(?:-[a-z]+)+`/g) || []).forEach(function (c) {
      assert.ok(src.indexOf('"' + c.replace(/`/g, "") + '"') >= 0, "section 5 names the code " + c + ", which the interpreter does not have");
    });
  },
  "what the document says about an error and about a limit is what happens": function () {
    var doc = require("fs").readFileSync(path.join(__dirname, "..", "..", "assets", "lab", "GWL-SUBSET.md"), "utf8");
    /* an unknown command: the run goes up to its line and keeps what was written (the document used to say it stops before it starts) */
    var r = run(HEAD + "0 0 0\n1 0 0\nWrite\nNoSuchThing\n0 0 0\n1 0 0\nWrite");
    assert.strictEqual(r.ok, false); assert.strictEqual(paths(r).length, 1); assert.strictEqual(r.stoppedAt.line, 8);
    /* a file whose blocks do not match is not run at all */
    r = run(HEAD + "0 0 0\n1 0 0\nWrite\nvar $i = 0\nfor $i = 1 to 2\nLaserPower 3");
    assert.strictEqual(r.ok, false); assert.strictEqual(r.events.length, 0);
    /* a unit after a blank is bad-number, as section 5 says */
    fails(run("ScanSpeed 10000 um/s"), "bad-number", 1); fails(run("ScanSpeed 100um"), "bad-number", 1);
    /* the default limits are the numbers of the document */
    assert.ok(/10 000 000 steps/.test(prob(run("var $i = 0\nfor $i = 0 to 1e12\nend"), "step-limit").message) && doc.indexOf("10 000 000 steps") > 0);
    assert.ok(/200 000 lines, moves and messages/.test(prob(run('var $i = 0\nfor $i = 0 to 1e12\nMessageOut "x"\nend'), "event-limit").message) && doc.indexOf("200 000 events") > 0);
    assert.ok(doc.indexOf("2 000 000 points") > 0, "the point budget of the document is the one of the test above");
  }
});

/* ---------- summary ---------- */
console.log("");
/* ---------- a job larger than the simulator keeps: the count of the whole job; what the events say about z ---------- */
group("limits: beyond the limit the run goes on and counts the whole job (result.whole)", {
  "the time with the laser on is rounded as a whole: 2 h 59.7 min is 3 h 0 min, and below ten minutes the seconds are given": function () {
    var job = function (speed) { return HEAD + "ScanSpeed " + speed + "\nvar $i = 0\nfor $i = 1 to 100\n0 $i 0\n5 $i 0\nWrite\nend"; };
    var text = function (seconds) { return /with the laser on for ([^.]+)\.$/.exec(limited(run(job(500 / seconds), { limits: { maxEvents: 50 } }), "event-limit").message)[1]; };
    assert.strictEqual(text(10782), "3 h 0 min"); assert.strictEqual(text(10080), "2 h 48 min"); assert.strictEqual(text(200), "3 min 20 s"); assert.strictEqual(text(120), "2 min");
    assert.strictEqual(text(95), "1 min 35 s"); assert.strictEqual(text(89), "89 s"); assert.strictEqual(text(1500), "25 min"); assert.strictEqual(text(172800 + 23.6 * 3600), "3 days 0 h");
  },
  "with the limits of the page: a job of twice the lines it keeps is counted to its end": function () {
    var r = run(HEAD + "var $i = 0\nfor $i = 1 to 400000\n0 0 1\n5 0 1\nWrite\nend"), p = limited(r, "event-limit"), w = r.whole;
    assert.strictEqual(w.complete, true, "the count has time for a job of this size");
    assert.strictEqual(w.paths, 400000); assert.strictEqual(w.drawn.paths, paths(r).length);
    assert.ok(Math.abs(w.drawn.share - paths(r).length / 400000) < 1e-9);
    assert.ok(/That is the first 50 % of the job by path length; it ends 1 µm above the glass\. The whole job writes 400 000 lines \(2 m of path\), with the laser on for 3 min 20 s\.$/.test(p.message), p.message);
  },
  "the message says how far the picture goes and what the whole job writes": function () {
    var r = run(HEAD + "var $i = 0\nfor $i = 1 to 100\n0 $i 0\n1 $i 0\nWrite\nend\nLaserPower 77", { limits: { maxEvents: 50 } });
    var p = limited(r, "event-limit"), w = r.whole, at = r.stoppedAt.line, n = paths(r).length;
    assert.ok(new RegExp("^The simulator stops here, at line " + at + ", in pass " + (n + 1) + " of 100 of the loop that starts on line 6: the job has more than the 50 lines, moves and messages it keeps\\. You see the job up to this point\\. " +
      "That is the first " + n + " % of the job by path length; it ends on the glass\\. The whole job writes 100 lines \\(100 µm of path\\), with the laser on for \\d+ ms\\.$").test(p.message), p.message);
    assert.ok(/limit of this page, not a fault of the job and not a limit of the machine/.test(p.hint) && /run that part on its own/.test(p.hint), p.hint);
    assert.deepStrictEqual([w.complete, w.paths, w.dots, w.points, w.stagePositions, w.error], [true, 100, 0, 200, 1, null]); near(w.pathLength, 100);
    assert.deepStrictEqual([w.drawn.paths, w.drawn.points, w.drawn.stagePositions, w.drawn.top, w.drawn.height], [n, 2 * n, 1, 0, 0]); near(w.drawn.share, n / 100); near(w.drawn.pathLength, n);
    assert.strictEqual(at, 9, "the Write of the loop (HEAD has four lines, the loop starts on line 6)");
    assert.deepStrictEqual(w.drawn.loops, [{ line: 6, file: null, pass: n + 1, of: 100 }]);
    assert.deepStrictEqual(w.bounds, [[0, 1, 0], [1, 100, 0]]);
  },
  "the result describes the part that is shown: events, statistics, settings and variables stop at the limit": function () {
    var r = run(HEAD + "var $i = 0\nfor $i = 1 to 100\n0 $i 0\n1 $i 0\nWrite\nend\nLaserPower 77\nMessageOut \"late\"", { limits: { maxEvents: 50 } });
    assert.strictEqual(r.ok, true); assert.strictEqual(r.events.length, 50);
    assert.strictEqual(r.stats.paths, paths(r).length); assert.strictEqual(r.variables.i, paths(r).length + 1);
    assert.notStrictEqual(r.settings.LaserPower, 77, "a setting made beyond the limit is not in the result");
    assert.ok(r.log.every(function (l) { return !/late/.test(l.text || l); }), "no message from beyond the limit");
    assert.strictEqual(run(HEAD + "0 0 0\n1 0 0\nWrite").whole, null, "a job within the limits has no count of its own");
    /* the kept events carry the count too (not enumerable), for whoever plans them; a job within the limits has none */
    assert.strictEqual(r.events.whole, r.whole); assert.ok(r.whole && Object.keys(r.events).indexOf("whole") < 0);
    assert.strictEqual(run(HEAD + "0 0 0\n1 0 0\nWrite").events.whole, undefined);
  },
  "a limit met inside an included file names the file, and the pass of both loops": function () {
    var r = run(HEAD + "var $k = 0\nfor $k = 1 to 3\ninclude part.gwl\nend", { files: { "part.gwl": "var $i = 0\nfor $i = 1 to 40\n0 $i 0\n1 $i 0\nWrite\nend" }, limits: { maxEvents: 60 } });
    var p = limited(r, "event-limit");
    assert.ok(/^The simulator stops here, at line 5 of part\.gwl, in pass 2 of 3 of the loop that starts on line \d+ of the main script and pass \d+ of 40 of the loop that starts on line 2 of part\.gwl: /.test(p.message), p.message);
    assert.strictEqual(r.stoppedAt.file, "part.gwl"); assert.strictEqual(r.stoppedAt.line, 5); assert.ok(r.stoppedAt.mainLine > 5, "mainLine is the include line of the main script");
    assert.deepStrictEqual(r.whole.drawn.loops.map(function (l) { return [l.file, l.pass, l.of]; }), [[null, 2, 3], ["part.gwl", r.whole.drawn.loops[1].pass, 40]]);
    assert.deepStrictEqual([r.whole.complete, r.whole.paths], [true, 120]);
  },
  "stage positions: the message says at which one the picture ends": function () {
    var r = run(HEAD + "var $k = 0\nvar $i = 0\nfor $k = 1 to 10\nfor $i = 1 to 20\n0 $i 2\n1 $i 2\nWrite\nend\nMoveStageX 50\nend", { limits: { maxEvents: 70 } });
    var p = limited(r, "event-limit");
    assert.ok(/; it ends 2 µm above the glass, at stage position \d of 10\. The whole job writes 200 lines \(200 µm of path\) at 10 stage positions, with the laser on for /.test(p.message), p.message);
    assert.deepStrictEqual([r.whole.stagePositions, r.whole.complete], [10, true]);
  },
  "an error beyond the part that is shown is told as that, and the picture stays": function () {
    var r = run(HEAD + "var $i = 0\nfor $i = 1 to 100\n0 $i 0\n1 $i 0\nWrite\nend\nvar $a = 1 / 0\nLaserPower 88", { limits: { maxEvents: 50 } });
    var p = limited(r, "event-limit"), e = prob(r, "division-by-zero");
    assert.strictEqual(r.ok, true, "the part that is shown has no error");
    assert.ok(e && e.level === "warning" && e.afterStop === true && /^Further on, beyond the part that is shown, the job has an error: /.test(e.message), JSON.stringify(e));
    assert.ok(/The rest of the job was only counted, and the count ended at an error further on \(see its message\): the job writes at least 100 lines/.test(p.message) && /so you see at most the first \d+ % of it by path length/.test(p.message), p.message);
    assert.deepStrictEqual([r.whole.complete, r.whole.paths, r.whole.error.code, r.whole.error.line], [false, 100, "division-by-zero", e.line]);
  },
  "a loop that never ends: the count has a limit of its own, and the numbers are called lower bounds": function () {
    var t = Date.now(), r = run(HEAD + "var $i = 0\nfor $i = 1 to 1e12\n0 0 0\n1 0 0\nWrite\nend", { limits: { maxEvents: 100, maxCountMs: 40 } }), p = limited(r, "event-limit");
    assert.ok(Date.now() - t < 5000, "the count took " + (Date.now() - t) + " ms");
    assert.ok(/The rest of the job was only counted, and the count ended before the end of the job \(it has a limit of time and steps of its own\): the job writes at least [\d\u00a0 ]+ lines/.test(p.message) && /with the laser on for at least /.test(p.message) && /so you see at most the first /.test(p.message), p.message);
    assert.ok(r.whole.complete === false && r.whole.paths > r.whole.drawn.paths && r.whole.drawn.paths === paths(r).length);
    // the step limit ends the count as well (five times the steps of the run)
    r = run(HEAD + "var $i = 0\nfor $i = 1 to 1e12\n0 0 0\n1 0 0\nWrite\nend", { limits: { maxEvents: 100, maxSteps: 2000, maxCountMs: 60000 } });
    assert.ok(r.whole.complete === false && r.stats.steps <= 2001 && r.whole.paths < 5 * 2000, JSON.stringify([r.stats.steps, r.whole.paths]));
  },
  "points that are never written: nothing to count, and the message stays short": function () {
    var r = run(HEAD + "var $i = 0\nfor $i = 0 to 1e12\n$i 0 0\nend", { limits: { maxPoints: 1000 } }), p = limited(r, "event-limit");
    assert.ok(/the job has more than the 1 000 points it keeps\. You see the job up to this point\.$/.test(p.message), p.message);
    assert.deepStrictEqual([r.whole.paths, r.whole.dots, r.whole.bounds], [0, 0, null]);
  },
  "point exposures are counted as points": function () {
    var r = run(HEAD.replace("ContinuousMode", "PulsedMode\nExposureTime 2") + "var $i = 0\nfor $i = 1 to 100\n$i 0 0\nWrite\nend", { limits: { maxEvents: 40 } }), p = limited(r, "event-limit");
    assert.ok(/That is the first \d+ % of the job; it ends on the glass\. The whole job writes 100 points, with the laser on for 200 ms\./.test(p.message), p.message);
    assert.deepStrictEqual([r.whole.dots, r.whole.paths, r.whole.complete], [100, 0, true]);
  },
  "the step limit names the file it was met in": function () {
    var r = run("LaserPower 30\ninclude part.gwl", { files: { "part.gwl": "var $i = 0\nfor $i = 0 to 1e9\nLaserPower 1\nend" }, limits: { maxSteps: 500 } });
    assert.ok(/^The simulator stops here, at line \d of part\.gwl/.test(limited(r, "step-limit").message), limited(r, "step-limit").message);
  }
});

group("a line or a point with power 0 is a move with the laser off: it is counted apart (stats.dark), not as written", {
  "one line written, one drawn with the laser off": function () {
    var r = clean(run("LaserPower 50\nScanSpeed 10000\n0 0 0\n5 0 0\nWrite\nLaserPower 0\n0 1 0\n5 1 0\nWrite"));
    assert.strictEqual(paths(r).length, 2, "both stay events: the focus travels both");
    assert.deepStrictEqual([r.stats.paths, r.stats.dots, r.stats.dark, r.stats.pathLength, r.stats.points], [1, 0, 1, 5, 4]);
    r = clean(run("LaserPower 0\nScanSpeed 10000\n0 0 0\n5 0 0\nWrite"));
    assert.deepStrictEqual([r.stats.paths, r.stats.dark, r.stats.pathLength], [0, 1, 0], "nothing is written");
    r = clean(run("PowerScaling 0\nLaserPower 50\nPulsedMode\nExposureTime 1\n0 0 0\nWrite\nPowerScaling 1\n1 0 0\nWrite"));
    assert.deepStrictEqual([r.stats.dots, r.stats.dark, r.stats.points], [1, 1, 2]);
  },
  "a power for each point: the line counts when any of them is above 0, and its length is that of the parts with the laser on": function () {
    var r = clean(run("ScanSpeed 10000\nLaserPower 40\n0 0 0 40\n2 0 0 40\n2 0 0 0\n6 0 0 0\n6 0 0 40\n9 0 0 40\nWrite\n0 1 0 0\n9 1 0 0\nWrite"));
    assert.deepStrictEqual([r.stats.paths, r.stats.dark], [1, 1]); near(r.stats.pathLength, 5);
  },
  "the count of a whole job beyond the limit goes by the same rule as the part that is kept": function () {
    var src = "ScanSpeed 10000\nExposureTime 2\nLineDistance 500\nvar $i = 0\nfor $i = 1 to 20\nGalvoScanMode\nContinuousMode\nLaserPower 50\n0 $i 0\n5 $i 0\nWrite\nLaserPower 0\n0 $i 90\n5 $i 90\nWrite\n" +
      "0 $i 0 50\n2 $i 0 50\n2 $i 0 0\n7 $i 0 0\nWrite\nLaserPower 50\nLineNumber 3\n0 $i 1\n5 $i 1\nWrite\nLaserPower 0\n0 $i 1\n5 $i 1\nWrite\nLineNumber 1\nPulsedMode\n1 $i 2 50\n1 $i 95 0\nWrite\nend";
    // by hand, for each of the 20 passes: lines 1 + 1 (its first 2 µm) + 3 with the laser on, 1 + 3 with it off; one point on, one off
    var all = clean(run(src)).stats, part = run(src, { limits: { maxEvents: 40 } }), w = part.whole;
    assert.deepStrictEqual([all.paths, all.dots, all.dark], [100, 20, 100]); near(all.pathLength, 20 * (5 + 2 + 15));
    assert.ok(w.complete && w.drawn.paths < 100 && w.drawn.dark > 0 && w.drawn.dark < 100, JSON.stringify(w));
    assert.deepStrictEqual([w.paths, w.dots, w.dark, w.points], [100, 20, 100, all.points]); near(w.pathLength, all.pathLength);
    near(w.writeSeconds, 20 * (22 / 10000 + 0.002));
    assert.strictEqual(w.bounds[1][2], 2, "the lines and points at 90 and 95 µm are not written");
    assert.deepStrictEqual([w.drawn.paths, w.drawn.dark], [part.stats.paths, part.stats.dark]);
    assert.ok(/The whole job writes 100 lines \(440 µm of path\) and 20 points/.test(prob(part, "event-limit").message), prob(part, "event-limit").message);
  }
});

group("events: what the script said about z travels with every exposure (turned, invertZAxis, zOffset, interfaceAt)", {
  "a job with x and z turned": function () {
    var r = run("InvertZAxis 0\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0.5\nZOffset 3\n0 0 0\n5 0 0\nWrite\nPulsedMode\nExposureTime 1\n1 1 0\nWrite", { machine: { configuration: "dip-in" } });
    var p = paths(r)[0], d = dots(r)[0];
    assert.deepStrictEqual([p.turned, p.invertZAxis, p.zOffset, p.interfaceAt], [true, 0, 3, 0.5]);
    assert.deepStrictEqual([d.turned, d.invertZAxis, d.zOffset, d.interfaceAt], [true, 0, 3, 0.5]);
    near(p.points[0][2], 0.5 - 3);                          // the height: (z-drive + FindInterfaceAt) - (z + ZOffset)
  },
  "a job whose InvertZAxis fits the objective says nothing it does not use": function () {
    var r = run("InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\n0 0 0\n5 0 0\nWrite\nZOffset -0.5\n0 1 1\n5 1 1\nWrite\nFindInterfaceAt -2\n0 2 1\n5 2 1\nWrite", { machine: { configuration: "dip-in" } });
    var p = paths(r);
    assert.deepStrictEqual([p[0].turned, p[0].invertZAxis, p[0].zOffset, p[0].interfaceAt], [undefined, undefined, undefined, undefined]);
    assert.deepStrictEqual([p[1].turned, p[1].zOffset], [undefined, -0.5]);
    assert.strictEqual(p[2].interfaceAt, undefined, "a negative FindInterfaceAt value is not used where the axes are not turned");
  },
  "the other way round: oil immersion with 1": function () {
    var r = run("InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\nZOffset 1\n0 0 0\n5 0 0\nWrite", { machine: { configuration: "oil" } });
    assert.deepStrictEqual([paths(r)[0].turned, paths(r)[0].invertZAxis, paths(r)[0].zOffset], [true, 1, 1]);
  },
  "the note on a fast galvo speed says which objective its source is about": function () {
    var p = prob(run("InvertZAxis 1\nLaserPower 50\nScanSpeed 150000\n0 0 0\n5 0 0\nWrite"), "galvo-speed");
    assert.ok(p && p.level === "note" && /calls 100 mm\/s \(ScanSpeed 100000\) the recommended maximum scan speed for the 25x objective; for the other objectives no public value was found/.test(p.hint), JSON.stringify(p));
  }
});

console.log(passed + " passed, " + failed + " failed");
if (failed) {
  failures.slice(0, 5).forEach(function (f) { console.log("\n" + f.group + " / " + f.test + "\n" + (f.error && f.error.stack ? f.error.stack.split("\n").slice(0, 6).join("\n") : f.error)); });
  process.exit(1);
}
