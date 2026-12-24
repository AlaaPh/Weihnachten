/* DLWBase: the infiltration base, the printed part under a waveguide block that leads two liquid
 * resists to different channels. The one source for its sizes, its shape and the way of the liquid.
 * Reference: assets/lab/BASE.md. Tests: tools/lab/test-base.js.
 *
 * Rebuilt after A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020. It is a new drawing, not the
 * original file. Every size says where it comes from: "text" (written in the thesis), "figure" (read
 * from a figure there, so a few micrometres or 5 to 10 % uncertain) or "chosen" (by us).
 *
 *   DLWBase.versions                     the story: V1, V2, V3a, V3b, V4, V4b (the two-liquid base), V5
 *   DLWBase.patterns                     what sorts the liquids in the middle of V5: checkerboard, rows, island
 *   DLWBase.sizes(version, pattern)      the table: key, value, status, page, note
 *   DLWBase.design(version, options)     parts as closed meshes, the channels, the bounds
 *   DLWBase.flood(design)                which liquid reaches which channel, worked out from the meshes
 *   DLWBase.creep(design)                can a liquid outside run round the end of a bar?
 *   DLWBase.liquid(flood, side, reach)   the liquid as a mesh, up to a distance from the tunnel mouth
 *   DLWBase.column(channel, height)      the liquid in one channel as a mesh
 *   DLWBase.geometry(THREE, mesh)        a mesh for Stage3D;  DLWBase.obj(design)  for Blender
 *
 * Micrometres; block centre at x = y = 0, glass at z = 0; bars along x, tunnels along y.
 * Pure logic, runs in the browser and in node. The liquid is a drawing rule, not a flow simulation.
 */
(function (root) {
  "use strict";
  const node = typeof module === "object" && module.exports;
  const SOURCE = { text: "A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020", author: "A. Bayazeed", year: 2020 };
  const STATUS = {
    text: "given in the text of the thesis",
    figure: "read from a figure of the thesis, 5 to 10 % or 2 to 3 µm uncertain",
    chosen: "chosen by us, the thesis does not give it",
  };

  // ================================================================ 1. the sizes
  // [key, value, status, page or null, what it is, note]. µm unless the name says otherwise.
  const T = "text", F = "figure", C = "chosen";
  const FIELD = [
    ["columns", 13, F, 26, "channels in one row", "counted in Fig. 9"],
    ["rows", 5, F, 26, "rows of channels", "counted in Fig. 9"],
    ["pitchX", 5, F, 26, "distance of the channels along a row", "4.7 to 4.8 in Fig. 9 and 11, rounded"],
    ["pitchY", 10, F, 26, "distance of the rows", "9.4 to 9.8 in Fig. 9 and 11, rounded"],
    ["diameters", [1, 2, 3, 4, 5], T, 26, "channel diameter, one per row", "which row lies where is chosen by us"],
    ["drawnMax", 4.4, C, null, "largest diameter that is drawn", "at a distance of 5, holes of 5 would touch"],
  ];
  const BLOCK = [
    ["blockRadius", 50, F, 26, "outer radius of the block", "93 to 103 across in several photos"],
    ["blockInner", 40, F, 26, "radius of the inner disc with the channels", "75 to 78 across in Fig. 9 and 11; outside it the block was written with more power"],
    ["blockHeight", 175, F, 27, "height of the block", "at least this much: a fallen block in Fig. 10 is about 174 long. The design height is not given"],
  ];
  const CROSSED = [   // the simple bases of bars that cross under the block
    ["overlap", 5, T, 31, "how deep the bars reach into the block", ""],
    ["barHeight", 20, T, 31, "height of the bars", ""],
  ];
  const RING = [
    ["ringHeight", 20, T, 35, "height of the ring", ""],
    ["ringOuter", 50, F, 35, "outer radius of the ring", "about 107 across in Fig. 18, set equal to the block"],
    ["ringInner", 40, C, null, "inner radius of the ring", "so the ring is 10 thick"],
    ["opening", 25, F, 35, "width of the two openings", "two readings of Fig. 18: 19 to 22 and 23 to 26"],
    ["wall", 11, F, 35, "thickness of the separating wall", "the wall is in the text (p. 36), its thickness is read from Fig. 18"],
    ["overlap", 3, F, 36, "how deep the ring reaches into the block", "the block starts at a height of 17 in Fig. 19"],
    ["flank", 34, F, 36, "how far the slanted flank of the ring reaches out on the glass", "Fig. 19; the ring is wider at the glass than at the top"],
    ["flankRise", 23, F, 36, "height over which the flank falls these 34", "Fig. 19; about 34 degrees to the glass"],
    ["flankWidth", 24, C, null, "width of the flank", "a little wider than the bar that lies on it"],
    ["jointOverlap", 13, F, 36, "how far bar and flank are written into each other", "13 to 19 in Fig. 19"],
    ["barWidth", 20, F, 36, "width of the bars", "Fig. 19"],
    ["barHeight", 20, F, 36, "height of the bars", "Fig. 19"],
    ["tipLength", 52, F, 36, "length of the extra stop tip on the bar", "Fig. 19"],
    ["tipHeight", 40, F, 36, "height of the bar where it meets the block", "Fig. 19"],
    ["crossAt", 250, F, 36, "centre of the cross to centre of the block", "Fig. 19 and 20; about 200 in the photo Fig. 18"],
    ["crossLength", 100, F, 36, "cross bar from tip to tip", "Fig. 19; 96 to 99 in Fig. 20"],
    ["crossRamp", 40, F, 36, "length of the outer ramp, and of the ramp towards the bar", "Fig. 19"],
  ];
  const TUNNEL = [
    ["tunnelGap", 15, F, 37, "gap between the two walls of a tunnel", "12 to 16 in Fig. 20, one value chosen"],
    ["tunnelWall", 10, F, 37, "thickness of a tunnel wall", "Fig. 20"],
    ["tunnelEnd", 230, F, 37, "end of the tunnel to centre of the block", "226 and 234 in Fig. 20"],
    ["tunnelHeight", 20, C, null, "height of the tunnel walls", "not given; set equal to the ring"],
    ["tunnelStart", 45, C, null, "where the tunnel walls start, at the top", "inside the ring wall"],
  ];
  const but = (list, over) => list.map((r) => over.find((o) => o[0] === r[0]) || r).concat(over.filter((o) => !list.some((r) => r[0] === o[0])));

  const V4B = but(BLOCK.concat(FIELD, RING, TUNNEL), [
    ["crossWidth", 30, T, 37, "width of the arms of the cross", "about 23 in the photo Fig. 20"],
    ["crossHeight", 30, T, 37, "height of the cross", ""],
    ["sideAt", 200, F, 37, "stop tips beside the tunnel: distance to the centre of the block", "Fig. 20"],
    ["sideWidth", 16, F, 37, "stop tips beside the tunnel: width", "Fig. 20"],
    ["sideFlat", 15, F, 37, "stop tips beside the tunnel: flat part", "15 to 18 in Fig. 20"],
    ["sideRamp", 37, F, 37, "stop tips beside the tunnel: ramp", "37 to 41 in Fig. 20"],
    ["wedgeWidth", 16, F, 37, "slanted joints at the openings: width", "13 to 20 in Fig. 20"],
    ["wedgeEnd", 80, F, 37, "slanted joints at the openings: end on the glass", "28 to 32 beyond the block in Fig. 20"],
    ["wedgeTop", 50, C, null, "slanted joints at the openings: end at the top", ""],
    ["wedgeOverlap", 5, C, null, "how far tunnel wall and slanted joint are written into each other", ""],
  ]);

  const VERSIONS = [
    { id: "V1", name: "A cross of two bars", pages: [31, 31], figures: "Fig. 13", success: null, kind: "crossed", liquids: 1,
      idea: "Two bars cross under the block and divide the space below it into four quarters.",
      problem: "The bars bent. The liquid ran over them and round their ends: three quarters filled, not one. The tip had to come very close to the block.",
      sizes: BLOCK.concat(FIELD, CROSSED, [
        ["barLength", 200, T, 31, "length of a bar, tip to tip", ""],
        ["barWidth", 20, T, 31, "width of the bars", "the photo Fig. 13 shows much thinner bars"]]) },
    { id: "V2", name: "Longer bars", pages: [31, 32], figures: "Fig. 14", success: 30, successPage: 32, kind: "crossed", liquids: 2,
      idea: "The drop touches a bar far from the block. The liquid creeps along the bar to the block.",
      problem: "The ends of the bars do not stop the liquid. With much liquid it runs round them.",
      sizes: BLOCK.concat(FIELD, [
        ["overlap", 5, C, null, "how deep the bars reach into the block", "not given for this version; as in V1"],
        ["barHeight", 20, C, null, "height of the bars", "not given for this version; as in V1"],
        ["barLength", 400, F, 32, "length of a bar, tip to tip", "Fig. 14"],
        ["barWidth", 12, F, 32, "width of the bars", "Fig. 14, blurred"]]) },
    { id: "V3a", name: "Tunnel and stop tip", pages: [32, 34], figures: "Fig. 15 and 16", success: 80, successPage: 34, kind: "test", liquids: 2,
      idea: "Two walls side by side pull the liquid in: a tunnel. A bar that ends in a ramp stops it: a stop tip.",
      problem: "An experiment to test both parts. We draw them on one sample; the thesis shows them on two.",
      sizes: BLOCK.concat(FIELD, [
        ["overlap", 5, C, null, "how deep the bars reach into the block", "as in V1"],
        ["barWidth", 20, F, 34, "width of the bars", "Fig. 16"],
        ["barHeight", 20, F, 34, "height of the bars", "Fig. 16"],
        ["barLength", 240, F, 34, "length of a bar, tip to tip", "the bar ends about 67 from the block in Fig. 16"],
        ["barRamp", 40, F, 34, "length of the stop tip", "Fig. 16; 27 degrees to the glass"],
        ["tunnelGap", 17, F, 34, "gap between the two walls of a tunnel", "Fig. 15, blurred"],
        ["tunnelWall", 12, F, 34, "thickness of a tunnel wall", "Fig. 15, blurred"],
        ["tunnelEnd", 130, F, 34, "end of the tunnel to centre of the block", "about 80 beyond the block in Fig. 15"],
        ["tunnelRamp", 18, F, 34, "ramp at the end of the tunnel walls", "dark zone in Fig. 15"],
        ["tunnelHeight", 20, C, null, "height of the tunnel walls", "not given"],
        ["tunnelStart", 30, C, null, "where the tunnel walls start under the block", "not given"]]) },
    { id: "V3b", name: "The stop cross", pages: [34, 35], figures: "Fig. 18", success: 90, successPage: 35, kind: "crossed", liquids: 2,
      idea: "Two more stop tips at the end of each bar. Now three ramps lead away from the crossing.",
      problem: "Near the block the liquid still climbed over the bar.",
      sizes: BLOCK.concat(FIELD, [
        ["overlap", 5, C, null, "how deep the bars reach into the block", "as in V1"],
        ["barWidth", 20, F, 35, "width of the bars", "Fig. 18"],
        ["barHeight", 20, C, null, "height of the bars", "not given for this version"],
        ["crossAt", 200, F, 35, "centre of the cross to centre of the block", "Fig. 18"],
        ["crossLength", 100, F, 35, "cross bar from tip to tip", "about 97 in Fig. 18"],
        ["crossWidth", 20, F, 35, "width of the arms of the cross", "Fig. 18"],
        ["crossHeight", 20, C, null, "height of the cross", "not given for this version"],
        ["crossRamp", 40, C, null, "length of the outer ramp", "as in V3a; the whole sample is then 500 long, as in Fig. 18"]]) },
    { id: "V4", name: "A ring with a wall", pages: [35, 37], figures: "Fig. 17 to 19", success: 80, successPage: 37, kind: "ring", liquids: 2,
      idea: "The base is now a part of its own: a ring, divided by a wall. Two tunnels bring the liquids. Slanted joints close the gaps between the parts.",
      problem: "Very large drops still ran over the bars and the crosses.",
      sizes: but(BLOCK.concat(FIELD, RING, TUNNEL), [
        ["crossWidth", 20, F, 36, "width of the arms of the cross", "Fig. 19"],
        ["crossHeight", 20, F, 36, "height of the cross", "Fig. 19"],
        ["tunnelEnd", 225, F, 35, "end of the tunnel to centre of the block", "Fig. 18"]]) },
    { id: "V4b", name: "Higher crosses, stop tips at the tunnels", pages: [37, 37], figures: "Fig. 20", success: 90, successPage: 37, kind: "ring", liquids: 2,
      idea: "The crosses are higher and wider. Stop tips beside the tunnels hold the liquid there and support the thin walls.",
      problem: "The long tunnel walls are thin: one is bent in the photo.",
      sizes: V4B },
    { id: "V5", name: "Floor plate and pattern", pages: [38, 40], figures: "Fig. 21 to 23", success: 100, successPage: 38, kind: "ring", liquids: 2,
      idea: "A floor under the base makes it tight. A pattern of thin walls in the middle leads each liquid to its own channels.",
      problem: "With this version the two liquids stayed apart even with a very large amount of resist. The patterns worked in 90 to 100 % of the cases (p. 39).",
      sizes: but(RING.concat(TUNNEL, BLOCK), [
        ["blockRadius", 90, F, 40, "outer radius of the block", "170 to 178 across in Fig. 23, after shrinking"],
        ["blockInner", 72.5, F, 40, "radius of the inner disc with the channels", "130 to 143 across in Fig. 23"],
        ["blockHeight", 175, C, null, "height of the block", "not given for this version"],
        ["ringHeight", 20, C, null, "height of the ring", "not given for this version; as in V4"],
        ["ringOuter", 90, C, null, "outer radius of the ring", "set equal to the block"],
        ["ringInner", null, C, null, "", ""],
        ["roomX", 105, F, 40, "room under the block, across the tunnels", "Fig. 23, rough"],
        ["roomY", 140, F, 40, "room under the block, along the tunnels", "Fig. 23, rough"],
        ["wall", null, C, null, "", ""],
        ["opening", 32, F, 38, "width of the two openings", "gap of the tunnel in Fig. 21"],
        ["overlap", 3, C, null, "how deep the ring reaches into the block", "not given for this version; as in V4"],
        ["flank", 34, C, null, "how far the slanted flank of the ring reaches out on the glass", "as in V4"],
        ["flankRise", 23, C, null, "height over which the flank falls these 34", "as in V4"],
        ["flankWidth", 37, C, null, "width of the flank", "a little wider than the bar"],
        ["jointOverlap", 13, C, null, "how far bar and flank are written into each other", "as in V4"],
        ["barWidth", 33, F, 38, "width of the bars", "Fig. 21"],
        ["barHeight", 20, C, null, "height of the bars", "not given for this version"],
        ["tipLength", 52, F, 38, "length of the extra stop tip on the bar", "Fig. 21"],
        ["tipHeight", 40, C, null, "height of the bar where it meets the block", "as in V4"],
        ["crossAt", 295, F, 38, "centre of the cross to centre of the block", "292 to 297 in Fig. 21"],
        ["crossLength", 154, F, 38, "cross bar from tip to tip", "Fig. 21"],
        ["crossWidth", 33, F, 38, "width of the arms of the cross", "Fig. 21"],
        ["crossHeight", 30, C, null, "height of the cross", "as in V4b"],
        ["crossRamp", 58.5, F, 38, "length of the outer ramp", "from the whole length of about 740 in Fig. 21"],
        ["tunnelGap", 32, F, 38, "gap between the two walls of a tunnel", "31 to 33 in Fig. 21"],
        ["tunnelWall", 18, F, 38, "thickness of a tunnel wall", "17 to 19 in Fig. 21"],
        ["tunnelEnd", 350, F, 38, "end of the tunnel to centre of the block", "340 and 360 in Fig. 21"],
        ["tunnelStart", 95, C, null, "where the tunnel walls start, at the top", ""],
        ["sideAt", 296, F, 38, "stop tips beside the tunnel: distance to the centre of the block", "Fig. 21"],
        ["sideWidth", 33, C, null, "stop tips beside the tunnel: width", "as the bars"],
        ["sideFlat", 21, C, null, "stop tips beside the tunnel: flat part", ""],
        ["sideRamp", 45, F, 38, "stop tips beside the tunnel: ramp", "they reach about 100 from the middle of the tunnel in Fig. 21"],
        ["wedgeWidth", 18, C, null, "cheeks at the openings: width", "their shape follows Fig. 22"],
        ["wedgeEnd", 130, C, null, "cheeks at the openings: end on the glass", ""],
        ["wedgeTop", 100, C, null, "cheeks at the openings: end at the top", ""],
        ["wedgeOverlap", 5, C, null, "how far tunnel wall and cheek are written into each other", ""],
        ["floor", 2, C, null, "thickness of the floor plate", "the plate is in the text (p. 39), its size is not"],
        ["floorRadius", 96, C, null, "radius of the floor plate", ""]]).filter((r) => r[1] !== null) },
  ];

  /* The patterns of V5. In the photos the tunnels come from left and right; here from +y (A) and -y (B). */
  const PATTERNS = [
    { id: "checkerboard", name: "Checkerboard", page: 40, idea: "Neighbouring channels get different liquids. One thin wall runs in steps between them.",
      sizes: [
        ["columns", 7, F, 40, "channels across the tunnels", "counted in Fig. 23"], ["rows", 8, F, 40, "channels along the tunnels", "counted in Fig. 23"],
        ["pitchX", 11, F, 40, "distance of the channels", "Fig. 23"], ["pitchY", 11, F, 40, "distance of the channels", "Fig. 23"],
        ["diameters", [4.5], F, 40, "channel diameter", "Fig. 23, after shrinking"], ["drawnMax", 4.5, C, null, "largest diameter that is drawn", ""],
        ["patternWall", 1.5, C, null, "thickness of the pattern wall", "not given; the shape of the steps is ours too"], ["patternStep", 2.25, C, null, "half length of a straight piece of the wall", ""]] },
    { id: "rows", name: "Closed rows", page: 40, idea: "A wall winds under every second row and closes it. The open rows between get one liquid, then the other.",
      sizes: [
        ["columns", 13, F, 40, "channels across the tunnels", "counted in Fig. 23"], ["rows", 5, F, 40, "channels along the tunnels", "counted in Fig. 23"],
        ["pitchX", 5, F, 40, "distance of the channels across the tunnels", "Fig. 23"], ["pitchY", 10, F, 40, "distance of the channels along the tunnels", "Fig. 23"],
        ["diameters", [4.4], F, 40, "channel diameter", "Fig. 23, after shrinking"], ["drawnMax", 4.4, C, null, "largest diameter that is drawn", ""],
        ["patternWall", 5, C, null, "thickness of the pattern wall", "just wide enough to close a row"], ["patternReach", 30, C, null, "where the wall turns", ""]] },
    { id: "island", name: "Island", page: 40, idea: "One liquid fills a chamber in the middle. The other stands around it on three sides.",
      sizes: [
        ["columns", 13, F, 40, "channels across the tunnels", "counted in Fig. 23"], ["rows", 5, F, 40, "channels along the tunnels", "counted in Fig. 23"],
        ["pitchX", 5, F, 40, "distance of the channels across the tunnels", "4.9 in Fig. 23"], ["pitchY", 10, F, 40, "distance of the channels along the tunnels", "9.7 in Fig. 23"],
        ["diameters", [4.4], F, 40, "channel diameter", "4.3 in Fig. 23, after shrinking"], ["drawnMax", 4.4, C, null, "largest diameter that is drawn", ""],
        ["patternWall", 5, C, null, "thickness of the long walls", "9 to 12 in Fig. 23; 5 closes one row, as the photo shows"], ["patternEnd", 10, C, null, "thickness of the wall at the end of the chamber", ""],
        ["islandFrom", 3, F, 40, "first row of channels in the island", "counted in Fig. 23"], ["islandTo", 8, F, 40, "last row of channels in the island", "counted in Fig. 23"]] },
  ];
  const find = (list, id, what) => { const v = list.find((q) => q.id === id); if (!v) throw new Error("DLWBase: no " + what + " " + id); return v; };

  function sizes(version, pattern) {
    const v = find(VERSIONS, version || "V4b", "version");
    const rows = v.id === "V5" ? v.sizes.concat(find(PATTERNS, pattern || "checkerboard", "pattern").sizes) : v.sizes;
    return rows.map((r) => ({ key: r[0], value: r[1], status: r[2], page: r[3], name: r[4], note: r[5] }));
  }

  // ================================================================ 2. closed meshes
  // A mesh is { points: [[x,y,z]...], faces: [[a,b,c]...] }, faces anticlockwise seen from outside.
  const area2 = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function volume(m) {
    let v = 0;
    m.faces.forEach((f) => { const a = m.points[f[0]], b = m.points[f[1]], c = m.points[f[2]];
      v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); });
    return v / 6;
  }
  function place(m, fn) {
    const out = { points: m.points.map(fn), faces: m.faces };
    return volume(out) < 0 ? { points: out.points, faces: m.faces.map((f) => [f[0], f[2], f[1]]) } : out;
  }
  const mirrorX = (m) => place(m, (p) => [-p[0], p[1], p[2]]), mirrorY = (m) => place(m, (p) => [p[0], -p[1], p[2]]);

  // triangles of a simple polygon (anticlockwise) by cutting ears
  function ears(p) {
    const left = p.map((_, i) => i), out = [];
    while (left.length > 3) {
      let best = -1, wide = -1;
      const n = left.length;
      for (let i = 0; i < n; i++) {
        const ia = left[(i + n - 1) % n], ib = left[i], ic = left[(i + 1) % n], a = p[ia], b = p[ib], c = p[ic], t = turn(a, b, c);
        if (t <= 1e-9) continue;
        const la = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(a[0] - c[0], a[1] - c[1]));
        const q = t / (la * la);
        if (q <= wide) continue;
        let free = true;
        for (let k = 0; k < n && free; k++) {
          const j = left[k];
          if (j === ia || j === ib || j === ic) continue;
          const d = p[j];
          if (turn(a, b, d) >= -1e-9 && turn(b, c, d) >= -1e-9 && turn(c, a, d) >= -1e-9) free = false;
        }
        if (free) { wide = q; best = i; if (n > 80 && q > 0.3) break; }
      }
      if (best < 0) {   // only points on a straight line are left over: take one out
        best = left.findIndex((_, i) => Math.abs(turn(p[left[(i + n - 1) % n]], p[left[i]], p[left[(i + 1) % n]])) <= 1e-9);
        if (best < 0) throw new Error("DLWBase: this outline cannot be filled");
      }
      out.push([left[(best + n - 1) % n], left[best], left[(best + 1) % n]]);
      left.splice(best, 1);
    }
    out.push(left.slice());
    return out;
  }

  // a body between two outlines with the same number of points: straight, or with slanted sides
  function loft(low, high, z0, z1) {
    if (area2(low) < 0) { low = low.slice().reverse(); high = high.slice().reverse(); }
    const n = low.length, faces = [];
    ears(low).forEach((t) => faces.push([t[0], t[2], t[1]]));
    ears(high).forEach((t) => faces.push([t[0] + n, t[1] + n, t[2] + n]));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([i, j, j + n], [i, j + n, i + n]); }
    return { points: low.map((q) => [q[0], q[1], z0]).concat(high.map((q) => [q[0], q[1], z1])), faces: faces };
  }
  const upright = (outline, z0, z1) => loft(outline, outline, z0, z1);
  // a side view (along the length, height), pulled across from w0 to w1
  const profile = (side, w0, w1) => place(upright(side, w0, w1), (p) => [p[0], p[2], p[1]]);

  // a flat net of triangles made into a body; its open edges become the side walls
  function thick(points, tris, z0, z1) {
    const n = points.length, faces = [], open = new Map();
    tris.forEach((t) => {
      faces.push([t[0], t[2], t[1]], [t[0] + n, t[1] + n, t[2] + n]);
      for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], back = b * n + a; if (open.has(back)) open.delete(back); else open.set(a * n + b, [a, b]); }
    });
    open.forEach((e) => faces.push([e[0], e[1], e[1] + n], [e[0], e[1] + n, e[0] + n]));
    return { points: points.map((q) => [q[0], q[1], z0]).concat(points.map((q) => [q[0], q[1], z1])), faces: faces };
  }

  // an open line made into a wall of the given thickness (corners mitred)
  function stroke(line, width) {
    const w = width / 2, n = line.length, left = [], right = [];
    const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    for (let i = 0; i < n; i++) {
      const d0 = i ? dir(line[i - 1], line[i]) : dir(line[0], line[1]), d1 = i < n - 1 ? dir(line[i], line[i + 1]) : d0;
      const nx = -(d0[1] + d1[1]), ny = d0[0] + d1[0], s = w * 2 / (nx * nx + ny * ny);
      left.push([line[i][0] + nx * s, line[i][1] + ny * s]); right.push([line[i][0] - nx * s, line[i][1] - ny * s]);
    }
    return right.concat(left.reverse());
  }

  // points on a circle from angle a to angle b, ends included
  function arc(r, a, b, steps) {
    const n = Math.max(2, Math.ceil(Math.abs(b - a) / (2 * Math.PI) * (steps || 120))), out = [];
    for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n; out.push([r * Math.cos(t), r * Math.sin(t)]); }
    return out;
  }

  // ================================================================ 3. the parts
  /* The ring with its flanks and slanted joints, one body with the wall. Every point is given twice,
     on the glass and at the top; only the slanted sides differ. */
  function ring(S, walled) {
    const R = S.ringOuter, o = S.opening / 2, H = S.ringHeight, low = [], high = [];
    const add = (p, q) => { low.push(p); high.push(q || p); };
    const rect = S.roomX ? [S.roomX / 2, S.roomY / 2] : null, w = S.wall / 2, fw = S.flankWidth / 2;
    const foot = R + S.flank, top = foot - S.flank * H / S.flankRise;
    const xo = S.wedgeWidth ? o + S.wedgeWidth : o;
    const a0 = Math.acos(xo / R), a1 = Math.asin(fw / R);
    const half = (sx) => {   // the half at x > 0, from the lower opening to the upper one; sx = -1 turns it by 180 degrees
      const L = [];
      const put = (x, y, x2, y2) => L.push([[x * sx, y * sx], [(x2 === undefined ? x : x2) * sx, (y2 === undefined ? y : y2) * sx]]);
      if (S.wedgeWidth) { put(o, -S.wedgeEnd, o, -S.wedgeTop); put(xo, -S.wedgeEnd, xo, -S.wedgeTop); }
      arc(R, -a0, -a1).forEach((p) => put(p[0], p[1]));
      put(foot, -fw, top, -fw); put(foot, fw, top, fw);
      arc(R, a1, a0).forEach((p) => put(p[0], p[1]));
      if (S.wedgeWidth) { put(xo, S.wedgeEnd, xo, S.wedgeTop); put(o, S.wedgeEnd, o, S.wedgeTop); }
      return L;
    };
    const inner = (sx, upper) => {   // the side of the room; upper: from the upper opening down to the wall
      const r = S.ringInner, pts = rect ? [] : arc(r, Math.acos(o / r), walled ? Math.asin(w / r) : 0);
      if (rect) pts.push([o, rect[1]], [rect[0], rect[1]], [rect[0], 0]);
      const list = upper ? pts : pts.map((p) => [p[0], -p[1]]).reverse();
      return list.map((p) => { const q = [p[0] * sx, p[1] * sx]; return [q, q]; });
    };
    const bodies = [], close = (L) => { low.length = high.length = 0; L.forEach((p) => add(p[0], p[1])); bodies.push(loft(low.slice(), high.slice(), 0, H)); };
    // drop a point that comes twice where two pieces meet
    const clean = (L) => L.filter((p, i) => { const q = L[(i + 1) % L.length]; return Math.hypot(p[0][0] - q[0][0], p[0][1] - q[0][1]) > 1e-6; });
    if (walled) close(clean(half(1).concat(inner(1, true), inner(-1, false), half(-1), inner(-1, true), inner(1, false))));
    else [1, -1].forEach((s) => close(clean(half(s).concat(inner(s, true), inner(s, false)))));
    return bodies;
  }

  // the cross at the end of a bar: a square top, a ramp on each arm; an arm of length 0 is an upright face
  function cross(x, half, height, out, side, inwards) {
    const points = [[x + half, -half, height], [x + half, half, height], [x - half, half, height], [x - half, -half, height]], faces = [[0, 1, 2], [0, 2, 3]];
    const foot = [[x + half, -half, 0], [x + half, half, 0], [x - half, half, 0], [x - half, -half, 0]].map((p) => points.push(p) - 1), floor = [];
    [[1, 0, out], [0, 1, side], [-1, 0, inwards], [0, -1, side]].forEach((arm, k) => {
      const a = k, b = (k + 1) % 4, fa = foot[a], fb = foot[b];
      floor.push(fa);
      if (!arm[2]) { faces.push([fa, fb, b], [fa, b, a]); return; }
      const ta = points.push([points[fa][0] + arm[0] * arm[2], points[fa][1] + arm[1] * arm[2], 0]) - 1, tb = points.push([points[fb][0] + arm[0] * arm[2], points[fb][1] + arm[1] * arm[2], 0]) - 1;
      faces.push([ta, tb, b], [ta, b, a], [fa, ta, a], [tb, fb, b]);
      floor.push(ta, tb);
    });
    ears(floor.map((i) => points[i])).forEach((t) => faces.push([floor[t[0]], floor[t[2]], floor[t[1]]]));
    return { points: points, faces: faces };
  }

  function channelsOf(S) {
    const out = [];
    for (let m = 0; m < S.rows; m++) for (let k = 0; k < S.columns; k++) {
      const d = S.diameters.length === S.rows ? S.diameters[m] : S.diameters[0];
      out.push({ number: out.length + 1, column: k, row: m, x: (k - (S.columns - 1) / 2) * S.pitchX, y: (m - (S.rows - 1) / 2) * S.pitchY, diameter: d, radius: Math.min(d, S.drawnMax) / 2 });
    }
    return out;
  }

  // triangles between two chains of points around a centre, joined by angle
  function strip(points, tris, inner, outer, cx, cy, closed) {
    const ang = (list) => { let last = null; return list.map((i) => { let a = Math.atan2(points[i][1] - cy, points[i][0] - cx); if (last !== null) while (a < last - 1e-9) a += 2 * Math.PI; last = a; return a; }); };
    const A = ang(inner), B = ang(outer), I = inner.slice(), O = outer.slice();
    while (B[0] - A[0] > Math.PI) B.forEach((_, i) => { B[i] -= 2 * Math.PI; });
    if (closed) { I.push(inner[0]); A.push(A[0] + 2 * Math.PI); O.push(outer[0]); B.push(B[0] + 2 * Math.PI); }
    let i = 0, j = 0;
    while (i < I.length - 1 || j < O.length - 1) {
      const a = i < I.length - 1 ? (A[i] + A[i + 1]) / 2 : Infinity, b = j < O.length - 1 ? (B[j] + B[j + 1]) / 2 : Infinity;
      if (b <= a) { tris.push([I[i], O[j], O[j + 1]]); j++; } else { tris.push([I[i], O[j], I[i + 1]]); i++; }
    }
  }

  /* The block with its open channels. cut: true leaves only the half at x <= 0: the middle column of
     channels is cut lengthwise, so one looks into five open channels. */
  function block(S, z0, z1, cut) {
    const points = [], tris = [], known = new Map();
    const pt = (x, y) => { const k = x.toFixed(6) + "," + y.toFixed(6); if (!known.has(k)) known.set(k, points.push([x, y]) - 1); return known.get(k); };
    const X = S.columns * S.pitchX / 2, Y = S.rows * S.pitchY / 2, R = S.blockRadius, SEG = 24;
    channelsOf(S).forEach((c) => {
      const half = cut && Math.abs(c.x) < 1e-9, x0 = c.x - S.pitchX / 2, x1 = c.x + S.pitchX / 2, y0 = c.y - S.pitchY / 2, y1 = c.y + S.pitchY / 2;
      if (cut && c.x > 1e-9) return;
      const hole = [];
      for (let i = 0; i <= (half ? SEG / 2 : SEG - 1); i++) { const t = half ? Math.PI / 2 + i * 2 * Math.PI / SEG : i * 2 * Math.PI / SEG; hole.push(pt(half && i % (SEG / 2) === 0 ? 0 : c.x + c.radius * Math.cos(t), c.y + c.radius * Math.sin(t))); }
      const box = half ? [pt(0, y1), pt(x0, y1), pt(x0, y0), pt(0, y0)] : [pt(x1, y1), pt(x0, y1), pt(x0, y0), pt(x1, y0)];
      strip(points, tris, hole, box, c.x, c.y, !half);
    });
    const rim = [];
    if (!cut) for (let i = 0; i < S.columns; i++) rim.push(pt(-X + i * S.pitchX, -Y));
    if (!cut) for (let i = 0; i < S.rows; i++) rim.push(pt(X, -Y + i * S.pitchY));
    if (cut) rim.push(pt(0, Y));
    for (let i = 0; i < S.columns; i++) { const x = X - i * S.pitchX; if (!cut || x < -1e-9) rim.push(pt(x, Y)); }
    for (let i = 0; i < S.rows; i++) rim.push(pt(-X, Y - i * S.pitchY));
    if (cut) { for (let i = 0; i < S.columns; i++) { const x = -X + i * S.pitchX; if (x < -1e-9) rim.push(pt(x, -Y)); } rim.push(pt(0, -Y)); }
    const round = arc(R, cut ? Math.PI / 2 : 0, cut ? 1.5 * Math.PI : 2 * Math.PI);
    if (!cut) round.pop();
    // start both chains at the same side
    const start = cut ? rim : rim.slice(S.columns + Math.floor(S.rows / 2)).concat(rim.slice(0, S.columns + Math.floor(S.rows / 2)));
    strip(points, tris, start, round.map((p, i) => pt(cut && (i === 0 || i === round.length - 1) ? 0 : p[0], p[1])), 0, 0, !cut);
    return thick(points, tris, z0, z1);
  }

  function pattern(S, id) {
    const rx = S.roomX / 2 + 1, w = S.patternWall;   // the ends reach 1 µm into the ring
    if (id === "rows") {
      const at = (r) => (r - (S.columns - 1) / 2) * S.pitchX, Y = S.patternReach, line = [[-rx, -Y]];
      for (let r = 1, up = true; r < S.columns; r += 2, up = !up) line.push([at(r), up ? -Y : Y], [at(r), up ? Y : -Y]);
      line.push([rx, line[line.length - 1][1]]);
      return stroke(line, w);
    }
    if (id === "island") {
      const at = (r) => (r - (S.columns - 1) / 2) * S.pitchX, a = at(S.islandFrom) - S.pitchX / 2, b = at(S.islandTo) + S.pitchX / 2;
      const y0 = -(S.rows - 1) / 2 * S.pitchY + S.pitchY / 2, y1 = -y0, e = S.patternEnd;   // the chamber opens to +y
      return [[-rx, y1], [a - w, y1], [a - w, y0 - e], [b + w, y0 - e], [b + w, y1], [rx, y1], [rx, y1 + e], [b, y1 + e], [b, y0], [a, y0], [a, y1 + e], [-rx, y1 + e]];
    }
    /* Checkerboard. Hole (i, j): i counts along y, j along x. Holes on one diagonal (i - j = d) share a
       finger; even diagonals are open to +y, odd ones to -y. The wall winds between the fingers. */
    const n = S.rows, m = S.columns, c = S.patternStep / S.pitchX, line = [];
    const put = (i, j) => line.push([(j - (m - 1) / 2) * S.pitchX, (i - (n - 1) / 2) * S.pitchY]);
    const lo = (d) => Math.abs(d), hi = (d) => 2 * Math.min(n - 1, m - 1 + d) - d;
    put(n - 0.5, -(rx - (m - 1) / 2 * S.pitchX) / S.pitchX); put(n - 0.5, c);
    for (let d = n - 2, down = true; d >= 1 - m; d--, down = !down) {
      const odd = d % 2 !== 0 ? d : d + 1, even = d % 2 === 0 ? d : d + 1, edges = [];
      for (let s = lo(even) - 1; s <= hi(odd); s++) {
        if ((s - d) % 2 === 0) { const i = (s + d) / 2, j = (s - d) / 2; edges.push([i + 0.5, j - c], [i + 0.5, j + c]); }
        else { const i = (s + d + 1) / 2, j = (s - d - 1) / 2; edges.push([i - c, j + 0.5], [i + c, j + 0.5]); }
      }
      (down ? edges.reverse() : edges).forEach((e) => put(e[0], e[1]));
    }
    put(-0.5, m - 1 - c); put(-0.5, (rx + (m - 1) / 2 * S.pitchX) / S.pitchX);
    return stroke(line, w);
  }

  // ================================================================ 4. a whole base
  /* options: wall (true), crosses (true), pattern (V5: checkerboard, rows, island), cut (block cut open).
     parts: { id, kind, name, order, mesh }, in the order of writing. */
  function design(version, options) {
    const o = Object.assign({ wall: true, crosses: true, pattern: "checkerboard", cut: false }, options || {});
    const v = find(VERSIONS, version || "V4b", "version"), table = sizes(v.id, o.pattern), S = {}, parts = [];
    table.forEach((r) => { S[r.key] = r.value; });
    const add = (id, kind, name, order, mesh) => parts.push({ id: id, kind: kind, name: name, order: order, mesh: mesh });
    const channels = channelsOf(S), baseHeight = S.ringHeight || S.barHeight, z0 = baseHeight - S.overlap, z1 = z0 + S.blockHeight;
    const doors = [], pools = [];
    let bar;     // a place at the side of a bar, half way out: where creep() starts and looks

    if (v.kind === "crossed") {
      const w = S.barWidth / 2, L = S.crossAt ? S.crossAt - (o.crosses ? S.crossWidth / 2 - 5 : -S.crossWidth / 2) : S.barLength / 2;
      const plus = [[L, -w], [L, w], [w, w], [w, L], [-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w], [-w, -L], [w, -L], [w, -w]];
      if (S.crossAt && o.crosses) {
        const h = S.crossWidth / 2, one = cross(S.crossAt, h, S.crossHeight, S.crossRamp, S.crossLength / 2 - h, 0);
        [["+x", (p) => p], ["+y", (p) => [-p[1], p[0], p[2]]], ["-x", (p) => [-p[0], -p[1], p[2]]], ["-y", (p) => [p[1], -p[0], p[2]]]].forEach((q) => add("cross" + q[0], "cross", "Stop cross", 1, place(one, q[1])));
      }
      add("bars", "bar", "Two crossed bars", 2, upright(plus, 0, S.barHeight));
      bar = [(S.blockRadius + L) / 2, w];
      const e = S.blockRadius * 0.62;
      if (v.id === "V1") doors.push({ side: "A", at: [[e, e]] });
      else doors.push({ side: "A", at: [[e, e], [-e, e]] }, { side: "B", at: [[e, -e], [-e, -e]] });
    } else if (v.kind === "test") {
      const L = S.barLength / 2, r = S.barRamp, H = S.barHeight, w = S.barWidth / 2;
      add("bar", "bar", "Bar with two stop tips", 1, profile(o.crosses ? [[-L, 0], [L, 0], [L - r, H], [r - L, H]] : [[-L, 0], [L, 0], [L, H], [-L, H]], -w, w));
      const g = S.tunnelGap / 2, side = [[S.tunnelStart, 0], [S.tunnelEnd, 0], [S.tunnelEnd - S.tunnelRamp, S.tunnelHeight], [S.tunnelStart, S.tunnelHeight]];
      const one = place(profile(side, g, g + S.tunnelWall), (p) => [p[1], p[0], p[2]]);
      add("tunnel+y1", "tunnel", "Tunnel wall", 2, one); add("tunnel+y2", "tunnel", "Tunnel wall", 2, mirrorX(one));
      add("tunnel-y1", "tunnel", "Tunnel wall", 2, mirrorY(one)); add("tunnel-y2", "tunnel", "Tunnel wall", 2, mirrorX(mirrorY(one)));
      bar = [(S.blockRadius + L - r) / 2, w];
      doors.push({ side: "A", at: [[0, S.tunnelEnd - S.tunnelRamp - 2]] }, { side: "B", at: [[0, 2 + S.tunnelRamp - S.tunnelEnd]] });
    } else {
      if (S.floor) add("floor", "floor", "Floor plate", 1, upright(arc(S.floorRadius, 0, 2 * Math.PI).slice(0, -1), 0, S.floor));
      ring(S, S.wall && o.wall).forEach((m, i) => add("ring" + (i || ""), "ring", S.wall && o.wall ? "Ring with separating wall" : "Ring", 1, m));
      if (S.patternWall && o.wall) add("pattern", "pattern", "Pattern wall", 1, upright(pattern(S, o.pattern), 0, S.ringHeight));
      const slope = S.flankRise / S.flank, H = S.barHeight, w = S.barWidth / 2, foot = S.ringOuter + S.flank - S.jointOverlap, R = S.blockRadius;
      const h = S.crossWidth / 2, inFoot = S.crossAt - h - S.crossRamp, rise = S.crossHeight / S.crossRamp;
      if (o.crosses) { const one = cross(S.crossAt, h, S.crossHeight, S.crossRamp, S.crossLength / 2 - h, S.crossRamp); add("cross+x", "cross", "Stop cross", 2, one); add("cross-x", "cross", "Stop cross", 2, mirrorX(one)); }
      const end = inFoot + S.jointOverlap, one = profile([[foot, 0]].concat(o.crosses ? [[end, 0], [end + H / rise, H]] : [[S.crossAt + h, 0], [S.crossAt + h, H]],
        [[R + S.tipLength, H], [R, S.tipHeight], [R - 2, S.tipHeight], [foot - H / slope, H]]), -w, w);
      add("bar+x", "bar", "Bar with extra stop tip", 3, one); add("bar-x", "bar", "Bar with extra stop tip", 3, mirrorX(one));
      const g = S.tunnelGap / 2, g2 = g + S.tunnelWall, E = S.tunnelEnd, t0 = S.tunnelStart, tf = S.wedgeEnd ? S.wedgeEnd - S.wedgeOverlap : t0, low = [[g, tf], [g2, tf]], high = [[g, t0], [g2, t0]];
      if (S.sideAt) {
        const a = S.sideAt - S.sideWidth / 2, b = S.sideAt + S.sideWidth / 2, f = g2 + S.sideFlat, e = f + S.sideRamp;
        low.push([g2, a], [e, a], [e, b], [g2, b]); high.push([g2, a], [f, a], [f, b], [g2, b]);
      }
      low.push([g2, E], [g, E]); high.push([g2, E], [g, E]);
      const t = loft(low, high, 0, S.tunnelHeight);
      add("tunnel+y1", "tunnel", "Tunnel wall", 3, t); add("tunnel+y2", "tunnel", "Tunnel wall", 3, mirrorX(t));
      add("tunnel-y1", "tunnel", "Tunnel wall", 3, mirrorY(t)); add("tunnel-y2", "tunnel", "Tunnel wall", 3, mirrorX(mirrorY(t)));
      bar = [(R + S.tipLength + inFoot) / 2, w];
      doors.push({ side: "A", at: [[0, E - 1]] }, { side: "B", at: [[0, 1 - E]] });
    }
    add("block", "block", "Block with open channels", 4, block(S, z0, z1, o.cut));
    parts.sort((a, b) => a.order - b.order);

    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    parts.forEach((p) => p.mesh.points.forEach((q) => q.forEach((c, i) => { lo[i] = Math.min(lo[i], c); hi[i] = Math.max(hi[i], c); })));
    return { version: v.id, about: v, options: o, table: table, sizes: S, parts: parts, channels: channels, block: { radius: S.blockRadius, inner: S.blockInner, z0: z0, z1: z1 },
      doors: doors, bar: bar, bounds: [lo, hi], size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
  }

  // ================================================================ 5. the way of the liquid
  // Level cut through a mesh: is the middle of each cell inside? Counts the crossings along x.
  function slice(m, z, g, mark) {
    const rows = Array.from({ length: g.ny }, () => []);
    m.faces.forEach((f) => {
      const hit = [];
      for (let k = 0; k < 3; k++) {
        const a = m.points[f[k]], b = m.points[f[(k + 1) % 3]];
        if ((a[2] > z) !== (b[2] > z)) { const t = (z - a[2]) / (b[2] - a[2]); hit.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
      }
      if (hit.length !== 2) return;
      const p = hit[0][1] < hit[1][1] ? hit : [hit[1], hit[0]];
      for (let j = Math.max(0, Math.ceil((p[0][1] - g.y0) / g.cell - 0.5)); j < g.ny; j++) {
        const y = g.y0 + (j + 0.5) * g.cell;
        if (y >= p[1][1]) break;
        if (y >= p[0][1]) rows[j].push(p[0][0] + (y - p[0][1]) / (p[1][1] - p[0][1]) * (p[1][0] - p[0][0]));
      }
    });
    rows.forEach((x, j) => {
      x.sort((a, b) => a - b);
      for (let k = 0; k + 1 < x.length; k += 2) for (let i = Math.max(0, Math.ceil((x[k] - g.x0) / g.cell - 0.5)); i < g.nx && g.x0 + (i + 0.5) * g.cell < x[k + 1]; i++) mark[i + g.nx * j] = 1;
    });
  }
  const grid = (X, Y, cell) => { const nx = 2 * Math.ceil(X / cell), ny = 2 * Math.ceil(Y / cell); return { nx: nx, ny: ny, cell: cell, x0: -nx * cell / 2, y0: -ny * cell / 2 }; };

  // shortest ways over the free cells, also across the corners; dist in µm, Infinity where nothing arrives
  function spread(g, free, seeds) {
    const dist = new Float32Array(g.nx * g.ny).fill(Infinity), step = g.cell, buckets = [], q = step / 4;
    const push = (i, d) => { if (d < dist[i] - 1e-4) { dist[i] = d; const b = Math.floor(d / q); (buckets[b] = buckets[b] || []).push(i); } };
    seeds.forEach((i) => push(i, 0));
    for (let b = 0; b < buckets.length; b++) {
      const list = buckets[b] || [];
      for (let k = 0; k < list.length; k++) {
        const c = list[k], x = c % g.nx, y = (c - x) / g.nx, d = dist[c];
        if (Math.floor(d / q) !== b) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const u = x + dx, w = y + dy, i = u + g.nx * w;
          if ((!dx && !dy) || u < 0 || w < 0 || u >= g.nx || w >= g.ny || !free[i]) continue;
          if (dx && dy && !(free[c + dx] && free[c + dx * 0 + dy * g.nx])) continue;   // not through a corner
          push(i, d + step * (dx && dy ? Math.SQRT2 : 1));
        }
      }
      buckets[b] = null;
    }
    return dist;
  }

  /* Where does each liquid go? The solid parts are cut at one height; from the mouth of each tunnel the
     free cells are searched. A liquid is held where the block is above it, or between two walls nearer
     than 35 µm; elsewhere it does not count as part of the base. Nothing here is typed in by hand.
     z: height of the cut (just below the block by default). */
  function flood(d, options) {
    const o = Object.assign({ cell: 0.5, z: d.block.z0 - 1, held: 35 }, options || {}), R = d.block.radius;
    const far = Math.max.apply(null, d.doors.map((q) => Math.max.apply(null, q.at.map((p) => Math.abs(p[1])))));
    const g = grid(R + 6, Math.max(R, far) + 6, o.cell), n = g.nx * g.ny, solid = new Uint8Array(n), free = new Uint8Array(n);
    d.parts.forEach((p) => { if (p.kind !== "block") slice(p.mesh, o.z, g, solid); });
    const max = o.held / o.cell;
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) { const x = g.x0 + (i + 0.5) * g.cell, y = g.y0 + (j + 0.5) * g.cell; if (!solid[i + g.nx * j] && x * x + y * y < R * R) free[i + g.nx * j] = 1; }
    const between = (a, b, at) => { for (let k = 0; k < b; k++) { let s = -1; for (let i = 0; i < a; i++) if (solid[at(i, k)]) { if (s >= 0 && i - s - 1 <= max) for (let t = s + 1; t < i; t++) free[at(t, k)] = 1; s = i; } } };
    between(g.nx, g.ny, (i, k) => i + g.nx * k); between(g.ny, g.nx, (i, k) => k + g.nx * i);
    const cellAt = (x, y) => { const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((y - g.y0) / g.cell); return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? -1 : i + g.nx * j; };
    const out = { grid: g, solid: solid, z: o.z, dist: {}, reach: {}, area: {}, channels: null, count: { A: 0, B: 0, mixed: 0, closed: 0, dry: 0 }, top: d.block.z0, radius: R };
    ["A", "B"].forEach((side) => {
      const door = d.doors.find((q) => q.side === side), seeds = door ? door.at.map((p) => cellAt(p[0], p[1])).filter((i) => i >= 0 && free[i]) : [];
      const dist = spread(g, free, seeds);
      let area = 0, reach = 0;
      dist.forEach((v) => { if (v < Infinity) { area += g.cell * g.cell; reach = Math.max(reach, v); } });
      out.dist[side] = dist; out.area[side] = area; out.reach[side] = reach;
    });
    out.channels = d.channels.map((c) => {
      const at = { A: Infinity, B: Infinity }; let open = 0, all = 0;
      for (let ring = 0; ring < 3; ring++) for (let k = 0; k < (ring ? 12 : 1); k++) {
        const r = c.radius * ring / 2 * 0.92, i = cellAt(c.x + r * Math.cos(k * Math.PI / 6), c.y + r * Math.sin(k * Math.PI / 6));
        all++; if (!solid[i]) open++;
        at.A = Math.min(at.A, out.dist.A[i]); at.B = Math.min(at.B, out.dist.B[i]);
      }
      const gets = at.A < Infinity && at.B < Infinity ? "mixed" : at.A < Infinity ? "A" : at.B < Infinity ? "B" : open ? "dry" : "closed";
      out.count[gets]++;
      return Object.assign({}, c, { liquid: gets, open: open / all, arrives: at });
    });
    return out;
  }

  /* Outside the base a liquid creeps along the foot of an upright wall. It goes on as long as the wall
     beside it is high enough; a ramp that falls to the glass leaves it nothing to follow. This rule and
     its two numbers are chosen by us, to draw what the thesis describes (p. 31 to 35).
     Starts beside a bar on the side of liquid A and asks whether the other side of the bar is reached. */
  function creep(d, options) {
    const o = Object.assign({ cell: 1, near: 4, high: 5 }, options || {}), g = grid(Math.max(d.bounds[1][0], 60) + 10, Math.max(d.bounds[1][1], 60) + 10, o.cell), n = g.nx * g.ny;
    const h = new Float32Array(n), free = new Uint8Array(n);
    d.parts.forEach((p) => { if (p.kind !== "block" && p.kind !== "floor") heights(p.mesh, g, h); });
    const k = Math.ceil(o.near / o.cell);
    for (let j = k; j < g.ny - k; j++) for (let i = k; i < g.nx - k; i++) {
      if (h[i + g.nx * j] > 0) continue;
      let top = 0;
      for (let b = -k; b <= k; b++) for (let a = -k; a <= k; a++) if (a * a + b * b <= k * k) top = Math.max(top, h[i + a + g.nx * (j + b)]);
      if (top >= o.high) free[i + g.nx * j] = 1;
    }
    const at = (x, y) => Math.floor((x - g.x0) / g.cell) + g.nx * Math.floor((y - g.y0) / g.cell);
    const from = [d.bar[0], d.bar[1] + 1.5 * o.cell], to = [d.bar[0], -d.bar[1] - 1.5 * o.cell], dist = spread(g, free, [at(from[0], from[1])]);
    const way = dist[at(to[0], to[1])];
    return { grid: g, height: h, dist: dist, from: from, to: to, around: way < Infinity, way: way };
  }
  function heights(m, g, h) {
    m.faces.forEach((f) => {
      const a = m.points[f[0]], b = m.points[f[1]], c = m.points[f[2]], A = turn(a, b, c);
      if (A <= 1e-9) return;
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0], c[0]) - g.x0) / g.cell)), i1 = Math.min(g.nx - 1, Math.ceil((Math.max(a[0], b[0], c[0]) - g.x0) / g.cell));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1], c[1]) - g.y0) / g.cell)), j1 = Math.min(g.ny - 1, Math.ceil((Math.max(a[1], b[1], c[1]) - g.y0) / g.cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const p = [g.x0 + (i + 0.5) * g.cell, g.y0 + (j + 0.5) * g.cell], u = turn(b, c, p) / A, v = turn(c, a, p) / A, w = 1 - u - v;
        if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) h[i + g.nx * j] = Math.max(h[i + g.nx * j], u * a[2] + v * b[2] + w * c[2]);
      }
    });
  }

  /* The liquid as a mesh: everything that lies at most `reach` µm of way from the mouth of the tunnel.
     It reaches half a cell into the walls, so that no gap shows. dist: the way for each point, for a
     page that wants to build the mesh once and let a shader draw the front. options: z0, z1 (from the
     glass to the block), first: true (only where this liquid arrives before the other: without the wall). */
  function liquid(f, side, reach, options) {
    const o = Object.assign({ z0: 0, z1: f.top }, options || {}), g = f.grid, src = f.dist[side], lim = reach === undefined || reach === null ? Infinity : reach;
    const own = o.first ? src.map((v, i) => v <= f.dist[side === "A" ? "B" : "A"][i] ? v : Infinity) : src, D = new Float32Array(own), points = [], tris = [], way = [], known = new Map();
    // one cell into the solid parts, never into free space
    for (let j = 1; j < g.ny - 1; j++) for (let i = 1; i < g.nx - 1; i++) {
      const c = i + g.nx * j; if (!f.solid[c]) continue;
      let v = Infinity;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v = Math.min(v, own[c + a + g.nx * b] + g.cell * Math.hypot(a, b));
      D[c] = v;
    }
    const pt = (key, x, y, d) => { if (!known.has(key)) { known.set(key, points.push([x, y]) - 1); way.push(d); } return known.get(key); };
    const corner = (c) => { const i = c % g.nx, j = (c - i) / g.nx; return pt(c * 3, g.x0 + (i + 0.5) * g.cell, g.y0 + (j + 0.5) * g.cell, D[c]); };
    // the point on the edge from an inside corner a to an outside corner b
    const edge = (a, b) => {
      const lo = Math.min(a, b), hi = Math.max(a, b), xa = a % g.nx, ya = (a - xa) / g.nx, xb = b % g.nx, yb = (b - xb) / g.nx;
      let t = D[b] === Infinity ? 0.5 : (lim - D[a]) / (D[b] - D[a]);
      if (D[b] === Infinity) {   // at the open rim of the block: end on its circle
        const r = (i, j) => Math.hypot(g.x0 + (i + 0.5) * g.cell, g.y0 + (j + 0.5) * g.cell), ra = r(xa, ya), rb = r(xb, yb);
        if (ra <= f.radius && rb > f.radius) t = (f.radius - ra) / (rb - ra);
      }
      const u = Math.min(0.98, Math.max(0.02, t));
      return pt(lo * 3 + (hi - lo === 1 ? 1 : 2), g.x0 + (xa + u * (xb - xa) + 0.5) * g.cell, g.y0 + (ya + u * (yb - ya) + 0.5) * g.cell, Math.min(lim, D[a] + g.cell * u));
    };
    for (let j = 0; j < g.ny - 1; j++) for (let i = 0; i < g.nx - 1; i++) {
      const c = i + g.nx * j, q = [c, c + 1, c + 1 + g.nx, c + g.nx], inn = q.map((k) => D[k] <= lim && D[k] < Infinity), many = inn.filter(Boolean).length;
      if (!many) continue;
      const fan = (list) => { for (let k = 1; k < list.length - 1; k++) tris.push([list[0], list[k], list[k + 1]]); };
      if (many === 2 && inn[0] === inn[2]) {   // two corners across from each other: two separate triangles
        q.forEach((a, k) => { if (inn[k]) fan([corner(a), edge(a, q[(k + 1) % 4]), edge(a, q[(k + 3) % 4])]); });
        continue;
      }
      const list = [];
      q.forEach((a, k) => { const m = (k + 1) % 4; if (inn[k]) list.push(corner(a)); if (inn[k] !== inn[m]) list.push(inn[k] ? edge(a, q[m]) : edge(q[m], a)); });
      fan(list);
    }
    const mesh = thick(points, tris, o.z0, o.z1);
    mesh.dist = way.concat(way);
    return mesh;
  }

  function column(c, z0, z1, radius) {
    return upright(arc(radius || c.radius, 0, 2 * Math.PI, 24).slice(0, -1).map((p) => [p[0] + c.x, p[1] + c.y]), z0, z1);
  }

  // ================================================================ 6. for the pages and for Blender
  /* Flat faces keep sharp edges; faces that meet at less than `crease` degrees are shaded as one round
     surface. Gives plain arrays: position, normal (three numbers per corner). */
  function shaded(m, crease) {
    const lim = Math.cos((crease === undefined ? 30 : crease) * Math.PI / 180), at = m.points.map(() => []), N = [];
    m.faces.forEach((f, i) => {
      const a = m.points[f[0]], b = m.points[f[1]], c = m.points[f[2]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1;
      N.push([n[0] / l, n[1] / l, n[2] / l, l]); f.forEach((p) => at[p].push(i));
    });
    const position = new Float32Array(m.faces.length * 9), normal = new Float32Array(m.faces.length * 9);
    m.faces.forEach((f, i) => f.forEach((p, k) => {
      const s = [0, 0, 0], own = N[i];
      at[p].forEach((j) => { const q = N[j]; if (q[0] * own[0] + q[1] * own[1] + q[2] * own[2] >= lim) for (let c = 0; c < 3; c++) s[c] += q[c] * q[3]; });
      const l = Math.hypot(s[0], s[1], s[2]) || 1;
      for (let c = 0; c < 3; c++) { position[i * 9 + k * 3 + c] = m.points[p][c]; normal[i * 9 + k * 3 + c] = s[c] / l; }
    }));
    return { position: position, normal: normal };
  }
  function geometry(THREE, m, crease) {
    const s = shaded(m, crease), geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(s.position, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(s.normal, 3));
    if (m.dist) { const w = new Float32Array(m.faces.length * 3); m.faces.forEach((f, i) => f.forEach((p, k) => { w[i * 3 + k] = m.dist[p]; })); geo.setAttribute("way", new THREE.Float32BufferAttribute(w, 1)); }
    return geo;
  }
  // Wavefront OBJ, one object per part, z up, 1 unit = 1 µm. list: [{ id, mesh }]
  function obj(list) {
    const L = ["# Infiltration base, rebuilt after " + SOURCE.text, "# 1 unit = 1 micrometre, z up. Sizes and their sources: assets/lab/BASE.md"];
    let n = 1;
    (list.parts || list).forEach((p) => {
      L.push("o " + p.id);
      p.mesh.points.forEach((q) => L.push("v " + q.map((c) => +c.toFixed(4)).join(" ")));
      p.mesh.faces.forEach((f) => L.push("f " + f.map((i) => i + n).join(" ")));
      n += p.mesh.points.length;
    });
    return L.join("\n") + "\n";
  }

  const api = { version: "1.0", source: SOURCE, status: STATUS, versions: VERSIONS, patterns: PATTERNS, main: "V4b",
    successNote: "The thesis does not say how many samples stand behind the success rates.",
    sizes: sizes, design: design, flood: flood, creep: creep, liquid: liquid, column: column, volume: volume, shaded: shaded, geometry: geometry, obj: obj };
  if (node) module.exports = api; else root.DLWBase = api;
})(typeof window !== "undefined" ? window : globalThis);
