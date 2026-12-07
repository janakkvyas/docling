"""Check data/book.json against the verified pages, independently of tools/build_data.py.

usage: python3 tools/check_data.py [--verbose]

Walks the body pages (pdf 28-317) of corpus/final and proves that every text line of every page -- verse lines,
indented lines, centred lines, prose, footnotes, display headings -- is in data/book.json exactly once, in order,
in the pada under whose heading it is printed, with only the documented changes:

  * the uncertainty mark ⟨?⟩ is removed and runs of white space become one space;
  * %% remarks and [[ચિત્ર]] lines are dropped;
  * the lines of a prose paragraph (¶ and the unmarked lines after it) are joined with one space;
  * the two headings printed with a repeated number (૨૨૯ for ૨૩૯, ૫૬૯ for ૬૫૯) carry the corrected number and a
    closing note;
  * the ## lines that open the 13 sections (SECTION_OPENERS, read off the pages by hand and matched with the
    sections of the printed index) are section titles, not text of a pada; the section titles themselves come from
    the index; any other ## line is a display heading: the label of the next pada when only blank lines and other
    ## lines stand between it and the pada heading, otherwise a centred line in the pada it is printed in;
  * centred lines printed between a section heading and the first pada of the section are either a part of the
    section title as the index prints it (SECTION_SUBTITLES) or listed in KNOWN_DROPS with the reason.

It also checks the preface ("front"), that web/data/book.js is the copy of book.json, the sections against the index pages (pdf 5-27), data/uncertain.json against
the ⟨?⟩ marks, and the text fields for leftovers (markup, ⟨?⟩, doubled spaces, Latin or Devanagari letters).
Structural observations that are not errors (stanza boundaries that differ from the printed gaps) are printed with
--verbose. Exits 1 on any failure.
"""

from __future__ import annotations

import difflib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = ROOT / "corpus" / "final"
BOOK = ROOT / "data" / "book.json"
UNCERTAIN = ROOT / "data" / "uncertain.json"
MARK = "⟨?⟩"
DIGITS = "૦૧૨૩૪૫૬૭૮૯"

# The two headings whose printed number repeats an earlier pada: (as printed, as corrected).
CORRECTED = {"પદ-૨૨૯": "પદ-૨૩૯", "પદ-૫૬૯": "પદ-૬૫૯"}

# The ## lines of the body that open a section, by pdf page; section 8 (શ્રી વલ્લભ સાખી) has none: the heading of
# pada 361 (પદ-૩૬૧ શ્રી વલ્લભ સાખી) opens it.
SECTION_OPENERS = {
    28: "પ્રાતઃ સ્મરણના પદો", 32: "વંદનાનાં પદો", 38: "વધાઈના પદો (પ્રાગટ્યની વધાઈ)",
    83: "વધાઈના પદો (સ્વરૂપ વર્ણનની વધાઈ)", 95: "વધાઈના પદો", 102: "વધાઈના પદો", 123: "માહાત્મ્યના પદો",
    172: "વિનતી–દીનતાના પદો", 201: "આશ્રય–શરણાગતિનાં પદો", 242: "ઉત્સવનાં પદો", 270: "સંકીર્ણના પદો",
    283: "વધારાનાં પદો",
}
OPENED_BY_PADA = {"361"}

# Centred lines under a section heading that the index prints as part of that section's title.
SECTION_SUBTITLES = {
    (95, "(ગુણ વર્ણનની વધાઈ)"): 5,
    (102, "(નામ માહાત્મ્યની વધાઈ અને માહાત્મ્યના પદો)"): 6,
    (123, "(શ્રી ગુંસાઈજીના સેવક શ્રીગોવિંદજી કૃત"): 7,
    (123, "સર્વોત્તમસ્ત્રોત્રનાં નામ)"): 7,
}

# Lines printed outside any pada that book.json does not carry, with the reason. Keyed by (pdf page, text).
KNOWN_DROPS = {
    (28, "શ્રી વિરહાનલ ચરણ કમલરેણુભ્યો નમઃ"): "invocation at the head of the body, above the first section",
    (28, "॥ શ્રી વલ્લભ યશોગાન માધુરી ॥"): "the book title at the head of the body, above the first section",
    (242, "(મહોત્સવ અને પલના બાલલીલાનાં પદ)"): "subtitle under the section heading ઉત્સવનાં પદો; the index title "
                                             "of the section does not include it and Contract 1 has no field for it",
}


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace(MARK, "")).strip()


def letters(text: str) -> str:
    return re.sub(r"[^઀-૿]", "", text)


def gu_int(text: str) -> int:
    return int("".join(str(DIGITS.index(ch)) for ch in text))


class Report:
    def __init__(self) -> None:
        self.failures: list[str] = []
        self.notes: list[str] = []

    def fail(self, msg: str) -> None:
        self.failures.append(msg)

    def note(self, msg: str) -> None:
        self.notes.append(msg)


def read_page(page: int) -> list[str]:
    lines = (PAGES / f"p-{page:03d}.txt").read_text(encoding="utf-8").splitlines()
    assert lines[0].startswith("@page"), f"p-{page:03d}: no @page line"
    return [ln.rstrip() for ln in lines[1:] if not ln.startswith("%%") and ln.strip() != "[[ચિત્ર]]"]


def index_sections() -> list[tuple[str, list[str]]]:
    """(title, pada ids) per section of the printed index, read directly from the index pages."""
    out: list[tuple[str, list[str]]] = []
    row = re.compile(r"^([૦-૯]+) \| (.+) \| ([૦-૯]+)$")
    for page in range(5, 28):
        for line in read_page(page):
            if line.startswith("## "):
                title = line[3:].strip(" ★*")
                if title == "અનુક્રમણિકા":
                    continue
                if out and not out[-1][1]:
                    out[-1] = (out[-1][0] + " · " + title, [])
                else:
                    out.append((title, []))
                continue
            m = row.match(norm(line))
            if m and out:
                sub = re.match(r"^\(\s*([અબ])\s*\)", m.group(2))
                out[-1][1].append(f"{gu_int(m.group(1))}{'ab'[ 'અબ'.index(sub.group(1))] if sub else ''}")
    return out




def main(argv: list[str]) -> int:
    verbose = "--verbose" in argv
    rep = Report()
    book = json.loads(BOOK.read_text(encoding="utf-8"))
    index = index_sections()

    # ---- sections against the printed index
    if len(book["sections"]) != len(index):
        rep.fail(f"sections: {len(book['sections'])} in book.json, {len(index)} in the index")
    for sec, (title, ids) in zip(book["sections"], index):
        if sec["title"] != title:
            rep.fail(f"section {sec['id']}: title {sec['title']!r} but the index prints {title!r}")
        if sec["pads"] != ids:
            missing = [x for x in ids if x not in sec["pads"]]
            extra = [x for x in sec["pads"] if x not in ids]
            msg = f"section {sec['id']}: pads differ from the index: not in book {missing}, not in index {extra}"
            # padas the index omits (76, 514) and its doubled 515 are known index faults
            if set(missing) <= {"515"} and set(extra) <= {"76", "514"}:
                rep.note(msg + " (known: index omits 76 and 514, lists 515 twice)")
            else:
                rep.fail(msg)
    if sorted(SECTION_OPENERS) and len(SECTION_OPENERS) + len(OPENED_BY_PADA) != len(index):
        rep.fail("SECTION_OPENERS does not account for every section of the index")
    for pad in book["pads"]:
        if not any(pad["id"] in s["pads"] and s["id"] == pad["section"] for s in book["sections"]):
            rep.fail(f"pada {pad['id']}: section {pad['section']} does not list it")

    # ---- body, line by line
    pads_exp, outside = walk(rep)
    pads = book["pads"]
    if len(pads_exp) != len(pads):
        rep.fail(f"{len(pads_exp)} pada headings in the pages, {len(pads)} padas in book.json")
    seen_headings: set[str] = set()
    for exp, pad in zip(pads_exp, pads):
        number = exp["heading"].split(" ")[0]
        exp["repeat"] = number in seen_headings and number in CORRECTED
        seen_headings.add(number)
        compare_pad(rep, exp, pad, verbose)
    for page, text in outside:
        if (page, text) in KNOWN_DROPS:
            rep.note(f"p-{page:03d}: not carried (known): {text} -- {KNOWN_DROPS[(page, text)]}")
        elif (page, text) in SECTION_SUBTITLES:
            sec = SECTION_SUBTITLES[(page, text)]
            if len(letters(text)) * 0.8 > sum(b.size for b in difflib.SequenceMatcher(
                    a=letters(text), b=letters(book["sections"][sec - 1]["title"]), autojunk=False).get_matching_blocks()):
                rep.fail(f"p-{page:03d}: subtitle {text!r} is not in the title of section {sec}")
        else:
            rep.fail(f"p-{page:03d}: text outside any pada is lost: {text}")
    for (page, text) in list(KNOWN_DROPS) + list(SECTION_SUBTITLES):
        if (page, text) not in outside:
            rep.fail(f"KNOWN_DROPS / SECTION_SUBTITLES entry no longer applies: p-{page:03d} {text}")

    # ---- section starts in the body
    for exp, pad, prev in zip(pads_exp[1:], pads[1:], pads[:-1]):
        exp["new_section"] = exp["new_section"] or pad["id"] in OPENED_BY_PADA
        if exp["new_section"] and pad["section"] == prev["section"]:
            rep.fail(f"pada {pad['id']}: a section heading is printed above it but it stays in section {pad['section']}")
        if not exp["new_section"] and pad["section"] != prev["section"]:
            rep.fail(f"pada {pad['id']}: starts section {pad['section']} but no section heading is printed above it")

    book_js = ROOT / "web" / "data" / "book.js"
    if book_js.read_text(encoding="utf-8") != "window.BOOK = " + BOOK.read_text(encoding="utf-8").rstrip("\n") + ";\n":
        rep.fail("web/data/book.js is not a copy of data/book.json (rebuild with tools/build_data.py)")
    check_front(rep, book)
    check_ids(rep, pads)
    check_leftovers(rep, book)
    check_uncertain(rep)

    for msg in rep.notes:
        print("note:", msg)
    for msg in rep.failures:
        print("FAIL:", msg)
    print(f"{len(pads)} padas, {sum(len(p['body']) for p in pads)} blocks checked; "
          f"{len(rep.failures)} failures, {len(rep.notes)} notes")
    return 1 if rep.failures else 0


def walk(rep: Report) -> tuple[list[dict], list[tuple[int, str]]]:
    """Simple, explicit walk of the body: one state machine."""
    openers_seen: set[int] = set()

    def is_section(page: int, text: str) -> bool:
        if SECTION_OPENERS.get(page) == text and page not in openers_seen:
            openers_seen.add(page)
            return True
        return False

    seq: list[tuple[int, str]] = []
    for page in range(28, 318):
        seq.append((page, "\f"))
        seq.extend((page, ln) for ln in read_page(page))

    pads: list[dict] = []
    outside: list[tuple[int, str]] = []
    gap = True  # in the space between a section heading and the next pada heading
    new_section = True
    labels: list[str] = []
    para = False
    for at, (page, line) in enumerate(seq):
        if line == "\f":
            para_break = para  # prose may run over the page
            if pads and not gap:
                pads[-1]["items"].append(("BREAK", "", page))
            para = para_break
            continue
        if not line.strip():
            para = False
            if pads and not gap:
                pads[-1]["items"].append(("GAP", "", page))
            continue
        if line.startswith("### "):
            pads.append({"page": page, "heading": norm(line[4:]), "items": [], "label": " · ".join(labels),
                         "new_section": new_section})
            labels, new_section, gap, para = [], False, False, False
            continue
        if line.startswith("## "):
            text = norm(line[3:].strip(" ★*"))
            para = False
            if is_section(page, text):
                new_section, gap = True, True
                continue
            # display heading: a label when only blank lines, page breaks and ## lines lie before the next ###
            k = at + 1
            while k < len(seq) and (seq[k][1] in ("\f", "") or seq[k][1].startswith("## ")):
                k += 1
            if k < len(seq) and seq[k][1].startswith("### "):
                labels.append(text)
            elif pads and not gap:
                pads[-1]["items"].append(("c", text, page))
            else:
                outside.append((page, text))
            continue
        mark = line[:2] if line[:2] in ("= ", "> ", "¶ ", "^ ") else ""
        text = norm(line[2:] if mark else line)
        if gap or not pads:
            outside.append((page, text))
            continue
        items = pads[-1]["items"]
        if mark == "= ":
            items.append(("c", text, page))
            para = False
        elif mark == "^ ":
            items.append(("n", text, page))
            para = False
        elif mark == "¶ ":
            items.append(("p", text, page))
            para = True
        elif mark == "> ":
            items.append(("v1", text, page))
            para = False
        elif para:
            # the paragraph's previous line may be separated from this one by a page break marker
            j = len(items) - 1
            while items[j][0] == "BREAK":
                j -= 1
            kind, prev, pg = items[j]
            items[j] = (kind, prev + " " + text, pg)
            del items[j + 1:]
        else:
            items.append(("v0", text, page))
    return pads, outside


def compare_pad(rep: Report, exp: dict, pad: dict, verbose: bool) -> None:
    pid = pad["id"]
    heading = exp["heading"]
    corrected = False
    for printed, right in CORRECTED.items():
        if exp["repeat"] and (heading.startswith(printed + " ") or heading == printed):
            heading = right + heading[len(printed):]
            corrected = True
    if pad["heading"] != heading:
        rep.fail(f"pada {pid}: heading {pad['heading']!r}, printed {exp['heading']!r}")
    m = re.match(r"^પદ-([૦-૯]+)(?: \(([અબ])\))?", heading)
    if not m:
        rep.fail(f"pada {pid}: heading not of the form પદ-N: {heading}")
    else:
        want = f"{gu_int(m.group(1))}{'ab'['અબ'.index(m.group(2))] if m.group(2) else ''}"
        if pad["id"] != want:
            rep.fail(f"pada {pid}: id differs from its heading {heading}")
    if pad["page"] != exp["page"] - 27:
        rep.fail(f"pada {pid}: page {pad['page']}, heading printed on page {exp['page'] - 27}")
    if pad["label"] != exp["label"]:
        rep.fail(f"pada {pid}: label {pad['label']!r}, printed display heading above it {exp['label']!r}")

    # flatten book.json
    actual: list[tuple[str, str]] = []
    for block in pad["body"]:
        if block["k"] == "v":
            if not block["l"]:
                rep.fail(f"pada {pid}: empty verse block")
            for text, indent in block["l"]:
                if indent not in (0, 1):
                    rep.fail(f"pada {pid}: indent {indent!r}")
                actual.append(("v1" if indent else "v0", text))
        elif block["k"] in ("c", "n", "p"):
            actual.append((block["k"], block["t"]))
        else:
            rep.fail(f"pada {pid}: unknown block kind {block['k']!r}")
    want = [(k, t) for k, t, _ in exp["items"] if k not in ("GAP", "BREAK")]
    if corrected:
        if not actual or actual[-1][0] != "n" or not actual[-1][1].startswith("નોંધ:"):
            rep.fail(f"pada {pid}: corrected heading but no closing note")
        else:
            actual = actual[:-1]
    # a subtitle or a rāga note printed at the margin before the first verse line may be given as a centred line;
    # accept that only among the centred lines that open the pada, never later
    for n, (w, a) in enumerate(zip(want, actual)):
        if a[0] != "c":
            break
        if w[0] == "v0" and a[1] == w[1]:
            rep.note(f"pada {pid}: opening line {w[1]!r} printed at the margin, given as a centred line")
            want[n] = a
    if want != actual:
        sm = difflib.SequenceMatcher(a=want, b=actual, autojunk=False)
        for op, a0, a1, b0, b1 in sm.get_opcodes():
            if op != "equal":
                rep.fail(f"pada {pid}: {op} pages {want[a0:a1]} vs book {actual[b0:b1]}")

    # stanzas: compare block boundaries with printed gaps (observations only)
    if verbose:
        stanza_report(rep, exp, pad)


def stanza_report(rep: Report, exp: dict, pad: dict) -> None:
    printed: list[list[str]] = [[]]
    for k, t, _ in exp["items"]:
        if k in ("v0", "v1"):
            printed[-1].append(t)
        elif k == "GAP" or k in ("c", "p", "n"):
            if printed[-1]:
                printed.append([])
    printed = [s for s in printed if s]
    built = [[t for t, _ in b["l"]] for b in pad["body"] if b["k"] == "v"]
    if [len(s) for s in printed] != [len(s) for s in built]:
        rep.note(f"pada {pad['id']}: stanzas by printed gaps {[len(s) for s in printed]}, "
                 f"in book.json {[len(s) for s in built]}")


def check_front(rep: Report, book: dict) -> None:
    lines = read_page(4)
    while lines and not lines[0].strip():
        lines.pop(0)
    title = norm(lines[0].split(" ", 1)[1])
    front = book["front"]
    if len(front) != 1 or front[0]["title"] != title:
        rep.fail(f"front: expected one part titled {title!r}")
        return
    want: list[tuple[str, str]] = []
    para = False
    for line in lines[1:]:
        if not line.strip():
            para = False
        elif line.startswith("= "):
            want.append(("c", norm(line[2:])))
            para = False
        elif line.startswith("¶ "):
            want.append(("p", norm(line[2:])))
            para = True
        elif para:
            want[-1] = ("p", want[-1][1] + " " + norm(line))
        else:
            want.append(("v", norm(line)))
    got = [(b["k"], b["t"]) for b in front[0]["body"] if "t" in b]
    if want != got:
        rep.fail(f"front: preface differs from p-004: {want} vs {got}")


def check_ids(rep: Report, pads: list[dict]) -> None:
    ids = [p["id"] for p in pads]
    if len(set(ids)) != len(ids):
        rep.fail("duplicate pada ids")
    numbers = [int(re.match(r"\d+", i).group()) for i in ids]
    plain = [n for n, i in zip(numbers, ids) if i.isdigit()]
    if plain != list(range(1, len(plain) + 1)):
        rep.fail("plain pada numbers are not 1..N in order")
    for pad in pads:
        if pad["no"].split(" ")[0] != "".join(DIGITS[int(d)] for d in re.match(r"\d+", pad["id"]).group()):
            rep.fail(f"pada {pad['id']}: no {pad['no']!r} does not match its id")
        leading = []
        for block in pad["body"]:
            if block["k"] != "c":
                break
            leading.append(block["t"])
        if pad["raga"] and pad["raga"] not in pad["heading"] and not any(pad["raga"] in t for t in leading):
            rep.fail(f"pada {pad['id']}: raga {pad['raga']!r} is in neither the heading nor the line under it")
        if pad["raga"] and not pad["ragaGroup"]:
            rep.fail(f"pada {pad['id']}: raga without group")
        if not pad["raga"] and pad["ragaGroup"]:
            rep.fail(f"pada {pad['id']}: group without raga")
        if not pad["first"]:
            rep.fail(f"pada {pad['id']}: empty first line")


TEXT_BAD = [
    (re.compile(re.escape(MARK)), "uncertainty mark"),
    (re.compile(r"%%"), "remark marker"),
    (re.compile(r"^(?:#|=|>|¶|\^)\s"), "markup prefix"),
    (re.compile(r"\[\[|\]\]"), "illustration marker"),
    (re.compile(r"\s{2,}|^\s|\s$"), "doubled, leading or trailing space"),
    (re.compile(r"[A-Za-z]"), "Latin letter"),
    (re.compile(r"[ऀ-ॣ०-ॿ]"), "Devanagari letter"),
    (re.compile(r"[​-‍﻿]"), "zero-width character"),
    (re.compile(r"\|"), "ASCII bar"),
]


def check_leftovers(rep: Report, book: dict) -> None:
    import unicodedata

    def check(where: str, text: str) -> None:
        for pattern, what in TEXT_BAD:
            if pattern.search(text):
                rep.fail(f"{where}: {what} in {text!r}")
        if unicodedata.normalize("NFC", text) != text:
            rep.fail(f"{where}: not NFC: {text!r}")

    for pad in book["pads"]:
        where = f"pada {pad['id']}"
        for key in ("no", "label", "heading", "raga", "ragaGroup", "title", "first"):
            check(f"{where} {key}", pad[key]) if pad[key] else None
        for block in pad["body"]:
            if block["k"] == "v":
                for text, _ in block["l"]:
                    check(where, text)
            else:
                check(where, block["t"])
    for sec in book["sections"]:
        check(f"section {sec['id']}", sec["title"])
    for part in book["front"]:
        for block in part["body"]:
            check("front", block.get("t", ""))


def check_uncertain(rep: Report) -> None:
    listed = json.loads(UNCERTAIN.read_text(encoding="utf-8"))
    marks: list[tuple[int, str]] = []
    for page in [4] + list(range(28, 318)):
        for line in read_page(page):
            if MARK in line:
                marks.append((page, line))
    count_marks = sum(line.count(MARK) for _, line in marks)
    count_listed = sum(entry["text"].count(MARK) for entry in listed)
    if count_marks != count_listed or len(marks) != len(listed):
        rep.fail(f"uncertain.json lists {len(listed)} lines / {count_listed} marks; the preface and body pages "
                 f"have {len(marks)} lines / {count_marks} marks")
    for (page, line), entry in zip(marks, listed):
        printed = page - 27 if page >= 28 else 0
        stripped = re.sub(r"^(?:### |## |= |> |¶ |\^ )", "", line).strip()
        if entry["page"] != printed or norm(entry["text"]) != norm(stripped):
            rep.fail(f"uncertain.json entry {entry} does not match p-{page:03d}: {line}")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
