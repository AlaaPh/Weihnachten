#!/usr/bin/env python3
"""Open the home page, the other pages of the site (print lab, showcase, data, library: those
that exist) and every module in a headless browser and record JavaScript errors (GitHub runs this).

    python tools/browser_check.py --json browser.json

The JSON maps a name to its list of errors: "home", the folder of a page ("library") or the
folder of a module ("03-voxel"; tools/board.py looks the modules up by that name).

Needs Playwright (pip install playwright, then python -m playwright install chromium).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TOP_PAGES = ("lab", "showcase", "dashboard", "library")  # the same list as in tools/check.py


def main(argv: list[str]) -> int:
    out = Path(argv[argv.index("--json") + 1]) if "--json" in argv else None
    pages = [ROOT / "index.html"]
    pages += [ROOT / name / "index.html" for name in TOP_PAGES if (ROOT / name / "index.html").is_file()]
    pages += sorted(
        p / "index.html" for p in (ROOT / "modules").iterdir() if p.is_dir() and not p.name.startswith("_"))
    results = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for page_file in pages:
            name = "home" if page_file.parent == ROOT else page_file.parent.name
            errors: list[str] = []
            page = browser.new_page(viewport={"width": 1000, "height": 800})
            page.on("pageerror", lambda exc, errors=errors: errors.append(f"script error: {exc}"))
            page.on("console", lambda msg, errors=errors: errors.append(f"console: {msg.text}")
                    if msg.type == "error" else None)
            try:
                page.goto(page_file.as_uri(), wait_until="load", timeout=15000)
                page.wait_for_timeout(1500)
            except Exception as exc:  # a page that does not load is a result too
                errors.append(f"did not load: {exc}")
            page.close()
            results[name] = errors
            print(("ok      " if not errors else "ERRORS  ") + name)
            for e in errors[:5]:
                print(f"        - {e}")
        browser.close()
    if out:
        out.write_text(json.dumps(results, indent=1), encoding="utf-8")
    return 1 if any(results.values()) else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
