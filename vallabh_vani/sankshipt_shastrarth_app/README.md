# संक्षिप्तशास्त्रार्थप्रकरण — reading app

A phone-first reading app of the printed book **॥ तत्त्वार्थदीपनिबन्धान्तर्गत ॥ संक्षिप्तशास्त्रार्थप्रकरण**
(compiled by Gosvāmī Śyām Manohar; first edition V.S. 2070; Śrīvallabha Vidyāpīṭha – Śrīviṭṭhaleśaprabhucaraṇāśrama
Trust, Kolhapur; printed for free distribution). The owner asked for "an app of this book" on 2026-12-14 and
shared the scan (Google Drive file `1auzxe_CsF7LPeuMGCC9CSIjhe6Dy6-Ub`, 163 PDF pages, each a spread of two
printed pages).

It exists in two forms built from the same files:

- a private claude.ai artifact of the owner: <https://claude.ai/artifact/9D2kR7MwWB68h1YPZREP1v>
  (slug `42771cb2-9340-43fb-9ca1-11cecd3645d5`);
- an **Android app (`.apk`)**, which the owner asked for the same day ("Yes i meant .apk, please ensure such
  features that a book app should have. Research and build"). The APK holds the whole book and works with no
  network; it was sent to the owner as a file and is not kept here.

**This folder holds the tooling, the app shell and the Android project only.** The text of the book, the page
scans, the charts, the APK and its signing key are not committed (this repository is a public fork). The book's
files live in the artifact: `book.json`, `pages/`, `charts/`, and the page-by-page working transcription as
`source/transcription.txt` (one `@@@ sNNNx` section per printed page).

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

Chosen from what readers expect of a book app (contents, search, bookmarks, highlights and notes, themes,
read-aloud, progress, working offline), plus what this book needs (the print beside the text):

- **Reading**: reflowable Unicode text in one column; text size, line spacing, a book-like or a plain typeface;
  four colour settings (as the phone, light, sepia, night); switches to hide अवतरणिका, भावानुवाद, the commentary
  or the अनुवाद; the top bar hides while reading and returns on a tap or on scrolling back.
- **Finding**: contents by part and by kārikā; go to a printed page; full-text search (anusvāra and class nasal
  are treated alike); bookmarks; after any jump a "return to page n" button, and the phone's back key steps
  back the same way.
- **Coming back**: the app opens at the very line that was at the top of the screen when it was left, whether
  it was minimised, closed or swiped away, and at any text size (asked for by the owner after using 1.0; the
  place is kept as passage plus how far into it, with a second copy in the Android app's own preferences
  because the page's storage is written to disk a few seconds late). The cover, one back-press away, still
  offers "continue reading" with the share of the book passed.
- **Marking**: select text to highlight it in four colours, write a note on it, copy it, or share it with the
  book, part and page; one list of all highlights and notes, which can be shared as text or, in the Android
  app, saved to a file and restored from it (for a new phone).
- **Listening**: reads the text aloud from the place on screen with the phone's Hindi voice, marks the passage
  being read, moves on through the parts, with pause, stop and speed.
- **The print**: every page number opens the scan of that printed page (pinch or double-tap to enlarge,
  light-on-dark option); the seven charts are shown as images of the print. The print is the authority: the
  text was read from the scans by machine and can contain slips.
- **On the phone**: no network use and no permission; fonts are packed in (Tiro Devanagari Sanskrit and Mukta,
  SIL OFL 1.1); options to keep the screen awake and to turn pages with the volume keys.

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
cp app/index.html SITE/                               # then publish SITE as the artifact's files (fonts in SITE/fonts)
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
- `app/index.html` — the whole reader (no build step); it loads `book.json`, `pages/sNNNx.png`,
  `charts/cNNN.png` and `fonts/*.woff2`. The same file runs in the artifact and inside the Android app.

The fonts are subsets of the OFL fonts from `google/fonts` (`ofl/tirodevanagarisanskrit`, `ofl/mukta`), made
with `pyftsubset --flavor=woff2 --layout-features='*'` over Latin, Devanagari, Vedic extensions and general
punctuation, and kept in `SITE/fonts/` with their licence texts.

## Android app

`android/` is a small Gradle project in Java with no library dependencies: one activity holding a WebView that
serves the staged files from the package under `https://appassets.androidplatform.net/` (the WebView's file
access is off and the app requests no permission, so nothing can be fetched from the network).

```bash
python3 tools/stage_android_assets.py SITE              # copies index.html, book.json, charts, pages, fonts into android/app/src/main/assets/www
cd android
echo "sdk.dir=/path/to/android-sdk" > local.properties  # SDK platform 35, build-tools 35.0.0; JDK 17+; Gradle 8.13+
SSP_KEYSTORE_PROPERTIES=/path/to/keystore.properties gradle assembleRelease lintRelease
# -> app/build/outputs/apk/release/app-release.apk
```

`keystore.properties` names the release key (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`). **The key
is the owner's and is never committed**: an update installs over the app on a reader's phone only if it is
signed with the same key, so the owner keeps the key file and its password that were sent with the first APK.
Raise `versionCode` in `android/app/build.gradle` for every release.

What the page asks of the phone goes through `window.Android` (`MainActivity.Bridge`): `copy`, `share`,
`setChrome` (bar colours), `keepAwake`, `volumeKeys`, `ttsSpeak` / `ttsStop`, `systemDark`, `version`,
`savePlace` / `loadPlace` (the line being read),
`saveFile` / `openFile` (the backup of marks and notes, through the system file picker). The phone calls back
into the page through `__back`, `__page`, `__sys`, `__tts`, `__hush`, `__keep`, `__restore`, `__saved`. In a browser
`window.Android` is absent and the page falls back to the web clipboard, share sheet and speech synthesis.

## Checks made on the app (2026-12-14)

- the reader was driven in a phone-size Chromium with a stand-in for `window.Android`: highlight, note, the
  list of notes, backup, themes, typeface and spacing, read-aloud through several passages with pause and
  speed, search, the return trail and the back key, the printed page with zoom, the "about" page; no console
  errors, and the screens were looked at;
- the release APK (version 1.0, code 1): `apksigner verify` passes (v2 signature), `aapt` shows package
  `org.vallabhvani.sankshiptshastrarth`, Android 7.0 (API 24) and later, target API 35, **no permissions**;
  `index.html` and `book.json` inside it are byte-identical to the tested ones; lint reports four notes, none
  an error (target API 35 where 36 exists; the back-key method kept for Android 12 and older);
- it was installed and started on Android 14 and Android 15 emulators: it installs, the screen comes up with
  no error in the app, the page is requested from the package, and the back key closes it.

Version 1.1 (code 2, the same day): the owner reported 1.0 working well on the phone and asked that the app
reopen at the line being read. Checked in the phone-size browser: closed and reopened at the same passage and
the same pixel offset, also after enlarging the text, with the stand-in bridge's copy winning when it is the
newer one; the APK carries the same signing certificate as 1.0, so it installs over it.

**Not seen by me: the reader actually drawn inside the Android app** (the owner has since used it on a phone). This machine has no hardware virtualisation,
and under software CPU emulation the emulator's WebView engine crashes on any page, including a one-line page
in Android's own HTML viewer (WebView 113 and 124, the same crash each time). So the reading screens, the
read-aloud voice, the file backup and the bar colours are untested on a device; the first run on a real phone
is the real test. One good came of it: the app now reopens the page by itself if Android takes the page's
process away, where before it would have closed.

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
