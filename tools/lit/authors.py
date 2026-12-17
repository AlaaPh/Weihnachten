import json, sys, time, urllib.parse, urllib.request
def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "dlw-course-harvester/1.0"}), timeout=40) as r:
                return json.load(r)
        except Exception as e:
            err = e; time.sleep(2 * (i + 1))
    raise err
names = sys.argv[1:]
for n in names:
    d = get("https://api.openalex.org/authors?per-page=6&search=" + urllib.parse.quote(n))
    print("=== ", n)
    for a in d["results"]:
        inst = "; ".join(i["display_name"] for i in (a.get("last_known_institutions") or [])[:2])
        topics = ", ".join(t["display_name"] for t in (a.get("topics") or [])[:3])
        print(f'  {a["id"].rsplit("/",1)[1]:14} {a["display_name"][:34]:34} works {a["works_count"]:4} cites {a["cited_by_count"]:6} | {inst[:50]} | {topics[:90]}')
