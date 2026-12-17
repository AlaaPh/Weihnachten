import json, re, time, urllib.parse, urllib.request
from pathlib import Path
def get(url):
    for i in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "dlw-course-harvester/1.0"}), timeout=60) as r:
                return json.load(r)
        except Exception as e:
            err = e; time.sleep(2 * (i + 1))
    raise err
AUTHORS = {
    "von Freymann": ["A5025681313"], "Jörg": ["A5074369701"], "Hering": ["A5026808404", "A5005629912"],
    "Waller": ["A5058844198"], "Wegener": ["A5070115615", "A5103891644", "A5112461618"],
}
SELECT = "id,doi,title,publication_year,publication_date,type,cited_by_count,primary_location,authorships,abstract_inverted_index,open_access,biblio,best_oa_location,locations"
works = {}
for who, ids in AUTHORS.items():
    for aid in ids:
        page = 1
        while True:
            url = f"https://api.openalex.org/works?filter=author.id:{aid}&per-page=200&select={SELECT}&page={page}"
            d = get(url)
            for w in d["results"]:
                e = works.setdefault(w["id"], {"w": w, "via": set()})
                e["via"].add(who)
            if len(d["results"]) < 200: break
            page += 1
        print(who, aid, "total so far", len(works))
def abstract(inv):
    if not inv: return ""
    pos = {}
    for word, idx in inv.items():
        for i in idx: pos[i] = word
    return " ".join(pos[i] for i in sorted(pos))
KEY = re.compile(r"direct laser writ|two[- ]photon|multi[- ]?photon|three[- ]photon|laser lithograph|laser print|3d[- ]print|3d print|three[- ]dimensional (micro|nano|print|laser|photonic|structur|fabricat)|photoresist|photo-?polymeri[sz]|sted|depletion|woodpile|voxel|nanoscribe|microprint|micro-?structur|nanostructur|metamaterial|photonic crystal|waveguide|topological|helix|helical|chiral|cloak|microlens|micro-?optic|spatial light modulator|aberration|galvo|femtosecond|lithograph|nanoprint|microscaffold|scaffold|polymeri[sz]ation|two-step|light-sheet|additive manufactur|photoinitiat|metal(lic)? (direct|microstructure|printing)|silver|inverse|silicon (inversion|double)|bandgap|band gap", re.I)
out = []
for e in works.values():
    w = e["w"]; ab = abstract(w.get("abstract_inverted_index"))
    text = (w.get("title") or "") + " " + ab
    hits = sorted(set(m.group(0).lower() for m in KEY.finditer(text)))
    src = ((w.get("primary_location") or {}).get("source") or {})
    arx = None
    for loc in (w.get("locations") or []):
        u = (loc.get("landing_page_url") or "") + " " + (loc.get("pdf_url") or "")
        m = re.search(r"arxiv\.org/(?:abs|pdf)/([0-9]{4}\.[0-9]{4,5}|[a-z\-]+/[0-9]{7})", u)
        if m: arx = m.group(1); break
    out.append({
        "openalex": w["id"].rsplit("/", 1)[1], "doi": (w.get("doi") or "").replace("https://doi.org/", "") or None,
        "title": w.get("title"), "year": w.get("publication_year"), "date": w.get("publication_date"), "type": w.get("type"),
        "venue": src.get("display_name"), "volume": (w.get("biblio") or {}).get("volume"), "issue": (w.get("biblio") or {}).get("issue"),
        "first_page": (w.get("biblio") or {}).get("first_page"), "last_page": (w.get("biblio") or {}).get("last_page"),
        "authors": [a["author"]["display_name"] for a in w.get("authorships", [])],
        "cited_by": w.get("cited_by_count"), "oa_url": (w.get("open_access") or {}).get("oa_url"), "arxiv": arx,
        "abstract": ab, "via": sorted(e["via"]), "hits": hits,
    })
out.sort(key=lambda r: (-(r["year"] or 0), r["title"] or ""))
Path("harvest.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print("works", len(out), "with doi", sum(1 for r in out if r["doi"]), "with abstract", sum(1 for r in out if r["abstract"]), "keyword hits", sum(1 for r in out if r["hits"]))
from collections import Counter
print(Counter(v for r in out for v in r["via"]))
print(Counter(r["type"] for r in out).most_common(8))
