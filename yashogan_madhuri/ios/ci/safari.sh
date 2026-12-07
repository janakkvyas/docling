#!/bin/bash
# One step of .github/workflows/yashogan-safari.yml: opens URL (if given) in the simulator's Safari, then runs one
# test of SafariUITests against it, with its own result bundle out/safari-NN.xcresult.
# Usage: ci/safari.sh NN TEST_NAME [URL]   (needs IPHONE, PROJECT and SCHEME in the environment)
set -o pipefail
n="$1"; test="$2"; url="$3"
xcrun simctl bootstatus "$IPHONE" -b > /dev/null
if [ -n "$url" ]; then
  echo "simctl openurl $url"
  xcrun simctl openurl "$IPHONE" "$url"
  sleep 3
fi
rm -rf "out/safari-$n.xcresult"
# TEST_RUNNER_YM_SAFARI reaches the test runner as YM_SAFARI: without it SafariUITests skips itself; YM_SITE (the
# workflow's SITE) tells it which site is under test
TEST_RUNNER_YM_SAFARI=1 TEST_RUNNER_YM_SITE="${SITE:-}" ci/xcb.sh "safari-$n" test-without-building -project "$PROJECT" -scheme "$SCHEME" \
  -destination "id=$IPHONE" -derivedDataPath build/dd -resultBundlePath "out/safari-$n.xcresult" \
  -only-testing:"YashoganMadhuriUITests/SafariUITests/$test" \
  -test-timeouts-enabled YES -default-test-execution-time-allowance 300 -maximum-test-execution-time-allowance 360 \
  CODE_SIGNING_ALLOWED=NO
