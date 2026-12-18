export const meta = {
  name: 'dlw-facts-verify',
  description: 'Second reader for 1303 extracted facts: does each claim say exactly what its verbatim quote says?',
  phases: [{ title: 'Check', detail: 'six batches of about 217 claim-quote pairs', model: 'sonnet' }],
}
const DIR = '/tmp/claude-0/s/199096597615/scratchpad/lit'
const prompt = (n) => `You are the second reader of facts extracted from scientific papers on direct laser writing (two-photon 3D laser lithography) for a public teaching site. Each item pairs a CLAIM, written by a first reader, with a QUOTE: a short passage copied word for word from the paper (a script has already confirmed that the quote stands in the paper). The site will show the claim, with the quote as its evidence. Your job: find every claim that says more than, or something different from, what its quote says. Assume there are mistakes; look for them.

File: ${DIR}/facts-check-${n}.in.json: a list of papers, each { id, title, year, items: [ { key, claim, quote } ] }. Read it completely.

For each item decide:
- "ok": everything in the claim that is a number, a unit, a material, a method, a direction (more/less, first, better), or an attribution is carried by the quote. The paper's title may supply context (what "the structure" or "the resist" refers to). Rewording is fine.
- "fix": the quote supports a narrower or different claim. Give the corrected claim: the same fact, saying only what the quote (with the title as context) supports. Typical faults: a number or unit that differs from the quote; a unit the quote lost in extraction (pdf-to-text often turns the micro sign into "m", "u" or nothing, drops exponents so that 10^9 reads "109", and drops minus signs): when the quote shows such damage, the claim may state the plausible value only if it also says that the sign or exponent is not legible in the text; details added from general knowledge; a result of another group presented as this paper's; "demonstrated" where the quote says "proposed" or "expected"; a quantity named differently from the quote.
- "drop": the quote does not support the claim at all, or is too fragmentary to carry any definite fact.
Do not flag style. Do not require the quote to repeat context that the paper's title gives.

Write ${DIR}/facts-check-${n}.out.json: a JSON list with one object per item that is NOT ok (leave the ok items out): { "id": paper id, "key": the item's key, "verdict": "fix" | "drop", "reason": one short sentence naming the mismatch, "claim": the corrected claim (for "fix" only; for a key starting with "setup." or containing ".dimensions." give just the corrected value text, as short as the original) }.
Write the file early and extend it as you go. Finish by checking with python that it parses and that every (id, key) exists in the input. Return the counts: items read, fix, drop, and the two or three most serious mismatches.`
phase('Check')
const out = await parallel([1, 2, 3, 4, 5, 6].map(n => () =>
  agent(prompt(n), { label: `check:facts-${n}`, phase: 'Check', model: 'sonnet', schema: { type: 'object', properties: { read: { type: 'integer' }, fix: { type: 'integer' }, drop: { type: 'integer' }, worst: { type: 'array', items: { type: 'string' } } }, required: ['read', 'fix', 'drop'] } })
    .then(r => ({ batch: n, ...r }), e => ({ batch: n, error: e.message }))))
return out
