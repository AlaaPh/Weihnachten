"""Download the open-access full texts of the selected papers and turn them into plain text.
    python3 -I fetch_fulltext.py selected.json fulltext/
Untrusted downloads: they only ever go into the folder given as the second argument."""
import html, json, re, subprocess, sys, time, urllib.request
from pathlib import Path
sel = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
out = Path(sys.argv[2]); out.mkdir(exist_ok=True)
index_file = out / "index.json"
index = json.loads(index_file.read_text(encoding="utf-8")) if index_file.exists() else {}
UA = {"User-Agent": "Mozilla/5.0 (compatible; dlw-course-harvester/1.0)", "Accept": "application/pdf,text/html;q=0.9,*/*;q=0.5"}
def get(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
            return r.read(40_000_000), r.geturl(), None
    except Exception as e:
        return None, url, str(e)[:120]
def strip(page):
    page = re.sub(r"(?is)<(script|style|nav|header|footer|svg|figure)[^>]*>.*?</\1>", " ", page)
    page = re.sub(r"(?s)<[^>]+>", " ", page)
    return re.sub(r"[ \t\r\f]+", " ", html.unescape(page))
for p in sel:
    pid = p["id"]
    if index.get(pid, {}).get("state") == "ok": continue
    tries = []
    if p.get("arxiv"): tries.append("https://export.arxiv.org/pdf/" + p["arxiv"])
    if p.get("open_access"): tries.append(p["open_access"])
    state = {"state": "no open access link", "tried": []}
    for url in tries:
        data, final, err = get(url)
        if data is None:
            state["tried"].append([url, err]); state["state"] = "failed"; continue
        if data[:5] == b"%PDF-":
            pdf = out / (pid + ".pdf"); pdf.write_bytes(data)
            subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(pdf), str(out / (pid + ".txt"))], timeout=120)
            text = (out / (pid + ".txt")).read_text(encoding="utf-8", errors="replace") if (out / (pid + ".txt")).exists() else ""
            kind = "pdf"
        else:
            text = strip(data.decode("utf-8", errors="replace")); kind = "html"
            (out / (pid + ".txt")).write_text(text, encoding="utf-8")
        n = len(text.split())
        if n > 1500 and re.search(r"(?i)references|acknowledg", text):
            state = {"state": "ok", "kind": kind, "words": n, "from": final}; break
        state["tried"].append([url, f"{kind}, only {n} words"]); state["state"] = "too short"
        time.sleep(1)
    index[pid] = {**state, "title": p["title"][:90], "group": p["group"], "year": p["year"]}
    index_file.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    time.sleep(1.5)
from collections import Counter
print(Counter(v["state"] for v in index.values()), Counter(v.get("kind") for v in index.values() if v["state"] == "ok"))
