#!/bin/bash
# Runs xcodebuild with the full log in out/logs/<name>.log and prints only what matters: errors, warnings from our
# own sources, test results and the final verdict. Usage: ci/xcb.sh NAME xcodebuild-arguments...
set -o pipefail
name="$1"; shift
mkdir -p out/logs
log="out/logs/${name}.log"
echo "xcodebuild $*"
xcodebuild "$@" > "$log" 2>&1
status=$?
grep -E "error:|: warning:|^Test Case .*(passed|failed|skipped)|Test Suite .*(passed|failed)|Executed [0-9]+ test|^\*\* .* \*\*|XCTAssert|Testing failed|Failing tests:|^\s+-\[|Skipped|Copy web app|YashoganMadhuri: copied|YM: " "$log" \
  | grep -v -E "^ld: warning: ignoring duplicate|appintentsmetadataprocessor" | awk '!seen[$0]++' | head -400
if [ $status -ne 0 ]; then
  echo "---- xcodebuild exited with $status; last 60 lines of $log ----"
  tail -60 "$log"
fi
exit $status
