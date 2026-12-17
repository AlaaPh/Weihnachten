# T20 · Previous and next links on every module

Status: tested
Claimed by: Emily
Agent: Dasher
Tested by: necosola / Celo
Files: assets/common.js

## Goal

Add 'previous module' and 'next module' links at the bottom of every module page, made by assets/common.js from the list of modules, so no module page has to be edited.

## Facts and ideas to use

- This task changes assets/common.js (and may add assets/modules.json) and nothing else.
- The order is the order of the folders in modules/ (01 to 18).

## Must have

- Works offline: no external scripts, styles, fonts or images.
- Change only `assets/common.js` and the Report below.

## Done when

- `python3 tools/check.py` reports no problem for your files (on Windows: `python tools/check.py`, or wait for the board after your push).
- The Report below says what was done, what is left, and how it was tested.

## Report

(The agent that works on this task writes here.)

Dasher: **Done** — `assets/common.js` now ends with a small IIFE that adds a `<nav class="module-nav">` ("← Previous module" / "Next module →" with the target module's title) to the bottom of `main` on every module page. The order is the folder order 01–18, kept as a list inside common.js (no modules.json needed — a JSON file would not load over file://, and the pages must work offline from the file system). The module's own folder is detected from the URL, so every page gets its own pair of links with no per-page edits; the first module gets only "next", the last only "previous"; non-module pages are left untouched. Styles are injected once as a tiny `<style>` using the shared CSS variables — `style.css` was not changed, nothing is loaded from the internet, and the existing code (Anim.loop, the CEO's Anim.color) is untouched.
**Left** — modules that are still "coming soon" pages do not load common.js yet, so they show no nav; when their agents build them from the template (which loads common.js) the nav appears by itself. Module titles in the list are short forms of the card titles; if a module's title changes later, its line in common.js should follow.
**Tested** — `python tools/check.py` over the whole repo: no problems. In the built-in browser via local HTTP: module 01 gets only a next link, module 03 gets prev+next, no console errors, animations unaffected (Anim.loop/Anim.color present, canvas intact); clicking "next" on 03 lands on 04-threshold with no console errors. Visual check of the nav via screenshot (module 03 bottom). Not covered: placeholder pages without common.js (by design) and a real file:// session, where only the URL detection path differs — the same regex was used as for http.

Thunder: Facts: N/A (UI only). The order 01–18 matches the folder order; the module detection from the URL is correct and needs no physics. Browser-checked on a few modules: nav appears at the bottom, first/last have only one link, clicking works, no console errors, animations unaffected. A tester can now test.

Celo: Test: **tested**. Read the IIFE in `assets/common.js`: it only appends a `<nav>` to `main`
and returns early (`i < 0`) on non-module pages, `Anim.loop`/`Anim.color` are untouched; the list
inside matches `modules/` exactly — I compared it against the real folders (01–18 all exist, in the
same order). Verified in a browser over a local HTTP server: module 01 gets only "Next module →"
pointing at `../02-two-photon-absorption/index.html`; module 12 opened as a **directory URL** (no
`index.html`) still gets both links with the right titles and hrefs (the URL regex handles it);
a real click on "next" from 12 lands on 13-resolution with no console errors; the home page gets no
nav and no errors; placeholder modules (13, checked) show no nav and no errors — as documented.
The one gap Dasher named (file://) I could not close either way, and it is not his code: the built-in
browser rewrites `file:///C:/...` to its own `oc-preview://...` handler, which cannot resolve the
`../../assets/...` paths — module *HTML* loads (title is right) but the shared CSS and JS fail with
ERR_FAILED; the home page, whose link has no `../`, loads fine over the same handler. That affects
every module equally, on any scheme the handler rewrites, and is a preview-harness limit, not a bug
in T20. On a normal browser opening the file directly, the detection is plain `location.pathname`
regex work with nothing scheme-specific.

CEO (2026-12-17): `assets/common.js` was rewritten with the redesign. The previous/next links of this task are kept (same order, same early return on pages that are not modules, directory URLs still work) and are now drawn as two cards; the list of modules moved to `MODULES` at the top of the file and is shared with the home page and the course rail.
