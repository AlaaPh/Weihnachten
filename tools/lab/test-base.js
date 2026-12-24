// node tools/lab/test-base.js                    tests of the infiltration base (assets/lab/base.js)
// node tools/lab/test-base.js --export <folder>  writes the parts as OBJ and the numbers as JSON, for Blender
//
//  1. the table: every size has a source mark; the sizes of the two-liquid base are the ones agreed;
//  2. the meshes: closed, facing outwards, as large as the table says (measured on the meshes);
//  3. the parts together: joints overlap, nothing stands in a room, a tunnel or an open channel;
//  4. the way of the liquid, found from the meshes: 26 + 26 channels and 13 empty; without the wall
//     everything mixes; with one hole cut into the ring the search notices it;
//  5. the ends of the bars: a cross or a stop tip stops a creeping liquid, a blunt end does not;
//  6. the patterns: checkerboard, closed rows, island;
//  7. the liquid as a mesh, the export.
// Final line: "N passed, 0 failed".
"use strict";
const fs = require("fs"), path = require("path");
const B = require(path.resolve(__dirname, "..", "..", "assets", "lab", "base.js"));

const out = process.argv.indexOf("--export");
if (out > 0) {
  const dir = path.resolve(process.argv[out + 1] || "."), jobs = [["base", "V4b", {}], ["base-cut", "V4b", { cut: true }]];
  B.versions.forEach((v) => { if (v.id !== "V4b" && v.id !== "V5") jobs.push([v.id, v.id, {}]); });
  B.patterns.forEach((p) => jobs.push(["V5-" + p.id, "V5", { pattern: p.id }]));
  fs.mkdirSync(dir, { recursive: true });
  jobs.forEach(([name, id, o]) => {
    const d = B.design(id, o), f = B.flood(d), liquids = [];
    ["A", "B"].forEach((s) => { if (f.area[s]) liquids.push({ id: "liquid" + s, mesh: B.liquid(f, s) }); });
    fs.writeFileSync(path.join(dir, name + ".obj"), B.obj(d.parts.concat(liquids)));
    fs.writeFileSync(path.join(dir, name + ".json"), JSON.stringify({ source: B.source, version: id, options: d.options, size: d.size, block: d.block, sizes: d.table, parts: d.parts.map((p) => ({ id: p.id, kind: p.kind, order: p.order })), channels: f.channels.map((c) => ({ number: c.number, x: c.x, y: c.y, radius: c.radius, liquid: c.liquid })) }, null, 1));
    console.log("wrote " + name + ".obj, " + name + ".json   " + d.size.map((v) => v.toFixed(0)).join(" x ") + " µm");
  });
  process.exit(0);
}

let passed = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) passed++; else failed++;
  console.log((cond ? "ok      " : "FAILED  ") + name + (extra === undefined ? "" : "   " + (typeof extra === "string" ? extra : JSON.stringify(extra))));
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 1e-6 : tol);

function openEdges(m) {
  const e = new Map(); let bad = 0;
  m.faces.forEach((f) => { for (let k = 0; k < 3; k++) { const q = f[k] + "_" + f[(k + 1) % 3]; e.set(q, (e.get(q) || 0) + 1); } });
  e.forEach((n, q) => { const [a, b] = q.split("_"); if (n !== 1 || e.get(b + "_" + a) !== 1) bad++; });
  return bad;
}
// is a point inside a mesh? counts the faces above it (independent of the search in base.js)
function inside(m, x, y, z) {
  let n = 0;
  x += 1.23e-5; y += 2.71e-5;
  m.faces.forEach((f) => {
    const a = m.points[f[0]], b = m.points[f[1]], c = m.points[f[2]], s = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
    const u = s(b, c), v = s(c, a), w = s(a, b);
    if (!((u > 0 && v > 0 && w > 0) || (u < 0 && v < 0 && w < 0))) return;
    if ((u * a[2] + v * b[2] + w * c[2]) / (u + v + w) > z) n++;
  });
  return n % 2 === 1;
}
const part = (d, id) => d.parts.find((p) => p.id === id);
const solid = (d, x, y, z, not) => d.parts.filter((p) => p.kind !== not && inside(p.mesh, x, y, z)).map((p) => p.id);
const box = (m) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; m.points.forEach((p) => p.forEach((c, i) => { lo[i] = Math.min(lo[i], c); hi[i] = Math.max(hi[i], c); })); return [lo, hi]; };

/* ---- 1. the table */
{
  B.versions.forEach((v) => (v.id === "V5" ? B.patterns.map((p) => p.id) : [null]).forEach((p) => {
    const t = B.sizes(v.id, p), keys = t.map((r) => r.key);
    ok(t.every((r) => ["text", "figure", "chosen"].includes(r.status) && (r.status === "chosen" ? r.page === null : r.page >= 22 && r.page <= 48) && r.name.length > 5 && (r.status !== "figure" || /Fig\. \d+|Fig\.|bar ends|photos/.test(r.note))) && new Set(keys).size === keys.length,
      v.id + (p ? " " + p : "") + ": every size is marked once, with a page when it comes from the thesis", t.length + " sizes");
  }));
  const S = {}; B.sizes("V4b").forEach((r) => { S[r.key] = [r.value, r.status, r.page]; });
  const agreed = { ringHeight: [20, "text", 35], crossHeight: [30, "text", 37], crossWidth: [30, "text", 37], diameters: [[1, 2, 3, 4, 5], "text", 26],
    ringOuter: [50, "figure", 35], ringInner: [40, "chosen", null], opening: [25, "figure", 35], wall: [11, "figure", 35], flank: [34, "figure", 36], barWidth: [20, "figure", 36], barHeight: [20, "figure", 36],
    tipLength: [52, "figure", 36], tipHeight: [40, "figure", 36], crossAt: [250, "figure", 36], crossLength: [100, "figure", 36], crossRamp: [40, "figure", 36], tunnelEnd: [230, "figure", 37], tunnelWall: [10, "figure", 37],
    tunnelHeight: [20, "chosen", null], sideAt: [200, "figure", 37], sideWidth: [16, "figure", 37], sideFlat: [15, "figure", 37], sideRamp: [37, "figure", 37], blockRadius: [50, "figure", 26], blockHeight: [175, "figure", 27], overlap: [3, "figure", 36] };
  Object.keys(agreed).forEach((k) => ok(JSON.stringify(S[k]) === JSON.stringify(agreed[k]), "V4b " + k, S[k]));
  const md = fs.readFileSync(path.resolve(__dirname, "..", "..", "assets", "lab", "BASE.md"), "utf8");
  ok(B.sizes("V4b").every((r) => md.includes("| `" + r.key + "` | " + [].concat(r.value).join(", ") + " | " + r.name + " | " + r.status + (r.page ? ", p. " + r.page : "") + " |")), "the table in BASE.md is the table of base.js");
  ok(JSON.stringify(B.versions.map((v) => v.success)) === "[null,30,80,90,80,90,100]" && /how many samples/.test(B.successNote), "success rates of the story, with the note on the missing number of samples");
}

/* ---- 2. the meshes */
const all = [];
B.versions.forEach((v) => (v.id === "V5" ? B.patterns.map((p) => p.id) : [undefined]).forEach((pattern) => [{}, { wall: false }, { crosses: false }, { cut: true }].forEach((o) => all.push(B.design(v.id, Object.assign({ pattern: pattern }, pattern ? {} : { pattern: "checkerboard" }, o))))));
{
  let bad = [], flat = [];
  all.forEach((d) => d.parts.forEach((p) => {
    if (openEdges(p.mesh) || !(B.volume(p.mesh) > 0) || p.mesh.points.some((q) => q.some((c) => !isFinite(c)))) bad.push(d.version + " " + p.id);
    if (p.mesh.points.some((q) => q[2] < -1e-9) || (p.kind !== "block" && !near(box(p.mesh)[0][2], 0))) flat.push(d.version + " " + p.id);
  }));
  ok(!bad.length, "every part of all " + all.length + " designs is a closed body that faces outwards", bad.join(", "));
  ok(!flat.length, "every part of the base stands on the glass", flat.join(", "));
}
const d = B.design();
{
  ok(d.version === "V4b" && near(d.size[0], 610) && near(d.size[1], 460) && near(d.size[2], 192), "two-liquid base: 610 x 460 µm, 192 high", d.size);
  const r = box(part(d, "ring").mesh), c = box(part(d, "cross+x").mesh), b = box(part(d, "bar+x").mesh), t = box(part(d, "tunnel+y1").mesh), k = box(part(d, "block").mesh);
  ok(near(r[1][2], 20) && near(r[1][0], 84) && near(r[1][1], 80), "ring: 20 high, flank to x = 84, slanted joints to y = 80");
  ok(near(c[0][0], 195) && near(c[1][0], 305) && near(c[0][1], -50) && near(c[1][1], 50) && near(c[1][2], 30), "cross: x from 195 to 305, 100 across, 30 high");
  ok(near(b[0][0], 84 - 13 - 20 * 34 / 23, 0.01) && near(b[1][0], 195 + 13 + 20 * 40 / 30, 0.01) && near(b[1][2], 40) && near(b[1][1], 10), "bar: 20 wide, both ends lean over the part below, 40 high at the block", [b[0][0].toFixed(1), b[1][0].toFixed(1)]);
  ok(near(t[0][0], 7.5) && near(t[1][0], 69.5) && near(t[0][1], 45) && near(t[1][1], 230) && near(t[1][2], 20), "tunnel wall: from y = 45 to 230, stop tip to x = 69.5");
  ok(near(k[0][2], 17) && near(k[1][2], 192) && near(k[1][0], 50, 0.05), "block: radius 50, from 17 to 192");
  const n = 24, holes = d.channels.reduce((s, q) => s + n / 2 * Math.sin(2 * Math.PI / n) * q.radius * q.radius, 0), disc = 120 / 2 * Math.sin(2 * Math.PI / 120) * 2500;
  ok(near(B.volume(part(d, "block").mesh), (disc - holes) * 175, 1), "volume of the block: a cylinder without its 65 channels");
  ok(near(B.volume(part(B.design("V4b", { cut: true }), "block").mesh) * 2, B.volume(part(d, "block").mesh), 1), "the block cut open is exactly half of it");
  const arms = 30 * 30 * 30 + 0.5 * 30 * 30 * (40 + 40 + 35 + 35);
  ok(near(B.volume(part(d, "cross+x").mesh), arms, 1), "volume of the cross: a square block and four ramps");
  const s = {}; B.versions.forEach((v) => { s[v.id] = B.design(v.id).size; });
  ok(near(s.V1[0], 200) && near(s.V2[0], 400) && near(s.V3b[0], 500) && near(s.V4[0], 600) && near(s.V5[0], 740), "lengths of the story: 200, 400, 500, 600, 740 µm");
}

/* ---- 3. the parts together */
{
  const hits = [];
  for (let y = 0; y <= 228; y += 6) [-6.5, 0, 6.5].forEach((x) => [1, 10, 16].forEach((z) => [1, -1].forEach((s) => { if (y > 7 && solid(d, x, s * y, z).length) hits.push([x, s * y, z]); })));
  for (let a = 0; a < 360; a += 10) [15, 30, 38].forEach((r) => { const x = r * Math.cos(a * Math.PI / 180), y = r * Math.sin(a * Math.PI / 180); if (Math.abs(y) > 6 && solid(d, x, y, 10).length) hits.push([x, y, 10]); });
  ok(!hits.length, "rooms and tunnels are empty", hits.slice(0, 4));
  const shut = d.channels.filter((c) => [21, 60, 190].some((z) => solid(d, c.x, c.y, z).length));
  ok(!shut.length, "no part stands in a channel above the wall");
  ok(d.channels.every((c) => inside(part(d, "ring").mesh, c.x, c.y, 18) === (c.y === 0)), "only the middle row stands on the wall");
  let least = 1;
  d.channels.forEach((c) => [-1, 0, 1].forEach((i) => [-1, 0, 1].forEach((j) => { if (!i && !j) return; const e = d.channels.find((q) => q.column === c.column + i && q.row === c.row + j); if (e) least = Math.min(least, Math.hypot(e.x - c.x, e.y - c.y) - c.radius - e.radius); })));
  ok(least > 0.5, "polymer between all channels", least.toFixed(2) + " µm at least");
  const both = (a, b, x, y, z) => inside(part(d, a).mesh, x, y, z) && inside(part(d, b).mesh, x, y, z);
  const joint = [1, 5, 10, 15, 19].every((z) => both("ring", "bar+x", 84 - z * 34 / 23 - 6, 0, z) && both("cross+x", "bar+x", 195 + z * 4 / 3 + 6, 0, z));
  ok(joint, "bar and ring, bar and cross overlap at every height");
  ok([1, 5, 10, 15, 19].every((z) => both("ring", "tunnel+y1", 15, 80 - z * 1.5 - 2.5, z)), "tunnel wall and ring overlap at every height");
  ok(both("ring", "block", 45, 0, 18.5) && !both("ring", "block", 45, 0, 16) && both("bar+x", "block", 49, 0, 30), "block and ring overlap by 3 µm, the bar touches the block above");
  const clash = [];
  for (let x = -300; x <= 300; x += 5) for (let y = -230; y <= 230; y += 5) { const s = solid(d, x + 0.3, y + 0.2, 18.5); if (s.length > 1 && !s.some((id) => id === "ring" || id === "block") && !s.some((id) => id.startsWith("cross") && s.some((q) => q.startsWith("bar")))) clash.push(s.join("+")); }
  ok(!clash.length, "no parts run through each other where they should not", clash.slice(0, 3));
}

/* ---- 4. the way of the liquid */
{
  const same = (f, c) => JSON.stringify(f.count) === JSON.stringify(Object.assign({ A: 0, B: 0, mixed: 0, closed: 0, dry: 0 }, c));
  [1, 5, 10, 16, 16.9].forEach((z) => ok(same(B.flood(d, { z: z }), { A: 26, B: 26, closed: 13 }), "with the wall, " + z + " µm above the glass: 26 A, 26 B, 13 empty"));
  const f = B.flood(d);
  ok(f.channels.every((c) => c.liquid === (c.y > 0 ? "A" : c.y < 0 ? "B" : "closed")), "liquid A comes from +y, B from -y, the row on the wall stays empty");
  const room = 17 * (Math.PI * 1600 / 2 - 5.5 * 80), g = f.grid; let open = 0;
  f.dist.A.forEach((v, i) => { const x = g.x0 + (i % g.nx + 0.5) * g.cell, y = g.y0 + (Math.floor(i / g.nx) + 0.5) * g.cell; if (v < Infinity && x * x + y * y < 1600) open += 17 * g.cell * g.cell; });
  ok(near(open, room, 0.02 * room), "one half room holds about 35 000 µm³", Math.round(open));
  const w = B.flood(B.design("V4b", { wall: false }));
  ok(same(w, { mixed: 65 }) && w.reach.A > 400, "without the wall both liquids reach all 65 channels and mix", w.count);
  // the search must see a leak: a bar in place of the wall that is too short by 3 µm
  const gap = B.design("V4b", { wall: false }), leak = { points: [], faces: [] };
  const wall = (x1) => { const P = [[-45, -5.5], [x1, -5.5], [x1, 5.5], [-45, 5.5]]; leak.points = P.map((p) => [p[0], p[1], 0]).concat(P.map((p) => [p[0], p[1], 20])); leak.faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7]]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; leak.faces.push([i, j, j + 4], [i, j + 4, i + 4]); } };
  gap.parts.push({ id: "test", kind: "wall", order: 1, mesh: leak });
  wall(45); ok(same(B.flood(gap), { A: 26, B: 26, closed: 13 }), "a separate wall from ring to ring works as well");
  wall(37); ok(B.flood(gap).count.mixed === 52, "a wall that ends 3 µm before the ring: the search finds the gap and both liquids mix");
  ok(same(B.flood(B.design("V4")), { A: 26, B: 26, closed: 13 }) && same(B.flood(B.design("V3a")), { A: 26, B: 26, closed: 13 }), "V3a and V4 also separate 26 and 26");
  const one = B.flood(B.design("V1"));
  ok(one.count.A > 0 && one.count.B === 0 && one.channels.every((c) => c.liquid !== "A" || (c.x > 0 && c.y > 0)), "V1: one quarter is reached, one liquid", one.count);
}

/* ---- 5. the ends of the bars */
{
  const round = (v, o) => B.creep(B.design(v, o)).around;
  ok(round("V1") && round("V2"), "V1 and V2: the liquid creeps round the blunt ends");
  ok(!round("V3a") && !round("V3b") && !round("V4") && !round("V4b") && !round("V5"), "stop tip and crosses end its way");
  ok(round("V3a", { crosses: false }) && round("V3b", { crosses: false }) && round("V4", { crosses: false }) && round("V4b", { crosses: false }) && round("V5", { crosses: false }), "without them it runs round the bar again");
  ok([3, 4, 5].every((n) => [4, 5, 7].every((h) => !B.creep(d, { near: n, high: h }).around && B.creep(B.design("V4b", { crosses: false }), { near: n, high: h }).around)), "the answer does not hang on the two numbers chosen for the rule");
  ok(JSON.stringify(B.flood(B.design("V4b", { crosses: false })).count) === JSON.stringify(B.flood(d).count), "the crosses change nothing inside the base");
}

/* ---- 6. the patterns */
{
  const get = (p, o) => B.flood(B.design("V5", Object.assign({ pattern: p }, o)));
  const c = get("checkerboard"), r = get("rows"), i = get("island");
  ok(c.count.A === 28 && c.count.B === 28 && c.channels.every((q) => (q.liquid === "A") === ((q.row + q.column) % 2 === 0)), "checkerboard: 28 and 28, neighbours always differ", c.count);
  const line = r.channels.filter((q) => q.row === 0).map((q) => q.liquid[0]).join("");
  ok(r.count.closed === 30 && line === "AcBcAcBcAcBcA" && r.channels.every((q) => q.liquid === r.channels[q.column].liquid), "closed rows: every second row empty, the open ones in turn", line);
  const pic = [0, 1, 2, 3, 4].map((m) => i.channels.filter((q) => q.row === m).map((q) => q.liquid[0]).join(""));
  ok(i.count.A === 24 && i.count.B === 20 && i.count.closed === 21 && pic[4] === "cccAAAAAAcccc" && pic[2] === "BBcAAAAAAcBBB" && pic[0] === "BBccccccccBBB", "island: one liquid in the middle, the other on three sides", pic.join(" "));
  ok(["checkerboard", "rows", "island"].every((p) => { const f = get(p, { wall: false }); return f.count.mixed === f.channels.length; }), "without the pattern everything mixes");
  ok([c, r, i].every((f) => f.channels.every((q) => q.liquid === "closed" ? q.open === 0 : q.open === 1)), "every channel is fully open or fully closed");
}

/* ---- 7. the liquid as a mesh, the export */
{
  const f = B.flood(d), a = B.liquid(f, "A"), half = B.liquid(f, "A", 100), b = box(half);
  ok(!openEdges(a) && !openEdges(half) && B.volume(a) > f.area.A * 17 && B.volume(a) < f.area.A * 17 * 1.12, "the liquid is a closed body that fills the room", Math.round(B.volume(a)));
  ok(near(b[0][1], 229 - 100, 1) && a.dist.length === a.points.length && Math.max.apply(null, half.dist) <= 100.001, "it can be drawn up to a chosen length of way", b[0][1].toFixed(1));
  const w = B.flood(B.design("V4b", { wall: false })), A = box(B.liquid(w, "A", null, { first: true })), C = box(B.liquid(w, "B", null, { first: true }));
  ok(A[0][1] > -2 && C[1][1] < 2, "without the wall each liquid can be drawn up to where they meet");
  ok(B.patterns.every((p) => ["A", "B"].every((s) => !openEdges(B.liquid(B.flood(B.design("V5", { pattern: p.id })), s)))), "the liquids between the pattern walls are closed bodies");
  ok(!openEdges(B.column(d.channels[0], 16, 100)) && near(box(B.column(d.channels[0], 16, 100))[1][2], 100), "the liquid in one channel");
  const text = B.obj(d), count = (c) => (text.match(new RegExp("^" + c + " ", "gm")) || []).length;
  ok(count("o") === d.parts.length && count("v") === d.parts.reduce((s, p) => s + p.mesh.points.length, 0) && count("f") === d.parts.reduce((s, p) => s + p.mesh.faces.length, 0) && /TU Kaiserslautern, 2020/.test(text), "OBJ: every part, point and face");
  const s = B.shaded(part(d, "block").mesh);
  ok(s.normal.every((v) => isFinite(v)) && s.position.length === part(d, "block").mesh.faces.length * 9, "normals for the 3D stage");
}

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
