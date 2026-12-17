"""Second pass: for papers without full text, ask OpenAlex for every known location (repository
copies, arXiv, PubMed Central) and try those.   python3 -I fetch_more.py selected.json fulltext/"""
import html, json, re, subprocess, sys, time, urllib.request
from pathlib import Path
sel = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
out = Path(sys.argv[2]); index_file = out / "index.json"
index = json.loads(index_file.read_text(encoding="utf-8"))
UA = {"User-Agent": "Mozilla/5.0 (compatible; dlw-course-harvester/1.0)", "Accept": "application/pdf,text/html;q=0.9,*/*;q=0.5"}
def get(url, raw=True):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
            return r.read(60_000_000), None
    except Exception as e:
        return None, str(e)[:100]
def strip(page):
    page = re.sub(r"(?is)<(script|style|nav|header|footer|svg)[^>]*>.*?</\1>", " ", page)
    return re.sub(r"[ \t\r\f]+", " ", html.unescape(re.sub(r"(?s)<[^>]+>", " ", page)))
def to_text(pid, data):
    if data[:5] == b"%PDF-":
        pdf = out / (pid + ".pdf"); pdf.write_bytes(data)
        subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(pdf), str(out / (pid + ".txt"))], timeout=180, stderr=subprocess.DEVNULL)
        f = out / (pid + ".txt")
        return (f.read_text(encoding="utf-8", errors="replace") if f.exists() else ""), "pdf"
    return strip(data.decode("utf-8", errors="replace")), "html"
for p in sel:
    pid = p["id"]
    if index.get(pid, {}).get("state") == "ok": continue
    data, err = get(f"https://api.openalex.org/works/{pid}?select=id,locations")
    urls = []
    if data:
        for loc in json.loads(data).get("locations") or []:
            for k in ("pdf_url", "landing_page_url"):
                u = loc.get(k)
                if u and u not in urls: urls.append(u)
    # repositories and arXiv first, publishers last
    def rank(u):
        return 0 if re.search(r"arxiv\.org|europepmc|ncbi\.nlm|kit\.edu|kluedo|rptu|uni-kl|zenodo|hal\.|eprints|repository|handle\.net|core\.ac", u) else 1
    urls.sort(key=rank)
    tried = index.get(pid, {}).get("tried", [])
    state = None
    for u in urls[:8]:
        u2 = re.sub(r"arxiv\.org/abs/", "export.arxiv.org/pdf/", u)
        m = re.search(r"ncbi\.nlm\.nih\.gov/pmc/articles/(PMC\d+)|europepmc\.org/articles/(pmc\d+)", u, re.I)
        if m:
            pmc = (m.group(1) or m.group(2)).upper()
            u2 = f"https://www.ebi.ac.uk/europepmc/webservices/rest/{pmc}/fullTextXML"
        data, err = get(u2)
        if data is None:
            tried.append([u2, err]); continue
        text, kind = to_text(pid, data)
        n = len(text.split())
        if n > 1500 and re.search(r"(?i)references|acknowledg", text):
            if kind == "html": (out / (pid + ".txt")).write_text(text, encoding="utf-8")
            state = {"state": "ok", "kind": kind, "words": n, "from": u2}; break
        tried.append([u2, f"{kind}, only {n} words"])
        time.sleep(1)
    if state:
        index[pid] = {**state, "title": p["title"][:90], "group": p["group"], "year": p["year"]}
    else:
        index[pid]["tried"] = tried[-8:]
    index_file.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    time.sleep(1)
from collections import Counter
print(Counter(v["state"] for v in index.values()), "ok by group", Counter(v["group"] for v in index.values() if v["state"] == "ok"))
