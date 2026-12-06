# Android host app — શ્રી વલ્લભ યશોગાન માધુરી

A small native shell around the offline web app in `../web/` (DESIGN.md, contract 3). It shows the web app full
screen in one WebView and adds what a browser cannot do: the Android share sheet for text and images, saving
to the gallery, the clipboard, the system back gesture, and system bar colours that follow the page's theme.
It has no INTERNET permission and no permissions at all.

| | |
|---|---|
| Application id | `in.pushti.yashoganmadhuri` (debug build: `in.pushti.yashoganmadhuri.debug`, installs side by side) |
| Version | versionName `1.0.0`, versionCode `1` |
| SDK | minSdk 24 (Android 7.0), targetSdk 35, compileSdk 35, build-tools 35.0.0 |
| Language | Java 17 source, no Kotlin; dependencies `androidx.core:core:1.16.0` and `androidx.webkit:webkit:1.18.0` only |
| Label | English "Vallabh Yashogan Madhuri" (default), Gujarati "શ્રી વલ્લભ યશોગાન માધુરી", Hindi "श्री वल्लभ यशोगान माधुरी" |

## Building

Needs a JDK (17 or newer; built here with OpenJDK 21) and the Android SDK with `platforms;android-35` and
`build-tools;35.0.0`. Point Gradle at the SDK with `sdk.dir=…` in `android/local.properties` (git-ignored) or the
`ANDROID_HOME` variable. Gradle itself comes through the wrapper (Gradle 8.14.3, distribution pinned by SHA-256).

```bash
cd yashogan_madhuri/android
./gradlew assembleRelease assembleDebug     # the two APKs
./gradlew testDebugUnitTest                 # Robolectric tests (25)
./gradlew lintDebug lintRelease             # lint; aborts the build on any error
```

Outputs, then copied by hand to `../dist/` (git-ignored):

```bash
cp app/build/outputs/apk/release/app-release.apk ../dist/YashoganMadhuri-1.0.0-release.apk
cp app/build/outputs/apk/debug/app-debug.apk     ../dist/YashoganMadhuri-1.0.0-debug.apk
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
`*.map`, `node_modules/`, `test/` and `tests/` are left out; everything else is copied as is. **Rebuild the APK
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
AndroidBridge.appVersion()                               "1.0.0" (synchronous)
AndroidBridge.setTheme("light" | "sepia" | "dark")       optional: tell the host the page theme changed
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
  the dialog is open.
- **Back**: on the system back gesture the host calls **`window.onAndroidBack()`**. Return `true` when the page
  handled it (closed a sheet, went up a level), `false` to leave the app. If the page defines no
  `onAndroidBack`, the host goes back in the WebView's history, and leaves when there is none. If the page has not
  answered a back press within 2 s, the next press leaves, so a hung page can never trap the user. "Leaving" is
  the platform's own behaviour: from Android 12 the app goes to the background (and keeps its place), below 12
  it closes.
- **Theme and bars**: the status bar and navigation bar take the page's own background colour at its top and
  bottom edge (sampled after each page load and after `setTheme`), with dark or light icons to match. Below
  Android 8, where navigation bar icons are always white, a light page gets a black navigation bar instead.
  The page should call `AndroidBridge.setTheme(...)` whenever it changes theme. The WebView's own algorithmic
  darkening is switched off; the page's `prefers-color-scheme` follows the system's dark mode.

Recommended in `web/`: define `window.onAndroidBack` and `window.onAndroidResult`, call `setTheme` on load and on
every theme change, and give the top and bottom of the page an opaque background.

## Behaviour summary

- **Locked-down WebView**: JavaScript and DOM storage on; file and content access off; no mixed content; no
  geolocation; no pop-up windows; text zoom fixed at 100 % (the page has its own size control) and no pinch
  zoom; Safe Browsing and WebView metrics off (nothing is loaded from the web).
- **Links**: links inside the bundled site navigate normally. A tapped `http(s)` link to anywhere else opens in
  the browser and a `mailto:` link in the mail app; navigations the page starts without a tap, and every other
  scheme (`file:`, `content:`, `intent:`, `market:` …), are ignored.
- **Edge to edge**: the app draws behind transparent system bars (required for targetSdk 35 on Android 15) and
  pads the WebView by the bars, the display cutout and the on-screen keyboard, so nothing is hidden under them.
- **Rotation and other configuration changes** are handled without recreating the activity, so the page is not
  reloaded and keeps its scroll position and state. If Android does recreate the activity (after the process was
  killed in the background), the page reopens at its last URL including the `#/route`.
- **Robustness**: a crashed WebView renderer is replaced and the page reloaded (at most 3 times); a device with
  the WebView disabled or missing shows a message instead of crashing.
- **Splash**: the theme's window background (maroon with the lotus) is shown until the page has drawn; Android 12+
  uses the same colours for its system splash.
- **Icon**: adaptive icon (gold lotus with a tilak bindu on a maroon gradient, no text) with a monochrome layer for
  Android 13 themed icons; PNG icons for Android 7. Generated by `tools/make_icon.py` (run from `android/`;
  needs Pillow; `python3 -I tools/make_icon.py --preview /tmp/icon.png` also renders a preview sheet).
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

## What was verified (2026-12-06, without a device)

There is no emulator in the build environment, so the checks below are on the build outputs and on the real
Android framework classes under Robolectric (Android 15, plus Android 9 where behaviour differs).

- `./gradlew clean assembleDebug assembleRelease lintDebug lintRelease testDebugUnitTest testReleaseUnitTest`:
  BUILD SUCCESSFUL; 25 tests in each variant, 0 failures; lint 0 errors and 0 warnings in both variants.
- `apksigner verify --print-certs` on the release APK: verifies; v1 false, v2 true, v3 true; one signer, the
  certificate above, RSA 4096.
- `aapt2 dump badging`: package `in.pushti.yashoganmadhuri`, versionCode 1, versionName 1.0.0, minSdkVersion 24,
  targetSdkVersion 35, compileSdkVersion 35, labels in English, Gujarati and Hindi, an icon for every density and
  the adaptive icon. `aapt2 dump permissions`: no permissions in the release or debug APK.
- Release APK about 0.3 MB (classes.dex ≈ 130 KB; the rest is the bundled site, icons and resources); debug APK
  about 2.6 MB. `dexdump` shows every `@JavascriptInterface` method kept, with its annotation, on the class
  registered as `AndroidBridge` after R8.
- The tests (`app/src/test/`) check real behaviour: the site loads from the virtual origin and every other
  request gets a 404; non-site navigation is blocked and only tapped http(s)/mailto links go out; `shareImage`
  goes through the real FileProvider and the content URI reads back byte for byte, with the read grant and
  ClipData set on both the share intent and the chooser; invalid images are refused with a message; `shareText`
  and `copyText`; bridge calls from another origin are dropped; the Android 9 save dialog survives process death;
  back asks the page on Android 9 (`onBackPressed`) and on Android 15 (through the registered
  OnBackInvokedCallback), follows the WebView history when the page has no handler, and leaves after the timeout;
  recreation restores the `#route` and rejects a forged saved URL; bar colours follow the page theme; base64
  payloads of 6 MB decode exactly in every accepted form, corrupt ones fail without leaving a file; file names
  cannot escape the share directory and keep Gujarati and Devanagari letters.
- A deliberate break (the FileProvider path changed) made the share test fail, so the test does catch it.

## First run on a phone: checklist for the owner

Install `dist/YashoganMadhuri-1.0.0-release.apk` (allow "install unknown apps" for the file manager or browser
used). Ideally on two phones: one with Android 10 or newer and, if available, one with Android 7, 8 or 9.

1. The icon is the gold lotus on maroon, not cut off, in the launcher and in Settings › Apps; with Android 13+
   "themed icons" on, the monochrome lotus appears.
2. Opening shows the maroon splash with the lotus, then the app, with no white flash.
3. Status bar and navigation bar: nothing of the page is hidden under them or under a camera notch; switch the
   app's theme light → sepia → dark: the bars change colour with it and their icons stay readable.
4. Turn on aeroplane mode, force-stop the app and open it again: everything works, Gujarati and Devanagari
   text renders with the bundled fonts.
5. Share a kirtan as **text** to WhatsApp: the text arrives complete and correctly formed (conjuncts, vowel
   signs).
6. Share a kirtan as an **image** to WhatsApp: the preview shows the card, the caption arrives with it, the
   image is sharp. Try Gmail or Telegram as a second target.
7. **Save** an image: on Android 10+ it appears in Gallery/Photos under the album "YashoganMadhuri"; on
   Android 7–9 a "Save as" dialog opens and the file appears where chosen; cancelling the dialog does nothing.
8. **Copy** a kirtan and paste it into another app.
9. **Back**: with a sheet or menu open, back closes it; inside a kirtan, back returns to the list; at the home
   screen, back leaves the app. Try both the gesture and the 3-button navigation if the phone offers both.
10. **Rotate** the phone in the middle of a long kirtan: the page does not reload or jump to the top.
11. Type in the search field: the keyboard does not cover the field or the results.
12. Mark favourites, change the script and text size, close the app from Recents, reopen: all kept.
13. Change the phone's font size (Settings › Display) to the largest: the app's text size stays under the app's
    own control.
14. Any link to a website (for example on the About screen) opens in the browser, not inside the app.

Report anything that fails with the phone model and Android version.

## Files

```
android/
  settings.gradle, build.gradle, gradle.properties, gradlew, gradle/wrapper/   Gradle 8.14.3, AGP 8.13.2
  app/build.gradle               SDK levels, signing, R8, web bundling task, lint, tests
  app/proguard-rules.pro         keeps the @JavascriptInterface methods
  app/src/main/AndroidManifest.xml
  app/src/main/java/in/pushti/yashoganmadhuri/
    MainActivity.java            the activity: WebView, back, bars, share/save/copy, lifecycle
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
