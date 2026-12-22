// Dose surface of a showcase entry, computed by the site's own print simulator (assets/lab/sim.js).
//   node tools/blender/field.js <id> [--cell 0.06] [--margin 0.7] [--until 1] [--out <folder>]
// cell:   target grid spacing in µm (x, y and z)
// until:  part of the job time that has been written (0..1); below 1 the structure is unfinished
// job:    a file { id, title, script, sim } to use instead of the showcase entry <id>
// Writes <out>/<id>.f32 (net dose over the dose that hardens; x fastest) and <out>/<id>.json.
// What the developer washes away (not joined to the substrate) is set below the threshold; the
// dose around the kept parts is left as it is, so that the surface "dose = 1" lies between the samples.
"use strict";
const fs = require("fs"), path = require("path");
const assets = path.join(__dirname, "..", "..", "assets");
global.window = {};
require(path.join(assets, "showcase-data.js"));
const GWL = require(path.join(assets, "lab", "gwl.js")), Sim = require(path.join(assets, "lab", "sim.js"));

const id = process.argv[2];
const opt = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i < 0 ? fallback : process.argv[i + 1]; };
const jobFile = opt("job", "");     // { id, title, script, sim } instead of a showcase entry (modules.js writes it)
const entry = jobFile ? JSON.parse(fs.readFileSync(jobFile, "utf8")) : global.window.DLW_SHOWCASE.entries.find(e => e.id === id);
if (!entry) { console.error("no entry " + id + "; there are: " + global.window.DLW_SHOWCASE.entries.map(e => e.id).join(", ")); process.exit(1); }
const cell = +opt("cell", 0.06), margin = +opt("margin", 0.7), until = +opt("until", 1);
const out = path.resolve(opt("out", path.join(__dirname, "cache"))), name = opt("name", id);

const job = Sim.plan(GWL.run(entry.script, { files: entry.files }).events, Object.assign({}, entry.sim));
const b = job.bounds, zm = +opt("zmargin", margin);
const box = [[b[0][0] - margin, b[0][1] - margin, 0], [b[1][0] + margin, b[1][1] + margin, b[1][2] + zm]];
const cells = [0, 1, 2].map(i => Math.ceil((box[1][i] - box[0][i]) / cell) + 1);
const t0 = Date.now(), field = Sim.field(job, { box, cells });
const end = until >= 1 ? Infinity : job.duration * until;
while (!field.addUntil(end, 2000).done);
const dev = Sim.develop(field, { substrateZ: 0 }), dose = new Float32Array(field.data);
for (let i = 0; i < dose.length; i++) if (dev.washed[i] > 0) dose[i] = 0.9;

// where the focus is at that moment
let focus = null;
for (const s of job.segments || []) if (s.t0 <= end) { const u = Math.min(1, (end - s.t0) / (s.t1 - s.t0)); focus = s.a.map((v, i) => v + (s.b[i] - v) * u); }
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, name + ".f32"), Buffer.from(dose.buffer));
const info = { id, title: entry.title, dims: field.dims, box: field.box, cell: field.cell, until, focus, sim: entry.sim,
  na: job.objective && job.objective.na, n: (job.resist && job.resist.n) || null, stats: dev.stats, seconds: (Date.now() - t0) / 1000 };
fs.writeFileSync(path.join(out, name + ".json"), JSON.stringify(info));
console.log(name, info.dims.join("x"), "kept µm³", dev.stats.keptVolume.toFixed(2), "washed", dev.stats.washedVolume.toFixed(2), "s", info.seconds);
