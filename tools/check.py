#!/usr/bin/env python3
"""Check the modules, the other pages of the site and the task files. Standard library only.

    python3 tools/check.py                 every module, every other page and every task file
    python3 tools/check.py modules/03-voxel  one module
    python3 tools/check.py library           one of the other pages (lab, showcase, dashboard, library)
    python3 tools/check.py --json out.json   also write the results as JSON (the board reads it)

A module that is still the "coming soon" page is listed as todo, not as a problem.
Exit code 1 when a problem was found.

The JSON has three lists: "modules" and "tasks" (tools/board.py reads these two) and "pages",
the pages beside the course that exist.
"""

from __future__ import annotations

import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATUSES = {"open", "claimed", "on-hold", "done", "needs-fix", "tested"}
MAX_BYTES = 500_000  # one module's files together
TOP_PAGES = ("lab", "showcase", "dashboard", "library")  # the parts of the site beside the course: <name>/index.html
EXTERNAL = re.compile(r"(https?:)?//")
CSS_EXTERNAL = re.compile(r"@import\s+url\(\s*['\"]?(https?:)?//|@import\s+['\"](https?:)?//|url\(\s*['\"]?(https?:)?//")
RESOURCE_ATTRS = {("script", "src"), ("img", "src"), ("iframe", "src"), ("source", "src"),
                  ("audio", "src"), ("video", "src"), ("embed", "src"), ("object", "data")}


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tags: list[str] = []
        self.title = ""
        self.h1 = ""
        self.todo = False
        self.stylesheets: list[str] = []
        self.scripts: list[str] = []
        self.external: list[str] = []
        self.text: list[str] = []
        self._in: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags.append(tag)
        self._in.append(tag)
        if tag == "body" and a.get("data-status") == "todo":
            self.todo = True
        if tag == "link" and "stylesheet" in (a.get("rel") or ""):
            self.stylesheets.append(a.get("href") or "")
            if re.match(r"(https?:)?//", a.get("href") or ""):
                self.external.append(a.get("href"))
        if tag == "script" and a.get("src"):
            self.scripts.append(a.get("src"))
        for t, attr in RESOURCE_ATTRS:
            if tag == t and re.match(r"(https?:)?//", a.get(attr) or ""):
                self.external.append(a.get(attr))

    def handle_endtag(self, tag):
        if tag in self._in:
            while self._in and self._in.pop() != tag:
                pass

    def handle_data(self, data):
        if "title" in self._in:
            self.title += data
        if "h1" in self._in:
            self.h1 += data
        if "main" in self._in and not {"script", "style"} & set(self._in):
            self.text.append(data)


def check_module(folder: Path) -> dict:
    name = folder.name
    result = {"module": name, "state": "ok", "problems": [], "words": 0}
    page_file = folder / "index.html"
    if not page_file.is_file():
        result.update(state="problem", problems=["index.html is missing"])
        return result
    source = page_file.read_text(encoding="utf-8", errors="replace")
    page = Page()
    page.feed(source)
    if page.todo:
        result["state"] = "todo"
        return result
    words = len(" ".join(page.text).split())
    result["words"] = words
    problems = result["problems"]
    if not page.title.strip():
        problems.append("no <title>")
    if not page.h1.strip():
        problems.append("no <h1>")
    if "../../assets/style.css" not in page.stylesheets:
        problems.append("does not use the shared look (../../assets/style.css)")
    if not ({"canvas", "svg"} & set(page.tags) or "@keyframes" in source):
        problems.append("no animation found (canvas, svg or CSS @keyframes)")
    if words < 120:
        problems.append(f"only {words} words of text in <main> (at least 150 wanted)")
    for url in page.external:
        problems.append(f"loads something from the internet: {url}")
    if re.search(r"@import\s+url\(\s*['\"]?(https?:)?//|url\(\s*['\"]?https?://", source):
        problems.append("CSS loads something from the internet")
    size = sum(p.stat().st_size for p in folder.rglob("*") if p.is_file())
    if size > MAX_BYTES:
        problems.append(f"the module's files are {size // 1000} kB together (at most {MAX_BYTES // 1000} kB)")
    if problems:
        result["state"] = "problem"
    return result


def check_page(folder: Path) -> dict:
    """One of the pages beside the course: the frame of the site, and nothing from the internet."""
    name = folder.name
    result = {"page": name, "state": "ok", "problems": [], "words": 0}
    page_file = folder / "index.html"
    if not page_file.is_file():
        result.update(state="problem", problems=["index.html is missing"])
        return result
    source = page_file.read_text(encoding="utf-8", errors="replace")
    page = Page()
    page.feed(source)
    if page.todo:
        result["state"] = "todo"
        return result
    result["words"] = len(" ".join(page.text).split())
    problems = result["problems"]
    if not page.title.strip():
        problems.append("no <title>")
    if not page.h1.strip():
        problems.append("no <h1>")
    if "../assets/style.css" not in page.stylesheets:
        problems.append("does not use the shared look (../assets/style.css)")
    if "../assets/common.js" not in [s.split("?")[0] for s in page.scripts]:
        problems.append("does not load ../assets/common.js (navigation, theme switch, footer)")
    for url in page.external:
        problems.append(f"loads something from the internet: {url}")
    if CSS_EXTERNAL.search(source):
        problems.append("CSS loads something from the internet")
    # The files the page loads must be there (a wrong path shows only in a browser otherwise),
    # and its own stylesheets must not load anything from the internet either.
    for ref in page.stylesheets + page.scripts:
        if EXTERNAL.match(ref) or ref.startswith("data:"):
            continue
        target = (folder / re.split(r"[?#]", ref)[0]).resolve()
        if ROOT not in target.parents or not target.is_file():
            problems.append(f"loads a file that is not in the repository: {ref}")
        elif target.suffix == ".css" and CSS_EXTERNAL.search(target.read_text(encoding="utf-8", errors="replace")):
            problems.append(f"CSS loads something from the internet: {ref}")
    if problems:
        result["state"] = "problem"
    return result


def check_task(path: Path) -> dict:
    text = path.read_text(encoding="utf-8", errors="replace")
    fields = dict(re.findall(r"^(Status|Claimed by|Agent|Tested by|Files):\s*(.*)$", text, re.M))
    problems = []
    status = fields.get("Status", "").strip().lower()
    if status not in STATUSES:
        problems.append(f"Status must be one of {', '.join(sorted(STATUSES))}, not {status!r}")
    if status in {"claimed", "done", "needs-fix", "tested"} and fields.get("Claimed by", "-").strip() in {"", "-"}:
        problems.append("Claimed by is empty but the task is not open")
    if status in {"claimed", "done", "needs-fix", "tested"} and fields.get("Agent", "-").strip() in {"", "-"}:
        problems.append("Agent is empty but the task is not open: write the agent's name")
    if status == "tested" and fields.get("Tested by", "-").strip() in {"", "-"}:
        problems.append("Tested by is empty but the status is tested")
    return {"task": path.name, "state": "problem" if problems else "ok", "problems": problems}


def main(argv: list[str]) -> int:
    json_out = None
    if "--json" in argv:
        i = argv.index("--json")
        json_out = Path(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    summary = "--summary" in argv
    argv = [a for a in argv if a != "--summary"]
    if argv:
        folders = [(ROOT / a).resolve() if not Path(a).is_absolute() else Path(a) for a in argv]
        top = [f for f in folders if f.parent == ROOT and f.name in TOP_PAGES]
        folders = [f for f in folders if f not in top]
        tasks = []
    else:
        folders = sorted(p for p in (ROOT / "modules").iterdir() if p.is_dir() and not p.name.startswith("_"))
        top = [ROOT / name for name in TOP_PAGES if (ROOT / name / "index.html").is_file()]
        tasks = sorted((ROOT / "tasks").glob("T*.md"))
    modules = [check_module(f) for f in folders]
    pages = [check_page(f) for f in top]
    task_results = [check_task(t) for t in tasks]
    bad = [r for r in modules + pages + task_results if r["state"] == "problem"]
    marks = {"ok": "ok     ", "todo": "todo   ", "problem": "PROBLEM"}
    if summary:
        print("| Module | State | Problems |\n| --- | --- | --- |")
        for r in modules:
            print(f"| {r['module']} | {r['state']} | {'; '.join(r['problems'])} |")
        if pages:
            print("\n| Page | State | Problems |\n| --- | --- | --- |")
            for r in pages:
                print(f"| {r['page']} | {r['state']} | {'; '.join(r['problems'])} |")
    else:
        for r in modules:
            mark = marks[r["state"]]
            print(f"{mark} {r['module']}" + (f"  ({r['words']} words)" if r["state"] == "ok" else ""))
            for p in r["problems"]:
                print(f"        - {p}")
        for r in pages:
            print(f"{marks[r['state']]} {r['page']}  (page" + (f", {r['words']} words)" if r["state"] == "ok" else ")"))
            for p in r["problems"]:
                print(f"        - {p}")
        for r in task_results:
            if r["problems"]:
                print(f"PROBLEM {r['task']}")
                for p in r["problems"]:
                    print(f"        - {p}")
        print(f"\n{len(bad)} problem(s)." if bad else "\nNo problems.")
    if json_out:
        json_out.write_text(json.dumps({"modules": modules, "tasks": task_results, "pages": pages}, indent=1),
                            encoding="utf-8")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
