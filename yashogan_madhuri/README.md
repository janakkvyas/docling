# શ્રી વલ્લભ યશોગાન માધુરી — digital edition

A verified digital text of *Śrī Vallabha Yaśogāna Mādhurī* (third edition, V.S. 2068 / 2012; editor શ્રી વલ્લભ પાદ પદ્મ
મિલિન્દ, publisher શ્રી વલ્લભી મંડળ), made from a 318-page scan of the printed book, and what is built from it:
searchable PDF books in Gujarati, Hindi (Devanagari), Hinglish (plain Roman) and English letters (IAST); an
offline Android app; the same app for iPhone and iPad, as a web app that is added to the Home Screen and then
works offline (https://yashogan-madhuri.pages.dev; its privacy statement, for an App Store listing:
https://yashogan-madhuri.pages.dev/privacy.html) and as a native Xcode project. The
book holds 724 padas in praise of Śrī Vallabhācārya, mostly Braj-bhāṣā printed in Gujarati script, in thirteen
sections, each pada with its rāga where the print gives one.

This directory is independent of the Docling package that the rest of the repository holds, and of the lecture
translations in `vallabh_vani/`.

## What is here

| | |
|---|---|
| `corpus/final/p-NNN.txt` | the verified text, one file per page of the scan, in the markup of `TRANSCRIPTION.md` |
| `corpus/r1`, `r2`, `r3` | the witnesses: three machine (Tesseract) readings, the first blind reading, the second blind reading |
| `corpus/notes/` | the logs: verification of each page, adjudication of every difference between the two readings, the targeted check of look-alike words |
| `VERIFICATION.md` | what was checked and what is still open, counted from those files by `tools/report.py` |
| `data/book.json` | the book as structured data (sections, padas, stanzas), built from `corpus/final`; contract in `DESIGN.md` |
| `data/raga_groups.json` | which printed rāga spellings are listed together when browsing by rāga |
| `lib/translit.js` | Gujarati → Devanagari / Hinglish / IAST and the cross-script search keys; rules in `lib/TRANSLIT.md` |
| `lib/roman-guide.json` | how the two Roman spellings are pronounced; the app's guide screen and the guide pages of the two Roman PDFs are built from it |
| `web/` | the app itself: plain HTML, CSS and JavaScript, no network, runs from `file://`; `node web/build.js --site` makes the installable, offline web site from it (`web/README.md`) |
| `android/` | the Android host (a WebView with a share bridge) and its build |
| `ios/` | the iPhone and iPad host (a WKWebView with the same bridge); built and tested on GitHub's macOS runners by `.github/workflows/yashogan-ios.yml`; `ios/README.md` says how to put it on a phone |
| `book/` | the PDF typesetting pipeline and its text-layer test |
| `research/APP_RESEARCH.md`, `research/IOS_RESEARCH.md` | the research behind the design decisions |
| `tools/` | page preparation, comparison of readings, data build, index cross-check, report; `deploy_site.py` publishes the web site, `ci.py` follows the iOS build |

Not in the repository: the scan and its page images (`scan/`), the built APKs and PDFs (`dist/`), the signing key
(`android/keystore/`).

## How the text was established

Nothing was typed from memory or taken from any other edition or website; the printed page is the only source.

1. **Three witnesses per page.** Tesseract in three configurations; a blind letter-exact reading by a reader
   working from enlarged tiles of the page; a verifier who proofread every line against a differently cut set of
   tiles and settled every word no machine reading confirmed.
2. **A second, independent blind reading** of every page, compared word by word with the verified text; every
   difference was decided on the page image by an adjudicator.
3. **The printed index** (first line, number and page of every pada) was transcribed separately and compared
   with the body; every disagreement was looked at on both pages.
4. **A targeted check** of the words on which two readers go wrong in the same way and therefore agree: words
   beginning with ઇ or ઈ, words on કુલ / ફુલ, the સ્ર / સ્ત્ર ligature, and rare words that differ from a common
   word by one look-alike letter.

The text follows the print letter for letter, including its inconsistent spellings and its misprints; suspected
misprints and readings the scan cannot decide are listed in `VERIFICATION.md` with page and line, never silently
changed. Two padas (438, 439) are printed in Devanagari in the book and are given in Gujarati letters here, letter
for letter. Hindi, Hinglish and English (IAST) are script conversions of the Gujarati text made by rule
(`lib/translit.js`); they are not translations. In the app and the books "English" means the original words in
English letters with the marks of IAST (śrī vallabha), and "Hinglish" the same words in plain letters as people
type them (shri vallabh).

The private contact details on the title and imprint pages (a slip with a name, address and telephone numbers; a
distributor's mobile number) are left out of every file (`tools/redact_contacts.py`).

## Rebuilding everything

```bash
cd yashogan_madhuri
python3 tools/build_data.py            # corpus/final → data/book.json, web/data/book.js
python3 tools/check_index.py --report corpus/index_check.txt
python3 tools/report.py                # VERIFICATION.md
node --test lib/                       # transliteration and search tests
node web/build.js                      # fonts, lib copy and search keys for the app
node web/test/run.js                   # the app's and the site's tests in Chromium and WebKit (about 11 minutes)
node book/build.js                     # the four PDFs + dist/pdf-text-check.txt
(cd android && ./gradlew assembleRelease assembleDebug)   # the APKs; see android/README.md
node web/build.js --site               # dist/site: the installable web app
python3 tools/deploy_site.py           # publishes dist/site on Cloudflare Pages
```

The iOS app is built by pushing to the branch (the workflow runs when `ios/` or `web/` change);
`python3 tools/ci.py wait` reports the run and `python3 tools/ci.py artifacts RUN_ID DIR` fetches its screenshots.

Needs Python 3, Node 22 with Playwright's Chromium and WebKit, poppler-utils, the Noto Serif Gujarati / Devanagari fonts,
`pip install pymupdf pypdfium2`, a JDK and the Android SDK (platform and build-tools as named in
`android/README.md`). Preparing the page images from the scan (only needed to re-verify) uses
`tools/make_strips.py`, `tools/make_tiles.py` and `tools/ocr_tess.sh` with Tesseract's `guj` and `Gujarati` data.
