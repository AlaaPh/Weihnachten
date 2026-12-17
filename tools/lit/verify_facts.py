"""Step 6 of the literature pipeline: test every quote the readers took from a full text, and
write the facts that pass.

    python3 -I tools/lit/verify_facts.py <scratch folder with facts/, fulltext/, selected.json>

A quote passes when it stands in the paper's text once all whitespace is removed from both
(line-break hyphens are tolerated). Facts whose quote fails are dropped and counted. Writes
data/facts.json and data/facts.js. The quotes themselves are short (6 to 30 words) and are kept,
each with its paper, as the evidence for the fact.
"""
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
src = Path(sys.argv[1])
papers = {p["id"]: p for p in json.loads((src / "selected.json").read_text(encoding="utf-8"))}

def squash(text):
    text = unicodedata.normalize("NFKC", text or "")
    text = text.replace("\u00ad", "")
    return re.sub(r"\s+", "", text)

def found(quote, plain, dehyphenated):
    q = squash(quote)
    if len(q) < 20 or len(quote.split()) > 45:
        return False
    return q in plain or q in dehyphenated or q.replace("-", "") in dehyphenated.replace("-", "")

stats, out, bad_examples = Counter(), [], []
for f in sorted((src / "facts").glob("*.json")):
    try:
        e = json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        stats["files that do not parse"] += 1
        continue
    pid = e.get("id") or f.stem
    text_file = src / "fulltext" / (pid + ".txt")
    if pid not in papers or not text_file.exists():
        stats["files without a paper or text"] += 1
        continue
    raw = unicodedata.normalize("NFKC", text_file.read_text(encoding="utf-8", errors="replace"))
    plain = squash(raw)
    dehyphenated = squash(re.sub(r"-\s*\n\s*", "", raw))

    def keep(item, label):
        if not isinstance(item, dict):
            return False
        ok = found(str(item.get("quote", "")), plain, dehyphenated)
        stats[label + (" kept" if ok else " dropped")] += 1
        if not ok and len(bad_examples) < 12:
            bad_examples.append((pid, str(item.get("quote", ""))[:90]))
        return ok

    setup = {k: v for k, v in (e.get("setup") or {}).items() if keep(v, "setup")}
    structures = []
    for s in e.get("structures") or []:
        if not isinstance(s, dict):
            continue
        s["dimensions"] = [d for d in s.get("dimensions") or [] if keep(d, "dimension")]
        structures.append(s)
    facts = [x for x in e.get("facts") or [] if keep(x, "fact")]
    models = [x for x in e.get("models") or [] if keep(x, "model")]
    p = papers[pid]
    out.append({"id": pid, "doi": p["doi"], "title": p["title"], "authors": p["authors"], "year": p["year"], "venue": p["venue"],
                "group": p["group"], "teaches": e.get("teaches"), "setup": setup or None, "structures": structures,
                "facts": facts, "models": models, "modules": [m for m in e.get("for_modules") or [] if isinstance(m, int) and 1 <= m <= 16]})
    stats["papers"] += 1
out.sort(key=lambda p: (-(p["year"] or 0), p["title"]))
data = {"made": "readers' extracts from open-access full texts; every quote checked by tools/lit/verify_facts.py", "papers": out}
(ROOT / "data" / "facts.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
(ROOT / "data" / "facts.js").write_text(
    "window.DLW_DATA = window.DLW_DATA || {};\nwindow.DLW_DATA.facts = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
for k, v in sorted(stats.items()):
    print(f"{v:6}  {k}")
for pid, q in bad_examples:
    print("   not found:", pid, "|", q)
