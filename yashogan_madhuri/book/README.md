# book/ — the four searchable PDF editions

`node book/build.js` typesets *શ્રી વલ્લભ યશોગાન માધુરી* from `data/book.json` in four renderings and tests
the result:

| file in `dist/` | script | made by |
|---|---|---|
| `Vallabh-Yashogan-Madhuri-Gujarati.pdf` | Gujarati, as printed | the data as it is |
| `Vallabh-Yashogan-Madhuri-Hindi.pdf` | Devanagari | `Translit.toDevanagari` (`lib/translit.js`) |
| `Vallabh-Yashogan-Madhuri-Hinglish.pdf` | plain Roman | `Translit.toRoman` |
| `Vallabh-Yashogan-Madhuri-English-IAST.pdf` | IAST, with its marks | `Translit.toIAST` |
| `pdf-text-check.txt` | | the test report of all four |

The kirtan text, the preface and every heading come only from `data/book.json`; the Hindi, Hinglish and English
editions are script conversions of it, never edited (the IAST text is never capitalised or simplified). Three
things the data gives in each language and that are printed as written, not converted: the edition line of the
printed book (`meta.edition_hi`, `meta.edition_en`), the notes about this digital text (`meta.editionNotes`, on
the page about the edition) and the editorial notes of this edition (an `n` block with `hi` and `en`; an `n` block
without them is a footnote of the printed book and is converted). Both Roman editions print the `en` ones. The wording written for the books (the page about the edition, "Contents", the index titles and
notes) is in `src/editions.js`, in each edition's own language.

## Rebuilding

```sh
python3 tools/build_data.py        # after the verified pages change: rewrites data/book.json
node book/build.js                 # all four editions and the test; about 3½ minutes
```

`node book/build.js` exits 0 when every gating check passes for every edition, 1 when one fails (the report names
the pada and line), 2 when the build itself fails. Nothing in `book/` knows the content of the book, so the same
command works unchanged on the verified data.

| option | effect |
|---|---|
| `--edition gu` | build one edition (`gu`, `hi`, `en`, `ia`, or a comma list) |
| `--sample 40` | only the first 40 padas, written to `dist/sample/` (a few seconds) |
| `--no-check` | skip the test |
| `--keep-html` | also write the HTML that was printed, next to the PDF |
| `--data FILE --out DIR` | read another `book.json` and write elsewhere (used to try odd data) |

Needs: Node 22 with Playwright and its Chromium (`require('playwright')`); Python 3 with
`pip install pymupdf pypdfium2`; poppler-utils (`pdftotext`, `pdffonts`); the Noto fonts in
`/usr/share/fonts/truetype/noto/` (or set `YM_FONT_DIR`): Noto Serif Gujarati, Noto Serif Devanagari and Noto
Serif, regular and bold. The build checks for all of these first and says what is missing. Work files go to
`book/build/` (git-ignored).

## How it works

1. **HTML** (`src/html.js`, `src/editions.js`). One HTML document per edition: title page; about this edition
   (the printed book's credits with its edition line, the edition's own paragraphs, and `meta.editionNotes` as a
   paragraph after the one on spelling); the preface (`BOOK.front`); contents; the invocation (`meta.invocation`,
   centred above the first section heading, where the body begins); the padas in book order under their section
   headings (with the section's `sub`, if any, under its heading); the index of first
   lines in the script's alphabetical order (`Intl.Collator` for `gu`, `hi`, `en`; for `ia` see below), with a
   strip of initial letters; the index of rāgas by `ragaGroup`. The two Roman editions also print the guide to the
   English letters (below) after the contents. Fonts are loaded by `@font-face` from the font files. A new section
   heading starts wherever the section id changes, so a pada filed out of order still prints where the data puts
   it (the build warns about this, and about duplicate ids).
2. **Two or more Chromium passes** (`build.js`). Every pada heading, part and index letter is the target of a link
   (the page numbers and first lines in the contents and indexes link to them), so Chromium writes a named
   destination for each, with its page. Pass 1 prints placeholder page numbers; each later pass prints the pages
   read from the previous pass's destinations, until a pass changes nothing (normally pass 2).
3. **Finalize** (`pdftool.py finalize`, `pdffix.py`): repairs two faults of Chromium's text layer (below), removes
   zero-height link fragments Chromium leaves when a line moves to the next page, writes the bookmarks from the
   data, and sets title, author, subject, keywords, XMP, `/Lang` and "display document title".
4. **Test** (`pdftool.py check`, below), one report for all editions.

### The English (IAST) edition and the guide to the English letters

- **Text**: `Translit.toIAST`, exactly as it returns it: lower case, the inherent a always written, anusvara
  `ṃ`. Only the book's title and the names in its credits (cover, running head, PDF properties) take a capital on
  each word, as in the Hinglish edition and in the app: Śrī Vallabha Yaśogāna Mādhurī. The edition line and the editorial notes are the data's English ones (`edition_en`, `en`),
  as in the Hinglish edition. The page about the edition says that IAST is the international scholarly spelling,
  a script conversion of the printed Gujarati made by rule, not a translation.
- **Font**: Noto Serif (regular, bold, italic) has every character `toIAST` writes for this book: ā ī ū ṛ ṃ ḥ ṅ ñ
  ṭ ḍ ṇ ś ṣ ḷ ü precomposed, and the combining U+0310 of m̐, which the font places over the m. Noto Serif Gujarati
  is in the edition only for the Gujarati letters of the guide. A gating check reads every character of the PDF
  with MuPDF and requires every Latin one to be drawn with Noto Serif: no fallback font.
- **Index of first lines**: English alphabetical order with the marks folded (`Intl.Collator('en',
  {sensitivity: 'accent'})`): ā sorts as a, ś and ṣ as s, ṭ as t, ṃ and m̐ as m, ü as u, and ch is c then h, as in
  an English dictionary. The Sanskrit order (a ā i ī … k kh g …) was not chosen: an English reader does not know
  it. Two lines that differ only by a mark keep the plain letter first. The letter groups are the folded capitals
  (A, B, C …); the note under the index title says how the order works.
- **The guide** (`#/guide` in the app) is typeset from `lib/roman-guide.json` by `guideHTML` in `src/html.js`;
  nothing of it is typed into `book/`. Title and intro; each group with its note; one row per sound (the leading
  spelling large, the other spelling and the Gujarati letters under it, a vowel sign on a dotted circle; beside
  them the sound and the example words); the cautions; the words. The English edition leads with IAST, the
  Hinglish edition with Hinglish (`guideLead` in `src/editions.js`); the Gujarati and Hindi editions have no guide.
  It is a part of its own after the contents and before the first section (contents entry, bookmark, running
  head); each heading is bound to the first entry under it. Every printed line of it is a source line of the
  test. Rebuild the books after changing the guide.

### Typesetting

A5 (148 × 210 mm), margins 16 / 15 / 17 / 15 mm (top, outer, bottom, inner): wide enough for a bound copy, narrow
enough for a phone. Noto Serif Gujarati 12 pt, Noto Serif Devanagari 11.8 pt, Noto Serif 11 pt, line height 1.6.
Verse is set flush left, never justified; a printed continuation line is indented 2 em; a line too long for the
measure turns over with a deeper hanging indent (3.5 em, 5.5 em under an indented line), so it cannot be mistaken
for a printed indent; a daṇḍa or verse number is bound to the word before it.

What stays together is decided from the **estimated rendered height** in the edition being built, not from the
number of printed lines: each verse line counts as the number of lines it will take after turning over
(`charsPerLine` and `charsPerEm` in `src/editions.js`, measured in Chromium: Gujarati and Devanagari verse lines
of up to 74 characters never turn over; Roman ones turn over from about 55–60), prose as its length over
`charsPerLine`. A stanza of up to ten such lines is never split; a taller one may break, but never after its first
line, before its last, or before an indented line. Padas of up to ten lines (three couplets) are never split; a
pada taller than two thirds of a page may break between any two stanzas (one against two); any other pada may
break only between stanzas with at least two on each side. The heading, its label, any centred lines and the
first stanza or paragraph form one block that never splits, so a heading never ends a page; a first stanza taller
than ten lines stays out of that block (it is held to the heading by its first two lines), so that it does not
push a whole page of text ahead. A centred line stays with the block after it; blocks that must stay together are
wrapped in one unbreakable element, because Chromium does not resolve a chain of three or more "avoid" breaks
(it moved the whole pada to the next page instead). Prose is justified with a first-line indent. Running heads give the section (the book title in the front matter); folios use the script's own digits (`counter(page, gujarati)`,
`devanagari`), and so do the contents and the indexes. Each pada heading shows, small at the right, the page of
the printed book on which it begins (મૂળ પૃ. / मूल पृ. / orig. p.). In the PDF, page numbers and first lines in
the contents and indexes are links.

## Two faults of Chromium's PDF, and their repair (`pdffix.py`)

Found while making the test pass; both are explained in detail at the top of `pdffix.py`. Neither changes what
the page shows. Checked on the full book by rendering every page (pdftoppm, 72 dpi) of each edition after
finalize and of the last Chromium pass re-saved by PyMuPDF with no changes (the control: a plain PyMuPDF save
already rewrites the MediaBox height 594.95996 as 594.95999, which shifts poppler's pixel grid): Gujarati and
Hinglish identical on every page; Hindi different only on the pages where stray text was removed, and there
only in the last 2 pt above the foot of the body, where the specks were.

- **PDFium reads some clusters twice.** Chromium draws one glyph per operator and wraps clusters whose glyphs do not
  map one-to-one to characters in `/ActualText` spans. PDFium (Chrome's viewer, Android's PDF renderer) sorts a
  line's glyphs by origin before reading; a vowel sign or reph placed a fraction of a point right of the next
  glyph's origin splits its span, and PDFium emits the span twice (अद्भुत → "अद्भुतद्भु"; જે, → "જે,જે"). The
  repair merges each such span with the glyphs it interleaves with into one span whose ActualText is exactly the
  characters of those glyphs. Full book: 34 merges in Gujarati, 56 in Hindi, none in Hinglish.
- **The next page's first line is drawn, clipped, at the foot of a page.** Chromium paints each page from one long
  strip; the ink of tall Devanagari vowel signs rises above its line box and so reaches into the previous page,
  and Chromium then draws the whole first line of the next page there too, below the body's clip rectangle. Only
  the tip of a vowel sign shows (a speck in the last 1.4 pt of the body), but the line enters the wrong page's
  text. The repair removes text objects whose baselines all lie outside the clip they are drawn in. Hindi only
  (about 160 in the full book): Gujarati and Latin ink stays inside the line box at line height 1.6.

Chromium's own bookmarks are not used: for blocks it first laid out at the foot of a page and then moved to the
next, they point at the wrong page and repeat their titles (Hindi: about 120 wrong pages, 230 garbled titles). The
report counts them each time; the bookmarks in the PDFs are written from the data and the named destinations.

PDFium also returns a hyphen that ends a text line (the print's `પાય-`) as a marker (U+FFFE from
`get_text_range`, U+0002 from `get_text_bounded`) and joins the lines; the test maps the marker back to `-`, which
is what the PDF contains.

## What the test proves

Run for every edition on every build; results in `dist/pdf-text-check.txt`. Gating unless marked.

1. **pdftotext -raw**: every printed source line (verse lines, centred lines, prose, footnotes and editorial notes,
   headings, labels, section titles and subtitles, the invocation, the preface, the credits and every paragraph of
   the page about the edition including `meta.editionNotes`, and the index notes), each as the edition prints it
   (converted, or as written in the data's `hi` / `en`), and every line of the guide pages, NFC, is found in the text of the page bodies with all
   whitespace removed from both sides. The running head and folio are cropped off so that a paragraph crossing a
   page reads continuously. The report also counts lines found in book order (each after the one before).
   **Normalisation**: both sides are compared in NFC. NFC is also what a reader types: ā ṃ ś ṭ are single
   precomposed characters, and m̐ is m + U+0310 because Unicode has no precomposed m with candrabindu. Chromium
   writes the precomposed letters as they are, so the extracted text needs no normalising; check 4b proves it.
2. **PDFium text** (`get_text_bounded`, same crop): the same.
3. **PDFium search** (the engine behind the viewer's Find) finds the first three words of every pada on the page
   of its heading or the next.
4. **pdffonts**: every font embedded, subset, with a ToUnicode map.
   **4a. No fallback font** (Roman editions): every Latin character on every page (MuPDF spans) is drawn with
   Noto Serif. **4b. Search with marks** (Roman editions): the pdftotext and PDFium texts are already NFC, and
   PDFium search finds, and the pdftotext text contains as typed, the most frequent pair of words of the verse
   (`śrī vallabha`, `shri vallabh`) and, for each letter beyond ASCII, the first verse word that has it (`meṃ`,
   `pham̐de`, `duḥkha`, `jñāna` …). The probes are read from the printed lines, not written into the build. In the
   Gujarati and Hindi editions 4a does not apply and 4b is reported only.
5. **MuPDF** exact matches are counted, not gated (MuPDF doubles some vowel signs in Chrome PDFs; research §6.1).
6. **Page numbers.** Every pada heading is found in PDFium's page text by a scan in book order. Every page number
   printed in the contents and in both indexes is then read back from the PDF itself, through its link (the text
   under the link rectangle), and must be the page on which that heading (or that part's title) is found; the
   pada number printed before it must be the pada's; the link must point at that page too.
   A part is found on the first page whose body text begins with its title (for the first section: the
   invocation, then the title).
7. **Bookmarks**: one per part, section, pada and index letter, titled from the data; those of parts and padas
   must point at the page where the scan found them.
8. **Furniture**: the top margin of every page holds exactly its running head and the bottom margin exactly the
   folio in the edition's digits (this is what caught the stray lines above).
9. **Typography**: no pada heading alone at the foot of a page; no daṇḍa or verse number alone on a text line;
   the page about the edition fits on one page; every page is A5; title, author and `/Lang` are set.

What it does **not** prove: that the glyphs look right (shaping is checked only by eye, on rendered pages); that
the text is the text of the printed book (that is the job of `corpus/` and `VERIFICATION.md`; the test compares
the PDF with `data/book.json`); that PDF.js (Firefox) extracts it well (research §6.1: it does not, for any
generator); that every viewer honours the links and bookmarks; exact MuPDF extraction. "Found with whitespace
removed" tolerates the spaces extractors insert inside words, so it cannot catch a wrong word space.

## Files

| file | |
|---|---|
| `build.js` | command line, passes, metadata and outline spec, manifest, report |
| `src/editions.js` | per edition: conversion, digits, collation, fonts and sizes, editorial wording |
| `src/html.js` | the HTML and CSS of an edition, and the list of printed lines for the test |
| `pdftool.py` | `dests` (named destinations), `finalize`, `check`, `versions` |
| `pdffix.py` | the two repairs of Chromium's text layer |
