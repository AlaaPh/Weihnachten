/* Module 20, the first picture: the printed base sends two resists to different channels.
 * Everything is a function of one time t (0 to END), so that the slider can go to any moment.
 * Shape and way of the liquid: DLWBase. Drawing: base-view.js. The speed is drawn, not calculated. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id), V = window.BaseView, B = window.DLWBase, clamp = V.clamp, smooth = V.smooth;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PART = [0, 9, 20, 32, 42, 47], END = 47, FLOW = 4.2, TOUCH = 2.2, SCALE = 4.4;
  const S = window.BaseScene = { t: PART[3], to: null, playing: false, step: 2, stage: null, set: { wall: true, crosses: true, cut: true, A: true, B: true }, design: null, flood: null };

  const STEPS = [
    { name: "Print the base", say: () => "The laser writes one part after the other: first the ring" + (S.set.wall ? " with the separating wall" : " (here without the wall)") + ", then the crosses, then bars and tunnels, last the block with 65 open channels (order read from Fig. 19 of the thesis). Bars and tunnels lie on slanted faces of the ring. So no gap is left at the joint." },
    { name: "Resist A", say: () => S.set.wall ? "A drop of resist A touches the far end of one tunnel. The liquid wets both walls and is pulled in. It fills its half of the room and climbs into 26 channels. Wide channels fill first. The wall keeps the other half dry." :
      "Without the wall there is only one room. Resist A runs through all of it and climbs into all 65 channels." },
    { name: "Resist B", say: () => S.set.wall ? "Resist B comes from the opposite tunnel and fills the other 26 channels. The 13 channels of the middle row stand on the wall. They stay empty." :
      "Resist B arrives, but A is already everywhere. The two liquids meet in the room and mix. No channel gets B alone." },
    { name: "Too much resist", say: () => S.set.crosses ? "A drop that is too large also wets the outside. The liquid creeps along the foot of the bar. At the cross every way ends in a ramp that falls to the glass: a stop tip. There is less and less wall to wet, and the liquid stops." :
      "A drop that is too large also wets the outside. The liquid creeps along the foot of the bar. The bar ends without a cross here, so nothing stops the liquid: it runs round the end, to the side of resist B. Now switch the crosses on." },
    { name: "The result", say: () => S.set.wall ? "The block is drawn clear here. 26 channels hold resist A, 26 hold resist B, 13 are empty. The thesis reports that 90 % of the samples of this version were filled as planned (p. 37). It does not say how many samples that were." :
      "Without the wall no channel holds one pure resist." },
  ];

  /* ---------------------------------------------------------------- what stands where at time t */
  function rebuildLogic() {
    S.design = B.design("V4b", { wall: S.set.wall, crosses: S.set.crosses, cut: S.set.cut });
    if (!S.floods) S.floods = {};
    const key = String(S.set.wall);
    if (!S.floods[key]) {
      const f = B.flood(B.design("V4b", { wall: S.set.wall }));
      if (!S.set.wall) {       // each liquid is drawn as far as the mouth of the other tunnel
        const at = (side, y) => { const g = f.grid; return f.dist[side][Math.floor(-g.x0 / g.cell) + g.nx * Math.floor((y - g.y0) / g.cell)]; };
        f.limit = { A: at("A", -52), B: at("B", -52) };
      }
      S.floods[key] = f;
    }
    S.flood = S.floods[key];
    S.A = V.climbing(S.flood, "A", FLOW, SCALE); S.B = V.climbing(S.flood, "B", FLOW, SCALE);
  }
  const phaseAt = (t) => { for (let i = 4; i >= 0; i--) if (t > PART[i] || (i === 0)) return i; return 0; };
  function moment(t) {
    const step = S.step, a = S.set.A ? t - PART[1] - TOUCH : -1, b = S.set.B && step !== 3 ? t - PART[2] - TOUCH : -1;
    const mix = !S.set.wall && b > 0 ? S.B.far - 60 + 190 * smooth((b - FLOW * 0.7) / 4) : -1e3;
    const written = step > 0 ? 1e3 : t;
    return { step: step, a: a, b: b, mix: mix, written: written, leak: step === 3 ? t - PART[3] : -1,
      look: function (i) {
        const u = a > 0 ? S.A.level(i, a) : 0, w = b > 0 ? S.B.level(i, b) : 0;
        if (u > 0) return { side: "A", level: u, mix: mix > -999 && w >= 0 ? clamp((mix - S.flood.channels[i].arrives.B + 40) / 60, 0, 1) : 0 };
        return w > 0 ? { side: "B", level: w } : null;
      } };
  }
  function count(m) { const n = { A: 0, B: 0, mixed: 0, empty: 0 }; S.design.channels.forEach(function (c, i) { const v = m.look(i); if (!v || v.level < 0.98) n.empty++; else if (v.mix > 0.3) n.mixed++; else n[v.side]++; }); return n; }

  /* ---------------------------------------------------------------- the words and the small plan */
  const order = [["ring", 0, 2.2, "ring"], ["cross", 2.2, 3.8, "stop crosses"], ["bar", 3.8, 6.2, "bars and tunnels"], ["tunnel", 3.8, 6.2, "bars and tunnels"], ["block", 6.2, 8.8, "block with 65 channels"]];
  function words() {
    const m = moment(S.t), n = count(m), i = S.step;
    $("base-say").textContent = STEPS[i].say();
    [["A", n.A], ["B", n.B], ["mix", n.mixed], ["empty", n.empty]].forEach((q) => { $("base-n-" + q[0]).textContent = q[1]; });
    $("base-n-mix").parentNode.hidden = !n.mixed;
    $("base-time").value = Math.round(S.t / END * 1000);
    $("base-play").textContent = S.playing ? "Pause" : S.t >= END - 0.01 || (S.t === PART[3] && S.fresh !== false) ? "Play from the start" : "Play";
    $("base-steps").querySelectorAll("button").forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
    ["wall", "crosses", "cut", "A", "B"].forEach((k) => $("base-" + k).setAttribute("aria-pressed", String(S.set[k])));
    const flat = S.stage && !S.stage.webgl;
    $("base-plan-box").classList.toggle("large", !!flat);
    V.plan($("base-plan"), S.design, S.flood, { half: flat ? [50, 236] : [56, 56], turn: !!flat, reach: { A: S.A.reach(m.a), B: S.B.reach(m.b) }, mix: m.mix, look: m.look });
    $("base-plan").setAttribute("aria-label", "The room under the block, seen from above. Channels full of resist A: " + n.A + ", of resist B: " + n.B + (n.mixed ? ", of both mixed: " + n.mixed : "") + ", not full or empty: " + n.empty + ".");
    if (S.stage) {
      const p = order.find((q) => S.t < q[2]);
      S.stage.status(i === 0 ? (p ? "writing: " + p[3] : "printed and developed") : i === 1 || i === 2 ? (function () {
        const t = i === 1 ? m.a : m.b, r = i === 1 ? "A" : "B"; return !S.set[r] ? "resist " + r + " is switched off" : t < 0 ? "the drop comes near" : t < FLOW ? "resist " + r + " runs along the tunnel" : t < FLOW + 3.8 || (r === "B" && !S.set.wall) ? (r === "B" && !S.set.wall ? "the resists mix" : "resist " + r + " climbs") : "resist " + r + " is in place"; })() :
        i === 3 ? (S.set.crosses ? "the liquid stops at the ramps" : "nothing stops the liquid") : S.set.wall ? "every channel has one resist or none" : "the resists are mixed", i === 0 && p ? "laser" : i === 2 ? V.colors.B : V.colors.A);
      S.stage.describe("Step " + (i + 1) + ", " + STEPS[i].name + ". " + STEPS[i].say());
    }
  }

  /* ---------------------------------------------------------------- the 3D picture */
  const parts = {};
  function rebuild() {
    rebuildLogic();
    const s = S.stage; if (!s || !s.webgl) return;
    ["solids", "A", "B", "cols", "film"].forEach((k) => { if (parts[k]) parts[k].dispose(); });
    parts.solids = V.solids(s, S.design);
    parts.A = V.pool(s, S.design, S.flood, "A"); parts.B = V.pool(s, S.design, S.flood, "B");
    parts.cols = V.columns(s, S.design);
    S.creep = B.creep(S.design, { near: 7, high: 9 });
    parts.film = V.film(s, S.creep, "A");
  }
  const VIEWS = {
    write: { azimuth: 40, elevation: 34, target: [0, 0, 30], size: 515 },
    nearA: { azimuth: 122, elevation: 30, target: [0, 165, 55], size: 330 }, roomA: { azimuth: 112, elevation: 27, target: [0, 38, 84], size: 262 },
    nearB: { azimuth: 58, elevation: 30, target: [0, -165, 55], size: 330 }, roomB: { azimuth: 68, elevation: 27, target: [0, -38, 84], size: 262 },
    leak: { azimuth: 76, elevation: 44, target: [130, 4, 14], size: 390 }, above: { azimuth: 64, elevation: 40, target: [0, 0, 74], size: 330 },
    rest: { azimuth: 62, elevation: 30, target: [0, 0, 62], size: 340 },
  };
  let seen = "", held = false;
  function camera(name, jump) { if (name === seen) return; seen = name; if (!held) S.stage.setView(VIEWS[name], jump); }
  function draw(jump) {
    const m = moment(S.t), s = S.stage;
    if (!s || !s.webgl || !parts.solids) return;
    const i = m.step;
    // 1. the parts, as they are written
    const now = order.find((q) => S.t < q[2]);
    parts.solids.list.forEach(function (p) { const q = order.find((o) => o[0] === p.kind); p.upTo(i > 0 ? 1 : clamp((S.t - q[1]) / (q[2] - q[1] - 0.15), 0, 1)); });
    const u = now && i === 0 ? clamp((S.t - now[1]) / (now[2] - now[1] - 0.15), 0, 1) : 1, on = i === 0 && u < 1 && u > 0;
    parts.laser.show(on);
    if (on) {
      const kin = parts.solids.list.filter((p) => now[3] === (order.find((o) => o[0] === p.kind) || [])[3]), p = kin[0], z = p.bottom + u * (p.top - p.bottom), run = S.t * 1.7;
      const spot = { ring: [44 * Math.cos(run * 2), 44 * Math.sin(run * 2)], cross: [250 * (Math.sin(run * 1.3) > 0 ? 1 : -1), 40 * Math.sin(run * 5)], bar: Math.floor(run) % 2 ? [((run % 1) * 130 + 80) * (Math.floor(run / 2) % 2 ? 1 : -1), 0] : [12.5, ((run % 1) * 170 + 50) * (Math.floor(run / 2) % 2 ? 1 : -1)], block: [-42 * Math.abs(Math.cos(run * 1.3)), 42 * Math.sin(run * 2.1)] }[p.kind === "tunnel" ? "bar" : p.kind];
      parts.laser.focusAt([spot[0], spot[1], z]);
    }
    // 2. the liquids
    parts.A.reach(S.A.reach(m.a), m.mix); parts.B.reach(m.b > 0 ? S.B.reach(m.b) : -1e3, m.mix);
    parts.cols.set(m.look);
    // 3. the drops: near, touching, taken away. The drop gives away what flows in
    [["A", 1, m.a, S.set.A], ["B", -1, m.b, S.set.B]].forEach(function (q) {
      const t = q[2], r0 = 46, mine = q[3] && ((q[0] === "A" && i === 1) || (q[0] === "B" && i === 2)) && t > -TOUCH;
      const come = smooth((t + TOUCH) / TOUCH), used = smooth(t / FLOW) * 9e4, r = Math.cbrt(r0 * r0 * r0 - used * 0.24), away = smooth((t - FLOW - 0.4) / 2.2);
      const far = 1 - come, y = q[1] * (230 + r * 0.72 + 120 * far + 190 * away), z = 34 + 130 * far + 190 * away;
      parts["drop" + q[0]].set([0, y, z], mine ? r * (1 - 0.35 * away) : 0, 1 - 0.12 * come * (1 - away), mine ? [0, y + q[1] * r * 0.3, z + r * 0.55] : null);
    });
    // 4. the drop that is too large
    const L = m.leak; parts.big.set([150, 50, 4], L >= 0 ? 47 * Math.pow(smooth(L / 1.2), 0.5) : 0, 0.95);
    parts.film.reach(L > 0.8 ? (S.set.crosses ? Math.min(420, 420 * Math.sqrt((L - 0.8) / 8)) : 420 * Math.sqrt(clamp((L - 0.8) / 8, 0, 1))) : -1e3);
    // 5. labels
    const T = parts.tags, cross = S.set.crosses;
    T.part.show(on); if (on) { T.part.set(now[3]); T.part.moveTo(now[0] === "block" ? [0, 50, 120] : now[0] === "ring" ? [0, 46, 20] : now[0] === "cross" ? [250, 0, 30] : [0, 200, 20]); }
    T.drop.show((i === 1 && m.a > -TOUCH && m.a < FLOW && S.set.A) || (i === 2 && m.b > -TOUCH && m.b < FLOW && S.set.B)); T.drop.set("drop of resist " + (i === 1 ? "A" : "B")); T.drop.moveTo(i === 1 ? [30, 285, 60] : [30, -285, 60]);
    T.tunnel.show((i === 1 || i === 2) && (i === 1 ? m.a : m.b) < 5); T.tunnel.moveTo(i === 1 ? [17, 130, 20] : [17, -130, 20]);
    T.wall.show((i === 1 || i === 2) && S.set.wall && (i === 1 ? m.a : m.b) > 2.6); T.wall.moveTo(S.set.cut ? [28, 0, 18] : [46, 0, 18]);
    T.dry.show((i === 2) && S.set.cut && S.set.wall && m.b > 6.5); T.end.show(i === 3); T.end.set(cross ? "stop cross: ramps on three sides" : "blunt end: no stop"); T.end.moveTo(cross ? [285, 0, 15] : [265, 0, 20]);
    T.big.show(i === 3); T.other.show(i === 3); 
    // 6. the camera
    camera(i === 0 ? "write" : i === 1 ? (m.a > 3.8 ? "roomA" : "nearA") : i === 2 ? (S.t >= PART[3] - 0.01 && S.fresh ? "rest" : m.b > 3.8 ? "roomB" : "nearB") : i === 3 ? "leak" : "above", jump);
    s.invalidate();
  }
  function show(jump) { draw(jump); words(); }

  /* ---------------------------------------------------------------- controls */
  // a step may need a switch in another position; what the visitor has set by hand stays
  const own = {};
  function defaults(i) {
    const want = { crosses: i !== 3, cut: i !== 4 }; let changed = false;
    Object.keys(want).forEach((k) => { if (!own[k] && S.set[k] !== want[k]) { S.set[k] = want[k]; changed = true; } });
    if (changed) rebuild();
  }
  function enter(i) { if (S.step !== i) { S.step = i; defaults(i); } }
  function goStep(i, still) {
    S.fresh = false; held = false; seen = "";
    S.step = i; defaults(i); S.to = PART[i + 1];
    const run = !calm && !still && S.stage && S.stage.webgl;
    S.t = run ? PART[i] + 1e-3 : PART[i + 1] - (i === 3 ? 1 : 0); S.playing = !!run;
    if (run) S.stage.play();
    show(!run);
  }
  STEPS.forEach(function (q, i) { const b = document.createElement("button"); b.type = "button"; b.innerHTML = "<b>" + (i + 1) + "</b> " + q.name; b.addEventListener("click", () => goStep(i)); $("base-steps").append(b); });
  $("base-play").addEventListener("click", function () {
    if (S.playing) S.playing = false;
    else if (calm || !S.stage || !S.stage.webgl) { goStep(S.t >= END - 1 || S.fresh !== false ? 0 : Math.min(4, S.step + 1)); return; }
    else { if (S.t >= END - 0.01 || S.fresh !== false) { S.t = 0; S.step = 0; defaults(0); } S.fresh = false; held = false; seen = ""; S.to = END; S.playing = true; S.stage.play(); }
    show();
  });
  $("base-time").addEventListener("input", function () { S.playing = false; S.fresh = false; S.t = $("base-time").value / 1000 * END; enter(phaseAt(S.t)); show(true); });
  ["wall", "crosses", "cut", "A", "B"].forEach((k) => $("base-" + k).addEventListener("click", function () {
    S.set[k] = !S.set[k]; own[k] = true; S.fresh = false; if (k !== "A" && k !== "B") rebuild();
    // the crosses only matter to a liquid outside: go there and show it
    if (k === "crosses" && S.step === 3) { goStep(3); return; }
    show();
  }));

  // the table of sizes: every number from DLWBase, with where it comes from
  $("base-table").innerHTML = B.sizes("V4b").map(function (r) {
    const what = r.status === "text" ? "text, p. " + r.page : r.status === "figure" ? "figure, p. " + r.page : "chosen by us";
    return "<tr><td>" + r.name.charAt(0).toUpperCase() + r.name.slice(1) + "</td><td>" + [].concat(r.value).join(", ") + (r.key === "columns" || r.key === "rows" ? "" : " µm") + "</td><td><i class=\"src " + r.status + "\"></i>" + what + "</td></tr>";
  }).join("");

  rebuildLogic(); S.fresh = true; words();
  (async function () {
    const s = S.stage = await Stage3D.create("base-canvas", Object.assign({ crevices: false, shadowSize: 760, bloom: 0.55, label: "The printed base with two liquid resists.",
      light: { azimuth: 100, elevation: 48, intensity: 2.5, rim: 2 }, orbit: { minElevation: -4, maxElevation: 89, minZoom: 0.4, maxZoom: 6 } }, VIEWS.rest));
    if (!s.webgl) { $("base-canvas").style.height = "150px"; words(); return; }
    s.substrate({ size: 1500, grid: 0, mirror: 0.35 });
    parts.laser = s.laser({ na: 1.4, n: 1.52, from: "above", length: 210, voxel: [7, 13], fade: 0.3 }); parts.laser.show(false);
    parts.dropA = V.drop(s, V.colors.A); parts.dropB = V.drop(s, V.colors.B, { lean: [0, -1] }); parts.big = V.drop(s, V.colors.A, { tip: false });
    const L = (at, text, dx, dy, min) => s.label(at, text, { leader: [dx, dy], minWidth: min || 0 });
    parts.tags = { part: L([0, 0, 0], "", 50, -34), drop: L([0, 0, 0], "", 46, 40), tunnel: L([0, 0, 0], "tunnel: two walls, open on top", 40, 46, 560), wall: L([0, 0, 0], "separating wall", 44, 66), dry: L([0, 0, 110], "middle row: empty", 70, -20, 480),
      end: L([0, 0, 0], "", 30, 56), big: L([152, 60, 50], "a drop that is too large", 40, -34), other: L([120, -40, 0], "side of resist B", 30, 40, 480) };
    rebuild(); seen = "rest"; S.step = 2;
    $("base-canvas").addEventListener("pointerdown", () => { held = true; });
    s.onFrame(function (t, dt) {
      if (!S.playing) return dt ? false : undefined;
      S.t = Math.min(S.to, S.t + dt);
      if (S.t >= S.to) S.playing = false;
      const i = Math.min(4, S.to < END ? S.step : phaseAt(S.t)); enter(i);
      show();
    });
    S.ready = true; show(true);
  })();
  window.addEventListener("resize", () => { $("base-plan")._plan = null; words(); });
})();
