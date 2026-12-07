#!/bin/sh
# Build phase "Copy web app": puts a copy of ../web into the app bundle as www/, keeping its folder structure.
# web/ is the single source; nothing of it is kept under ios/. Left out, as in the Android APK: tests, Markdown,
# source maps, the Node build script, dot files, and the files only the web site uses (service worker, web app
# manifest, _headers). Only regular files are copied: symbolic links are skipped, so www/ cannot point outside.
set -eu
SRC="${SRCROOT}/../web"
DEST="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}/www"
if [ ! -f "${SRC}/index.html" ]; then
  echo "error: ${SRC}/index.html not found: the app needs the web app in yashogan_madhuri/web" >&2
  exit 1
fi
rm -rf "${DEST}"
mkdir -p "${DEST}"
cd "${SRC}"
find . \( -name '.*' ! -name '.' -o -name test -o -name tests -o -name node_modules \) -prune -o \
  -type f ! -name '*.md' ! -name '*.map' \
  ! -path './build.js' ! -path './sw.js' ! -path './manifest.webmanifest' ! -path './_headers' -print |
while IFS= read -r f; do
  mkdir -p "${DEST}/$(dirname "$f")"
  cp -p "$f" "${DEST}/$f"
done
echo "YashoganMadhuri: copied the web app from ${SRC} ($(find "${DEST}" -type f | wc -l | tr -d ' ') files)"
