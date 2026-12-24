/* Module 20: how the base grew, V1 to V5. Words, sizes and success rates come from DLWBase.versions. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id), V = window.BaseView, B = window.DLWBase, clamp = V.clamp;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches, FLOW = 3.4;
  const S = window.BaseStory = { now: 5, t: 0, large: true, stage: null, cache: {}, shown: null };
  /* what a version shows: where the drop is, how far the creeping liquid gets, two labels, the view */
  const LOOK = {
    V1: { drop: [86, 42, 4], film: 262, tags: [[[0, -80, 20], "two crossed bars"], [[100, 0, 14], "blunt end", [-70, -30]]], size: 315, z: 60, az: 108, el: 40 },
    V2: { drop: [172, 36, 4], film: 330, tags: [[[0, -150, 20], "longer bars"], [[200, 0, 14], "blunt end", [-70, -30]]], size: 350, z: 30, az: 104, el: 42 },
    V3a: { drop: [84, 36, 4], film: 260, tags: [[[14, 110, 20], "tunnel"], [[104, 0, 12], "stop tip", [-60, -34]]], size: 325, z: 58, az: 116, el: 38 },
    V3b: { drop: [130, 40, 4], film: 420, tags: [[[0, 200, 20], "stop cross: three ramps"], [[62, 0, 20], "here liquid still climbed over", [-70, 44]]], size: 430, wide: 1.12, z: 26, az: 112, el: 42 },
    V4: { tags: [[[34, -30, 17], "ring with a wall", [-150, 74]], [[80, 9, 12], "slanted joint", [76, 30]], [[17, 170, 20], "tunnel"]], size: 470, wide: 1.2, z: 30, az: 62, el: 38 },
    V4b: { tags: [[[250, 0, 30], "higher, wider cross"], [[60, 200, 8], "stop tip at the tunnel"]], size: 480, wide: 1.25, z: 30, az: 62, el: 38 },
    V5: { tags: [[[84, 62, 2], "floor plate", [70, 46]], [[26, -14, 20], "pattern of thin walls", [-70, 128]]], size: 560, wide: 1.25, z: 24, az: 62, el: 44 },
  };
  const ADDED = {
    V1: "The bars are 20 µm wide and high. They reach 5 µm into the block.",
    V2: "The bars are twice as long, about 400 µm from end to end.",
    V3a: "All later versions keep these two parts.",
    V3b: "The crosses stand about 200 µm from the middle of the block.",
    V4: "The ring is 20 µm high. Outside, the bars now only act as walls.",
    V4b: "The crosses are now 30 µm high and 30 µm wide.",
    V5: "Base and pattern were drawn in Blender and imported. All is larger: about 740 µm from end to end.",
  };
  const list = B.versions;

  list.forEach(function (v, i) {
    const b = document.createElement("button"); b.type = "button";
    b.innerHTML = '<span class="bar"><i style="height:' + (v.success || 0) + '%"></i></span><b>' + (v.success ? v.success + " %" : "?") + "</b><small>" + v.id + "</small>";
    b.setAttribute("aria-label", v.id + ", " + v.name + ". Success " + (v.success ? v.success + " percent" : "not given"));
    b.addEventListener("click", () => go(i)); $("story-steps").append(b);
  });
  function words() {
    const v = list[S.now];
    $("story-steps").querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String(i === S.now)));
    $("story-range").value = S.now;
    $("story-title").textContent = v.id + ": " + v.name.charAt(0).toLowerCase() + v.name.slice(1);
    $("story-new").textContent = v.idea; $("story-idea").textContent = ADDED[v.id]; $("story-problem").textContent = v.problem;
    $("story-rate").innerHTML = (v.success ? "<b>" + v.success + " %</b> (p. " + v.successPage + ")" : "<b>not given</b>: it did not work") + "<br><small>" + v.figures + ", p. " + v.pages[0] + (v.pages[1] > v.pages[0] ? " to " + v.pages[1] : "") + "</small>";
    $("story-large-box").hidden = !(v.id === "V2");
    const s = S.stage; if (!s) return;
    const f = film(v);
    s.status(v.id === "V1" ? "the liquid runs round the ends" : v.id === "V2" ? (S.large ? "much liquid: it runs round the end" : "little liquid: the halves stay apart") : v.id[1] === "3" ? "the liquid outside stops at the ramp" : v.id === "V5" ? "neighbouring channels get different liquids" : "two liquids, one wall", V.colors.A);
    s.describe(v.id + ", " + v.name + ". " + v.idea + " " + v.problem + (f ? " Blue liquid creeps along the bars outside." : ""));
  }
  function film(v) { return LOOK[v.id].film && (v.id !== "V2" || S.large); }

  function make(v) {
    const s = S.stage, design = B.design(v.id, { cut: v.kind === "ring", pattern: "checkerboard" }), o = LOOK[v.id];
    if (v.id === "V1") { const e = design.doors[0].at[0][0]; design.doors = [{ side: "A", at: [[e, e], [e, -e], [-e, e]] }]; }   // three quarters filled (p. 31)
    const flood = B.flood(design), q = { solids: V.solids(s, design), cols: V.columns(s, design), pools: {}, A: V.climbing(flood, "A", v.kind === "crossed" ? 1.2 : FLOW, 4.4), B: V.climbing(flood, "B", v.kind === "crossed" ? 1.2 : FLOW, 4.4), design: design, flood: flood, wait: v.kind === "crossed" ? 1.6 : 0 };
    ["A", "B"].forEach((k) => { if (flood.reach[k]) q.pools[k] = V.pool(s, design, flood, k); });
    if (o.film) q.film = V.film(s, B.creep(design, { near: 7, high: 9 }), "A");
    return q;
  }
  function clear() { const q = S.shown; if (!q) return; q.solids.dispose(); q.cols.dispose(); Object.keys(q.pools).forEach((k) => q.pools[k].dispose()); if (q.film) q.film.dispose(); S.shown = null; }
  function draw() {
    const q = S.shown, s = S.stage, v = list[S.now], o = LOOK[v.id]; if (!q) return;
    const t = S.t - q.wait - 0.4, f = film(v);
    q.solids.list.forEach((p) => p.upTo(1));
    ["A", "B"].forEach((k) => { if (q.pools[k]) q.pools[k].reach(q[k].reach(t)); });
    q.cols.set((i) => { const side = q.flood.channels[i].liquid; if (side !== "A" && side !== "B") return null; return { side: side, level: q[side].level(i, t) }; });
    if (q.film) q.film.reach(f && S.t > 0.4 ? o.film * Math.sqrt(clamp((S.t - 0.4) / 6, 0, 1)) : -1e3);
    S.drop.set(o.drop || [0, 0, 0], f && o.drop ? (v.id === "V3a" || v.id === "V1" ? 28 : 32) * clamp(S.t / 0.4, 0.01, 1) : 0, 0.95, null);
    s.invalidate();
  }
  function go(i) {
    const s = S.stage, first = S.now === i && !S.shown; S.now = i;
    if (s && s.webgl) {
      clear(); S.shown = make(list[i]);
      const o = LOOK[list[i].id];
      const box = document.getElementById("story-canvas"), narrow = box.clientWidth < 1.2 * box.clientHeight; // on a phone the long arms need more room
      s.setView({ azimuth: o.az, elevation: o.el, target: [0, 0, o.z], size: o.size * (narrow ? o.wide || 1 : 1) }, calm || first);
      S.tags.forEach((l) => l.remove());
      S.tags = o.tags.map((q, k) => s.label(q[0], q[1], { leader: q[2] || (k % 2 ? [46, 40] : [50, -44]), minWidth: k ? 460 : 0 }));
      S.t = calm ? 12 : 0; if (!calm) s.play(); draw();
    }
    words();
  }
  $("story-range").addEventListener("input", () => go(+$("story-range").value));
  $("story-large").addEventListener("input", function () { S.large = $("story-large").checked; go(S.now); });
  S.now = 0; words();
  S.go = go; S.finish = function () { S.t = 12; draw(); };
  S.start = async function () {
    const s = S.stage = await Stage3D.create("story-canvas", { crevices: false, shadowSize: 900, bloom: 0.4, size: 250, target: [0, 0, 40], azimuth: 58, elevation: 40, light: { azimuth: 100, elevation: 48, intensity: 2.5, rim: 2 }, orbit: { minElevation: -4, maxElevation: 89, minZoom: 0.4, maxZoom: 6 }, label: "Versions of the base." });
    S.tags = [];
    if (!s.webgl) { words(); return; }
    s.substrate({ size: 1700, grid: 0, mirror: 0.35 });
    S.drop = V.drop(s, V.colors.A, { tip: false });
    go(S.now);
    s.onFrame(function (t, dt) { if (!dt) return undefined; if (S.t >= 12) return false; S.t += dt; draw(); });
    S.ready = true;
  };
  const box = $("story");
  if (!("IntersectionObserver" in window)) S.start();
  else { const eye = new IntersectionObserver(function (e) { if (e.some((x) => x.isIntersecting)) { eye.disconnect(); S.start(); } }, { rootMargin: "500px 0px" }); eye.observe(box); }
})();
