"""Compare a transcription of each page with the machine readings and list every word no machine reading confirms.

usage: python3 tools/compare.py READING_DIR OUT_DIR [PAGE ...]

READING_DIR holds p-NNN.txt files in the markup of TRANSCRIPTION.md (corpus/r2 or corpus/final). The machine
readings are the three Tesseract runs under corpus/r1/{guj,script,guj15}. For every page a report is written to
OUT_DIR/p-NNN.md and a summary line is printed. A word of the reading is *confirmed* when at least one machine
reading has the same word at the same place; everything else is listed for a human-grade check on the image,
together with words that two or more machine readings have but the reading lacks (possible omissions).
"""

from __future__ import annotations

import difflib
import re
import sys
import unicodedata
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MACHINES = ("guj", "script", "guj15")
MARKS = ("### ", "## ", "> ", "= ", "¶ ", "^ ")
PUNCT = "।॥|.,;:!?'\"“”‘’`´()[]{}-–—_*★☆…·•~/\\<>=+%#@&^"
STRIP = str.maketrans("", "", PUNCT + "‌‍﻿")
UNCERTAIN = "⟨?⟩"


@dataclass(frozen=True)
class Token:
    text: str
    line: int


def normalise(word: str) -> str:
    return unicodedata.normalize("NFC", word).translate(STRIP)


def reading_tokens(path: Path) -> tuple[list[Token], list[str]]:
    """Words of a marked-up page file, with the 1-based line each one is on."""
    tokens: list[Token] = []
    lines = path.read_text(encoding="utf-8").splitlines()
    for number, line in enumerate(lines, 1):
        if line.startswith(("@page", "%%")) or line.strip() == "[[ચિત્ર]]":
            continue
        for mark in MARKS:
            if line.startswith(mark):
                line = line[len(mark) :]
                break
        line = line.replace(UNCERTAIN, "").replace(" | ", " ")
        for word in line.split():
            text = normalise(word)
            if text:
                tokens.append(Token(text, number))
    return tokens, lines


DIGITS = "૦૧૨૩૪૫૬૭૮૯"
DIGIT_LOOKALIKES = str.maketrans({"ર": "૨", "પ": "૫", "ઉ": "૩", "O": "૦", "o": "૦", "0": "૦", "1": "૧"})


def machine_tokens(path: Path) -> list[str]:
    """Words of a Tesseract page; in a word that holds a digit, letters that look like digits are read as digits."""
    if not path.exists():
        return []
    tokens: list[str] = []
    for word in path.read_text(encoding="utf-8").split():
        text = normalise(word)
        if not text:
            continue
        if any(ch in DIGITS for ch in text) and all(ch in DIGITS or ch in "રપઉOo01" for ch in text):
            text = text.translate(DIGIT_LOOKALIKES)
        tokens.append(text)
    return tokens


def gujarati(text: str) -> bool:
    return any("઀" <= ch <= "૿" for ch in text)


def compare_page(reading: Path) -> tuple[str, dict[str, int]]:
    tokens, lines = reading_tokens(reading)
    words = [token.text for token in tokens]
    confirmed = [False] * len(words)
    alternatives: list[dict[str, str]] = [{} for _ in words]
    extras: dict[tuple[int, str], set[str]] = {}
    spacing_only = [False] * len(words)

    for machine in MACHINES:
        other = machine_tokens(ROOT / "corpus" / "r1" / machine / reading.name)
        matcher = difflib.SequenceMatcher(a=words, b=other, autojunk=False)
        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag == "equal":
                for i in range(i1, i2):
                    confirmed[i] = True
            elif tag == "replace":
                joined = " ".join(other[j1:j2])
                same_letters = "".join(words[i1:i2]) == "".join(other[j1:j2])
                for i in range(i1, i2):
                    alternatives[i][machine] = joined
                    spacing_only[i] = spacing_only[i] or same_letters
            elif tag == "insert":
                anchor = tokens[i1 - 1].line if i1 else (tokens[0].line if tokens else 0)
                for word in other[j1:j2]:
                    if len(word) >= 2 and gujarati(word) and not all(ch in DIGITS for ch in word):
                        extras.setdefault((anchor, word), set()).add(machine)

    out: list[str] = []
    unconfirmed = [i for i, ok in enumerate(confirmed) if not ok]
    real = [i for i in unconfirmed if not spacing_only[i]]
    omissions = sorted((key for key, seen in extras.items() if len(seen) >= 2))
    share = 100 * (len(words) - len(unconfirmed)) / max(1, len(words))
    out.append(f"# {reading.stem}: {len(words)} words, {len(words) - len(unconfirmed)} machine-confirmed ({share:.1f} %)")
    out.append("")
    out.append(f"Unconfirmed words: {len(real)} · spacing-only differences: {len(unconfirmed) - len(real)} · "
               f"possible omissions: {len(omissions)}")
    out.append("")
    if unconfirmed:
        out.append("## Words no machine reading confirms")
        out.append("")
        by_line: dict[int, list[int]] = {}
        for i in unconfirmed:
            by_line.setdefault(tokens[i].line, []).append(i)
        for line_no, indexes in sorted(by_line.items()):
            out.append(f"Line {line_no}: `{lines[line_no - 1]}`")
            for i in indexes:
                alts = " · ".join(f"{m}: {alternatives[i].get(m, '(absent)')}" for m in MACHINES)
                kind = " (word spacing only)" if spacing_only[i] else ""
                out.append(f"  - `{words[i]}`{kind} — machines read: {alts}")
            out.append("")
    if omissions:
        out.append("## Words in two or more machine readings that the transcription lacks (check for omitted text)")
        out.append("")
        for line_no, word in omissions:
            where = f"after line {line_no}: `{lines[line_no - 1]}`" if line_no else "at the top of the page"
            out.append(f"  - `{word}` — {where}")
        out.append("")
    stats = {"words": len(words), "unconfirmed": len(real), "spacing": len(unconfirmed) - len(real),
             "omissions": len(omissions)}
    return "\n".join(out) + "\n", stats


def main(argv: list[str]) -> None:
    reading_dir, out_dir = Path(argv[1]), Path(argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    wanted = {f"p-{int(n):03d}.txt" for n in argv[3:]}
    totals = {"words": 0, "unconfirmed": 0, "spacing": 0, "omissions": 0}
    for reading in sorted(reading_dir.glob("p-*.txt")):
        if wanted and reading.name not in wanted:
            continue
        report, stats = compare_page(reading)
        (out_dir / f"{reading.stem}.md").write_text(report, encoding="utf-8")
        for key, value in stats.items():
            totals[key] += value
        print(f"{reading.stem}  words {stats['words']:4d}  unconfirmed {stats['unconfirmed']:3d}  "
              f"spacing {stats['spacing']:3d}  omissions {stats['omissions']:3d}")
    print(f"TOTAL    words {totals['words']}  unconfirmed {totals['unconfirmed']}  spacing {totals['spacing']}  "
          f"omissions {totals['omissions']}")


if __name__ == "__main__":
    main(sys.argv)
