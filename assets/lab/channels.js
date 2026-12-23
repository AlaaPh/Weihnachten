/* DLWChannels: a printed polymer block with open, hollow channels, whose channels can be chosen
 * and filled one by one. Reference: assets/lab/CHANNELS.md. Tests: tools/lab/test-hollow.js.
 *
 *   DLWChannels.sets                    the two sets of dimensions of the helical array paper
 *   DLWChannels.design(params)          the block as numbers: channels, block, grid, problems
 *   DLWChannels.script(params)          the same block as a GWL print job with $variables
 *   DLWChannels.simulate(design, o)     print and develop it in the simulator (GWL, PrintSim)
 *   DLWChannels.drawn(design, o)        the exact shape as a field, without the simulator
 *   DLWChannels.check(design, field)    are the channels open, the walls closed, is it one piece?
 *   DLWChannels.create(stage, options)  the 3D view on a Stage3D stage: choose, fill, cut away
 *
 * Everything above create() is pure logic and runs in node too. A teaching simulation: sizes,
 * powers and results are the threshold model's (assets/lab/MODEL.md), not those of a real print.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const gwl = () => node ? require("./gwl.js") : root.GWL;
  const sim = () => node ? require("./sim.js") : root.PrintSim;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const short = (v, d) => String(+(+v).toFixed(d === undefined ? 4 : d));

  // ---------------------------------------------------------------- the numbers
  // Jörg et al., New J. Phys. 19 (2017), doi:10.1088/1367-2630/aa7c82; quotes in data/facts.json (W2609416912).
  // spacing: distance of neighbouring channels, radius: of a channel, helixRadius, helixPitch: of its axis, turns: height of the
  // real sample in helix pitches. µm.
  const sets = {
    weak: { name: "weak modulation", spacing: 1.65, radius: 0.37, helixRadius: 0.36, helixPitch: 72, turns: 6.5 },
    strong: { name: "strong modulation", spacing: 1.40, radius: 0.49, helixRadius: 0.89, helixPitch: 85, turns: 5.5 },
  };
  const SOURCE = { paper: "W2609416912", doi: "10.1088/1367-2630/aa7c82" };

  // What the paper does not state is chosen for the teaching model.
  const DEFAULTS = {
    set: "weak", cols: 4, rows: 3, height: 5, helix: true,
    edge: 0.5,        // polymer between the outer channels and the side of the block
    gridHeight: 1.6,  // two layers of bars between the glass and the block
    bar: 0.36,        // width of a bar
    marker: 0.5,      // a fin at the corner of channel 1, so that the numbers are never in doubt
    power: 50, speed: 10000, slice: 0.3, hatch: 0.2,
    grow: 0.11,       // the ring of a channel is written this far outside its wall: half a line of the simulator, and a little
  };
  // The range in which tools/lab/test-hollow.js proves the block open, closed and in one piece.
  const RANGES = {
    spacing: [1.4, 3], radius: [0.3, 0.8], wall: 0.4, cols: [2, 6], rows: [1, 4], height: [2, 12], gridHeight: [1.2, 3],
    helixRadius: [0, 1], helixPitch: [40, 200], power: [46, 52],
  };

  function read(params) {
    const p = Object.assign({}, DEFAULTS, params || {});
    const s = sets[p.set] || sets.weak;
    ["spacing", "radius", "helixRadius", "helixPitch", "turns"].forEach((k) => { if (!isFinite(p[k]) || p[k] === null) p[k] = s[k]; });
    if (!p.helix) p.helixRadius = 0;
    p.cols = Math.max(1, Math.round(p.cols)); p.rows = Math.max(1, Math.round(p.rows));
    return p;
  }

  /* The block as numbers. The channels sit on a honeycomb: zigzag rows along x, 1.5 spacings
     apart; along a row the channels step up and down by a quarter spacing. Channel 1 is at the
     marker (low x, low y); the numbers run along x, then row by row along y. */
  function design(params) {
    const p = read(params);
    const dx = p.spacing * Math.sqrt(3) / 2, dy = 1.5 * p.spacing, tau = 2 * Math.PI / p.helixPitch, R = p.helixRadius;
    const sway = 2 * R * Math.sin(Math.min(Math.PI / 2, tau * p.height / 4)), mid = tau * p.height / 2;
    const X = (p.cols - 1) * dx / 2 + p.radius + p.edge + sway, Y = (p.rows - 1) * dy / 2 + p.spacing / 4 + p.radius + p.edge + sway;
    const z0 = p.gridHeight, z1 = p.gridHeight + p.height;
    // how far all axes are shifted at height z: they lean together, and are in place at half height
    const shift = (z) => { const f = tau * (clamp(z, z0, z1) - z0); return [R * (Math.cos(f) - Math.cos(mid)), R * (Math.sin(f) - Math.sin(mid))]; };
    const channels = [];
    for (let m = 0; m < p.rows; m++) for (let k = 0; k < p.cols; k++) {
      const x = (k - (p.cols - 1) / 2) * dx, y = (m - (p.rows - 1) / 2) * dy + ((k + m) % 2 ? -1 : 1) * p.spacing / 4;
      channels.push({ number: channels.length + 1, col: k, row: m, x: x, y: y, radius: p.radius,
        at: (z) => { const s = shift(z); return [x + s[0], y + s[1], z]; } });
    }
    channels.forEach((c) => { c.neighbours = channels.filter((d) => d !== c && Math.hypot(d.x - c.x, d.y - c.y) < 1.01 * p.spacing).map((d) => d.number); });
    const lower = [], upper = [], s0 = shift(z0);
    for (let i = 0; i <= p.cols; i += 2) lower.push(i === 0 ? -X + p.bar / 2 : i >= p.cols - 1 ? X - p.bar / 2 : (i - p.cols / 2) * dx);
    if (p.cols % 2) lower[lower.length - 1] = X - p.bar / 2;
    for (let i = 0; i <= p.rows; i++) upper.push(i === 0 ? -Y + p.bar / 2 : i === p.rows ? Y - p.bar / 2 : (i - p.rows / 2) * dy + s0[1]);
    const problems = [], out = (k, v) => { const r = RANGES[k]; if (v < r[0] - 1e-9 || v > r[1] + 1e-9) problems.push(k + " " + short(v) + " is outside " + r[0] + " to " + r[1]); };
    ["spacing", "radius", "cols", "rows", "height", "gridHeight", "helixRadius", "helixPitch", "power"].forEach((k) => out(k, p[k]));
    if (p.spacing - 2 * p.radius < RANGES.wall - 1e-9) problems.push("the wall between two channels is thinner than " + RANGES.wall + " µm");
    return { params: p, channels: channels, count: channels.length, dx: dx, dy: dy, shift: shift,
      block: [[-X, -Y, z0], [X, Y, z1]], grid: { height: z0, half: z0 / 2, lower: lower, upper: upper, bar: p.bar },
      marker: [[-X - p.marker, -Y, z0], [-X, -Y + 0.3, z1]], wall: p.spacing - 2 * p.radius,
      real: { height: p.turns * p.helixPitch, turns: p.turns, share: p.height / (p.turns * p.helixPitch) },
      problems: problems, ok: !problems.length, script: () => script(p) };
  }

  // ---------------------------------------------------------------- the print job
  function script(params) {
    const p = read(params), s = sets[p.set] || sets.weak;
    const stated = (k) => p[k] === s[k] ? "% STATED" : "% CHOSEN";
    const L = [
      "% Hollow waveguide block, after Jörg et al. (2017), doi:" + SOURCE.doi,
      "% The inverse of a waveguide array: the channels stay unwritten and are filled later.",
      "% STATED  = a number of the paper.   CHOSEN = chosen for this teaching model.",
      "% The powers are those of the simulator's threshold model, not the paper's recipe.",
      "% A short section to true scale across: the real sample is " + short(p.turns) + " helix pitches high (" + short(p.turns * p.helixPitch) + " µm).",
      "",
      "GalvoScanMode",
      "ContinuousMode",
      "PowerScaling 1.0",
      "InvertZAxis 1              % dip-in, as in the paper: z counts away from the glass",
      "LaserPower " + short(p.power) + "              % CHOSEN: with 40 the simulator leaves bubbles in the walls",
      "ScanSpeed " + short(p.speed) + "            % CHOSEN",
      "",
      "% ---- the channels",
      "var $spacing = " + short(p.spacing) + "        " + stated("spacing") + ": distance between neighbouring channels, µm",
      "var $radius = " + short(p.radius) + "         " + stated("radius") + ": radius of a channel, µm",
      "var $helixR = " + short(p.helixRadius) + "         " + stated("helixRadius") + ": radius of the helix (0: straight channels), µm",
      "var $pitch = " + short(p.helixPitch) + "            " + stated("helixPitch") + ": pitch of the helix, µm",
      "var $cols = " + p.cols + "              % CHOSEN: channels along x",
      "var $rows = " + p.rows + "              % CHOSEN: zigzag rows along y",
      "var $height = " + short(p.height) + "            % CHOSEN: height of the block, µm (the real one: " + short(p.turns * p.helixPitch) + ")",
      "",
      "% ---- the block, all CHOSEN",
      "var $edge = " + short(p.edge) + "            % polymer outside the outer channels, µm",
      "var $gridH = " + short(p.gridHeight) + "           % the supporting grid: it keeps the lower ends open, µm",
      "var $bar = " + short(p.bar) + "            % width of a bar of the grid, µm",
      "var $marker = " + short(p.marker) + "          % the fin at the corner of channel 1, µm",
      "var $slice = " + short(p.slice) + "           % distance of the layers, µm",
      "var $hatch = " + short(p.hatch) + "           % distance of the lines in a layer, µm",
      "var $grow = " + short(p.grow) + "          % rings are written this far outside the channel wall, µm",
      "",
      "% ---- worked out from the numbers above",
      "var $pi = 3.14159265",
      "var $dx = $spacing * sqrt(3) / 2      % from channel to channel along x",
      "var $dy = $spacing * 1.5              % from row to row",
      "var $ring = $radius + $grow",
      "var $sway = 2 * $helixR * sin(min($pi / 2, $pi * $height / $pitch / 2))",
      "var $x1 = ($cols - 1) * $dx / 2 + $radius + $edge + $sway",
      "var $y1 = ($rows - 1) * $dy / 2 + $spacing / 4 + $radius + $edge + $sway",
      "var $x0 = -$x1",
      "var $y0 = -$y1",
      "var $mid = $pi * $height / $pitch     % the helix angle at half height",
      "var $layers = floor($height / $slice + 0.5)",
      "var $l = 0",
      "var $i = 0",
      "var $s = 0",
      "var $sx = 0",
      "var $sy = $helixR * (0 - sin($mid))",
      "var $phi = 0",
      "var $z = 0",
      "var $c = 0",
      "var $u = 0",
      "var $v = 0",
      "var $cx = 0",
      "var $cy = 0",
      "var $d = 0",
      "var $m = 0",
      "var $k = 0",
      "var $n = 0",
      "var $step = 0",
      "if $spacing - 2 * $radius < " + short(RANGES.wall),
      "  MessageOut \"The walls between the channels are thinner than this job was tested for\"",
      "end",
      "",
      "% ---- the grid: bars along y on the glass ...",
      "for $l = 0 to 2",
      "  set $z = 0.1 + $l * ($gridH / 2 - 0.3) / 2",
      "  for $i = 0 to floor(($cols + 1) / 2)",
      "    set $c = (2 * $i - $cols / 2) * $dx",
      "    if $i == 0",
      "      set $c = $x0 + $bar / 2",
      "    elif 2 * $i >= $cols - 1",
      "      set $c = $x1 - $bar / 2",
      "    end",
      "    for $s = 0 to 2",
      "      set $u = $c + ($s - 1) * $bar / 3",
      "      $u $y0 $z",
      "      $u $y1 $z",
      "      Write",
      "    end",
      "  end",
      "end",
      "% ... and bars along x on top of them, between the rows of channels",
      "for $l = 0 to 3",
      "  set $z = $gridH / 2 + $l * $gridH / 6.4",
      "  for $i = 0 to $rows",
      "    set $c = ($i - $rows / 2) * $dy + $sy",
      "    if $i == 0",
      "      set $c = $y0 + $bar / 2",
      "    elif $i == $rows",
      "      set $c = $y1 - $bar / 2",
      "    end",
      "    for $s = 0 to 2",
      "      set $u = $c + ($s - 1) * $bar / 3",
      "      $x0 $u $z",
      "      $x1 $u $z",
      "      Write",
      "    end",
      "  end",
      "end",
      "",
      "% ---- the block, layer by layer",
      "for $l = 0 to $layers - 1",
      "  set $z = $gridH + ($l + 0.5) * $height / $layers",
      "  set $phi = 2 * $mid * ($l + 0.5) / $layers",
      "  set $sx = $helixR * (cos($phi) - cos($mid))     % all channels lean together",
      "  set $sy = $helixR * (sin($phi) - sin($mid))",
      "  $x0 $y0 $z                            % the outline",
      "  $x1 $y0 $z",
      "  $x1 $y1 $z",
      "  $x0 $y1 $z",
      "  $x0 $y0 $z",
      "  Write",
      "  for $i = 0 to 2                       % the marker: channel 1 is at this corner",
      "    set $u = $y0 + $i * 0.15",
      "    set $v = $x0 - $marker",
      "    $v $u $z",
      "    $x0 $u $z",
      "    Write",
      "  end",
      "  % a ring around every channel; number n = $cols * $m + $k + 1",
      "  for $m = 0 to $rows - 1",
      "    for $k = 0 to $cols - 1",
      "      set $cx = ($k - ($cols - 1) / 2) * $dx + $sx",
      "      set $cy = ($m - ($rows - 1) / 2) * $dy + (1 - 2 * mod($k + $m, 2)) * $spacing / 4 + $sy",
      "      for $i = 0 to 24",
      "        set $u = $cx + $ring * cos($i * $pi / 12)",
      "        set $v = $cy + $ring * sin($i * $pi / 12)",
      "        $u $v $z",
      "      end",
      "      Write",
      "    end",
      "  end",
      "  % the filling: lines that stop at every ring and go on behind it",
      "  if mod($l, 2) == 0                    % even layers: along x",
      "    set $n = floor(2 * $y1 / $hatch)",
      "    set $step = 2 * $y1 / $n",
      "    for $i = 1 to $n - 1",
      "      set $v = $y0 + $i * $step",
      "      set $m = floor(($v - $sy) / $dy + $rows / 2)      % the row of channels this line meets",
      "      set $m = min($rows - 1, 0 - min(0, 0 - $m))",
      "      set $u = $x0",
      "      for $k = 0 to $cols - 1",
      "        set $cx = ($k - ($cols - 1) / 2) * $dx + $sx",
      "        set $cy = ($m - ($rows - 1) / 2) * $dy + (1 - 2 * mod($k + $m, 2)) * $spacing / 4 + $sy",
      "        set $d = $ring * $ring - ($v - $cy) * ($v - $cy)",
      "        if $d > 0",
      "          $u $v $z",
      "          set $u = $cx - sqrt($d)",
      "          $u $v $z",
      "          Write",
      "          set $u = $cx + sqrt($d)",
      "        end",
      "      end",
      "      $u $v $z",
      "      $x1 $v $z",
      "      Write",
      "    end",
      "  else                                  % odd layers: along y",
      "    set $n = floor(2 * $x1 / $hatch)",
      "    set $step = 2 * $x1 / $n",
      "    for $i = 1 to $n - 1",
      "      set $u = $x0 + $i * $step",
      "      set $k = floor(($u - $sx) / $dx + $cols / 2)      % the column of channels this line meets",
      "      set $k = min($cols - 1, 0 - min(0, 0 - $k))",
      "      set $v = $y0",
      "      for $m = 0 to $rows - 1",
      "        set $cx = ($k - ($cols - 1) / 2) * $dx + $sx",
      "        set $cy = ($m - ($rows - 1) / 2) * $dy + (1 - 2 * mod($k + $m, 2)) * $spacing / 4 + $sy",
      "        set $d = $ring * $ring - ($u - $cx) * ($u - $cx)",
      "        if $d > 0",
      "          $u $v $z",
      "          set $v = $cy - sqrt($d)",
      "          $u $v $z",
      "          Write",
      "          set $v = $cy + sqrt($d)",
      "        end",
      "      end",
      "      $u $v $z",
      "      $u $y1 $z",
      "      Write",
      "    end",
      "  end",
      "end",
    ];
    return L.join("\n") + "\n";
  }

  // ---------------------------------------------------------------- the two fields
  const OBJECTIVE = "63x-dill", RESIST = "ip-dip";

  /* Print the block in the simulator. o: { cell (0.07 µm; the smaller, the finer and slower) }.
     Returns { job, field, develop() }; fill the field with field.addUntil(Infinity, milliseconds). */
  function simulate(d, o) {
    const G = gwl(), S = sim(), cell = o && o.cell || 0.07;
    const run = G.run(d.script(), { machine: { referencePowerMw: 50, fieldDiameter: S.objectives[OBJECTIVE].field, configuration: "dip-in" } });
    if (!run.ok) throw new Error("the script of the block has an error: " + run.problems[0].message);
    const job = S.plan(run.events, { objective: OBJECTIVE, resist: RESIST }), b = job.fieldBox;
    const dims = [0, 1, 2].map((a) => Math.round((b[1][a] - b[0][a]) / (a < 2 ? cell : 1.5 * cell)) + 1);
    const f = S.field(job, { box: b, cells: dims });
    return { run: run, job: job, field: f, develop: () => S.develop(f) };
  }

  /* The exact shape, as a field like the simulator's: 1 on the surface, above 1 in the polymer.
     o: { cell (0.07), cellZ (1.5 cells; larger for a tall block) } */
  function drawn(d, o) {
    const cell = o && o.cell || 0.07, cz = o && o.cellZ || 1.5 * cell, B = d.block, M = d.marker, g = d.grid, pad = 2 * cell;
    const box = [[M[0][0] - pad, B[0][1] - pad, 0], [B[1][0] + pad, B[1][1] + pad, B[1][2] + 2 * cz]];
    const dims = [0, 1, 2].map((a) => Math.round((box[1][a] - box[0][a]) / (a < 2 ? cell : cz)) + 1);
    const h = [0, 1, 2].map((a) => (box[1][a] - box[0][a]) / (dims[a] - 1)), data = new Float32Array(dims[0] * dims[1] * dims[2]);
    const inside = (v, lo, hi) => Math.min(v - lo, hi - v), top = 3 * cell;
    let p = 0;
    for (let k = 0; k < dims[2]; k++) {
      const z = k * h[2], s = d.shift(z), hz = Math.max(cz / cell, 1);
      const zBlock = inside(z, B[0][2], B[1][2]) / hz, zLow = z <= g.half ? top : (g.half - z) / hz, zUp = inside(z, g.half - 0.05, g.height + 0.1) / hz;
      for (let j = 0; j < dims[1]; j++) {
        const y = box[0][1] + j * h[1], yb = inside(y, B[0][1], B[1][1]);
        let bars = -top;
        if (zUp > -top) for (let i = 0; i < g.upper.length; i++) bars = Math.max(bars, g.bar / 2 - Math.abs(y - g.upper[i]));
        for (let i = 0; i < dims[0]; i++, p++) {
          const x = box[0][0] + i * h[0], xb = inside(x, B[0][0], B[1][0]);
          let v = -top;
          if (zBlock > -top) {
            v = Math.min(zBlock, xb, yb);
            if (v > -top) for (let c = 0; c < d.channels.length; c++) {
              const q = d.channels[c], ax = x - q.x - s[0], ay = y - q.y - s[1];
              if (Math.abs(ax) < 1.5 && Math.abs(ay) < 1.5) v = Math.min(v, Math.hypot(ax, ay) - q.radius);
            }
            v = Math.max(v, Math.min(zBlock, inside(x, M[0][0], M[1][0] + 0.2), inside(y, M[0][1], M[1][1])));
          }
          if (zUp > -top) v = Math.max(v, Math.min(zUp, bars, xb));
          if (zLow > -top) for (let q = 0; q < g.lower.length; q++) v = Math.max(v, Math.min(zLow, g.bar / 2 - Math.abs(x - g.lower[q]), yb));
          data[p] = 1 + clamp(v, -top, top) / top;
        }
      }
    }
    return { data: data, dims: dims, box: box, cell: h };
  }

  // ---------------------------------------------------------------- is it hollow?
  /* Numbers from a field (the simulator's or the drawn one); 1 or more is polymer.
     -> { ok, open, closed, onePiece, voids (µm³), parts, channels: [{ number, open, bottom, top, leaks,
          radius: { min, mean, max } }], radius: { min, mean, max } }
     open: from the middle of the channel the empty space reaches the outside at both ends: at the
     top, and at the bottom through the grid to its sides. leaks: between its two ends a channel is
     connected with another channel or with the outside. voids: closed bubbles in the polymer. */
  function check(d, f) {
    const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], N = nx * ny * nz, data = f.data, XY = nx * ny;
    const lo = f.box[0], c = f.cell, z0 = d.block[0][2], z1 = d.block[1][2];
    const at = (x, y, z) => clamp(Math.round((x - lo[0]) / c[0]), 0, nx - 1) + nx * (clamp(Math.round((y - lo[1]) / c[1]), 0, ny - 1) + ny * clamp(Math.round((z - lo[2]) / c[2]), 0, nz - 1));
    // flood fill over empty (or solid) samples, between two layers; marks what it reached
    const flood = function (seeds, solid, mark, value, k0, k1) {
      const stack = [];
      const push = (p) => { if (!mark[p] && (data[p] >= 1) === solid) { mark[p] = value; stack.push(p); } };
      seeds.forEach(push);
      let n = 0;
      while (stack.length) {
        const p = stack.pop(), i = p % nx, j = (p / nx | 0) % ny, k = p / XY | 0;
        n++;
        if (i > 0) push(p - 1); if (i < nx - 1) push(p + 1);
        if (j > 0) push(p - nx); if (j < ny - 1) push(p + nx);
        if (k > k0) push(p - XY); if (k < k1) push(p + XY);
      }
      return n;
    };
    const layer = (z) => clamp(Math.round((z - lo[2]) / c[2]), 0, nz - 1);
    const sample = function (x, y, z) {   // trilinear
      const u = [(x - lo[0]) / c[0], (y - lo[1]) / c[1], (z - lo[2]) / c[2]], i = [0, 1, 2].map((a) => clamp(Math.floor(u[a]), 0, f.dims[a] - 2)), t = u.map((q, a) => clamp(q - i[a], 0, 1));
      let s = 0;
      for (let q = 0; q < 8; q++) s += data[i[0] + (q & 1) + nx * (i[1] + (q >> 1 & 1) + ny * (i[2] + (q >> 2)))] * (q & 1 ? t[0] : 1 - t[0]) * (q >> 1 & 1 ? t[1] : 1 - t[1]) * (q >> 2 ? t[2] : 1 - t[2]);
      return s;
    };
    const kLow = layer(z0 + 0.25), kHigh = layer(z1 - 0.25), kMid = layer((z0 + z1) / 2), zOf = (k) => lo[2] + k * c[2];
    const sides = [];
    for (let k = 0; k <= layer(z0 - 0.3); k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) sides.push(i + nx * (j + ny * k));
    const above = [];
    for (let p = N - XY; p < N; p++) above.push(p);
    const walls = new Uint8Array(N), fromBelow = new Uint8Array(N), fromAbove = new Uint8Array(N);
    flood(sides, false, fromBelow, 1, 0, kLow);
    flood(above, false, fromAbove, 1, kHigh, nz - 1);
    // the outside of the block, between its ends, then every channel in a colour of its own
    const outside = [];
    for (let k = kLow; k <= kHigh; k++) for (let i = 0; i < nx; i++) outside.push(i + nx * ny * k, i + nx * (ny - 1 + ny * k));
    flood(outside, false, walls, 255, kLow, kHigh);
    let least = Infinity, most = 0, sum = 0, count = 0;
    const channels = d.channels.map(function (q) {
      const seed = at.apply(null, q.at(zOf(kMid))), r = { number: q.number, open: false, bottom: false, top: false, leaks: walls[seed] !== 0 };
      const own = new Uint8Array(N);
      if (data[seed] < 1) {
        flood([seed], false, own, 1, kLow, kHigh);
        flood([seed], false, walls, q.number, kLow, kHigh);
        for (let p = kLow * XY; p < (kLow + 1) * XY; p++) if (own[p] && fromBelow[p]) { r.bottom = true; break; }
        for (let p = kHigh * XY; p < (kHigh + 1) * XY; p++) if (own[p] && fromAbove[p]) { r.top = true; break; }
      }
      r.open = r.bottom && r.top;
      let a = Infinity, b = 0, s = 0, n = 0;
      for (let z = z0 + 0.1; z < z1 - 0.05; z += 0.1) {
        const o = q.at(z);
        for (let w = 0; w < 16; w++) {
          const ux = Math.cos(w * Math.PI / 8), uy = Math.sin(w * Math.PI / 8);
          let t = 0;
          while (t < 2 && sample(o[0] + t * ux, o[1] + t * uy, z) < 1) t += 0.01;
          a = Math.min(a, t); b = Math.max(b, t); s += t; n++;
        }
      }
      r.radius = { min: a, mean: s / n, max: b };
      least = Math.min(least, a); most = Math.max(most, b); sum += s; count += n;
      return r;
    });
    // everything solid in one piece, and no bubble inside it
    const solid = new Uint8Array(N), empty = new Uint8Array(N), rim = above.slice();
    let parts = 0, bubbles = 0;
    for (let p = 0; p < N; p++) if (data[p] >= 1 && !solid[p]) { flood([p], true, solid, 1, 0, nz - 1); parts++; }
    flood(rim.concat(sides), false, empty, 1, 0, nz - 1);
    for (let p = 0; p < N; p++) if (data[p] < 1 && !empty[p]) bubbles++;
    const out = { channels: channels, open: channels.every((q) => q.open), closed: channels.every((q) => !q.leaks), parts: parts, onePiece: parts === 1,
      voids: bubbles * c[0] * c[1] * c[2], radius: { min: least, mean: sum / count, max: most } };
    out.ok = out.open && out.closed && out.onePiece && out.voids === 0;
    return out;
  }

  // ---------------------------------------------------------------- the 3D view
  const LIQUID = "#4fc3e8", SOLID = "#a9b2ff";   // both are clear in reality; the colours are chosen to be told apart

  const CSS = [
    ".ch-pick{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;border:0}",
    ".ch-pick button{min-width:40px;min-height:40px;padding:0 8px;font:500 14px/1 var(--mono,monospace)}",
    ".ch-pick button[aria-pressed=true]{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 26%,transparent)}",
    ".ch-num{display:inline-block;min-width:1.7em;padding:3px 4px;border-radius:99px;text-align:center;background:rgba(10,13,27,.62);font:500 12px/1 var(--mono,monospace);text-shadow:none;transform:translateY(50%)}",
    ".ch-num.on{background:var(--accent,#8f97ff);color:#0a0d1b}",
    ".ch-num.gone{display:none}",
  ].join("\n");
  function style() {
    if (document.getElementById("dlw-channels-css")) return;
    const s = document.createElement("style"); s.id = "dlw-channels-css"; s.textContent = CSS; document.head.append(s);
  }

  // The liquid in one channel: a column that follows the axis of the channel, with a meniscus at its front.
  const AROUND = 28, ALONG = 20, CAP = 6;
  class Column {
    constructor(view, channel) {
      const T = view.stage.THREE, rings = 1 + ALONG + 1 + CAP;
      this.view = view; this.channel = channel;
      this.fill = 0; this.side = "bottom"; this.solid = 0; this.selected = false;
      const n = rings * (AROUND + 1), index = [];
      this.position = new Float32Array(n * 3); this.normal = new Float32Array(n * 3);
      for (let r = 0; r < rings - 1; r++) for (let i = 0; i < AROUND; i++) {
        if (r === 0 || r === ALONG + 1) continue;         // the seams between end, wall and meniscus, whose rings coincide
        const a = r * (AROUND + 1) + i, b = a + AROUND + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
      const fan = [];                                      // the end at the opening is closed by a fan
      for (let i = 1; i < AROUND - 1; i++) fan.push(0, i + 1, i);
      this.geometry = new T.BufferGeometry();
      this.geometry.setAttribute("position", new T.BufferAttribute(this.position, 3));
      this.geometry.setAttribute("normal", new T.BufferAttribute(this.normal, 3));
      this.geometry.setIndex(fan.concat(index));
      this.material = root.Stage3D.materials.polymer({ color: new T.Color(LIQUID), roughness: 0.12, side: T.DoubleSide,
        emissive: new T.Color(LIQUID), emissiveIntensity: 0.22, transparent: true, opacity: 0.94 });
      this.mesh = view.stage.mesh(this.geometry, this.material, { castShadow: false, receiveShadow: false });
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 5;                           // after a see-through block, so that its amber does not hide the colour
      this.shape();
    }
    shape() {
      const d = this.view.design, q = this.channel, z0 = d.block[0][2], H = d.params.height, up = this.side === "bottom";
      const r = q.radius * 0.985, dir = up ? 1 : -1, lid = this.view._top();   // where the block ends, or is cut off
      const level = up ? z0 + this.fill * H : z0 + H - this.fill * H, front = Math.min(level, lid), start = up ? z0 : Math.min(z0 + H, lid), L = (front - start) * dir;
      this.mesh.visible = this.fill > 0.0005 && L > 0.001 && !this.hidden;
      if (!this.mesh.visible) return;
      // the meniscus: the liquid wets the wall, so its edge is ahead of its middle (contact angle 25 degrees, drawn)
      const wet = Math.cos(25 * Math.PI / 180), sagR = r / wet, sag = Math.min(sagR - Math.sqrt(sagR * sagR - r * r), L * 0.8, front < level ? 0 : (1 - this.fill) * H + 0.02);
      const P = this.position, N = this.normal;
      let v = 0;
      const put = function (c, a, rho, z, nr, nz) {
        const ca = Math.cos(a), sa = Math.sin(a);
        P[v] = c[0] + rho * ca; P[v + 1] = c[1] + rho * sa; P[v + 2] = z;
        N[v] = nr * ca; N[v + 1] = nr * sa; N[v + 2] = nz; v += 3;
      };
      const ring = (z, rho, zz, nr, nz) => { const c = q.at(z); for (let i = 0; i <= AROUND; i++) put(c, i / AROUND * 2 * Math.PI, rho, zz, nr, nz); };
      ring(start, r, start, 0, -dir);
      for (let k = 0; k <= ALONG; k++) { const z = start + dir * L * k / ALONG; ring(z, r, z, 1, 0); }
      for (let k = 0; k < CAP; k++) {
        const u = 1 - k / (CAP - 1), slope = u * wet * sag / (sagR - Math.sqrt(sagR * sagR - r * r));
        ring(front, r * Math.max(u, 0.001), front - dir * sag * (1 - u * u), -slope, dir * Math.sqrt(Math.max(0, 1 - slope * slope)));
      }
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.normal.needsUpdate = true;
    }
    tint() {
      const T = this.view.stage.THREE;
      this.material.color.copy(new T.Color(LIQUID)).lerp(new T.Color(SOLID), this.solid);
      this.material.emissive.copy(this.material.color);
      this.material.roughness = 0.12 + 0.2 * this.solid;
    }
  }

  const DEFAULT_VIEW = {
    source: "simulator",   // "simulator": the developed print of the simulator (the drawn shape until it is ready); "drawn": the exact shape
    cell: 0.07,            // µm, of the field the surface is made from
    select: "multi",       // "multi", "single" or "none"
    labels: true,          // the numbers of the channels above the block
    clear: 0,              // 0: the polymer as in the other pictures; up to 1: more and more see-through
    cut: null,
    side: "bottom",
    budget: 9,             // ms of computing per slice, so that the page stays smooth
  };

  class View {
    constructor(stage, o) {
      style();
      this.stage = stage;
      this.options = Object.assign({}, DEFAULT_VIEW, o || {});
      this.design = this.options.design || design(this.options.params);
      this.source = "none"; this.report = null;
      this._on = {}; this._cut = null; this._clear = 0; this._needle = null;
      this._field = null; this._iso = null; this._dead = false;
      this._materials();
      this.columns = this.design.channels.map((q) => { const c = new Column(this, q); c.side = this.options.side; return c; });
      this._cut = this._readCut(this.options.cut);
      this._marks();
      this.setClear(this.options.clear);
      this._show(drawn(this.design, { cell: this.options.cell, cellZ: this.options.cellZ }), "drawn");
      this._hands();
      this.ready = this.options.source === "simulator" ? this._simulate() : Promise.resolve(this);
    }

    // ---- events
    on(name, fn) { (this._on[name] = this._on[name] || []).push(fn); return this; }
    off(name, fn) { this._on[name] = (this._on[name] || []).filter((f) => f !== fn); return this; }
    _say(name, value) { (this._on[name] || []).slice().forEach((fn) => fn(value)); }

    // ---- the block
    _materials() {
      const T = this.stage.THREE;
      this.solid = root.Stage3D.materials.polymer({ side: T.FrontSide });
      this.glassy = root.Stage3D.materials.polymer({ transparent: true, depthWrite: false, side: T.DoubleSide });
    }
    _show(f, source) {
      if (this._iso) this.stage.remove(this._iso);
      this._field = f; this._data = new Float32Array(f.data.length);
      this._mask();
      this._iso = this.stage.isosurface(this._data, f.dims, 1, f.box, { material: this._clear > 0 ? this.glassy : this.solid, castShadow: this._clear < 0.5 });
      this.source = source;
      this._say("source", source);
    }
    async _simulate() {
      let s;
      try { s = simulate(this.design, { cell: this.options.cell }); }
      catch (e) { return this; }                            // no simulator on this page: the drawn shape stays
      const f = s.field, total = s.job.duration || 1;
      while (!f.addUntil(Infinity, this.options.budget).done) {
        this._say("progress", clamp(f.time / total, 0, 1));
        await new Promise((r) => setTimeout(r, 0));
        if (this._dead) return this;
      }
      this.simulation = s; this.developed = s.develop();
      const kept = { data: new Float32Array(f.data), dims: f.dims, box: f.box, cell: f.cell }, w = this.developed.washed;
      for (let p = 0; p < w.length; p++) if (w[p] > 0) kept.data[p] = 0;
      this.report = check(this.design, kept);
      this._say("progress", 1);
      this._show(kept, "simulator");
      return this;
    }
    // Take away what lies in the cut. The sample beside the cut gets the value that puts the
    // surface half a cell behind the last polymer sample: a flat face, whatever the dose there.
    _mask() {
      const f = this._field, out = this._data, cut = this._cut, nx = f.dims[0], ny = f.dims[1], nz = f.dims[2];
      out.set(f.data);
      if (!cut) return;
      const from = [0, 1, 2].map((a) => { const v = cut["xyz"[a]]; return v === null ? 0 : (v - f.box[0][a]) / f.cell[a]; });
      const flip = [cut.x !== null, cut.y !== null, cut.z !== null];
      // the removed part: y below the cut, x and z above it; an axis without a cut does not limit it
      const gone = (i, j, k) => (!flip[0] || i > from[0]) && (!flip[1] || j < from[1]) && (!flip[2] || k > from[2]);
      const XY = nx * ny, cap = 1.6;
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const p = i + nx * (j + ny * k);
        if (!gone(i, j, k)) {   // near the cut the dose is levelled, so that its ripple does not shade the flat face
          if (out[p] > cap && gone(flip[0] ? i + 2 : i, flip[1] ? j - 2 : j, flip[2] ? k + 2 : k)) out[p] = cap;
          continue;
        }
        let v = 0;
        if (flip[0] && i > 0 && !gone(i - 1, j, k)) v = f.data[p - 1];
        else if (flip[1] && j < ny - 1 && !gone(i, j + 1, k)) v = f.data[p + nx];
        else if (flip[2] && k > 0 && !gone(i, j, k - 1)) v = f.data[p - XY];
        out[p] = v >= 1 ? 2 - Math.min(v, cap) : 0;
      }
    }
    _readCut(c) {
      if (!c) return null;
      const q = { x: null, y: null, z: null }, d = this.design;
      ["x", "y", "z"].forEach((a) => { if (typeof c[a] === "number" && isFinite(c[a])) q[a] = c[a]; });
      if (c.col) q.x = (c.col - 1 - (d.params.cols - 1) / 2) * d.dx;            // through the middle of a column of channels
      if (c.row) q.y = (c.row - 1 - d.params.rows / 2) * d.dy;                 // between this row and the one before it
      return q.x === null && q.y === null && q.z === null ? null : q;
    }
    /* Cut the block open: { x } takes away what lies beyond x, { y } what lies before y, { z }
       what lies above z; two together take away only the corner. { col } cuts through the middle of
       a column of channels, { row } just before a row (both counted from 1). null closes the block again. */
    cutAway(cut) {
      this._cut = this._readCut(cut);
      this._mask(); this._iso.update(this._data);
      this._mark();
      return this;
    }
    get cut() { return this._cut && Object.assign({}, this._cut); }
    setClear(u) {
      const was = this._clear > 0;
      this._clear = clamp(+u || 0, 0, 1);
      this.glassy.opacity = 1 - 0.86 * this._clear;
      if (this._iso) {
        if (was !== this._clear > 0) this._show(this._field, this.source); else this.stage.invalidate();
      }
      return this;
    }

    // ---- the marks: a number and a ring at the upper opening of every channel
    _marks() {
      const T = this.stage.THREE, z = this.design.block[1][2];
      this.ringMaterial = new T.MeshBasicMaterial({ color: new T.Color(root.Stage3D.look.accent || "#8f97ff").multiplyScalar(1.5) });
      this.columns.forEach((c) => {
        const q = c.channel, top = q.at(z);
        const ring = new T.TorusGeometry(q.radius * 1.22, 0.035, 10, 48);
        c.ring = this.stage.mesh(ring, this.ringMaterial, { castShadow: false, receiveShadow: false });
        c.ring.position.set(top[0], top[1], z + 0.05); c.ring.visible = false;
        if (!this.options.labels) return;
        c.tag = document.createElement("span"); c.tag.className = "ch-num"; c.tag.textContent = q.number;
        c.label = this.stage.label(this._beside(top), c.tag, {});
      });
      this._mark();
    }
    // the number stands on the block beside the opening, on the side of the marker
    _beside(p) { const r = this.design.params.radius; return [p[0] - r * 1.15, p[1] - r * 1.45, p[2]]; }
    // Is the channel in the part that is cut away? (One that is cut through its middle stays.)
    _gone(q) {
      const c = this._cut; if (!c) return false;
      const m = 0.4 * q.radius;
      if (c.z !== null && c.x === null && c.y === null) return false;
      return (c.x === null || q.x > c.x + m) && (c.y === null || q.y < c.y - m) && c.z === null;
    }
    // the height at which the channels end: the top of the block, or a level cut below it
    _top() {
      const c = this._cut, top = this.design.block[1][2];
      return c && c.z !== null && c.x === null && c.y === null ? clamp(c.z, this.design.block[0][2], top) : top;
    }
    _mark() {
      const z = this._top();
      this.columns.forEach((c) => {
        const hidden = this._gone(c.channel), at = c.channel.at(z);
        c.hidden = hidden; c.shape();
        c.ring.visible = c.selected && !hidden;
        c.ring.position.set(at[0], at[1], z + 0.05);
        if (c.tag) { c.tag.classList.toggle("on", c.selected); c.tag.classList.toggle("gone", hidden); c.label.moveTo(this._beside(at)); }
      });
      (this._buttons || []).forEach((b) => {
        const c = this.columns[b.number - 1];
        b.node.setAttribute("aria-pressed", c.selected ? "true" : "false");
      });
      this.stage.invalidate();
    }

    // ---- choosing channels
    _list(which) {
      if (which === undefined || which === "all") return this.columns;
      if (which === "selected") return this.columns.filter((c) => c.selected);
      return [].concat(which).map((n) => this.columns[n - 1]).filter(Boolean);
    }
    get selected() { return this.columns.filter((c) => c.selected).map((c) => c.channel.number); }
    select(which) { const l = this._list(which); return this._choose((c) => l.includes(c)); }
    toggle(n) {
      const t = this.columns[n - 1]; if (!t) return this;
      return this._choose((c) => c === t ? !t.selected : this.options.select === "multi" && c.selected);
    }
    _choose(test) {
      let changed = false;
      this.columns.forEach((c) => { const on = !!test(c); if (on !== c.selected) { c.selected = on; changed = true; } });
      if (changed) { this._mark(); this._say("select", this.selected); this._aim(); }
      return this;
    }

    // ---- filling
    /* fill(which, u): how far the liquid stands in the channels, 0 to 1 of their length. which: a number, a list, "selected" or "all". */
    fill(which, u) {
      const v = clamp(+u || 0, 0, 1);
      let changed = false;
      this._list(which).forEach((c) => { if (c.fill !== v) { c.fill = v; if (!v) { c.solid = 0; c.tint(); } c.shape(); changed = true; } });
      if (changed) { this.stage.invalidate(); this._say("fill", this.fills()); }
      return this;
    }
    fills() { return this.columns.map((c) => c.fill); }
    /* setSide(which, "bottom" | "top"): the end at which the liquid enters. Bottom is the end at the grid. */
    setSide(which, side) {
      this._list(which).forEach((c) => { c.side = side === "top" ? "top" : "bottom"; c.shape(); });
      this.stage.invalidate(); this._aim();
      return this;
    }
    /* harden(which, u): from liquid (0) to a solid core (1). Only the look changes. */
    harden(which, u) {
      this._list(which).forEach((c) => { c.solid = clamp(+u || 0, 0, 1); c.tint(); });
      this.stage.invalidate();
      return this;
    }
    channel(n) {
      const c = this.columns[n - 1]; if (!c) return null;
      const q = c.channel, B = this.design.block;
      return { number: q.number, col: q.col + 1, row: q.row + 1, neighbours: q.neighbours.slice(), radius: q.radius, length: this.design.params.height,
        bottom: q.at(B[0][2]), top: q.at(B[1][2]), fill: c.fill, side: c.side, solid: c.solid, selected: c.selected, hidden: !!c.hidden };
    }

    // ---- the place of a needle, for the later selective step: nothing is drawn here
    setNeedle(needle) { this._needle = needle || null; this._aim(); return this; }
    _aim() {
      if (!this._needle || typeof this._needle.aim !== "function") return;
      this._needle.aim(this.selected.map((n) => {
        const c = this.channel(n), up = c.side === "bottom";
        return { channel: n, side: c.side, opening: up ? c.bottom : c.top, direction: [0, 0, up ? 1 : -1], radius: c.radius };
      }));
    }

    // ---- pointer, keys, buttons
    pick(clientX, clientY) {
      if (!this.stage.webgl && this.stage.webgl !== undefined) return 0;
      const r = this.stage.canvas.getBoundingClientRect(), T = this.stage.THREE, cam = this.stage.camera;
      const x = (clientX - r.left) / r.width * 2 - 1, y = 1 - (clientY - r.top) / r.height * 2;
      const o = new T.Vector3(x, y, -1).unproject(cam), e = new T.Vector3(x, y, 1).unproject(cam), dir = e.sub(o).normalize();
      const B = this.design.block, zTop = this._top();
      // first the openings in the upper face; then, beside it, the channel whose axis passes nearest to the line of sight
      if (dir.z < -1e-6) {
        const t = (zTop - o.z) / dir.z, px = o.x + t * dir.x, py = o.y + t * dir.y;
        let best = null, near = 1.6 * this.design.params.radius;
        this.columns.forEach((c) => { if (c.hidden) return; const a = c.channel.at(zTop), d = Math.hypot(a[0] - px, a[1] - py); if (d < near) { near = d; best = c; } });
        if (best) return best.channel.number;
        if (px > B[0][0] && px < B[1][0] && py > B[0][1] && py < B[1][1] && !this._cut) return 0;
      }
      if (!this._cut && !this._clear) return 0;            // the side of a closed block: nothing to pick there
      let best = null, front = Infinity;
      this.columns.forEach((c) => {
        if (c.hidden) return;
        for (let i = 0; i <= 24; i++) {
          const z = B[0][2] + (zTop - B[0][2]) * i / 24, a = c.channel.at(z);
          const t = (a[0] - o.x) * dir.x + (a[1] - o.y) * dir.y + (z - o.z) * dir.z;
          const d = Math.hypot(o.x + t * dir.x - a[0], o.y + t * dir.y - a[1], o.z + t * dir.z - z);
          if (d < c.channel.radius * 1.15 && t < front) { front = t; best = c; }
        }
      });
      return best ? best.channel.number : 0;
    }
    _hands() {
      const c = this.stage.canvas; let down = null;
      this._listeners = [];
      if (this.options.select === "none" || !c || !c.addEventListener) return;
      const on = (type, fn) => { c.addEventListener(type, fn); this._listeners.push(() => c.removeEventListener(type, fn)); };
      on("pointerdown", (e) => { down = e.isPrimary === false || e.button ? null : [e.clientX, e.clientY]; });
      on("pointercancel", () => { down = null; });
      on("pointerup", (e) => {                              // a click, not a turn of the scene
        if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) { const n = this.pick(e.clientX, e.clientY); if (n) this.toggle(n); }
        down = null;
      });
      on("pointermove", (e) => { if (e.pointerType === "mouse" && !e.buttons) c.style.cursor = this.pick(e.clientX, e.clientY) ? "pointer" : ""; });
    }
    /* A row of buttons, one per channel, inside an element of the page: the way to choose with the keyboard and with a screen reader. */
    buttons(target, label) {
      const box = typeof target === "string" ? document.getElementById(target) || document.querySelector(target) : target;
      if (!box) return this;
      const group = document.createElement("div");
      group.className = "ch-pick"; group.setAttribute("role", "group"); group.setAttribute("aria-label", label || "Choose channels");
      this._buttons = (this._buttons || []).concat(this.columns.map((c) => {
        const n = c.channel.number, b = document.createElement("button");
        b.type = "button"; b.textContent = n; b.setAttribute("aria-label", "Channel " + n); b.setAttribute("aria-pressed", c.selected ? "true" : "false");
        b.addEventListener("click", () => this.toggle(n));
        group.append(b);
        return { number: n, node: b };
      }));
      this._groups = (this._groups || []).concat(group);
      box.append(group);
      return this;
    }

    dispose() {
      this._dead = true;
      (this._listeners || []).forEach((off) => off());
      (this._groups || []).forEach((g) => g.remove());
      if (this.stage.canvas) this.stage.canvas.style.cursor = "";
      this.columns.forEach((c) => { this.stage.remove(c.mesh); this.stage.remove(c.ring); if (c.label) this.stage.remove(c.label); });
      if (this._iso) this.stage.remove(this._iso);
      this._iso = null; this._on = {}; this._needle = null;
    }
  }

  const api = { version: "1.0", sets: sets, source: SOURCE, defaults: DEFAULTS, ranges: RANGES, objective: OBJECTIVE, resist: RESIST,
    design: design, script: script, simulate: simulate, drawn: drawn, check: check, colors: { liquid: LIQUID, solid: SOLID },
    create: (stage, options) => new View(stage, options) };
  if (node) module.exports = api; else root.DLWChannels = api;
})(typeof window !== "undefined" ? window : globalThis);
