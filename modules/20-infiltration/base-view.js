/* Module 20: how the infiltration base and its two liquids are drawn. Shape, channels and the way of the
 * liquid come from DLWBase (assets/lab/BASE.md); here are only looks. Used by base-scene.js, base-story.js
 * and base-puzzle.js.
 *   BaseView.solids(stage, design)      printed parts, each can be shown up to a height (as it is written)
 *   BaseView.pool(stage, flood, side)   one liquid in tunnel and room: it wets the walls and has a front
 *   BaseView.film(stage, creep)         a liquid that creeps along the foot of the walls outside
 *   BaseView.columns(stage, design)     the liquid in the channels
 *   BaseView.drop(stage, colour)        a drop on a glass tip
 *   BaseView.plan(canvas, design, flood, state)   the room under the block from above, on a 2D canvas
 * The shape of the liquid surface is drawn by rule, not calculated: high at a wall, lower in the middle,
 * thin at the front. */
(function () {
  "use strict";
  const COLORS = { A: "#2f7dff", B: "#ff9b2f", mixed: "#a274c4", part: "#dcd8d2", empty: "#05070e" };
  const NAMES = { A: "resist A", B: "resist B", mixed: "a mixture", closed: "nothing: the wall stands under it", dry: "nothing" };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

  /* ---------------------------------------------------------------- printed parts */
  function printed(T, o) {
    const m = Stage3D.materials.polymer(Object.assign({ color: new T.Color(COLORS.part), roughness: 0.5, side: T.DoubleSide }, o));
    m.shadowSide = T.FrontSide;
    m.onBeforeCompile = function (shader) {
      // an opaque, slightly milky part; the inside of a part that is cut by the writing plane is a flat face
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", [
        "float bvRim = 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) );",
        "outgoingLight += diffuseColor.rgb * ( vec3( 0.035, 0.035, 0.05 ) + vec3( 0.16, 0.17, 0.22 ) * bvRim * bvRim * bvRim );",
        "if ( ! gl_FrontFacing ) outgoingLight = vec3( 0.80, 0.42, 0.24 );",
        "#include <opaque_fragment>"].join("\n"));
    };
    m.customProgramCacheKey = () => "bv-part";
    return m;
  }
  function solids(stage, design, o) {
    o = o || {};
    const T = stage.THREE, list = design.parts.map(function (p) {
      const clear = p.kind === "block" && !design.options.cut;
      const plane = new T.Plane(new T.Vector3(0, 0, -1), 1e4);
      const m = clear ? Stage3D.materials.glass({ color: new T.Color("#dfe4ff"), opacity: 0.045, side: T.FrontSide }) : printed(T);
      m.clippingPlanes = [plane]; m.clipShadows = true;
      const mesh = stage.mesh(DLWBase.geometry(T, p.mesh), m, clear ? { castShadow: false, receiveShadow: false, layer: 100 } : {});
      if (clear) mesh.renderOrder = 6;
      let top = 0; p.mesh.points.forEach((q) => { top = Math.max(top, q[2]); });
      return { id: p.id, kind: p.kind, name: p.name, order: p.order, mesh: mesh, top: top, bottom: p.kind === "block" ? design.block.z0 : 0,
        upTo: function (u) { mesh.visible = u > 0; plane.constant = u >= 1 ? 1e4 : this.bottom + u * (top - this.bottom); } };
    });
    stage.renderer.localClippingEnabled = true;
    return { list: list, dispose: () => list.forEach((p) => stage.remove(p.mesh)) };
  }

  /* ---------------------------------------------------------------- distance to the nearest wall, on a grid */
  function toWall(solid, nx, ny, cell) {
    const d = new Float32Array(nx * ny), D = Math.SQRT2;
    for (let i = 0; i < d.length; i++) d[i] = solid[i] ? 0 : 1e4;
    const get = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? 1e4 : d[i + nx * j]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = i + nx * j; if (d[c]) d[c] = Math.min(d[c], get(i - 1, j) + 1, get(i, j - 1) + 1, get(i - 1, j - 1) + D, get(i + 1, j - 1) + D); }
    for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const c = i + nx * j; if (d[c]) d[c] = Math.min(d[c], get(i + 1, j) + 1, get(i, j + 1) + 1, get(i + 1, j + 1) + D, get(i - 1, j + 1) + D); }
    for (let i = 0; i < d.length; i++) d[i] *= cell;
    return d;
  }
  // bilinear, only from finite cells
  function sampler(field, g) {
    return function (x, y) {
      const u = (x - g.x0) / g.cell - 0.5, v = (y - g.y0) / g.cell - 0.5, i = Math.floor(u), j = Math.floor(v); let s = 0, w = 0;
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
        const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= g.nx || q >= g.ny) continue;
        const f = field[p + g.nx * q], k = Math.abs(1 - a - (u - i)) * Math.abs(1 - b - (v - j)) + 1e-6;
        if (f < 1e6) { s += f * k; w += k; }
      }
      return w ? s / w : 1e6;
    };
  }

  /* ---------------------------------------------------------------- the liquid surface */
  function wetMaterial(T, color, u, kind) {
    const m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: 0.1, metalness: 0, side: T.DoubleSide, envMapIntensity: 1.5 });
    m.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, u);
      // height of the surface at a place: w = distance to a wall, s = how far behind the front, r = distance to the middle
      const head = [
        "attribute float way; attribute float wall; attribute float other; attribute float up; attribute vec2 gWay; attribute vec2 gWall;",
        "uniform float uReach; uniform float uFull; uniform float uCut; uniform float uMouth; varying float vS; varying float vOther;",
        "float bvLid( vec2 p ) { return smoothstep( 53.0, 49.0, length( p ) ) * mix( 1.0, smoothstep( 3.5, 0.0, p.x ), uCut ); }",
        "float bvS( float wy, float w ) { return uReach - wy + " + (kind === "film" ? "0.0" : "7.0 * exp( - w / 2.6 )") + "; }",
        "float bvH( vec2 p, float wy, float w ) {",
        "  float s = bvS( wy, w ), q = clamp( s / " + (kind === "film" ? "16.0" : "20.0") + ", 0.0, 1.0 ); q = q * ( 2.0 - q );",
        kind === "film" ? "  return max( 0.0, uFull * q * ( 1.15 * exp( - w / 3.2 ) - 0.13 ) );"
          : "  float open = uFull - 3.6 + 5.4 * exp( - w / 2.4 ); q *= mix( 1.0, smoothstep( -7.0, 9.0, wy ), uMouth );\n  return max( 0.0, mix( open, uFull, bvLid( p ) ) * q );",
        "}"].join("\n");
      shader.vertexShader = head + "\n" + shader.vertexShader
        .replace("#include <beginnormal_vertex>", [
          "vec2 bvP = position.xy; float bvE = 0.35, bvZ = bvH( bvP, way, wall );",
          "vec2 bvG = vec2( bvH( bvP + vec2( bvE, 0.0 ), way + bvE * gWay.x, max( 0.0, wall + bvE * gWall.x ) ) - bvZ, bvH( bvP + vec2( 0.0, bvE ), way + bvE * gWay.y, max( 0.0, wall + bvE * gWall.y ) ) - bvZ ) / bvE;",
          "vec3 objectNormal = up > 0.5 ? normalize( vec3( - clamp( bvG, -3.0, 3.0 ), 1.0 ) ) : vec3( normal );",
          "vS = bvS( way, wall ); vOther = other;"].join("\n"))
        .replace("#include <begin_vertex>", "vec3 transformed = vec3( position.xy, up > 0.5 ? bvZ : position.z );");
      shader.fragmentShader = "uniform float uMix; uniform vec3 uMixed; varying float vS; varying float vOther;\n" + shader.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\nif ( vS < 0.0 ) discard;\ndiffuseColor.rgb = mix( diffuseColor.rgb, uMixed, smoothstep( 40.0, 0.0, vOther - uMix ) );")
        .replace("#include <opaque_fragment>", [
          "float bvN = saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), bvF = pow( 1.0 - bvN, 3.0 );",
          "vec3 bvDeep = pow( diffuseColor.rgb, vec3( 1.25 ) );",
          "outgoingLight = bvDeep * ( 0.30 + 0.45 * bvN ) + totalDiffuse * 0.42 + min( totalSpecular * 1.5, vec3( 1.3 ) ) + diffuseColor.rgb * bvF * 0.5;",
          "#include <opaque_fragment>"].join("\n"));
    };
    m.customProgramCacheKey = () => "bv-wet-" + kind;
    return m;
  }
  function wetMesh(stage, mesh, color, g, solid, distOwn, distOther, kind, full, cut, mouth) {
    const T = stage.THREE, n = mesh.points.length, wallF = toWall(solid, g.nx, g.ny, g.cell), W = sampler(wallF, g), S = sampler(distOwn, g), O = distOther ? sampler(distOther, g) : null;
    const pos = new Float32Array(n * 3), way = new Float32Array(n), wall = new Float32Array(n), other = new Float32Array(n), up = new Float32Array(n), gw = new Float32Array(n * 2), gd = new Float32Array(n * 2), nor = new Float32Array(n * 3);
    mesh.points.forEach(function (p, i) {
      pos.set(p, i * 3); up[i] = p[2] > 0.01 ? 1 : 0; nor[i * 3 + 2] = 1;
      way[i] = mesh.dist[i] < 1e6 ? mesh.dist[i] : 1e6; wall[i] = Math.max(0, W(p[0], p[1]) - g.cell * 0.5); other[i] = O ? O(p[0], p[1]) : 1e6;
      if (!up[i]) return;
      const e = 1.5, slope = (f, a, b, c, d) => { const u = f(a, b), v = f(c, d); return u > 1e5 || v > 1e5 ? 0 : clamp((v - u) / (2 * e), -1, 1); };
      gd[i * 2] = slope(S, p[0] - e, p[1], p[0] + e, p[1]); gd[i * 2 + 1] = slope(S, p[0], p[1] - e, p[0], p[1] + e);
      gw[i * 2] = slope(W, p[0] - e, p[1], p[0] + e, p[1]); gw[i * 2 + 1] = slope(W, p[0], p[1] - e, p[0], p[1] + e);
    });
    const geo = new T.BufferGeometry(), idx = new Uint32Array(mesh.faces.length * 3), set = (k, a, s) => geo.setAttribute(k, new T.BufferAttribute(a, s));
    mesh.faces.forEach((f, i) => idx.set(f, i * 3));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    set("position", pos, 3); set("normal", nor, 3); set("way", way, 1); set("wall", wall, 1); set("other", other, 1); set("up", up, 1); set("gWall", gw, 2); set("gWay", gd, 2);
    const u = { uReach: { value: -1e3 }, uFull: { value: full }, uCut: { value: cut ? 1 : 0 }, uMouth: { value: mouth ? 1 : 0 }, uMix: { value: -1e3 }, uMixed: { value: new T.Color(COLORS.mixed) } };
    const m = stage.mesh(geo, wetMaterial(T, color, u, kind), { castShadow: false });
    m.frustumCulled = false;
    return { mesh: m, reach: function (r, mix) { u.uReach.value = r; u.uMix.value = mix === undefined ? -1e3 : mix; m.visible = r > -8; }, dispose: () => stage.remove(m) };
  }
  function pool(stage, design, flood, side) {
    return wetMesh(stage, DLWBase.liquid(flood, side, null), COLORS[side], flood.grid, flood.solid, flood.dist[side], flood.dist[side === "A" ? "B" : "A"], "pool", flood.top, design.options.cut, design.about.kind !== "crossed");
  }
  // the creeping liquid: the cells of creep() as a sheet
  function film(stage, creep, side) {
    const g = creep.grid, D = creep.dist, points = [], faces = [], dist = [], known = new Map();
    const pt = (i, j, z) => { const k = (i + (g.nx + 1) * j) * 2 + z; if (known.has(k)) return known.get(k);
      let s = 0, w = 0; for (let b = -1; b < 1; b++) for (let a = -1; a < 1; a++) { const q = i + a, r = j + b; if (q < 0 || r < 0 || q >= g.nx || r >= g.ny) continue; const v = D[q + g.nx * r]; if (v < Infinity) { s += v; w++; } }
      points.push([g.x0 + i * g.cell, g.y0 + j * g.cell, z]); dist.push(s / w); known.set(k, points.length - 1); return points.length - 1; };
    const solid = new Uint8Array(D.length);
    for (let i = 0; i < D.length; i++) if (creep.height[i] > 4) solid[i] = 1;
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
      if (!(D[i + g.nx * j] < Infinity)) continue;
      const a = pt(i, j, 1), b = pt(i + 1, j, 1), c = pt(i + 1, j + 1, 1), d = pt(i, j + 1, 1); faces.push([a, b, c], [a, c, d]);
    }
    return wetMesh(stage, { points: points, faces: faces, dist: dist }, COLORS[side || "A"], g, solid, D, null, "film", 11, false);
  }

  /* ---------------------------------------------------------------- the liquid in the channels */
  function columns(stage, design) {
    const T = stage.THREE, cut = design.options.cut, z0 = design.block.z0, H = design.block.z1 - z0;
    // unit radius and unit height; the half one stands in a channel that is cut open, with a hollow face
    const prism = function (poly) {
      const n = poly.length, points = poly.map((p) => [p[0], p[1], 0]).concat(poly.map((p) => [p[0], p[1], 1])), faces = [];
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([i, j, j + n], [i, j + n, i + n]); }
      for (let i = 1; i < n - 1; i++) faces.push([0, i + 1, i], [n, n + i, n + i + 1]);
      return DLWBase.geometry(T, { points: points, faces: faces }, 40);
    };
    const full = [], half = [];
    for (let i = 0; i < 20; i++) full.push([Math.cos(i * Math.PI / 10), Math.sin(i * Math.PI / 10)]);
    for (let i = 0; i <= 12; i++) half.push([-Math.sin(i * Math.PI / 12), Math.cos(i * Math.PI / 12)]);
    for (let i = 1; i < 6; i++) half.push([-0.28 * Math.sin(i * Math.PI / 6), -1 + i / 3]);
    const list = design.channels.map((c, i) => ({ c: c, i: i, cut: cut && Math.abs(c.x) < 0.01 })).filter((q) => !cut || q.c.x < 0.01);
    const make = function (some, geo) {
      const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, side: T.DoubleSide, envMapIntensity: 1.3 });
      m.onBeforeCompile = function (s) { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight = outgoingLight * 0.62 + diffuseColor.rgb * 0.42;\n#include <opaque_fragment>"); };
      m.customProgramCacheKey = () => "bv-col";
      const mesh = new T.InstancedMesh(geo, m, Math.max(1, some.length));
      mesh.frustumCulled = false; mesh.count = some.length; mesh.renderOrder = 2; stage.scene.add(mesh);
      some.forEach((q, k) => mesh.setColorAt(k, new T.Color(1, 1, 1)));
      return { mesh: mesh, some: some };
    };
    const sets = [make(list.filter((q) => !q.cut), prism(full)), make(list.filter((q) => q.cut), prism(half))], M = new T.Matrix4(), C = new T.Color(), X = new T.Color(COLORS.mixed);
    return {
      // look(channel index) -> { side, level 0..1, mix 0..1 } or null
      set: function (look) {
        sets.forEach(function (s) {
          s.some.forEach(function (q, k) {
            const v = look(q.i), h = v ? Math.max(1e-4, v.level * H) : 1e-4, r = v && v.level > 0 ? q.c.radius * (q.cut ? 0.99 : 0.985) : 1e-5;
            M.makeScale(r, r, h + 0.6); M.setPosition(q.c.x + (q.cut ? -0.02 : 0), q.c.y, z0 - 0.6); s.mesh.setMatrixAt(k, M);
            if (v) s.mesh.setColorAt(k, C.set(COLORS[v.side]).lerp(X, v.mix || 0));
          });
          s.mesh.instanceMatrix.needsUpdate = true; if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true;
        });
        stage.invalidate();
      },
      dispose: () => sets.forEach((s) => { stage.scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.mesh.dispose(); }),
    };
  }

  /* ---------------------------------------------------------------- the drop, on a glass tip */
  function drop(stage, color, o) {
    o = Object.assign({ tip: true, lean: [0, 1] }, o || {});
    const T = stage.THREE, g = new T.SphereGeometry(1, 48, 32), plane = new T.Plane(new T.Vector3(0, 0, 1), 0);
    const m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: 0.07, envMapIntensity: 1.7, transparent: true, opacity: 0.93, clippingPlanes: [plane] });
    m.onBeforeCompile = function (s) { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", [
      "float bvN = saturate( dot( normal, normalize( vViewPosition ) ) ), bvF = pow( 1.0 - bvN, 2.5 );",
      "outgoingLight = pow( diffuseColor.rgb, vec3( 1.3 ) ) * ( 0.26 + 0.35 * bvN ) + totalDiffuse * 0.3 + min( totalSpecular * 1.6, vec3( 1.4 ) ) + diffuseColor.rgb * bvF * 0.75;",
      "#include <opaque_fragment>"].join("\n")); };
    m.customProgramCacheKey = () => "bv-drop";
    const ball = stage.mesh(g, m, { castShadow: true }); ball.renderOrder = 4;
    let tip = null;
    if (o.tip) {
      const p = [[0, 0], [15, 0], [16, 4], [21, 60], [30, 150], [44, 300], [58, 460]].map((q) => new T.Vector2(q[0], q[1])), lathe = new T.LatheGeometry(p, 40);
      lathe.rotateX(Math.PI / 2); lathe.rotateX(-0.62);     // stands up along z, then leans away from the block (+y)
      if (o.lean[1] < 0) lathe.rotateZ(Math.PI);
      tip = stage.mesh(lathe, Stage3D.materials.glass({ opacity: 0.17, side: T.FrontSide }), { castShadow: false, layer: 200 }); tip.renderOrder = 5;
    }
    return { ball: ball, tip: tip,
      set: function (at, r, squash, tipAt) {
        ball.visible = r > 0; if (r > 0) { ball.position.set(at[0], at[1], at[2]); ball.scale.set(r, r, r * (squash || 1)); }
        if (tip) { tip.visible = !!tipAt; if (tipAt) tip.position.set(tipAt[0], tipAt[1], tipAt[2]); }
      },
      dispose: () => { stage.remove(ball); if (tip) stage.remove(tip); } };
  }

  /* ---------------------------------------------------------------- from above, on a 2D canvas */
  function blur(solid, nx, ny) { const o = new Float32Array(nx * ny); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { let s = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) s += solid[i + a + nx * (j + b)] * (2 - Math.abs(a)) * (2 - Math.abs(b)); o[i + nx * j] = s / 16; } return o; }
  function between(f, g, X, Y) { const u = (X - g.x0) / g.cell - 0.5, v = (Y - g.y0) / g.cell - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; if (i < 0 || j < 0 || i >= g.nx - 1 || j >= g.ny - 1) return 0; const c = i + g.nx * j; return (f[c] * (1 - a) + f[c + 1] * a) * (1 - b) + (f[c + g.nx] * (1 - a) + f[c + g.nx + 1] * a) * b; }
  // for a wall cell: a free cell beside it, so that no dark seam shows between wall and liquid
  function nearest(flood) { const g = flood.grid, o = new Int32Array(g.nx * g.ny).fill(-1); for (let j = 2; j < g.ny - 2; j++) for (let i = 2; i < g.nx - 2; i++) { const c = i + g.nx * j; if (!flood.solid[c]) continue; let best = 9; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) { const q = c + a + g.nx * b; if (!flood.solid[q] && a * a + b * b < best) { best = a * a + b * b; o[c] = q; } } } return o; }

  /* o: half [x, y] the region in µm; turn: tunnels lie left to right; reach { A, B }, mix, look(i) as for columns */
  function plan(canvas, design, flood, o) {
    const half = o.half || [58, 58], turn = !!o.turn, css = canvas.clientWidth; if (!css) return;
    const across = turn ? half[1] : half[0], tall = turn ? half[0] : half[1], dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(css * dpr), h = Math.round(w * tall / across), k = w / (2 * across), g = flood.grid;
    let c = canvas._plan;
    if (!c || c.flood !== flood || c.w !== w || c.turn !== turn || c.half !== half.join()) {
      canvas.width = w; canvas.height = h;
      const at = new Int32Array(w * h), rock = new Float32Array(w * h), soft = blur(flood.solid, g.nx, g.ny), R = design.block.radius;
      const shade = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / k - across, v = tall - (y + 0.5) / k, X = turn ? v : u, Y = turn ? -u : v;
        const i = Math.floor((X - g.x0) / g.cell), j = Math.floor((Y - g.y0) / g.cell), q = y * w + x;
        at[q] = i < 0 || j < 0 || i >= g.nx || j >= g.ny ? -1 : i + g.nx * j; shade[q] = X * X + Y * Y < R * R ? 1 : 0;
        if (at[q] >= 0) { const v2 = between(soft, g, X, Y); rock[q] = smooth((v2 - 0.5) * k * g.cell * 1.6 + 0.5); }
      }
      c = canvas._plan = { flood: flood, w: w, turn: turn, half: half.join(), at: at, shade: shade, rock: rock, near: nearest(flood), img: canvas.getContext("2d").createImageData(w, h), wall: toWall(flood.solid, g.nx, g.ny, g.cell) };
    }
    const ctx = canvas.getContext("2d"), px = c.img.data, hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    const cA = hex(COLORS.A), cB = hex(COLORS.B), cM = hex(COLORS.mixed), cP = [190, 186, 184], cD = [15, 19, 36], cU = [22, 28, 50], rA = o.reach.A, rB = o.reach.B, mix = o.mix === undefined ? -1e3 : o.mix, dA = flood.dist.A, dB = flood.dist.B;
    for (let q = 0; q < c.at.length; q++) {
      const i = c.at[q]; let col = i < 0 ? cD : c.shade[q] ? cU : cD, m = 0, lit = 1;
      if (i >= 0) {
        { const n = c.near[i]; let i0 = i; if (flood.solid[i] && n >= 0) i0 = n; const lead = 6 * Math.exp(-c.wall[i] / 2.6), a = dA[i0] <= rA + lead, b = dB[i0] <= rB + lead && !(a && dA[i0] <= dB[i0] && mix < -999); if (a || b) { col = b && !(a && mix > -999) ? cB : cA; lit = 0.72 + 0.28 * Math.min(1, Math.abs(c.wall[i]) / 4); if (mix > -999 && dB[i0] < mix) m = clamp((mix - dB[i0]) / 40, 0, 1); } }
      }
      const f = c.rock[q];
      for (let e = 0; e < 3; e++) px[q * 4 + e] = (col[e] + (cM[e] - col[e]) * m) * lit * (1 - f) + cP[e] * f;
      px[q * 4 + 3] = 255;
    }
    ctx.putImageData(c.img, 0, 0);
    const P = (x, y) => (turn ? [(across - y) * k, (tall - x) * k] : [(x + across) * k, (tall - y) * k]);
    ctx.lineWidth = 1.5 * dpr; ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.setLineDash([4 * dpr, 4 * dpr]);
    let p = P(0, 0); if (design.about.id !== "V5") { ctx.beginPath(); ctx.arc(p[0], p[1], design.block.radius * k, 0, 7); ctx.stroke(); } ctx.setLineDash([]);
    design.channels.forEach(function (ch, i) {
      const v = o.look(i), r = Math.max(1.5 * dpr, ch.radius * k); p = P(ch.x, ch.y);
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fillStyle = COLORS.empty; ctx.fill();
      if (v && v.level > 0) { ctx.beginPath(); ctx.arc(p[0], p[1], r * Math.sqrt(v.level), 0, 7); ctx.fillStyle = v.mix > 0.3 ? COLORS.mixed : v.side === "A" ? "#8fbcff" : "#ffd3a0"; ctx.fill(); }
      ctx.lineWidth = 0.9 * dpr; ctx.strokeStyle = v && v.level > 0 ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.4)"; ctx.beginPath(); ctx.arc(p[0], p[1], r + 0.5 * dpr, 0, 7); ctx.stroke();
    });
  }

  /* How the liquid stands in the channels, seconds after the first touch. Wide channels fill faster: the time
     goes with one over the diameter (the filling law of flow.js); the time scale itself is chosen. */
  function climbing(flood, side, flow, scale) {
    const far = Math.min(flood.limit ? flood.limit[side] : Infinity, flood.reach[side]);
    return { far: far, reach: (t) => (t <= 0 ? -1e3 : far * Math.sqrt(clamp(t / flow, 0, 1)) + 8 * smooth((t - flow) / 0.6)),
      level: function (i, t) { const c = flood.channels[i], a = c.arrives[side]; if (!(a <= far + 0.5)) return 0; return Math.sqrt(clamp((t - flow * (a / far) * (a / far)) / (scale / (2 * c.radius)), 0, 1)); } };
  }

  window.BaseView = { colors: COLORS, names: NAMES, clamp: clamp, smooth: smooth, solids: solids, pool: pool, film: film, columns: columns, drop: drop, plan: plan, climbing: climbing };
})();
