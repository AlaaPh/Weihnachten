/* The page of module 16, waveguides. Three parts, each on its own:
 *   1. the hero: an array of guides in 3D, the light in it from the coupled-mode equations (guides.js)
 *   2. build it in GWL: the steps of steps.js in the player of the print lab
 *   3. one guide: total reflection and the lowest mode
 */
(function () {
  "use strict";
  const M = window.WaveguideModel, $ = (id) => document.getElementById(id), NB = "\u00a0";
  const make = (tag, props, parent) => { const n = Object.assign(document.createElement(tag), props || {}); if (parent) parent.append(n); return n; };
  const pct = (v) => (v * 100).toFixed(v < 0.0995 ? 1 : 0) + NB + "%";
  const CORE = 1.59, BLOCK = 1.54;                                         // SU8 and IP-Dip, as the papers of the group give them
  const RADIUS = 0.49, HELIX = { radius: 0.89, pitch: 85 };                // µm: the set with the larger helix of doi:10.1088/1367-2630/aa7c82
  const page = window.DLWModule = { stage: null, player: null };

  /* ==================================================================== 1. the light in an array */
  (function () {
    const PLANES = 240, SIDES = 14;
    const START = { pair: 140, row: 150, honeycomb: 150, helix: 150 };     // µm: the length each array starts with
    const DRAWN = { pair: 9, row: 30, honeycomb: 24, helix: 24 };          // how long the block is drawn, in the µm of the picture's width
    const state = { kind: "row", site: 8, four: false, hand: 1, touchedLength: false };
    const inputs = { spacing: $("spacing"), lambda: $("lambda"), length: $("length") };
    let stage = null, parts = [], result = null, sites = null, near = null, starts = [], wave = 0, uniforms = null, chart = null, faceButtons = [], cache = "";
    const latticeOf = (kind) => (kind === "helix" ? "honeycomb" : kind);
    const middle = { pair: 0, row: 8, honeycomb: 7, helix: 7 };            // 7: in the middle of the upper edge

    function compute() {
      sites = M.sites(latticeOf(state.kind)); near = M.neighbours(sites);
      const a = +inputs.spacing.value, lambda = +inputs.lambda.value / 1000, length = +inputs.length.value, helical = state.kind === "helix";
      const c = M.coupling(a, RADIUS, CORE, BLOCK, lambda);
      let start = [[state.site, 1]];
      if (state.four) {                                                    // four guides of the upper edge, neighbours in opposite phase
        const top = sites.map((s, i) => i).filter((i) => sites[i][1] > 3.9);
        start = top.slice(1, 5).map((i, k) => [i, k % 2 ? -1 : 1]);
      }
      starts = start.map((s) => s[0]);
      const helix = helical ? { radius: HELIX.radius, pitch: HELIX.pitch, hand: state.hand, spacing: a, k: 2 * Math.PI * CORE / lambda } : null;
      result = M.propagate({ sites: sites, c: c, length: length, start: start, steps: PLANES, helix: helix });
      Object.assign(result, { c: c, spacing: a, lambda: lambda, helix: helix, starts: starts });
      page.result = result; page.sites = sites; page.state = state;
    }
    const sumAt = (plane, list) => list.reduce((s, i) => s + result.at(plane, i), 0);
    const ring = () => { const set = new Set(); starts.forEach((i) => near[i].forEach((j) => { if (starts.indexOf(j) < 0) set.add(j); })); return Array.from(set); };

    /* ---- the 3D picture. x runs along the light, y and z lie across it. */
    const VERT = "attribute float aI; attribute float aS; varying float vI; varying float vS; varying vec3 vN; varying vec3 vV;" +
      "void main(){ vI=aI; vS=aS; vec4 p=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-p.xyz); gl_Position=projectionMatrix*p; }";
    const FRAG = "uniform float uHead; uniform float uWave; uniform float uWall; uniform vec3 uLaser; varying float vI; varying float vS; varying vec3 vN; varying vec3 vV;" +
      "void main(){ float f=abs(dot(normalize(vN),normalize(vV)));" +
      " float seen=1.0-smoothstep(uHead-0.004,uHead+0.004,vS); float d=(vS-uHead)/0.022; float packet=exp(-d*d);" +
      " float b=pow(max(vI,0.0),0.7); float ripple=0.88+0.12*sin(vS*70.0-uWave);" +
      " vec3 wall=vec3(1.0,0.62,0.24)*uWall*(0.018+0.11*pow(1.0-f,2.2));" +
      " vec3 light=uLaser*b*(0.1+1.5*f*f)*ripple+vec3(1.0,0.72,0.78)*b*b*1.7*pow(f,5.0);" +
      " gl_FragColor=vec4(wall+light*(seen*1.5+packet*3.0),1.0); }";
    function clearParts() { parts.forEach((p) => stage.remove(p)); parts = []; }
    function draw() {
      if (!stage || !stage.webgl) return;
      const T = stage.THREE, a = result.spacing, L = DRAWN[state.kind], x0 = -L / 2, n = sites.length, rows = PLANES / 2 + 1, hx = result.helix;
      clearParts();
      const verts = n * (rows * (SIDES + 1) + SIDES + 1), pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), aI = new Float32Array(verts), aS = new Float32Array(verts), index = [];
      let v = 0;
      const path = page.path = function (s, u) {                            // the axis of guide s at the share u of the length
        const p = hx ? hx.hand * 2 * Math.PI * u * result.length / hx.pitch : 0;
        return [x0 + u * L, sites[s][0] * a + (hx ? hx.radius * Math.cos(p) : 0), sites[s][1] * a + (hx ? hx.radius * Math.sin(p) : 0)];
      };
      for (let s = 0; s < n; s++) {
        const first = v;
        for (let k = 0; k < rows; k++) {
          const u = k / (rows - 1), c = path(s, u), I = result.at(k * 2, s);
          for (let j = 0; j <= SIDES; j++, v++) {
            const t = 2 * Math.PI * j / SIDES, y = Math.cos(t), z = Math.sin(t);
            pos[3 * v] = c[0]; pos[3 * v + 1] = c[1] + RADIUS * y; pos[3 * v + 2] = c[2] + RADIUS * z;
            nor[3 * v + 1] = y; nor[3 * v + 2] = z; aI[v] = I; aS[v] = u;
            if (k && j) { const q = v - SIDES - 1; index.push(q - 1, q, v, q - 1, v, v - 1); }
          }
        }
        const c = path(s, 1), I = result.at(PLANES, s);                     // the end of the core
        for (let j = 0; j < SIDES; j++, v++) { const t = 2 * Math.PI * j / SIDES; pos[3 * v] = c[0] + 0.01; pos[3 * v + 1] = c[1] + RADIUS * Math.cos(t); pos[3 * v + 2] = c[2] + RADIUS * Math.sin(t); nor[3 * v] = 1; aI[v] = I * 1.6; aS[v] = 1; }
        pos[3 * v] = c[0] + 0.01; pos[3 * v + 1] = c[1]; pos[3 * v + 2] = c[2]; nor[3 * v] = 1; aI[v] = I * 1.6; aS[v] = 1;
        for (let j = 0; j < SIDES; j++) index.push(v, v - SIDES + j, v - SIDES + (j + 1) % SIDES);
        v++;
        if (v - first !== rows * (SIDES + 1) + SIDES + 1) throw new Error("vertex count");
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("normal", new T.BufferAttribute(nor, 3));
      g.setAttribute("aI", new T.BufferAttribute(aI, 1)); g.setAttribute("aS", new T.BufferAttribute(aS, 1)); g.setIndex(index);
      const old = uniforms;
      uniforms = { uHead: { value: old ? old.uHead.value : 0 }, uWave: { value: 0 }, uWall: { value: n > 20 ? 0.3 : 1 }, uLaser: { value: new T.Color(Stage3D.look.laser) } };
      const guides = new T.Mesh(g, new T.ShaderMaterial({ uniforms: uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      guides.renderOrder = 30; guides.frustumCulled = false; stage.scene.add(guides); parts.push(guides);

      // the block: clear polymer around the guides
      const e = size();
      const box = new T.BoxGeometry(L, e.w, e.h);
      const skin = new T.Mesh(box, Stage3D.materials.polymer({ transparent: true, opacity: 0.05, depthWrite: false, side: T.DoubleSide, roughness: 0.2 }));
      skin.renderOrder = 10; stage.scene.add(skin); parts.push(skin);
      const corners = [], X = L / 2, Y = e.w / 2, Z = e.h / 2;
      [[-1, -1], [-1, 1], [1, 1], [1, -1]].forEach(function (q, i, all) {
        const r = all[(i + 1) % 4];
        corners.push(-X, q[0] * Y, q[1] * Z, X, q[0] * Y, q[1] * Z);
        [-X, X].forEach((x) => corners.push(x, q[0] * Y, q[1] * Z, x, r[0] * Y, r[1] * Z));
      });
      const eg = new T.BufferGeometry(); eg.setAttribute("position", new T.BufferAttribute(new Float32Array(corners), 3));
      const edges = new T.LineSegments(eg, new T.LineBasicMaterial({ color: new T.Color(Stage3D.look.polymer), transparent: true, opacity: 0.55, depthWrite: false }));
      edges.renderOrder = 11; stage.scene.add(edges); parts.push(edges);

      // the light that comes in, and the ring that marks where
      const LEAD = L * 0.13;
      starts.forEach(function (s) {
        const c = path(s, 0), cone = new T.CylinderGeometry(RADIUS * 0.7, RADIUS * 0.7 + LEAD * 0.17, LEAD, 28, 1, true);
        cone.rotateZ(-Math.PI / 2); cone.translate(c[0] - LEAD / 2, c[1], c[2]);
        const beam = new T.Mesh(cone, new T.MeshBasicMaterial({ color: new T.Color(Stage3D.look.laser), transparent: true, opacity: 0.34, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
        beam.renderOrder = 32; stage.scene.add(beam); parts.push(beam);
        const hoop = new T.TorusGeometry(RADIUS * 1.45, RADIUS * 0.13, 10, 36); hoop.rotateY(Math.PI / 2); hoop.translate(c[0], c[1], c[2]);
        const mark = new T.Mesh(hoop, new T.MeshBasicMaterial({ color: new T.Color("#8f97ff") }));
        mark.renderOrder = 33; stage.scene.add(mark); parts.push(mark);
      });
      const at = path(starts[0], 0), mono = { mono: true };
      parts.push(stage.label([at[0] - LEAD * 0.8, at[1], at[2]], "light in", { leader: [-26, -30], minWidth: 520 }));
      parts.push(stage.label([X, -Y, -Z], "end face, after " + result.length + NB + "µm", Object.assign({ leader: [22, 26] }, mono)));
      stage.invalidate();
    }
    function size() {
      const a = result ? result.spacing : 1.4, xs = sites.map((s) => s[0]), ys = sites.map((s) => s[1]), sway = state.kind === "helix" ? HELIX.radius : 0;
      const span = (v) => (Math.max.apply(null, v) - Math.min.apply(null, v)) * a + 2 * (RADIUS + sway + 0.75);
      return { w: span(xs), h: span(ys) };
    }
    const VIEWS = { pair: [24, 26], row: [16, 40], honeycomb: [47, 17], helix: [47, 17] };
    function view() {
      const e = size(), L = DRAWN[state.kind], v = VIEWS[state.kind];
      return { size: [L * 1.06, e.w, e.h], target: [-L * 0.03, 0, 0], azimuth: v[0], elevation: v[1], zoom: { row: matchMedia("(max-width:700px)").matches ? 1 : 1.16, pair: 1, honeycomb: 0.98, helix: 0.98 }[state.kind] };
    }
    let head = 0;
    function animate(t, dt) {
      if (!uniforms) return false;
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (dt > 0) { head += dt / 4.2; if (head > 2.3) head = 0; wave += dt * 5; }
      const shown = reduced && !stage.playing && head === 0 ? 1.2 : head;
      uniforms.uHead.value = shown; uniforms.uWave.value = wave;
      const part = Math.min(1, shown);
      const text = part < 1 ? "the light has gone " + Math.round(part * result.length) + " µm of " + result.length + " µm" : "the light has reached the end face";
      if (text !== animate.last) { animate.last = text; stage.status(text, "laser"); }
      return undefined;
    }

    /* ---- the end face: one button per guide */
    const face = $("face");
    function drawFace() {
      const e = size(), wide = face.parentElement.clientWidth || 340, tall = state.kind === "row" || state.kind === "pair" ? 120 : 330;
      const k = Math.min(wide / e.w, tall / e.h, 70), hx = result.helix, p = hx ? hx.hand * 2 * Math.PI * result.length / hx.pitch : 0;
      face.style.width = e.w * k + "px"; face.style.height = e.h * k + "px";
      const key = state.kind;
      if (cache !== key) {
        cache = key; face.textContent = "";
        faceButtons = sites.map(function (s, i) {
          const b = make("button", { type: "button" }, face); b.setAttribute("role", "radio");
          b.addEventListener("click", () => launch(i));
          b.addEventListener("keydown", (ev) => step(ev, i));
          return b;
        });
        }
      const bar = $("face-bar"), len = state.kind === "pair" ? 1 : 2;
      bar.style.width = len * k + "px"; bar.textContent = len + NB + "µm";
      const focusable = starts.indexOf(state.site) >= 0 ? state.site : starts[0];
      sites.forEach(function (s, i) {
        const b = faceButtons[i], I = result.at(PLANES, i), on = starts.indexOf(i) >= 0, q = Math.pow(I, 0.62);
        const x = s[0] * result.spacing + (hx ? hx.radius * Math.cos(p) : 0), y = s[1] * result.spacing + (hx ? hx.radius * Math.sin(p) : 0);
        b.style.cssText = "left:" + (e.w / 2 + x) * k + "px;top:" + (e.h / 2 - y) * k + "px;width:" + 2 * RADIUS * k + "px;height:" + 2 * RADIUS * k + "px;" +
          "background:radial-gradient(circle,rgba(255," + Math.round(46 + 200 * q) + "," + Math.round(95 + 150 * q) + "," + Math.min(1, 2.2 * q).toFixed(3) + "),rgba(255,46,95," + Math.min(1, 1.7 * q).toFixed(3) + ") 80%)";
        b.setAttribute("aria-checked", on ? "true" : "false"); b.tabIndex = i === focusable ? 0 : -1;
        b.setAttribute("aria-label", "Guide " + (i + 1) + ", " + pct(I) + " of the light");
      });
    }
    function step(ev, i) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
      if (!d) return;
      ev.preventDefault();
      let best = -1, cost = Infinity;
      sites.forEach(function (s, j) {
        const along = (s[0] - sites[i][0]) * d[0] + (s[1] - sites[i][1]) * d[1], off = Math.abs((s[0] - sites[i][0]) * d[1]) + Math.abs((s[1] - sites[i][1]) * d[0]);
        if (along > 0.1 && off <= along * 1.8 + 0.01 && along + 2 * off < cost) { cost = along + 2 * off; best = j; }
      });
      if (best >= 0) { launch(best); faceButtons[best].focus(); }
    }

    /* ---- the chart and the words */
    function drawChart() {
      const kind = state.kind, L = result.length, others = ring(), c = result.c;
      const line = (list) => { const out = []; for (let k = 0; k <= PLANES; k += 2) out.push([k / PLANES * L, sumAt(k, list)]); return out; };
      const formula = kind === "pair" ? [(z) => Math.cos(c * z) ** 2, (z) => Math.sin(c * z) ** 2] : kind === "row" ? [(z) => M.J(0, 2 * c * z) ** 2, (z) => others.length * M.J(1, 2 * c * z) ** 2] : null;
      const label1 = state.four ? "the four start guides" : "start guide", label2 = kind === "pair" ? "other guide" : others.length + " nearest " + (others.length === 1 ? "neighbour" : "neighbours");
      if (!chart) {
        chart = Plot.create("#along", { x: { label: "Way along the guides", unit: "µm", min: 0, max: L }, y: { label: "Share of the light", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1], format: (v) => Math.round(v * 100) + " %" }, height: 270, legend: true, intro: false });
        chart.curve([[0, 0]], { name: "one", color: "laser" }).curve([[0, 0]], { name: "two", color: "teal" })
          .curve([[0, 0]], { name: "f1", color: "white", dash: [2, 5], width: 1.6, readout: false, glow: false }).curve([[0, 0]], { name: "f2", color: "white", dash: [2, 5], width: 1.6, label: "", readout: false, glow: false });
        page.chart = chart;
      }
      const f = (i) => { const out = []; for (let k = 0; k <= 120; k++) out.push([k / 120 * L, formula ? formula[i](k / 120 * L) : 0]); return out; };
      chart.domain({ x: [0, L] }).set("one", line(starts), { label: label1 }).set("two", line(others), { label: label2 })
        .set("f1", f(0), { hidden: !formula, label: "formula" }).set("f2", f(1), { hidden: !formula });
      $("along-note").textContent = kind === "pair" ? "The dotted curves are the exact solution for two guides, cos²(cz) and sin²(cz). The light has changed over completely after " + Math.round(Math.PI / 2 / c) + " µm." :
        kind === "row" ? "The dotted curves are the exact solution for an endless row, squares of Bessel functions. The curves part from them when the light comes back from the ends of this row of 17." :
        "In a honeycomb each guide inside has three neighbours, and each guide at the edge has two or fewer.";
    }
    function sides() {
      const mid = starts.reduce((s, i) => s + sites[i][0], 0) / starts.length; let l = 0, r = 0;
      sites.forEach((s, i) => { const p = result.at(PLANES, i); if (s[0] < mid - 0.1) l += p; if (s[0] > mid + 0.1) r += p; });
      return [l, r];
    }
    function words() {
      const comb = latticeOf(state.kind) === "honeycomb", s = sides(), a = result.spacing;
      $("spacing-val").textContent = a.toFixed(2) + NB + "µm"; $("lambda-val").textContent = Math.round(result.lambda * 1000) + NB + "nm"; $("length-val").textContent = result.length + NB + "µm";
      $("r-c").textContent = (result.c * 1000).toFixed(1) + NB + "per mm"; $("r-hop").textContent = Math.round(1 / result.c) + NB + "µm";
      $("r-start").textContent = pct(sumAt(PLANES, starts)); $("r-sum").textContent = (sumAt(PLANES, sites.map((x, i) => i)) * 100).toFixed(2) + NB + "%";
      $("r-side-box").hidden = state.kind === "pair"; $("r-side").textContent = pct(s[0]) + " / " + pct(s[1]);
      $("four").hidden = !comb; $("four").setAttribute("aria-pressed", String(state.four)); $("hand").hidden = state.kind !== "helix"; $("hand").setAttribute("aria-pressed", String(state.hand < 0));
      document.querySelectorAll("#kinds button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === state.kind)));
      const squeeze = Math.round(result.length / DRAWN[state.kind]);
      $("fineprint").textContent = "Cores of radius 0.49 µm, index 1.59, in a block of 1.54. " +
        (comb && result.helix ? "The helix has a radius of 0.89 µm and turns once in 85 µm. These are the numbers of a published sample, which had more guides. " : "") +
        "Across the guides the picture is to scale. Along them it is squeezed about " + Math.max(1, squeeze) + " times, or the block would be a long thread. Weak light is drawn brighter than it is. Real light needs about a trillionth of a second for the way. " +
        (state.four ? "The light starts in four edge guides, neighbours in opposite phase, as in the experiment of 2017." : "The light starts in one guide.");
      if (stage) {
        const names = { pair: "Two waveguides", row: "A row of 17 waveguides", honeycomb: "A honeycomb of 78 straight waveguides", helix: "A honeycomb of 78 helical waveguides" };
        stage.describe(names[state.kind] + " in a clear block. After " + result.length + " µm " + pct(sumAt(PLANES, starts)) + " of the light is still where it started" +
          (state.kind === "pair" ? "." : ", " + pct(s[0]) + " is to the left and " + pct(s[1]) + " to the right of the start."));
      }
    }
    function update() { compute(); draw(); drawFace(); drawChart(); words(); }
    function launch(i) { state.site = i; state.four = false; head = 0; update(); }
    function choose(kind) {
      const lattice = latticeOf(kind) !== latticeOf(state.kind); state.kind = kind;
      if (lattice) { state.site = middle[kind]; state.four = false; }
      if (!state.touchedLength) inputs.length.value = START[kind];
      head = 0; compute();
      if (stage && stage.webgl) { clearParts(); stage.reset(view()); stage.onFrame(animate); animate.last = ""; uniforms = null; }
      update();
    }
    document.querySelectorAll("#kinds button").forEach((b) => b.addEventListener("click", () => choose(b.dataset.kind)));
    $("four").addEventListener("click", () => { state.four = !state.four; if (!state.four) state.site = middle.honeycomb; head = 0; update(); });
    $("hand").addEventListener("click", () => { state.hand = -state.hand; head = 0; update(); });
    let waiting = 0;
    Object.keys(inputs).forEach((k) => inputs[k].addEventListener("input", function () {
      if (k === "length") state.touchedLength = true;
      if (!waiting) waiting = requestAnimationFrame(function () { waiting = 0; if (head < 1) head = 1; update(); if (k === "spacing" && stage) stage.setView({ size: view().size }, true); });
    }));
    window.addEventListener("resize", () => drawFace());

    compute(); drawFace(); drawChart(); words();
    Stage3D.create("scene", Object.assign({ still: 0, scaleBar: false, bloom: 0.5, label: "Waveguides in a clear block." }, view())).then(function (made) {
      stage = page.stage = made;
      if (!stage.webgl) { words(); return; }
      stage.onFrame(animate);
      draw(); words();
      // a click (not a drag) on a guide starts the light there
      const canvas = stage.canvas; let down = null;
      canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
      canvas.addEventListener("pointerup", function (e) {
        if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
        const hit = page.pick(e.clientX, e.clientY); if (hit >= 0) launch(hit);
      });
      canvas.addEventListener("pointermove", (e) => { if (!e.buttons) canvas.style.cursor = page.pick(e.clientX, e.clientY) >= 0 ? "pointer" : ""; });
    });
    // the guide under a place of the window: its end face first, then its side, else -1
    page.pick = function (cx, cy) {
      const r = stage.canvas.getBoundingClientRect(), x = cx - r.left, y = cy - r.top; let best = -1, d = 15;
      sites.forEach(function (s, i) { const p = stage.project(page.path(i, 1)), q = Math.hypot(p.x - x, p.y - y); if (q < d) { d = q; best = i; } });
      if (best >= 0) return best;
      let front = Infinity; const wide = (stage.pxPerUnit || 10) * RADIUS + 3;
      sites.forEach(function (s, i) {
        for (let k = 0; k < 40; k++) { const p = stage.project(page.path(i, k / 40)); if (Math.hypot(p.x - x, p.y - y) < wide + 4 && p.depth < front) { front = p.depth; best = i; } }
      });
      return best;
    };
    page.choose = choose; page.launch = launch; page.setHead = (h) => { head = h; if (stage) stage.invalidate(); };
  })();

  /* ==================================================================== 2. build it in GWL */
  (function () {
    const steps = window.WaveguideSteps, code = $("code"), LAB = "../../lab/index.html";
    const MACHINE = { objective: DLWChannels.objective, resist: DLWChannels.resist };
    // the lessons of the print lab (assets/lab/waveguide-lessons.js), with their titles there
    const LESSONS = [["wg-line", "A straight core", "a bundle of lines"], ["wg-bend", "A coupler: the upright bend", "a curve from many points"], ["wg-channel", "The inverse: a channel", "write all but the core"], ["wg-row", "A row of channels", "short and long distance in turn"],
      ["wg-honeycomb", "A honeycomb of channels", "two loops and a zigzag"], ["wg-helix", "Channels that lean", "each layer moves a little"], ["wg-block", "A hollow block on a grid", "channels open at both ends"], ["wg-select", "Tell the channels apart", "a number for every channel"], ["wg-twopower", "Two powers, one resist", "stronger cores, nothing to fill"]];
    LESSONS.forEach(function (l, i) { const a = make("a", { href: LAB + "#lesson=" + l[0], textContent: (i + 1) + ". " + l[1] }, make("li", {}, $("lessons"))); make("small", { textContent: l[2] }, a); });
    $("two-powers").href = PrintLab.link(LAB, Object.assign({ script: steps.twoPowers }, MACHINE));
    let now = 0, edited = false, player = null, making = null, rows = [], lit = null;
    const buttons = steps.map(function (s, i) {
      const b = make("button", { type: "button" }, $("steps")); make("b", { textContent: i + 1 }, b); b.append(s.tab); b.addEventListener("click", () => show(i)); return b;
    });
    // a text with its $variables in the face of the code
    const sentence = (node, text) => { node.textContent = ""; text.split(/(\$[a-z]+\w*(?: = [\d.]+)?|LaserPower \d+)/i).forEach((t, i) => (i % 2 ? make("code", { textContent: t }, node) : node.append(t))); };
    const INTO = { azimuth: 24, elevation: 32 };   // on the cut face and into the open ends of the channels
    const BLOCK = window.DLWGroup && DLWGroup.get("honeycomb-block");                         // the finished block, written for the print lab (assets/lab/group-waveguides.js)
    const viewOf = (s) => (BLOCK && s.id === "block" && BLOCK.view || INTO);
    const cutOf = (s) => (s.id === "block" && BLOCK && BLOCK.cut || s.cut);
    const tagsOf = (s) => (s.id === "block" && BLOCK && BLOCK.labels || null);                // a word or two in the picture
    const scriptOf = (s) => s.script || (BLOCK ? BLOCK.script : DLWChannels.script());
    // the finished block opens as the structure of the lab, with its card; every other step as a script
    const labLink = (s, options) => (s.id === "block" && BLOCK ? LAB + "#example=" + BLOCK.id : PrintLab.link(LAB, options));
    const current = () => { const s = steps[now], text = scriptOf(s); return edited && s.change ? text.replace(s.change.from, s.change.to) : text; };

    function paint(keep) {
      const s = steps[now], text = current(), lines = text.replace(/\n$/, "").split("\n"), before = scriptOf(s).split("\n"), tokens = GWL.tokenize(text), top = code.scrollTop;
      code.textContent = ""; lit = null;
      rows = lines.map(function (l, i) {
        const row = make("div", {}, code); make("i", { textContent: i + 1 }, row).setAttribute("aria-hidden", "true");
        const t = make("span", { className: "t" }, row);
        (tokens[i] || []).forEach((k) => (k.kind === "space" ? t.append(k.text) : make("span", { className: "tk-" + k.kind, textContent: k.text }, t)));
        if (!t.childNodes.length) t.append(" ");
        if (s.changed && s.changed.indexOf(i + 1) >= 0) row.classList.add("new");
        if (l !== before[i]) { row.classList.remove("new"); row.classList.add("edited"); }
        return row;
      });
      const mark = rows.findIndex((r) => r.classList.contains(edited ? "edited" : "new"));
      code.scrollTop = keep && !edited ? top : Math.max(0, (mark - 2) * 21);
      code.scrollLeft = 0;
    }
    function light(n) {                                                   // the line that is being written now
      if (lit) lit.classList.remove("now");
      lit = n ? rows[n - 1] || null : null;
      if (lit) lit.classList.add("now");
    }
    function run() {
      const s = steps[now], options = Object.assign({ script: current() }, MACHINE);
      page.script = options.script;
      $("open-lab").href = labLink(s, options);
      if (!making) return;
      making = making.then(function (p) {
        if (options.script !== page.script) return p;                      // another step was chosen meanwhile
        light(null); p.setCaption(caption(s));
        return p.load(options.script, { phase: "write", view: viewOf(s), cut: cutOf(s), tags: tagsOf(s) }).then(function () { if (!still) p.play(); page.loaded = options.script; return p; });
      });
      page.running = making;
    }
    const caption = (s) => "Step " + (steps.indexOf(s) + 1) + " of " + steps.length + ": " + s.title + ".";
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function show(i, quiet) {
      now = i; edited = false;
      const s = steps[i];
      buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
      $("step-title").textContent = (i + 1) + ". " + s.title;
      $("why").textContent = ""; s.why.forEach((w) => sentence(make("p", {}, $("why")), w));
      $("legend-text").textContent = s.script ? (i ? "new or changed against step " + (s.id === "powers" ? 4 : i) : "the lines that keep the channel empty; the others write a plain block") : "the full script, " + scriptOf(s).split("\n").length + " lines; scroll to read it";
      $("legend-text").previousElementSibling.style.display = s.script ? "" : "none";
      $("open-lesson").href = LAB + "#lesson=" + s.lesson;
      $("open-lesson").textContent = "Do the lesson “" + LESSONS.find((l) => l[0] === s.lesson)[1] + "”";
      $("try-box").hidden = !s.change;
      if (s.change) { $("try-what").textContent = s.change.to; $("try").textContent = "Make this change"; $("try").setAttribute("aria-pressed", "false"); sentence($("try-say"), "The script has " + s.change.from + "."); }
      $("prev-step").disabled = i === 0; $("next-step").disabled = i === steps.length - 1;
      page.step = s.id;
      paint(); if (!quiet) run(); else { page.script = current(); $("open-lab").href = labLink(s, Object.assign({ script: page.script }, MACHINE)); }
    }
    $("try").addEventListener("click", function () {
      const c = steps[now].change; edited = !edited;
      this.setAttribute("aria-pressed", String(edited)); this.textContent = edited ? "Undo the change" : "Make this change";
      sentence($("try-say"), edited ? c.say : "The script has " + c.from + ".");
      paint(true); run();
    });
    $("prev-step").addEventListener("click", () => show(Math.max(0, now - 1)));
    $("next-step").addEventListener("click", () => show(Math.min(steps.length - 1, now + 1)));
    [["to-block", "block"], ["to-powers", "powers"]].forEach((x) => $(x[0]).addEventListener("click", () => show(steps.findIndex((s) => s.id === x[1]))));
    show(0, true);
    // the player is made when the section comes near: it is the second 3D picture of the page
    function start() {
      if (making) return;
      const wanted = current(); page.script = wanted;
      making = PrintLab.player("job", Object.assign({ script: wanted, height: 430, controls: ["play", "time", "views", "cut"], openHref: LAB, view: viewOf(steps[now]), cut: cutOf(steps[now]), tags: tagsOf(steps[now]), caption: caption(steps[now]) }, MACHINE)).then(function (p) {
        player = page.player = p; page.loaded = wanted; p.on("line", light); p.on("phase", () => light(null)); return p;
      });
      page.running = making;
      if (page.script !== wanted) run();
    }
    if ("IntersectionObserver" in window) { const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: "500px" }); io.observe($("build").querySelector(".bench")); } else start();
    page.steps = steps; page.show = show; page.startPlayer = start;
  })();

  /* ==================================================================== 3. one guide */
  (function () {
    const mat = $("g-mat"), rIn = $("g-r"), lIn = $("g-l"), aIn = $("g-a");
    let g = null, tint = null;
    const laser = Anim.color("--laser"), amber = Anim.color("--resist"), ink = Anim.color("--ink"), mute = Anim.color("--mute");
    const chart = Plot.create("#mode", { x: { label: "Distance from the axis", unit: "µm", min: -3, max: 3 }, y: { label: "Intensity, middle = 1", min: 0, max: 1.08, ticks: [0, 0.5, 1] }, intro: false, legend: false });
    chart.band(-0.5, 0.5, { name: "core", label: "core", color: "polymer" }).curve(() => 0, { name: "mode", label: "light", color: "laser", fill: true }).hline(Math.exp(-2), { name: "e2", label: "1/e²" });
    function compute() {
      const n = mat.value.split(",").map(Number), r = +rIn.value, l = +lIn.value / 1000, angle = +aIn.value * Math.PI / 180;
      const m = M.mode(r, n[0], n[1], l), critical = n[0] > n[1] ? Math.acos(n[1] / n[0]) : 0, V = n[0] > n[1] ? M.vNumber(r, n[0], n[1], l) : 0;
      g = { n1: n[0], n2: n[1], r: r, lambda: l, angle: angle, mode: m, critical: critical, V: V, guided: angle < critical };
      page.guide = g;
      $("g-r-val").textContent = r.toFixed(2) + NB + "µm"; $("g-l-val").textContent = Math.round(l * 1000) + NB + "nm"; $("g-a-val").textContent = (+aIn.value).toFixed(1) + "°";
      $("g-v").textContent = V ? V.toFixed(2) : "none"; $("g-modes").textContent = !V ? "none: the core has the lower index" : V < M.CUTOFF ? "one" + (m ? "" : ", held very weakly") : "more than one";
      $("g-d").textContent = m ? m.diameter.toFixed(2) + NB + "µm" : "–"; $("g-core").textContent = m ? pct(m.core) : "–"; $("g-crit").textContent = critical ? (critical * 180 / Math.PI).toFixed(1) + "° to the axis" : "none";
      const field = m ? (x) => m.field(x) * m.field(x) : () => NaN;
      const pts = []; for (let i = -150; i <= 150; i++) pts.push([i / 50, field(i / 50)]);
      chart.set("core", [-r, r], { label: g.n1 === 1 ? "empty channel" : "core" }).set("mode", m ? pts : [[-3, 0], [3, 0]], { hidden: !m });
      $("ray").setAttribute("aria-label", "A ray at " + aIn.value + " degrees to the axis of a core of radius " + r.toFixed(2) + " micrometres. " + (g.guided ? "It is reflected completely at every wall and stays in the core." : "At the wall most of it leaves the core."));
      tint = null;
    }
    [mat, rIn, lIn, aIn].forEach((x) => x.addEventListener("input", compute));
    compute();
    const SPAN = 5.4;                                                     // µm from the lower to the upper edge of the picture
    Anim.loop($("ray"), function (ctx, t, w, h) {
      const k = h / SPAN, mid = h / 2, R = g.r * k;
      ctx.fillStyle = "#1b1408"; ctx.fillRect(0, 0, w, h);                 // the block
      ctx.fillStyle = g.n1 === 1 ? "#07090f" : "#3d2c0d"; ctx.fillRect(0, mid - R, w, 2 * R);
      if (!tint) { tint = ctx.createLinearGradient(0, 0, 0, h); for (let i = 0; i <= 60; i++) { const f = g.mode ? g.mode.field((i / 60 - 0.5) * SPAN) : 0; tint.addColorStop(i / 60, "rgba(255,46,95," + (0.3 * f * f).toFixed(3) + ")"); } }
      ctx.fillStyle = tint; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = amber; ctx.globalAlpha = 0.75; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, mid - R); ctx.lineTo(w, mid - R); ctx.moveTo(0, mid + R); ctx.lineTo(w, mid + R); ctx.stroke(); ctx.globalAlpha = 1;
      // the ray, from wall to wall; the angle and the lengths are true
      const tan = Math.tan(g.angle), cos2 = g.n1 / g.n2 * Math.cos(g.angle), out = cos2 < 1 ? Math.tan(Math.acos(cos2)) : 0;
      let x = 0, y = mid, dir = -1, strength = 1; const pieces = [], leaks = [];
      // the share that is reflected when the ray may leave (Fresnel, light polarized along the wall)
      const s1 = g.n1 * Math.sin(g.angle), s2 = cos2 < 1 ? g.n2 * Math.sqrt(1 - cos2 * cos2) : 0, back = g.guided || cos2 >= 1 ? 1 : Math.pow((s1 - s2) / (s1 + s2), 2);
      for (let i = 0; i < 60 && x < w && strength > 0.004; i++) {
        const wall = mid + dir * R, dx = Math.abs(wall - y) / tan, x2 = x + dx;
        pieces.push([x, y, x2, wall, strength]);
        if (back < 1) leaks.push([x2, wall, x2 + 4 * h / Math.max(out, 0.01), wall + dir * 4 * h, strength * (1 - back)]);
        strength *= back; x = x2; y = wall; dir = -dir;
      }
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); ctx.lineCap = "round"; ctx.lineJoin = "round";
      const stroke = function (list) {
        list.forEach(function (p) {
          ctx.globalAlpha = Math.pow(p[4], 0.45); ctx.strokeStyle = laser; ctx.lineWidth = 7; ctx.globalAlpha *= 0.28; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.stroke();
          ctx.globalAlpha = Math.pow(p[4], 0.45); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.stroke();
          ctx.strokeStyle = "#ffe3ea"; ctx.setLineDash([9, 34]); ctx.lineDashOffset = -t * 70 + Math.hypot(p[0], 0); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.stroke(); ctx.setLineDash([]);
        });
      };
      stroke(pieces); stroke(leaks); ctx.restore(); ctx.globalAlpha = 1;
      ctx.font = "500 12.5px 'IBM Plex Mono',monospace"; ctx.textBaseline = "top"; ctx.fillStyle = mute;
      ctx.fillText("block, n = " + g.n2.toFixed(2), 12, 10);
      ctx.fillStyle = ink; ctx.textBaseline = "bottom"; ctx.fillText(g.guided ? "reflected completely: the light stays in" : g.critical ? "too steep: the light leaves the core" : "no total reflection: the light leaves", 12, h - 10);
ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(w - 12 - k, 30); ctx.lineTo(w - 12, 30); ctx.stroke(); ctx.textAlign = "center"; ctx.fillText("1 µm", w - 12 - k / 2, 26); ctx.textAlign = "left";
    });
  })();
})();
