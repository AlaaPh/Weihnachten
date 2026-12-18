// The home page: the course overview (cards, filter, "continue"), and the hero animation.
// Loaded by index.html after assets/common.js.

// ------------------------------------------------------------------ the course overview
(function () {
  const wrap = document.getElementById("chapters");
  const seen = DLW.visited();
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  DLW.chapters.forEach((ch) => {
    const section = make("section", "chapter");
    section.id = "chapter-" + ch.number;
    const head = make("div", "chapter-head");
    head.append(make("p", "no", "Chapter " + ch.number), make("h3", "", ch.title), make("p", "", ch.about));
    const mods = make("div", "mods");
    ch.modules.forEach((m) => {
      const a = make("a", "mod");
      a.href = m.url;
      a.dataset.text = (m.label + " " + m.title + " " + m.about + " " + ch.title).toLowerCase();
      const shot = make("div", "shot");
      const img = new Image();
      img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.width = 640; img.height = 320;
      img.onerror = () => img.remove(); // a module without a preview picture keeps the plain stage
      img.src = m.thumb;
      shot.append(img, make("span", "no", m.label));
      if (seen.has(m.folder)) shot.append(make("span", "seen", "opened"));
      a.append(shot, make("b", "", m.title), make("p", "", m.about));
      mods.append(a);
    });
    section.append(head, mods);
    wrap.append(section);
  });
  const none = make("p", "none");
  none.hidden = true;
  wrap.append(none);

  // A spot of light follows the pointer across a card, like the focus across the resist.
  wrap.addEventListener("pointermove", (e) => {
    const shot = e.target.closest(".mod") && e.target.closest(".mod").querySelector(".shot");
    if (!shot) return;
    const box = shot.getBoundingClientRect();
    shot.style.setProperty("--mx", e.clientX - box.left + "px");
    shot.style.setProperty("--my", e.clientY - box.top + "px");
  });
  DLW.reveal(wrap.querySelectorAll(".chapter-head"));
  wrap.querySelectorAll(".mods").forEach((group) => DLW.reveal(group.children, 70));
  DLW.reveal(document.querySelectorAll(".made, .course-head, .sources"));

  // The filter box (task T19): type, and only the modules that match stay.
  const filter = document.getElementById("filter"), count = document.getElementById("count");
  const all = Array.from(wrap.querySelectorAll(".mod"));
  function apply() {
    const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    all.forEach((a) => {
      const hit = words.every((word) => a.dataset.text.includes(word));
      a.hidden = !hit;
      if (hit) shown++;
    });
    wrap.querySelectorAll(".chapter").forEach((s) => { s.hidden = !s.querySelector(".mod:not([hidden])"); });
    none.hidden = shown > 0;
    none.textContent = shown ? "" : "No module matches “" + filter.value.trim() + "”. Try “voxel”, “resist” or “dose”.";
    count.textContent = words.length ? shown + " of " + all.length + " modules" : "";
  }
  filter.addEventListener("input", apply);
  filter.addEventListener("keydown", (e) => { if (e.key === "Escape") { filter.value = ""; apply(); } });

  // Come back later and carry on where you were.
  const last = DLW.last();
  if (last) {
    const resume = document.getElementById("resume");
    resume.href = last.url;
    resume.textContent = "Continue: " + last.label + " · " + last.title;
    document.getElementById("progress").textContent = "You opened " + seen.size + " of " + DLW.modules.length + " modules.";
  }
})();

// ------------------------------------------------------------------ the hero animation
// What it shows, and why it is drawn this way:
//   * A cut-out of a real sample, about 10 µm across: a glass cover slip (far thicker than the
//     picture, so it fades out downwards) carrying a film of liquid photoresist.
//   * The laser comes from BELOW, through immersion oil and the glass, as in a microscope with an
//     oil-immersion objective. With a numerical aperture of 1.4 in glass (n = 1.52) the light
//     arrives in a cone of asin(1.4 / 1.52) = 67 degrees to each side: very wide. The objective
//     itself is about 0.2 mm away, thousands of times the height of this picture.
//   * The focus writes a woodpile, the classic photonic crystal: rods 1 µm apart, four layers to
//     one period c = sqrt(2) a. Every rod is one pass of the focus, so its cross-section is one
//     voxel: about 0.26 µm wide and 0.62 µm tall, taller than wide, and the layers grow into
//     each other. Writing starts at the glass and goes upwards.
//   * Then development: the unexposed resist dissolves, and the polymer stands on the glass.
// Lengths are in micrometres; the scale bar is drawn to the same scale as everything else.
(function () {
  const canvas = document.getElementById("hero"), anchor = document.querySelector(".hero-stage");
  if (!canvas || !anchor) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const A = 1.0, RODS = 5, LAYERS = 8, DZ = (A * Math.SQRT2) / 4, HALF = 2.3, PIECES = 6;
  const VOX_W = 0.26, VOX_H = 0.62, Z0 = 0.31;
  const R = 5.2, FILM = 4.2;
  const CONE = Math.asin(1.4 / 1.52);
  const SIN = 0.39, COS = 0.921;                       // the picture looks down from 23 degrees
  const rods = [];
  for (let k = 0; k < LAYERS; k++) {
    const n = k % 4 >= 2 ? RODS - 1 : RODS, z = Z0 + k * DZ;   // every second pair of layers sits in the gaps
    for (let j = 0; j < n; j++) {
      const c = (j - (n - 1) / 2) * A, dir = j % 2 ? -1 : 1;  // back and forth, like the real scan
      rods.push(k % 2 === 0
        ? { a: [-HALF * dir, c, z], b: [HALF * dir, c, z], layer: k }
        : { a: [c, -HALF * dir, z], b: [c, HALF * dir, z], layer: k });
    }
  }
  const SLOT = 0.36, ON = 0.82, T_IN = 1.0, T_WRITE = rods.length * SLOT, T_REST = 1.0, T_DEV = 3.4, T_HOLD = 7, T_OUT = 1.0;
  const T_DEV0 = T_IN + T_WRITE + T_REST, T_HOLD0 = T_DEV0 + T_DEV, TOTAL = T_HOLD0 + T_HOLD + T_OUT;
  const LATENT = [176, 150, 92], HOT = [255, 238, 242], LOW = [112, 120, 232], HIGH = [242, 245, 255];

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = (u) => u * u * (3 - 2 * u);
  const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  const rgb = (c, a) => "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (a === undefined ? 1 : a) + ")";
  const red = (a) => "rgba(255,46,95," + a + ")";
  const buf = document.createElement("canvas"), bctx = buf.getContext("2d");

  // Drag the sample to turn it. (Up and down still scrolls the page on a touch screen.)
  let turned = 0, dragging = null;
  anchor.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    dragging = e.clientX;
    anchor.setPointerCapture(e.pointerId);
    anchor.classList.add("turning");
  });
  anchor.addEventListener("pointermove", (e) => {
    if (dragging === null) return;
    turned += (e.clientX - dragging) * 0.012;
    dragging = e.clientX;
  });
  const release = () => { dragging = null; anchor.classList.remove("turning"); };
  anchor.addEventListener("pointerup", release);
  anchor.addEventListener("pointercancel", release);

  let spin = 0, lastTime = 0;
  Anim.loop(canvas, (ctx, time, w, h) => {
    // where the sample sits: the place the page layout keeps free for it
    const hero = canvas.getBoundingClientRect(), box = anchor.getBoundingClientRect();
    const ax = box.left - hero.left, ay = box.top - hero.top, aw = box.width, ah = box.height;
    const s = Math.min((aw - 20) / (2 * R), (ah - 44) / (FILM * COS + 2 * R * SIN + 1.7));
    if (!(s > 0)) return;                                     // no room yet (the layout is still settling): no frame
    const cx = ax + aw / 2, baseY = ay + 16 + (FILM * COS + R * SIN) * s;
    if (dragging === null && !still) spin += (time - lastTime) * 0.1;   // it turns slowly by itself
    lastTime = time;
    const turn = 0.62 + spin + turned, ca = Math.cos(turn), sa = Math.sin(turn);
    const project = (p) => {
      const xr = p[0] * ca - p[1] * sa, yr = p[0] * sa + p[1] * ca;
      return [cx + xr * s, baseY + yr * s * SIN - p[2] * s * COS, yr * COS + p[2] * SIN];
    };
    const along = (r, u) => [r.a[0] + (r.b[0] - r.a[0]) * u, r.a[1] + (r.b[1] - r.a[1]) * u, r.a[2]];

    const t = (time + (still ? T_HOLD0 + 1 : 0)) % TOTAL;
    const tw = t - T_IN;                                      // seconds since writing began
    const written = clamp(tw / SLOT, 0, rods.length);         // rods written so far, with a fraction
    const dev = smooth(clamp((t - T_DEV0) / T_DEV, 0, 1));     // 0: all liquid, 1: rinsed away
    const level = FILM * (1 - dev);                           // how high the liquid still stands
    const liquid = clamp(t / T_IN, 0, 1) * (1 - smooth(clamp((dev - 0.85) / 0.15, 0, 1)));
    const solid = t > TOTAL - T_OUT ? (TOTAL - t) / T_OUT : 1;

    // ---- the glass: its top face, and a slab that fades out downwards (it is far thicker)
    const rx = R * s, ry = rx * SIN, slab = 1.5 * s;
    let g = ctx.createLinearGradient(0, baseY, 0, baseY + ry + slab);
    g.addColorStop(0, "rgba(135,146,240,.20)");
    g.addColorStop(1, "rgba(135,146,240,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + slab, rx, ry, 0, 0, Math.PI);
    ctx.ellipse(cx, baseY, rx, ry, 0, Math.PI, 0, true);
    ctx.fill();
    g = ctx.createLinearGradient(cx - rx, baseY - ry, cx + rx, baseY + ry);
    g.addColorStop(0, "rgba(150,160,255,.16)");
    g.addColorStop(1, "rgba(150,160,255,.05)");
    ctx.beginPath();
    ctx.ellipse(cx, baseY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "rgba(170,180,255,.08)";                // a grid of 1 µm squares on the glass
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let q = -5; q <= 5; q++) {
      const c = Math.sqrt(R * R - q * q);
      let a = project([q, -c, 0]), b = project([q, c, 0]);
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      a = project([-c, q, 0]); b = project([c, q, 0]);
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "rgba(175,184,255,.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, baseY, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // ---- the film of liquid resist: a cylinder cut out of it, drawn behind and in front
    const topY = baseY - level * s * COS;
    const film = (share, edges) => {
      if (liquid <= 0) return;
      ctx.beginPath();
      ctx.ellipse(cx, topY, rx, ry, 0, Math.PI, Math.PI * 2);
      ctx.ellipse(cx, baseY, rx, ry, 0, 0, Math.PI);
      ctx.closePath();
      const f = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
      f.addColorStop(0, "rgba(242,201,76," + 0.13 * share * liquid + ")");
      f.addColorStop(0.2, "rgba(255,226,140," + 0.2 * share * liquid + ")");
      f.addColorStop(0.45, "rgba(242,201,76," + 0.08 * share * liquid + ")");
      f.addColorStop(1, "rgba(242,201,76," + 0.14 * share * liquid + ")");
      ctx.fillStyle = f;
      ctx.fill();
      if (!edges) return;
      ctx.strokeStyle = "rgba(246,214,112," + 0.32 * liquid + ")";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();                                        // the surface of the liquid
      ctx.ellipse(cx, topY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,226,140," + 0.09 * liquid + ")";
      ctx.fill();
      ctx.strokeStyle = "rgba(246,214,112," + 0.55 * liquid + ")";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };
    film(0.6, false);

    // ---- the structure, in pieces, the far ones first; every rod is as tall as a voxel
    const pieces = [], done = Math.floor(written);
    for (let i = 0; i < rods.length && i <= done; i++) {
      const r = rods[i], frac = i < done ? 1 : Math.min(1, (written - i) / ON);
      for (let q = 0; q < PIECES && q / PIECES < frac; q++) {
        const u0 = q / PIECES, u1 = Math.min((q + 1) / PIECES, frac), mid = along(r, (u0 + u1) / 2);
        pieces.push({ a: project(along(r, u0)), b: project(along(r, u1)), depth: project(mid)[2], z: mid[2],
          age: tw - (i + ((u0 + u1) / 2) * ON) * SLOT });
      }
    }
    pieces.sort((p, q) => p.depth - q.depth);
    if (buf.width !== canvas.width || buf.height !== canvas.height) { buf.width = canvas.width; buf.height = canvas.height; }
    bctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    bctx.clearRect(0, 0, w, h);
    bctx.lineCap = "round";
    const wide = VOX_W * s, rise = ((VOX_H - VOX_W) / 2) * s * COS, top = Z0 + (LAYERS - 1) * DZ;
    pieces.forEach((p) => {
      const free = clamp((p.z - level) / 0.3 + 0.5, 0, 1);                 // out of the liquid already?
      const inResist = mix(LATENT, HOT, clamp(1 - p.age / 0.7, 0, 1));    // the spot just exposed
      const inAir = mix(LOW, HIGH, clamp((p.z - Z0) / (top - Z0), 0, 1));
      const light = 0.76 + 0.24 * clamp((p.depth + 4) / 8, 0, 1);
      const base = mix(inResist, inAir, free).map((v) => v * light);
      [[rise, 0.7], [0, 0.86], [-rise, 1]].forEach((part) => {           // bottom, middle, top of the voxel
        bctx.strokeStyle = rgb(base.map((v) => v * part[1]));
        bctx.lineWidth = wide;
        bctx.beginPath(); bctx.moveTo(p.a[0], p.a[1] + part[0]); bctx.lineTo(p.b[0], p.b[1] + part[0]); bctx.stroke();
      });
      bctx.strokeStyle = rgb(mix(base, [255, 255, 255], 0.5));
      bctx.lineWidth = wide * 0.3;
      bctx.beginPath(); bctx.moveTo(p.a[0], p.a[1] - rise - wide * 0.2); bctx.lineTo(p.b[0], p.b[1] - rise - wide * 0.2); bctx.stroke();
    });
    ctx.globalAlpha = solid;
    ctx.drawImage(buf, 0, 0, w, h);
    ctx.globalAlpha = 1;
    film(0.45, true);

    // ---- the laser: a wide cone from below, and the focus, which has the shape of the voxel
    let focus = null, beam = 0, layer = 0;
    if (tw >= 0 && written < rods.length) {
      const i = Math.floor(written), local = written - i, r = rods[i], next = rods[i + 1];
      layer = r.layer;
      if (local <= ON) { focus = along(r, local / ON); beam = 1; }
      else if (next) {                                     // the hop to the next rod: the AOM dims the light
        const u = smooth((local - ON) / (1 - ON));
        focus = [r.b[0] + (next.a[0] - r.b[0]) * u, r.b[1] + (next.a[1] - r.b[1]) * u, r.b[2] + (next.a[2] - r.b[2]) * u];
        beam = 0.12;
      }
    }
    if (focus) {
      const f = project(focus), slope = Math.tan(CONE) / COS, down = h - f[1] + 20, far = Math.hypot(w, h) * 0.7;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      g = ctx.createRadialGradient(f[0], f[1], 0, f[0], f[1], far);
      g.addColorStop(0, red(0.5 * beam));
      g.addColorStop(0.06, red(0.3 * beam));
      g.addColorStop(0.25, red(0.13 * beam));
      g.addColorStop(0.6, red(0.05 * beam));
      g.addColorStop(1, red(0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(f[0], f[1]); ctx.lineTo(f[0] - slope * down, f[1] + down); ctx.lineTo(f[0] + slope * down, f[1] + down);
      ctx.fill();
      const up = 2.6 * s;                                  // past the focus the light spreads out again
      g = ctx.createRadialGradient(f[0], f[1], 0, f[0], f[1], up * 2.4);
      g.addColorStop(0, red(0.28 * beam));
      g.addColorStop(1, red(0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(f[0], f[1]); ctx.lineTo(f[0] - slope * up, f[1] - up); ctx.lineTo(f[0] + slope * up, f[1] - up);
      ctx.fill();
      g = ctx.createLinearGradient(0, f[1], 0, f[1] + down);  // the outermost rays of the cone
      g.addColorStop(0, "rgba(255,150,175," + 0.5 * beam + ")");
      g.addColorStop(0.5, "rgba(255,150,175," + 0.12 * beam + ")");
      g.addColorStop(1, "rgba(255,150,175,0)");
      ctx.strokeStyle = g;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(f[0] - slope * down, f[1] + down); ctx.lineTo(f[0], f[1]); ctx.lineTo(f[0] + slope * down, f[1] + down);
      ctx.stroke();
      ctx.translate(f[0], f[1]);
      ctx.scale(1, (VOX_H / VOX_W) * COS);                  // the focus is longer along the beam
      const glow = 1.5 * VOX_W * s;
      g = ctx.createRadialGradient(0, 0, 0, 0, 0, glow);
      g.addColorStop(0, "rgba(255,255,255," + beam + ")");
      g.addColorStop(0.3, "rgba(255,170,190," + 0.85 * beam + ")");
      g.addColorStop(0.6, red(0.35 * beam));
      g.addColorStop(1, red(0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, glow, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // ---- what is what, what is happening, and the scale
    const mono = (size) => "500 " + size + "px 'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace";
    ctx.textBaseline = "middle";
    if (aw >= 430) {
      ctx.font = mono(11.5);
      ctx.fillStyle = "rgba(190,197,235,.72)";
      ctx.textAlign = "left";
      if (liquid > 0.5) ctx.fillText("liquid photoresist", cx - rx + 4, topY - ry - 10);
      ctx.fillText("glass cover slip", cx - rx + 4, baseY + ry + 18);
      ctx.textAlign = "right";
      if (focus && beam === 1) ctx.fillText("laser light from the objective below: NA 1.4, a cone of ±67°", ax + aw - 2, baseY + ry + 42);
    }
    let status = "a film of liquid resist on glass", dot = "#f2c94c";
    if (focus) { status = "writing · layer " + (layer + 1) + " of " + LAYERS; dot = "#ff2e5f"; }
    else if (t >= T_HOLD0) { status = "developed · a woodpile, rods 1 µm apart"; dot = "#8f97ff"; }
    else if (t >= T_DEV0) { status = "developing · the unexposed resist dissolves"; }
    else if (tw >= 0) { status = "written · still hidden in the liquid"; }
    ctx.font = mono(12.5);
    ctx.textAlign = "left";
    ctx.fillStyle = dot;
    ctx.beginPath(); ctx.arc(ax + 6, ay + ah - 14, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(210,215,245,.92)";
    ctx.fillText(status, ax + 18, ay + ah - 13);
    const bar = 2 * s, bx = ax + aw - 2, by = ay + ah - 14;
    ctx.strokeStyle = "rgba(210,215,245,.8)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bx - bar, by - 4); ctx.lineTo(bx - bar, by + 4); ctx.moveTo(bx - bar, by); ctx.lineTo(bx, by);
    ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 4);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText("2 µm", bx, by - 15);
  }, { maxRatio: 1.5 });
})();
