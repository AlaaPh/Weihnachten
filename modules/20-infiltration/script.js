/* Module 20, the script behind the block: the plan of one layer, drawn from the paths that GWL.run makes of the
 * script, and seven parts of the script with an explanation for every piece. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const canvas = $("plan"), layerIn = $("layer"), closedIn = $("s-closed");
  const state = { part: 0, layer: 2 };
  let design, text, lines, paths, layers;        // of the script as the sliders set it

  // Each piece: the lines from the one that starts with `from` (after the piece before it) for `n` lines, and what they do.
  // show: which paths are drawn bright. layer: "grid1", "grid2", "even", "odd".
  const PARTS = [
    { name: "Sizes", title: "1. Every size is a variable", layer: "even", show: "", numbers: true, pieces: [
      ["var $spacing", 2, "The distance between neighbouring channels and their radius, in micrometres. These two numbers come from the paper. Between two channels a wall of <code>$spacing - 2 * $radius</code> remains. If it is too thin, two channels join."],
      ["var $cols", 2, "How many channels: columns along x, zigzag rows along y. Change a number, run the script again, and the whole block follows. No other line has to be touched."],
      ["var $height", 1, "The height of the block. This model is a short piece. The real sample is 468 µm high."],
    ] },
    { name: "Lattice", title: "2. The lattice is worked out", layer: "even", show: "outline", numbers: true, pieces: [
      ["var $dx", 2, "The channels sit on a honeycomb. Its columns are √3/2 spacings apart, its rows 1.5 spacings."],
      ["var $ring", 1, "A written line has a width. The ring is therefore written a little outside the wall, by <code>$grow</code>. Without this step the channels would come out too narrow."],
      ["var $x1", 2, "The right and the upper edge of the block: half of all columns or rows, plus the radius of the outer channels, plus the polymer around them (<code>$edge</code>). <code>$sway</code> makes room for the helix."],
    ] },
    { name: "Feet", title: "3. The feet keep the lower ends open", layer: "grid1", show: "grid", pieces: [
      ["for $l = 0 to 2", 2, "Three layers of lines on the glass make the first bars, about half of <code>$gridH</code> high."],
      ["set $c = (2 * $i", 1, "The middle of each bar along y. The bars stand between columns of channels, two columns apart. The first and the last bar move to the edge of the block (lines not shown)."],
      ["for $s = 0 to 2", 6, "Three lines side by side make one bar of width <code>$bar</code>. Two points give one line, and <code>Write</code> exposes it."],
      ["set $c = ($i - $rows / 2)", 1, "A second set of bars lies across the first, between the rows. So no bar covers a channel: every lower end opens into the grid, and the grid is open at its sides. That is the way out for the developer and the way in for the liquid. Move the Layer slider to 2 to see them."],
    ] },
    { name: "Layers", title: "4. The block grows layer by layer", layer: "even", show: "outline marker", pieces: [
      ["for $l = 0 to $layers - 1", 2, "One turn of this loop is one layer. <code>$z</code> is the height of the layer above the glass. The first layer starts on top of the grid."],
      ["set $sx", 2, "How far the axes of all channels are shifted at this height. All channels follow the same helix. In 5 µm this is less than 0.2 µm. With <code>$helixR = 0</code> the channels are straight."],
      ["$x0 $y0 $z", 6, "The outline: five points, the last one equal to the first, so the path is closed."],
      ["for $i = 0 to 2                       % the marker", 6, "Three short lines stick out at one corner. This small fin tells you later, under the microscope, where channel 1 is."],
    ] },
    { name: "Rings", title: "5. A ring around every channel", layer: "even", show: "ring", pieces: [
      ["for $m = 0 to $rows - 1", 2, "Two loops visit every channel once: row <code>$m</code>, column <code>$k</code>. Both count from 0."],
      ["set $cx", 2, "The middle of this channel. The part with <code>mod</code> is 1 or -1 in turn. It moves every second channel up or down by a quarter of the spacing. This makes the zigzag of the honeycomb."],
      ["for $i = 0 to 24", 6, "25 points around the middle, each 15° further. The last one is again the first. The ring makes a smooth, closed wall. Nothing is written inside it."],
    ] },
    { name: "Lines with gaps", title: "6. The lines stop at every channel", layer: "even", show: "hatch", pieces: [
      ["if mod($l, 2) == 0", 1, "Even layers are filled with lines along x, odd layers with lines along y. Move the Layer slider by one to see the change."],
      ["set $v = $y0 + $i * $step", 1, "The place of this line along y. The next line lies one <code>$step</code> further, which is <code>$hatch</code> or a little more."],
      ["set $m = floor(($v", 2, "Which row of channels can this line meet? The second line keeps the answer between 0 and the last row."],
      ["set $d = $ring", 2, "Does the line cross the ring? <code>$v - $cy</code> is its distance from the middle of the channel. If <code>$d</code> is above 0 the line cuts the ring, and half of the cut is <code>sqrt($d)</code> long (Pythagoras)."],
      ["$u $v $z", 5, "Draw up to the left side of the ring and <code>Write</code>. Then set the start point to the right side. The piece in between is never exposed. <b>This gap is the channel.</b>"],
      ["$u $v $z", 3, "After the last channel: the rest of the line, up to the edge of the block."],
    ], note: "The same gap is left in every layer, also in the last one, and no lid is written on top. So the upper ends are open too." },
    { name: "Numbers", title: "7. Every channel has a number", layer: "even", show: "ring hatch", numbers: true, close: true, pieces: [
      ["var $closed", 1, "A new variable: the number of a channel that shall not be made. Choose it at “Leave closed”."],
      ["if $cols * $m + $k + 1 != $closed", 1, "The number of a channel is <code>$cols * $m + $k + 1</code>: counting starts at the marker, goes along x, and then row by row. The ring is written only if this is not the closed one."],
      ["if $d > 0 and", 1, "The same test for the lines: at the closed channel they do not stop but run through. There the block is solid."],
    ], note: "This is one way to choose channels: do not print the others. The other way is to print all of them and to fill only some. Both ideas are known from optical fibres with many holes: a group in Stuttgart closed single holes by two-photon writing and filled the open ones (<a href=\"https://doi.org/10.1364/oe.18.025232\">Vieweg et al. 2010</a>)." },
  ];

  const fix = (v, d) => (+v).toFixed(d);
  const bare = (l) => l.replace(/\s*%.*$/, "");
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

  function read() {
    const closed = +closedIn.value || 0;
    design = DLWChannels.design({ spacing: +$("s-spacing").value, radius: +$("s-radius").value, cols: +$("s-cols").value, rows: +$("s-rows").value });
    if (closed > design.count) closedIn.value = "0";
    if (closedIn.options.length !== design.count + 1) {
      const keep = +closedIn.value || 0;
      closedIn.textContent = "";
      for (let n = 0; n <= design.count; n++) closedIn.add(new Option(n ? "channel " + n : "none", n));
      closedIn.value = String(keep);
    }
    text = Flow.close(design.script(), +closedIn.value);
    lines = text.split("\n");
    const run = GWL.run(text), at = (t) => lines.findIndex((l) => l.trim().startsWith(t)) + 1;
    const grid2 = at("% ... and bars along x"), block = at("% ---- the block, layer"), marker = at("for $i = 0 to 2  "), ring = at("% a ring around"), hatch = at("% the filling");
    paths = run.events.filter((e) => e.type === "path").map((e) => ({ points: e.points, z: e.points[0][2],
      kind: e.line < grid2 ? "grid1" : e.line < block ? "grid2" : e.line < marker ? "outline" : e.line < ring ? "marker" : e.line < hatch ? "ring" : "hatch" }));
    const zs = Array.from(new Set(paths.filter((p) => p.kind === "outline").map((p) => p.z)));
    layers = zs; layerIn.max = zs.length + 1;
    state.layer = Math.min(state.layer, zs.length + 1);
  }

  function words() {
    $("s-spacing-val").textContent = fix($("s-spacing").value, 2) + " µm"; $("s-radius-val").textContent = fix($("s-radius").value, 2) + " µm";
    $("s-cols-val").textContent = $("s-cols").value; $("s-rows-val").textContent = $("s-rows").value;
    const L = state.layer, n = shown().length;
    $("layer-val").textContent = L < 2 ? (L + 1) + ", the feet" : (L + 1) + ", height " + fix(layers[L - 2], 2) + " µm";
    const closed = +closedIn.value;
    $("plan-note").textContent = design.count + " channels" + (closed ? ", channel " + closed + " is not made" : "") + ". Wall between neighbours: " + fix(design.wall, 2) + " µm. This drawing: " + n + " paths. Whole script: " + paths.length + " paths." +
      (design.ok ? "" : " Take care: " + design.problems.join("; ") + ". The simulator has not shown such a block to be closed and open where it should be.");
    canvas.setAttribute("aria-label", (L < 2 ? "The feet from above: parallel bars " + (L ? "along x, between the rows of channels." : "along y.") :
      "One layer from above: a rectangle filled with parallel lines along " + (L % 2 ? "y" : "x") + ". The lines stop at " + (design.count - (closed ? 1 : 0)) + " rings, the walls of the channels, and go on behind them.") +
      (closed ? " At channel " + closed + " there is no ring and the lines run through." : ""));
    $("gwl").textContent = text;
    const bytes = new TextEncoder().encode(text); let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    $("open-lab").href = "../../lab/index.html#script=" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") + "&objective=" + DLWChannels.objective + "&resist=" + DLWChannels.resist;
  }
  function shown() {
    const L = state.layer;
    return paths.filter((p) => L === 0 ? p.kind === "grid1" && p.z < 0.2 : L === 1 ? p.kind === "grid2" && Math.abs(p.z - design.grid.half) < 1e-6 : Math.abs(p.z - layers[L - 2]) < 1e-6);
  }

  function draw() {
    const B = design.block, M = design.marker, pad = 0.55, x0 = M[0][0] - pad, x1 = B[1][0] + pad, y0 = B[0][1] - pad, y1 = B[1][1] + pad;
    const W = canvas.clientWidth || 500, H = Math.min(W * (y1 - y0) / (x1 - x0), 520), k = Math.min(W / (x1 - x0), H / (y1 - y0)), dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.height = H + "px"; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const c = canvas.getContext("2d"), ox = (W - k * (x1 - x0)) / 2, X = (x) => ox + (x - x0) * k, Y = (y) => H - (y - y0) * k;
    c.scale(dpr, dpr);
    const part = PARTS[state.part], all = !part.show, L = state.layer, closed = +closedIn.value, z = L < 2 ? B[0][2] : layers[L - 2];
    const resist = Anim.color("--resist"), accent = Anim.color("--accent"), ink = Anim.color("--ink"), mute = Anim.color("--mute");
    // the channels: what stays empty
    design.channels.forEach(function (q) {
      const p = q.at(z), shut = q.number === closed;
      c.beginPath(); c.arc(X(p[0]), Y(p[1]), q.radius * k, 0, 7);
      if (!shut) { c.globalAlpha = L < 2 ? 0.16 : 0.24; c.fillStyle = DLWChannels.colors.liquid; c.fill(); }
      if (L < 2 && !shut) { c.globalAlpha = 0.7; c.setLineDash([4, 4]); c.strokeStyle = DLWChannels.colors.liquid; c.lineWidth = 1; c.stroke(); c.setLineDash([]); }
      c.globalAlpha = 1;
    });
    shown().forEach(function (p) {
      const on = all || part.show.split(" ").some((s) => p.kind.startsWith(s));
      c.strokeStyle = p.kind === "ring" ? accent : p.kind === "outline" ? ink : resist;
      c.globalAlpha = on ? 0.95 : 0.3; c.lineWidth = on && p.kind !== "hatch" ? 2.4 : 1.5;
      c.beginPath(); p.points.forEach((q, i) => i ? c.lineTo(X(q[0]), Y(q[1])) : c.moveTo(X(q[0]), Y(q[1]))); c.stroke();
    });
    c.globalAlpha = 1;
    c.font = "500 " + Math.max(11, Math.min(17, design.params.radius * k * 0.8)) + "px " + (getComputedStyle(document.documentElement).getPropertyValue("--mono") || "monospace");
    c.textAlign = "center"; c.textBaseline = "middle";
    design.channels.forEach(function (q) {
      const p = q.at(z);
      if (part.numbers || q.number === closed) { c.strokeStyle = "#090b13"; c.lineWidth = 4; c.strokeText(q.number, X(p[0]), Y(p[1])); c.fillStyle = q.number === closed ? resist : ink; c.fillText(q.number, X(p[0]), Y(p[1])); }
    });
    // the scale bar
    c.strokeStyle = c.fillStyle = mute; c.lineWidth = 1.5; const bx = X(x1) - 8, by = H - 7;
    c.beginPath(); c.moveTo(bx - k, by); c.lineTo(bx, by); c.stroke(); c.font = "500 12px " + "monospace"; c.textAlign = "right"; c.fillText("1 µm", bx - k - 6, by - 3);
  }

  function part() {
    const p = PARTS[state.part], list = $("code");
    $("part-title").textContent = p.title;
    list.textContent = "";
    // look in the script with a closed channel, so that part 7 has its lines; without one they are shown for channel 6 or the last
    const src = p.close && !+closedIn.value ? Flow.close(text, Math.min(6, design.count)).split("\n") : lines;
    let from = 0;
    p.pieces.forEach(function (q) {
      const i = src.findIndex((l, j) => j >= from && l.trim().startsWith(q[0])), li = document.createElement("li");
      from = i + q[1];
      const code = src.slice(i, i + q[1]).map((l) => bare(l)), cutOff = Math.min.apply(null, code.map((l) => l.match(/^ */)[0].length));
      li.innerHTML = "<pre tabindex=\"0\">" + code.map((l, j) => "<s>" + (i + j + 1) + "</s>" + esc(l.slice(cutOff))).join("\n") + "</pre><p>" + q[2] + "</p>";
      list.append(li);
    });
    if (p.note) { const li = document.createElement("li"); li.innerHTML = "<p>" + p.note + "</p>"; list.append(li); }
    $("parts").querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String(i === state.part)));
  }
  function all() { read(); words(); part(); draw(); }

  PARTS.forEach(function (p, i) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = (i + 1) + " " + p.name;
    b.addEventListener("click", function () {
      state.part = i;
      state.layer = p.layer === "grid1" ? 0 : 2; layerIn.value = state.layer;
      if (p.close && !+closedIn.value) { closedIn.value = String(Math.min(6, design.count)); }
      all();
    });
    $("parts").append(b);
  });
  ["s-spacing", "s-radius", "s-cols", "s-rows", "s-closed"].forEach((id) => $(id).addEventListener("input", all));
  layerIn.addEventListener("input", function () { state.layer = +layerIn.value; words(); draw(); });
  let wide = 0;
  new ResizeObserver(function () { const w = canvas.clientWidth; if (w && w !== wide) { wide = w; draw(); } }).observe(canvas);
  all();
  window.InfiltrationScript = { parts: PARTS, state: state, get text() { return text; }, get paths() { return paths; }, get design() { return design; } };
})();
