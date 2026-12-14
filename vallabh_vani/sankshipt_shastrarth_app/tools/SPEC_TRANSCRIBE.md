# Transcribing the page images — brief

The book is a Hindi book with Sanskrit originals: संक्षिप्तशास्त्रार्थप्रकरण (Tattvārthadīpanibandha of
Śrī Vallabhācārya with the Prakāśa, Hindi rendering by Gosvāmī Śyām Manohar). Each file in `crop/` is one printed
page. You transcribe pages into Unicode Devanagari, **exactly as printed**, one text file per page in `tx/`
(`crop/s032b.png` → `tx/s032b.txt`). The text will be published in a reading app and checked against the
print, so fidelity is everything: a wrong mātrā or a dropped anusvāra is an error.

## How to work

1. Read the page image with the Read tool (one page at a time), then write its file with the Write tool.
   Do not use OCR software and do not copy from anywhere else: read the image yourself.
2. Read every word. Do not guess a word from context when the glyphs say otherwise, and never "correct" the
   book: if the print has an unusual spelling, a typo, a missing reference number or a blank gap, keep it.
3. If a glyph is doubtful, enlarge it: `python3 -I zoom.py s032b 40 55` writes a 2× image of the strip between
   40 % and 55 % of the page height into `zoom/`; `python3 -I zoom.py s032b 40 48 20 60 4` cuts the same strip
   between 20 % and 60 % of the width at 4×. Read that image. If it is still doubtful, give your best reading
   followed immediately by `‹?›`. Zoom only for a real doubt (typically a few times per page at most): the
   page image is sharp enough for nearly everything, and there are many pages.
4. After writing a page, compare your file once against the image line by line (first and last word of each
   line, numbers, verse numbers) and fix slips with the Edit tool.

## Format of a page file

- **One printed line = one line of the file.** Keep the book's line breaks; never join or re-wrap lines.
- One empty line wherever the print has a clear vertical gap between blocks. No other empty lines.
- The page number at the foot of the page is the last line, written `[[१०]]`. If a page has no number, no such line.
- **Bold** matters only inside Hindi prose (the `अनुवाद :` paragraphs, the introduction, notes), where a heavy
  phrase stands among ordinary words: wrap such runs in `**…**`, closing at the end of each line and reopening on
  the next (`**…**` never spans a line break). Everywhere else write NO bold marks, even if the type is heavy:
  labels (`अवतरणिका :`, `कारिका :`, `भावानुवाद :`, `प्रकाश :`, `अनुवाद :`, `दीपिका :` …), titles and headings,
  kārikā and other verse lines, the indented भावानुवाद block, and all Sanskrit text under `अवतरणिका :`, `प्रकाश :`
  or `दीपिका :`. Judge by eye; never measure stroke widths. If you cannot tell at a glance, leave it unmarked.
- An **underlined** heading line inside the text is wrapped in `==…==`: `==भगवान्की मायाके स्वरूपका प्रतिपादन :==`.
- A printed raised asterisk is written `✱` (never `*`).
- A hyphen that stands at the end of a line only because a word or a reference was broken there (it would not be
  printed if the word stood in mid-line: `(भग.गीता.२।-` / `२४, १५।७)`) is written `¬`. A hyphen that belongs to the
  text (`तत्र-तत्र`, `वाग्-दोर्-`) stays `-`.
- A long dash is `—`; a row of dots used as a separator is typed as dots; `...` stays three dots.
- Small raised numbers before a verse line are written `^(१३)` directly before the first word.
- Tables and contents pages (columns such as श्लोक / विषय / पृष्ठ, or an index with page numbers at the right):
  separate the columns of a row with ` | ` (space, bar, space). A row whose first column is empty starts with `| `.
  Leader dots are kept as printed (`अवतरणिका...`). A section heading that stands alone in the middle column of a
  contents page is `| heading` (no bold, no trailing bar).
- Do not describe the page, add notes, headings of your own or markdown other than the marks above.

## Characters

- Unicode Devanagari, precomposed where possible. Devanagari digits as printed (१२३); Latin digits or letters
  only where the print has them.
- Daṇḍa `।` and double daṇḍa `॥` (never `|`, `||`, `।।`). No space before a daṇḍa: `तथा॥`, `शब्द्यते॥६॥`.
- The book ends Hindi and Sanskrit prose sentences with a Latin full stop `.` — keep it.
- Visarga `ः` when it belongs to a word (`अर्थः`, `क्रमशः`); the colon `:` for punctuation (`अवतरणिका :`, `है :`).
- Avagraha `ऽ`. Candrabindu `ँ` and anusvāra `ं` exactly as printed (the book writes `यहां`, `कहां`, `हैं`, `वेदोंके`).
- Quotation marks as curly quotes: `‘ ’` single, `“ ”` double (the print's doubled `‘‘ ’’` is `“ ”`).
- A consonant printed with a visible halant is consonant + `्` (`भगवान्`, `सर्वेषाम्`, `पृथग्`); no invisible joiners.
- The italic numerals of the front-matter page numbers are Devanagari (their १ looks like a Latin 9).
- A space printed before `?`, `!`, `:` or `;` is kept as one space (`पायेगी ?`, `है :`).
- A visible halant before another consonant (`भगवद्` + `रूपः`) is typed plainly (`भगवद्रूपः`); it may render as a conjunct.
- Single spaces between words; do not imitate the stretched spacing of justified lines. No space just inside
  brackets: `(श्वेता.उप.२।३)`. A printed gap where a number is missing stays as one space: `(श्वेता.उप. । )`.
- The book joins Hindi postpositions to the word (`पूर्वकाण्डमें`, `श्रीहरिका`, `होनेपर`) and has its own spellings
  (`हुवा`, `हुवे`, `अतएव`). Transcribe what is printed, never the modern standard form.

## Look twice at these

anusvāra present or not (`में`/`मे`, `हैं`/`है`, `ोंके`/`ोके`) · `ब`/`व` · `भ`/`म` · `घ`/`ध` · `थ`/`य` · `ष`/`प` ·
`ु`/`ू`/`ृ` · `े`/`ै` · `ो`/`ौ` · `ि` vs `ी` · conjuncts `द्ध`/`द्व`/`द्य`/`द्म`/`द्ग`/`द्भ`, `ट्ट`/`ट्ठ`, `ष्ट`/`ष्ठ`,
`त्त`/`त्र`/`न्न`, `स्त्र`/`स्र`, `ह्म`/`ह्य`/`ह्न`, `क्त`/`क्र`, `ज्ञ`, `श्र`/`श्च`/`श्व`, `ङ्ग`/`ङ्क`, reph (`र्`) over the right
letter · visarga vs colon · every digit of every reference and verse number.

## Two worked examples

`crop/s028a.png` and `crop/s032b.png` are already transcribed in `tx/s028a.txt` and `tx/s032b.txt`. Read both
images and both files first, so that your pages follow the same conventions.

## When you finish

Reply with one line per page: the file name, the number of text lines, and any `‹?›` you left (with the word).
Nothing else.
