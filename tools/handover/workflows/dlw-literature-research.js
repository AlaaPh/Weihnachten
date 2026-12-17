export const meta = {
  name: 'dlw-literature-research',
  description: 'Research the direct-laser-writing literature of AG von Freymann (RPTU) and KIT, the GWL language of DeScribe, process data and physics models; verify every citation; fill gaps',
  phases: [
    { title: 'Search', detail: 'six finders, each on one body of knowledge' },
    { title: 'Verify', detail: 'one adversarial checker per finder file' },
    { title: 'Gaps', detail: 'a completeness critic, then targeted follow-ups' },
  ],
}

const OUT = '/tmp/claude-0/s/199096597615/scratchpad/research'

const COMMON = `
You are doing literature research for an open online course and training platform about direct laser writing (DLW; also called two-photon polymerization, 3D laser lithography, multi-photon lithography, 3D micro-printing). The course belongs to a university research group (AG von Freymann, physics, RPTU Kaiserslautern-Landau, formerly TU Kaiserslautern). Its readers are researchers, so everything must hold up against the primary literature.

Hard rules:
- Use web search and fetch pages. Prefer primary papers, publisher pages, arXiv, university repositories (theses), the Crossref API (https://api.crossref.org/works/<doi>) and manufacturer documentation.
- NEVER invent a citation, a DOI, a number or a command. An entry goes into your file only if you confirmed that the paper exists (at least via Crossref or the publisher page). For every entry record how far you got in "verified": "opened" (you read the full text), "abstract" (abstract or landing page only), "crossref" (metadata only), "secondary" (a statement taken from another source that cites it).
- Summaries are in YOUR OWN WORDS, two or three sentences, plain English. Do not copy abstracts or figure captions.
- Numbers need a place: say where the number is from (abstract, section, figure) or that it comes from a secondary source.
- If sources disagree, give the range and say so. If you could not find something, say so in "open_questions" instead of guessing.
- Do not write into any git repository. Write ONLY the output file named below (create the directory if needed), as valid JSON (UTF-8). Check it parses (python3 -c "import json;json.load(open(PATH))") before you finish.
- Your final structured answer is a short report for the orchestrator, not for a human: counts and the most important findings.
`

const PAPER_SCHEMA_TEXT = `
Each paper entry is an object:
{ "id": "firstauthorYEARkeyword", "authors": ["A. B. Name", ...] (all authors if 8 or fewer, else the first three then "et al."), "title": "...", "journal": "...", "volume": "...", "pages": "first page or article number", "year": 2016, "doi": "10....", "url": "https://doi.org/...", "open_access": true|false|null,
  "group": "RPTU" | "KIT" | "other",
  "people": ["names of the group members this paper is associated with"],
  "topics": ["short tags, e.g. proximity, kinetics, aberration-correction, multi-foci, metal, topological-photonics, STED, dip-in, photoresist, metamaterial, photonic-crystal, speed, bio"],
  "summary": "2-3 sentences in your own words: what was done, and what it showed",
  "why_it_matters_for_a_learner": "1 sentence",
  "key_numbers": [ { "what": "...", "value": "...", "where": "abstract | Sec. 2 | Fig. 3 | secondary: <source>" } ],
  "structures": [ { "name": "...", "geometry": "precise enough to model it in 3D: shape, lattice, lattice constant, rod or wire width, height, number of periods, overall size", "material": "resist or metal", "writing": "objective, wavelength, power, speed, as far as given" } ],
  "course_modules": ["numbers of the course modules this supports, from: 1 what is DLW, 2 two-photon absorption, 3 voxel, 4 threshold, 5 photoresists, 6 setup, 7 galvo/piezo scanning, 8 slicing/hatching, 9 immersion/dip-in, 10 dose and proximity, 11 development, 12 shrinkage, 13 resolution, 14 structures and applications, 15 stitching, 16 safety"],
  "verified": "opened" | "abstract" | "crossref" | "secondary",
  "notes": "anything a careful reader should know (preprint differs, erratum, title spelling)" }
`

const RESULT = {
  type: 'object',
  properties: {
    file: { type: 'string' },
    entries: { type: 'number' },
    highlights: { type: 'array', items: { type: 'string' }, description: 'at most 10 lines: the findings the platform should build on' },
    open_questions: { type: 'array', items: { type: 'string' }, description: 'what you could not find or verify' },
  },
  required: ['file', 'entries', 'highlights', 'open_questions'],
}

const FINDERS = [
  {
    key: 'rptu',
    file: OUT + '/papers-rptu.json',
    prompt: COMMON + `
YOUR BODY OF KNOWLEDGE: the publications of AG von Freymann (Georg von Freymann; "Optical Technologies and Photonics", RPTU Kaiserslautern-Landau, before 2023 TU Kaiserslautern; also Fraunhofer ITWM) that concern direct laser writing / 3D micro-printing and the structures made with it.
The user named these people; confirm the exact spelling of each name from their papers: Georg von Freymann; "Christina Jurg" (probably Christina Jörg); Julian Hering (possibly Hering-Stratemeier); "Eric Weiler" (probably Erik H. Waller). Find the other group members who published on DLW too (look at the group's web pages and publication list, Google Scholar, ORCID, the university repository KLUEDO for theses).
Cover at least: the proximity effect and polymerization kinetics; multi-foci / spatial light modulators / beam shaping; aberration correction at high NA; STED-inspired or other super-resolution lithography; direct laser writing of metals (photoreduction, silver, gold, copper) and other non-polymer materials; photonic structures written by DLW (waveguide arrays, photonic topological insulators, Floquet systems, artificial gauge fields, quasicrystals, chiral photonic crystals, woodpiles); micro-optics; any method papers about the DLW setup itself; review articles and book chapters by the group; PhD theses of the group on DLW (title, year, URL). Aim for completeness: 40 or more papers if they exist. Also list earlier DLW papers that Georg von Freymann co-authored at Karlsruhe (with M. Wegener, M. Deubel and others) with "group": "KIT".
Write ${OUT}/papers-rptu.json as { "people": [ { "name": "...", "role": "...", "source": "url" } ], "papers": [ ... ], "theses": [ { "author", "title", "year", "url", "summary" } ] }.
` + PAPER_SCHEMA_TEXT,
  },
  {
    key: 'kit-method',
    file: OUT + '/papers-kit-method.json',
    prompt: COMMON + `
YOUR BODY OF KNOWLEDGE: the papers from Karlsruhe (KIT: groups of Martin Wegener, and collaborators such as C. Barner-Kowollik, M. Bastmeyer, E. Blasco; and the KIT spin-off Nanoscribe) that DEVELOPED the direct-laser-writing METHOD and machine. Not the applications (another researcher covers those).
Cover at least: the early Karlsruhe DLW setups; resolution and the two-photon Sparrow criterion; STED-inspired DLW (J. Fischer and others; depletion mechanisms; the resolution reached); dip-in laser lithography; galvo scanning and writing speed; the photoresists developed at KIT (photoinitiators such as DETC and 7-diethylamino-3-thenoylcoumarin, sensitive resists for fast printing, IP resists); polymerization kinetics, oxygen quenching, the Schwarzschild effect, the scaling of threshold with exposure time and repetition rate; in-situ temperature measurements; multi-focus and parallel printing (for example 3 x 3 foci and more); rapid printing of large metamaterials and the printing-rate versus voxel-size comparisons (Hahn, Kiefer, Mayer, Thiel, Wegener and others); two-step absorption instead of two-photon absorption; light-sheet 3D printing; multi-material printing with microfluidics; erasable and cleavable resists; stimulus-responsive ("4D") structures; in-situ diagnostics; the reviews and tutorials from the group (for example "3D laser nanoprinting" style reviews, Laser & Photonics Reviews 2013, Advanced Materials and Nature Reviews pieces) and the PhD theses that are open access at KIT (Fischer, Mueller, Thiel, Bückmann, Hahn, Kiefer, Mayer and others: title, year, URL). Aim for 50 or more papers.
For each paper put the numbers a simulator or a course needs into "key_numbers": wavelengths, pulse length, repetition rate, powers, objectives, voxel or line sizes, resolution, speeds, printing rates in voxels per second, threshold scaling exponents, temperatures.
Write ${OUT}/papers-kit-method.json as { "papers": [ ... ], "theses": [ { "author", "title", "year", "url", "summary" } ] }.
` + PAPER_SCHEMA_TEXT,
  },
  {
    key: 'structures',
    file: OUT + '/papers-structures.json',
    prompt: COMMON + `
YOUR BODY OF KNOWLEDGE: the STRUCTURES that were made by direct laser writing and became landmarks, with enough geometric detail that a programmer can rebuild each as a 3D model and as a writing script (points in space joined by lines). Focus on Karlsruhe (KIT, Wegener group and collaborators) and on Kaiserslautern (von Freymann group), then the most famous ones from elsewhere.
Cover at least: woodpile photonic crystals (rod spacing, c/a, number of layers, footprint); silicon inversion and double inversion; three-dimensional photonic quasicrystals (icosahedral); chiral and spiral photonic crystals; gold helix metamaterials as broadband circular polarizers (helix pitch, radius, wire thickness, lattice constant, number of pitches; how they were made: positive resist plus electroplating); carpet invisibility cloaks (woodpile with graded filling fraction); pentamode mechanical metamaterials (double-cone elements, lattice constant, connection diameters); auxetic and dilational metamaterials; chiral mechanical metamaterials with a twist; 3D cell scaffolds and two-component (protein-adhesive and protein-repellent) scaffolds; micro-optics such as multi-lens micro-objectives on fibres; photonic wire bonds; waveguide arrays and photonic topological insulators written by DLW (helical or curved waveguides in a honeycomb lattice: waveguide diameter, lattice constant, helix pitch and radius, length; how the waveguides are formed, for example by infiltrating a written inverse structure); metallic microstructures written directly; micro-robots and micro-swimmers; 4D/stimulus-responsive structures; large metamaterial crystals printed with many foci.
For each structure fill "structures" with real numbers from the paper (give the place). If a paper gives no number for a dimension, say "not stated" rather than estimating. Aim for 30 or more papers, each with at least one structure.
Write ${OUT}/papers-structures.json as { "papers": [ ... ] }.
` + PAPER_SCHEMA_TEXT,
  },
  {
    key: 'gwl',
    file: OUT + '/gwl.json',
    prompt: COMMON + `
YOUR BODY OF KNOWLEDGE: GWL ("General Writing Language"), the scripting language of Nanoscribe's 3D printers, which is edited and previewed in the program DeScribe. The platform will contain an educational simulator in which learners write GWL-style scripts (points in 3D space that are joined into lines by a write command, variables that start with a dollar sign, loops) and watch a simulated print. For that, the syntax and the meaning of the commands must be right.
Nanoscribe's own manual (NanoGuide) needs a login, so use what is public: university cleanroom wikis and manuals (EPFL CMi, Caltech KNI, Harvard CNS, UPenn Singh Center, Stanford SNF, Cornell CNF, UC Berkeley, Münster, OIST, DTU and others), PhD and master theses with GWL listings in the appendix, GitHub repositories that generate or parse GWL (search GitHub for "gwl nanoscribe", ".gwl", "GalvoScanMode", "ContinuousMode", "FindInterfaceAt", "PowerScaling", "PiezoScanMode", "var $"), journal supplementary files, and any public Nanoscribe material.
Find and document, each with at least one source URL and a confidence ("confirmed by two or more sources" / "one source" / "unsure"):
1. The basic data format: how points are written (x y z, units, an optional fourth column for power), how a line ends and is written ("Write"), comments (%), how separate lines and continuous polylines are told apart.
2. Variables and arithmetic: "var $x = ...", "local", "set", how variables are used in coordinates and commands, operators, functions (sin, cos, sqrt, ...), strings, "MessageOut".
3. Control flow: for ... to ... (step) ... end, while, if / else / end, "repeat", "include", how nesting works.
4. Writing parameters: LaserPower, ScanSpeed, PowerScaling, GalvoScanMode, PiezoScanMode, ContinuousMode, PulsedMode, ConnectPointsOn/Off, LineNumber, LineDistance, PointDistance, UpdateRate, ExposureTime, GalvoAcceleration, PiezoSettlingTime, GalvoSettlingTime, DefocusFactor, TiltCorrectionOn/Off, PerfectShape..., and others you find: units, typical values, defaults, what each does.
5. Coordinate system and motion: XOffset, YOffset, ZOffset, AddXOffset..., MoveStageX/Y, StageGotoX/Y, CenterStage, ZDrivePosition, AddZDrivePosition, PiezoGotoX/Y/Z, FindInterfaceAt, InvertZAxis (why and when: oil immersion versus dip-in), Wait, coordinate units (micrometres), the size of the piezo range and of the galvo field.
6. Text and helpers: WriteText, TextPositionX/Y/Z, TextFontSize, TextLaserPower, TimeStampOn, DebugModeOn, ShowParameter, CapturePicture, SaveMessages, NewStructure, Recalibrate.
7. How a job is organised: the *_job.gwl file, the *_data.gwl files produced by importing STL, includes; slicing distance and hatching distance; typical headers that DeScribe writes.
8. At least six complete, real example scripts (short): a single line, a line array with a power sweep (dose test), a woodpile, a helix or spiral, something with nested loops and variables, and a typical generated job file. Quote each with its source URL and a note on its licence if stated. Keep each quote short (the commands, not long comment blocks).
9. Typical numbers: LaserPower in percent and what 100 percent means in milliwatts for common systems, ScanSpeed units (µm/s), typical values for the 63x and 25x objectives, PowerScaling.
10. The mistakes beginners make and the error messages or behaviours that result (for example forgetting Write, units, InvertZAxis, exceeding the piezo range), where a source says so.
Write ${OUT}/gwl.json as { "basics": {...}, "commands": [ { "name", "syntax", "arguments", "units", "default", "meaning", "example", "sources": [urls], "confidence" } ], "examples": [ { "title", "code", "source", "licence_note", "what_it_makes" } ], "typical_values": [...], "beginner_mistakes": [...], "open_questions": [...] }. Aim for 60 or more commands.
`,
  },
  {
    key: 'process',
    file: OUT + '/process-data.json',
    prompt: COMMON + `
YOUR BODY OF KNOWLEDGE: the practical process data of direct laser writing, for a reference dashboard with tables and calculators. Every value needs a source URL (manufacturer data sheet or product page, a university facility manual, or a paper) and, where sources differ, the range.
1. Photoresists: Nanoscribe IP-Dip (and IP-Dip2), IP-S, IP-L 780, IP-G 780, IP-Q, IP-Visio, IP-PDMS, IP-n162; SU-8; OrmoComp and other ORMOCERs; SZ2080; PETA-based research resists (with DETC, Irgacure 369, Irgacure 819, ITX); positive resists used with DLW (AZ 9260, AZ 40XT, AZ MiR 701). For each: type (negative/positive, chemistry), state when written (liquid, gel, solid film), refractive index (unpolymerized and polymerized, at which wavelength), which objective and configuration it is meant for, typical feature size, developer and times, rinse, shrinkage, Young's modulus if known, notable properties (low fluorescence, biocompatible, elastic), typical slicing and hatching distances, typical laser power and scan speed.
2. Objectives used for DLW: 63x NA 1.4 oil/DiLL, 25x NA 0.8, 10x NA 0.3, 20x NA 0.5 air, 100x NA 1.4 oil: working distance, writing field diameter with galvo scanning, typical voxel width and height, immersion.
3. The machines: Nanoscribe Photonic Professional, GT, GT2, Quantum X (and its two-photon grayscale lithography), Quantum X align/shape/bio; other makers briefly (UpNano, Multiphoton Optics, Heidelberg Instruments MPO, Microlight3D, Femtika): laser wavelength, pulse length, repetition rate, average power available, scan speed, piezo range, stage travel and repeatability, minimum feature size and resolution as stated by the maker.
4. Substrates and preparation: glass cover slips (thickness, index), ITO-coated glass and why (interface finding in dip-in), fused silica, silicon; silanization for adhesion; how the interface is found.
5. Development and drying recipes: PGMEA and isopropanol times for the IP resists, mr-Dev 600, SU-8 developer, Novec/HFE rinses, critical point drying; UV post-curing.
6. Reference constants for calculators: wavelength, repetition rate, pulse length, pulse energy and peak intensity in the focus for typical average powers at NA 1.4 (show the calculation), the two-photon cross-section units (GM) and typical values for common initiators.
Write ${OUT}/process-data.json as { "resists": [...], "objectives": [...], "machines": [...], "substrates": [...], "recipes": [...], "constants": [...], "open_questions": [...] }, every item with "sources": [urls] and "confidence".
`,
  },
  {
    key: 'models',
    file: OUT + '/physics-models.json',
    prompt: COMMON + `
YOUR BODY OF KNOWLEDGE: the quantitative physics models of direct laser writing, for a real-time print simulator and for interactive plots. For each model give the equations in plain text (define every symbol and unit), realistic parameter values with sources, the range of validity, and what a simulator should do with it.
1. The focus at high NA: lateral and axial size of the intensity point-spread function for NA 1.4 at 780 nm in a medium of index 1.52 (full widths at half maximum from vectorial calculations or measurements), the squared PSF for two-photon exposure, Gaussian and Lorentzian approximations with fitted widths, how the sizes scale with wavelength and NA, the aspect ratio as a function of NA.
2. The threshold model and voxel size: dose D proportional to I^N * t, threshold dose, line width and height as functions of power and speed, measured data sets (line width versus power and speed for common resists), the dynamic range between polymerization threshold and damage (micro-explosions), typical values.
3. Exposure scaling and reciprocity: effective order of nonlinearity N for different photoinitiators and repetition rates, the Schwarzschild effect, threshold power versus exposure time or scan speed, with the numbers reported.
4. Polymerization kinetics models used in the DLW literature: rate equations with radical generation, oxygen inhibition and diffusion, the induction and "memory" behaviour, diffusion constants and times, how they explain the proximity effect in space and time (include the measurements from Kaiserslautern: Waller and von Freymann, Polymers 2016, and related work), degree of conversion versus dose (Raman measurements) and what conversion the developed structure needs to survive.
5. Resolution: the two-photon Sparrow criterion (lateral and axial), measured best line distances, what STED-inspired writing reaches.
6. Aberrations: how refractive-index mismatch degrades the focus with depth (spherical aberration: formula or rule of thumb, numbers for oil immersion into a resist of lower index), why dip-in avoids it, what aberration correction with a spatial light modulator achieves (include work from Kaiserslautern by Hering, Waller, von Freymann).
7. After writing: shrinkage as a function of dose (numbers), swelling, the elastic modulus as a function of dose, capillary forces during drying and the collapse criterion for high-aspect-ratio lines or pillars (elastocapillary formula with typical numbers).
8. Heat: temperature rise in the focus under normal conditions and when over-exposing.
9. Throughput: printing rate in voxels per second for the different approaches, and how print time follows from volume, hatching, slicing and scan speed (formula and a worked example).
Write ${OUT}/physics-models.json as { "models": [ { "id", "title", "equations": ["plain text"], "symbols": [ { "symbol", "meaning", "unit" } ], "parameters": [ { "name", "value", "unit", "source", "where" } ], "validity", "simulator_use", "sources": [ { "citation", "doi", "verified" } ] } ], "open_questions": [...] }.
`,
  },
]

const VERDICT = {
  type: 'object',
  properties: {
    file: { type: 'string' },
    checked: { type: 'number' },
    confirmed: { type: 'number' },
    corrected: { type: 'number' },
    removed: { type: 'number' },
    notes: { type: 'array', items: { type: 'string' }, description: 'at most 10 lines: the corrections that matter, and what stays unverified' },
  },
  required: ['file', 'checked', 'confirmed', 'corrected', 'removed', 'notes'],
}

function verifyPrompt(f) {
  return `
You are an adversarial fact-checker. Another researcher wrote the JSON file ${f.file} for an open course on direct laser writing whose readers are researchers. Assume it contains mistakes and try to find them. Do not trust the "verified" fields in it.

Do this:
1. Read the file. For every entry that cites a paper: fetch https://api.crossref.org/works/<doi> (or the publisher page) and compare authors, title, journal, volume, first page or article number, and year with the entry. Fix what differs. If the DOI does not exist or belongs to a different paper, search for the right one; if the paper cannot be found, REMOVE the entry.
2. For the statements and numbers that a course would build on (summaries, key numbers, geometry of structures, command syntax, parameter values, equations), check as many as you can against an independent source, the most consequential ones first: open the paper or a second source. Where you find a mistake, correct it and say where the right value is from. Where you cannot check, leave the entry but set its "verified" (or "confidence") to the weakest honest level and add a note.
3. Look for copied text: summaries must be in the author's own words, not the abstract. Rewrite any that are copied.
4. Check names: the spelling of every person's name against their papers.
5. Edit the file in place, keep it valid JSON (run python3 -c "import json;json.load(open('${f.file}'))"), and add a top-level field "verification": { "checked": n, "confirmed": n, "corrected": n, "removed": n, "notes": [...] }.

Rules: never invent a citation or a number; do not write anywhere except ${f.file}; do not touch any git repository. Your structured answer is a short report for the orchestrator.`
}

phase('Search')
const results = await pipeline(
  FINDERS,
  (f) => agent(f.prompt, { label: 'find:' + f.key, phase: 'Search', schema: RESULT, agentType: 'general-purpose' }),
  (found, f) => agent(verifyPrompt(f), { label: 'verify:' + f.key, phase: 'Verify', schema: VERDICT, agentType: 'general-purpose' })
    .then((v) => ({ key: f.key, found, verdict: v }), (e) => ({ key: f.key, found, verdict: null, error: String(e && e.message || e) })),
)
const done = results.filter(Boolean)
log(done.length + ' of ' + FINDERS.length + ' bodies of knowledge researched and checked')

phase('Gaps')
const GAPS = {
  type: 'object',
  properties: {
    gaps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string', description: 'the file the missing material belongs in' },
          what: { type: 'string', description: 'a precise research task: what to find, where it is probably published, and why the platform needs it' },
        },
        required: ['file', 'what'],
      },
    },
    remarks: { type: 'array', items: { type: 'string' } },
  },
  required: ['gaps', 'remarks'],
}
const critic = await agent(`
You are the completeness critic of a literature study for an open training platform on direct laser writing (two-photon polymerization), built for the research group of Georg von Freymann (RPTU Kaiserslautern-Landau). The platform must rest on (a) the papers of that group, including Christina Jörg, Julian Hering and Erik Waller (check the spellings in the files), (b) the papers from Karlsruhe (KIT, Wegener group, Nanoscribe) that developed the method, (c) the GWL scripting language of DeScribe for a print simulator, (d) process data and physics models.
Read the six files in ${OUT} (papers-rptu.json, papers-kit-method.json, papers-structures.json, gwl.json, process-data.json, physics-models.json), including their "open_questions" and "verification" fields.
Then decide what is MISSING or too thin for that purpose. Use your own knowledge of the field and a few quick web searches to test for omissions: important papers of the named people that are not in the files, landmark KIT method papers that are absent, GWL commands or semantics still unsure, numbers a simulator needs that nobody found. Return at most six gaps, the most consequential first, each as a concrete research task. Do not edit any file.`, { label: 'critic', phase: 'Gaps', schema: GAPS, agentType: 'general-purpose' })

const gaps = (critic && critic.gaps ? critic.gaps : []).slice(0, 6)
if (critic && critic.gaps && critic.gaps.length > 6) log('the critic named ' + critic.gaps.length + ' gaps; only the first six are followed up')
const filled = await parallel(gaps.map((g, i) => () => agent(COMMON + `
A completeness critic found this gap in the study:
${g.what}
Research it now, with the same rules. Then ADD what you found to the file ${g.file} (read it first, keep its structure and its existing entries, keep it valid JSON; new paper entries follow the same fields as the existing ones and carry an honest "verified" level). Before adding a paper, check via https://api.crossref.org/works/<doi> that it exists and that authors, title, journal and year are right. Do not write anywhere else.`, { label: 'gap:' + (i + 1), phase: 'Gaps', schema: RESULT, agentType: 'general-purpose' })))

return {
  dir: OUT,
  bodies: done.map((r) => ({
    key: r.key,
    file: r.found && r.found.file,
    entries: r.found && r.found.entries,
    highlights: r.found && r.found.highlights,
    open_questions: r.found && r.found.open_questions,
    verdict: r.verdict,
    error: r.error,
  })),
  critic_remarks: critic && critic.remarks,
  gaps: gaps.map((g, i) => ({ task: g.what, file: g.file, result: filled[i] })),
}
