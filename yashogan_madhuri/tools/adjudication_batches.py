"""Group the pages that need adjudication into batches of roughly equal work and print them as JSON.

usage: python3 tools/adjudication_batches.py [MAX_ITEMS] [MAX_PAGES]

A page needs adjudication when the two readings differ on it (tools/compare_readings.py), when the index
cross-check left a hint for it (corpus/hints), or when its settled text still carries a ⟨?⟩. Pages are taken in
order and a batch is closed when it holds MAX_ITEMS items (default 14) or MAX_PAGES pages (default 5).
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CORPUS = ROOT / "corpus"


def main(argv: list[str]) -> None:
    max_items = int(argv[1]) if len(argv) > 1 else 14
    max_pages = int(argv[2]) if len(argv) > 2 else 5
    out = subprocess.run([sys.executable, str(ROOT / "tools" / "compare_readings.py"), str(CORPUS / "final"),
                          str(CORPUS / "r3"), str(CORPUS / "diff_r3"), "--names", "final", "second"],
                         capture_output=True, text=True, check=True).stdout
    items: dict[int, int] = {}
    for line in out.splitlines():
        match = re.match(r"p-(\d+)\s+words\s+\d+\s+word\s+(\d+)\s+spacing\s+(\d+)\s+punct\s+(\d+)", line)
        if match:
            items[int(match.group(1))] = sum(int(match.group(i)) for i in (2, 3, 4))
    for hint in CORPUS.glob("hints/p-*.md"):
        page = int(hint.stem[2:])
        items[page] = items.get(page, 0) + sum(1 for line in hint.read_text(encoding="utf-8").splitlines()
                                               if line.startswith("- "))
    for final in CORPUS.glob("final/p-*.txt"):
        marks = final.read_text(encoding="utf-8").count("⟨?⟩")
        if marks:
            page = int(final.stem[2:])
            items[page] = items.get(page, 0) + marks
    done = {int(p.stem[2:]) for p in CORPUS.glob("notes/adjudication/p-*.md")}
    batches: list[list[int]] = []
    current: list[int] = []
    weight = 0
    for page in sorted(items):
        if page in done or page <= 3:
            continue
        if current and (weight + items[page] > max_items or len(current) >= max_pages):
            batches.append(current)
            current, weight = [], 0
        current.append(page)
        weight += items[page]
    if current:
        batches.append(current)
    print(out.splitlines()[-1], file=sys.stderr)
    print(f"{sum(items.values())} items on {len(items)} pages; {len(batches)} batches", file=sys.stderr)
    print(json.dumps(batches))


if __name__ == "__main__":
    main(sys.argv)
