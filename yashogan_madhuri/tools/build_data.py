"""Build the structured book (data/book.json, web/data/book.js) from the verified page files.

usage: python3 tools/build_data.py [PAGES_DIR] [--partial] [--fallback DIR]

PAGES_DIR defaults to corpus/final. Body pages (pdf 28-317) are read in order and split into sections, padas,
stanzas and prose by the markup of TRANSCRIPTION.md; the contract of the output is in DESIGN.md. With --partial,
missing pages are skipped (for development while the corpus is still being verified); without it they are an
error. With --fallback DIR, a page missing from PAGES_DIR is taken from DIR instead (an interim build from the
first readings); the pages taken that way are listed in data/unverified_pages.json. Readings still marked ⟨?⟩ are listed in data/uncertain.json and the mark is removed from the text.
"""

from __future__ import annotations

import difflib
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

import poets  # tools/poets.py

ROOT = Path(__file__).resolve().parent.parent
GUJ_DIGITS = "૦૧૨૩૪૫૬૭૮૯"
SUB = {"અ": "a", "બ": "b", "ક": "c", "ડ": "d"}
UNCERTAIN = "⟨?⟩"
BODY_PAGES = range(28, 318)
PREFACE_PAGE = 4
HEADING = re.compile(r"^પદ\s*[-–—]?\s*([૦-૯]+)\s*(?:\(\s*([અબકડ])\s*\))?\s*(.*)$")
RAGA = re.compile(r"રાગ\s*[:\-–]?\s*(.+)$")
RAGA_LINE = re.compile(r"^\(?\s*રાગ\s*[:\-–]?\s*([^()]+?)\s*\)?$")
REFRAIN_CUE = re.compile(r"(?:\.{3,}|…)\s*$")
RAGA_NOTE = re.compile(r"^રાગ\s*:")
STANZA_END = re.compile(r"॥\s*[૦-૯]*\s*॥?\s*$")
NUMBERED_END = re.compile(r"॥\s*[૦-૯]+\s*[॥।]\s*$")
TRAILING = re.compile(r"[\s।॥૦-૯,;:.!?'\"“”‘’\-–]+$")

META = {
    "title": "શ્રી વલ્લભ યશોગાન માધુરી",
    "editor": "શ્રી વલ્લભ પાદ પદ્મ મિલિન્દ",
    "publisher": "શ્રી વલ્લભી મંડળ",
    "edition": "આવૃત્તિ ત્રીજી · વિ.સં. ૨૦૬૮ · ઈ.સ. ૨૦૧૨",
    # the same facts in Hindi and English, for the editions and screens written in those languages
    "edition_hi": "तृतीय संस्करण · वि.सं. २०६८ · ई.स. २०१२",
    "edition_en": "Third edition · V.S. 2068 · 2012 CE",
    # facts about this digital text that a reader of any edition should be told
    "editionNotes": [
        {"gu": "છાપેલા પુસ્તકમાં પદ ૪૩૮ અને ૪૩૯ દેવનાગરી લિપિમાં છપાયાં છે; બાકીનું પુસ્તક ગુજરાતી લિપિમાં છે.",
         "hi": "छपी पुस्तक में पद ४३८ और ४३९ देवनागरी लिपि में छपे हैं; शेष पुस्तक गुजराती लिपि में है।",
         "en": "In the printed book padas 438 and 439 are set in Devanagari; the rest of the book is in Gujarati script."},
        {"gu": "પદ ૨૩૯ અને ૬૫૯ના મથાળે છાપેલા પુસ્તકમાં ૨૨૯ અને ૫૬૯ છપાયા છે; અહીં ક્રમ અને અનુક્રમણિકા પ્રમાણેના ક્રમાંક "
               "આપ્યા છે અને પદની નીચે નોંધ મૂકી છે.",
         "hi": "पद २३९ और ६५९ के शीर्षक पर छपी पुस्तक में २२९ और ५६९ छपे हैं; यहाँ क्रम और अनुक्रमणिका के अनुसार "
               "क्रमांक दिए गए हैं और पद के नीचे टिप्पणी रखी गई है।",
         "en": "The printed book heads padas 239 and 659 with the numbers 229 and 569; here they carry the numbers "
               "that the sequence and the index give them, with a note under each."},
    ],
}
DEVA_DIGITS = "०१२३४५६७८९"


def to_int(digits: str) -> int:
    return int("".join(str(GUJ_DIGITS.index(ch)) for ch in digits))


@dataclass
class Pad:
    id: str
    no: str
    section: int
    heading: str
    raga: str
    page: int
    label: str = ""
    title: str = ""
    body: list[dict] = field(default_factory=list)

    def first_line(self) -> str:
        for block in self.body:
            if block["k"] == "v" and block["l"]:
                return TRAILING.sub("", block["l"][0][0])
        for block in self.body:
            if block["k"] in ("p", "c"):
                text = TRAILING.sub("", block["t"])
                if len(text) > 80:
                    text = text[:text.rfind(" ", 0, 81)]  # a prose pada: its opening words, cut between words
                return text
        return ""

    def as_dict(self, groups: dict[str, str]) -> dict:
        return {"id": self.id, "no": self.no, "section": self.section, "label": self.label, "heading": self.heading,
                "raga": self.raga, "ragaGroup": groups.get(self.raga, self.raga), "title": self.title,
                "page": self.page, "first": self.first_line(), "body": self.body}


class Builder:
    """Turns marked-up page lines into blocks; shared by the body (padas) and the preface."""

    def __init__(self) -> None:
        self.blocks: list[dict] = []
        self.kind: str | None = None  # "v" or "p": the block still open
        self.uncertain: list[dict] = []
        self.where = ""

    def _clean(self, text: str, page: int) -> str:
        if UNCERTAIN in text:
            self.uncertain.append({"where": self.where, "page": page, "text": text})
            text = text.replace(UNCERTAIN, "")
        return re.sub(r"\s+", " ", text).strip()

    def close(self) -> None:
        self.kind = None

    def page_break(self) -> None:
        """A stanza that ended with a double daṇḍa, or with the refrain that ends the pada's earlier stanzas
        (…–શ્રીમદ્, …રે લોલ), does not run on over the page."""
        if self.kind != "v":
            return
        last = self.blocks[-1]["l"][-1][0]
        if STANZA_END.search(last):
            self.close()
            return
        tail = letters_only(last)[-8:]
        earlier = [b["l"][-1][0] for b in self.blocks[:-1] if b["k"] == "v"]
        if len(tail) == 8 and any(letters_only(end).endswith(tail) for end in earlier):
            self.close()

    def verse(self, text: str, indent: int, page: int) -> None:
        if self.kind != "v":
            self.blocks.append({"k": "v", "l": []})
            self.kind = "v"
        self.blocks[-1]["l"].append([self._clean(text, page), indent])

    def prose_start(self, text: str, page: int) -> None:
        self.blocks.append({"k": "p", "t": self._clean(text, page)})
        self.kind = "p"

    def prose_more(self, text: str, page: int) -> None:
        self.blocks[-1]["t"] += " " + self._clean(text, page)

    def single(self, kind: str, text: str, page: int) -> None:
        self.blocks.append({"k": kind, "t": self._clean(text, page)})
        self.kind = None

    def feed(self, line: str, page: int) -> None:
        if not line:
            self.close()
        elif line.startswith("= "):
            self.single("c", line[2:], page)
        elif line.startswith("^ "):
            self.single("n", line[2:], page)
        elif line.startswith("¶ "):
            self.prose_start(line[2:], page)
        elif line.startswith("> "):
            self.verse(line[2:], 1, page)
        elif self.kind == "p":
            self.prose_more(line, page)
        else:
            self.verse(line, 0, page)


def split_numbered(lines: list, refrains: set[str] = frozenset()) -> list[list]:
    """Cut a run of verse lines into stanzas at the verse numbers (॥૧॥, also the misprint ॥૧।).

    A stanza ends with its numbered line and the indented lines printed under it (a refrain such as "મૈં તો…");
    the next line at the margin starts the next stanza. An indented refrain cue ending in dots ("> સખી ચાલોને
    ભાવથી......", the unnumbered ભાવાનુપદ in pada 711) ends a stanza in the same way, and so does an indented line
    that ends like the last lines of at least two stanzas the print sets apart by gaps (the refrain "> …જડે રે લોલ"
    of pada 659, whose first page has no gaps).
    """
    pieces: list[list] = [[]]
    numbered = False
    for line in lines:
        if numbered and line[1] == 0:
            pieces.append([])
            numbered = False
        pieces[-1].append(line)
        if NUMBERED_END.search(line[0]) or (line[1] == 1 and (REFRAIN_CUE.search(line[0])
                                                              or letters_only(line[0])[-8:] in refrains)):
            numbered = True
    return pieces


def split_unbroken(blocks: list[dict]) -> list[dict]:
    """Split verse blocks that the print set without gaps, where only the verse numbers mark the stanzas.

    The print separates stanzas by a gap on some pages and only by their numbers on others, sometimes within one
    pada (a gap after the first stanza, none after the rest; or no gaps on one page and gaps on the next). A block
    that holds more than one numbered stanza is therefore cut after each number. Where the numbered units are
    single lines (dohā and chaupāī numbered line by line) the block stays whole, as printed.
    """
    ends = [letters_only(b["l"][-1][0])[-8:] for b in blocks if b["k"] == "v"]
    refrains = {end for end in ends if len(end) == 8 and ends.count(end) >= 2}
    out: list[dict] = []
    for block in blocks:
        if block["k"] != "v":
            out.append(block)
            continue
        pieces = split_numbered(block["l"], refrains)
        single = sum(1 for piece in pieces if len(piece) == 1)
        if len(pieces) < 2 or single * 2 > len(pieces):
            out.append(block)
            continue
        out.extend({"k": "v", "l": piece} for piece in pieces)
    return out


INDEX_ROW = re.compile(r"^([૦-૯]+) \| (.+) \| ([૦-૯]+)$")
INDEX_SUB = re.compile(r"^\(\s*([અબકડ])\s*\)")


INDEX_TEXT: dict[str, str] = {}  # pada id -> its first line as the printed index gives it
FALLBACK: Path | None = None
TAKEN_FROM_FALLBACK: list[int] = []


def page_path(pages_dir: Path, page: int) -> Path:
    """The file of a page: from pages_dir, or from the fallback directory when it is missing there."""
    path = pages_dir / f"p-{page:03d}.txt"
    if not path.exists() and FALLBACK is not None and (FALLBACK / path.name).exists():
        if page not in TAKEN_FROM_FALLBACK:
            TAKEN_FROM_FALLBACK.append(page)
        return FALLBACK / path.name
    return path


def index_sections(pages_dir: Path) -> list[dict]:
    """Sections as the printed index (pdf pages 5-27) gives them: title and the ids of their padas."""
    sections: list[dict] = []
    for page in range(5, 28):
        path = page_path(pages_dir, page)
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8").splitlines()[1:]:
            if line.startswith("## "):
                title = line[3:].strip(" ★*")
                if title == "અનુક્રમણિકા":
                    continue
                if sections and not sections[-1]["listed"]:
                    sections[-1]["title"] += " · " + title  # a heading printed on two lines
                else:
                    sections.append({"id": len(sections) + 1, "title": title, "pads": [], "listed": []})
                continue
            match = INDEX_ROW.match(line.replace("⟨?⟩", ""))
            if match and sections:
                sub = INDEX_SUB.match(match.group(2))
                pad_id = f"{to_int(match.group(1))}{SUB[sub.group(1)] if sub else ''}"
                sections[-1]["listed"].append(pad_id)
                INDEX_TEXT.setdefault(pad_id, match.group(2)[sub.end():].strip() if sub else match.group(2))
    return sections


def letters_only(text: str) -> str:
    return re.sub(r"[^\u0a80-\u0aff]", "", text)


def page_lines(path: Path) -> list[str]:
    lines = [line.rstrip() for line in path.read_text(encoding="utf-8").splitlines()[1:]]
    lines = [line for line in lines if not line.startswith("%%") and line != "[[ચિત્ર]]"]
    while lines and not lines[0]:
        lines.pop(0)
    while lines and not lines[-1]:
        lines.pop()
    return lines


def section_heading_lines(pages_dir: Path, section_of: dict[str, int], index_titles: list[str]) -> set:
    """The ## lines of the body that open a section, as (pdf page, line number in page_lines).

    A ## line opens a section when its words are those of a section title of the printed index, or when it is the
    first ## line after a pada and the next pada belongs to another section of the index than the previous one (the
    body prints a shorter heading than the index, e.g. માહાત્મ્યના પદો over the section that the index calls
    શ્રી ગુંસાઈજીના સેવક શ્રી ગોવિંદજી કૃત · સર્વોત્તમસ્તોત્રનાં નામ–માહાત્મ્યનાં પદો).
    Other ## lines are display headings: the label of the next pada, or a centred line inside the current one.
    """
    found: set = set()
    waiting: list = []  # ## lines since the last pada heading: [where, matches an index title, text follows it]
    previous = None
    for page in BODY_PAGES:
        path = page_path(pages_dir, page)
        if not path.exists():
            continue
        for at, line in enumerate(page_lines(path)):
            if line.startswith("## "):
                title = line[3:].strip(" ★*")
                fuzzy = any(difflib.SequenceMatcher(a=letters_only(title), b=known).ratio() >= 0.8
                            for known in index_titles)
                waiting.append([(page, at), fuzzy, False])
            elif line and not line.startswith(("### ", "= ")):
                for entry in waiting:
                    entry[2] = True  # text of a pada follows this ## line: it heads that text, not a section
            elif line.startswith("### "):
                match = HEADING.match(re.sub(r"\s+", " ", line[4:].replace(UNCERTAIN, "")).strip())
                pad_id = f"{to_int(match.group(1))}{SUB.get(match.group(2) or '', '')}" if match else None
                changes = previous is not None and section_of.get(pad_id) not in (None, section_of.get(previous))
                if changes and waiting and not any(fuzzy for _, fuzzy, _ in waiting) and not waiting[0][2]:
                    found.add(waiting[0][0])
                found.update(where for where, fuzzy, _ in waiting if fuzzy)
                waiting = []
                previous = pad_id
    found.update(where for where, fuzzy, _ in waiting if fuzzy)
    return found


def build(pages_dir: Path, partial: bool) -> tuple[dict, list[dict], list[str]]:
    """Read the body pages into padas; sections come from the printed index when it is there."""
    indexed = index_sections(pages_dir)
    section_of = {pad_id: section["id"] for section in indexed for pad_id in section["listed"]}
    index_titles = [letters_only(part) for section in indexed for part in section["title"].split(" · ")]
    sections: list[dict] = indexed or []
    from_body = not indexed
    opens_section = section_heading_lines(pages_dir, section_of, index_titles)
    groups_path = ROOT / "data" / "raga_groups.json"
    groups = json.loads(groups_path.read_text(encoding="utf-8")) if groups_path.exists() else {}
    pads: list[Pad] = []
    warnings: list[str] = []
    builder = Builder()
    current: Pad | None = None
    pending_label = ""
    pending_note: dict | None = None
    loose: list[str] = []  # display lines printed outside any pada: the invocation, a section's subtitle
    invocation: list[str] = []
    last_section = 1
    last_number = 0
    used: set[str] = set()

    def finish() -> None:
        nonlocal current, pending_note
        if current is not None:
            current.body = split_unbroken(builder.blocks)
            if pending_note:
                current.body.append(pending_note)
                pending_note = None
            # the opening verse block, after any centred lines printed under the heading
            at = next((n for n, block in enumerate(current.body) if block["k"] != "c"), len(current.body))
            opening = current.body[at] if at < len(current.body) and current.body[at]["k"] == "v" else None
            if opening and RAGA_NOTE.match(opening["l"][0][0]):
                # a rāga and tāla note printed at the margin above the first verse line (pada 433)
                note = opening["l"].pop(0)[0]
                if not opening["l"]:
                    current.body.pop(at)
                current.body.insert(at, {"k": "c", "t": note})
                at += 1
                opening = current.body[at] if at < len(current.body) and current.body[at]["k"] == "v" else None
            wanted = letters_only(INDEX_TEXT.get(current.id, ""))
            if wanted and opening:
                flat = [line for block in current.body if block["k"] == "v" for line in block["l"]]
                if len(flat) >= 2 and not letters_only(flat[0][0]).startswith(wanted[:12]) \
                        and letters_only(flat[1][0]).startswith(wanted[:12]) and "।" not in flat[0][0]:
                    subtitle = opening["l"].pop(0)[0]  # a subtitle set like a verse line; the index starts at the next line
                    if not opening["l"]:
                        current.body.pop(at)
                    current.body.insert(at, {"k": "c", "t": subtitle})
            if not current.raga:
                for block in current.body:
                    if block["k"] != "c":
                        break
                    under = RAGA_LINE.match(block["t"])
                    if under:
                        current.raga = under.group(1).strip()  # the rāga stands on its own line under the heading
                        break
            pads.append(current)
        builder.blocks = []
        builder.close()
        current = None

    for page in BODY_PAGES:
        path = page_path(pages_dir, page)
        if not path.exists():
            if partial:
                finish()
                continue
            raise SystemExit(f"missing page file {path}")
        printed = page - 27
        builder.page_break()
        for at, line in enumerate(page_lines(path)):
            if pending_label and current is not None and line and not line.startswith(("### ", "## ")):
                builder.single("c", pending_label, printed)  # text follows: the heading belongs to this pada
                pending_label = ""
            if line.startswith("## "):
                title = line[3:].strip(" ★*")
                if from_body:
                    finish()
                    sections.append({"id": len(sections) + 1, "title": title, "pads": [], "listed": []})
                elif (page, at) not in opens_section:
                    pending_label = title  # a display heading: over the next pada, or inside this one
                    continue
                finish()
            elif line.startswith("### "):
                finish()
                heading = re.sub(r"\s+", " ", line[4:]).strip()
                if UNCERTAIN in heading:
                    builder.uncertain.append({"where": "heading", "page": printed, "text": heading})
                    heading = re.sub(r"\s+", " ", heading.replace(UNCERTAIN, "")).strip()
                match = HEADING.match(heading)
                if not match:
                    warnings.append(f"p-{page:03d}: heading not understood: {heading}")
                    pending_label = heading
                    continue
                number, sub, rest = match.group(1), match.group(2) or "", match.group(3).strip()
                raga_match = RAGA.search(rest)
                raga, title = (raga_match.group(1).strip(), "") if raga_match else ("", rest)
                if not raga_match and rest in groups:
                    raga, title = rest, ""  # a rāga printed without the word રાગ (પદ-૧૭૯ દેવગંધાર)
                elif rest == "રાગ":
                    title = ""  # the word રાગ printed with no name after it
                pad_id = f"{to_int(number)}{SUB.get(sub, '')}"
                note = None
                if not sub and pad_id in used and str(last_number + 1) not in used:
                    wanted = last_number + 1
                    as_printed = number
                    number = "".join(GUJ_DIGITS[int(d)] for d in str(wanted))
                    heading = heading.replace(as_printed, number, 1)
                    pad_id = str(wanted)
                    was, now = to_int(as_printed), wanted
                    deva = lambda n: "".join(DEVA_DIGITS[int(d)] for d in str(n))  # noqa: E731
                    note = {"k": "n",
                            "t": (f"નોંધ: છાપેલા પુસ્તકમાં આ પદના મથાળે ક્રમાંક {as_printed} છપાયો છે; ક્રમ અને અનુક્રમણિકા "
                                  f"પ્રમાણે તે {number} છે."),
                            "hi": (f"टिप्पणी: छपी पुस्तक में इस पद के शीर्षक पर क्रमांक {deva(was)} छपा है; क्रम और "
                                   f"अनुक्रमणिका के अनुसार यह {deva(now)} है।"),
                            "en": (f"Note: the printed book heads this pada with the number {was}; by the sequence and "
                                   f"by the index it is {now}.")}
                    warnings.append(f"p-{page:03d}: heading number {as_printed} repeats an earlier pada; taken as {number}")
                used.add(pad_id)
                if not sub:
                    last_number = to_int(number)
                if from_body:
                    if not sections:
                        sections.append({"id": 1, "title": "", "pads": [], "listed": []})
                    section_id = sections[-1]["id"]
                else:
                    section_id = section_of.get(pad_id, last_section)
                    if pad_id not in section_of:
                        warnings.append(f"p-{page:03d}: pada {pad_id} is not in the index; kept in section {section_id}")
                last_section = section_id
                if loose:
                    held = sections[section_id - 1]
                    if not pads:
                        invocation.extend(loose)  # above the first section: the book's invocation and title
                    elif not held["pads"] and difflib.SequenceMatcher(
                            a=letters_only(" ".join(loose)), b=letters_only(held["title"])).ratio() < 0.55:
                        held["sub"] = " ".join(loose)  # a subtitle under the section heading that the index lacks
                    loose.clear()
                current = Pad(id=pad_id, no=number + (f" ({sub})" if sub else ""), section=section_id, heading=heading,
                              raga=raga, page=printed, label=pending_label, title=title)
                pending_label = ""
                pending_note = note
                builder.where = f"pada {current.id}"
                sections[section_id - 1]["pads"].append(current.id)
            elif current is None:
                if line.startswith("= "):
                    loose.append(re.sub(r"\s+", " ", line[2:].replace(UNCERTAIN, "")).strip())
                elif line:
                    warnings.append(f"p-{page:03d}: text outside any pada: {line[:50]}")
            else:
                builder.feed(line, printed)
    finish()

    ids = [pad.id for pad in pads]
    for duplicate in sorted({i for i in ids if ids.count(i) > 1}):
        warnings.append(f"pada id {duplicate} occurs {ids.count(duplicate)} times")
    for section in sections:
        for pad_id in section["listed"]:
            if pad_id not in ids:
                warnings.append(f"pada {pad_id} is in the index (section {section['id']}) but not in the body")

    front: list[dict] = []
    preface = page_path(pages_dir, PREFACE_PAGE)
    if preface.exists():
        fb = Builder()
        fb.where = "preface"
        title = ""
        for line in page_lines(preface):
            if not title and line.startswith(("= ", "## ")):
                title = line.split(" ", 1)[1].strip()
                continue
            fb.feed(line, 0)
        front.append({"title": title or "પ્રાક્કથન", "body": fb.blocks})
        builder.uncertain.extend(fb.uncertain)

    book = {"meta": {**META, "invocation": invocation, "padCount": len(pads)},
            "sections": [{"id": s["id"], "title": s["title"], "sub": s.get("sub", ""), "pads": s["pads"]}
                         for s in sections],
            "pads": [pad.as_dict(groups) for pad in pads], "front": front}
    add_poets(book["pads"])
    return book, builder.uncertain, warnings


def add_poets(pads: list[dict]) -> None:
    """pads[].poet: the poet as the pada's signature or credit names them (tools/poets.py, data/poets.json), in
    Gujarati; "" when the book names none or the reading is doubtful. Placed after "title"."""
    rules = poets.load_rules()
    for i, (pad, result) in enumerate(zip(pads, poets.attribute_all(pads, rules))):
        items = list(pad.items())
        at = [k for k, _ in items].index("title") + 1
        items.insert(at, ("poet", poets.poet_name(result, rules)))
        pads[i] = dict(items)


def dump(book: dict) -> str:
    """JSON with one pada per line, so the file stays reviewable and diffs stay small."""
    compact = {"ensure_ascii": False, "separators": (",", ":")}
    parts = ['{"meta":' + json.dumps(book["meta"], **compact) + ",", '"sections":[']
    parts.append(",\n".join(json.dumps(section, **compact) for section in book["sections"]))
    parts.append('],\n"pads":[')
    parts.append(",\n".join(json.dumps(pad, **compact) for pad in book["pads"]))
    parts.append('],\n"front":' + json.dumps(book["front"], **compact) + "}")
    return "\n".join(parts) + "\n"


def main(argv: list[str]) -> None:
    global FALLBACK
    argv = list(argv)
    if "--fallback" in argv:
        at = argv.index("--fallback")
        FALLBACK = Path(argv[at + 1])
        del argv[at:at + 2]
    args = [a for a in argv[1:] if not a.startswith("--")]
    pages_dir = Path(args[0]) if args else ROOT / "corpus" / "final"
    book, uncertain, warnings = build(pages_dir, "--partial" in argv)
    text = dump(book)
    json.loads(text)
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "book.json").write_text(text, encoding="utf-8")
    (ROOT / "data" / "uncertain.json").write_text(json.dumps(uncertain, ensure_ascii=False, indent=1) + "\n",
                                                  encoding="utf-8")
    (ROOT / "data" / "unverified_pages.json").write_text(json.dumps(sorted(TAKEN_FROM_FALLBACK)) + "\n", encoding="utf-8")
    (ROOT / "web" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "web" / "data" / "book.js").write_text("window.BOOK = " + text.rstrip("\n") + ";\n", encoding="utf-8")
    for warning in warnings:
        print("WARNING", warning)
    ragas = sorted({pad["raga"] for pad in book["pads"]})
    print(f"{len(book['sections'])} sections, {len(book['pads'])} padas, {len(ragas)} distinct raga strings, "
          f"{len(uncertain)} uncertain readings, {len(warnings)} warnings")


if __name__ == "__main__":
    main(sys.argv)
