"""Write VERIFICATION.md: what was checked, what was changed, and what is still open, page by page.

usage: python3 tools/report.py

Reads the verifier logs (corpus/notes/p-NNN.md), the first readings (corpus/r2), the settled pages
(corpus/final), the machine readings (corpus/r1) and, when present, the audit readings (corpus/audit) and the
index cross-check (corpus/index_check.txt). Everything in the report is counted from those files; nothing is
typed in by hand.
"""

from __future__ import annotations

import difflib
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CORPUS = ROOT / "corpus"
HEADER = re.compile(r"report words examined:\s*(\d+).*?changes:\s*(\d+).*?left uncertain:\s*(\d+)")
MARKS = ("### ", "## ", "> ", "= ", "¶ ", "^ ")
PUNCT = str.maketrans("", "", "।॥|.,;:!?'\"“”‘’`()[]{}-–—*…‌‍")


def words(path: Path) -> list[str]:
    out: list[str] = []
    for line in path.read_text(encoding="utf-8").splitlines()[1:]:
        if line.startswith("%%") or line == "[[ચિત્ર]]":
            continue
        for mark in MARKS:
            if line.startswith(mark):
                line = line[len(mark):]
                break
        for word in line.replace("⟨?⟩", "").replace(" | ", " ").split():
            word = unicodedata.normalize("NFC", word).translate(PUNCT)
            if word:
                out.append(word)
    return out


def word_changes(a: Path, b: Path) -> tuple[int, int]:
    """(words of a, words that differ between a and b)."""
    wa, wb = words(a), words(b)
    matcher = difflib.SequenceMatcher(a=wa, b=wb, autojunk=False)
    same = sum(i2 - i1 for tag, i1, i2, _, _ in matcher.get_opcodes() if tag == "equal")
    return len(wa), max(len(wa), len(wb)) - same


def section(text: str, title: str) -> list[str]:
    match = re.search(rf"^## {re.escape(title)}.*?\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not match:
        return []
    items: list[str] = []
    for line in match.group(1).splitlines():
        if line.startswith("- "):
            items.append(line[2:].strip())
        elif line.strip() and items:
            items[-1] += " " + line.strip()
    return items


def adjudication() -> dict[str, int]:
    """Verdicts of the adjudication logs (corpus/notes/adjudication), counted by kind."""
    tally = {"pages": 0, "differences": 0, "final": 0, "second": 0, "other": 0, "open": 0,
             "hints": 0, "hints_corrected": 0, "marks": 0, "marks_removed": 0, "marks_kept": 0}
    for log in sorted(CORPUS.glob("notes/adjudication/p-*.md")):
        tally["pages"] += 1
        for line in log.read_text(encoding="utf-8").splitlines():
            if not line.startswith("|") or re.match(r"\|\s*(#|-)", line):
                continue
            cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
            if len(cells) < 6:
                continue
            kind, verdict = cells[1].upper(), cells[5].lower()
            if kind.startswith("HINT"):
                tally["hints"] += 1
                tally["hints_corrected"] += "corrected" in verdict
            elif kind.startswith("UNCERTAIN"):
                tally["marks"] += 1
                tally["marks_removed"] += "removed" in verdict
                tally["marks_kept"] += "kept" in verdict or "open" in verdict
            else:
                tally["differences"] += 1
                for name in ("second", "other", "open", "final"):
                    if verdict.startswith(name):
                        tally[name] += 1
                        break
    return tally


def sweep() -> tuple[dict[str, int], list[str]]:
    """Verdicts of the targeted check of look-alike words (corpus/notes/sweep*), and the words left open."""
    tally = {"pages": 0, "words": 0, "corrected": 0, "open": 0}
    still_open: list[str] = []
    for log in sorted(list(CORPUS.glob("notes/sweep/p-*.md")) + list(CORPUS.glob("notes/sweep2/p-*.md"))):
        tally["pages"] += 1
        for line in log.read_text(encoding="utf-8").splitlines():
            if not line.startswith("|") or re.match(r"\|\s*(#|-)", line):
                continue
            cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
            if len(cells) < 5:
                continue
            verdict = cells[4].lower()
            tally["words"] += 1
            if "corrected" in verdict:
                tally["corrected"] += 1
            elif "open" in verdict:
                tally["open"] += 1
                still_open.append(f"{log.stem} — {cells[1]} `{cells[2]}`: {cells[5] if len(cells) > 5 else ''}")
    return tally, still_open


def second_reading() -> tuple[int, int, int]:
    """(pages compared, words, word-level differences) between the settled text and the second reading."""
    pages = words_total = differing = 0
    for final in sorted(CORPUS.glob("final/p-*.txt")):
        other = CORPUS / "r3" / final.name
        if other.exists() and int(final.stem[2:]) > 3:
            count, changed = word_changes(final, other)
            pages += 1
            words_total += count
            differing += changed
    return pages, words_total, differing


def main() -> int:
    pages = sorted(CORPUS.glob("final/p-*.txt"))
    total_words = changed_words = 0
    examined = declared_changes = 0
    uncertain: list[str] = []
    misprints: list[str] = []
    rows: list[str] = []
    missing_notes: list[str] = []
    for final in pages:
        name = final.stem
        r2 = CORPUS / "r2" / final.name
        count, changed = word_changes(r2, final) if r2.exists() else (len(words(final)), 0)
        total_words += len(words(final))
        changed_words += changed
        notes = CORPUS / "notes" / f"{name}.md"
        flags = final.read_text(encoding="utf-8").count("⟨?⟩")
        if notes.exists():
            text = notes.read_text(encoding="utf-8")
            header = HEADER.search(text)
            if header:
                examined += int(header.group(1))
                declared_changes += int(header.group(2))
            uncertain += [f"{name} — {item}" for item in section(text, "Still uncertain")]
            found = section(text, "Suspected misprints")
            misprints += [f"{name} — {item}" for item in found]
            rows.append(f"| {name[2:]} | {count} | {changed} | {header.group(1) if header else '?'} | {flags} | {len(found)} |")
        else:
            missing_notes.append(name)
            rows.append(f"| {name[2:]} | {count} | {changed} | – | {flags} | – |")

    out: list[str] = ["# Verification report — શ્રી વલ્લભ યશોગાન માધુરી", ""]
    out.append("Generated by `tools/report.py` from the files under `corpus/`. Pages are pdf page numbers of the scan "
               "(body pages 28–317 are printed pages 1–290).")
    out += ["", "## Summary", ""]
    out.append(f"- Pages settled: **{len(pages)}** of 318; words in the settled text: **{total_words}**.")
    out.append(f"- Words in which the settled text now differs from the first blind reading, after every round of "
               f"checking: **{changed_words}** ({100 * changed_words / max(1, total_words):.2f} % of all words).")
    out.append(f"- Words examined individually at high enlargement because no machine reading confirmed them: "
               f"**{examined}**.")
    flags_total = sum(p.read_text(encoding="utf-8").count("⟨?⟩") for p in pages)
    out.append(f"- Readings still marked uncertain in the text: **{flags_total}**; suspected misprints of the printed "
               f"book (kept as printed): **{len(misprints)}**.")
    if missing_notes:
        out.append(f"- Pages without a verifier log: {', '.join(missing_notes)}.")
    tally = adjudication()
    if tally["pages"]:
        out.append(f"- Adjudication logs: **{tally['pages']}** pages. Differences between the two independent readings "
                   f"settled on the page image: **{tally['differences']}** — the settled text was right in "
                   f"{tally['final']}, the second reading in {tally['second']}, neither in {tally['other']}, and "
                   f"{tally['open']} could not be decided. (The second reading was made after the settled text and "
                   "independently of it; the count of differences is taken from these logs, since the settled text "
                   "has since been corrected.)")
        wrong = tally["second"] + tally["other"]
        out.append(f"- Words of the settled text that this second reading showed to be wrong, and that were "
                   f"corrected: **{wrong}** ({100 * wrong / max(1, total_words):.3f} % of all words).")
        out.append(f"- Places where the printed index and the body give a first line differently, each checked on "
                   f"both pages: **{tally['hints']}** checks, **{tally['hints_corrected']}** corrections; the rest "
                   "are differences in the print itself.")
        out.append(f"- Uncertainty marks reviewed: **{tally['marks']}** ({tally['marks_removed']} removed as not in "
                   f"real doubt, {tally['marks_kept']} kept).")
    swept, swept_open = sweep()
    if swept["pages"]:
        out.append(f"- Targeted check of words that two agreeing readers could both misread (words beginning with "
                   f"ઇ / ઈ, words on કુલ / ફુલ, સ્ર / સ્ત્ર, and rare words one look-alike letter from a common word): "
                   f"**{swept['words']}** words examined on the page image, **{swept['corrected']}** corrected, "
                   f"{swept['open']} that the letter shapes cannot decide.")
    index_report = CORPUS / "index_check.txt"
    if index_report.exists():
        out.append(f"- Index cross-check: {index_report.read_text(encoding='utf-8').strip().splitlines()[-1]}.")
    out += ["", "## Readings still uncertain", ""]
    out += [f"- {item}" for item in uncertain] or ["None."]
    if swept_open:
        out += ["", "## Look-alike letters the scan cannot decide (the reading given is the one that makes sense)", ""]
        out += [f"- {item}" for item in swept_open]
    out += ["", "## Suspected misprints in the printed book (printed form kept)", ""]
    out += [f"- {item}" for item in misprints] or ["None."]
    out += ["", "## Page table", "",
            "| page | words | changed since first reading | report words examined | ⟨?⟩ left | misprints noted |",
            "|---|---|---|---|---|---|"]
    out += rows
    text = "\n".join(out) + "\n"
    (ROOT / "VERIFICATION.md").write_text(text, encoding="utf-8")
    print(f"{len(pages)} pages, {total_words} words, {changed_words} changed by verifiers, "
          f"{flags_total} uncertain, {len(misprints)} suspected misprints")
    return 0


if __name__ == "__main__":
    sys.exit(main())
