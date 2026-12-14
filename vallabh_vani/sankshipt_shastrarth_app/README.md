# संक्षिप्तशास्त्रार्थप्रकरण — reading app

A phone-first reading app of the printed book **॥ तत्त्वार्थदीपनिबन्धान्तर्गत ॥ संक्षिप्तशास्त्रार्थप्रकरण**
(compiled by Gosvāmī Śyām Manohar; first edition V.S. 2070; Śrīvallabha Vidyāpīṭha – Śrīviṭṭhaleśaprabhucaraṇāśrama
Trust, Kolhapur; printed for free distribution). The owner asked for "an app of this book" on 2026-12-14 and
shared the scan (Google Drive file `1auzxe_CsF7LPeuMGCC9CSIjhe6Dy6-Ub`, 163 PDF pages, each a spread of two
printed pages).

The app is published as a private claude.ai artifact of the owner:
<https://claude.ai/artifact/9D2kR7MwWB68h1YPZREP1v> (slug `42771cb2-9340-43fb-9ca1-11cecd3645d5`).

**This folder holds the tooling and the app shell only.** The text of the book, the page scans and the charts
are not committed (this repository is a public fork); they live in the artifact: `book.json`, `pages/`,
`charts/`, and the page-by-page working transcription as `source/transcription.txt` (one `@@@ sNNNx` section
per printed page).

## What the book contains

| Part | Printed pages |
| --- | --- |
| प्रकाशन (title page, imprint) | — |
| ग्रन्थपरिचय, with three charts | front १–१७ |
| विषयानुक्रमणिका | front १८–४४ |
| शास्त्रार्थप्रकरण (selected kārikās with प्रकाश) | १–५५ |
| सर्वनिर्णयप्रकरण (selected kārikās with प्रकाश) | ५६–११० |
| षोडशग्रन्थान्तर्गत: विवेकधैर्याश्रय (दीपिका), नवरत्न (प्रकाश), सिद्धान्तमुक्तावली (विवृति), भक्तिवर्धिनी (विवृति), each with its ग्रन्थपरिचय and a chart | ११२–२४३ |
| उद्धृतवचनानुक्रमणिका, उद्धरण संकेतसूची | २४४–२५१ |

Every kārikā unit is printed as अवतरणिका / कारिका / भावानुवाद / प्रकाश (or दीपिका, विवृति) / अनुवाद, sometimes
under an underlined topic heading.

## What the app does

Reflowable Unicode text in one reading column; contents by part and by kārikā; go to a printed page; full-text
search (anusvāra and class nasal are treated alike); bookmarks and "continue reading"; text size; switches to
hide अवतरणिका, भावानुवाद, the commentary or the अनुवाद; light and dark. **Every page number opens the scan of
that printed page**, and the seven charts are shown as images of the print. The print is the authority: the
text was read from the scans by machine and can contain slips.

## Pipeline

The PDF has no usable text layer (page images; the seven chart pages are in legacy fonts), and Tesseract
makes about ten errors a page on it. So the text is a **line-faithful transcription read from the page images**
by Claude workers, one file per printed page, and Tesseract is used only for where each line stands.

```bash
python3 tools/prepare_pages.py BOOK.pdf WORK          # WORK/half, WORK/crop, WORK/ocr (300 dpi; needs tesseract hin+san)
# transcribe WORK/crop/sNNNx.png -> WORK/tx/sNNNx.txt following tools/SPEC_TRANSCRIBE.md
#   (workers in batches of 15 pages; copy tools/zoom.py into WORK to enlarge a doubtful strip)
python3 tools/export_images.py BOOK.pdf SITE          # SITE/pages/*.png (1-bit), SITE/charts/*.png
python3 tools/build_book.py WORK/tx WORK/ocr SITE/book.json
cp app/index.html SITE/                               # then publish SITE as the artifact's files
```

Run the scripts with `python3 -I` when the PDF or the transcriptions are downloaded files. Requirements:
`pymupdf`, `pillow`, Tesseract with `hin` and `san`.

- `tools/SPEC_TRANSCRIBE.md` — the transcription brief: one printed line per file line, the print's own
  spellings and typos kept, `[[१०]]` page number, `**bold**` in Hindi prose only, `^(१३)` raised half-verse
  counters, `==underlined heading==`, ` | ` table columns, `‹?›` for a doubtful reading.
- `tools/geometry.py` — aligns the transcribed lines with Tesseract's line boxes.
- `tools/build_book.py` — joins lines into paragraphs from the page geometry (indents, short last lines,
  justified right edge), keeps verse lines, recognises the labelled sections and the kārikā units, records
  every page turn, and writes `book.json`. The table of parts (`PARTS`), the blank pages and the chart pages of
  this book are constants at its top.
- `app/index.html` — the whole app (no build step); it loads `book.json`, `pages/sNNNx.png`, `charts/cNNN.png`.

## Checks made on the text (2026-12-14)

- every transcribed line was matched against Tesseract's reading of the same line: none without a
  counterpart (nothing skipped or made up), 24 unaligned lines, all rows of dots, headings or single letters;
- the printed page numbers run without a jump through all 297 pages;
- the verse number of every kārikā agrees between its कारिका and भावानुवाद and with the book's own
  विषयानुक्रमणिका (this caught one misreading, ॥१४॥ for ॥९४॥, corrected);
- pages read against the image by eye: front १, body १६१ (upper half) — no difference found;
- the five readings the workers flagged as doubtful were settled against enlargements.

Not done: a full proofreading against the print. Known and intended differences from the print: bold type is
marked only in Hindi prose (not in Sanskrit lines), handwritten notes on three pages are left out, and the
print's own misprints stand as they are.
