#!/usr/bin/env bash
# Machine reading R1: Tesseract over every page scan, three configurations.
#   r1/guj      tessdata "guj" model, native 200 dpi
#   r1/script   "Gujarati" script model, native
#   r1/guj15    "guj" on a 1.5x upscaled grey image
# usage: tools/ocr_tess.sh   (run from the project directory)
set -euo pipefail
mkdir -p corpus/r1/guj corpus/r1/script corpus/r1/guj15 scan/up15
one() {
  p="$1"; b="$(basename "$p" .jpg)"
  [ -s "corpus/r1/guj/$b.txt" ] || tesseract "$p" "corpus/r1/guj/$b" -l guj --psm 6 >/dev/null 2>&1 || true
  [ -s "corpus/r1/script/$b.txt" ] || tesseract "$p" "corpus/r1/script/$b" -l Gujarati --psm 6 >/dev/null 2>&1 || true
  if [ ! -s "corpus/r1/guj15/$b.txt" ]; then
    convert "$p" -colorspace Gray -resize 150% "scan/up15/$b.png"
    tesseract "scan/up15/$b.png" "corpus/r1/guj15/$b" -l guj --psm 6 >/dev/null 2>&1 || true
    rm -f "scan/up15/$b.png"
  fi
}
export -f one
ls scan/pages/p-*.jpg | OMP_THREAD_LIMIT=1 xargs -P 4 -I{} bash -c 'one {}'
echo "done: $(ls corpus/r1/guj | wc -l) $(ls corpus/r1/script | wc -l) $(ls corpus/r1/guj15 | wc -l)"
