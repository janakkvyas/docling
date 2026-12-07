"""PDF helpers for book/build.js: read the named destinations, finalize, and run the text-layer test.

    python3 book/pdftool.py dests FILE.pdf
    python3 book/pdftool.py finalize FILE.pdf FINALIZE.json
    python3 book/pdftool.py check MANIFEST.json REPORT.txt

`dests` prints, as JSON, the page of every named destination (Chromium writes one for every element a link
points at), the pages that carry links of each kind, and Chromium's own outline (kept only for the report).

`finalize` sets the document information and XMP metadata, the catalogue /Lang, the viewer preferences, and
replaces Chromium's outline by one built from the data (titles exactly as printed, pages from the named
destinations).

`check` is the test of DESIGN.md and research/APP_RESEARCH.md §6.2 for one edition, plus the proof that the page
numbers printed in the contents and in both indexes are right. It writes a plain-text report, prints a JSON summary
on stdout, and exits with status 1 when a gating check fails.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

import pymupdf
import pypdfium2 as pdfium

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pdffix  # noqa: E402  (book/pdffix.py)

WS = re.compile(r"\s+")
DIGITS = "0123456789૦૧૨૩૪૫૬૭૮૯०१२३४५६७८९"
DIGIT_VALUE = {ch: i % 10 for i, ch in enumerate(DIGITS)}
MM = 72 / 25.4
# PDFium classifies a hyphen that ends a text line as a word broken across lines and returns it as a marker,
# U+FFFE from get_text_range and U+0002 from get_text_bounded, joining the two lines. The PDF itself contains an
# ordinary U+002D there (the print's line-final hyphen); mapping the marker back restores the text as printed.
PDFIUM_LINE_END_HYPHEN = ("\ufffe", "\x02")
# A text line made only of daṇḍas, verse numbers and punctuation: a verse number that has lost its line.
ORPHAN_LINE = re.compile(r"^[\s।॥|0-9૦-૯०-९().,;:!?’”'\"–-]*[।॥|][\s।॥|0-9૦-૯०-९().,;:!?’”'\"–-]*$")


def nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def nows(text: str) -> str:
    """NFC with every whitespace character removed (\\s in Python covers NBSP, thin spaces, line and page breaks)."""
    return WS.sub("", nfc(text))


def collapse(text: str) -> str:
    return " ".join(nfc(text).split())


def to_int(text: str) -> int | None:
    text = nows(text)
    if not text or any(ch not in DIGIT_VALUE for ch in text):
        return None
    value = 0
    for ch in text:
        value = value * 10 + DIGIT_VALUE[ch]
    return value


def fix_pdfium(text: str) -> str:
    for marker in PDFIUM_LINE_END_HYPHEN:
        text = text.replace(marker, "-")
    return text


# ----------------------------------------------------------------------------------------------------------------
# dests


def cmd_dests(pdf: str) -> int:
    with pymupdf.open(pdf) as doc:
        dests = {}
        for name, d in doc.resolve_names().items():
            page = d.get("page", -1)
            if page is None or page < 0:
                continue
            to = d.get("to") or (0, 0)
            dests[name] = {"page": page + 1, "x": float(to[0]), "y": float(to[1])}
        link_pages: dict[str, set[int]] = {}
        for i, page in enumerate(doc):
            for link in page.get_links():
                name = link.get("nameddest") or ""
                if name:
                    link_pages.setdefault(name.split("-")[0], set()).add(i + 1)
        print(json.dumps({
            "pages": doc.page_count,
            "pageHeight": doc[0].rect.height if doc.page_count else 0,
            "dests": dests,
            "linkPages": {k: sorted(v) for k, v in link_pages.items()},
            "outline": doc.get_toc(simple=True),
        }, ensure_ascii=False))
    return 0


# ----------------------------------------------------------------------------------------------------------------
# finalize: metadata and outline

XMP = """<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">{title}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>{author}</rdf:li></rdf:Seq></dc:creator>
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">{subject}</rdf:li></rdf:Alt></dc:description>
   <dc:language><rdf:Bag><rdf:li>{lang}</rdf:li></rdf:Bag></dc:language>
   <pdf:Keywords>{keywords}</pdf:Keywords>
   <pdf:Producer>{producer}</pdf:Producer>
   <xmp:CreatorTool>{creator}</xmp:CreatorTool>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>"""


def xml_escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def cmd_finalize(pdf: str, spec_file: str) -> int:
    spec = json.loads(Path(spec_file).read_text(encoding="utf-8"))
    meta = spec["meta"]
    doc = pymupdf.open(pdf)
    producer = (doc.metadata or {}).get("producer", "")
    doc.set_metadata({
        "title": meta["title"], "author": meta["author"], "subject": meta["subject"], "keywords": meta["keywords"],
        "creator": meta["creator"], "producer": producer,
        "creationDate": (doc.metadata or {}).get("creationDate", ""), "modDate": pymupdf.get_pdf_now(),
    })
    doc.set_xml_metadata(XMP.format(**{k: xml_escape(str(v)) for k, v in {
        "title": meta["title"], "author": meta["author"], "subject": meta["subject"], "lang": meta["lang"],
        "keywords": meta["keywords"], "producer": producer, "creator": meta["creator"]}.items()}))
    catalog = doc.pdf_catalog()
    doc.xref_set_key(catalog, "Lang", pymupdf.get_pdf_str(meta["lang"]))
    doc.xref_set_key(catalog, "PageMode", "/UseOutlines")
    doc.xref_set_key(catalog, "ViewerPreferences", "<</DisplayDocTitle true>>")
    # PDFium reads some clusters twice in Chromium's output, and Chromium draws the next page's first line, clipped,
    # at the foot of a page: book/pdffix.py explains both and repairs them
    fixed = pdffix.fix_document(doc)
    # Chromium leaves a zero-height fragment of a link whose line moved to the next page: remove those
    dropped = 0
    for page in doc:
        for link in page.get_links():
            r = link["from"]
            if r.height < 2 or r.width < 1:
                page.delete_link(link)
                dropped += 1
    toc = []
    for level, title, page, top, collapse in spec["outline"]:
        dest = {"kind": pymupdf.LINK_GOTO, "page": page - 1, "to": pymupdf.Point(spec["left"], top), "zoom": 0}
        if collapse:
            dest["collapse"] = True
        toc.append([level, title, page, dest])
    doc.set_toc(toc)
    doc.save(pdf + ".tmp", garbage=3, deflate=True, use_objstms=True)
    doc.close()
    Path(pdf + ".tmp").replace(pdf)
    print(json.dumps({"mergedSpans": fixed["merged_spans"], "pagesChanged": fixed["pages_changed"],
                      "removedTextObjects": fixed["removed_text_objects"],
                      "degenerateLinksRemoved": dropped}))
    return 0


# ----------------------------------------------------------------------------------------------------------------
# text extraction


@dataclass
class Geometry:
    width: float
    height: float
    body_top: float  # pt from the top of the page where the body crop starts
    body_bottom: float  # pt from the top where it ends
    left: float

    @classmethod
    def from_manifest(cls, g: dict) -> "Geometry":
        slack = 3 * MM  # the running head and the folio sit further out than this
        return cls(width=g["width"] * MM, height=g["height"] * MM, body_top=g["top"] * MM - slack,
                   body_bottom=(g["height"] - g["bottom"]) * MM + slack, left=g["inner"] * MM)


def pdftotext_pages(pdf: str, geo: Geometry | None) -> list[str]:
    args = ["pdftotext", "-raw", "-enc", "UTF-8"]
    if geo is not None:
        args += ["-x", "0", "-y", str(int(geo.body_top)), "-W", str(int(geo.width) + 1),
                 "-H", str(int(geo.body_bottom - geo.body_top))]
    out = subprocess.run(args + [pdf, "-"], check=True, capture_output=True).stdout.decode("utf-8")
    pages = out.split("\f")
    if pages and pages[-1].strip() == "":
        pages = pages[:-1]
    return pages


def pdfium_pages(doc: pdfium.PdfDocument, geo: Geometry | None) -> list[str]:
    pages = []
    for i in range(len(doc)):
        page = doc[i]
        tp = page.get_textpage()
        if geo is None:
            text = tp.get_text_range()
        else:  # PDF user space has its origin at the bottom left
            text = tp.get_text_bounded(left=0, bottom=geo.height - geo.body_bottom, right=geo.width,
                                       top=geo.height - geo.body_top)
        pages.append(fix_pdfium(text))
        tp.close()
        page.close()
    return pages


# ----------------------------------------------------------------------------------------------------------------
# the check


@dataclass
class Result:
    name: str
    gating: bool
    passed: int = 0
    total: int = 0
    failures: list[str] = field(default_factory=list)
    note: str = ""

    @property
    def ok(self) -> bool:
        return not self.failures

    def line(self) -> str:
        status = "PASS" if self.ok else ("FAIL" if self.gating else "MISS")
        kind = "gating" if self.gating else "reported"
        return f"[{status}] ({kind}) {self.name}: {self.passed}/{self.total}" + (f" — {self.note}" if self.note else "")


def heading_regex(heading: str) -> re.Pattern:
    # the heading, whitespace removed, not followed by another digit (so "પદ-૧" does not match "પદ-૧૨")
    return re.compile(re.escape(nows(heading)) + f"(?![{DIGITS}])")


def find_in_order(items: list[dict], text: str) -> tuple[int, int, list[str], list[str]]:
    """How many source lines are found anywhere, and how many in book order (each after the previous one)."""
    anywhere = in_order = 0
    missing, out_of_order = [], []
    pos = 0
    for item in items:
        key = nows(item["text"])
        if key in text:
            anywhere += 1
            k = text.find(key, pos)
            if k >= 0:
                in_order += 1
                pos = k + len(key)
            else:
                out_of_order.append(f"{item['where']}: {item['text']}")
        else:
            missing.append(f"{item['where']}: {item['text']}")
    return anywhere, in_order, missing, out_of_order


def cmd_check(manifest_file: str, report_file: str) -> int:
    m = json.loads(Path(manifest_file).read_text(encoding="utf-8"))
    pdf = m["pdf"]
    geo = Geometry.from_manifest(m["geometry"])

    # ---- extraction
    raw_body = pdftotext_pages(pdf, geo)
    doc = pdfium.PdfDocument(pdf)
    n_pages = len(doc)
    fium_body = pdfium_pages(doc, geo)
    fium_full = pdfium_pages(doc, None)
    mdoc = pymupdf.open(pdf)
    mu_pages = [p.get_text() for p in mdoc]
    toc = mdoc.get_toc(simple=False)
    metadata = mdoc.metadata or {}
    lang = mdoc.xref_get_key(mdoc.pdf_catalog(), "Lang")
    xmp = mdoc.get_xml_metadata() or ""

    raw_all = nows("".join(raw_body))
    fium_all = nows("".join(fium_body))
    mu_all = collapse(" ".join(mu_pages))
    fium_page_nows = [nows(t) for t in fium_body]

    # ---- 1, 2, 5: every printed source line
    lines = m["lines"]
    r1 = Result("1. every source line in pdftotext -raw text (whitespace removed)", True, total=len(lines))
    r2 = Result("2. every source line in PDFium text (whitespace removed)", True, total=len(lines))
    r5 = Result("5. MuPDF exact match (NFC, whitespace collapsed)", False, total=len(lines))
    r1.passed, order1, r1.failures, ooo1 = find_in_order(lines, raw_all)
    r2.passed, order2, r2.failures, ooo2 = find_in_order(lines, fium_all)
    r1.note = (f"text of the body area of each page (running head and folio cropped off); {order1}/{len(lines)} "
               "found in book order")
    r2.note = f"get_text_bounded on the same body area; {order2}/{len(lines)} found in book order"
    for item in lines:
        if collapse(item["text"]) in mu_all:
            r5.passed += 1
        else:
            r5.failures.append(f"{item['where']}: {item['text']}")
    r5.note = "not gating; MuPDF doubles some vowel signs in Chrome PDFs (research §6.1)"

    # ---- where each pada heading is: a scan in book order that consumes each occurrence it finds
    padas = m["padas"]
    actual: dict[int, int] = {}
    rh = Result("every pada heading found in the PDF text, in book order", True, total=len(padas))
    alone: list[str] = []  # headings followed by nothing of their pada on the same page
    page_i, offset = max(0, m["partPages"].get(f"g1", 1) - 1), 0
    for p in padas:
        rx = heading_regex(p["heading"])
        found = None
        for i in range(page_i, n_pages):
            hit = rx.search(fium_page_nows[i], offset if i == page_i else 0)
            if hit:
                found = (i, hit.end())
                break
        if found is None:
            rh.failures.append(f"{p['where']}: heading not found after p. {page_i + 1}: {p['heading']}")
            continue
        page_i, offset = found
        actual[p["idx"]] = page_i + 1
        rh.passed += 1
        after = fium_page_nows[page_i][offset:]
        if after.startswith(nows(p.get("orig", ""))):
            after = after[len(nows(p.get("orig", ""))):]
        if not after:
            alone.append(f"{p['where']}: heading ends p. {page_i + 1}")

    # ---- 3: PDFium search for the first three words of every pada
    r3 = Result("3. PDFium search finds the first three words of every pada (on its heading page or the next)",
                True, total=len(padas))
    widowed: list[str] = []
    textpages: dict[int, pdfium.PdfTextPage] = {}

    def search(page_no: int, needle: str) -> bool:
        if page_no < 1 or page_no > n_pages:
            return False
        if page_no not in textpages:
            textpages[page_no] = doc[page_no - 1].get_textpage()
        searcher = textpages[page_no].search(needle, match_case=False, match_whole_word=False)
        hit = searcher.get_next()
        searcher.close()
        return hit is not None

    textless = [p for p in padas if not p["first3"]]
    r3.total -= len(textless)
    if textless:
        r3.note = (f"{len(textless)} pada(s) without any text in the data, nothing to search: "
                   + ", ".join(p["where"] for p in textless[:10]))
    for p in padas:
        page = actual.get(p["idx"])
        needle = p["first3"]
        if not needle:
            continue
        if page and search(page, needle):
            r3.passed += 1
        elif page and search(page + 1, needle):
            r3.passed += 1
            widowed.append(f"{p['where']}: heading on p. {page}, first words on p. {page + 1}")
        else:
            elsewhere = [i for i in range(1, n_pages + 1) if search(i, needle)]
            r3.failures.append(f"{p['where']}: “{needle}” not found near p. {page}"
                               + (f" (found on p. {', '.join(map(str, elsewhere[:5]))})" if elsewhere else ""))
    for tp in textpages.values():
        tp.close()
    textpages.clear()

    # ---- 4: fonts
    out = subprocess.run(["pdffonts", pdf], check=True, capture_output=True, text=True).stdout.splitlines()
    r4 = Result("4. pdffonts: every font embedded, subset, with ToUnicode", True)
    font_lines = []
    for row in out[2:]:
        parts = row.split()
        if len(parts) < 6:
            continue
        emb, sub, uni = parts[-5], parts[-4], parts[-3]
        r4.total += 1
        font_lines.append("    " + row)
        if emb == "yes" and sub == "yes" and uni == "yes":
            r4.passed += 1
        else:
            r4.failures.append(row)
    if r4.total == 0:
        r4.failures.append("pdffonts listed no fonts")

    # ---- Roman editions: every Latin character is drawn with Noto Serif (no fallback font), and the text layer
    # holds the letters as a reader types them (NFC: ā ṃ ś precomposed; m̐ is m + U+0310, which has no precomposed
    # form), so that a search for a word with its marks finds it
    roman = bool(m.get("roman"))
    rl = Result("fonts: every Latin character is set in Noto Serif (no fallback font)", roman)
    other_fonts: dict[str, int] = {}
    for i, page in enumerate(mdoc if roman else []):
        for block in page.get_text("rawdict").get("blocks", []):
            for line in block.get("lines", []):
                for span in line.get("spans", []):
                    font = span.get("font", "").split("+")[-1]
                    for ch in span.get("chars", []):
                        c = ch.get("c", "")
                        if not c or c.isspace() or "\u0900" <= c <= "\u0aff" or c == "\u25cc":
                            continue
                        rl.total += 1
                        if font.startswith("NotoSerif-"):
                            rl.passed += 1
                        else:
                            other_fonts[font] = other_fonts.get(font, 0) + 1
                            if len(rl.failures) < 200:
                                rl.failures.append(f"p. {i + 1}: {c!r} (U+{ord(c):04X}) in {font}")
    rl.note = ("MuPDF spans, all pages; Gujarati and Devanagari letters and the dotted circle are not Latin"
               + (f"; other fonts: {other_fonts}" if other_fonts else ""))
    if not roman:
        rl.note = "not applicable: in an Indic edition digits and punctuation are set in the script's own font"
    rn = Result("search: the text layer is NFC and PDFium search finds words typed with their marks", roman)
    raw_joined = "".join(raw_body)
    fium_joined = "".join(fium_body)
    probes = m.get("probes", [])
    rn.total = len(probes) + 2
    for label, text in (("pdftotext", raw_joined), ("PDFium", fium_joined)):
        bad = [ch for ch in set(text) if unicodedata.normalize("NFC", ch) != ch]
        if nfc(text) == text:
            rn.passed += 1
        else:
            rn.failures.append(f"{label} text is not NFC (characters with a canonical decomposition-only form: "
                               f"{', '.join(f'U+{ord(c):04X}' for c in bad[:10])})")
    raw_nows_exact = WS.sub("", raw_joined)
    for needle in probes:
        pages_found = [i for i in range(1, n_pages + 1) if search(i, needle)]
        if pages_found and WS.sub("", needle) in raw_nows_exact:
            rn.passed += 1
        else:
            rn.failures.append(f"“{needle}”: PDFium search finds it on {len(pages_found)} pages; "
                               f"{'in' if WS.sub('', needle) in raw_nows_exact else 'NOT in'} the pdftotext text as typed")
    rn.note = "probes: " + ", ".join(probes)
    if not roman:
        rn.note = "reported only (an Indic edition); " + rn.note
    for tp in textpages.values():
        tp.close()
    textpages.clear()

    # ---- where each part begins: the first page, in order, whose body text starts with the part's title
    found_part: dict[str, int] = {}
    rp = Result("every part (front matter, sections, indexes) begins on the page the build used", True,
                total=len(m["parts"]))
    start = 0
    for part in m["parts"]:
        # lead: display lines printed above the title on the part's first page (the invocation of the body)
        key, title = part["key"], nows(part.get("lead") or "") + nows(part["title"])
        hit = next((i for i in range(start, n_pages) if fium_page_nows[i].startswith(title)), None)
        if hit is None:
            rp.failures.append(f"part “{part['title']}”: no page begins with its title")
            continue
        found_part[key] = hit + 1
        start = hit + 1
        if hit + 1 == m["partPages"].get(key):
            rp.passed += 1
        else:
            rp.failures.append(f"part “{part['title']}” begins on p. {hit + 1}, the build used p. "
                               f"{m['partPages'].get(key)}")

    def part_range(key: str) -> range:
        first = found_part.get(key)
        if not first:
            return range(0)
        later = [v for v in found_part.values() if v > first]
        return range(first, (min(later) if later else n_pages + 1))

    def links_in(key: str, prefix: str) -> list[tuple[int, pymupdf.Rect, str, int]]:
        found = []
        for page_no in part_range(key):
            page = mdoc[page_no - 1]
            for link in page.get_links():
                name = link.get("nameddest") or ""
                if name.startswith(prefix):
                    found.append((page_no, link["from"], name[len(prefix):], link.get("page", -2) + 1))
        found.sort(key=lambda t: (t[0], round(t[1].y0, 1), t[1].x0))
        return found

    # ---- the page numbers printed in the contents, read back through their links
    pn = Result("contents: every printed page number is the page on which that part begins", True,
                total=len(m["tocRows"]))
    toc_links = links_in("contents", "part-")
    if [t[2] for t in toc_links] != [r["key"] for r in m["tocRows"]]:
        pn.failures.append("the page-number links of the contents are not the parts in order: "
                           + ", ".join(t[2] for t in toc_links))
    for (page_no, rect, key, dest), row in zip(toc_links, m["tocRows"]):
        printed = to_int(mdoc[page_no - 1].get_textbox(rect))
        problems = []
        if printed is None:
            problems.append(f"unreadable page number {mdoc[page_no - 1].get_textbox(rect)!r}")
        else:
            if printed != found_part.get(row["key"]):
                problems.append(f"gives p. {printed}, the part begins on p. {found_part.get(row['key'])}")
            if row.get("firstPada") is not None and actual.get(row["firstPada"]) != printed:
                problems.append(f"its first pada heading is on p. {actual.get(row['firstPada'])}")
            if dest != printed:
                problems.append(f"its link points at p. {dest}")
        if problems:
            pn.failures.append(f"contents row “{row['title']}”: " + "; ".join(problems))
        else:
            pn.passed += 1

    # ---- the pada and page numbers printed in both indexes, read back through their links
    index_results = []
    pada_by_idx = {p["idx"]: p for p in padas}
    for key, label in (("ix1", "index of first lines"), ("ix2", "index of rāgas")):
        res = Result(f"{label}: for every entry, the pada's heading is on the page printed, and the pada number "
                     "is printed", True, total=len(m[key]))
        links = links_in(key, "pd-")
        if [int(t[2]) for t in links] != [e["padaIdx"] for e in m[key]]:
            res.failures.append(f"the page-number links are not the expected entries in order ({len(links)} links, "
                                f"{len(m[key])} entries)")
        for (page_no, rect, idx_s, dest), exp in zip(links, m[key]):
            p = pada_by_idx[exp["padaIdx"]]
            page = mdoc[page_no - 1]
            printed = to_int(page.get_textbox(rect))
            mid = (rect.y0 + rect.y1) / 2
            band = pymupdf.Rect(geo.left - 2, mid - 2, rect.x0, mid + 2)
            row_text = nows(page.get_textbox(band))
            problems = []
            if not row_text.endswith(nows(exp["no"])):
                problems.append(f"pada number {exp['no']!r} not printed before the page number (row reads "
                                f"…{row_text[-12:]!r})")
            if printed is None:
                problems.append(f"unreadable page number {page.get_textbox(rect)!r}")
            else:
                if not heading_regex(p["heading"]).search(fium_page_nows[printed - 1] if printed <= n_pages else ""):
                    problems.append(f"index gives p. {printed}, the heading is on p. {actual.get(p['idx'])}")
                elif actual.get(p["idx"]) != printed:
                    problems.append(f"index gives p. {printed}, the book-order scan found the heading on p. "
                                    f"{actual.get(p['idx'])}")
                if dest != printed:
                    problems.append(f"its link points at p. {dest}")
            if problems:
                res.failures.append(f"entry for {p['where']}: " + "; ".join(problems))
            else:
                res.passed += 1
        index_results.append(res)

    # ---- bookmarks (the outline written by finalize)
    ro = Result("bookmarks: parts, sections and padas in order, titled from the data, on the right pages", True)
    expected = m["outline"]
    ro.total = len(expected)
    got = [(t[0], t[1], t[2]) for t in toc]
    if len(got) != len(expected):
        ro.failures.append(f"{len(got)} bookmarks, expected {len(expected)}")
    for (lvl, title, page), exp in zip(got, expected):
        want_page = exp["page"]
        if exp.get("pada") is not None:
            want_page = actual.get(exp["pada"])
        elif exp.get("part") is not None:
            want_page = found_part.get(exp["part"])
        if lvl != exp["level"] or nfc(title) != nfc(exp["title"]) or page != want_page:
            ro.failures.append(f"bookmark {title!r} (level {lvl}, p. {page}); expected {exp['title']!r} "
                               f"(level {exp['level']}, p. {want_page})")
        else:
            ro.passed += 1

    # ---- metadata
    rm = Result("metadata: title, author, language", True, total=3)
    for name, value in (("title", metadata.get("title")), ("author", metadata.get("author"))):
        if value:
            rm.passed += 1
        else:
            rm.failures.append(f"no {name}")
    if lang and lang[0] == "string" and lang[1] == m["lang"]:
        rm.passed += 1
    else:
        rm.failures.append(f"catalog /Lang is {lang!r}, expected {m['lang']!r}")

    # ---- page size
    rs = Result("page size A5 (148 × 210 mm) on every page", True, total=n_pages)
    for i, page in enumerate(mdoc):
        w, h = page.rect.width / MM, page.rect.height / MM
        if abs(w - 148) < 0.5 and abs(h - 210) < 0.5:
            rs.passed += 1
        else:
            rs.failures.append(f"p. {i + 1}: {w:.1f} × {h:.1f} mm")

    # ---- typography
    ra = Result("the page about this edition fits on one page", True, total=1)
    about, after = found_part.get("about"), [v for v in found_part.values() if v > (found_part.get("about") or 0)]
    if about and after and min(after) == about + 1:
        ra.passed = 1
    else:
        ra.failures.append(f"about begins on p. {about}, the next part on p. {min(after) if after else None}")
    rw = Result("no pada heading alone at the foot of a page", True, total=len(padas),
                passed=len(padas) - len(alone), failures=list(alone))
    rv = Result("pada heading and first verse line on the same page", False, total=len(padas),
                passed=len(padas) - len(widowed), failures=list(widowed))
    rv.note = "reported: a long opening (centred lines, a note) may push the first line over"
    rd = Result("no verse number or daṇḍa alone on a line", True)
    for i, text in enumerate(fium_full):
        for ln in text.replace("\r\n", "\n").split("\n"):
            if not ln.strip():
                continue
            rd.total += 1
            if ORPHAN_LINE.match(ln):
                rd.failures.append(f"p. {i + 1}: {ln.strip()!r}")
            else:
                rd.passed += 1
    rd.note = "text lines of PDFium text, all pages"

    # ---- page furniture: the top margin holds exactly the running head, the bottom margin exactly the folio in
    # the edition's digits; anything else there is ink painted on the wrong page
    rf = Result("margins hold only the running head and the folio (in the edition's digits)", True, total=n_pages)
    digits = m["digits"]
    starts = sorted((v, k) for k, v in found_part.items())
    for i in range(n_pages):
        page_no = i + 1
        part = None
        for v, k in starts:
            if v <= page_no:
                part = k
        tp = doc[i].get_textpage()
        top = nows(fix_pdfium(tp.get_text_bounded(left=0, bottom=geo.height - geo.body_top + 0.5, right=geo.width,
                                                   top=geo.height)))
        bottom = nows(fix_pdfium(tp.get_text_bounded(left=0, bottom=0, right=geo.width,
                                                      top=geo.height - geo.body_bottom - 0.5)))
        tp.close()
        if part is None:  # the title page: no furniture
            want_top, want_bottom = "", ""
        else:
            key = part if part in m["runningHeads"] else ("front" if not part.startswith(("g", "ix")) else part)
            want_top = nows(m["runningHeads"].get(key, ""))
            want_bottom = "".join(digits[int(d)] for d in str(page_no))
        if top == want_top and bottom == want_bottom:
            rf.passed += 1
        else:
            rf.failures.append(f"p. {page_no}: top {top!r} (expected {want_top!r}), bottom {bottom!r} "
                               f"(expected {want_bottom!r})")

    # ---- Chromium's own outline, for the record (it is replaced by finalize)
    chromium_note = m.get("chromiumOutline", "")

    results = [r1, r2, r3, r4, rl, rn, r5, rh, rp, pn, *index_results, ro, rm, rs, rf, ra, rw, rv, rd]
    gating_ok = all(r.ok for r in results if r.gating)

    report: list[str] = []
    report.append(f"== {m['edition']} — {Path(pdf).name}: {n_pages} pages, {Path(pdf).stat().st_size:,} bytes")
    report.append(f"   title: {metadata.get('title')!s} · author: {metadata.get('author')!s} · /Lang: "
                  f"{lang[1] if lang else None} · XMP: {'yes' if xmp else 'no'}")
    report.append(f"   source lines: {len(lines)} · padas: {len(padas)} · bookmarks: {len(toc)} · "
                  f"index entries: {len(m['ix1'])} + {len(m['ix2'])}")
    for r in results:
        report.append("   " + r.line())
    report.append("   fonts (pdffonts):")
    report += font_lines
    if chromium_note:
        report.append("   " + chromium_note)
    if m.get("finalize"):
        report.append("   " + m["finalize"])
    for r in results:
        if r.failures:
            limit = 200 if r.gating else 40
            report.append(f"   -- {'failures' if r.gating else 'misses'} of “{r.name}” ({len(r.failures)}):")
            report += ["     " + f for f in r.failures[:limit]]
            if len(r.failures) > limit:
                report.append(f"     … {len(r.failures) - limit} more")
    for label, ooo in (("pdftotext", ooo1), ("PDFium", ooo2)):
        if ooo:
            report.append(f"   -- {label}: lines found, but not after the line before them ({len(ooo)}):")
            report += ["     " + f for f in ooo[:20]]
    report.append(f"   RESULT: {'all gating checks passed' if gating_ok else 'GATING CHECK FAILED'}")
    report.append("")
    Path(report_file).write_text("\n".join(report), encoding="utf-8")

    summary = {
        "edition": m["edition"], "pdf": pdf, "pages": n_pages, "bytes": Path(pdf).stat().st_size, "ok": gating_ok,
        "checks": {r.name: {"ok": r.ok, "passed": r.passed, "total": r.total, "gating": r.gating} for r in results},
        "padaPages": {str(k): v for k, v in actual.items()}, "widowed": len(widowed),
    }
    print(json.dumps(summary, ensure_ascii=False))
    doc.close()
    mdoc.close()
    return 0 if gating_ok else 1


def cmd_versions() -> int:
    poppler = subprocess.run(["pdftotext", "-v"], capture_output=True, text=True)
    first_line = (poppler.stderr or poppler.stdout or "").splitlines()
    print(json.dumps({
        "pymupdf": f"PyMuPDF {pymupdf.version[0]} (MuPDF {pymupdf.version[1]})",
        "pdfium": f"pypdfium2 {pdfium.version.PYPDFIUM_INFO} (PDFium {pdfium.version.PDFIUM_INFO})",
        "poppler": first_line[0] if first_line else "pdftotext (version unknown)",
    }))
    return 0


def main(argv: list[str]) -> int:
    if argv[:1] == ["versions"]:
        return cmd_versions()
    if len(argv) >= 2 and argv[0] == "dests":
        return cmd_dests(argv[1])
    if len(argv) >= 3 and argv[0] == "finalize":
        return cmd_finalize(argv[1], argv[2])
    if len(argv) >= 3 and argv[0] == "check":
        return cmd_check(argv[1], argv[2])
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
