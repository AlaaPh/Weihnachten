/* Module 20: which wall sends which resist where?
 * Left mode: the three patterns of the thesis, with walls and channels from DLWBase (V5).
 * Right mode: a small board of our own. Channels are squares, walls stand on the lines between them. Resist A
 * comes from above, resist B from below; a liquid passes every line without a wall. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id), V = window.BaseView, B = window.DLWBase;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------------------------------------------------------- the rules of the board (no page needed) */
  const COLS = 6, ROWS = 4;
  // names of the lines: "h r c" above row r (r = ROWS: below the last row), "v r c" left of column c
  const lines = [];
  for (let r = 0; r <= ROWS; r++) for (let c = 0; c < COLS; c++) lines.push("h" + r + c);
  for (let r = 0; r < ROWS; r++) for (let c = 1; c < COLS; c++) lines.push("v" + r + c);
  function run(walls) {
    const way = (from) => {
      const d = Array(ROWS * COLS).fill(Infinity), todo = [];
      for (let c = 0; c < COLS; c++) { const r = from === "A" ? 0 : ROWS - 1; if (!walls.has("h" + (from === "A" ? 0 : ROWS) + c)) { d[r * COLS + c] = 1; todo.push(r * COLS + c); } }
      while (todo.length) {
        const q = todo.shift(), r = Math.floor(q / COLS), c = q % COLS;
        [[r - 1, c, "h" + r + c], [r + 1, c, "h" + (r + 1) + c], [r, c - 1, "v" + r + c], [r, c + 1, "v" + r + (c + 1)]].forEach(function (n) {
          const k = n[0] * COLS + n[1]; if (n[0] < 0 || n[1] < 0 || n[0] >= ROWS || n[1] >= COLS || walls.has(n[2]) || d[k] < Infinity) return;
          d[k] = d[q] + 1; todo.push(k);
        });
      }
      return d;
    };
    const a = way("A"), b = way("B");
    // A line left open at both rims lets one liquid out into the room of the other: then all is one room
    const through = a.some((v, i) => i >= (ROWS - 1) * COLS && v < Infinity && !walls.has("h" + ROWS + (i % COLS)));
    return a.map((v, i) => ({ liquid: v < Infinity && b[i] < Infinity || through && (v < Infinity || b[i] < Infinity) ? "mixed" : v < Infinity ? "A" : b[i] < Infinity ? "B" : "dry", at: Math.min(v, b[i]) }));
  }
  const GOALS = [
    { id: "halves", name: "Two halves", want: (r) => (r < 2 ? "A" : "B"), hint: "One straight wall is enough. This is the base with the separating wall." },
    { id: "island", name: "Island", want: (r, c) => (r > 0 && (c === 2 || c === 3) ? "B" : "A"), hint: "Give B a way in from below. A must reach the other channels on three sides, but must not run out below." },
    { id: "comb", name: "Comb", want: (r, c) => (c % 2 ? "B" : "A"), hint: "Every column is a finger. Close it at the side of the other liquid." },
  ];
  function solution(goal) {
    const w = new Set(), at = (r, c) => (r < 0 ? "A" : r >= ROWS ? "B" : goal.want(r, c));
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c < COLS; c++) if (at(r - 1, c) !== at(r, c)) w.add("h" + r + c);
    for (let r = 0; r < ROWS; r++) for (let c = 1; c < COLS; c++) if (at(r, c) !== at(r, c - 1)) w.add("v" + r + c);
    return w;
  }
  const solved = (walls, goal) => run(walls).every((q, i) => q.liquid === goal.want(Math.floor(i / COLS), i % COLS));
  const S = window.BasePuzzle = { run: run, goals: GOALS, solution: solution, solved: solved, lines: lines, cols: COLS, rows: ROWS, mode: "checkerboard", goal: GOALS[0], walls: new Set(), t: 1e3 };

  /* ---------------------------------------------------------------- the patterns of the thesis */
  const TEXT = {
    checkerboard: "Neighbours always differ. One thin wall runs in steps between the channels. From each side a liquid reaches its channels along the diagonals.",
    rows: "The rows stand upright in this picture. A wall lies under every second row and closes it from below. The open rows between get A and B in turn.",
    island: "One liquid fills an island in the middle, the other flows round it on three sides. The channels above the wall stay empty.",
  };
  const cache = {};
  function real(id) { if (!cache[id]) { const d = B.design("V5", { pattern: id }), f = B.flood(d); cache[id] = { d: d, f: f, A: V.climbing(f, "A", 3, 5), B: V.climbing(f, "B", 3, 5) }; } return cache[id]; }
  function drawReal() {
    const q = real(S.mode), t = S.t, near = 175;      // the tunnels are left out: start where the liquid enters the room
    const go = (k) => (t <= 0 ? -1e3 : near + (q.f.reach[k] - near) * Math.min(1, t / 4));
    const look = (i) => { const c = q.f.channels[i], k = c.liquid; if (k !== "A" && k !== "B") return null; return { side: k, level: V.clamp((go(k) - c.arrives[k]) / 25 + (t > 4.5 ? 1 : 0), 0, 1) }; };
    V.plan($("puzzle-canvas"), q.d, q.f, { half: [78, 84], reach: { A: go("A"), B: go("B") }, look: look });
    return q;
  }

  /* ---------------------------------------------------------------- the board */
  const NS = "http://www.w3.org/2000/svg", U = 60, PAD = 46, svg = $("board"), el = {};
  const make = (n, a, p) => { const e = document.createElementNS(NS, n); Object.keys(a).forEach((k) => e.setAttribute(k, a[k])); p.append(e); return e; };
  svg.setAttribute("viewBox", "0 0 " + (COLS * U + 24) + " " + (ROWS * U + 2 * PAD));
  const X = (c) => 12 + c * U, Y = (r) => PAD + r * U;
  el.A = make("rect", { x: 12, y: 6, width: COLS * U, height: PAD - 6, rx: 8, fill: V.colors.A }, svg);
  el.B = make("rect", { x: 12, y: Y(ROWS), width: COLS * U, height: PAD - 6, rx: 8, fill: V.colors.B }, svg);
  make("text", { x: 12 + COLS * U / 2, y: 31, "text-anchor": "middle", class: "room" }, svg).textContent = "resist A comes from here";
  make("text", { x: 12 + COLS * U / 2, y: Y(ROWS) + 25, "text-anchor": "middle", class: "room dark" }, svg).textContent = "resist B comes from here";
  const cells = [], holes = [], wants = [], W = {};
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) cells.push(make("rect", { x: X(c) - 0.5, y: Y(r) - 0.5, width: U + 1, height: U + 1, class: "cell" }, svg));
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { wants.push(make("circle", { cx: X(c) + U / 2, cy: Y(r) + U / 2, r: 17, class: "want" }, svg)); holes.push(make("circle", { cx: X(c) + U / 2, cy: Y(r) + U / 2, r: 10.5, class: "hole" }, svg)); }
  make("path", { d: "M12 " + Y(0) + "V" + Y(ROWS) + "M" + X(COLS) + " " + Y(0) + "V" + Y(ROWS), class: "rim" }, svg);
  lines.forEach(function (k) {
    const r = +k[1], c = +k[2], flat = k[0] === "h", x = X(c), y = Y(r), g = make("g", { role: "button", class: "line", tabindex: -1, "data-k": k }, svg);
    make("rect", flat ? { x: x + 6, y: y - 13, width: U - 12, height: 26, class: "hit" } : { x: x - 13, y: y + 6, width: 26, height: U - 12, class: "hit" }, g);
    make("rect", flat ? { x: x - 4, y: y - 4.5, width: U + 8, height: 9, rx: 4.5, class: "wall" } : { x: x - 4.5, y: y - 4, width: 9, height: U + 8, rx: 4.5, class: "wall" }, g);
    W[k] = g;
  });
  let focus = "h20";
  const nameOf = (k) => (k[0] === "h" ? (k[1] === "0" ? "above row 1" : +k[1] === ROWS ? "below row " + ROWS : "between rows " + k[1] + " and " + (+k[1] + 1)) + ", column " + (+k[2] + 1) : "between columns " + k[2] + " and " + (+k[2] + 1) + ", row " + (+k[1] + 1));
  function drawBoard() {
    const now = run(S.walls), end = S.t * 6;
    now.forEach(function (q, i) {
      const on = q.liquid !== "dry" && q.at <= end, r = Math.floor(i / COLS), c = i % COLS, want = S.goal.want(r, c);
      cells[i].setAttribute("fill", on ? V.colors[q.liquid] : "#161c32"); holes[i].setAttribute("fill", on ? (q.liquid === "A" ? "#a9ccff" : q.liquid === "B" ? "#ffe0bb" : "#dcc3ec") : V.colors.empty);
      wants[i].setAttribute("stroke", V.colors[want]); wants[i].setAttribute("stroke-dasharray", want === "B" ? "5 4" : "none"); wants[i].classList.toggle("ok", on && q.liquid === want);
    });
    lines.forEach((k) => { const on = S.walls.has(k); W[k].classList.toggle("on", on); W[k].setAttribute("aria-pressed", String(on)); W[k].setAttribute("aria-label", "Wall " + nameOf(k)); W[k].setAttribute("tabindex", k === focus ? 0 : -1); });
    return now;
  }
  let words = "";
  function say(text) { if (text !== words) { words = text; $("puzzle-say").textContent = text; } }
  function paint() {
    const own = S.mode === "own";
    $("puzzle-real").hidden = own; $("puzzle-own").hidden = !own; $("puzzle-tools").hidden = !own;
    $("puzzle-modes").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === S.mode)));
    if (!own) {
      const q = drawReal(), n = q.f.count;
      say(TEXT[S.mode] + " Result: " + n.A + " channels with A, " + n.B + " with B" + (n.closed ? ", " + n.closed + " closed." : "."));
      $("puzzle-canvas").setAttribute("aria-label", "Pattern " + S.mode + " from above. " + TEXT[S.mode]);
      return;
    }
    const now = drawBoard(), good = now.filter((q, i) => q.liquid === S.goal.want(Math.floor(i / COLS), i % COLS)).length, mixed = now.filter((q) => q.liquid === "mixed").length, dry = now.filter((q) => q.liquid === "dry").length;
    S.done = good === now.length;
    say(S.done ? "Solved with " + S.walls.size + " pieces of wall. Every channel gets the liquid that its ring asks for." :
      (mixed ? "A and B still meet: " + mixed + " channels get a mixture. " : "The liquids stay apart, but only " + good + " of " + now.length + " channels are right. ") + (dry ? dry + " channels get nothing. " : "") + (S.help ? S.goal.hint : ""));
    $("puzzle-goals").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.goal === S.goal.id)));
  }
  let last = 0, wake = 0;
  function tick(now) { wake = 0; S.t += Math.min(0.1, (now - last) / 1000); last = now; paint(); if (S.t < 6) wake = requestAnimationFrame(tick); }
  function flow() { S.t = calm ? 1e3 : 0; last = performance.now(); if (!calm && !wake) wake = requestAnimationFrame(tick); paint(); }

  function put(k, on) { if (on) S.walls.add(k); else S.walls.delete(k); focus = k; S.t = 1e3; paint(); }
  let drag = null;
  svg.addEventListener("pointerdown", function (e) { const g = e.target.closest(".line"); if (!g) return; e.preventDefault(); drag = !S.walls.has(g.dataset.k); put(g.dataset.k, drag); if (e.target.releasePointerCapture && e.target.hasPointerCapture && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); });
  svg.addEventListener("pointermove", function (e) { if (drag === null) return; const t = document.elementFromPoint(e.clientX, e.clientY), g = t && t.closest && t.closest("#board .line"); if (g && S.walls.has(g.dataset.k) !== drag) put(g.dataset.k, drag); });
  ["pointerup", "pointercancel"].forEach((n) => window.addEventListener(n, () => { drag = null; }));
  svg.addEventListener("keydown", function (e) {
    const g = e.target.closest(".line"); if (!g) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); put(g.dataset.k, !S.walls.has(g.dataset.k)); return; }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!dir) return;
    e.preventDefault();
    const mid = (k) => (k[0] === "h" ? [+k[2] + 0.5, +k[1]] : [+k[2], +k[1] + 0.5]), a = mid(g.dataset.k); let best = null, how = Infinity;
    lines.forEach(function (k) { const b = mid(k), f = (b[0] - a[0]) * dir[0] + (b[1] - a[1]) * dir[1], s = Math.abs((b[0] - a[0]) * dir[1]) + Math.abs((b[1] - a[1]) * dir[0]); if (f > 0.1 && f + 1.5 * s < how) { how = f + 1.5 * s; best = k; } });
    if (best) { focus = best; paint(); W[best].focus(); }
  });
  $("puzzle-modes").addEventListener("click", function (e) { const b = e.target.closest("button"); if (b) { S.mode = b.dataset.mode; S.help = false; if (S.mode === "own") S.t = 1e3; if (S.mode === "own") paint(); else flow(); } });
  GOALS.forEach(function (g) { const b = document.createElement("button"); b.type = "button"; b.dataset.goal = g.id; b.textContent = g.name; b.addEventListener("click", function () { S.goal = g; S.walls = new Set(); S.help = false; S.t = 1e3; paint(); }); $("puzzle-goals").append(b); });
  $("puzzle-clear").addEventListener("click", function () { S.walls = new Set(); S.t = 1e3; paint(); });
  $("puzzle-hint").addEventListener("click", function () { S.help = true; paint(); });
  $("puzzle-solve").addEventListener("click", function () { S.walls = solution(S.goal); flow(); });
  $("puzzle-again").addEventListener("click", flow);
  S.paint = paint;
  paint();
  new ResizeObserver(paint).observe($("puzzle-box"));
})();
