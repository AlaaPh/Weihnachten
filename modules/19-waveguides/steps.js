/* The GWL scripts of module 16, "Build it in GWL": a waveguide array built up from one line.
 * Each step is a complete job for the print lab. In the texts below a line that starts with "+" is
 * new or changed against the step before; the sign is taken off before the script runs.
 *
 *   WaveguideSteps  [{ id, tab, title, lesson, script, changed: [line numbers],
 *                     change: { from, to, say } one edit to try and what it does, why: [paragraphs] }]
 *
 * Sizes marked STATED are from doi:10.1088/1367-2630/aa7c82; the rest is chosen for the picture.
 * Works in the browser and in node (tools/qa/test-modules-e.js runs every script in the simulator).
 */
(function (root) {
  "use strict";
  const HEAD = [
    "GalvoScanMode",
    "ContinuousMode",
    "PowerScaling 1.0",
    "InvertZAxis 1          % dip-in: z counts away from the glass",
    "LaserPower 50",
    "ScanSpeed 10000",
    "",
  ];
  const steps = [
    { id: "core", tab: "One core", title: "One core is one line", lesson: "wg-line",
      text: [
        "% 1: one core, one line along z",
      ].concat(HEAD, [
        "+0 0 0                  % x y z: a point on the glass",
        "+0 0 6                  % 6 µm away from the glass",
        "+Write                  % expose the line between them",
      ]),
      change: { from: "LaserPower 50", to: "LaserPower 25", say: "Nothing is left. At 25 % the dose stays below the threshold of the resist." },
      why: [
        "A waveguide is long and thin, and the light runs along it. Here it runs along z, away from the glass. So the simplest core is one line along z: two points and a Write.",
        "Look at the result: the simulator gives a line about 0.27 µm wide. The cores of the published sample are 0.74 µm wide. The next step makes the core thicker.",
      ] },
    { id: "thick", tab: "Thicker", title: "A core with a stated radius", lesson: "wg-line",
      text: [
        "% 2: a core of radius 0.37 µm, a bundle of lines",
      ].concat(HEAD, [
        "+var $radius = 0.37     % STATED: radius of the core, µm",
        "+var $line = 0.13       % half the width of one line, µm",
        "+var $height = 6",
        "+var $pi = 3.14159265",
        "+var $r = $radius - $line",
        "+var $x = 0",
        "+var $y = 0",
        "+var $i = 0",
        "",
        "0 0 0                  % the middle of the bundle",
        "+0 0 $height",
        "Write",
        "+for $i = 0 to 7        % eight lines around it",
        "+  set $x = $r * cos($i * $pi / 4)",
        "+  set $y = $r * sin($i * $pi / 4)",
        "+  $x $y 0",
        "+  $x $y $height",
        "+  Write",
        "+end",
      ]),
      change: { from: "$radius = 0.37", to: "$radius = 0.8", say: "The eight lines stand apart from the middle one. A wide core needs more lines, or it is a cage and not a rod." },
      why: [
        "The sizes now stand at the top as variables. To change the core you change one number, not every point.",
        "The loop runs eight times. sin and cos put the eight lines on a circle. The circle is a little smaller than the core, because every line also has a width of its own.",
        "The lines are close together, so they grow into one rod.",
      ] },
    { id: "row", tab: "A row", title: "A row of cores from a loop", lesson: "wg-row",
      text: [
        "% 3: a row of cores",
      ].concat(HEAD, [
        "+var $spacing = 1.65    % STATED: from core to core, µm",
        "+var $cols = 4          % how many cores",
        "var $radius = 0.37     % STATED: radius of a core, µm",
        "var $line = 0.13       % half the width of one line, µm",
        "var $height = 6",
        "var $pi = 3.14159265",
        "var $r = $radius - $line",
        "+var $cx = 0            % where the present core stands",
        "var $x = 0",
        "var $y = 0",
        "var $i = 0",
        "+var $k = 0",
        "",
        "+for $k = 0 to $cols - 1",
        "+  set $cx = ($k - ($cols - 1) / 2) * $spacing",
        "+  $cx 0 0",
        "+  $cx 0 $height",
        "  Write",
        "  for $i = 0 to 7",
        "+    set $x = $cx + $r * cos($i * $pi / 4)",
        "    set $y = $r * sin($i * $pi / 4)",
        "    $x $y 0",
        "    $x $y $height",
        "    Write",
        "  end",
        "+end",
      ]),
      change: { from: "$spacing = 1.65", to: "$spacing = 0.7", say: "The cores touch and grow into one wall. The spacing must be larger than the diameter of a core." },
      why: [
        "The core of step 2 now stands inside a second loop. $k counts the cores: 0, 1, 2, 3.",
        "$cx is the place of the present core. The part ($cols - 1) / 2 puts the middle of the row at x = 0, the middle of the scan field.",
        "$spacing is the number that decides how fast light hops from core to core. It is the slider of the first picture on this page.",
      ] },
    { id: "honeycomb", tab: "Honeycomb", title: "A honeycomb from two loops", lesson: "wg-honeycomb",
      text: [
        "% 4: a honeycomb of cores",
      ].concat(HEAD, [
        "var $spacing = 1.65    % STATED: from core to core, µm",
        "var $cols = 4          % cores along x",
        "+var $rows = 3          % zigzag rows along y",
        "var $radius = 0.37     % STATED: radius of a core, µm",
        "var $line = 0.13       % half the width of one line, µm",
        "var $height = 6",
        "var $pi = 3.14159265",
        "var $r = $radius - $line",
        "+var $dx = $spacing * sqrt(3) / 2   % from core to core along x",
        "+var $dy = $spacing * 1.5           % from row to row",
        "+var $zig = 0           % up or down: the zigzag",
        "var $cx = 0            % where the present core stands",
        "+var $cy = 0",
        "var $x = 0",
        "var $y = 0",
        "var $i = 0",
        "var $k = 0",
        "+var $m = 0",
        "",
        "+for $m = 0 to $rows - 1",
        "  for $k = 0 to $cols - 1",
        "+    set $zig = (1 - 2 * mod($k + $m, 2)) * $spacing / 4",
        "+    set $cx = ($k - ($cols - 1) / 2) * $dx",
        "+    set $cy = ($m - ($rows - 1) / 2) * $dy + $zig",
        "+    $cx $cy 0",
        "+    $cx $cy $height",
        "    Write",
        "    for $i = 0 to 7",
        "      set $x = $cx + $r * cos($i * $pi / 4)",
        "+      set $y = $cy + $r * sin($i * $pi / 4)",
        "      $x $y 0",
        "      $x $y $height",
        "      Write",
        "    end",
        "  end",
        "+end",
      ]),
      change: { from: "$rows = 3", to: "$rows = 2", say: "Eight cores instead of twelve. The array is still centred, because every place is computed from $rows." },
      why: [
        "One more loop, $m, repeats the row. In a honeycomb every core inside the array has three neighbours, all at the distance $spacing.",
        "mod($k + $m, 2) is 0 for one core and 1 for the next. So $zig moves the cores up and down in turn, and a straight row becomes a zigzag row.",
        "$dx and $dy follow from the geometry of a hexagon. Because they are computed from $spacing, one number still scales the whole array.",
      ] },
    { id: "helix", tab: "Helix", title: "Every core turns: a helix", lesson: "wg-helix",
      text: [
        "% 5: a honeycomb of helical cores",
      ].concat(HEAD, [
        "var $spacing = 1.65    % STATED: from core to core, µm",
        "var $cols = 4          % cores along x",
        "var $rows = 3          % zigzag rows along y",
        "var $radius = 0.37     % STATED: radius of a core, µm",
        "var $line = 0.13       % half the width of one line, µm",
        "+var $helixR = 0.36     % STATED: radius of the helix, µm",
        "+var $pitch = 6         % CHOSEN: one turn, µm. The sample: 72",
        "+var $n = 24            % points per turn",
        "var $height = 6",
        "var $pi = 3.14159265",
        "var $r = $radius - $line",
        "var $dx = $spacing * sqrt(3) / 2   % from core to core along x",
        "var $dy = $spacing * 1.5           % from row to row",
        "var $zig = 0           % up or down: the zigzag",
        "var $cx = 0            % where the present core stands",
        "var $cy = 0",
        "var $x = 0",
        "var $y = 0",
        "+var $z = 0",
        "+var $q = 0             % how far a line is from the middle of its core",
        "var $i = 0",
        "+var $j = 0",
        "var $k = 0",
        "var $m = 0",
        "",
        "for $m = 0 to $rows - 1",
        "  for $k = 0 to $cols - 1",
        "    set $zig = (1 - 2 * mod($k + $m, 2)) * $spacing / 4",
        "    set $cx = ($k - ($cols - 1) / 2) * $dx",
        "    set $cy = ($m - ($rows - 1) / 2) * $dy + $zig",
        "+    for $i = 0 to 8                % the ninth line is the middle",
        "+      set $q = $r * min(1, 8 - $i)",
        "+      for $j = 0 to $n * $height / $pitch",
        "+        set $z = $j * $pitch / $n",
        "+        set $x = $cx + $q * cos($i * $pi / 4) + $helixR * cos(2 * $pi * $z / $pitch)",
        "+        set $y = $cy + $q * sin($i * $pi / 4) + $helixR * sin(2 * $pi * $z / $pitch)",
        "+        $x $y $z",
        "+      end",
        "      Write",
        "    end",
        "  end",
        "end",
      ]),
      change: { from: "$helixR = 0.36", to: "$helixR = 0", say: "The cores are straight again. A helix of radius 0 is a straight line, so one script writes both arrays." },
      why: [
        "The machine knows only straight pieces between points. A helix is many short pieces: the new loop $j climbs in z and adds a circle of radius $helixR to x and y.",
        "All cores get the same circle at the same height. So they turn together, and the distance between neighbours stays the same all the way.",
        "The turn is squeezed here so that you can see it. In the published sample one turn takes 72 µm and the array is 6.5 turns high. The middle line of the bundle now runs in the same loop: for $i = 8 the distance $q is 0.",
      ] },
    { id: "inverse", tab: "The inverse", title: "Turn it round: a block with one channel", lesson: "wg-channel",
      text: [
        "% 6: the inverse, a block that leaves one core empty",
      ].concat(HEAD, [
        "var $radius = 0.37     % STATED: radius of the channel, µm",
        "+var $grow = 0.11       % the ring lies this far outside the wall, µm",
        "+var $half = 1.3        % half the width of the block, µm",
        "+var $low = -$half",
        "+var $layers = 12",
        "+var $slice = 0.3       % distance of the layers, µm",
        "+var $lines = 13        % steps from line to line, 0.2 µm each",
        "var $pi = 3.14159265",
        "+var $ring = $radius + $grow",
        "+var $gap = 0           % half the gap in the present line",
        "+var $left = 0",
        "var $x = 0",
        "var $y = 0",
        "var $z = 0",
        "var $i = 0",
        "+var $l = 0",
        "",
        "+for $l = 0 to $layers - 1         % layer by layer",
        "+  set $z = 0.1 + $l * $slice",
        "+  for $i = 0 to 24                % the ring around the channel",
        "+    set $x = $ring * cos($i * $pi / 12)",
        "+    set $y = $ring * sin($i * $pi / 12)",
        "+    $x $y $z",
        "+  end",
        "+  Write",
        "+  for $i = 0 to $lines            % the filling",
        "+    set $y = $low + $i * 2 * $half / $lines",
        "+    $low $y $z",
        "+    if abs($y) < $ring            % this line meets the channel:",
        "+      set $gap = sqrt($ring * $ring - $y * $y)",
        "+      set $left = -$gap",
        "+      $left $y $z                 % stop at the ring ...",
        "+      Write",
        "+      $gap $y $z                  % ... and go on behind it",
        "+    end",
        "+    $half $y $z",
        "+    Write",
        "+  end",
        "+end",
      ]),
      change: { from: "$grow = 0.11", to: "$grow = 0", say: "The channel is too narrow now. The hardened line reaches into it on all sides." },
      why: [
        "Now the idea is turned round. The laser writes everything except the core. What was a rod is now an empty channel, and the block around it is solid.",
        "The block is written in layers. In each layer the ring draws a clean round wall. The filling is a set of parallel lines, 0.2 µm apart.",
        "A line that meets the channel must stop at the ring and go on behind it. Where to stop follows from the circle: half the gap is the root of $ring² − $y².",
        "The ring lies 0.11 µm outside the wall, because the written line has a width. The channel then comes out at the radius you asked for.",
        "The channel ends on the glass, so its lower end is shut. Step 7 lifts the block and opens it.",
      ] },
    { id: "block", tab: "The block", title: "The hollow waveguide block", lesson: "wg-block", text: null,
      why: [
        "The whole job: steps 4, 5 and 6 together. Two loops place twelve channels on the honeycomb, the helix moves them all from layer to layer, and every line of the filling stops at every ring it meets.",
        "Two parts are new. A grid of bars under the block keeps the lower ends open, so the developer can get out and a liquid can get in later. A small fin at one corner marks channel 1.",
        "The block is a short section: 5 µm of 468 µm. Over such a short way a channel leans by only about 0.16 µm, so you cannot see the helix here.",
        "After development the channels are empty. They guide no light yet. They must be filled first, and that is the next module.",
      ] },
  ];
  steps.forEach(function (s) {
    if (!s.text) return;
    s.changed = [];
    s.script = s.text.map(function (l, i) { if (l[0] !== "+") return l; s.changed.push(i + 1); return l.slice(1); }).join("\n") + "\n";
  });
  // the small job of the part "One block, two laser powers": one channel, circles around it, the last four stronger
  steps.twoPowers = `% one block, two powers: weak near the channel, a strong ring outside
GalvoScanMode
ContinuousMode
PowerScaling 1.0
InvertZAxis 1          % dip-in: z counts away from the glass
ScanSpeed 10000

var $inside = 38       % power near the channel, %
var $frame = 1.25      % the ring gets this many times more
var $outside = $inside * $frame
var $power = $inside
var $pi = 3.14159265
var $r = 0
var $x = 0
var $y = 0
var $z = 0
var $l = 0
var $c = 0
var $i = 0

for $l = 0 to 9                  % layer by layer
  set $z = 0.1 + $l * 0.3
  for $c = 0 to 10               % circles, from the channel outwards
    set $r = 0.48 + $c * 0.2
    set $power = $inside
    if $c > 6                    % the last four circles are the ring
      set $power = $outside
    end
    LaserPower $power
    for $i = 0 to 36
      set $x = $r * cos($i * $pi / 18)
      set $y = $r * sin($i * $pi / 18)
      $x $y $z
    end
    Write
  end
end
`;
  if (typeof module === "object" && module.exports) module.exports = steps; else root.WaveguideSteps = steps;
})(typeof window !== "undefined" ? window : globalThis);
