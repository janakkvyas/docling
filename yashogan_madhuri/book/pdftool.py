"""PDF helpers for book/build.js: read the outline, set the metadata, and run the text-layer test.

    python3 book/pdftool.py outline FILE.pdf
    python3 book/pdftool.py finalize FILE.pdf META.json
    python3 book/pdftool.py check MANIFEST.json REPORT.txt

`check` implements the test of DESIGN.md / research/APP_RESEARCH.md §6.2 for one edition and the page-number proof,
writes a plain-text report and prints a JSON summary on stdout. Exit status 1 when a gating check fails.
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

WS = re.compile(r"\s+")
DIGITS = "0123456789૦૧૨૩૪૫૬૭૮૯०१२३४५६७८९"
DIGIT_VALUE = {ch: i % 10 for i, ch in enumerate(DIGITS)}
MM = 72 / 25.4


def nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def nows(text: str) -> str:
    """NFC with every whitespace character removed (\\s in Python covers NBSP, thin spaces, line and page breaks)."""
    return WS.sub("", nfc(text))


def collapse(text: str) -> str:
    return " ".join(nfc(text).split())


def to_int(text: str) -> int | None:
    if not text or any(ch not in DIGIT_VALUE for ch in text):
        return None
    value = 0
    for ch in text:
        value = value * 10 + DIGIT_VALUE[ch]
    return value


# ----------------------------------------------------------------------------------------------------------------
# outline and metadata


def cmd_outline(pdf: str) -> int:
    with pymupdf.open(pdf) as doc:
        print(json.dumps({"pages": doc.page_count, "toc": doc.get_toc(simple=True)}, ensure_ascii=False))
    return 0


XMP = """<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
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


def cmd_finalize(pdf: str, meta_file: str) -> int:
    meta = json.loads(Path(meta_file).read_text(encoding="utf-8"))
    doc = pymupdf.open(pdf)
    info = dict(doc.metadata or {})
    info.update({
        "title": meta["title"],
        "author": meta["author"],
        "subject": meta["subject"],
        "keywords": meta["keywords"],
        "creator": meta["creator"],
    })
    doc.set_metadata({k: v for k, v in info.items() if k in (
        "title", "author", "subject", "keywords", "creator", "producer", "creationDate", "modDate")})
    doc.set_xml_metadata(XMP.format(**{k: xml_escape(str(v)) for k, v in {
        "title": meta["title"], "author": meta["author"], "subject": meta["subject"], "lang": meta["lang"],
        "keywords": meta["keywords"], "producer": info.get("producer", ""), "creator": meta["creator"]}.items()}))
    catalog = doc.pdf_catalog()
    doc.xref_set_key(catalog, "Lang", pymupdf.get_pdf_str(meta["lang"]))
    doc.xref_set_key(catalog, "PageMode", "/UseOutlines")
    doc.saveIncr()
    doc.close()
    return 0


# ----------------------------------------------------------------------------------------------------------------
# text extraction


@dataclass
class Geometry:
    width: float
    height: float
    body_top: float  # pt from the top of the page where the body crop starts
    body_bottom: float  # pt from the top where it ends

    @classmethod
    def from_manifest(cls, g: dict) -> "Geometry":
        slack = 3.5 * MM
        return cls(width=g["width"] * MM, height=g["height"] * MM, body_top=g["top"] * MM - slack,
                   body_bottom=(g["height"] - g["bottom"]) * MM + slack)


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
            pages.append(tp.get_text_range())
        else:
            # PDF user space has its origin at the bottom left
            pages.append(tp.get_text_bounded(left=0, bottom=geo.height - geo.body_bottom, right=geo.width,
                                             top=geo.height - geo.body_top))
        tp.close()
        page.close()
    return pages


def tsv_words(pdf: str, first: int, last: int) -> list[dict]:
    """Words with their boxes (pt, origin top left) from pdftotext -tsv, pages first..last (1-based)."""
    out = subprocess.run(["pdftotext", "-tsv", "-enc", "UTF-8", "-f", str(first), "-l", str(last), pdf, "-"],
                         check=True, capture_output=True).stdout.decode("utf-8")
    words = []
    for line in out.splitlines()[1:]:
        cols = line.split("\t")
        if len(cols) < 12 or cols[0] != "5":
            continue
        words.append({"page": int(cols[1]), "left": float(cols[6]), "top": float(cols[7]),
                      "width": float(cols[8]), "height": float(cols[9]), "text": cols[11]})
    return words


def table_rows(words: list[dict], geo: Geometry, columns: dict[str, tuple[float, float]]) -> list[dict]:
    """Rows of a table read back from the PDF: words in the number columns grouped by baseline, in page order."""
    rows: list[dict] = []
    picked = []
    for w in words:
        if not (geo.body_top <= w["top"] <= geo.body_bottom):
            continue
        for name, (x0, x1) in columns.items():
            if x0 <= w["left"] < x1:
                picked.append((w["page"], w["top"] + w["height"], w["left"], name, w["text"]))
                break
    picked.sort()
    for page, bottom, left, name, text in picked:
        row = rows[-1] if rows else None
        if row is None or row["page"] != page or abs(row["bottom"] - bottom) > 2.5:
            row = {"page": page, "bottom": bottom, "cells": {}}
            rows.append(row)
        row["cells"].setdefault(name, []).append(text)
    return [{"page": r["page"], **{k: "".join(v) for k, v in r["cells"].items()}} for r in rows]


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
        status = "PASS" if self.ok else "FAIL"
        kind = "gating" if self.gating else "reported"
        return f"[{status}] ({kind}) {self.name}: {self.passed}/{self.total}" + (f" — {self.note}" if self.note else "")


def heading_regex(heading: str) -> re.Pattern:
    # the heading, whitespace removed, not followed by another digit (so "પદ-૧" does not match "પદ-૧૨")
    return re.compile(re.escape(nows(heading)) + f"(?![{DIGITS}])")


def cmd_check(manifest_file: str, report_file: str) -> int:
    m = json.loads(Path(manifest_file).read_text(encoding="utf-8"))
    pdf = m["pdf"]
    geo = Geometry.from_manifest(m["geometry"])
    results: list[Result] = []
    report: list[str] = []

    # ---- extraction
    raw_body = pdftotext_pages(pdf, geo)
    raw_full = pdftotext_pages(pdf, None)
    doc = pdfium.PdfDocument(pdf)
    n_pages = len(doc)
    fium_body = pdfium_pages(doc, geo)
    fium_full = pdfium_pages(doc, None)
    with pymupdf.open(pdf) as mdoc:
        mu_pages = [p.get_text() for p in mdoc]
        toc = mdoc.get_toc(simple=True)
        metadata = mdoc.metadata or {}
        lang = mdoc.xref_get_key(mdoc.pdf_catalog(), "Lang")
        xmp = mdoc.get_xml_metadata() or ""

    raw_all = nows("".join(raw_body))
    fium_all = nows("".join(fium_body))
    raw_all_full = nows("".join(raw_full))
    fium_all_full = nows("".join(fium_full))
    mu_all = collapse(" ".join(mu_pages))
    fium_page_nows = [nows(t) for t in fium_body]

    lines = m["lines"]
    r1 = Result("1. every source line in pdftotext -raw text (whitespace removed)", True, total=len(lines))
    r2 = Result("2. every source line in PDFium text, get_text_bounded (whitespace removed)", True, total=len(lines))
    r5 = Result("5. MuPDF exact match (NFC, whitespace collapsed)", False, total=len(lines))
    full1 = full2 = 0
    for item in lines:
        key = nows(item["text"])
        if key in raw_all:
            r1.passed += 1
        else:
            r1.failures.append(f"{item['where']}: {item['text']}")
        if key in fium_all:
            r2.passed += 1
        else:
            r2.failures.append(f"{item['where']}: {item['text']}")
        if collapse(item["text"]) in mu_all:
            r5.passed += 1
        else:
            r5.failures.append(f"{item['where']}: {item['text']}")
        full1 += key in raw_all_full
        full2 += key in fium_all_full
    r1.note = (f"body area of each page (running head and folio cropped off); {full1}/{len(lines)} also found in "
               f"the uncropped text, where a prose paragraph that crosses a page is interrupted by the furniture")
    r2.note = f"body area of each page; {full2}/{len(lines)} also found in the uncropped get_text_range text"
    r5.note = "not gating; MuPDF doubles some vowel signs in Chrome PDFs (research §6.1)"

    # ---- where each pada heading is (sequential scan in book order)
    padas = m["padas"]
    actual: dict[int, int] = {}
    pointer = max(0, m.get("bodyStart", 1) - 1)
    rh = Result("page of every pada heading found, in book order", True, total=len(padas))
    for p in padas:
        rx = heading_regex(p["heading"])
        found = None
        for i in range(pointer, n_pages):
            if rx.search(fium_page_nows[i]):
                found = i
                break
        if found is None:
            rh.failures.append(f"{p['where']}: heading not found after page {pointer + 1}: {p['heading']}")
            continue
        actual[p["idx"]] = found + 1
        pointer = found
        rh.passed += 1

    # ---- 3. PDFium search for the first three words of every pada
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

    for p in padas:
        page = actual.get(p["idx"])
        needle = p["first3"]
        if not needle:
            r3.failures.append(f"{p['where']}: no first line")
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

    # ---- 4. fonts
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

    # ---- page numbers printed in the contents and the indexes, read back from the PDF
    def part_page(key: str) -> int | None:
        return m["outlineParts"].get(key)

    def read_table(key: str, columns: dict[str, list[float]]) -> list[dict]:
        start = part_page(key)
        nxt = [v for v in m["outlineParts"].values() if start and v > start]
        end = min(nxt) - 1 if nxt else n_pages
        if not start:
            return []
        words = tsv_words(pdf, start, end)
        return table_rows(words, geo, {k: tuple(v) for k, v in columns.items()})

    pn = Result("page numbers in the contents point at the part they name", True)
    toc_rows = [r for r in read_table("contents", m["columns"]["toc"]) if "pg" in r]
    expected_toc = m["tocRows"]
    pn.total = len(expected_toc)
    if len(toc_rows) != len(expected_toc):
        pn.failures.append(f"read {len(toc_rows)} rows with a page number from the contents, expected {len(expected_toc)}")
    for row, exp in zip(toc_rows, expected_toc):
        printed = to_int(row["pg"])
        if printed is None or not 1 <= printed <= n_pages:
            pn.failures.append(f"contents row “{exp['title']}”: unreadable page number {row['pg']!r}")
            continue
        body = fium_page_nows[printed - 1]
        ok = nows(exp["title"]) in body
        if ok and exp.get("firstPada") is not None:
            first_page = actual.get(exp["firstPada"])
            ok = first_page in (printed, printed + 1)
        if ok:
            pn.passed += 1
        else:
            pn.failures.append(f"contents row “{exp['title']}” gives p. {printed}, which does not begin that part")

    index_results = []
    pada_by_idx = {p["idx"]: p for p in padas}
    for key, label in (("ix1", "index of first lines"), ("ix2", "index of rāgas")):
        res = Result(f"page and pada numbers in the {label}: every pada's heading is on the page given", True)
        rows = [r for r in read_table(key, m["columns"]["ix"]) if "pg" in r]
        expected = m[key]
        res.total = len(expected)
        if len(rows) != len(expected):
            res.failures.append(f"read {len(rows)} entries from the PDF, expected {len(expected)}")
        for row, exp in zip(rows, expected):
            p = pada_by_idx.get(exp["padaIdx"])
            printed = to_int(row.get("pg", ""))
            if nows(row.get("no", "")) != nows(exp["no"]):
                res.failures.append(f"entry for {p['where'] if p else exp['padaIdx']}: pada number printed "
                                    f"{row.get('no')!r}, expected {exp['no']!r}")
                continue
            if printed is None or not 1 <= printed <= n_pages:
                res.failures.append(f"entry for {p['where']}: unreadable page number {row.get('pg')!r}")
                continue
            if heading_regex(p["heading"]).search(fium_page_nows[printed - 1]):
                res.passed += 1
            else:
                res.failures.append(f"entry for {p['where']}: index gives p. {printed}, heading is on p. "
                                    f"{actual.get(p['idx'])}")
        index_results.append(res)

    # ---- bookmarks
    ro = Result("bookmarks: one per part, section and pada, in order, titled as printed", True)
    level1 = [(i, t) for i, t in enumerate(toc) if t[0] == 1]
    ro.total = len(m["parts"]) + len(padas)
    if [nows(t[1]) for _, t in level1] != [nows(p["title"]) for p in m["parts"]]:
        ro.failures.append("level-1 bookmarks differ from the parts: "
                           + " | ".join(t[1] for _, t in level1))
    else:
        ro.passed += len(m["parts"])
        for (i, t), part in zip(level1, m["parts"]):
            if part.get("group") is None:
                continue
            children = []
            for t2 in toc[i + 1:]:
                if t2[0] == 1:
                    break
                if t2[0] == 2:
                    children.append(t2)
            want = [p for p in padas if p["group"] == part["group"]]
            if [nows(c[1]) for c in children] != [nows(p["heading"]) for p in want]:
                ro.failures.append(f"pada bookmarks of “{part['title']}” differ from the headings")
            else:
                ro.passed += len(want)
                for c, p in zip(children, want):
                    if actual.get(p["idx"]) != c[2]:
                        ro.failures.append(f"bookmark of {p['where']} points at p. {c[2]}, heading on p. "
                                           f"{actual.get(p['idx'])}")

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

    results = [r1, r2, r3, r4, r5, rh, pn, *index_results, ro, rm]
    gating_ok = all(r.ok for r in results if r.gating)

    report.append(f"== {m['edition']} — {Path(pdf).name}: {n_pages} pages, {Path(pdf).stat().st_size:,} bytes")
    report.append(f"   title: {metadata.get('title')!s} · author: {metadata.get('author')!s} · /Lang: "
                  f"{lang[1] if lang else None} · XMP: {'yes' if xmp else 'no'}")
    report.append(f"   source lines: {len(lines)} · padas: {len(padas)} · bookmarks: {len(toc)}")
    for r in results:
        report.append("   " + r.line())
    report.append("   fonts (pdffonts):")
    report += font_lines
    if widowed:
        report.append(f"   typography: {len(widowed)} pada heading(s) whose first words fall on the next page:")
        report += ["     " + w for w in widowed[:50]]
    else:
        report.append("   typography: no pada heading is separated from its first words by a page break")
    for r in results:
        if r.failures:
            limit = 200 if r.gating else 40
            report.append(f"   -- {'failures' if r.gating else 'misses'} of “{r.name}” ({len(r.failures)}):")
            report += ["     " + f for f in r.failures[:limit]]
            if len(r.failures) > limit:
                report.append(f"     … {len(r.failures) - limit} more")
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
    return 0 if gating_ok else 1


def main(argv: list[str]) -> int:
    if len(argv) >= 2 and argv[0] == "outline":
        return cmd_outline(argv[1])
    if len(argv) >= 3 and argv[0] == "finalize":
        return cmd_finalize(argv[1], argv[2])
    if len(argv) >= 3 and argv[0] == "check":
        return cmd_check(argv[1], argv[2])
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
