"""Compare two transcriptions of each page word by word and list every difference for adjudication.

usage: python3 tools/compare_readings.py DIR_A DIR_B OUT_DIR [--names A_NAME B_NAME] [PAGE ...]

Typical use: `python3 tools/compare_readings.py corpus/final corpus/r3 corpus/diff_r3 --names final second`.
For every page present in both directories a report OUT_DIR/p-NNN.md is written (only when the page has
differences) and a summary line is printed. Three kinds of difference are told apart:

  WORD     the letters or digits differ, or a word is present in one reading only
  SPACING  the same letters, divided into words differently
  PUNCT    the same word with different punctuation attached (daṇḍas, quotation marks, hyphens …)

Layout marks (> ### ## = ¶ and empty lines) are not compared.
"""

from __future__ import annotations

import difflib
import sys
import unicodedata
from dataclasses import dataclass
from pathlib import Path

MARKS = ("### ", "## ", "> ", "= ", "¶ ", "^ ")
PUNCT = "।॥|.,;:!?'\"“”‘’`´()[]{}-–—_*★☆…·•~/\\<>=+%#@&^"
STRIP = str.maketrans("", "", PUNCT + "‌‍﻿")
UNCERTAIN = "⟨?⟩"


@dataclass(frozen=True)
class Token:
    raw: str
    letters: str
    line: int


def tokens(path: Path) -> tuple[list[Token], list[str]]:
    out: list[Token] = []
    lines = path.read_text(encoding="utf-8").splitlines()
    for number, line in enumerate(lines, 1):
        if line.startswith(("@page", "%%")) or line.strip() == "[[ચિત્ર]]":
            continue
        for mark in MARKS:
            if line.startswith(mark):
                line = line[len(mark):]
                break
        line = unicodedata.normalize("NFC", line.replace(UNCERTAIN, "").replace(" | ", " "))
        pending = ""
        for word in line.split():
            letters = word.translate(STRIP)
            if not letters:
                pending += word  # a free-standing punctuation mark belongs to the word before it
                if out and out[-1].line == number:
                    last = out[-1]
                    out[-1] = Token(last.raw + word, last.letters, last.line)
                    pending = ""
                continue
            out.append(Token(pending + word, letters, number))
            pending = ""
    return out, lines


def context(toks: list[Token], lo: int, hi: int) -> str:
    left = " ".join(t.raw for t in toks[max(0, lo - 3):lo])
    mid = " ".join(t.raw for t in toks[lo:hi])
    right = " ".join(t.raw for t in toks[hi:hi + 3])
    return f"{left} «{mid}» {right}".strip()


def compare(a: Path, b: Path, name_a: str, name_b: str) -> tuple[str, dict[str, int]]:
    ta, _ = tokens(a)
    tb, _ = tokens(b)
    matcher = difflib.SequenceMatcher(a=[t.letters for t in ta], b=[t.letters for t in tb], autojunk=False)
    items: list[str] = []
    stats = {"word": 0, "spacing": 0, "punct": 0}
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                x, y = ta[i1 + k], tb[j1 + k]
                if x.raw != y.raw:
                    stats["punct"] += 1
                    items.append(f"PUNCT    {name_a} L{x.line} `{x.raw}`  ·  {name_b} L{y.line} `{y.raw}`\n"
                                 f"         in: {context(ta, i1 + k, i1 + k + 1)}")
            continue
        la = ta[i1].line if i1 < len(ta) else (ta[-1].line if ta else 0)
        lb = tb[j1].line if j1 < len(tb) else (tb[-1].line if tb else 0)
        same = "".join(t.letters for t in ta[i1:i2]) == "".join(t.letters for t in tb[j1:j2])
        kind = "SPACING" if same else "WORD"
        stats["spacing" if same else "word"] += 1
        wa = " ".join(t.raw for t in ta[i1:i2]) or "(nothing)"
        wb = " ".join(t.raw for t in tb[j1:j2]) or "(nothing)"
        items.append(f"{kind:8} {name_a} L{la} `{wa}`  ·  {name_b} L{lb} `{wb}`\n"
                     f"         {name_a}: {context(ta, i1, i2)}\n         {name_b}: {context(tb, j1, j2)}")
    total = sum(stats.values())
    head = (f"# {a.stem}: {name_a} {len(ta)} words · {name_b} {len(tb)} words · differences: {total} "
            f"(word {stats['word']}, spacing {stats['spacing']}, punctuation {stats['punct']})\n\n")
    body = "\n\n".join(f"{n}. {item}" for n, item in enumerate(items, 1))
    stats["words"] = len(ta)
    return head + body + "\n", stats


def main(argv: list[str]) -> None:
    args = argv[1:]
    name_a, name_b = "A", "B"
    if "--names" in args:
        at = args.index("--names")
        name_a, name_b = args[at + 1], args[at + 2]
        del args[at:at + 3]
    dir_a, dir_b, out_dir = Path(args[0]), Path(args[1]), Path(args[2])
    wanted = {f"p-{int(n):03d}.txt" for n in args[3:]}
    out_dir.mkdir(parents=True, exist_ok=True)
    totals = {"words": 0, "word": 0, "spacing": 0, "punct": 0}
    pages = with_diff = 0
    for a in sorted(dir_a.glob("p-*.txt")):
        b = dir_b / a.name
        if not b.exists() or (wanted and a.name not in wanted):
            continue
        report, stats = compare(a, b, name_a, name_b)
        pages += 1
        for key in totals:
            totals[key] += stats[key]
        target = out_dir / f"{a.stem}.md"
        if stats["word"] + stats["spacing"] + stats["punct"]:
            with_diff += 1
            target.write_text(report, encoding="utf-8")
            print(f"{a.stem}  words {stats['words']:4d}  word {stats['word']:3d}  spacing {stats['spacing']:3d}  "
                  f"punct {stats['punct']:3d}")
        elif target.exists():
            target.unlink()
    print(f"TOTAL  pages {pages}  with differences {with_diff}  words {totals['words']}  word {totals['word']}  "
          f"spacing {totals['spacing']}  punct {totals['punct']}")


if __name__ == "__main__":
    main(sys.argv)
