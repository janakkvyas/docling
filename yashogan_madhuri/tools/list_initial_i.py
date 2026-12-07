"""List every word of the settled text that begins with the vowel ઇ or ઈ, page by page, for a targeted check.

usage: python3 tools/list_initial_i.py [OUT_DIR]

The two letters are the pair that both independent readers confuse in the same direction (the short ઇ read as
the long ઈ), so their agreement does not prove the reading. One file per page is written to OUT_DIR (default
corpus/hints_i) with the line number, the word and its line; batches of pages of roughly equal size are printed
as JSON for the workflow that checks them.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORD = re.compile(r"[઀-૿]+")


def main(argv: list[str]) -> None:
    out_dir = Path(argv[1]) if len(argv) > 1 else ROOT / "corpus" / "hints_i"
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("p-*.md"):
        old.unlink()
    counts: dict[int, int] = {}
    for path in sorted((ROOT / "corpus" / "final").glob("p-*.txt")):
        page = int(path.stem[2:])
        if page < 4:
            continue
        items: list[str] = []
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if line.startswith(("@page", "%%")):
                continue
            for match in WORD.finditer(line):
                word = match.group(0)
                if word[0] in "ઇઈ" or "ઇ" in word[1:]:
                    items.append(f"- L{number} `{word}` — in: {line}")
        if items:
            counts[page] = len(items)
            head = (f"# p-{page:03d}: words written with ઇ or ઈ at the start (or ઇ inside)\n\n"
                    "Decide for each, on the page image, whether the print has the short ઇ or the long ઈ.\n\n")
            (out_dir / f"p-{page:03d}.md").write_text(head + "\n".join(items) + "\n", encoding="utf-8")
    batches: list[list[int]] = []
    current: list[int] = []
    weight = 0
    for page in sorted(counts):
        if current and (weight + counts[page] > 12 or len(current) >= 6):
            batches.append(current)
            current, weight = [], 0
        current.append(page)
        weight += counts[page]
    if current:
        batches.append(current)
    print(f"{sum(counts.values())} words on {len(counts)} pages; {len(batches)} batches", file=sys.stderr)
    print(json.dumps(batches))


if __name__ == "__main__":
    main(sys.argv)
