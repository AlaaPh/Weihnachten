export const meta = {
  name: 'dlw-library-verify',
  description: 'Independent check of the 378 library entries against their abstracts: find unsupported claims and correct them',
  phases: [{ title: 'Check', detail: 'six batches, each entry against its abstract', model: 'sonnet' }],
}
const DIR = '/tmp/claude-0/s/199096597615/scratchpad/lit'
const prompt = (n) => `You are the second reader for the literature library of a public teaching site about direct laser writing (DLW). A first reader wrote one entry per paper from the paper's title and abstract. The entries will be published next to the names of the authors, some of whom are the site owner's colleagues, so a wrong statement about a paper is the worst thing that can happen. Your job is to find every statement that the abstract does not support, and to correct it. Assume there are mistakes; look for them.

Files: ${DIR}/batch-${n}.in.json (list of papers: openalex, doi, title, year, type, venue, authors, group, cited_by, abstract) and ${DIR}/batch-${n}.out.json (the first reader's entries in the same order: openalex, relevance, topics, summary, learn, structure, numbers, modules, basis). Read both completely.

For every entry, compare each claim in "summary", "learn" and "structure" (name, what, dimensions) with the title and abstract:
- A claim is supported only if the abstract (or the title) says it. Plausible is not enough. Things the first reader may have added from general knowledge of the field or of the paper count as unsupported.
- Check directions and attributions: who did what, more or less, first or improved, measured or simulated, proposed or demonstrated, the material, the method, the wavelength range, the numbers and their units.
- "relevance": "core" = the paper is about DLW itself (method, physics, resists, process, machines, accuracy); "made-with" = a structure or device made by DLW; "context" = DLW is at most mentioned; "not-dlw" = nothing to do with DLW. Flag it only when it is clearly wrong.
- When "basis" is "title" (no abstract), the summary may say no more than the title says.
- Wording: the summary must be in the reader's own words. Flag a summary that copies a sentence or a long phrase (about ten words or more in a row) from the abstract, except for unavoidable technical terms.
- Do not flag style, and do not flag a summary for leaving things out.

Write ${DIR}/batch-${n}.check.json: a JSON list with one object per entry, in the same order:
{ "openalex": the id, "verdict": "ok" | "fix",
  "problems": [] or a list of short strings, each naming the unsupported or wrong claim and what the abstract says instead (quote the abstract's words briefly),
  "fixed": null, or an object holding ONLY the fields you corrected, each complete and ready to publish: "summary", "learn", "structure" (the whole object or null), "relevance", "topics", "modules" }
A corrected text must itself be fully supported by the abstract, in your own words, one or two sentences, no praise words.
Write the file early and extend it as you go (a usage limit can stop you); finish by checking with python that it parses, has as many entries as the input, in the input's order. Return the counts: checked, ok, fix, and two or three of the most serious problems you found.`
phase('Check')
const out = await parallel([1, 2, 3, 4, 5, 6].map(n => () =>
  agent(prompt(n), { label: `check:batch-${n}`, phase: 'Check', model: 'sonnet', schema: { type: 'object', properties: { checked: { type: 'integer' }, ok: { type: 'integer' }, fix: { type: 'integer' }, worst: { type: 'array', items: { type: 'string' } } }, required: ['checked', 'ok', 'fix'] } })
    .then(r => ({ batch: n, ...r }), e => ({ batch: n, error: e.message }))))
return out
