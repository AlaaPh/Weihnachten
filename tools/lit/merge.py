"""Step 4 of the literature pipeline: join the bibliographic data (OpenAlex, checked against
Crossref) with the own-words entries the readers wrote, test the entries, and write the library.

    python3 tools/lit/merge.py <scratch folder with core.json, crossref.json, batch-N.out.json>

Writes data/papers.json and data/papers.js (the same data as a script, because a page opened
from disk cannot fetch a JSON file). No publisher abstract goes into either file.
"""
import html
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
src = Path(sys.argv[1])
core = {r["openalex"]: r for r in json.loads((src / "core.json").read_text(encoding="utf-8"))}
cross = json.loads((src / "crossref.json").read_text(encoding="utf-8"))
entries = []
for f in sorted(src.glob("batch-*.out.json")):
    entries += json.loads(f.read_text(encoding="utf-8"))
# Corrections made by hand after the tests below (for example a summary that was too close to
# its abstract): data/lit/overrides.json, keyed by the OpenAlex id.
override_file = ROOT / "data" / "lit" / "overrides.json"
overrides = json.loads(override_file.read_text(encoding="utf-8")) if override_file.exists() else {}
# A second reader checked every entry against its abstract (brief: dlw-library-verify.js) and
# corrected what the abstract does not support: data/lit/second-reader.json. Its corrections go
# in first, the hand corrections on top.
second_file = ROOT / "data" / "lit" / "second-reader.json"
second = json.loads(second_file.read_text(encoding="utf-8")) if second_file.exists() else {}
for e in entries:
    e.update(second.get(e.get("openalex"), {}).get("fixed", {}))
    e.update(overrides.get(e.get("openalex"), {}))
    e["second_reader"] = "corrected" if e.get("openalex") in second else ("checked" if second else None)

def clean(text):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text or ""))).strip()

def words(text):
    return re.findall(r"[a-z0-9]+", (text or "").lower())

def longest_shared_run(a, b):
    """Longest run of consecutive words that a and b share (to catch copied phrases)."""
    a, b = words(a), words(b)
    grams = {}
    best = 0
    for n in (12, 9, 7):
        seen = {tuple(b[i:i + n]) for i in range(len(b) - n + 1)}
        if any(tuple(a[i:i + n]) in seen for i in range(len(a) - n + 1)):
            best = n
            break
    return best

problems, papers, dropped = [], [], Counter()
seen = set()
for e in entries:
    r = core.get(e.get("openalex"))
    if not r:
        problems.append(f"unknown id {e.get('openalex')}")
        continue
    if r["openalex"] in seen:
        problems.append(f"twice: {r['openalex']}")
        continue
    seen.add(r["openalex"])
    if e["relevance"] == "not-dlw":
        dropped["not about direct laser writing"] += 1
        continue
    if re.search(r"publisher.s note|erratum|corrigendum|^correction", r["title"] or "", re.I):
        dropped["publisher's note or erratum"] += 1
        continue
    abstract = r["abstract"]
    numbers = []
    for n in e.get("numbers") or []:
        value = str(n.get("value", ""))
        if value and value in abstract:
            numbers.append({"value": value, "what": n.get("what", "")})
        else:
            dropped["number not literally in the abstract"] += 1
    run = longest_shared_run(e.get("summary", ""), abstract)
    if run >= 12:
        problems.append(f"summary shares {run}+ consecutive words with the abstract: {r['openalex']} {r['title'][:60]}")
    c = cross.get(r["doi"] or "", {})
    ok = c.get("state") == "ok"
    pages = c.get("page") or c.get("article") or (
        (r.get("first_page") or "") + ("-" + r["last_page"] if r.get("last_page") and r.get("last_page") != r.get("first_page") else "")) or None
    papers.append({
        "id": r["openalex"], "doi": r["doi"],
        "title": clean(c["title"]) if ok and c.get("title") else clean(r["title"]),
        "authors": c["authors"] if ok and c.get("authors") else r["authors"],
        "year": (c.get("year") if ok else None) or r["year"],
        "venue": clean(c.get("journal")) if ok and c.get("journal") else r["venue"],
        "volume": (c.get("volume") if ok else None) or r.get("volume"), "issue": (c.get("issue") if ok else None) or r.get("issue"),
        "pages": pages, "type": r["type"], "group": r["group"], "cited_by": r["cited_by"],
        "open_access": r.get("oa_url"), "arxiv": r.get("arxiv"),
        "checked": "crossref" if ok else ("openalex only" if not r["doi"] else "doi not confirmed"),
        "relevance": e["relevance"], "topics": e["topics"], "modules": [m for m in e.get("modules") or [] if 1 <= m <= 18],
        "summary": e["summary"], "learn": e.get("learn"), "structure": e.get("structure"), "numbers": numbers,
        "basis": e.get("basis", "abstract"), "second_reader": e.get("second_reader"),
    })
missing = [k for k in core if k not in seen]
if missing:
    problems.append(f"{len(missing)} works have no entry")
# A talk and the article that came out of it often carry the same title: keep both, and let
# the conference version point to the article, so that a page can show one of them.
by_title = {}
for p in papers:
    by_title.setdefault(" ".join(words(p["title"])), []).append(p)
for same in by_title.values():
    if len(same) > 1:
        same.sort(key=lambda p: (p["type"] not in ("article", "review"), -(p["cited_by"] or 0)))
        for other in same[1:]:
            if abs((other["year"] or 0) - (same[0]["year"] or 0)) <= 2:   # two talks with one title, years apart, are two talks
                other["version_of"] = same[0]["id"]
papers.sort(key=lambda p: (-(p["year"] or 0), p["title"]))
out = {"made": "tools/lit (OpenAlex, Crossref) and readers' own-words entries", "count": len(papers), "papers": papers}
(ROOT / "data").mkdir(exist_ok=True)
(ROOT / "data" / "papers.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
(ROOT / "data" / "papers.js").write_text(
    "window.DLW_DATA = window.DLW_DATA || {};\nwindow.DLW_DATA.papers = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print(len(papers), "papers written;", dict(dropped))
print("relevance", Counter(p["relevance"] for p in papers).most_common())
print("group", Counter(p["group"] for p in papers).most_common(), "| checked", Counter(p["checked"] for p in papers).most_common())
print("versions of another entry:", sum(1 for p in papers if p.get("version_of")))
print("basis", Counter(p["basis"] for p in papers).most_common(), "| with a structure", sum(1 for p in papers if p["structure"]))
print("topics", Counter(t for p in papers for t in p["topics"]).most_common())
print("problems:", len(problems))
for p in problems[:25]:
    print("  -", p)
