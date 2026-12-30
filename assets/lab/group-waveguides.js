/* DLWGroup, first part: waveguide blocks and the infiltration base.
 *
 * Seven structures of the group of G. von Freymann as teaching jobs for the print lab. The rules of the list
 * and the meaning of every field: assets/lab/group.js. Tests: node tools/lab/test-group-waveguides.js.
 *
 * Every job is newly written for this site from published numbers. None is a file of the group.
 * What is real in the jobs: the sizes across, and, where the source gives them, the line distance (0.1 µm),
 * the layer distance (0.25 µm), the scan speed, and the way a channel is made (the laser is off inside it).
 * What is not: the height (a short section) and the laser powers, which are the simulator's own.
 * The hollow blocks are written with their finished sizes, because the simulator does not shrink a print. The
 * group wrote larger ones (thesis Jörg 2019, p. 40): the field `finished` says so on the card and in the print file.
 *
 * Every job says FindInterfaceAt 0, so that z counts from the glass and the numbers can be read. A comment under it
 * names the 0.5 that a print takes: the print report of the lab asks for it.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) { module.exports = require("./group.js"); factory(module.exports); }
  else factory(root.DLWGroup);
})(typeof self !== "undefined" ? self : this, function (G) {
  "use strict";
  if (!G) throw new Error("group-waveguides.js needs group.js before it");

  // ---------------------------------------------------------------- the sources
  var JOERG_2017 = { names: "C. Jörg, F. Letscher, M. Fleischhauer, G. von Freymann", title: "Dynamic defects in photonic Floquet topological insulators", venue: "New Journal of Physics 19, 083003", year: 2017, url: "https://doi.org/10.1088/1367-2630/aa7c82" };
  var JOERG_2019 = { names: "C. Jörg", title: "Interfaces and defects in topological model systems of 3D micro-printed waveguides", venue: "Doctoral thesis, TU Kaiserslautern", year: 2019, url: "https://d-nb.info/1198210699/34" };
  var FEDOROVA_2019 = { names: "Z. Fedorova (Cherpakova), C. Jörg, C. Dauer, F. Letscher, M. Fleischhauer, S. Eggert, S. Linden, G. von Freymann", title: "Limits of topological protection under local periodic driving", venue: "Light: Science & Applications 8, 63", year: 2019, url: "https://doi.org/10.1038/s41377-019-0172-8" };
  var SCHULZ_QUAD = { names: "J. Schulz, J. Noh, W. A. Benalcazar, G. Bahl, G. von Freymann", title: "Photonic quadrupole topological insulator using orbital-induced synthetic flux", venue: "Nature Communications 13, 6597", year: 2022, url: "https://doi.org/10.1038/s41467-022-33894-6" };
  var SCHULZ_OE = { names: "J. Schulz, C. Jörg, G. von Freymann", title: "Geometric control of next-nearest-neighbor coupling in evanescently coupled dielectric waveguides", venue: "Optics Express 30(6), 9869", year: 2022, url: "https://doi.org/10.1364/OE.447921" };
  var SCHULZ_2025 = { names: "J. Schulz", title: "Physik nicht-trivialer Kopplungen in dielektrischen Wellenleiterstrukturen", venue: "Doctoral thesis, RPTU Kaiserslautern-Landau", year: 2025, url: "https://d-nb.info/136614757X/34" };
  var JOERG_2020 = { names: "C. Jörg, G. Queraltó, M. Kremer, G. Pelegrí, J. Schulz, A. Szameit, G. von Freymann, J. Mompart, V. Ahufinger", title: "Artificial gauge field switching using orbital angular momentum modes in optical waveguides", venue: "Light: Science & Applications 9, 150", year: 2020, url: "https://doi.org/10.1038/s41377-020-00385-6" };
  var BAYAZEED_2020 = { names: "A. Bayazeed", title: "Erste Schritte zur Herstellung eines nicht-hermiteschen Systems gekoppelter Wellenleiter durch selektive Infiltration", venue: "Bachelor thesis, TU Kaiserslautern (group of G. von Freymann)", year: 2020, url: "" };
  function cite(p, more) { var o = {}; for (var k in p) o[k] = p[k]; if (more) o.more = more; return o; }

  function row(what, value, unit, mark, where) { return { what: what, value: value, unit: unit, mark: mark, where: where }; }
  // the field `finished` of the hollow blocks (JOERG_2019, printed page 40)
  var FINISHED = "These are the finished sizes. The group wrote its blocks larger: after development about 90 % is left sideways and 85 % in height, and a channel was 1.2 µm wide in the file (C. Jörg, doctoral thesis, 2019, p. 40). The simulator does not shrink a print.";
  var FILLED = function (where) { return [row("what fills the channels", "SU8, another resist", "", "stated", where), row("refractive index of the channels and of the block", "1.59 and 1.54", "", "stated", where), row("step of the refractive index", 0.05, "", "computed", "1.59 minus 1.54; about eight times the step between two powers in one resist")]; };

  // ================================================================ 1. the honeycomb of leaning channels
  var HONEYCOMB = `% A honeycomb of helical channels
% in a polymer block, after
% Jörg et al., New J. Phys. 19,
% 083003 (2017): the "strong" set.
%
% The block is a mould. Inside a
% channel the laser is off. After the
% print a second resist (SU8) fills the
% channels: that is the waveguide.
%
% These are the finished sizes. The group
% wrote larger ones: a block shrinks.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   thesis   Jörg, doctoral thesis 2019
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: paper
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
GalvoScanMode
ContinuousMode
PowerScaling 1.0
ScanSpeed 20000    % thesis
PowerValuesOn      % points have a power

% ---- powers of this simulator, in %
% (thesis: 2 % above the threshold; the
% power of the grid is not given)
var $block = 62    % chosen
var $strong = 80   % chosen

% ---- the channels
var $a = 1.40      % to a neighbour: paper
var $rc = 0.49     % radius: paper
var $rs = 0.89     % of the screw: paper
var $turn = 85     % one turn in z: paper
var $cols = 5      % read, thesis: 29
var $rows = 4      % read, thesis: 15
var $height = 9    % paper: 5.5 turns, 468
% 1: an outer channel of the edge is
% missing, as in a block of the paper
var $miss = 0

% ---- the block and its grid
var $edge = 0.5    % read, thesis: 4 to 5
var $gridh = 2.4   % thesis: 20
var $bar = 0.5     % chosen
var $hatch = 0.1   % lines: thesis
var $slice = 0.25  % layers: thesis
% The light also hardens a little beside
% its path. So the hole in the file is
% larger than the hole in the block.
var $grow = 0.07   % chosen

% ---- worked out from these
var $pi = 3.14159265
% to the next column and the next row
var $dx = $a * sqrt(3) / 2
var $dy = $a * 1.5
var $hole = $rc + $grow
% the part of the screw that is written,
% as an angle: half of it
var $half = $pi * $height / $turn
% so far the channels move, in x and y
var $mx = $rs * sin(min($half, $pi / 2))
var $my = 1 - cos(min($half, $pi))
set $my = $rs * $my / 2
var $x1 = ($cols - 1) * $dx / 2
set $x1 = $x1 + $rc + $edge + $mx
var $y1 = ($rows - 1) * $dy / 2 + $a / 4
set $y1 = $y1 + $rc + $edge + $my
var $x0 = -$x1
var $layers = floor($height / $slice)
var $lines = floor(2 * $y1 / $hatch)
set $y1 = $lines * $hatch / 2
var $y0 = -$y1
% gaps between the lowest bars
var $bars = ceil($x1 / 1.3)
var $i = 0
var $j = 0
var $k = 0
var $m = 0
var $n = 0
var $c = 0
var $t = 0
var $v = 0
var $w = 0
var $x = 0
var $y = 0
var $z = 0
var $sx = 0
var $sy = 0

% ---- the grid: it keeps the lower
% ends open, so that developer and
% resist can flow
% bars along y, on the glass
for $z = 0 to $gridh / 2 - 0.4 step $slice
  for $i = 0 to $bars
    set $c = $i / $bars * (2 * $x1 - $bar)
    set $c = $c + $x0 + $bar / 2
    for $j = -1 to 1
      set $x = $c + $j * $bar / 4
      $x $y0 $z $strong
      $x $y1 $z $strong
      Write
    end
  end
end
% bars along x on top of them, between
% the rows of channels
for $z = $gridh / 2 to $gridh step $slice
  for $i = 0 to $rows
    set $c = ($i - $rows / 2) * $dy
    set $c = $c + $my
    if $i == 0
      set $c = $y0 + $bar / 2
    elif $i == $rows
      set $c = $y1 - $bar / 2
    end
    for $j = -1 to 1
      set $y = $c + $j * $bar / 4
      $x0 $y $z $strong
      $x1 $y $z $strong
      Write
    end
  end
end

% ---- the block, layer by layer
for $k = 0 to $layers
  set $z = $gridh + $k * $slice
  % where the screw is: all channels move
  % together, so the pattern stays
  set $t = 2 * $pi * $k * $slice / $turn
  set $t = $t - $half
  set $sx = $rs * sin($t)
  set $sy = $rs * (1 - cos($t)) - $my
  for $j = 0 to $lines
    set $y = $y0 + $j * $hatch
    % the row of channels on this line
    set $m = ($y - $sy) / $dy + $rows / 2
    set $m = floor($m)
    $x0 $y $z $block
    if $m >= 0 and $m < $rows
      for $i = 0 to $cols - 1
        % zigzag: every second channel is
        % up, every second one down
        set $n = 1 - 2 * mod($i + $m, 2)
        set $c = $m - ($rows - 1) / 2
        set $c = $c * $dy + $n * $a / 4
        set $c = $c + $sy
        set $v = $y - $c
        if $miss == 1 and $m == $rows - 1
          % the middle one of those that
          % stand out in the last row
          set $n = 2 * floor($cols / 4)
          if $i == $n + mod($m, 2)
            set $v = $hole % no channel here
          end
        end
        if abs($v) < $hole
          % half the way through the hole
          set $w = $hole * $hole - $v * $v
          set $w = sqrt($w)
          set $x = $i - ($cols - 1) / 2
          set $x = $x * $dx + $sx - $w
          $x $y $z $block
          $x $y $z 0      % laser off
          set $x = $x + 2 * $w
          $x $y $z 0
          $x $y $z $block % and on again
        end
      end
    end
    $x1 $y $z $block
    Write
  end
end
`;

  // ================================================================ 2. the SSH chain
  var SSH = `% A chain of channels with short and
% long distances (an SSH chain), after
% Fedorova et al., Light: Science &
% Applications 8, 63 (2019).
%
% The block is a mould. Inside a
% channel the laser is off. A second
% resist (SU8) fills the channels later.
% The middle guide has the long
% distance on both sides. On its way up
% it swings slowly out of the row, to
% the back and to the front.
%
% These are the finished sizes. The group
% wrote larger ones: a block shrinks.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   thesis   Jörg, doctoral thesis 2019
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: thesis
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
GalvoScanMode
ContinuousMode
PowerScaling 1.0
ScanSpeed 20000    % thesis
PowerValuesOn      % points have a power

% ---- powers of this simulator, in %
var $block = 62    % chosen
var $strong = 80   % the grid: chosen

% ---- which part of the swing this piece
% shows. At half height:
% 0 or 0.5: the guide is in the row
% 0.25: farthest to the back, 0.75: to
% the front
var $wave = 0.04   % try 0, 0.25, 0.75

% ---- the chain
var $d1 = 1.42     % short: paper
var $d2 = 1.69     % long: paper
var $rc = 0.52     % radius: paper
var $amp = 1.36    % to one side: paper
var $length = 200  % one swing in z: paper
var $side = 4      % guides each side: 14
var $height = 9    % paper: 833

% ---- the block and its grid
var $edge = 0.4    % chosen
var $gridh = 2.4   % thesis: 20
var $bar = 0.5     % chosen
var $hatch = 0.1   % lines: thesis
var $slice = 0.25  % layers: thesis
var $grow = 0.07   % holes a bit larger

% ---- worked out from these
var $pi = 3.14159265
var $hole = $rc + $grow
% the last guide on the right
var $x1 = ceil($side / 2) * $d2
set $x1 = $x1 + floor($side / 2) * $d1
set $x1 = $x1 + $rc + $edge
var $y1 = $amp + $rc + $edge
var $x0 = -$x1
var $layers = floor($height / $slice)
var $lines = floor(2 * $y1 / $hatch)
set $y1 = $lines * $hatch / 2
var $y0 = -$y1
var $i = 0
var $j = 0
var $k = 0
var $n = 0
var $c = 0
var $v = 0
var $w = 0
var $x = 0
var $y = 0
var $z = 0
var $out = 0

% ---- the grid: it keeps the lower
% ends open
% bars along x, on the glass
for $z = 0 to $gridh / 2 - 0.4 step $slice
  for $i = 0 to 3
    set $c = $y0 + $bar / 2
    set $c = $c + $i / 3 * (2 * $y1 - $bar)
    for $j = -1 to 1
      set $y = $c + $j * $bar / 4
      $x0 $y $z $strong
      $x1 $y $z $strong
      Write
    end
  end
end
% bars along y on top of them: at both
% ends and in the long distances
for $z = $gridh / 2 to $gridh step $slice
  for $i = 1 to $side + 2 step 2
    set $c = ($i * ($d1 + $d2) - $d1) / 2
    set $c = min($c, $x1 - $bar / 2)
    for $n = -1 to 1 step 2
      for $j = -1 to 1
        set $x = $n * ($c + $j * $bar / 4)
        $x $y0 $z $strong
        $x $y1 $z $strong
        Write
      end
    end
  end
end

% ---- the block, layer by layer
for $k = 0 to $layers
  set $z = $gridh + $k * $slice
  % how far the middle guide is out
  set $out = $k * $slice - $height / 2
  set $out = $out / $length + $wave
  set $out = $amp * sin(2 * $pi * $out)
  for $j = 0 to $lines
    set $y = $y0 + $j * $hatch
    $x0 $y $z $block
    for $i = -$side to $side
      % the place of guide number $i:
      % long, short, long, short ...
      set $n = abs($i)
      set $c = ceil($n / 2) * $d2
      set $c = $c + floor($n / 2) * $d1
      set $v = $y
      if $i < 0
        set $c = -$c
      elif $i == 0
        set $v = $y - $out
      end
      if abs($v) < $hole
        % half the way through the hole
        set $w = $hole * $hole - $v * $v
        set $w = sqrt($w)
        set $x = $c - $w
        $x $y $z $block
        $x $y $z 0        % laser off
        set $x = $c + $w
        $x $y $z 0
        $x $y $z $block   % and on again
      end
    end
    $x1 $y $z $block
    Write
  end
end
`;
  // ================================================================ 3. round and oval channels
  var QUADRUPOLE = `% A lattice of round and oval
% channels in a round tower, after
% Schulz et al., Nature
% Communications 13, 6597 (2022).
%
% One cell has two round and two oval
% channels. The lattice stands on its
% corner, as in the sample: then one
% oval lies and the other one stands.
% Inside a channel the laser is off. A
% second resist (SU8) fills them later.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   thesis   Schulz, doctoral thesis 2025
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
GalvoScanMode
ContinuousMode
PowerScaling 1.0
ScanSpeed 20000    % chosen
PowerValuesOn      % points have a power

% ---- powers of this simulator, in %
% (paper: more power in the ring)
var $block = 64    % chosen
var $ring = 84     % chosen

% ---- the lattice
var $in = 2.1      % inside a cell: paper
var $out = 1.6     % between cells: paper
% (the plain sample: 1.6 and 2.1)
var $rc = 0.5      % round channel: paper
var $long = 1.3    % oval, half: paper
var $short = 0.6   % oval, half: paper
var $cells = 2     % per side; paper: 5
var $height = 4.5  % paper: 1000

% ---- the tower
var $ri = 5.6      % inside; real: about 44
var $ro = 6.1      % outside; about 50
var $foot = 1.25   % foundation: chosen
var $hatch = 0.1   % lines: thesis
var $slice = 0.25  % layers: thesis
var $grow = 0.07   % holes a bit larger

% ---- worked out from these
var $pi = 3.14159265
% half a cell, seen along its diagonal
var $h = ($in + $out) / sqrt(2)
% from the middle of a cell to a channel
var $s = $in / sqrt(2)
% the lowest channel reaches further than
% the highest one: move the lattice up
var $yo = ($long - $short) / 2
var $layers = floor($height / $slice)
var $lines = floor($ro / $hatch)
var $last = $cells - 1
var $i = 0
var $j = 0
var $k = 0
var $m = 0
var $n = 0
var $q = 0
var $ax = 0
var $ay = 0
var $xc = 0
var $yc = 0
var $v = 0
var $w = 0
var $r = 0
var $t = 0
var $p = 0
var $x = 0
var $y = 0
var $z = 0
var $x0 = 0
var $x1 = 0

% ---- the foundation, with openings so
% that resist reaches the lower ends
for $z = 0 to $foot step $slice
  % the ring, with eight openings
  for $r = $ri + 0.1 to $ro step 0.15
    for $i = 0 to 96
      set $t = $i * 2 * $pi / 96
      set $x = $r * cos($t)
      set $y = $r * sin($t)
      if mod($i, 12) == 0
        $x $y $z 0
        $x $y $z $ring
      elif mod($i, 12) == 6
        $x $y $z $ring
        $x $y $z 0
      elif mod($i, 12) < 6
        $x $y $z $ring
      else
        $x $y $z 0
      end
    end
    Write
  end
  % a post under the middle of each cell,
  % between its channels
  for $i = -$last to $last
    set $m = $last - abs($i)
    for $j = -$m to $m step 2
      for $k = -2 to 2
        set $x0 = $i * $h - 0.2
        set $x1 = $i * $h + 0.2
        set $y = $j * $h + $yo + 0.35
        set $y = $y + $k * $hatch
        $x0 $y $z $ring
        $x1 $y $z $ring
        Write
      end
    end
  end
end

% ---- the tower, layer by layer
for $k = 0 to $layers
  set $z = $foot + $k * $slice
  for $j = 1 - $lines to $lines - 1
    set $y = $j * $hatch
    set $x1 = sqrt($ro * $ro - $y * $y)
    set $x0 = -$x1
    if abs($y) >= $ri
      $x0 $y $z $ring
    else
      % the ring on the left
      set $w = sqrt($ri * $ri - $y * $y)
      set $x = -$w
      $x0 $y $z $ring
      $x $y $z $ring
      $x $y $z $block
      % the columns of cells
      for $i = -$last to $last
        set $n = $last - abs($i)
        for $m = -$n to $n step 2
          % round, oval, round
          for $q = -1 to 1
            set $xc = $i * $h + $q * $s
            set $yc = $m * $h + $yo
            set $ax = $rc
            set $ay = $rc
            if $q == 0 and $y > $yc
              % the lying oval
              set $yc = $yc + $s
              set $ax = $long
              set $ay = $short
            elif $q == 0
              % the standing oval
              set $yc = $yc - $s
              set $ax = $short
              set $ay = $long
            end
            set $ax = $ax + $grow
            set $ay = $ay + $grow
            set $v = ($y - $yc) / $ay
            % no gap at the very edge: it
            % would be too short
            if abs($v) < 0.98
              set $v = sqrt(1 - $v * $v)
              set $v = $ax * $v
              set $x = $xc - $v
              $x $y $z $block
              $x $y $z 0      % laser off
              set $x = $xc + $v
              $x $y $z 0
              $x $y $z $block   % on again
            end
          end
        end
      end
      % the ring on the right
      $w $y $z $block
      $w $y $z $ring
    end
    $x1 $y $z $ring
    Write
  end
end
`;

  // ================================================================ 4. zigzag, two powers
  var ZIGZAG = `% A zigzag chain of strong cores in a
% weaker block, after Schulz et al.,
% Optics Express 30, 9869 (2022).
%
% One resist, two powers. More power
% gives a slightly higher refractive
% index, and that guides the light.
% Nothing is filled and nothing has to
% be washed out. The angle sets how near
% the second neighbour is.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   thesis   Schulz, doctoral thesis 2025
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
GalvoScanMode
ContinuousMode
PowerScaling 1.0
% slower than the paper (20000): so this
% simulator has more room between the
% weakest and the strongest power
ScanSpeed 5000     % chosen
PowerValuesOn      % points have a power

% ---- powers of this simulator, in %
% (paper: 32 and 75, where 30 just
% hardens and 100 is 55 mW)
var $weak = 40     % the block
var $core = 82     % the cores

% ---- the chain
var $angle = 40    % degrees; try 0 to 50
% (the sample: 0, 30, 40, 45 and 50)
var $d = 4         % to a neighbour: paper
var $rc = 1.3      % radius: paper
var $guides = 5    % real chain: 36
var $height = 6.5  % paper: 2000

% ---- the block
var $edge = 0.5    % chosen
var $hatch = 0.1   % lines: thesis
var $slice = 0.25  % layers: thesis

% ---- worked out from these
var $pi = 3.14159265
var $dx = $d * cos($angle * $pi / 180)
var $dy = $d * sin($angle * $pi / 180)
var $x1 = ($guides - 1) / 2 * $dx
set $x1 = $x1 + $rc + $edge
var $x0 = -$x1
var $y1 = $dy / 2 + $rc + $edge
var $layers = floor($height / $slice)
var $lines = floor(2 * $y1 / $hatch)
set $y1 = $lines * $hatch / 2
var $i = 0
var $j = 0
var $k = 0
var $c = 0
var $v = 0
var $w = 0
var $x = 0
var $y = 0
var $z = 0

% ---- the block, layer by layer. Every
% place is written once: a line changes
% its power where it enters a core
for $k = 0 to $layers
  set $z = $k * $slice
  for $j = 0 to $lines
    set $y = $j * $hatch - $y1
    $x0 $y $z $weak
    for $i = 0 to $guides - 1
      % up, down, up, down ...
      set $c = (0.5 - mod($i, 2)) * $dy
      set $v = $y - $c
      if abs($v) < $rc
        % half the way through the core
        set $w = sqrt($rc * $rc - $v * $v)
        set $c = $i - ($guides - 1) / 2
        set $c = $c * $dx
        set $x = $c - $w
        $x $y $z $weak
        $x $y $z $core
        set $x = $c + $w
        $x $y $z $core
        $x $y $z $weak
      end
    end
    $x1 $y $z $weak
    Write
  end
end
`;

  // ================================================================ 5. the diamond chain
  var DIAMOND = `% A diamond of thick cores in a
% weaker block, after Jörg et al.,
% Light: Science & Applications 9,
% 150 (2020).
%
% One resist, two powers. The cores are
% so thick that ring-shaped light fits
% into them. Light with a twist stays
% near its start, light without a twist
% spreads along the chain.
%
% All lengths in µm. After a number:
%   paper    stated in the paper
%   thesis   Schulz, doctoral thesis 2025
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
GalvoScanMode
ContinuousMode
PowerScaling 1.0
% slower than the paper (20000): so this
% simulator has more room between the
% weakest and the strongest power
ScanSpeed 5000     % chosen
PowerValuesOn      % points have a power

% ---- powers of this simulator, in %
% (paper: 35 and 60 of its machine)
var $weak = 42     % the block
var $core = 78     % the cores

% ---- the chain
var $d = 5.5       % to a neighbour: paper
var $rc = 1.9      % radius: paper
var $diamonds = 1  % paper: 6 and a half
var $height = 8    % paper: 250 to 1000

% ---- the block
var $edge = 0.5    % chosen
var $hatch = 0.1   % lines: thesis
var $slice = 0.25  % layers: thesis

% ---- worked out from these
% half a diamond, corner to corner
var $h = $d / sqrt(2)
var $x1 = $diamonds * $h + $rc + $edge
var $x0 = -$x1
var $y1 = $h + $rc + $edge
var $layers = floor($height / $slice)
var $lines = floor(2 * $y1 / $hatch)
set $y1 = $lines * $hatch / 2
var $i = 0
var $j = 0
var $k = 0
var $c = 0
var $v = 0
var $w = 0
var $x = 0
var $y = 0
var $z = 0

% ---- the block, layer by layer. Every
% place is written once: a line changes
% its power where it enters a core
for $k = 0 to $layers
  set $z = $k * $slice
  for $j = 0 to $lines
    set $y = $j * $hatch - $y1
    $x0 $y $z $weak
    % one core, a pair, one core ...
    for $i = 0 to 2 * $diamonds
      set $v = abs($y)
      if mod($i, 2) == 1
        % the pair above and below
        set $v = $v - $h
      end
      if abs($v) < $rc
        % half the way through the core
        set $w = sqrt($rc * $rc - $v * $v)
        set $c = ($i - $diamonds) * $h
        set $x = $c - $w
        $x $y $z $weak
        $x $y $z $core
        set $x = $c + $w
        $x $y $z $core
        $x $y $z $weak
      end
    end
    $x1 $y $z $weak
    Write
  end
end
`;

  // ================================================================ 6. the test block
  var TESTBLOCK = `% A small round test block: which hole
% stays open? After A. Bayazeed,
% bachelor thesis 2020 (group of
% G. von Freymann).
%
% Three rows of holes: 1, 2 and 3 µm
% wide. The part with the holes gets
% little power, the ring round it more:
% the ring keeps the block round when
% it shrinks. Give the part with the
% holes more power: every hole becomes
% narrower by the same step, and for the
% small one that is much.
%
% All lengths in µm. After a number:
%   text     stated in the thesis
%   figure   read from a figure of it
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
GalvoScanMode
ContinuousMode
PowerScaling 1.0
ScanSpeed 10000    % text: 20000
PowerValuesOn      % points have a power

% ---- powers of this simulator, in %
% (text: 37 with holes, ring 40 to 70)
var $block = 52    % try 60 and 80
var $ring = 80     % the ring

% ---- the holes
var $first = 1     % width: text, 1
var $more = 1      % per row: text, 1
var $rows = 3      % text: 5
var $holes = 3     % in a row; figure: 13
var $dx = 5        % in a row; figure: 5
var $dy = 3.3      % row to row; fig.: 10
var $height = 4    % figure: 175 or more

% ---- the block
var $ri = 7.5      % inside; figure: 40
var $ro = 8.3      % outside; figure: 50
var $foot = 1.5    % feet: chosen
var $hatch = 0.1   % lines: text
var $slice = 0.25  % layers: text

% ---- worked out from these
var $pi = 3.14159265
var $mid = ($rows - 1) / 2
var $layers = floor($height / $slice)
var $lines = floor($ro / $hatch)
% the wide holes are below: move all rows
% a little up
var $yo = $more * 0.3
var $i = 0
var $j = 0
var $k = 0
var $m = 0
var $c = 0
var $r = 0
var $t = 0
var $v = 0
var $w = 0
var $x = 0
var $y = 0
var $z = 0
var $x0 = 0
var $x1 = 0

% ---- the feet: they keep the lower ends
% open. A hole above a bar stays empty
for $z = 0 to $foot step $slice
  % a ring with eight openings
  for $r = $ri + 0.1 to $ro step 0.15
    for $i = 0 to 96
      set $t = $i * 2 * $pi / 96
      set $x = $r * cos($t)
      set $y = $r * sin($t)
      if mod($i, 12) == 0
        $x $y $z 0
        $x $y $z $ring
      elif mod($i, 12) == 6
        $x $y $z $ring
        $x $y $z 0
      elif mod($i, 12) < 6
        $x $y $z $ring
      else
        $x $y $z 0
      end
    end
    Write
  end
  % a bar between every two rows of holes
  for $m = 1 to $rows - 1
    % the place between their edges
    set $c = ($mid - $m + 0.5) * $dy
    set $c = $c + $more / 4 + $yo
    for $j = -1 to 1
      set $y = $c + $j * 0.12
      set $x1 = sqrt($ri * $ri - $y * $y)
      set $x0 = -$x1
      $x0 $y $z $ring
      $x1 $y $z $ring
      Write
    end
  end
end

% ---- the block, layer by layer
for $k = 0 to $layers
  set $z = $foot + $k * $slice
  for $j = 1 - $lines to $lines - 1
    set $y = $j * $hatch
    set $x1 = sqrt($ro * $ro - $y * $y)
    set $x0 = -$x1
    if abs($y) >= $ri
      $x0 $y $z $ring
    else
      % the ring on the left
      set $w = sqrt($ri * $ri - $y * $y)
      set $x = -$w
      $x0 $y $z $ring
      $x $y $z $ring
      $x $y $z $block
      % rows from above: 1, 2, 3 µm
      for $m = 0 to $rows - 1
        set $r = ($first + $m * $more) / 2
        set $c = ($mid - $m) * $dy + $yo
        set $v = $y - $c
        if abs($v) < $r
          set $t = sqrt($r * $r - $v * $v)
          for $i = 0 to $holes - 1
            set $c = $i - ($holes - 1) / 2
            set $c = $c * $dx
            set $x = $c - $t
            $x $y $z $block
            $x $y $z 0      % laser off
            set $x = $c + $t
            $x $y $z 0
            $x $y $z $block % on again
          end
        end
      end
      % the ring on the right
      $w $y $z $block
      $w $y $z $ring
    end
    $x1 $y $z $ring
    Write
  end
end
`;

  // ================================================================ 7. the infiltration base
  var BASE = `% The base that leads two liquids to
% different channels, at 1 : 10, after
% A. Bayazeed, bachelor thesis 2020
% (group of G. von Freymann), the
% version with high crosses, page 37.
%
% A drop at the end of a tunnel is
% pulled into the gap between its two
% walls, through an opening of the ring,
% into one half of the ring and up the
% channels above it. The wall in the
% ring keeps the two liquids apart below
% the block, bars and crosses keep them
% apart outside.
%
% The numbers are the real sizes in µm,
% times $scale. After a number:
%   text     stated in the thesis
%   figure   read from a figure of it
%   chosen   chosen for this lab

InvertZAxis 1      % dip-in: chosen
FindInterfaceAt 0  % z = 0: the glass
% (for a print 0.5: then it holds better)
GalvoScanMode
ContinuousMode
PowerScaling 1.0
% slow and strong: then one line is
% 0.4 µm wide and 1.1 µm high
LaserPower 84      % of this simulator
ScanSpeed 250      % text: 20000

var $scale = 0.1   % 1: the real size
% 1: only the left half of the block, so
% that one sees the ring and the wall.
% 0: the whole block
var $half = 1

% ---- the ring and its wall
var $ro = 50 * $scale     % figure
var $ri = 40 * $scale     % chosen
var $rh = 20 * $scale     % height: text
var $open = 25 * $scale   % figure
var $wall = 11 * $scale   % figure
% a slope on which a bar lies
var $flank = 34 * $scale  % long: figure
var $fh = 23 * $scale     % high: figure
var $fw = 24 * $scale     % wide: chosen
% a slope on which a tunnel lies
var $ey = 80 * $scale     % end: figure
var $ew = 16 * $scale     % wide: figure
% ---- the bars, along x
var $bw = 20 * $scale     % figure
var $bh = 20 * $scale     % figure
% the extra ramp at the block
var $tl = 52 * $scale     % figure
var $th = 40 * $scale     % figure
% ---- the crosses
var $cx = 250 * $scale    % figure
var $cw = 30 * $scale     % text
var $ch = 30 * $scale     % text
var $cl = 100 * $scale    % figure
var $ramp = 40 * $scale   % figure
% ---- the tunnels, along y
var $gap = 15 * $scale    % figure
var $tw = 10 * $scale     % figure
var $tend = 230 * $scale  % figure
% the stop tips beside them
var $sy = 200 * $scale    % figure
var $sw = 16 * $scale     % figure
var $sf = 15 * $scale     % flat: figure
var $sr = 37 * $scale     % ramp: figure
% ---- the block. Its channels are not to
% scale: at 1 : 10 the smallest ones
% would be 0.1 µm wide
var $bz = 17 * $scale     % figure
var $bt = 40 * $scale     % figure: 192
var $rc = 0.5      % radius of a channel
var $px = 1.7      % channel to channel
var $py = 1.9      % row to the wall
var $many = 4      % in a row of the block

% ---- the lines, in printed µm
var $hatch = 0.3   % line to line
var $slice = 0.4   % layer to layer
% so far inside the edge of a part its
% last line runs: a little more than half
% a line, because lines side by side
% harden more than one line alone
var $pen = 0.3
% a line reaches so far up and down
var $up = 0.55
% the lowest layer
var $low = 0.3
% so far one part runs into the next
var $over = 0.2

var $pi = 3.14159265
var $hole = $rc + $pen
var $n = 0
var $a = 0
var $b = 0
var $c = 0
var $e = 0
var $f = 0
var $h = 0
var $i = 0
var $k = 0
var $m = 0
var $r = 0
var $s = 0
var $t = 0
var $v = 0
var $x = 0
var $y = 0
var $z = 0
var $x0 = 0

% ---- 1. the ring with its openings, the
% wall, and the slopes for the bars
set $h = $rh - $up - $low
set $n = ceil($h / $slice)
for $k = 0 to $n
  set $z = $low + $k * $h / $n
  for $m = 0 to 2
    set $r = $ro - $ri - 2 * $pen
    set $r = $ri + $pen + $m / 2 * $r
    % half an opening, as an angle
    set $a = ($open / 2 + $pen) / $r
    set $a = $pi / 2 - $a
    for $s = -1 to 1 step 2
      % an arc from opening to opening
      for $i = -12 to 12
        set $x = $r * cos($a * $i / 12)
        set $x = $s * $x
        set $y = $r * sin($a * $i / 12)
        $x $y $z
      end
      Write
    end
  end
  for $i = -1 to 1
    set $y = $i * ($wall / 2 - $pen)
    set $b = $ri + $over
    set $a = -$b
    $a $y $z
    $b $y $z
    Write
  end
  % a slope ends the sooner, the higher
  % the layer is
  set $f = 1 - ($z + $up) / $fh
  for $i = -3 to 3
    set $y = $i / 3 * ($fw / 2 - $pen)
    for $s = -1 to 1 step 2
      set $a = $s * ($ro - 2 * $over)
      set $b = $s * ($ro + $flank * $f)
      $a $y $z
      $b $y $z
      Write
    end
  end
end

% ---- 2. the slopes for the tunnels, on
% both sides of the openings
for $k = 0 to $n
  set $z = $low + $k * $h / $n
  set $f = 1 - ($z + $up) / $rh
  for $i = 0 to 4
    set $v = $i / 4 * ($ew - 2 * $pen)
    set $v = $open / 2 + $pen + $v
    for $s = -1 to 1 step 2
      for $t = -1 to 1 step 2
        set $x = $s * $v
        set $a = $t * ($ro - 4 * $over)
        set $b = $ro + ($ey - $ro) * $f
        set $b = $t * $b
        $x $a $z
        $x $b $z
        Write
      end
    end
  end
end

% ---- 3. the crosses: a liquid that
% creeps along a bar stops at their ramps
set $h = $ch - $up - $low
set $n = ceil($h / $slice)
for $s = -1 to 1 step 2
  for $k = 0 to $n
    set $z = $low + $k * $h / $n
    set $f = 1 - ($z + $up) / $ch
    % half of the arm along y
    set $e = ($cl - $cw) / 2 * $f
    set $e = $e + $cw / 2 - $pen
    set $m = floor(2 * $e / $hatch) + 1
    for $i = 0 to $m
      set $y = (2 * $i / $m - 1) * $e
      set $a = $cw / 2 - $pen
      if abs($y) < $cw / 2
        % the arm along x, both ways
        set $a = $cw / 2 + $ramp * $f
      end
      set $b = $s * ($cx + $a)
      set $a = $s * ($cx - $a)
      $a $y $z
      $b $y $z
      Write
    end
  end
end

% ---- 4. the bars from the ring to the
% crosses: both ends lie on slopes
set $h = $bh - $up - $low
set $n = ceil($h / $slice)
% and on them the extra ramps
set $v = ceil(($th - $bh) / $slice)
for $s = -1 to 1 step 2
  for $k = 0 to $n + $v
    if $k <= $n
      set $z = $low + $k * $h / $n
      set $f = $z + $up
      set $a = $flank * (1 - $f / $fh)
      set $b = $ramp * (1 - $f / $ch)
      set $b = $cx - $cw / 2 - $b + $over
    else
      set $f = ($k - $n) / $v
      set $z = $bh + $f * ($th - $bh)
      set $z = $z - $up
      set $a = 0
      set $b = $ro + $tl * (1 - $f) + $pen
    end
    set $a = $s * ($ro + $a - $over)
    set $b = $s * $b
    for $i = 0 to 5
      set $y = $bw - 2 * $pen
      set $y = ($i / 5 - 0.5) * $y
      $a $y $z
      $b $y $z
      Write
    end
  end
end

% ---- 5. the tunnels: two walls each, and
% a stop tip outside on every wall
set $h = $rh - $up - $low
set $n = ceil($h / $slice)
for $k = 0 to $n
  set $z = $low + $k * $h / $n
  set $f = 1 - ($z + $up) / $rh
  for $s = -1 to 1 step 2
    for $t = -1 to 1 step 2
      set $a = $ro + ($ey - $ro) * $f
      set $a = $t * ($a - $over)
      set $b = $t * ($tend - $pen)
      for $i = 0 to 2
        set $x = $i / 2 * ($tw - 2 * $pen)
        set $x = $gap / 2 + $pen + $x
        set $x = $s * $x
        $x $a $z
        $x $b $z
        Write
      end
      set $a = $s * ($gap / 2 + $tw - $over)
      set $b = $gap / 2 + $tw + $sf
      set $b = $s * ($b + $sr * $f)
      for $i = -2 to 2
        set $y = $i / 2 * ($sw / 2 - $pen)
        set $y = $t * ($sy + $y)
        $a $y $z
        $b $y $z
        Write
      end
    end
  end
end

% ---- 6. the block with its channels,
% above the ring
set $h = $bt - $bz - 2 * $up
set $n = ceil($h / $slice)
set $e = $ro - $pen
for $k = 0 to $n
  set $z = $bz + $up + $k * $h / $n
  % the outline; the half block also gets
  % its flat side
  for $i = 0 to 48 / (1 + $half)
    set $a = $pi / 2 + $i * $pi / 24
    set $x = $e * cos($a)
    set $y = $e * sin($a)
    $x $y $z
  end
  $x0 $e $z
  Write
  % a ring round every channel
  for $m = 0 to $many - 1
    set $c = ($m - $many / 2 + 0.5) * $px
    for $t = -1 to 1 step 2
      for $i = 0 to 24
        set $a = $i * $pi / 12
        set $x = $c + $hole * cos($a)
        set $y = $t * $py + $hole * sin($a)
        if $half == 0 or $c < 0
          $x $y $z
        end
      end
      Write
    end
  end
  % lines along x: from edge to edge, or
  % from ring to ring
  for $y = $hatch / 2 - $e to $e step $hatch
    set $b = sqrt($e * $e - $y * $y)
    set $a = -$b
    if $half == 1
      set $b = 0
    end
    set $v = abs($y) - $py
    if abs($v) < $hole
      set $v = sqrt($hole * $hole - $v * $v)
      for $m = 0 to $many - 1
        set $c = $m - $many / 2 + 0.5
        set $c = $c * $px
        if $c < $b
          set $x = $c - $v
          $a $y $z
          $x $y $z
          Write
          set $a = $c + $v
        end
      end
    end
    $a $y $z
    $b $y $z
    Write
  end
end
`;

  // ---------------------------------------------------------------- the entries, in the order of the menu
  // A number has one of the four marks of group.js. "thesis" with a page is a doctoral or bachelor thesis named in
  // `paper`; the pages are the printed ones. Views and cuts are the ones that show the inside.
  var DLW = { objective: "63x-dill", resist: "ip-dip" };
  function entry(e) { e.objective = DLW.objective; e.resist = DLW.resist; G.add(e); }

  entry({
    id: "honeycomb-block",
    title: "Honeycomb of helical channels",
    family: "waveguides",
    note: "A polymer block with screw-shaped channels on a honeycomb, standing on its grid; filled later, they guide light.",
    what: "A tall block stands on a grid of crossed bars. Channels run through it from bottom to top, and all of them turn together like slow screws; in this short piece they only lean to one side. When the channels are filled and light goes in at the edge of the pattern, it runs along the edge in one direction only. In every real block one channel at the edge is different or missing. The question was whether the light gets past it. It does.",
    how: "holes",
    paper: cite(JOERG_2017, [JOERG_2019]),
    real: [
      row("distance to the neighbour channel", "1.40 ± 0.03", "µm", "stated", "thesis p. 79, the set with strong defects"),
      row("radius of a channel", "0.49 ± 0.03", "µm", "stated", "thesis p. 79"),
      row("wall between two channels", 0.42, "µm", "computed", "1.40 minus two radii"),
      row("radius of the screw", "0.89 ± 0.01", "µm", "stated", "thesis p. 79"),
      row("height of one turn", "85 ± 3", "µm", "stated", "thesis p. 79"),
      row("height of the block", "467.5", "µm", "computed", "5.5 turns (thesis p. 80) of 85 µm"),
      row("number of channels", "435 = 15 rows of 29", "", "read", "counted in figure 6.4c of the thesis, p. 79; one of them stands beside its row"),
      row("block, sideways", "about 45 × 45", "µm", "read", "figure 6.4c of the thesis, against its scale bar"),
    ].concat(FILLED("thesis p. 41"), [
      row("grid under the block", 20, "µm", "stated", "its height, thesis p. 40"),
      row("width of a bar of the grid", 0.5, "µm", "chosen", "the sources give only its height"),
      row("line to line, layer to layer", "0.1 and 0.25", "µm", "stated", "thesis p. 39"),
      row("scan speed", 20000, "µm/s", "stated", "thesis p. 39"),
      row("laser power", "threshold + 2 % of full power", "", "stated", "thesis p. 113; mW not given"),
      row("width of a channel in the file, before the block shrinks", 1.2, "µm", "stated", "thesis p. 40, a rule for these blocks"),
      row("what stays after shrinking", "90 % sideways, 85 % in height", "", "stated", "thesis p. 40"),
      row("sense of the screw", "right-handed", "", "chosen", "not given in the sources"),
    ]),
    finished: FINISHED,
    section: "Twenty of the 435 channels and 9 µm of the height, a tenth of one turn: on this way a channel leans by 0.6 µm to the side. The sizes across, the lines and the layers are real. The solid edge is thinner than in the sample, the grid is much lower, and the open frame that stood round the block is left out. All channels are alike here; with $miss 1 an outer one is missing at the edge, as in one of the real blocks.",
    full: [
      { name: "$cols", value: 29, note: "channels in a row" },
      { name: "$rows", value: 15, note: "rows" },
      { name: "$height", value: 468, note: "5.5 turns of 85 µm: 467.5" },
      { name: "$edge", value: 5, note: "read from the picture: 4 to 5, and about 9 on the side of the special channel" },
      { name: "$gridh", value: 20, note: "height of the grid" },
    ],
    script: HONEYCOMB,
    labels: [{ at: [3.45, 1.05, 8.6], text: "leans 0.6 µm over 9 µm", side: "right" }],
    cut: { axis: "y", at: 1.05 }, view: { azimuth: -32, elevation: 30, zoom: 1 },
  });

  entry({
    id: "ssh-chain",
    title: "SSH chain of channels",
    family: "waveguides",
    note: "A row of channels with short and long distances; the one in the middle swings out of the row and back.",
    what: "Two distances take turns in the row: short, long, short, long. The middle channel has the long one on both sides, so light that starts there stays there. In the sample this channel swings out of the row, to the front and to the back. The light stays when it swings slowly, and again when it swings fast. At speeds in between it leaks into the row. SSH stands for Su, Schrieffer and Heeger, who described such a chain.",
    how: "holes",
    paper: cite(FEDOROVA_2019, [JOERG_2019]),
    real: [
      row("radius of a channel", "0.52 ± 0.03", "µm", "stated", "paper, preprint p. 11"),
      row("short distance", "1.42 ± 0.02", "µm", "stated", "paper, preprint p. 11"),
      row("long distance", "1.69 ± 0.01", "µm", "stated", "paper, preprint p. 11"),
      row("wall at the short distance", 0.38, "µm", "computed", "1.42 minus two radii"),
      row("largest shift of the middle channel out of the row, to one side", "1.36 ± 0.04", "µm", "stated", "paper, preprint p. 12"),
      row("height of one full swing in the five chains", "979, 783, 588, 392 and 200", "µm", "stated", "paper, preprint p. 12"),
      row("height of the block", 833, "µm", "stated", "paper, preprint p. 12"),
      row("channels in a chain", 29, "", "read", "counted in figure 7c of the paper"),
      row("chain to chain", 9, "µm", "read", "thesis p. 97, top view"),
      row("block, sideways", "about 52 × 53", "µm", "read", "thesis p. 97, top view"),
    ].concat(FILLED("paper, preprint p. 11"), [
      row("grid under the block", 20, "µm", "stated", "its height, thesis p. 40"),
      row("width of a bar of the grid", 0.5, "µm", "chosen", "the sources give only its height"),
      row("line to line, layer to layer", "0.1 and 0.25", "µm", "stated", "thesis p. 39"),
      row("scan speed", 20000, "µm/s", "stated", "thesis p. 39"),
      row("laser power", "threshold + 2 % of full power", "", "stated", "thesis p. 113; mW not given"),
    ]),
    finished: FINISHED,
    section: "The nine middle channels of one chain and 9 µm of the height. The picture is cut along the row. The middle channel is just beginning to swing: at the bottom it stands in the row, at the top it has left the cut to the back. $wave says which part of the swing is shown. Four more chains and the frame with its four pillars are left out.",
    full: [
      { name: "$side", value: 14, note: "channels on each side of the middle one" },
      { name: "$height", value: 833, note: "height of the block" },
      { name: "$length", value: 979, note: "or 783, 588, 392, 200: one value for each chain" },
      { name: "$gridh", value: 20, note: "height of the grid" },
    ],
    script: SSH,
    labels: [{ at: [0, 1.2, 11.7], text: "swings out of the row", side: "left" }],
    cut: { axis: "y", at: 0 }, view: { azimuth: -32, elevation: 38, zoom: 1 },
  });

  entry({
    id: "quadrupole",
    title: "Quadrupole lattice of channels",
    family: "waveguides",
    note: "Four channels in each cell, two round and two oval, in a round tower: it can hold light in a corner.",
    what: "Each cell has two round and two oval channels. The light in an oval has a plus side and a minus side. The ovals are turned so that one of the four links of a cell gets a minus sign. With the wide distance inside the cells and the narrow one between them, light can stay in a corner of the lattice.",
    how: "holes",
    paper: cite(SCHULZ_QUAD, [SCHULZ_2025]),
    real: [
      row("radius of a round channel", 0.5, "µm", "stated", "paper, preprint p. 7"),
      row("half axes of an oval channel", "1.3 and 0.6", "µm", "stated", "paper, preprint p. 7"),
      row("distances", "2.1 and 1.6", "µm", "stated", "paper, preprint p. 7: weak and strong links"),
      row("size of one cell", 3.7, "µm", "computed", "2.1 + 1.6"),
      row("thinnest wall", 0.23, "µm", "computed", "between a round and an oval channel 1.6 µm apart"),
      row("number of cells", "5 × 5", "", "stated", "paper, preprint p. 13"),
      row("height of the tower", 1000, "µm", "stated", "paper, preprint p. 7"),
      row("extra channel that brings the light in, distance from a corner", 2.1, "µm", "stated", "paper, preprint p. 9; not in this job"),
      row("round tower, outside and inside the ring", "about 100 and 88", "µm", "read", "supplement, figure S3b"),
    ].concat(FILLED("paper, preprint p. 7"), [
      row("power of the ring", "more than the inside", "", "stated", "paper, preprint p. 14; no number"),
      row("line to line, layer to layer", "0.1 and 0.25", "µm", "stated", "thesis p. 31"),
      row("foundation", "eight openings and a post under each cell", "", "chosen", "the thesis (p. 31) says that it has openings, not how large they are"),
    ]),
    finished: "The paper gives the sizes of the sample, and so does this job. The resist shrinks when it is developed (supplement of the paper), so the file of a print has to be a little larger. The paper does not say by how much; for other blocks of the group about 90 % was left sideways and 85 % in height (C. Jörg, doctoral thesis, 2019, p. 40).",
    section: "Four of the 25 cells and 4.5 µm of the 1 mm, in a small tower with a thin ring. The picture is cut level, a little under the top. The pattern stands on its corner, as in the sample. Left out are the extra channel at one corner and the wide bowl on top. Swap the values of $in and $out and you have the other sample, which has no light in the corner.",
    full: [
      { name: "$cells", value: 5, note: "cells along a side" },
      { name: "$height", value: 1000, note: "height of the tower" },
      { name: "$ri", value: 44, note: "read from the picture" },
      { name: "$ro", value: 50, note: "read from the picture" },
    ],
    script: QUADRUPOLE,
    cut: { axis: "z", at: 3.5 }, view: { azimuth: -14, elevation: 54, zoom: 1.05 },
  });

  entry({
    id: "zigzag-cores",
    title: "Zigzag chain, two powers",
    family: "waveguides",
    note: "Light guides written with more power inside a weaker block; the angle of the zigzag is a switch.",
    what: "Everything is one resist. Where the laser is stronger the polymer has a slightly higher refractive index, and light stays in there. Light also couples to the second neighbour. The angle of the zigzag changes this link from one sign to the other, and near 40 degrees it is zero.",
    how: "cores",
    paper: cite(SCHULZ_OE, [SCHULZ_2025]),
    real: [
      row("radius of a core", 1.3, "µm", "stated", "paper, preprint p. 5"),
      row("distance to the next core", 4, "µm", "stated", "paper, preprint p. 4"),
      row("angles of the five chains", "45, 30, 0, 40 and 50", "degrees", "stated", "thesis p. 42"),
      row("distance to the second neighbour at 40 degrees", 6.13, "µm", "computed", "2 × 4 µm × cos 40°"),
      row("length of the cores", 2000, "µm", "stated", "paper, preprint p. 4"),
      row("cores in the chain at 40 degrees", 36, "", "read", "counted, thesis p. 42"),
      row("chain to chain", "about 15", "µm", "read", "thesis p. 42"),
      row("power in the cores", "75 %", "", "stated", "paper, preprint p. 5; 100 % = 55 mW before the objective"),
      row("power round them", "32 %", "", "stated", "paper, preprint p. 5; the resist just hardens at 30 %"),
      row("step of the refractive index", 0.006, "", "stated", "paper, preprint p. 4"),
      row("scan speed", 20000, "µm/s", "stated", "paper, preprint p. 5; 5 000 here"),
      row("line to line, layer to layer", "0.1 and 0.25", "µm", "stated", "thesis p. 31"),
      row("after the print", "top dipped into PGMEA for 1 minute, then 60 s of UV light", "", "stated", "paper, preprint p. 5; the block is not developed as a whole"),
    ],
    section: "Five of the 36 cores of one chain and 6.5 µm of the 2 mm. The picture is cut upright through the two cores in front: the light parts got more laser power, and the light runs up in them. The other four chains and the strong ring round the tower are left out. The job scans slower than the paper and has its own two powers, so that this simulator shows a solid but weaker block and clearly stronger cores.",
    full: [
      { name: "$guides", value: 36, note: "with $angle 40; 34, 32, 30 and 38 with 45, 30, 0 and 50" },
      { name: "$height", value: 2000, note: "length of the cores" },
    ],
    script: ZIGZAG,
    cut: { axis: "y", at: -1.286 }, view: { azimuth: -28, elevation: 38, zoom: 1 },
  });

  entry({
    id: "diamond-chain",
    title: "Diamond chain, two powers",
    family: "waveguides",
    note: "Diamonds of thick cores in a weaker block, made for ring-shaped light with a twist.",
    what: "One core, a pair, one core, a pair: the cores form diamonds that stand on their corners. They are so thick that ring-shaped light fits into them. Light with a twist stays near the place where it starts, light without a twist spreads along the chain. So the twist works like a magnetic field that one can switch.",
    how: "cores",
    paper: cite(JOERG_2020, [SCHULZ_2025]),
    real: [
      row("radius of a core", 1.9, "µm", "stated", "paper, preprint p. 7"),
      row("distance to the next core", 5.5, "µm", "stated", "paper, preprint p. 7"),
      row("gap between two cores", 1.7, "µm", "computed", "5.5 minus two radii"),
      row("diamond to diamond", 7.78, "µm", "computed", "5.5 µm times the square root of 2"),
      row("number of cores", 21, "", "stated", "paper, preprint p. 15: seven cells of three, so six closed diamonds and an open pair"),
      row("lengths", "250, 500, 750 and 1000", "µm", "stated", "paper, preprint p. 7"),
      row("power in the cores and round them", "60 % and 35 %", "", "stated", "paper, preprint p. 7; what 100 % means is not given"),
      row("step of the refractive index", 0.008, "", "stated", "paper, preprint p. 7"),
      row("scan speed", 20000, "µm/s", "stated", "paper, preprint p. 7; 5 000 here"),
      row("line to line, layer to layer", "0.1 and 0.25", "µm", "stated", "thesis of 2025, p. 31, for prints with two powers"),
      row("development", "none", "", "stated", "paper, preprint p. 7: the top was only cleaned"),
    ],
    section: "One of the six diamonds and 8 µm of the height. The picture is cut upright through the core in front; the other three show as rings on the top. The open pair at the end of the chain is left out. The job scans slower than the paper and has its own two powers. The sample was not developed at all; this simulator develops every print, and the block has nothing in it that could be washed out.",
    full: [
      { name: "$diamonds", value: 6, note: "closed diamonds" },
      { name: "$height", value: 1000, note: "or 250, 500, 750" },
    ],
    script: DIAMOND,
    cut: { axis: "y", at: -3.889 }, view: { azimuth: -30, elevation: 42, zoom: 0.95 },
  });

  entry({
    id: "test-block",
    title: "Test block for hole size and power",
    family: "waveguides",
    note: "Holes of 1, 2 and 3 µm in a round block with a strong ring: it shows which hole stays open at which power.",
    what: "The inner part is written with little power, so that the holes stay open. The ring round it gets more power and keeps the block round while it shrinks. The group wrote such blocks with many powers, filled them, and looked at which holes had taken up the liquid.",
    how: "holes",
    paper: cite(BAYAZEED_2020),
    real: [
      row("width of the holes", "1, 2, 3, 4 and 5", "µm", "stated", "p. 28"),
      row("holes in a row", 13, "", "read", "p. 26, one width in each row"),
      row("hole to hole, row to row", "about 5 and 10", "µm", "read", "p. 26 and 28"),
      row("block, outside and inside the ring", "about 100 and 80", "µm", "read", "p. 26 and 28"),
      row("height", "at least 175", "µm", "read", "p. 27, a block that had fallen over; the planned height is not given"),
      row("power inside", "37 %", "", "stated", "p. 25; the resist began to harden somewhere between 35 and 42 %; mW not given"),
      row("power of the ring", "40 to 70 %", "", "stated", "p. 26"),
      row("scan speed", 20000, "µm/s", "stated", "p. 25; 10 000 here"),
      row("line to line, layer to layer", "0.1 and 0.25", "µm", "stated", "p. 25"),
      row("ring 50 %, inside 40 %", "2 to 5 µm filled, 1 µm not", "", "stated", "p. 28"),
      row("height of the feet", 1.5, "µm", "chosen", "not given for this block"),
    ],
    section: "A small round block of its own, not a piece of the large one: 17 µm wide instead of 100, so that ring, holes and feet are seen together. It has three rows of three holes, and the rows are closer. In the simulator the 1 µm holes come out 0.83 µm wide. With $block 80 they are 0.73 µm wide. The wide holes also lose 0.1 µm, but for them that is little. Whether liquid gets in is not simulated.",
    full: [
      { name: "$rows", value: 5, note: "1 to 5 µm" },
      { name: "$holes", value: 13, note: "in a row; at 5 µm distance the 5 µm holes touch" },
      { name: "$dy", value: 10, note: "row to row" },
      { name: "$ri", value: 40, note: "read from the picture" },
      { name: "$ro", value: 50, note: "read from the picture" },
      { name: "$height", value: 175, note: "at least this" },
    ],
    script: TESTBLOCK,
    cut: { axis: "x", at: 0 }, view: { azimuth: 62, elevation: 36, zoom: 1 },
  });

  entry({
    id: "infiltration-base",
    title: "Infiltration base for two liquids",
    family: "base",
    note: "The printed base under a block, at 1 : 10: two tunnels bring two liquids to different channels.",
    what: "A drop at the end of a tunnel is pulled into the gap between its two walls. It flows through an opening into one half of the ring and up into the channels above. The wall in the ring keeps the two liquids apart. The bars with their high crosses, and the ramps beside the tunnels, stop liquid that creeps along the outside.",
    how: "solid",
    paper: cite(BAYAZEED_2020),
    real: [
      row("height of the ring", 20, "µm", "stated", "p. 35"),
      row("ring, outside", "about 100", "µm", "read", "p. 35, set equal to the block"),
      row("ring, inside", 80, "µm", "chosen", "not given"),
      row("thickness of the wall in the ring", "about 11", "µm", "read", "p. 35; that there is one wall is stated on p. 36"),
      row("openings of the ring", "about 25", "µm", "read", "p. 35"),
      row("crosses, height and width", "30 and 30", "µm", "stated", "p. 37"),
      row("middle of a cross to middle of the block", "about 250", "µm", "read", "p. 36 and 37"),
      row("cross, tip to tip", "about 100", "µm", "read", "p. 36 and 37"),
      row("bars, height and width", "20 and 20", "µm", "read", "p. 36"),
      row("tunnels, gap and walls", "about 15 and 10", "µm", "read", "p. 37"),
      row("end of a tunnel to middle of the block", "about 230", "µm", "read", "p. 37"),
      row("height of the tunnels", 20, "µm", "chosen", "not given; set equal to the ring"),
      row("whole base", "about 600 × 460", "µm", "read", "p. 37"),
      row("height of the block", "at least 175", "µm", "read", "p. 27, a block that had fallen over; 2.3 µm here, which is 23 at this scale"),
      row("filled as planned, with two liquids", "90 %", "", "stated", "p. 37; the number of samples is not given"),
    ],
    section: "The whole base at a tenth of its size, the version with high crosses. The picture looks at the middle; zoom out for the crosses at the ends. On the ring stands only the stump of the block: its left half, cut off at an eighth of its height, so that one sees the ring and the wall below it. Its channels are not to scale: at 1 : 10 the smallest ones would be 0.1 µm wide. One line is as thick as 4 µm of the real base, so the ramps are steps here.",
    full: [
      { name: "$scale", value: 1, note: "the channels and the lines keep their size; larger than the field of the lens, so a machine writes it in parts, with stage moves, and this job does not" },
      { name: "$half", value: 0, note: "the whole block instead of its left half" },
      { name: "$bt", value: 192, note: "in place of the 40: the top of the whole block" },
    ],
    script: BASE,
    labels: [{ at: [-3, 2, 4], text: "half of the block", side: "left" }, { at: [-1.7, -9, 2], text: "tunnel", side: "left" }, { at: [10, -1, 2.2], text: "stop bar", side: "right" }],
    cut: null, view: { azimuth: 20, elevation: 33, zoom: 3.2, target: [0.5, 0, 1.8] },
  });
});
