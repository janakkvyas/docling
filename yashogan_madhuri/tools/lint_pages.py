"""Check page files against the markup of TRANSCRIPTION.md and report anything a parser would choke on.

usage: python3 tools/lint_pages.py DIR [--expect-all]

Reports, per file: a wrong or missing @page line, characters outside the allowed repertoire (Devanagari letters,
ZWJ/ZWNJ, ASCII bars in running text, Latin letters outside remarks), malformed pada headings and index rows,
and pada numbers that do not follow one another across the book. With --expect-all, missing pages 1-318 are
errors too. Exit status 1 if anything was found.
"""

from __future__ import annotations

import re
import sys
import unicodedata
from pathlib import Path

GUJ_DIGITS = "૦૧૨૩૪૫૬૭૮૯"
ALLOWED_PUNCT = set(" ।॥.,;:!?'\"“”‘’()[]-–—…*/+=%&૰")
HEADING = re.compile(r"^### પદ\s*[-–—]\s*([૦-૯]+)\s*(\(([અબક])\))?(.*)$")
INDEX_ROW = re.compile(r"^([૦-૯]+) \| (.+) \| ([૦-૯]+)$")
INDEX_PAGES = range(5, 28)
BODY_PAGES = range(28, 318)


def to_int(digits: str) -> int:
    return int("".join(str(GUJ_DIGITS.index(ch)) for ch in digits))


def bad_chars(text: str) -> list[str]:
    found = []
    for ch in text:
        if "઀" <= ch <= "૿" or ch in ALLOWED_PUNCT:
            continue
        if ch in "⟨?⟩":
            continue
        found.append(f"U+{ord(ch):04X} {unicodedata.name(ch, '?')}")
    return sorted(set(found))


def lint_file(path: Path) -> tuple[list[str], list[tuple[int, str]]]:
    problems: list[str] = []
    numbers: list[tuple[int, str]] = []
    page = int(path.stem.split("-")[1])
    text = path.read_text(encoding="utf-8")
    if text != unicodedata.normalize("NFC", text):
        problems.append("not NFC")
    lines = text.splitlines()
    if not lines or not re.fullmatch(rf"@page {page:03d} printed=(\d+|-)", lines[0]):
        problems.append(f"bad first line: {lines[0] if lines else '(empty file)'!r}")
    elif page in BODY_PAGES and lines[0] != f"@page {page:03d} printed={page - 27}":
        problems.append(f"printed page should be {page - 27}: {lines[0]!r}")
    for number, line in enumerate(lines[1:], 2):
        if not line or line.startswith("%%") or line == "[[ચિત્ર]]":
            continue
        if line != line.strip() or "  " in line:
            problems.append(f"L{number}: stray whitespace")
        body = line
        if page in INDEX_PAGES and not line.startswith(("## ", "= ")):
            if not INDEX_ROW.match(line):
                problems.append(f"L{number}: not an index row: {line!r}")
            body = line.replace(" | ", " ")
        else:
            for mark in ("### ", "## ", "> ", "= ", "¶ ", "^ "):
                if line.startswith(mark):
                    body = line[len(mark):]
                    break
            if line.startswith("###"):
                match = HEADING.match(line)
                if not match:
                    problems.append(f"L{number}: pada heading not understood: {line!r}")
                else:
                    numbers.append((to_int(match.group(1)), match.group(3) or ""))
            elif line.startswith("#") and not line.startswith("## "):
                problems.append(f"L{number}: bad heading mark: {line!r}")
        chars = bad_chars(body)
        if chars and page > 3:  # cover, title and imprint pages carry display type and ornaments
            problems.append(f"L{number}: unexpected characters {chars}: {line!r}")
    return problems, numbers


def main(argv: list[str]) -> int:
    directory = Path(argv[1])
    expect_all = "--expect-all" in argv
    total = 0
    sequence: list[tuple[int, int, str]] = []
    present = set()
    for path in sorted(directory.glob("p-*.txt")):
        page = int(path.stem.split("-")[1])
        present.add(page)
        problems, numbers = lint_file(path)
        sequence.extend((page, n, sub) for n, sub in numbers)
        for problem in problems:
            print(f"{path.name}: {problem}")
        total += len(problems)
    previous = (0, "")
    for page, number, sub in sequence:
        ok = (number == previous[0] + 1 and sub in ("", "અ")) or (number == previous[0] and sub > previous[1])
        if not ok:
            print(f"p-{page:03d}: pada {number}{sub} follows pada {previous[0]}{previous[1]}")
            total += 1
        previous = (number, sub)
    if expect_all:
        for page in range(1, 319):
            if page not in present:
                print(f"p-{page:03d}: missing")
                total += 1
    print(f"{len(present)} pages, {len(sequence)} pada headings, {total} problems")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
