"""Step 2 of the literature pipeline: keep the works about direct laser writing and split them
into reading batches.   python3 tools/lit/select.py   (run in the folder that holds harvest.json)

Reads harvest.json (made by harvest.py), writes core.json and batch-N.in.json. These files hold
publisher abstracts, so they stay OUT of the repository: keep them in a scratch folder.
"""
import json
import re
from pathlib import Path

CORE = re.compile(
    r"direct[- ]laser[- ]writ|direct laser|two[- ]photon (polymeri|lithograph|absorption|print|direct|laser)"
    r"|multi[- ]?photon|laser lithograph|3d[- ]?(laser )?(micro|nano)?[- ]?print"
    r"|three[- ]dimensional (laser|print|direct|micro-?print|nano-?print)|photoresist|sted[- ]|depletion"
    r"|woodpile|nanoscribe|laser[- ]print|two-step absorption|light-sheet 3d|laser[- ]written|laser writing"
    r"|nanoprint|microprint|additive manufactur|3d (micro|nano)(structur|fabricat|scaffold|architect)"
    r"|polymeri[sz]ation", re.I)
GROUP = {"von Freymann", "Jörg", "Hering", "Waller"}
BATCHES = 6

works = json.loads(Path("harvest.json").read_text(encoding="utf-8"))
rows = []
for r in works:
    text = (r["title"] or "") + " " + r["abstract"]
    hits = sorted({m.group(0).lower() for m in CORE.finditer(text)})
    if not hits or r["type"] in ("paratext", "erratum", "dataset", "peer-review"):
        continue
    via = set(r["via"])
    ours, kit = bool(via & GROUP), "Wegener" in via
    r["core"] = hits
    r["group"] = "both" if ours and kit else ("RPTU" if ours else "KIT")
    rows.append(r)
rows.sort(key=lambda r: (0 if r["group"] != "KIT" else 1,
                         0 if r["type"] in ("article", "review", "preprint") else 1, -(r["cited_by"] or 0)))
Path("core.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
size = -(-len(rows) // BATCHES)
keys = ("openalex", "doi", "title", "year", "type", "venue", "authors", "group", "cited_by", "abstract")
for i in range(BATCHES):
    part = [{k: r[k] for k in keys} for r in rows[i * size:(i + 1) * size]]
    for p in part:
        p["authors"] = p["authors"][:12]
    Path(f"batch-{i + 1}.in.json").write_text(json.dumps(part, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(rows), "works about direct laser writing in", BATCHES, "batches")
