export const meta = {
  name: 'dlw-library-summaries',
  description: 'Read the abstracts of 378 direct-laser-writing papers (von Freymann group and KIT) and write own-words library entries',
  phases: [{ title: 'Read', detail: 'six batches of 63 papers', model: 'sonnet' }],
}
const DIR = '/tmp/claude-0/s/199096597615/scratchpad/lit'
const TOPICS = ['method and physics', 'resolution and STED', 'speed and parallel writing', 'resists and materials', 'metals', 'dose, proximity and kinetics', 'aberrations and beam shaping', 'metrology, accuracy and calibration', 'photonic crystals', 'optical metamaterials', 'mechanical, acoustic and thermal metamaterials', 'topological photonics and waveguides', 'micro-optics', 'cells and biology', 'quantum and integrated photonics', 'review or tutorial', 'simulation and machine learning', 'terahertz and other applications']
const prompt = (n) => `You are preparing the literature library of a teaching site about direct laser writing (DLW: two-photon / multi-photon 3D laser lithography, also called 3D laser micro-printing). Read the file ${DIR}/batch-${n}.in.json: a JSON list of 63 papers (fields: openalex, doi, title, year, type, venue, authors, group, cited_by, abstract) from the group of Georg von Freymann (Kaiserslautern, "RPTU") and from Martin Wegener's group at KIT. Write the file ${DIR}/batch-${n}.out.json: a JSON list with exactly one object per paper, in the same order:

{ "openalex": the same id,
  "relevance": "core" (the paper is about DLW itself: the method, the physics, resists, process, machines, accuracy) | "made-with" (a structure or device fabricated by DLW; the paper is about what it does) | "context" (related, DLW is at most mentioned) | "not-dlw" (nothing to do with DLW),
  "topics": one to three of exactly these strings: ${JSON.stringify(TOPICS)},
  "summary": one or two sentences in your own words: what was done and what was found. Do not copy phrases from the abstract. No praise words.
  "learn": one sentence for a beginner: "Read this to learn ..." (null for "context" and "not-dlw"),
  "structure": null, or when a specific structure or device was made by DLW: { "name": a short plain name such as "woodpile photonic crystal", "what": one sentence describing its shape so that someone could model it, "dimensions": the sizes stated in the abstract with units as a short string, or null },
  "numbers": a list (possibly empty) of quantitative statements that the ABSTRACT itself makes, each { "value": the number with its unit exactly as stated, "what": what it measures in a few words },
  "modules": zero to three numbers of the course modules this paper supports best: 1 what is DLW, 2 two-photon absorption, 3 the voxel, 4 polymerization threshold, 5 photoresists, 6 the setup, 7 galvo or piezo scanning, 8 slicing and hatching, 9 oil immersion / dip-in / air objectives, 10 dose and the proximity effect, 11 development, 12 shrinkage and distortion, 13 resolution, 14 what people build, 15 stitching and large structures, 16 safety,
  "basis": "abstract" | "title" }

Rules, which matter more than speed:
- Use ONLY what the title and abstract say. Never add a fact, a number or a claim from your memory of the paper. If the abstract is empty, write the summary from the title alone, say no more than the title says, set "basis" to "title" and leave "numbers" empty.
- Numbers must appear in the abstract literally. Do not convert units, do not compute.
- Some entries are conference versions of journal papers, errata or publisher notes: treat them like any other entry (the summary may be short).
- Valid JSON, UTF-8, no comments, no trailing commas. Write the file in three or four parts if that is easier (write a first part early, then extend it), and finish by checking with python that the file parses, has 63 entries (or as many as the input has) in the input's order, and that every "topics" value is from the list. Fix what the check finds.
Return only the count and a few words on anything unusual.`
phase('Read')
const out = await parallel([1, 2, 3, 4, 5, 6].map(n => () =>
  agent(prompt(n), { label: `read:batch-${n}`, phase: 'Read', model: 'sonnet', schema: { type: 'object', properties: { written: { type: 'integer' }, notes: { type: 'string' } }, required: ['written'] } })
    .then(r => ({ batch: n, ...r }), e => ({ batch: n, error: e.message }))))
return out
