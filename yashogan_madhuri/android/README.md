# Android host app — શ્રી વલ્લભ યશોગાન માધુરી

A small native shell around the offline web app in `../web/` (DESIGN.md, contract 3). It shows the web app full
screen in one WebView and adds what a browser cannot do: the Android share sheet for text and images, saving
to the gallery, the clipboard, the system back gesture, and system bar colours that follow the page's theme.
It has no INTERNET permission and no permissions at all.

| | |
|---|---|
| Application id | `in.pushti.yashoganmadhuri` (debug build: `in.pushti.yashoganmadhuri.debug`, installs side by side) |
| Version | versionName `1.2.0`, versionCode `4` (1.0.0 was the first build; 1.1.0 added the English-IAST rendering, the welcome sheet and the guide; 1.1.1 places messages clear of the buttons, keeps failures on screen about 6 s and translates the iOS Photos refusal; 1.2.0 carries the redesign of the web app: bottom bar, pada number box, Settings page, grouped search, poets) |
| SDK | minSdk 24 (Android 7.0), targetSdk 36 (Android 16), compileSdk 36, build-tools 36.0.0 |
| Language | Java 17 source, no Kotlin; dependencies `androidx.core:core:1.16.0` and `androidx.webkit:webkit:1.18.0` only |
| Label | English "Vallabh Yashogan Madhuri" (default), Gujarati "શ્રી વલ્લભ યશોગાન માધુરી", Hindi "श्री वल्लभ यशोगान माधुरी" |

## Building

Needs a JDK (17 or newer; built here with OpenJDK 21) and the Android SDK with `platforms;android-36` and
`build-tools;36.0.0` (`sdkmanager "platforms;android-36" "build-tools;36.0.0"`; behind an HTTP proxy add
`--proxy=http --proxy_host=… --proxy_port=…`). Point Gradle at the SDK with `sdk.dir=…` in `android/local.properties` (git-ignored) or the
`ANDROID_HOME` variable. Gradle itself comes through the wrapper (Gradle 8.14.3, distribution pinned by SHA-256).

```bash
cd yashogan_madhuri
python3 tools/build_data.py                 # only after the data changed: data/book.json, web/data/book.js
node web/build.js                           # web/data/keys.js, fonts, lib (idempotent; run it whenever the data changed)
cd android
./gradlew assembleRelease assembleDebug     # the two APKs
./gradlew testDebugUnitTest                 # Robolectric tests (33)
./gradlew lintDebug lintRelease             # lint; aborts the build on any error
```

Outputs, then copied by hand to `../dist/` (git-ignored):

```bash
cp app/build/outputs/apk/release/app-release.apk ../dist/YashoganMadhuri-1.2.0-release.apk
cp app/build/outputs/apk/debug/app-debug.apk     ../dist/YashoganMadhuri-1.2.0-debug.apk
```

The release build is shrunk and obfuscated by R8 (the bridge methods are kept by `app/proguard-rules.pro`),
has unused resources removed, carries no dependency or VCS metadata, and is signed with APK Signature Scheme v2
and v3. The debug build is signed with the local debug key, is not shrunk, and allows WebView remote debugging
(`chrome://inspect` on a computer connected over USB); the release build does not.

## How the web app is bundled

Gradle copies one directory into the APK's `assets/www/` on every build (task `bundle<Variant>WebAssets`):

1. `-PwebDir=<dir>` if given (relative to `android/` or absolute; the build fails if it has no `index.html`);
2. otherwise `../web`, as soon as `../web/index.html` exists;
3. otherwise `android/testpage/`, the bridge test page, with a warning in the build log.

The build log always says which one it took: `YashoganMadhuri: bundling the site from …`. Dot files, `*.md`,
`*.map`, `node_modules/`, `test/`, `tests/` and the top-level `build.js` (web/'s Node build script) are left out;
everything else is copied as is. **Rebuild the APK
after every change to `web/`** — the APK holds a copy.

The page is served from `https://appassets.androidplatform.net/www/index.html` by `WebViewAssetLoader`
(`Site.java`, `SiteAssets.java`, `PageClient.java`). Requests are answered from `assets/www/` with the right MIME
type (`text/*` and JavaScript as UTF-8, `font/woff2`, `font/ttf`, images, JSON …); every other request, of any
scheme or host, gets an empty 404, so nothing can ever be fetched from the network. A path that ends in `/` serves
its `index.html`.

### Why WebViewAssetLoader and not `file:///android_asset/`

- Android's WebView documentation advises against `file://` for app content: such pages have an opaque origin,
  file access has to be switched on (and with it access to the app's private files), and the legacy universal
  file-access switches are a known attack surface. The asset loader gives the page a normal `https://` origin
  with file and content access switched off.
- On a `file://` page, images drawn on a canvas can taint it, and then `toDataURL()` throws — that would break
  the share-as-image card. Same-origin `https://` assets never taint.
- `localStorage` belongs to a stable, real origin.
- It works without the INTERNET permission: the WebView marks loads "cache only" when network access is blocked,
  but asks `shouldInterceptRequest` before that matters, and the loader answers there (Chromium
  `aw_proxying_url_loader_factory.cc`). The Robolectric tests and the test page confirm it.

Contract 3 also has `web/` work from `file://` in a desktop browser; with relative paths only, the same files work
unchanged in both places.

### minSdk 24

Android 7.0+ gets its WebView from the Play Store (Chrome-based and updated), so the page runs on a modern engine
everywhere the app installs. Android 5–6 devices have frozen, years-old WebViews and make up well under 1 % of
active devices; `androidx.webkit` 1.18 requires 24 as well. Code that differs below Android 10 or 13 is handled
explicitly (saving, back, bar colours — see below).

## The bridge: `window.AndroidBridge`

Injected only into the app's WebView, which can only show the bundled site; every call is also dropped unless
the WebView's current page is on the bundled origin. In a desktop browser `window.AndroidBridge` is absent.

```
AndroidBridge.shareText(text, subject)                   share sheet, text/plain; subject optional
AndroidBridge.shareImage(base64Png, fileName, caption)   share sheet with the image (+ caption as the text)
AndroidBridge.saveImage(base64Png, fileName)             saves the image (see below)
AndroidBridge.copyText(text)                             clipboard
AndroidBridge.appVersion()                               "1.2.0" (synchronous)
AndroidBridge.setTheme("light" | "sepia" | "dark")       optional: tell the host the page theme changed
AndroidBridge.setCanGoBack(boolean)                      optional: can the page still go back? (see Back)
AndroidBridge.setKeepScreenOn(boolean)                   optional: keep the screen awake while reading
```

- All calls except `appVersion()` return at once; the work happens in the background and the outcome is
  reported by calling **`window.onAndroidResult(action, ok, message)`** if the page defines it.
  `action` is `"shareText"`, `"shareImage"`, `"saveImage"` or `"copyText"`; `ok` a boolean; `message` a short
  English text: `"share sheet opened"`, `"copied"`, `"cancelled"` (save dialog dismissed),
  `"Pictures/YashoganMadhuri/<file>"` (saved on Android 10+), `"saved"` (Android 7–9), or the reason for a failure
  (`"nothing to share"`, `"not a PNG, JPEG or WebP image"`, `"invalid base64 at offset …"`, …). If the page
  defines no `onAndroidResult`, the app shows a short native toast for failures and for "saved".
- Optional trailing arguments may be left out; `undefined` and `null` count as not given.
- `base64Png`: plain base64 or a whole data URL (`canvas.toDataURL("image/png")` can be passed as is); line
  breaks and missing padding are accepted. The bytes must be a PNG, JPEG or WebP image (checked by signature;
  the file gets the matching extension and MIME type). Limit: 40 million characters (about 30 MB of image). It is
  decoded in a background thread in 48 KB chunks, never held decoded in memory.
- `fileName`: a suggestion only. The extension is replaced; anything other than letters (Gujarati and Devanagari
  with their vowel signs included), digits, `-` and `_` becomes `_`; at most 80 characters; default `kirtan`.
- Text limit: 100 000 characters for text, subject and caption (the share sheet and clipboard pass through a
  1 MB binder buffer).
- **Sharing an image**: written to the app's cache (`cache/shared/<one directory per share>/`), offered through
  the app's `FileProvider` (`in.pushti.yashoganmadhuri.fileprovider`) as a `content://` URI with a temporary read
  grant, as `EXTRA_STREAM` and as `ClipData` (so the receiving app also sees a preview). Shared files older than
  an hour are deleted on the next share and at every start.
- **Saving an image**: Android 10+ writes it to `Pictures/YashoganMadhuri/` through MediaStore (no permission
  needed; it appears in Gallery/Photos at once). Android 7–9 opens the system "Save as" dialog instead, so no
  storage permission is ever requested; the user picks the folder. That flow survives the app being killed while
  the dialog is open. While the dialog is open a second `saveImage` (a double tap) is refused with
  `"a save dialog is already open"`, so each dialog saves its own image and no empty file is left behind.
- **Back**: while the page may still want it, on the system back gesture the host calls **`window.onAndroidBack()`**. Return `true` when the page
  handled it (closed a sheet, went up a level), `false` to leave the app. If the page defines no
  `onAndroidBack`, the host goes back in the WebView's history, and leaves when there is none. If the page has not
  answered a back press within 2 s, the next press leaves, so a hung page can never trap the user. "Leaving" is
  the platform's own behaviour: from Android 12 the app goes to the background (and keeps its place), below 12
  it closes.
- **`setCanGoBack(false)`** (the page is on its home screen with nothing open) makes the host stop intercepting
  back: on Android 13+ its `OnBackInvokedCallback` is unregistered, so the system handles the gesture itself with its
  own predictive back-to-home animation; on Android 7–12 `onBackPressed` falls through to `Activity.onBackPressed()`.
  `setCanGoBack(true)` registers the callback again. Until the page calls it, and again from every newly loaded
  document (reload, renderer restart), the host behaves as above and asks the page on every back gesture. Repeated
  calls with the same value change nothing.
- **`setKeepScreenOn(true)`** sets `FLAG_KEEP_SCREEN_ON` on the window; `false` clears it. The flag is also cleared
  whenever the activity stops (another app, home screen, screen off) and set again when the user comes back, as long
  as the page's last request was `true`; a newly loaded document starts with it off. A page that never calls it
  leaves the screen timeout alone.
- **Theme and bars**: the status bar and navigation bar take the page's own background colour at its top and
  bottom edge (sampled after each page load and after `setTheme`), with dark or light icons to match. Below
  Android 8, where navigation bar icons are always white, a light page gets a black navigation bar instead.
  The page should call `AndroidBridge.setTheme(...)` whenever it changes theme. The WebView's own algorithmic
  darkening is switched off; the page's `prefers-color-scheme` follows the system's dark mode.

Recommended in `web/` (and done by the real app, `web/js/app.js`): define `window.onAndroidBack` and
`window.onAndroidResult`, call `setTheme` on load and on every theme change, `setCanGoBack` after every screen and
sheet change, `setKeepScreenOn` when a pada opens or closes, and give the top and bottom of the page an opaque
background. Optional methods are called only after a `typeof AndroidBridge.x === "function"` check.

## Behaviour summary

- **Locked-down WebView**: JavaScript and DOM storage on; file and content access off; no mixed content; no
  geolocation; no pop-up windows; text zoom fixed at 100 % (the page has its own size control) and no pinch
  zoom; Safe Browsing and WebView metrics off (nothing is loaded from the web).
- **Links**: links inside the bundled site navigate normally. A tapped `http(s)` link to anywhere else opens in
  the browser and a `mailto:` link in the mail app; navigations the page starts without a tap, and every other
  scheme (`file:`, `content:`, `intent:`, `market:` …), are ignored.
- **Edge to edge**: the app draws behind transparent system bars (enforced from targetSdk 35, no opt-out at 36) and
  pads the WebView by the bars, the display cutout and the on-screen keyboard, so nothing is hidden under them.
- **Rotation and other configuration changes** are handled without recreating the activity, so the page is not
  reloaded and keeps its scroll position and state. If Android does recreate the activity (after the process was
  killed in the background), the page reopens at its last URL including the `#/route`.
- **Robustness**: a crashed or killed WebView renderer (Android 8+) is replaced and the page reloaded at its route;
  only a renderer that dies again within a minute of its restart counts as a crash loop, and the fourth such death
  in a row closes the app instead of looping (a phone that kills the renderer now and then in the background is
  always recovered). On Android 7 a renderer crash ends the app process, as the platform has no callback there; a device with
  the WebView disabled or missing shows a message instead of crashing.
- **Splash**: the theme's window background (maroon with the lotus) is shown until the page has drawn; Android 12+
  uses the same colours for its system splash.
- **Icon**: adaptive icon (gold lotus with a tilak bindu on a maroon gradient, no text) with a monochrome layer for
  Android 13 themed icons; PNG icons for Android 7. Generated by `tools/make_icon.py` (run from `android/`;
  needs Pillow; `python3 -I tools/make_icon.py --preview /tmp/icon.png` also renders a preview sheet).
- **Exported components**: only the launcher activity (it ignores any data in the intent that starts it) and
  androidx.profileinstaller's `ProfileInstallReceiver`, which is protected by `android.permission.DUMP` (only
  `adb shell` holds it) and only installs the app's own start-up profile. The FileProvider and androidx.startup's
  provider are not exported.
- **Backup**: Android's own backup includes the WebView's storage, so favourites and settings in `localStorage`
  can come back after a reinstall from backup.

## Signing

The release key is `android/keystore/yashogan-release.jks` (PKCS12, RSA 4096, alias `yashogan`, valid 30 years,
certificate `CN=Vallabh Yashogan Madhuri, C=IN`, SHA-256
`97:75:4c:58:99:b6:6e:24:24:70:fa:97:ac:95:a5:c4:29:66:ef:56:f2:3c:bd:5f:0e:e9:2c:49:2d:94:e4:a1`). Its passwords
are in `android/keystore/keystore.properties`. The whole `android/keystore/` directory is git-ignored.

**Back up both files somewhere safe and private.** Android installs an update only if it is signed with the same
key as the installed app: with the key lost, users would have to uninstall (losing favourites) to get a new
version. Never commit or share them.

To sign with a different key, create a properties file anywhere:

```properties
storeFile=my-release-key.jks          # relative to this properties file, or absolute
storePassword=…
keyAlias=…
keyPassword=…                         # for a PKCS12 keystore, the same as storePassword
```

and build with `./gradlew assembleRelease -PkeystoreProperties=/path/to/that.properties`. A new key can be made
with:

```bash
keytool -genkeypair -keystore my-release-key.jks -storetype PKCS12 -alias mykey \
        -keyalg RSA -keysize 4096 -validity 10958 -dname "CN=…, C=IN"
```

Without any properties file the release APK is built unsigned (with a warning), for signing elsewhere with
`apksigner sign`. An APK signed with a different key cannot update an installed copy signed with this one.

## Target SDK 36

Google Play requires targetSdk 36 for new apps and updates (research §5.2), so the app targets and compiles
against Android 16 (API 36). The Android 16 list of behaviour changes for apps targeting 36
(developer.android.com/about/versions/16/behavior-changes-16) was checked item by item against the host:

| Change at targetSdk 36 | Effect on this app |
|---|---|
| Edge-to-edge opt-out (`windowOptOutEdgeToEdgeEnforcement`) disabled | none: the app never opted out; it already draws edge to edge and insets the WebView itself |
| Predictive back: system animations on by default; `onBackPressed` no longer called, `KEYCODE_BACK` not dispatched | none: the manifest already opts in (`enableOnBackInvokedCallback="true"`) and Android 13+ back already goes through `OnBackInvokedCallback`; `onBackPressed` is only for Android 7–12. Wanted side effect: at the home screen (`setCanGoBack(false)`) the system's back-to-home animation plays |
| `elegantTextHeight` ignored | none for the page (WebView text); the only native text, the "WebView unavailable" message, already used the elegant default at 35 |
| `scheduleAtFixedRate` catch-up | not used |
| Orientation, resizability and aspect-ratio limits ignored on screens ≥ 600 dp | none: the app sets none, and handles rotation and resizing in place |
| Health permissions, Bluetooth bond intents, MediaStore `getVersion`, Safer Intents (opt-in), local-network permission (opt-in), app-owned photos | not used (no permissions at all, no INTERNET) |

Lint, the build and all tests are clean at 36, and the Back tests also run on Android 16 under Robolectric.

## Version 1.2.0: what was verified (2026-12-07, without a device)

1.2.0 (versionCode 4) bundles the redesigned web app (bottom bar, number box, Settings page, grouped search, poets).
The host's code is unchanged; only the version moved.

- `./gradlew clean assembleRelease assembleDebug testDebugUnitTest testReleaseUnitTest lintDebug lintRelease`: BUILD
  SUCCESSFUL; 33 tests in each variant, 0 failures; lint "No issues found" in both. The build log says `bundling the
  site from …/yashogan_madhuri/web`.
- `apksigner verify --print-certs`: verifies (v2 and v3); one signer, certificate SHA-256 `97754c58…94e4a1`, the same
  as 1.1.1, so it installs over 1.1.1 as an update. `aapt2 dump badging`: versionCode 4, versionName 1.2.0; no
  permissions.
- `assets/www/` holds the same 21 files as before, each byte for byte equal to `web/` at this commit.
- Status bar and navigation bar: the host's own edge-colour script (`Js.SAMPLE_EDGE_COLORS`), run in Chromium at
  412 × 915 on the APK's copy of the site, gives on every screen (Home, Search, Favourites, Settings, a pada, Poets,
  Sections) the top bar's colour at the top (`fffcf6` light, `f5ead3` sepia, `14100d` night) and the bottom bar's at
  the bottom (`ffffff`, `fbf3e2`, `1d1814`; the page's paper on Search while the keyboard has hidden the bar), and the
  page calls `setTheme` with each theme. Since 1.2.0 the status bar on Android is therefore the light (or night) top
  bar with dark (or light) icons, no longer maroon: the redesign's dark strip under the status bar is painted only
  in the safe-area inset, which is zero in this app because the host already insets the WebView by the bars (the
  strip is for the iPhone app and the web site).
- The APK's own site was tested as before (its `assets/www/` extracted next to `web/test/run.js`, `data/book.json`
  and, for the site-only checks, `build.js`, `manifest.webmanifest` and the PNG icons, which the APK leaves out):
  `node web/test/run.js --quick` 560 passed, 0 failed (phone context with the mocked bridge, desktop, WebKit iPhone).
  The full suite on `web/` itself: 569 passed, 0 failed.
- Not run on a phone or an emulator: there is no emulator here.

## What was verified (2026-12-07, without a device)

There is no emulator in the build environment, so the checks below are on the build outputs and on the real
Android framework classes under Robolectric (Android 15, plus Android 9 and Android 16 where behaviour differs).

- `./gradlew clean assembleDebug assembleRelease lintDebug lintRelease testDebugUnitTest testReleaseUnitTest`:
  BUILD SUCCESSFUL; 33 tests in each variant, 0 failures; lint "No issues found" in both variants. The build log
  says `bundling the site from …/yashogan_madhuri/web`.
- `apksigner verify --print-certs` on the release APK: verifies; v1 false, v2 true, v3 true; one signer, the
  certificate above, RSA 4096. The debug APK verifies with the local debug key.
- `aapt2 dump badging` (1.1.1): package `in.pushti.yashoganmadhuri`, versionCode 3, versionName 1.1.1, minSdkVersion 24,
  targetSdkVersion 36, compileSdkVersion 36, labels in English, Gujarati and Hindi. `aapt2 dump permissions`: no
  permissions in the release or debug APK.
- Release APK about 1.0 MB (classes.dex 133 KB; `assets/www/` 2.55 MB uncompressed, of which
  `data/book.js` 1.0 MB compresses to 0.2 MB); debug APK 3.4 MB. `dexdump` shows every `@JavascriptInterface`
  method, `setCanGoBack` and `setKeepScreenOn` included, kept by name on the class registered as `AndroidBridge`
  after R8.
- `assets/www/` in the release and debug APKs holds exactly 21 files: `index.html`, `css/app.css`, `js/` (app,
  boot, card, env, i18n, lines, search), `lib/translit.js`, `data/book.js`, `data/keys.js`, `data/guide.js`, the six
  Noto Serif fonts with `OFL.txt`, and `icons/icon.svg`; every one is byte for byte equal to `web/`'s (1.1.1). No
  site-only files (`manifest.webmanifest`, PNG icons; `privacy.html` is not in `web/` at all). No tests, screenshots, markdown, source maps or build
  script.
- **The APK's own site was tested**: `assets/www/` was extracted from the release APK into a scratch directory, with
  `web/test/run.js` and `data/book.json` placed next to it as in the repository, and the full web suite
  (`node web/test/run.js`) ran against that copy, from `file://` and from a local static server, phone context with
  the mocked bridge and desktop context without it: 189 passed, 0 failed.
- The tests (`app/src/test/`) check real behaviour: the site loads from the virtual origin and every other
  request gets a 404; non-site navigation is blocked and only tapped http(s)/mailto links go out; `shareImage`
  goes through the real FileProvider and the content URI reads back byte for byte, with the read grant and
  ClipData set on both the share intent and the chooser; invalid images are refused with a message; `shareText`
  and `copyText`; bridge calls from another origin are dropped (also `setCanGoBack`/`setKeepScreenOn`); the
  Android 9 save dialog survives process death; back asks the page on Android 9 (`onBackPressed`) and on Android
  15 and 16 through the `OnBackInvokedCallback` registered with the window; `setCanGoBack(false)` removes that
  callback (and on Android 9 leaves through `Activity.onBackPressed` without asking the page), `true` restores it,
  and a reload starts asking again; `setKeepScreenOn` sets and clears `FLAG_KEEP_SCREEN_ON`, which is also
  cleared when the activity stops and restored when it restarts; back follows the WebView history when the page
  has no handler and leaves after the timeout; recreation restores the `#route` and rejects a forged saved URL;
  bar colours follow the page theme; base64 payloads of 6 MB decode exactly in every accepted form, corrupt ones
  fail without leaving a file; file names cannot escape the share directory and keep Gujarati and Devanagari
  letters.
- Robolectric does not carry the manifest's `enableOnBackInvokedCallback="true"` into `ApplicationInfo`, so on
  Android 13+ it used to drop the app's callback and route back through `KEYCODE_BACK` instead; the tests now set
  the flag as the platform's package parser does, so they exercise the real Android 13+ path. Deliberate breaks
  (callback always registered; keep-screen-on flag never set; the FileProvider path changed) make the tests fail.
- Review of 2026-12-07: a second Save tapped while the Android 7–9 "Save as" dialog was open used to pair the
  first dialog with the second image and leave an empty file from the second dialog; and the renderer-restart
  limit counted every renderer death for the life of the activity, so a low-memory phone that killed the
  renderer in the background four times closed the app. Both fixed, each with a test that fails without the fix.
  The release build is reproducible: rebuilding from the same sources gives a byte-identical APK.

## First run on a phone: checklist for the owner

About ten minutes, no computer needed. Work through the steps in order and tick each one. Whenever something is
not as described, **take a screenshot** (on most phones: press Power and Volume-down together) and note the step
number. At the end, send the report at the bottom of this section.

**Before you start, write down** (Settings › About phone): the phone's make and model, and the *Android version*
(a number such as 9, 13 or 16). If you can, test on two phones: one with Android 13 or newer, and an older one with
Android 7, 8 or 9; a few steps differ between them and say so.

**Install.** Copy `YashoganMadhuri-1.2.0-release.apk` to the phone (WhatsApp it to yourself, e-mail, USB or Google
Drive) and tap it. The phone will ask to allow "Install unknown apps" for the app you opened it with (Files, Chrome,
WhatsApp …): allow it, go back and tap *Install*. Google Play Protect may warn that it does not know the app or
offer to scan it: choose *Install anyway* / *More details › Install anyway* (the app is not from the Play Store, so
this warning is expected). If the phone already has an earlier test copy and the install fails with "App not
installed" or "conflicts with an existing package", uninstall the old copy first (this loses its favourites). Over
1.1.1 from this key, 1.2.0 installs as an update and keeps the favourites and settings.

| # | Do this | It is right when | Note if wrong |
|---|---|---|---|
| 1 | Look at the home screen / app drawer. | The new app is called **Vallabh Yashogan Madhuri** (or શ્રી વલ્લભ યશોગાન માધુરી / श्री वल्लभ यशोगान माधुरी if the phone is set to Gujarati / Hindi). Its icon is a gold lotus on a maroon background, not cut off at the edges. | Screenshot of the icon. |
| 2 | Android 13+ only: long-press an empty spot on the home screen › *Wallpaper & style* › turn on *Themed icons* (not every phone has it). | The icon turns into a single-colour lotus like the other themed icons. Turn the setting back as it was. | Skip if the phone has no such setting. |
| 3 | Swipe the app away from Recents if it is open. Turn on **Aeroplane mode**. Tap the icon. | A maroon screen with the gold lotus, then the home page of the book within about 2 seconds. No white or black flash, no "Webpage not available", no error message. Gujarati letters look right (no boxes, vowel signs in place). | Screenshot. If the app shows a message about "Android System WebView", copy its text. Leave Aeroplane mode **on** until step 12. |
| 4 | Open *About this edition* (a link at the foot of the home page, or *Settings* › *About this edition*). | Near the bottom it says *Version 1.2.0*. | The version shown. |
| 5 | Look at the very top and very bottom edge of the screen on the home page. | The strip behind the clock/battery is the page's own light colour with dark icons (the top bar is light since 1.2.0), and the bottom bar with *Home*, *Search*, *Favourites* and *Settings* sits just above the phone's navigation buttons or bar; all are clearly readable; no text or button of the app is hidden under them or under the camera hole/notch. | Screenshot. |
| 6 | Tap **Settings** in the bar at the foot of the screen and switch *Colours* to **Sepia**, then **Night**, then back to **Light**. | The whole screen, including the strips behind the clock and behind the navigation bar, follows each colour; the clock and navigation icons stay readable on every colour. | Screenshot of the theme that looks wrong. |
| 7 | Tap **Search** in the bar at the foot of the screen and type `vallabh` (or a word in Gujarati or Hindi). Then go *Home*, type `42` in the *Go to pada number* box and tap *Open*. | The keyboard opens at once; the search field and the first results stay visible above the keyboard. Results appear as you type. The number box shows the number pad, and pada 42 opens. | Screenshot with the keyboard open. |
| 8 | Open any pada from the results. Rotate the phone to landscape and back (turn auto-rotate on first). Scroll half-way down first. | The page does not go blank, reload or jump to the top. | What happened. |
| 9 | In the pada, tap *Share* › **As text** › choose **WhatsApp** (any chat, even with yourself) and send. | WhatsApp opens with the whole pada, its heading and the book's name; the letters are correct. | Screenshot of the message. |
| 10 | *Share* › **As image**: wait for the card, pick a card style, tap *Share* › **WhatsApp** › send. | The card arrives as a sharp picture; the pada heading arrives with it as the caption. Try once more with Gmail or Telegram if you have it. | Screenshot; name the app that failed. |
| 11 | *Share* › **As image** › *Save*. Android 10 or newer: open Gallery / Google Photos. Android 7–9: a "Save as" screen opens: pick a folder, tap *Save*; then open that folder in the Files app. | Android 10+: the picture is there, in an album/folder **YashoganMadhuri**. Android 7–9: the picture is in the chosen folder and opens. Also try once: open "Save as" and press Back instead of saving: nothing is saved and no error appears. | Where you looked, screenshot of any error. |
| 12 | *Share* › **Copy**, then open any chat or notes app, long-press in a text box, *Paste*. Turn **Aeroplane mode off** now. | The pada is pasted in full. Android 13+ shows the phone's own small "copied" preview at the bottom-left; note whether a second "Copied" message from the app also appears. | Screenshot. |
| 13 | **Back**, one press/swipe at a time: open a pada from *Sections*, tap *Text size* under its title, then press Back repeatedly. | 1st Back closes the text size panel, the next returns to the list, the next to *Sections*, then to the home page, and only then does Back leave the app. The app never closes while you are still inside a pada or list. If the phone has both gesture and 3-button navigation (Settings › Display or System › Navigation), try both. | Which press did the wrong thing. |
| 14 | Open the app again from the icon. | It opens where you left it, or on the home page; it does not crash. | |
| 15 | Mark two padas as favourites (*Favourite* under the pada's title), change the script to हिन्दी in *Settings* and make the text larger. Then swipe the app away from Recents and open it again. | The favourites are listed under *Favourites*; the script and text size are as you set them. | What was forgotten. |
| 16 | In *Settings* turn on **Keep screen on**. Open a pada and leave the phone untouched for longer than its normal screen timeout (usually 30 s – 2 min). | The screen stays on while the pada is open. Then go back to the list and wait again: the screen now turns off as usual. | |
| 17 | Phone Settings › Display › Font size: set it to the largest, return to the app. | The app's text does not become huge or overlap; its size is still controlled by the app's own *Text size*. Set the phone's font size back. | Screenshot. |
| 18 | Phone Settings › Display › Dark theme: turn it on (or off, if it was on), return to the app. | The app reopens on the same page without crashing. (The app keeps its own chosen theme.) Turn dark theme back as it was. | |
| 19 | Use the phone normally for a minute (open the camera and two other apps), then come back to the app from Recents. | The app shows the page you were reading; at most it reloads on the same pada. | |

Tablet or foldable only (optional): the app fills the screen in both orientations and in split screen.

**Report** (copy, fill in, send):

```
Phone: <make and model>      Android version: <number>      App version (step 4): <…>
Install: OK / problem: <…>
Steps that failed: <step number — what happened instead — screenshot attached>
Steps skipped: <step number — why>
Anything else that looked odd: <…>
```

If the app closes by itself at any point, note the step and what you had just tapped, open it again and carry on.

## Files

```
android/
  settings.gradle, build.gradle, gradle.properties, gradlew, gradle/wrapper/   Gradle 8.14.3, AGP 8.13.2
  app/build.gradle               SDK levels, signing, R8, web bundling task, lint, tests
  app/proguard-rules.pro         keeps the @JavascriptInterface methods
  app/src/main/AndroidManifest.xml
  app/src/main/java/in/pushti/yashoganmadhuri/
    MainActivity.java            the activity: WebView, back, keep-screen-on, bars, share/save/copy, lifecycle
    WebAppBridge.java            window.AndroidBridge (argument checks; work posted to the UI thread)
    PageClient.java              WebViewClient: asset loader, 404 for everything else, link policy
    Site.java, SiteAssets.java   the virtual origin and the assets/www/ path handler
    WebViewSetup.java            WebSettings
    ImagePayload.java            base64 / data URL → image bytes, streamed
    SharedFiles.java             cache files for sharing and saving; safe file names
    ShareIntents.java            ACTION_SEND intents
    ImageStore.java              MediaStore (Android 10+) and "Save as" (Android 7–9)
    Js.java                      the JavaScript the host evaluates; string quoting
    SystemBars.java              theme palette, bar colour logic
  app/src/main/res/              strings (en/gu/hi), themes, adaptive icon, splash, FileProvider paths
  app/src/debug/res/             "(debug)" suffix on the debug build's label
  app/src/test/                  Robolectric and JUnit tests
  testpage/                      bridge test page bundled while ../web does not exist
  tools/make_icon.py             generates the icon drawables and PNGs
  keystore/                      release key and passwords (git-ignored, not in the repository)
```
