"""List the words that two agreeing readers could both have got wrong, page by page, for a targeted check.

usage: python3 tools/sweep_candidates.py [OUT_DIR]

Double-keying only exposes an error when the two readers differ. Two kinds of word escape it:

1. Words beginning with ઇ or ઈ (or holding ઇ inside): readers of this typeface take the short ઇ for the long ઈ.
2. Rare words that differ from a much commoner word of this book by one look-alike letter (ક/ફ, મ/ભ, ન/ત, સ/મ,
   વ/ય, બ/વ, ર/સ …): either a misreading both readers share, or a real rarer word or a misprint.
3. Words built on કુલ / ફુલ / ફૂલ, and words written with સ્ર where the print may have the સ્ત્ર ligature:
   both were found mistaken by adjudicators more than once.

A word is skipped when a `%% sic` remark under its line already names it, or when the page's adjudication log
already settled it. One file per page is written to OUT_DIR (default corpus/hints_sweep) and batches of pages of
roughly equal work are printed as JSON.
"""

from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CORPUS = ROOT / "corpus"
WORD = re.compile(r"[઀-૿]+")
PAIRS = [("ક", "ફ"), ("મ", "ભ"), ("ન", "ત"), ("સ", "મ"), ("પ", "ષ"), ("ઘ", "ધ"), ("વ", "ય"), ("દ", "ઘ"), ("ટ", "ઢ"),
         ("ડ", "ક"), ("બ", "વ"), ("થ", "ય"), ("ચ", "ય"), ("ર", "સ"), ("ટ", "ડ"), ("ઠ", "ઢ"), ("ખ", "ય"), ("જ", "ઝ")]
RARE = 3      # a word occurring at most this often …
RATIO = 3     # … whose look-alike occurs at least this many times as often


def main(argv: list[str]) -> None:
    out_dir = Path(argv[1]) if len(argv) > 1 else CORPUS / "hints_sweep"
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("p-*.md"):
        old.unlink()
    lines: dict[int, list[str]] = {}
    where: dict[str, list[tuple[int, int]]] = defaultdict(list)
    for path in sorted((CORPUS / "final").glob("p-*.txt")):
        page = int(path.stem[2:])
        if page < 4:
            continue
        lines[page] = path.read_text(encoding="utf-8").splitlines()
        for number, line in enumerate(lines[page], 1):
            if line.startswith(("@page", "%%")):
                continue
            for match in WORD.finditer(line):
                where[match.group(0)].append((page, number))
    count = {word: len(places) for word, places in where.items()}

    def settled(page: int, number: int, word: str) -> bool:
        page_lines = lines[page]
        if number < len(page_lines) and page_lines[number].startswith("%%") and word in page_lines[number]:
            return True
        log = CORPUS / "notes" / "adjudication" / f"p-{page:03d}.md"
        return log.exists() and word in log.read_text(encoding="utf-8")

    items: dict[int, list[str]] = defaultdict(list)
    for word, places in where.items():
        reasons: list[str] = []
        if word[0] in "ઇઈ" or "ઇ" in word[1:]:
            reasons.append("ઇ or ઈ? compare with a sure ઈ at the end of a word on this page (કોઈ, ભઈ, માઈ)")
        if count[word] <= RARE:
            twins = set()
            for a, b in PAIRS:
                for x, y in ((a, b), (b, a)):
                    for i, ch in enumerate(word):
                        if ch == x:
                            twin = word[:i] + y + word[i + 1:]
                            if count.get(twin, 0) >= RATIO * count[word]:
                                twins.add(f"{twin} ({count[twin]}×)")
            if twins:
                reasons.append("occurs " + str(count[word]) + "× in the book; the look-alike " + ", ".join(sorted(twins))
                               + " is common: which letter is printed here?")
        if any(stem in word for stem in ("ફુલ", "ફૂલ", "કુલ", "કૂલ", "ફુલ્", "કુલ્")):
            reasons.append("ક or ફ? (કુલ and ફુલ/ફૂલ have been taken for each other in this type)")
        if "સ્ર" in word:
            reasons.append("સ્ર or સ્ત્ર? (the સ્ત્ર ligature has two diagonal strokes, as in શાસ્ત્ર; a plain ્ર has one)")
        if not reasons:
            continue
        for page, number in places:
            if not settled(page, number, word):
                items[page].append(f"- L{number} `{word}` — {'; '.join(reasons)}\n  in: {lines[page][number - 1]}")

    for page, entries in sorted(items.items()):
        head = (f"# p-{page:03d}: words to check on the page image\n\n"
                "Both readers agree on these words, but they belong to the kinds of word two readers get wrong in the "
                "same way. Most will be right as transcribed.\n\n")
        (out_dir / f"p-{page:03d}.md").write_text(head + "\n".join(sorted(entries, key=lambda e: int(e.split()[1][1:])))
                                                  + "\n", encoding="utf-8")
    batches: list[list[int]] = []
    current: list[int] = []
    weight = 0
    for page in sorted(items):
        if current and (weight + len(items[page]) > 14 or len(current) >= 6):
            batches.append(current)
            current, weight = [], 0
        current.append(page)
        weight += len(items[page])
    if current:
        batches.append(current)
    print(f"{sum(len(v) for v in items.values())} words on {len(items)} pages; {len(batches)} batches", file=sys.stderr)
    print(json.dumps(batches))


if __name__ == "__main__":
    main(sys.argv)
