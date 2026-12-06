"""Remove private contact details of the imprint pages (pdf pages 2 and 3) from every reading of them.

usage: python3 tools/redact_contacts.py

Page 2 carries a slip, pasted or printed under the editor's name, with a private person's name, registration
number, address and telephone numbers; page 3 gives a distributor's mobile number. None of this belongs in a
public repository or in the digital edition. In the marked-up readings the slip is replaced by one remark line
and the mobile number by a remark; in the machine readings and logs the same lines and every long digit run are
blanked. The bibliographic facts (title, editor's pen name, publisher, edition, outlet, printer) stay.
Safe to run again.
"""

from __future__ import annotations

import re
from pathlib import Path

CORPUS = Path(__file__).resolve().parent.parent / "corpus"
SLIP_WORDS = ("મજીઠીયા", "મજીઠિયા", "રજી", "કમલા", "વિહાર કોમ્પ્લે", "મહાવીર", "કાંદિવલી", "કાંદીવલી", "મુંબઈ", "ફોન",
              "મોબાઈલ", "મોબાઇલ", "૨૮૬૫", "૯૮૩૩૯", "૪૦૦ ૦૬૭", "વિનોદ")
MOBILE_WORDS = ("૯૮૭૯૯", "મો. :", "મો.:", "મો :")
LONG_DIGITS = re.compile(r"[૦-૯0-9][૦-૯0-9 /–-]{4,}[૦-૯0-9]")
SLIP_REMARK = ("%% a slip with a private person's name, registration number, address and telephone numbers stands "
               "here, under the editor's name: not transcribed")
MOBILE_REMARK = "%% the distributor's mobile number is printed here: not transcribed"


def redact_marked(path: Path, page: int) -> bool:
    lines = path.read_text(encoding="utf-8").splitlines()
    out: list[str] = []
    changed = False
    for line in lines:
        if line.startswith("@page"):
            out.append(line)
            continue
        if page == 2 and (any(word in line for word in SLIP_WORDS) or "these six lines" in line
                          or "slip" in line and line.startswith("%%") and line != SLIP_REMARK):
            if SLIP_REMARK not in out:
                out.append(SLIP_REMARK)
            changed = True
            continue
        if page == 3 and line != MOBILE_REMARK and (any(word in line for word in MOBILE_WORDS)
                                                    or "tenth digit" in line or "blue pen" in line):
            if MOBILE_REMARK not in out:
                out.append(MOBILE_REMARK)
            changed = True
            continue
        out.append(line)
    if changed:
        path.write_text("\n".join(out) + "\n", encoding="utf-8")
    return changed


def redact_loose(path: Path) -> bool:
    text = path.read_text(encoding="utf-8")
    lines = []
    for line in text.splitlines():
        if path.suffix == ".txt" and any(word in line for word in SLIP_WORDS + MOBILE_WORDS + ("[…]", "એસ-", "એસ–")):
            line = "[…]"  # a machine reading: the whole line of the slip goes
        elif any(word in line for word in SLIP_WORDS + MOBILE_WORDS):
            line = LONG_DIGITS.sub("[…]", line)
            for word in ("મજીઠીયા", "મજીઠિયા", "વિનોદ"):
                line = line.replace(word, "[…]")
        lines.append(LONG_DIGITS.sub("[…]", line) if re.search(r"[૦-૯0-9]{5,}|[૦-૯0-9]{4,} [૦-૯0-9]{4,}", line) else line)
    new = "\n".join(lines) + ("\n" if text.endswith("\n") else "")
    if new != text:
        path.write_text(new, encoding="utf-8")
        return True
    return False


def main() -> None:
    for page in (2, 3):
        name = f"p-{page:03d}"
        for sub in ("final", "r2", "r3", "pilot1"):
            path = CORPUS / sub / f"{name}.txt"
            if path.exists() and redact_marked(path, page):
                print("redacted", path.relative_to(CORPUS))
        for path in list(CORPUS.glob(f"r1/*/{name}.txt")) + list(CORPUS.glob(f"notes/**/{name}.md")) + \
                list(CORPUS.glob(f"diff_*/{name}.md")) + list(CORPUS.glob(f"hints/{name}.md")):
            if redact_loose(path):
                print("redacted", path.relative_to(CORPUS))


if __name__ == "__main__":
    main()
