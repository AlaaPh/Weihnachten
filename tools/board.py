#!/usr/bin/env python3
"""Build the task board (board.html) from tasks/*.md and the check results (GitHub runs this).

    python tools/board.py --checks checks.json --browser browser.json --out board.html
"""

from __future__ import annotations

import html
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = "https://github.com/AlaaPh/Weihnachten"
ORDER = ["open", "claimed", "on-hold", "needs-fix", "done", "tested"]
COLORS = {"open": "#8a90b8", "claimed": "#3b82f6", "on-hold": "#f59e0b", "needs-fix": "#ef4444",
          "done": "#22c55e", "tested": "#a855f7"}


def arg(argv, name):
    return Path(argv[argv.index(name) + 1]) if name in argv else None


def load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8")) if path else {}
    except (OSError, ValueError):
        return {}


def main(argv: list[str]) -> int:
    checks = load(arg(argv, "--checks"))
    browser = load(arg(argv, "--browser"))
    out = arg(argv, "--out") or ROOT / "board.html"
    by_module = {m["module"]: m for m in checks.get("modules", [])}
    rows, counts = [], {s: 0 for s in ORDER}
    for path in sorted((ROOT / "tasks").glob("T*.md")):
        text = path.read_text(encoding="utf-8", errors="replace")
        title = (re.search(r"^# (.*)$", text, re.M) or [None, path.stem])[1]
        f = dict(re.findall(r"^(Status|Claimed by|Agent|Tested by|Files):\s*(.*)$", text, re.M))
        status = f.get("Status", "?").strip().lower()
        counts[status] = counts.get(status, 0) + 1
        files = f.get("Files", "").strip()
        module = files.strip("/").split("/")[-1] if files.startswith("modules/") else ""
        check = by_module.get(module)
        if check is None:
            check_cell = "–"
        elif check["state"] == "todo":
            check_cell = "not started"
        elif check["state"] == "ok" and not browser.get(module):
            check_cell = "✔ ok"
        else:
            problems = check.get("problems", []) + browser.get(module, [])
            check_cell = "✘ " + html.escape("; ".join(problems)[:300])
        report = text.split("## Report", 1)[-1].strip().splitlines()
        last = next((l for l in reversed(report) if l.strip() and not l.startswith("(The agent")), "")
        link = f'<a href="{html.escape(files)}index.html">open</a>' if module else html.escape(files)
        rows.append(
            f"<tr><td><a href='{REPO}/blob/main/tasks/{path.name}'>{html.escape(title)}</a></td>"
            f"<td><span class='pill' style='background:{COLORS.get(status, '#888')}'>{html.escape(status)}</span></td>"
            f"<td>{html.escape(f.get('Claimed by', '-'))}</td><td>{html.escape(f.get('Agent', '-'))}</td>"
            f"<td>{html.escape(f.get('Tested by', '-'))}</td>"
            f"<td>{check_cell}</td><td>{link}</td><td class='note'>{html.escape(last[:160])}</td></tr>")
    role_rows = []
    for path in sorted((ROOT / "roles").glob("*.md")):
        if path.name == "README.md":
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        title = (re.search(r"^# Role: (.*)$", text, re.M) or [None, path.stem])[1]
        r = dict(re.findall(r"^(Taken by|Agent):\s*(.*)$", text, re.M))
        taken = r.get("Taken by", "-").strip()
        state = "free" if taken in {"", "-"} else "taken"
        role_rows.append(
            f"<tr><td>{html.escape(title)}</td><td><span class='pill' style='background:"
            f"{'#8a90b8' if state == 'free' else '#22c55e'}'>{state}</span></td>"
            f"<td>{html.escape(taken)}</td><td>{html.escape(r.get('Agent', '-'))}</td></tr>")
    agent_rows = []
    for path in sorted((ROOT / "agents").glob("*/job.md")):
        if path.parent.name.startswith("_"):
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        name = (re.search(r"^# Agent:\s*(.*)$", text, re.M) or [None, path.parent.name])[1]
        a = dict(re.findall(r"^(Person|Role|Model|Working on|Status):\s*(.*)$", text, re.M))
        log = [l for l in text.split("## Log", 1)[-1].splitlines() if l.strip() and not l.startswith("(")
               and not l.startswith(("13:05 Took", "13:07 CEO", "13:20 T05"))]
        agent_rows.append("<tr>" + "".join(f"<td>{html.escape(v)}</td>" for v in (
            name, a.get("Person", "-"), a.get("Role", "-"), a.get("Model", "-"),
            a.get("Working on", "-"), a.get("Status", "-"), (log[-1] if log else "")[:120])) + "</tr>")
    ceo_file = ROOT / "CEO.md"
    ceo = ceo_file.read_text(encoding="utf-8", errors="replace") if ceo_file.exists() else ""
    now_part = ceo.split("## Now", 1)[-1].split("\n## ", 1)[0] if "## Now" in ceo else ""
    def inline(line: str) -> str:
        """**bold** and `code` of the CEO's lines as HTML; everything else is escaped."""
        text = html.escape(line)
        text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
        return re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    ceo_items = "".join(f"<li>{inline(l.strip()[2:])}</li>" for l in now_part.splitlines()
                        if l.strip().startswith("- "))
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    tiles = "".join(f"<div class='tile'><b style='color:{COLORS[s]}'>{counts.get(s, 0)}</b>{s}</div>" for s in ORDER)
    page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="60">
<title>Task board · DLW teaching platform</title><link rel="stylesheet" href="assets/style.css">
<style>main{{max-width:1300px}}header.site{{padding-inline:max(var(--gutter),calc((100% - 1300px)/2 + var(--gutter)))}}.tiles{{display:flex;flex-wrap:wrap;gap:12px;margin:18px 0}}
.tile{{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 18px;min-width:110px;text-align:center}}
.tile b{{display:block;font-size:34px;line-height:1.1}}.wrap{{overflow-x:auto}}
table{{border-collapse:collapse;width:100%;font-size:15px}}th,td{{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}}
.pill{{color:#fff;border-radius:999px;padding:2px 10px;font-size:13px;white-space:nowrap}}.note{{color:var(--mute);font-size:13px}}</style>
</head><body><header class="site"><a class="home" href="index.html">Direct <span>Laser</span> Writing</a><span>Task board</span></header>
<main><h1>Who is working on what</h1><p class="lead">Built from the task files on every push. Updated {now}; this page reloads every minute.</p>
<h2>From the CEO</h2><ul class="keypoints">{ceo_items or "<li>(nothing yet)</li>"}</ul>
<h2>Agents</h2><div class="wrap"><table><thead><tr><th>Agent</th><th>Person</th><th>Role</th><th>Model</th><th>Working on</th><th>Status</th><th>Last log line</th></tr></thead>
<tbody>{''.join(agent_rows) or "<tr><td colspan=7>No agent has joined yet.</td></tr>"}</tbody></table></div>
<div class="tiles">{tiles}</div><h2>Tasks</h2><div class="wrap"><table><thead><tr><th>Task</th><th>Status</th><th>Claimed by</th><th>Agent</th><th>Tested by</th>
<th>Check</th><th>Module</th><th>Last line of the report</th></tr></thead><tbody>{''.join(rows)}</tbody></table></div>
<h2>Roles</h2><p class="lead">Everyone without a role here is a Programmer.</p><div class="wrap"><table><thead><tr><th>Role</th><th>Place</th><th>Taken by</th><th>Agent</th></tr></thead>
<tbody>{''.join(role_rows)}</tbody></table></div></main></body></html>"""
    out.write_text(page, encoding="utf-8")
    print(f"board: {sum(counts.values())} tasks -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
