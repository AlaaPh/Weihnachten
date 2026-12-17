"""Check every DOI of core.json against Crossref: does it exist, and does its title match?"""
import json, re, time, unicodedata, urllib.parse, urllib.request
from pathlib import Path
rows = json.loads(Path("core.json").read_text(encoding="utf-8"))
out_file = Path("crossref.json")
done = json.loads(out_file.read_text(encoding="utf-8")) if out_file.exists() else {}
def norm(s):
    s = unicodedata.normalize("NFKD", s or "").lower()
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"[^a-z0-9]+", " ", s).split()
def get(doi):
    url = "https://api.crossref.org/works/" + urllib.parse.quote(doi, safe="/")
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "dlw-course-harvester/1.0"}), timeout=30) as r:
                return json.load(r)["message"]
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception:
            time.sleep(2 * (i + 1))
    return "error"
for n, r in enumerate(rows):
    doi = r.get("doi")
    if not doi or doi in done: continue
    m = get(doi)
    if m is None: done[doi] = {"state": "not found"}
    elif m == "error": done[doi] = {"state": "error"}
    else:
        t = (m.get("title") or [""])[0]
        a, b = set(norm(t)), set(norm(r["title"]))
        j = len(a & b) / max(1, len(a | b))
        issued = (m.get("issued", {}).get("date-parts") or [[None]])[0][0]
        done[doi] = {"state": "ok" if j >= 0.6 else "title differs", "overlap": round(j, 2), "title": t, "year": issued,
                     "journal": (m.get("container-title") or [None])[0], "short": (m.get("short-container-title") or [None])[0],
                     "volume": m.get("volume"), "issue": m.get("issue"), "page": m.get("page"), "article": m.get("article-number"),
                     "type": m.get("type"), "publisher": m.get("publisher"),
                     "authors": [((a.get("given") or "") + " " + (a.get("family") or a.get("name") or "")).strip() for a in m.get("author", [])],
                     "license": [l.get("URL") for l in m.get("license", [])][:2]}
    if n % 25 == 0: out_file.write_text(json.dumps(done, ensure_ascii=False, indent=1), encoding="utf-8")
out_file.write_text(json.dumps(done, ensure_ascii=False, indent=1), encoding="utf-8")
from collections import Counter
print(Counter(v["state"] for v in done.values()), "| no doi:", sum(1 for r in rows if not r.get("doi")))
