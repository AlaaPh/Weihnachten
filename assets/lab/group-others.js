/* DLWGroup, second part: guides on glass, photonic crystals, potentials for light, calibration surfaces.
 *
 * Structures of the group of G. von Freymann as teaching jobs for the print lab. The rules of the list and
 * the meaning of every field: assets/lab/group.js. Tests: node tools/lab/test-group-others.js.
 *
 * Every job is newly written for this site from published numbers. None is a file of the group.
 * What is real in the jobs: the sizes, unless a comment says "chosen". What is not: the laser powers. They are
 * the simulator's own. Its lines have another width and height than those of a real machine, so a job may
 * need more lines than the paper did. The simulator hardens polymer on glass: it knows no light in the finished
 * part, no mirror, and only one resist of its kind (IP-Dip).
 *
 * Every job of a part on glass says FindInterfaceAt 0, so that z counts from the glass; the comment under it names the
 * 0.5 that a print takes. The parts on a mirror are thinner than that and stay at 0.
 *
 * Left out, with the reason: the box potential of the paper of 2025 (a flat plate, 10 µm wide and 0.5 µm high: its picture
 * says nothing); the pair of lines of E. H. Waller and G. von Freymann (Polymers 8, 297 (2016)).
 * They measured how a fresh line makes its neighbour wider, over 0.4 to 1 µm. The cause is diffusion, and the
 * simulator has none (assets/lab/MODEL.md, section 6): both lines would come out alike, and the test would show nothing.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) { module.exports = require("./group.js"); factory(module.exports); }
  else factory(root.DLWGroup);
})(typeof self !== "undefined" ? self : this, function (G) {
  "use strict";
  if (!G) throw new Error("group-others.js needs group.js before it");

  // ---------------------------------------------------------------- the sources
  var LANDOWSKI_2017 = { names: "A. Landowski, D. Zepp, S. Wingerter, G. von Freymann, A. Widera", title: "Direct laser written polymer waveguides with out of plane couplers for optical chips", venue: "APL Photonics 2", year: 2017, url: "https://doi.org/10.1063/1.4994806" };
  var LANDOWSKI_2020 = { names: "A. Landowski, J. Gutsche, S. Guckenbiehl, M. Schönberg, G. von Freymann, A. Widera", title: "Coherent remote control of quantum emitters embedded in polymer waveguides", venue: "APL Photonics 5", year: 2020, url: "https://doi.org/10.1063/1.5124618" };
  var JOERG_2022 = { names: "C. Jörg, S. Vaidya, J. Noh, A. Cerjan, S. Augustine, G. von Freymann, M. C. Rechtsman", title: "Observation of quadratic (charge-2) Weyl point splitting in near-infrared photonic crystals", venue: "Laser & Photonics Reviews 16", year: 2022, url: "https://doi.org/10.1002/lpor.202100452" };
  var VAIDYA_2020 = { names: "S. Vaidya, J. Noh, A. Cerjan, C. Jörg, G. von Freymann, M. C. Rechtsman", title: "Observation of a charge-2 photonic Weyl point in the infrared", venue: "Physical Review Letters 125, 253902", year: 2020, url: "https://doi.org/10.1103/PhysRevLett.125.253902" };
  var CERJAN_2021 = { names: "A. Cerjan, C. Jörg, S. Vaidya, S. Augustine, W. A. Benalcazar, C. W. Hsu, G. von Freymann, M. C. Rechtsman", title: "Observation of bound states in the continuum embedded in symmetry bandgaps", venue: "Science Advances 7, eabk1117", year: 2021, url: "https://doi.org/10.1126/sciadv.abk1117" };
  var HERING_2020 = { names: "J. Hering", title: "Von der STED inspirierten Zwei-Photonen Laserlithographie zur industriellen Metrologie", venue: "Doctoral thesis, TU Kaiserslautern", year: 2020, url: "https://d-nb.info/1205735437/34" };
  var WALLER_2012 = { names: "E. H. Waller, M. Renner, G. von Freymann", title: "Active aberration- and point-spread-function control in direct laser writing", venue: "Optics Express 20, 24949", year: 2012, url: "https://doi.org/10.1364/OE.20.024949" };
  var SCHULZ_2025 = { names: "J. Schulz, K. Karkihalli Umesh, S. Enns, F. Vewinger, G. von Freymann", title: "3D micro-printing: An enabling technique for arbitrary potential landscapes for photonic quantum-gases", venue: "arXiv preprint 2510.21444", year: 2025, url: "https://doi.org/10.48550/arXiv.2510.21444" };
  var KARKIHALLI_2024 = { names: "K. Karkihalli Umesh, J. Schulz, J. Schmitt, M. Weitz, G. von Freymann, F. Vewinger", title: "Dimensional crossover in a quantum gas of light", venue: "Nature Physics 20, 1810", year: 2024, url: "https://doi.org/10.1038/s41567-024-02641-7" };
  var EIFLER_2018 = { names: "M. Eifler, J. Hering, G. von Freymann, J. Seewig", title: "Calibration sample for arbitrary metrological characteristics of optical topography measuring instruments", venue: "Optics Express 26, 16609", year: 2018, url: "https://doi.org/10.1364/OE.26.016609" };
  function cite(p, more) { var o = {}; for (var k in p) o[k] = p[k]; if (more) o.more = more; return o; }
  function row(what, value, unit, mark, where) { return { what: what, value: value, unit: unit, mark: mark, where: where }; }
  var M = { objective: "63x-dill", resist: "ip-dip" };
  function add(x) { x.how = "solid"; x.objective = M.objective; x.resist = M.resist; if (x.cut === undefined) x.cut = null; return G.add(x); }

  // ================================================================ 8. the guide with an upright arch
  var COUPLER = `% A light guide on glass. Its end is an
% arch that comes down upright, so that
% light can enter from below. After
% Landowski et al., APL Photonics 2
% (2017). One whole arch, true size.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 25      % chosen
ScanSpeed 50       % paper

var $r = 5         % radius of arch: paper
var $down = 20     % way down: paper
var $size = 1      % guide, 1 x 1: paper
var $bar = 4       % paper: up to 3800
var $padx = 3      % foot pad: chosen
var $pady = 1.5    % foot pad: chosen

% The paper writes a guide with 4 thick
% lines. Lines are thinner here, so it
% takes 6 side by side, in 6 layers.
var $side = 0.165  % side by side: chosen
var $flat = 0.13   % layers, level part
var $up = 0.15     % layers, upright part

var $pi = 3.14159265
var $mid = $size / 2
var $a = 0
var $e = 0
var $n = 0
var $x = 0
var $y = 0
var $z = 0
var $i = 0
var $k = 0
var $t = 0
var $u = 0

% ---- the foot pad: one layer
set $x = -$padx / 2
set $e = $padx / 2
for $i = -3 to 3
  set $y = $i * ($pady - 0.23) / 6
  $x $y 0.15
  $e $y 0.15
  Write
end

% ---- the guide, inner layers first
for $k = -2.5 to 2.5
  for $i = -2.5 to 2.5
    set $y = $i * $side
    % the foot: straight up from the glass
    set $x = -$k * $up
    $x $y 0
    % the arch: a quarter ring in x and z
    for $t = 0 to 90 step 5
      set $a = $t * $pi / 180
      set $n = $flat + ($up - $flat) * cos($a)
      set $n = $r + $k * $n
      set $x = $r - $n * cos($a)
      set $z = $mid + $n * sin($a)
      $x $y $z
    end
    % the way down: a cosine squared
    for $u = 0.25 to $down step 0.25
      set $x = $r + $u
      set $a = cos($pi * $u / (2 * $down))
      set $z = $mid + $k * $flat
      set $z = $z + $r * $a * $a
      $x $y $z
    end
    % the guide on the glass
    set $x = $r + $down + $bar
    $x $y $z
    Write
  end
end
`;
  add({
    id: "coupler", title: "Out-of-plane coupler", family: "chip",
    note: "The end of a light guide on glass: an arch that comes down upright, so that light enters from below.",
    what: "A polymer light guide lies on a cover glass. Its end rises into a free arch that comes down upright onto the glass. So light goes in and out from below, through the glass and one lens, and no edge of the chip has to be cut or polished.",
    paper: cite(LANDOWSKI_2017, [LANDOWSKI_2020]),
    real: [
      row("guide, width x height", "1 x 1", "µm", "stated", "paper, section II.A"),
      row("radius of the arch, a quarter ring", 5, "µm", "stated", "paper, section II.A"),
      row("length of the way down, a cosine squared", 20, "µm", "stated", "paper, section II.A"),
      row("height of the arch", 6, "µm", "stated", "paper, section II.A"),
      row("length of the arch with the way down", 25, "µm", "stated", "paper, section II.A"),
      row("lines in a guide", 4, "", "stated", "paper, section II.B; this job needs 36 thinner ones"),
      row("scan speed", 50, "µm/s", "stated", "paper, section II.B"),
      row("power in front of the lens", "6 to 8.6", "mW", "stated", "paper, section II.B; the simulator's power is its own"),
      row("longest guide", 3800, "µm", "stated", "paper, section II.A"),
      row("foot pad", "3 x 1.5 x 0.5", "µm", "chosen", "the paper has a shallow pad and gives no size"),
    ],
    section: "One whole arch at its true size, with the first 4 µm of the guide behind it. A real guide has an arch at both ends. The paper writes through the cover glass with oil, in the resist EpoClad 50; the simulator does not have this resist, so the job is for dip-in and IP-Dip.",
    full: [{ name: "$bar", value: 50, note: "the shortest long side of the paper's guides; behind it they bend, and this job does not" }],
    script: COUPLER,
    labels: [{ at: [-1.5, -0.75, 0.2], text: "light enters here", side: "left" }],
    view: { azimuth: 30, elevation: 20, zoom: 1.0 },
  });

  // ================================================================ 9. the splitter
  var SPLITTER = `% A light guide on glass that splits in
% two. After Landowski et al., APL
% Photonics 2 (2017). The shortest one
% of the paper, at its true size.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   read     read from its picture
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 32      % chosen
ScanSpeed 50       % paper

var $long = 25     % fork: read (to 200)
var $apart = 10    % arms, middle to
                   % middle: paper
var $in = 3        % guide before: chosen
var $out = 2       % guides behind: chosen

% A guide is 1 x 1 (paper). The paper
% writes it with 4 thick lines, here it
% is 5 thin ones side by side, 2 layers.
var $side = 0.175  % side by side: chosen
var $low = 0.25    % first layer: chosen
var $layer = 0.34  % to the next: chosen

var $f = 3.14159265 / 2 / $long
var $b = 0
var $e = $long + $out
var $i = 0
var $l = 0
var $m = 0
var $o = 0
var $u = 0
var $x = 0
var $y = 0
var $z = 0

for $l = 0 to 1
  set $z = $low + $l * $layer
  % arm $m is -1 or 1. Line $i = 2 is on
  % its outer side, -2 on its inner side
  for $m = -1 to 1 step 2
    for $i = -2 to 2
      set $o = $i * $side
      set $b = -$in
      if $i < 0 or $i + $m < 0
        % in the guide before the fork the
        % other arm has this place: start
        % where the two arms part
        for $u = 0 to $long step 0.05
          set $y = pow(sin($f * $u), 2)
          set $y = $y * $apart / 2 + $o
          if $y < 0.09 * $i + 0.03
            set $b = $u
          end
        end
      else
        set $y = $m * $o
        $b $y $z
      end
      for $x = max($b, 0) to $long step 0.5
        set $y = pow(sin($f * $x), 2)
        set $y = $m * ($y * $apart / 2 + $o)
        $x $y $z
      end
      $e $y $z
      Write
    end
  end
end
`;
  add({
    id: "y-splitter", title: "Y-splitter", family: "chip",
    note: "One light guide on glass that becomes two, 10 µm apart.",
    what: "One polymer guide on glass forks smoothly into two. It shares the light of one guide between two guides: the first part that a network of guides needs. This is the shortest and steepest of the four forks of the paper. It lost the most light, and one arm got more than the other. The longer ones did better.",
    paper: cite(LANDOWSKI_2017),
    real: [
      row("guide, width x height", "1 x 1", "µm", "stated", "paper, section II.A"),
      row("distance of the two arms at the end", 10, "µm", "stated", "paper, section V"),
      row("angle of the fork in the four versions", "33.9, 18.1, 8.8, 4.5", "degrees", "stated", "paper, section V"),
      row("length of the fork in the four versions", "25, 50, 100, 200", "µm", "read", "axis of figure 9 of the paper"),
      row("shape of an arm", "sine squared", "", "computed", "it gives 34.9, 17.9, 9.0 and 4.5 degrees with these lengths; the paper does not write the formula"),
      row("lines in a guide", 4, "", "stated", "paper, section II.B; this job needs 10 thinner ones"),
      row("scan speed", 50, "µm/s", "stated", "paper, section II.B"),
    ],
    section: "The whole shortest fork at its true size, with a short piece of guide before and behind it. In the paper it sits in long guides with an arch at each end. How the lines meet in the real fork is not in the paper: here the inner lines of an arm start where the two arms part. The paper used oil and the resist EpoClad 50; this job is for dip-in and IP-Dip.",
    full: [{ name: "$long", value: 200, note: "the longest and smoothest fork of the paper; longer than the field of the lens, so a machine writes it in parts, with stage moves, and this job does not" }],
    script: SPLITTER,
    view: { azimuth: -62, elevation: 38, zoom: 1.05 },
  });

  // ================================================================ 10. the chiral woodpile
  var CHIRAL = `% Chiral woodpile with one thicker rod,
% after Jörg et al., Laser & Photonics
% Reviews 16 (2022).
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: paper
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 60      % chosen
ScanSpeed 10000    % paper: 20000

var $a = 2.1       % rod to rod: paper
var $cells = 4     % across; paper: 1 mm
var $layers = 12   % paper: 20
% a thick rod is several lines (paper)
var $lines = 4     % chosen
var $near = 0.04   % paper: 0.01 to 0.05

% four layers make one turn, 2.1 high
var $dz = $a / 4
var $h = $cells * $a / 2
var $c = 0
var $x0 = 0
var $x1 = 0
var $y0 = 0
var $y1 = 0
var $z = 0
var $j = 0
var $k = 0
var $l = 0
var $n = 0

for $l = 0 to $layers - 1
  set $z = 0.25 + $l * $dz
  % each layer is turned by 45 degrees
  set $k = mod($l, 4)
  if $k == 0
    % along x: the thick rods
    for $n = -$cells / 2 to $cells / 2
      for $j = 0 to $lines - 1
        set $c = $j - ($lines - 1) / 2
        set $y0 = $n * $a + $c * $near
        set $x0 = -$h
        $x0 $y0 $z
        $h $y0 $z
        Write
      end
    end
  elif $k == 2
    % along y
    for $n = -$cells / 2 to $cells / 2
      set $x0 = $n * $a
      set $y0 = -$h
      $x0 $y0 $z
      $x0 $h $z
      Write
    end
  else
    % diagonal: y = x + c or y = c - x,
    % cut off at the sides of the square
    for $n = 1 - $cells to $cells - 1
      set $c = $n * $a
      set $x0 = max(-$h, -$h - $c)
      set $x1 = min($h, $h - $c)
      set $y0 = $x0 + $c
      set $y1 = $x1 + $c
      if $k == 3
        set $x0 = -$x0
        set $x1 = -$x1
      end
      $x0 $y0 $z
      $x1 $y1 $z
      Write
    end
  end
end
`;
  add({
    id: "chiral-woodpile", title: "Chiral woodpile with one thick rod", family: "crystals",
    note: "Rods in layers, each layer turned by 45° against the one below.",
    what: "The layers of rods turn like a spiral staircase: each one by 45° against the one below. In every fourth layer the rods are thicker; here they run along x. That breaks the symmetry of the crystal, and a double crossing point of its light bands (a charge-2 Weyl point) splits into two single ones.",
    paper: cite(JOERG_2022, [VAIDYA_2020]),
    real: [
      row("distance of the rods (lattice constant)", 2.1, "µm", "stated", "paper, figure 1"),
      row("turn from layer to layer", 45, "degrees", "stated", "paper, figure 1"),
      row("distance of the layers", 0.525, "µm", "computed", "a quarter of 2.1 µm"),
      row("distance of the rods in the diagonal layers", 1.485, "µm", "computed", "2.1 µm divided by the square root of 2"),
      row("width of a normal rod: one line", 0.2, "µm", "stated", "paper, results"),
      row("width of a thick rod: several lines 0.01 to 0.05 µm apart", "0.22 to 0.45", "µm", "stated", "paper, table I and methods"),
      row("height of a rod", 1.05, "µm", "computed", "layers overlap by about half the height of a rod (stated); in the simulator a line is only about 0.68 µm high"),
      row("number of layers", 20, "", "stated", "paper, methods"),
      row("scan speed", 20000, "µm/s", "stated", "paper, methods; 10 000 here"),
      row("power, normal rods", "62 % = 34 mW at the lens", "", "stated", "paper, methods; the simulator's power is its own"),
      row("size of the whole crystal", "1 x 1", "mm", "stated", "paper, methods"),
    ],
    section: "4 x 4 cells and three turns (12 layers) at true size. The real crystal has 20 layers and is 1 mm wide, written in many fields side by side. The showcase of this site has an older crystal of the group, of 2020: its cell is 4 µm wide, and all its rods are equally thick.",
    full: [{ name: "$layers", value: 20, note: "all layers of the sample" }, { name: "$cells", value: 476, note: "1 mm; the group wrote it in parts, side by side, because it is far larger than the field of the lens" }],
    script: CHIRAL,
    labels: [{ at: [-4.2, -4.2, 2.35], text: "thick rod", side: "left" }],
    view: { azimuth: 20, elevation: 58, zoom: 1 },
  });

  // ================================================================ 11. the plate in a woodpile
  var SLAB = `% A slab inside a woodpile, after
% Cerjan, Jörg et al., Science Advances
% 7 (2021). The full height, 10 µm.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: paper
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 56      % chosen
ScanSpeed 10000    % paper: 20000

var $a = 1         % rod to rod: paper
var $half = 6      % paper: 500
var $end = $half + 0.4 % rods end: chosen

% one line of this lab, width and height
var $w = 0.23
var $h = 0.64

var $s = -$end
var $mid = 0
var $high = 0
var $wide = 0
var $step = 0
var $from = 0
var $turn = 0
var $rows = 0
var $floors = 0
var $b = 0
var $c = 0
var $i = 0
var $j = 0
var $p = 0
var $z = 0

for $p = 0 to 6
  % parts 1, 2, 4, 5: rods (paper)
  set $wide = 0.5 * $a
  set $high = 1.4 * $a
  set $step = $a
  set $from = -$half
  set $mid = ($p + 3.3) * $a
  set $turn = 0      % 0: rods along x
  if $p == 1 or $p == 5
    set $turn = 1    % 1: rods along y
  end
  if $p == 3
    % the slab: one very wide rod
    set $wide = 2 * $end
    set $high = $a
    set $from = 0
    set $step = 2 * $half
  end
  if $p == 0 or $p == 6
    % the gratings: wider rods, every 2 µm
    set $wide = 0.8 * $a
    set $step = 2 * $a
  end
  if $p == 0
    % this one is 4 high, and starts 0.1
    % inside the glass, so that it holds
    set $high = 4 * $a + 0.1
    set $mid = $high / 2 - 0.1
  end

  % fill the rods of this part with lines
  set $rows = floor(($wide - $w) / 0.2 + 0.9)
  set $floors = floor(($high - $h) / 0.4 + 0.9)
  for $c = $from to $half step $step
    for $i = 0 to $floors
      set $z = $i / $floors - 0.5
      set $z = $mid + $z * ($high - $h)
      for $j = 0 to $rows
        set $b = $j / $rows - 0.5
        set $b = $c + $b * ($wide - $w)
        if $turn == 0
          $s $b $z
          $end $b $z
        else
          $b $s $z
          $b $end $z
        end
        Write
      end
    end
  end
end
`;
  add({
    id: "slab-in-woodpile", title: "Slab in a woodpile", family: "crystals",
    note: "A closed slab, 1 µm thick, between crossed rods, with a grating on top and below.",
    what: "In the middle is a closed slab, 1 µm thick. From the top down come the bars of a grating, two layers of crossed rods, the slab, two more layers of rods, and the tall bars of a second grating. The slab keeps some light although this light has the energy to leave (a bound state in the continuum). The gratings let the light of the measurement in and out.",
    paper: cite(CERJAN_2021),
    real: [
      row("distance of the rods (lattice constant)", 1, "µm", "stated", "paper, results"),
      row("rod, width x height", "0.5 x 1.4", "µm", "stated", "paper, results"),
      row("distance of the layers", 1, "µm", "stated", "paper, results"),
      row("thickness of the slab", 1, "µm", "stated", "paper, results"),
      row("width of the grating bars", 0.8, "µm", "stated", "paper, results"),
      row("distance of the grating bars", 2, "µm", "computed", "twice the distance of the rods (stated)"),
      row("height of the grating on top; at the bottom", "1.4; 4", "µm", "stated", "paper, results"),
      row("height of the whole crystal", 10, "µm", "computed", "sum of the layers with their overlap"),
      row("size of the whole crystal", "1 x 1", "mm", "stated", "paper, methods"),
      row("scan speed", 20000, "µm/s", "stated", "paper, methods; 10 000 here"),
      row("power", "60 % = about 33 mW at the lens", "", "stated", "paper, methods; the simulator's power is its own"),
      row("place of the grating bars against the rods", "above every second rod", "", "chosen", "not given in the paper"),
    ],
    section: "The full height at true size, but only 13 rods wide. In the real crystal the resist under the slab can leave only sideways, between the tall bars at the bottom. The simulator does not check that way: it washes out everything that did not harden.",
    full: [{ name: "$half", value: 500, note: "half of 1 mm. The group wrote it in parts, side by side, because it is far larger than the field of the lens" }],
    script: SLAB,
    labels: [{ at: [-6.4, -6.4, 6.3], text: "the slab", side: "left" }],
    view: { azimuth: 38, elevation: 25, zoom: 1.02 },
  });

  // ================================================================ 12. the woodpile in its wall
  var WOODPILE = `% Woodpile in a solid wall, after
% J. Hering, doctoral thesis, TU
% Kaiserslautern (2020).
%
% All lengths in µm. After a number:
%   thesis   stated in the thesis
%   read     read from its picture
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 42      % chosen
ScanSpeed 10000    % thesis: 20000

var $d = 0.45      % rod to rod: thesis
var $gaps = 14     % thesis: about 66
var $layers = 12   % thesis
var $wall = 2      % read: 10
% z is written 32 % taller, because the
% polymer shrinks (thesis)
var $stretch = 1.32

% from layer to layer (rule: thesis)
var $dz = $stretch * sqrt(2) * $d / 4
var $h = $gaps * $d / 2
var $e = $h + 0.2  % rods end in the wall
var $s = -$e
var $top = 0.45 + ($layers - 1) * $dz
var $c = 0
var $i = 0
var $l = 0
var $m = 0
var $p = 0
var $q = 0
var $z = 0

% ---- the rods: every rod is one line
for $l = 0 to $layers - 1
  set $z = 0.15 + $l * $dz
  % of every four layers the last two are
  % moved by half the distance of the rods
  set $m = 0
  if mod($l, 4) >= 2
    set $m = 0.5
  end
  for $i = $m to $gaps - $m
    set $c = $i * $d - $h
    if mod($l, 2) == 0
      $s $c $z       % along x
      $e $c $z
    else
      $c $s $z       % along y
      $c $e $z
    end
    Write
  end
end

% ---- the wall: square lines, one round
% the other, up to a little over the rods
for $z = 0.1 to $top step 0.2
  for $q = $h + 0.1 to $h + $wall step 0.12
    set $p = -$q
    $p $p $z
    $q $p $z
    $q $q $z
    $p $q $z
    $p $p $z
    Write
  end
end
`;
  add({
    id: "woodpile-wall", title: "Woodpile in a wall", family: "crystals",
    note: "Crossed layers of single lines; every second pair of layers is moved by half a step.",
    what: "Each layer of thin rods is crossed with the one below, and of every four layers the last two are moved by half the distance of the rods. A solid wall holds the crystal. When the rods are really separate in all directions, the crystal shines in a colour. So it is a quick test by eye of how fine a machine can write.",
    paper: cite(HERING_2020, [WALLER_2012]),
    real: [
      row("smallest distance of the rods that still gave a colour, normal focus", 0.45, "µm", "stated", "thesis, page 89"),
      row("the same with a second laser that stops the hardening round the focus", 0.425, "µm", "stated", "thesis, page 88"),
      row("distance of the layers", 0.159, "µm", "computed", "square root of 2 times 0.45 µm, divided by 4 (rule: thesis, page 34)"),
      row("stretch of all heights before the print", 32, "%", "stated", "thesis, page 88"),
      row("distance of the layers as written", 0.21, "µm", "computed", "0.159 µm times 1.32"),
      row("number of layers", 12, "", "stated", "thesis, page 88"),
      row("side of the crystal", 30, "µm", "stated", "thesis, page 88"),
      row("scan speed", 20000, "µm/s", "stated", "thesis, page 88; 10 000 here"),
      row("width of the wall", "about 10", "µm", "read", "thesis, page 88, figure 5.17: a third of the side of the crystal; 2 µm here"),
    ],
    section: "All 12 layers with the real distance of the rods, but 6.3 µm wide instead of 30, in a wall that is a third as wide as the crystal, as in the thesis. The picture is cut between two rods, so every rod of the other direction shows its end. The thesis used the resist IP-L 780. The simulator does not shrink the part, so it shows the stretched height as it is written.",
    full: [{ name: "$gaps", value: 66, note: "about 30 µm" }],
    script: WOODPILE,
    cut: { axis: "y", at: 0.1125 },
    view: { azimuth: 30, elevation: 32, zoom: 1.25 },
  });

  // ================================================================ 13. the two paraboloids
  var HILLS = `% A round hill for a gas of light, twice:
% with the steps of 230 nm that come when
% it is written dip-in on a mirror, and
% smooth. After Schulz et al.,
% arXiv 2510.21444 (2025), figure 4.
% True height, a seventh of the width.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   read     read from its figure 4
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: paper
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 1  % z = 1: the mirror
% 1.5 times the threshold, as in the
% paper; there that is 30 %
LaserPower 27.5
ScanSpeed 100      % paper

var $step = 0.23   % one step: paper
var $high1 = 1.5   % left hill: read
var $high2 = 1.06  % right hill: read
var $wide1 = 70    % left hill: read
var $wide2 = 60    % right hill: read
var $narrow = 7    % 1: the true width
var $gap = 1.5     % between them: chosen
var $line = 0.1    % line to line: paper

% The paper writes only the top layer. Here
% more layers fill the hill under it. The
% top of a line is $t over the focus.
var $t = 0.33      % chosen
var $deep = 0.45   % layers: chosen
var $w = 0.1       % half a line: chosen

var $r = 0
var $h = 0
var $s = 0
var $mid = 0
var $f = 0
var $l = 0
var $m = 0
var $n = 0
var $x = 0
var $y = 0
var $z = 0
var $i = 0
var $j = 0
var $e = 0
var $on = 0

for $m = 0 to 1
  % 0: the hill with steps, 1: the smooth one
  if $m == 0
    set $r = $wide1 / 2 / $narrow
    set $h = $high1
    set $s = $step
    set $mid = -$r - $gap / 2
  else
    set $r = $wide2 / 2 / $narrow
    set $h = $high2
    set $s = 0
    set $mid = $r + $gap / 2
  end
  set $n = floor(($r - $w) / $line)
  for $l = 0 to 2
    for $j = -$n to $n
      set $y = $j * $line
      set $e = sqrt(pow($r - $w, 2) - $y * $y)
      set $on = 0
      for $x = -$e to $e step 0.1
        % the hill is a paraboloid
        set $z = ($x * $x + $y * $y) / $r / $r
        set $z = $h * (1 - $z)
        if $s > 0
          % its steps, counted from the top
          set $f = floor(($h - $z) / $s)
          set $z = $h - $f * $s
        end
        set $z = 1 + $z - $t - $l * $deep
        if $z > 0.85
          set $i = $mid + $x
          $i $y $z
          set $on = $on + 1
        end
      end
      if $on > 1
        Write
      end
    end
  end
end
`;
  add({
    id: "photon-paraboloid", title: "Paraboloid for light, stepped and smooth", family: "potentials",
    note: "The same round hill twice: with the steps of 230 nm that dip-in makes on a mirror, and smooth.",
    what: "Light between two mirrors gathers where the polymer is highest. So for light this round hill works like a bowl: the light stays in the middle. Written dip-in, the hill gets steps of 230 nm: the mirror sends laser light back into the focus, and there the polymer can end at some heights only. For the smooth hill the group wrote from the other side, through a mirror that was first made thin. For flat potentials the steps are welcome: they keep the height the same everywhere.",
    paper: cite(SCHULZ_2025, [KARKIHALLI_2024]),
    real: [
      row("height of a step", 0.23, "µm", "stated", "paper, section 2.4: about 230 nm"),
      row("height of the hill, stepped; smooth", "1.5; 1.06", "µm", "read", "paper, figure 4c"),
      row("width at the foot, stepped; smooth", "about 70; 60", "µm", "read", "paper, figure 4c; 10 and 8.6 here"),
      row("largest error of the smooth hill", 0.1, "µm", "stated", "paper, section 2.4: about 100 nm"),
      row("line distance", 0.1, "µm", "stated", "paper, methods"),
      row("layers", "one, the top one", "", "stated", "paper, methods; here more layers fill the hill"),
      row("scan speed", 100, "µm/s", "stated", "paper, methods"),
      row("power against the threshold", 1.5, "times", "stated", "paper, methods; the threshold is 20 % dip-in and 35 % through the mirror, 100 % = 68 mW"),
      row("place of the steps", "counted from the top", "", "chosen", "in the sample the mirror sets them"),
    ],
    section: "Both hills have their true height, but only a seventh of their width. In the sample they are about 50 times as wide as high and look flat. The simulator treats the mirror as glass, so the steps do not come by themselves: the job writes them ($step). It writes both hills dip-in; the paper wrote the smooth one in the other way, through the mirror. The simulator shows the polymer only, not the light.",
    full: [{ name: "$narrow", value: 1, note: "the true width" }],
    script: HILLS,
    ground: "mirror",
    labels: [{ at: [-10, 0, 0.4], text: "steps of 230 nm", side: "left" }, { at: [8.5, 0, 0.4], text: "smooth", side: "right" }],
    view: { azimuth: 10, elevation: 28, zoom: 1.15 },
  });

  // ================================================================ 14. the double wells
  var WELLS = `% Double wells for light: two round
% pillars, at three distances. After
% Schulz et al., arXiv 2510.21444 (2025).
% The whole parts at their true size.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: paper
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the mirror
% 1.5 times the threshold, as in the
% paper; there that is 30 %
LaserPower 27.5
ScanSpeed 100      % paper

var $r = 0.6       % pillar radius: paper
var $high = 0.6    % pillar height: paper
var $line = 0.1    % line to line: paper
var $row = 3       % row to row: chosen

% one layer (paper): the top of a line is
% $t over the focus
var $t = 0.31      % chosen
var $w = 0.16      % half a line: chosen

var $z = $high - $t
var $c = 0
var $d = 0
var $j = 0
var $n = 0
var $q = 0
var $u = 0
var $v = 0
var $y = 0

for $n = 0 to 2
  % from middle to middle: paper
  if $n == 0
    set $d = 0.8
  elif $n == 1
    set $d = 1.5
  else
    set $d = 2.0
  end
  for $j = -5 to 5
    % this line is $q from the middle and
    % reaches $c to both sides
    set $q = $j * ($r - $w) / 5
    set $c = sqrt(pow($r - $w, 2) - $q * $q)
    set $c = max($c, 0.15)
    set $y = $q + ($n - 1) * $row
    set $u = -$d / 2 - $c
    $u $y $z
    set $v = $c - $d / 2
    if $v < 0
      % the pillars are apart here
      $v $y $z
      Write
      set $v = -$v
      $v $y $z
    end
    set $u = -$u
    $u $y $z
    Write
  end
end
`;
  add({
    id: "photon-double-well", title: "Double wells for light", family: "potentials",
    note: "Pairs of round pillars on a mirror, at three distances.",
    what: "Each pillar on the mirror holds light. When two pillars stand close together, light can hop from one to the other, and the distance sets how fast it hops. In the first row the pillars overlap, in the other two rows there is a gap between them.",
    paper: cite(SCHULZ_2025),
    real: [
      row("radius of a pillar", 0.6, "µm", "stated", "paper, section 2.2"),
      row("height of a pillar", 0.6, "µm", "stated", "paper, figure 2 (the value of its calculation)"),
      row("distance of the middles, first pair", 0.8, "µm", "stated", "paper, figure 2"),
      row("distance of the middles, other pairs", "1.5; 2.0", "µm", "read", "labels in figure 2 of the paper"),
      row("line distance", 0.1, "µm", "stated", "paper, methods"),
      row("scan speed", 100, "µm/s", "stated", "paper, methods"),
      row("power against the threshold", 1.5, "times", "stated", "paper, methods; there 1.5 x 20 % = 30 %"),
      row("distance of the rows", 3, "µm", "chosen", "so that all three fit into one picture"),
    ],
    section: "All parts are whole and at true size. The simulator treats the mirror as glass, and it shows the polymer only, not the light.",
    full: [],
    script: WELLS,
    ground: "mirror",
    view: { azimuth: 28, elevation: 30, zoom: 1.15 },
  });

  // ================================================================ 15. the chains of pillars
  var CHAINS = `% Two chains of 20 pillars for light. Short
% and long distances take turns. After
% Schulz et al., arXiv 2510.21444 (2025).
% The whole chains at their true size.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   read     read from its picture, +-0.15
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: paper
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the mirror
% 1.5 times the threshold, as in the
% paper; there that is 30 %
LaserPower 27.5
ScanSpeed 100      % paper

var $pairs = 10    % 20 pillars: paper
var $r = 0.6       % pillar radius: paper
var $high = 0.6    % pillar height: paper
var $short = 1.0   % both chains: read
var $long0 = 1.6   % front chain: read
var $long1 = 1.45  % back chain: read
var $row = 5       % chain to chain: chosen
var $line = 0.1    % line to line: paper

% one layer (paper): the top of a line is
% $t over the focus
var $t = 0.31      % chosen
var $w = 0.16      % half a line: chosen

var $z = $high - $t
var $c = 0
var $d = 0
var $p = 0
var $q = 0
var $s = 0
var $u = 0
var $v = 0
var $x = 0
var $y = 0
var $j = 0
var $m = 0
var $n = 0

for $m = 0 to 1
  % front chain: it starts with a short
  % distance, every pillar has a partner
  set $d = $short
  set $p = $short + $long0
  if $m == 1
    % back chain: it starts with a long one,
    % so the two end pillars stand alone
    set $d = $long1
    set $p = $short + $long1
  end
  for $n = 0 to 2 * $pairs - 1
    % the middle of pillar $n
    set $x = floor($n / 2) - $pairs / 2 + 0.5
    set $x = $x * $p + (mod($n, 2) - 0.5) * $d
    for $j = -5 to 5
      set $q = $j * ($r - $w) / 5
      set $c = sqrt(pow($r - $w, 2) - $q * $q)
      set $c = max($c, 0.15)
      set $y = $q + ($m - 0.5) * $row
      set $u = $x - $c
      set $v = $x + $c
      $u $y $z
      $v $y $z
      Write
    end
  end
end
`;
  add({
    id: "photon-ssh", title: "Chains of pillars for light", family: "potentials",
    note: "Two rows of 20 pillars in which short and long distances take turns (SSH chains).",
    what: "Light hops easily over a short distance and badly over a long one. In the front chain every pillar has a close partner. In the back chain the long distance comes first, so the two pillars at the ends stand alone: light can sit there, and only there. This is the simplest topological chain, the SSH chain.",
    paper: cite(SCHULZ_2025),
    real: [
      row("pillars in a chain", 20, "", "stated", "paper, section 2.3"),
      row("radius of a pillar", 0.6, "µm", "stated", "paper, section 2.2"),
      row("height of a pillar", 0.6, "µm", "chosen", "not given for the chain; this is the value of the double well in the same paper"),
      row("short and long distance, front chain", "1.0 and 1.6", "µm", "read", "figure 3 of the paper, ±0.15"),
      row("short and long distance, back chain", "1.0 and 1.45", "µm", "read", "figure 3 of the paper, ±0.15"),
      row("line distance", 0.1, "µm", "stated", "paper, methods"),
      row("scan speed", 100, "µm/s", "stated", "paper, methods"),
      row("power against the threshold", 1.5, "times", "stated", "paper, methods; there 1.5 x 20 % = 30 %"),
      row("distance of the two chains", 5, "µm", "chosen", "so that both fit into one picture"),
    ],
    section: "Both chains are whole and at true size. The simulator treats the mirror as glass, and it shows the polymer only, not the light.",
    full: [],
    script: CHAINS,
    ground: "mirror",
    view: { azimuth: 28, elevation: 36, zoom: 1.05 },
  });

  // ================================================================ 16. the cross grating
  var GRATING = `% Cross grating: a field of square pits
% that tests the x and y of a microscope.
% After Eifler et al., Optics Express 26
% (2018), and J. Hering, doctoral thesis,
% TU Kaiserslautern (2020). True size,
% 3 x 3 pits of 10 x 10.
%
% All lengths in µm. After a number:
%   thesis   stated in the thesis
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 80      % chosen (thesis: 63)
ScanSpeed 10000    % thesis: 20000

var $pits = 3      % a side; thesis: 10
var $pit = 6       % pit, wide: thesis
var $deep = 3      % pit, deep: thesis
var $rib = 4       % between pits: thesis
var $floor = 1     % under them: chosen
var $slice = 0.5   % layers: thesis

% half a line of this lab, wide and high
var $w = 0.15
var $t = 0.42

var $p = $pit + $rib
var $h = ($pits * $p + $rib) / 2
var $e = $h - $w
var $s = -$e
var $c = 0
var $u = 0
var $v = 0
var $y = 0
var $z = 0
var $i = 0
var $j = 0
var $k = 0
var $l = 0

% the top layer ends at $floor + $deep, and
% $l layers lie under it
set $l = floor(($floor + $deep - $t) / $slice)
for $l = $l to 0 step -1
  set $z = $floor + $deep - $t - $l * $slice
  for $k = 0 to $pits
    % a rib along x: lines without a gap
    set $c = $k * $p - $h
    for $i = 0 to 15
      set $y = $i * ($rib - 2 * $w) / 15
      set $y = $c + $w + $y
      $s $y $z
      $e $y $z
      Write
    end
    % the row of pits behind it
    if $k < $pits
      for $i = 1 to 25
        set $y = $i * ($pit + 2 * $w) / 26
        set $y = $c + $rib - $w + $y
        if $z < $floor
          % the floor goes on under the pits
          $s $y $z
          $e $y $z
          Write
        else
          % only the ribs between the pits
          for $j = 0 to $pits
            set $u = $j * $p - $h + $w
            set $v = $u + $rib - 2 * $w
            $u $y $z
            $v $y $z
            Write
          end
        end
      end
    end
  end
end
`;
  add({
    id: "cross-grating", title: "Cross grating", family: "surfaces",
    note: "A block with a regular field of square pits, to test the x and y of a microscope.",
    what: "The distance of the pits is known. So the block shows whether a microscope measures x and y correctly, and whether its two axes are square to each other.",
    paper: cite(HERING_2020, [EIFLER_2018]),
    real: [
      row("pit, width", 6, "µm", "stated", "thesis, page 96"),
      row("pit, depth", 3, "µm", "stated", "thesis, page 96"),
      row("polymer between two pits", 4, "µm", "stated", "thesis, page 96"),
      row("from pit to pit", 10, "µm", "stated", "thesis, page 96"),
      row("side of the whole field", 100, "µm", "stated", "thesis, page 96; also 200, 400 and 800 with the same height"),
      row("line distance, first and improved version", "0.2; 0.125", "µm", "stated", "thesis, pages 93 and 104"),
      row("layer distance, first and improved version", "0.5; 0.05", "µm", "stated", "thesis, pages 93 and 104"),
      row("scan speed", 20000, "µm/s", "stated", "thesis, page 93; 10 000 here"),
      row("polymer under the pits", 1, "µm", "chosen", "not given"),
    ],
    section: "3 x 3 of the 10 x 10 pits, at true size. The group printed in IP-S and IP-L 780, measured the part, corrected the design and printed again, 4 to 8 times. That is the real work, and this job does not show it.",
    full: [{ name: "$pits", value: 10, note: "a field of 104 µm with its border" }],
    script: GRATING,
    cut: { axis: "y", at: 0 },
    view: { azimuth: 28, elevation: 34, zoom: 1.0 },
  });

  // ================================================================ 17. the radial sine
  var SINE = `% Round waves, like those round a stone
% in water. Their roughness is known, so
% they test a microscope. After Eifler et
% al., Optics Express 26 (2018), and
% J. Hering, doctoral thesis, TU
% Kaiserslautern (2020). True size, the
% middle 32 x 32 of 100 x 100.
%
% All lengths in µm. After a number:
%   thesis   stated in the thesis
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 80      % chosen (thesis: 63)
ScanSpeed 10000    % thesis: 20000

var $wave = 10     % wave length: thesis
var $high = 3      % valley to top: thesis
var $floor = 1     % valley: chosen
                   % (2, read in the thesis)
var $half = 16     % thesis: 50
var $slice = 0.15  % layers; thesis: 0.1
var $hatch = 0.2   % lines; thesis: 0.2

% half a line of this lab, wide and high
var $w = 0.15
var $t = 0.37

var $pi = 3.14159265
var $e = $half - $w
var $s = -$e
var $rings = floor(1.5 * $half / $wave)
var $in = 0
var $out = 0
var $q = 0
var $c = 0
var $u = 0
var $v = 0
var $x = 0
var $y = 0
var $z = 0
var $n = 0

for $z = 0.03 to $floor + $high - $t step $slice
  % The tops are at 3/4, 7/4 .. of a wave.
  % At this height the wave is solid up to
  % $q on both sides of a top
  set $q = 0
  for $x = 0 to $wave / 2 step 0.02
    set $c = 1 + cos(2 * $pi * $x / $wave)
    set $c = $floor + $high * $c / 2 - $t
    if $c >= $z - $slice / 2
      set $q = $x
    end
  end
  for $y = $s to $e step $hatch
    if $q > $wave / 2 - 0.03
      % under the valleys: a full line
      $s $y $z
      $e $y $z
      Write
    elif $q > 0
      % else one piece for every ring
      for $n = -1 to $rings
        set $c = ($n + 0.75) * $wave
        set $in = $c - $q
        set $out = $c + $q
        if $out > abs($y)
          set $v = sqrt($out * $out - $y * $y)
          set $v = min($v, $e)
          set $x = -$v
          if $in <= abs($y)
            % the line does not meet the hole
            $x $y $z
            $v $y $z
            Write
          else
            set $u = sqrt($in * $in - $y * $y)
            if $u < $v
              $u $y $z
              $v $y $z
              Write
              set $u = -$u
              $x $y $z
              $u $y $z
              Write
            end
          end
        end
      end
    end
  end
end
`;
  add({
    id: "radial-sine", title: "Radial sine wave", family: "surfaces",
    note: "Round waves in polymer. Their roughness is known, so they test a microscope.",
    what: "The height follows a sine with the distance from the middle, like waves round a stone in water. The roughness of such a surface can be worked out exactly. So one measured number shows whether a microscope sees heights correctly.",
    paper: cite(HERING_2020, [EIFLER_2018]),
    real: [
      row("wave length", 10, "µm", "stated", "thesis, page 97"),
      row("height from valley to top", 3, "µm", "stated", "thesis, page 97"),
      row("steepest slope", 43, "degrees", "stated", "thesis, page 95"),
      row("height of the valleys over the glass", 2, "µm", "read", "a curve in the thesis, page 103; 1 µm here"),
      row("side of the whole field", 100, "µm", "stated", "thesis, page 98; also 200, 400 and 800 with the same height"),
      row("line distance, first and improved version", "0.2; 0.125", "µm", "stated", "thesis, pages 93 and 104"),
      row("layer distance", "0.5 to 0.1", "µm", "stated", "thesis, page 93"),
      row("scan speed", 20000, "µm/s", "stated", "thesis, page 93; 10 000 here"),
      row("roughness Sa, planned and measured", "0.95; 0.91", "µm", "stated", "thesis, page 95"),
    ],
    section: "The middle 32 x 32 µm of a field of 100 x 100 µm, at true size: the middle, the first ring and the start of the second. Later pictures in the thesis show a wave twice as long; this job keeps the stated 10 µm. The thesis wrote it in the resist IP-S, through the glass; this job is for dip-in and IP-Dip.",
    full: [{ name: "$half", value: 50, note: "the whole field of 100 µm" }, { name: "$floor", value: 2, note: "read from a curve in the thesis" }],
    script: SINE,
    view: { azimuth: 45, elevation: 42, zoom: 1.0 },
  });

  // ================================================================ 18. the Siemens star
  var STAR = `% Siemens star: 16 raised wedges that meet
% in one point. Near the middle they blur:
% that place shows the resolution. After
% Eifler et al., Optics Express 26 (2018),
% and J. Hering, doctoral thesis, TU
% Kaiserslautern (2020). The fine star of
% the thesis in its true width.
%
% All lengths in µm. After a number:
%   thesis   stated in the thesis
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 80      % chosen
ScanSpeed 10000    % thesis: 20000

var $half = 20     % side 40: thesis
var $steps = 16    % wedges: thesis
var $high = 1      % of a wedge: thesis
var $base = 1      % chosen (thesis: 4)
var $hatch = 0.2   % lines; thesis: 0.125

% half a line of this lab, wide and high
var $w = 0.15
var $t = 0.42

var $e = $half - $w
var $s = -$e
% wedge and gap together, as an angle
var $turn = 6.2831853 / $steps
var $lines = floor(2 * $e / $hatch)
var $a = 0
var $u = 0
var $v = 0
var $x = 0
var $y = 0
var $z = 0
var $i = 0
var $k = 0
var $m = 0

% ---- the base: full layers
set $m = floor(($base - $t) / 0.45)
for $m = $m to 0 step -1
  set $z = $base - $t - $m * 0.45
  for $k = 0 to $lines
    set $y = $s + $k * 2 * $e / $lines
    $s $y $z
    $e $y $z
    Write
  end
end

% ---- the wedges: two layers
set $z = $base + $high - $t - 0.5
for $z = $z to $z + 0.5 step 0.5
  for $k = 0 to $lines / 2
    set $y = $hatch / 2 + $k * $hatch
    if $y <= $e
      for $i = 0 to $steps / 2 - 1
        % on this line, wedge $i goes from its
        % upper edge to its lower one
        set $a = ($i + 0.5) * $turn
        set $u = $y * cos($a) / sin($a) + $w
        set $u = max($u, $s)
        set $v = $e
        if $i > 0
          set $a = $i * $turn
          set $v = $y * cos($a) / sin($a) - $w
          set $v = min($v, $e)
        end
        if $v - $u > 0.05
          % this wedge, and the one opposite
          for $m = -1 to 1 step 2
            set $x = $m * $u
            set $a = $m * $y
            $x $a $z
            set $x = $m * $v
            $x $a $z
            Write
          end
        end
      end
    end
  end
end
`;
  add({
    id: "siemens-star", title: "Siemens star", family: "surfaces",
    note: "16 raised wedges that meet in one point, to test the resolution.",
    what: "The wedges and the gaps between them get narrower towards the middle. Close to the middle they flow together. The place where that happens tells how fine a microscope can see, and also how fine the printer can write.",
    paper: cite(HERING_2020, [EIFLER_2018]),
    real: [
      row("raised wedges", 16, "", "stated", "thesis, pages 96 and 107"),
      row("height of a wedge", 1, "µm", "stated", "thesis, page 96"),
      row("angle of a wedge", 11.25, "degrees", "computed", "360 degrees divided by 32"),
      row("side of the fine star", 40, "µm", "stated", "thesis, figure 6.10"),
      row("base under the fine star", 4, "µm", "stated", "thesis, page 108; 1 µm here"),
      row("side of the other stars", "100 to 800", "µm", "stated", "thesis, page 98"),
      row("line distance", 0.125, "µm", "stated", "thesis, page 104"),
      row("layer distance", 0.05, "µm", "stated", "thesis, page 104"),
      row("scan speed", 20000, "µm/s", "stated", "thesis, page 108; 10 000 here"),
      row("resolution that was reached", "1 to 2", "µm", "stated", "thesis, page 108"),
    ],
    section: "The whole fine star in its true width, on a base of 1 µm in place of 4. The thesis wrote it in the resist IP-L 780, with finer lines and layers than here.",
    full: [{ name: "$base", value: 4, note: "the high base of the thesis" }],
    script: STAR,
    view: { azimuth: 30, elevation: 42, zoom: 1.0 },
  });

  // ================================================================ 19. the chirp
  var CHIRP = `% A plate of waves, each one shorter than
% the one before. It shows down to which
% wave length a microscope, and a printer,
% keep the full height. After J. Hering,
% doctoral thesis, TU Kaiserslautern
% (2020), and Eifler et al., Optics
% Express 26 (2018). True length.
%
% All lengths in µm. After a number:
%   thesis   stated in the thesis
%   read     read from its picture
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
GalvoScanMode
ContinuousMode
PowerScaling 1.0
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
LaserPower 50      % chosen
ScanSpeed 10000    % thesis: 20000

var $first = 5.2   % longest wave: thesis
var $last = 0.4    % shortest: thesis
var $waves = 20    % read: about 20
var $high = 1      % valley to top: thesis
var $floor = 0.5   % valley; thesis: 3.5
var $wide = 8      % plate, along y; read: 40
var $line = 0.1    % line to line: chosen

% half a line of this lab, high
var $t = 0.3

% every wave is shorter than the one before
% by the same factor (chosen)
var $q = pow($last / $first, 1 / ($waves - 1))
% length of all waves together: 38.4
var $sum = $first * (1 - pow($q, $waves))
set $sum = $sum / (1 - $q)
var $e = $wide / 2
var $s = -$e
var $x0 = -$sum / 2
var $wave = $first
var $c = 0
var $x = 0
var $z = 0
var $i = 0
var $j = 0
var $l = 0
var $n = 0

for $i = 1 to $waves
  % lines across the wave, laser always on
  set $n = floor($wave / $line + 0.5)
  for $j = 0 to $n - 1
    set $c = ($j + 0.5) / $n
    set $x = $x0 + $c * $wave
    % from valley to top to valley
    set $c = (1 - cos(6.2831853 * $c)) / 2
    set $z = $floor + $high * $c - $t
    % the line on the surface, and lines
    % under it, down to the glass
    for $l = 0 to 3 * ($floor + $high)
      if $z > -0.1
        set $c = max($z, 0.05)
        $x $s $c
        $x $e $c
        Write
      end
      set $z = $z - 0.35
    end
  end
  set $x0 = $x0 + $wave
  set $wave = $wave * $q
end
`;
  add({
    id: "chirp", title: "Chirp: shorter and shorter waves", family: "surfaces",
    note: "A plate with waves of the same height; each one is shorter than the one before.",
    what: "All waves are planned with the same height. In the short ones the valleys fill up, because the lines lie so close together that each one also hardens a little beside itself. So the plate shows down to which wave length the full height stays.",
    paper: cite(HERING_2020, [EIFLER_2018]),
    real: [
      row("longest and shortest wave", "5.20; 0.40", "µm", "stated", "thesis, page 110"),
      row("height from valley to top", 1, "µm", "stated", "thesis, page 110"),
      row("middle height over the glass", 4, "µm", "stated", "thesis, page 110; 1 µm here"),
      row("side of the plate", 40, "µm", "read", "thesis, page 111, figure 6.11a; the drawing looks square"),
      row("number of waves", "about 20", "", "read", "counted in the same drawing"),
      row("the waves between the longest and the shortest", "each 0.874 times the one before", "", "chosen", "not given in the thesis; 20 such waves are 38.4 µm long together"),
      row("line distance", 0.125, "µm", "stated", "thesis, page 104; 0.1 µm here"),
      row("layer distance", 0.1, "µm", "stated", "thesis, page 104; here the top line lies on the wave itself"),
      row("scan speed", 20000, "µm/s", "stated", "thesis, page 110; 10 000 here"),
    ],
    section: "All 20 waves at their true length, but only 8 of the 40 µm across, and on a lower base. The thesis wrote it in the resist IP-L 780, in flat layers.",
    full: [{ name: "$wide", value: 40, note: "the whole plate" }, { name: "$floor", value: 3.5, note: "the high base of the thesis" }],
    script: CHIRP,
    cut: { axis: "y", at: -3 },
    view: { azimuth: 22, elevation: 32, zoom: 1.0 },
  });
});
