/* Module 20: the three stages. Filling (hero), the five steps, and the choice of channels.
 * The block and its view are DLWChannels (assets/lab/CHANNELS.md); the numbers are Flow (flow.js). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LIQUID = DLWChannels.colors.liquid, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const M = window.DLWModule = { flow: null, hero: null, steps: null, choose: null };

  // A stage is made when it comes near the window: three at once would keep a slow computer busy.
  function near(id, make) {
    const box = $(id);
    if (!("IntersectionObserver" in window)) { make(); return; }
    const eye = new IntersectionObserver(function (e) { if (e.some((x) => x.isIntersecting)) { eye.disconnect(); make(); } }, { rootMargin: "500px 0px" });
    eye.observe(box);
  }

  /* ------------------------------------------------------------------ 1. the filling */
  const GAMMA = 35, SHOW = 7;                  // mN/m, a teaching value; seconds on the screen
  const hero = { t: 0, playing: false, cut: true, block: null, stage: null, lid: null, pool: null, tag: null };

  Flow.liquids.forEach((l) => $("liquid").add(new Option(l.name, l.id)));
  $("liquid").add(new Option("own value", "own"));
  $("liquid").value = "su8-2";
  const etaOf = function () { const l = Flow.liquids.find((q) => q.id === $("liquid").value); return l ? l.eta : Math.pow(10, +$("eta").value); };
  $("eta").value = Math.log10(etaOf());

  const closed = () => $("end").value === "closed";
  function compute() {
    M.flow = Flow.fill({ radius: +$("radius").value, length: +$("length").value, eta: etaOf(), theta: +$("theta").value, gamma: GAMMA, closed: closed() });
    return M.flow;
  }
  function heroWords(done) {
    const f = M.flow, H = +$("length").value, eta = etaOf(), u = f.share(hero.t);
    $("radius-val").textContent = (+$("radius").value).toFixed(2) + " µm";
    $("length-val").textContent = H + " µm";
    $("eta-val").textContent = (eta < 10 ? eta.toFixed(1) : Math.round(eta)) + " mPa·s";
    $("theta-val").textContent = $("theta").value + "°";
    $("r-pressure").textContent = f.wets ? Math.round(f.pressure / 1000) + " kPa" : "no pull";
    $("r-time-name").textContent = closed() && f.wets ? "Time until it stops" : "Time to fill, ideal channel";
    $("r-time").textContent = f.wets ? Flow.seconds(f.end) : "never";
    $("time-val").textContent = f.wets ? Flow.seconds(hero.t) : "0 s";
    $("r-now").textContent = Math.round(u * H) + " of " + H + " µm";
    const slow = f.end ? SHOW / f.end : 0;
    $("r-speed").textContent = !f.wets ? "nothing moves" : slow > 1.15 ? (slow < 10 ? slow.toFixed(1) : Math.round(slow)) + " times slower" : slow < 0.87 ? (1 / slow < 10 ? (1 / slow).toFixed(1) : Math.round(1 / slow)) + " times faster" : "in real time";
    const air = f.pressure / Flow.AIR;
    let say;
    if (!f.wets) say = "Nothing enters. At a contact angle of 90° or more the front does not pull the liquid in. A liquid that shall fill the channels must wet their wall.";
    else if (closed()) say = "The upper ends are closed, so the air is trapped. The liquid compresses it and stops at " + Math.round(f.stop * 100) + " % of the length, where the air pushes back as hard as the front pulls. The rest stays an air pocket. (Later the air can slowly dissolve in the liquid. That is not calculated here.)";
    else say = "Both ends are open, so the air can leave. The front pulls with " + air.toFixed(1) + " times the pressure of the air, and the channels are full after " + Flow.seconds(f.time) + ".";
    if ($("verdict").textContent !== say) $("verdict").textContent = say;
    $("start").textContent = hero.playing ? "Pause" : hero.t > 0 && hero.t < f.end ? "Go on" : hero.t > 0 ? "Fill again" : "Start the filling";
    if (hero.stage) {
      hero.stage.status(!f.wets ? "the liquid does not enter" : hero.playing ? "filling: " + Flow.seconds(hero.t) : hero.t >= f.end ? (closed() ? "stopped by the trapped air" : "full") : hero.t > 0 ? "at " + Flow.seconds(hero.t) : "liquid at the lower ends", "accent");
      if (done !== false) hero.stage.describe("A polymer block with twelve channels, cut open. A blue liquid stands at " + Math.round(u * 100) + " percent of the height of the channels." + (closed() ? " A lid closes the upper ends." : ""));
    }
  }
  function heroDraw() {
    const f = M.flow, u = f.share(hero.t);
    $("time").value = f.end ? Math.round(hero.t / f.end * 1000) : 0;
    if (!hero.block) return;
    hero.block.fill("all", u);
    const d = hero.block.design, q = d.channels[10].at(d.block[0][2] + u * d.params.height), top = d.block[1][2];
    hero.tag.set(closed() && hero.t >= f.end && f.wets ? "trapped air" : "front of the liquid");
    hero.tag.moveTo(closed() && hero.t >= f.end ? [q[0], q[1], (q[2] + top) / 2] : q);
    hero.tag.show(u > 0.02 && (u < 0.985 || closed()) && hero.cut);
  }
  function heroSet(keep) { if (!keep) { hero.t = 0; hero.playing = false; } compute(); hero.t = Math.min(hero.t, M.flow.end); heroDraw(); heroWords(); }
  function start() {
    const f = M.flow;
    if (hero.playing) hero.playing = false;
    else if (f.wets) {
      if (hero.t >= f.end) hero.t = 0;
      if (calm || !hero.stage || !hero.stage.webgl) hero.t = f.end; else { hero.playing = true; hero.stage.play(); }
    }
    heroDraw(); heroWords();
    if (hero.stage) hero.stage.invalidate();
  }
  function heroBlock() {
    const s = hero.stage;
    if (hero.block) hero.block.dispose();
    [hero.lid, hero.pool].forEach((x) => x && s.remove(x));
    hero.block = DLWChannels.create(s, { params: { radius: +$("radius").value }, cut: hero.cut ? { col: 3 } : null, select: "none", labels: false });
    const d = hero.block.design, B = d.block, T = s.THREE, right = hero.cut ? hero.block.cut.x : B[1][0];
    const lid = new T.BoxGeometry(right - B[0][0], B[1][1] - B[0][1], 0.3);
    hero.lid = s.mesh(lid, Stage3D.materials.polymer({ transparent: true, opacity: 0.62 }), { layer: B[1][2] + 0.2 });
    hero.lid.position.set((right + B[0][0]) / 2, 0, B[1][2] + 0.2); hero.lid.visible = closed();
    hero.pool = s.resist({ shape: "drop", size: 14.5, height: 2.1, look: { color: LIQUID, opacity: 0.13 } });
    heroDraw();
  }
  (async function () {
    compute(); heroWords(false);
    const s = hero.stage = M.hero = await Stage3D.create("scene", { size: [9.6, 6.9], target: [-0.3, 0, 3.3], azimuth: 58, elevation: 24,
      label: "A polymer block with twelve open channels on a grid, cut open so that three channels can be seen from end to end. A blue liquid stands at their lower ends." });
    M.view = hero;
    if (!s.webgl) { heroWords(); return; }
    s.substrate({ size: 14, grid: 1 });
    hero.tag = s.label([0, 0, 0], "front of the liquid", { leader: [54, -30], minWidth: 420 });
    heroBlock();
    let late = 0;
    $("radius").addEventListener("input", function () { clearTimeout(late); late = setTimeout(heroBlock, 350); });
    $("cut").addEventListener("click", function () { hero.cut = !hero.cut; $("cut").setAttribute("aria-pressed", String(hero.cut)); hero.block.cutAway(hero.cut ? { col: 3 } : null);
      const B = hero.block.design.block, right = hero.cut ? hero.block.cut.x : B[1][0];
      hero.lid.scale.x = 1; hero.lid.geometry.dispose(); hero.lid.geometry = new s.THREE.BoxGeometry(right - B[0][0], B[1][1] - B[0][1], 0.3); hero.lid.position.x = (right + B[0][0]) / 2;
      heroDraw(); s.invalidate(); });
    s.onFrame(function (t, dt) {
      if (!hero.playing) return false;
      hero.t = Math.min(M.flow.end, hero.t + dt * M.flow.end / SHOW);
      if (hero.t >= M.flow.end) hero.playing = false;
      heroDraw(); heroWords(!hero.playing);
    });
    heroWords();
  })();
  $("start").addEventListener("click", start);
  $("time").addEventListener("input", function () { hero.playing = false; hero.t = $("time").value / 1000 * M.flow.end; const v = $("time").value; heroDraw(); $("time").value = v; heroWords(); });
  $("liquid").addEventListener("input", function () { if ($("liquid").value !== "own") $("eta").value = Math.log10(etaOf()); heroSet(); });
  $("eta").addEventListener("input", function () { $("liquid").value = "own"; heroSet(); });
  ["radius", "length", "theta"].forEach((id) => $(id).addEventListener("input", () => heroSet()));
  $("end").addEventListener("input", function () { if (hero.lid) hero.lid.visible = closed(); heroSet(); if (hero.stage) hero.stage.invalidate(); });

  /* ---- light inside the channels: a glowing skin around every core, its brightness set along z */
  function lights(stage, design) {
    const T = stage.THREE, RINGS = 40, SEG = 20, z0 = design.block[0][2], z1 = design.block[1][2] + 0.04;
    const tubes = design.channels.map(function (q) {
      const g = new T.CylinderGeometry(q.radius * 1.02, q.radius * 1.02, z1 - z0, SEG, RINGS, false);
      g.rotateX(Math.PI / 2);
      g.setAttribute("color", new T.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
      const m = stage.mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), { castShadow: false, receiveShadow: false });
      m.position.set(q.x, q.y, (z0 + z1) / 2); m.renderOrder = 8; m.visible = false;
      return m;
    });
    const base = new T.Color(Stage3D.look.laser), hot = new T.Color(Stage3D.look.glow);
    return { tubes: tubes,
      // share(channel index, height 0..1) -> 0..1; upTo: how far the light has come
      set: function (share, upTo) {
        tubes.forEach(function (m, i) {
          const p = m.geometry.attributes.position, c = m.geometry.attributes.color;
          let any = false;
          for (let k = 0; k < p.count; k++) {
            const u = clamp(p.getZ(k) / (z1 - z0) + 0.5, 0, 1), v = u > upTo ? 0 : Math.sqrt(clamp(share(i, u), 0, 1)), w = 0.35 * v * v;
            if (v > 0.02) any = true;
            c.setXYZW(k, (base.r + (hot.r - base.r) * w) * (1 + v), (base.g + (hot.g - base.g) * w) * (1 + v), (base.b + (hot.b - base.b) * w) * (1 + v), 0.97 * v);
          }
          c.needsUpdate = true; m.visible = any;
        });
        stage.invalidate();
      } };
  }

  /* ------------------------------------------------------------------ 2. the five steps */
  const NA = PrintSim.objectives[DLWChannels.objective].na;
  const STEPS = [
    { name: "Write the inverse", still: 0.55, view: { azimuth: 38, elevation: 34 },
      what: "The focus writes the block in the liquid resist, layer by layer. At every channel it goes dark, so the resist there stays liquid.",
      source: "The block is made of IP-Dip by dip-in writing, about 500 µm high. It stands on a grid. The grid lets the structure shrink evenly and helps the liquid resist to leave the channels (<a href=\"https://doi.org/10.1088/1367-2630/aa7c82\">Jörg et al. 2017</a>)." },
    { name: "Develop long enough", still: 0.5, view: { azimuth: 58, elevation: 24 },
      what: "The developer washes the liquid resist away: first around the block, then out of the channels, from both ends. The middle of a long channel is clean last.",
      source: "About 45 minutes in PGMEA and 30 minutes in isopropanol for the block of 2017. One hour each for a block 1 mm high (<a href=\"https://doi.org/10.1038/s41467-022-33894-6\">Schulz et al. 2022</a>)." },
    { name: "Fill", still: 0.6, view: { azimuth: 58, elevation: 24 },
      what: "The liquid SU8 reaches the open ends and is pulled into the channels. The front is fast at first and then slower and slower.",
      source: "The channels are filled with SU8-2 “by capillary forces” (Jörg et al. 2017). For the block of 2022 the wet structure got a drop of SU8-2, which entered by diffusion. The papers bring the resist to the whole array at once." },
    { name: "Bake", still: 1, view: { azimuth: 58, elevation: 24 },
      what: "The sample is heated. The solvent leaves and the SU8 becomes solid. Now core and block are both solid, with two different refractive indices: 1.59 and 1.54.",
      source: "On a hotplate, slowly heated by 10 °C per minute to 150 °C, then 3 minutes (<a href=\"https://doi.org/10.1038/s41377-019-0172-8\">Fedorova et al. 2019</a>) or 5 minutes (Schulz et al. 2022) at 150 °C. These papers name no exposure to UV light, which is a usual step for SU-8 films." },
    { name: "Clean the end faces", still: 1, view: { azimuth: 40, elevation: 36 },
      what: "Light goes in at one end face and comes out at the other. Resist left on a face distorts the picture, so it is removed. Then the cores light up.",
      source: "For samples written in one resist and not filled, the group removed resist from the end face with a tissue and isopropanol (<a href=\"https://doi.org/10.1038/s41377-020-00385-6\">Jörg et al. 2020</a>). For filled samples no such report was found. The end face must be flat and clean in both cases." },
  ];
  const steps = { now: 0, u: 0, stage: null };
  STEPS.forEach(function (s, i) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = (i + 1) + " " + s.name;
    b.addEventListener("click", () => step(i)); $("step-tabs").append(b);
  });
  function step(i) {
    steps.now = i; steps.u = calm ? STEPS[i].still : 0; steps.shown = -1;
    $("step-what").textContent = STEPS[i].what; $("step-source").innerHTML = STEPS[i].source;
    $("step-tabs").querySelectorAll("button").forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
    if (steps.draw) { steps.stage.setView(STEPS[i].view); steps.enter(); steps.draw(); steps.stage.play(); steps.stage.describe("Step " + (i + 1) + ", " + STEPS[i].name + ". " + STEPS[i].what); if (calm) steps.stage.pause(); }
  }
  step(0);
  near("steps", async function () {
    const s = steps.stage = M.steps = await Stage3D.create("steps-scene", Object.assign({ size: [11, 7.2], target: [0, 0, 3.4], label: "Step 1, " + STEPS[0].name + ". " + STEPS[0].what }, STEPS[0].view));
    M.step = steps;
    if (!s.webgl) return;
    s.substrate({ size: 14, grid: 1 });
    const block = DLWChannels.create(s, { params: { helix: false }, source: "drawn", cell: 0.09, select: "none", labels: false }), d = block.design, B = d.block, T = s.THREE, H = d.params.height;
    const resist = s.resist({ shape: "slab", size: [9.5, 9.5], height: B[1][2] + 1.6 });
    const laser = s.laser({ na: NA, n: 1.52, from: "above", length: 5 });
    const glow = lights(s, d);
    // the liquid resist that is still in the channels
    const wetMat = Stage3D.materials.polymer({ color: new T.Color(Stage3D.look.resist), transparent: true, opacity: 0.8 });
    const wet = d.channels.map(function (q) { const g = new T.CylinderGeometry(q.radius * 0.97, q.radius * 0.97, H, 24); g.rotateX(Math.PI / 2); const m = s.mesh(g, wetMat, { castShadow: false }); m.position.set(q.x, q.y, B[0][2] + H / 2); return m; });
    const film = s.mesh(new T.BoxGeometry(B[1][0] - B[0][0], B[1][1] - B[0][1], 0.22), Stage3D.materials.polymer({ color: new T.Color(DLWChannels.colors.solid), transparent: true, opacity: 0.75 }), { layer: B[1][2] + 0.2 });
    film.position.set(0, 0, B[1][2] + 0.13);
    const cutX = { col: 3 }, tag = s.label([0, 0, 0], "", { leader: [64, -34], minWidth: 420 });
    steps.enter = function () {
      const i = steps.now;
      block.cutAway(i === 0 ? { z: B[0][2] + 0.3 } : i < 4 ? cutX : null).setClear(i === 4 ? 0.7 : 0);
      block.fill("all", i < 2 ? 0 : i === 2 ? 0 : 1).harden("all", i > 3 ? 1 : 0);
      wet.forEach((m) => { m.visible = i === 1 && !(m.position.x > 1 + d.channels[2].x); m.scale.z = 1; });
      film.visible = i === 4; laser.show(i === 0); glow.set(() => 0, 0);
      resist.setOpacity(i < 2 ? 1 : 0).setLevel(resist.height); tag.show(false);
    };
    steps.draw = function () {
      const i = steps.now, u = steps.u;
      if (i === 0) {
        const LAY = 16, n = Math.min(LAY - 1, Math.floor(u * LAY)), v = u >= 1 ? 1 : u * LAY - n, z = B[0][2] + (n + 1) * H / LAY;
        if (steps.shown !== n) { steps.shown = n; block.cutAway({ z: z - (n === LAY - 1 && u >= 1 ? -1 : 0) }); }
        const ROWS = 9, row = Math.min(ROWS - 1, Math.floor(v * ROWS)), w = v * ROWS - row, x = (row % 2 ? 1 - w : w) * (B[1][0] - B[0][0]) + B[0][0], y = B[0][1] + (row + 0.5) / ROWS * (B[1][1] - B[0][1]);
        const dark = d.channels.some((q) => Math.hypot(q.x - x, q.y - y) < q.radius);
        laser.show(u < 1 && !dark).focusAt([x, y, z]);
        s.status(u >= 1 ? "the block is written" : dark ? "at a channel: laser off" : "writing layer " + (n + 1) + " of " + LAY + " (fewer than in the job)", dark || u >= 1 ? "resist" : "laser");
      } else if (i === 1) {
        resist.setLevel(resist.height * (1 - smooth(u / 0.35))).setOpacity(u < 0.35 ? 1 : 0);
        const left = 1 - smooth((u - 0.25) / 0.7);
        wet.forEach((m) => { m.scale.z = Math.max(0.001, left); if (left < 0.01) m.visible = false; else if (m.position.x <= 1 + d.channels[2].x) m.visible = true; });
        s.status(left < 0.01 ? "clean from end to end" : u < 0.35 ? "the resist around the block is washed away" : "resist is left in the middle of the channels", left < 0.01 ? "accent" : "resist");
      } else if (i === 2) {
        const f = Math.sqrt(clamp(u, 0, 1)); block.fill("all", f);
        s.status(f < 1 ? "the liquid is pulled in" : "full", "accent");
      } else if (i === 3) {
        block.harden("all", smooth(u));
        s.status(u < 1 ? "hotplate, up to 150 °C" : "solid: core 1.59, block 1.54", u < 1 ? "laser" : "accent");
      } else {
        const wipe = smooth(u / 0.45), W = B[1][0] - B[0][0];
        film.visible = wipe < 0.995; film.scale.x = Math.max(0.001, 1 - wipe); film.position.x = W / 2 * wipe;
        glow.set((c, z) => (u > 0.5 ? 0.5 : 0), clamp((u - 0.5) / 0.35, 0, 1));
        s.status(u < 0.5 ? "resist is left on the upper face" : u < 0.85 ? "light goes in from below" : "every core guides light", u < 0.5 ? "resist" : "laser");
      }
      s.invalidate();
    };
    steps.enter(); steps.draw();
    if (calm) { step(0); }
    s.onFrame(function (t, dt) {
      if (!dt || steps.u >= 1) return dt ? false : undefined;
      steps.u = Math.min(1, steps.u + dt / (steps.now === 0 ? 9 : 5));
      steps.draw();
    });
  });

  /* ------------------------------------------------------------------ 3. choose the channels */
  const C = 16300e-6;                           // per µm: Jörg et al. 2017, weak set, 810 nm (calculated there)
  const plan = DLWChannels.design({ helix: false }), near4 = plan.channels.map((q) => q.neighbours), N = plan.count;
  const pick = { chosen: [1, 2, 3, 5, 6, 7], stage: null, block: null, light: null };
  M.pick = pick;
  const PRESETS = [["All twelve", plan.channels.map((q) => q.number)], ["One hexagon", [1, 2, 3, 5, 6, 7]], ["A pair", [6, 7]], ["All but 6", plan.channels.map((q) => q.number).filter((n) => n !== 6)], ["None", []]];
  const bars = plan.channels.map(function (q) {
    const li = document.createElement("li"); li.innerHTML = "<i></i><span>" + q.number + "</span><span></span>"; $("out").append(li);
    $("input").add(new Option(q.number, q.number)); return li;
  });
  $("input").value = "2";
  function choice() {
    const from = +$("input").value, z = +$("z").value, share = Flow.spread(near4, pick.chosen, from, C * z);
    pick.share = share;
    $("z-val").textContent = z + " µm";
    bars.forEach(function (li, i) {
      const on = pick.chosen.includes(i + 1), v = share ? share[i] : 0;
      li.classList.toggle("on", on); li.firstChild.style.setProperty("--v", v.toFixed(3)); li.lastChild.textContent = on ? Math.round(v * 100) + " %" : "empty";
    });
    let say;
    if (!pick.chosen.length) say = "No channel is filled, so there is no core. Nothing guides the light.";
    else if (!share) say = "Channel " + from + " is empty. Light that enters there is not guided and gets lost in the block. Fill channel " + from + " or choose another input.";
    else {
      const best = share.map((v, i) => [v, i + 1]).sort((a, b) => b[0] - a[0]).filter((q) => q[0] > 0.1), dead = pick.chosen.filter((n) => share[n - 1] < 1e-9), alone = near4[from - 1].every((n) => !pick.chosen.includes(n));
      say = alone ? "Channel " + from + " has no filled neighbour. All light stays in it." :
        "After " + z + " µm most light is in channel" + (best.length > 1 ? "s " : " ") + best.map((q) => q[1] + " (" + Math.round(q[0] * 100) + " %)").join(", ") + "." + (dead.length && z > 0 ? " No light can reach channel" + (dead.length > 1 ? "s " : " ") + dead.join(", ") + ": no filled neighbour connects " + (dead.length > 1 ? "them" : "it") + " with channel " + from + "." : "");
    }
    $("light-say").textContent = say;
    $("presets").querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String(PRESETS[i][1].join() === pick.chosen.join())));
    if (!pick.block) return;
    pick.block.fill("all", 0); pick.chosen.forEach((n) => pick.block.fill(n, 1)); pick.block.harden(pick.chosen, 1);
    const LEV = 40, table = [];
    if (share) for (let k = 0; k <= LEV; k++) table.push(Flow.spread(near4, pick.chosen, from, C * z * k / LEV));
    pick.light.set((i, u) => (share ? table[Math.round(u * LEV)][i] : 0), share ? 1 : -1);
    pick.stage.describe("A see-through block with twelve numbered channels. Filled: " + (pick.chosen.join(", ") || "none") + ". " + say);
  }
  PRESETS.forEach(function (p) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = p[0];
    b.addEventListener("click", function () { pick.chosen = p[1].slice(); if (p[1].length && !p[1].includes(+$("input").value)) $("input").value = p[1][0]; if (pick.block) pick.block.select(p[1]); choice(); });
    $("presets").append(b);
  });
  $("input").addEventListener("input", choice); $("z").addEventListener("input", choice);
  choice();
  near("choose-box", async function () {
    const s = pick.stage = M.choose = await Stage3D.create("choose-scene", { size: [9.4, 6.6], target: [0, 0, 3.5], azimuth: -28, elevation: 32, label: "A see-through block with twelve numbered channels." });
    if (!s.webgl) return;
    s.substrate({ size: 14, grid: 1 });
    const block = DLWChannels.create(s, { design: plan, source: "drawn", clear: 0.78 });
    pick.light = lights(s, plan);
    block.buttons("choose", "Choose the channels to fill").select(pick.chosen);
    pick.block = block;
    block.on("select", function (l) { pick.chosen = l; choice(); });
    choice();
  });
})();
