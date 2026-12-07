# iPhone research: home-screen web app, offline site, native app

Written 2026-12-07 for the builders of the iPhone web app (`web/`, `node web/build.js --site`) and of the native
app (`ios/`). Read with DESIGN.md Contract 3 and Contract 4.

Marks used below:
- **[measured]**: tried here on 2026-12-07 with throw-away scripts in Playwright 1.63 (WebKit 26.6, Chromium) or with
  `curl`.
- **[unconfirmed]**: no primary source found. The claim comes from forums, third-party blogs or memory. Check it in the
  simulator before relying on it.

Current releases: Safari 27.0 shipped with iOS 27 on 2026-09-14, and 27.3 on 2026-11-16
(https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes,
https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes). Expect iOS 26 and iOS 27
users now, and some on iOS 18 and earlier.

## 1. Putting the site on the Home Screen

### 1.1 Safari: the exact taps

| iOS | Taps (Apple's wording) | Source |
|---|---|---|
| 27 | Tap the **Page Menu** button, then **Share**. With the Bottom or Top tab layout, tap the **Share** button instead. Scroll down and tap **Add to Home Screen**. If it is missing, scroll to the bottom, tap **Edit Actions**, then add it. Turn on **Open as Web App**. Tap **Add**. | https://support.apple.com/en-gb/guide/iphone/iphea86e5236/27/ios/27 |
| 26 | The same, except the first tap is the **More** button (•••), then **Share**. | https://support.apple.com/en-gb/guide/iphone/iphea86e5236/26/ios/26 |
| 16–18 | Tap the **Share** button (a square with an arrow pointing up) in the toolbar, scroll down, tap **Add to Home Screen**, then **Add**. There is no Open as Web App switch: the site opens standalone only if it has a manifest `display` or the `apple-mobile-web-app-capable` meta tag. | Old behaviour: https://webkit.org/blog/17333/webkit-features-in-safari-26-0/. Button position (bottom bar on iPhone, top right on iPad): **[unconfirmed]** |

- On iOS 26 and 27 every site added this way opens as a web app by default. "Open as Web App" is on unless the user
  turns it off, and then the icon is a plain bookmark that opens in the browser
  (https://webkit.org/blog/17333/webkit-features-in-safari-26-0/; "Added support for any website to become a web app on
  iOS or iPadOS", https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes).
- Compact is the default tab layout in iOS 26, and in Compact the Share item is in the menu. A real iOS 26.5 simulator
  screenshot agrees (see the task brief). The page cannot read the tab layout, so the instruction must name both ways.
  Source for Compact being the default: https://9to5mac.com/2025/06/12/iphone-ios-26-safari-new-compact-design/
  **[unconfirmed]** (not Apple).
- The iPad wording in iPadOS 26 and 27 was not checked **[unconfirmed]**.

### 1.2 Other browsers on iOS
- Since iOS/iPadOS 16.4, any browser that holds the browser entitlement may offer Add to Home Screen from its Share
  menu (http/https pages only, not on Shared iPad). Home Screen bookmarks open in the user's default browser
  (https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).
- Chrome: Share button in the address bar, then **Add to Home Screen**, on iOS 16.4 or later
  (https://9to5mac.com/2023/07/14/google-chrome-web-apps-ios/ **[unconfirmed]**, not Google).
- Firefox: share icon in the address bar, then **Add to Home Screen**, then **Add**
  (https://support.mozilla.org/en-US/kb/add-website-shortcut-your-home-screen-ios).
- Edge: reported to offer it (https://www.macstories.net/news/ios-16-4-overview-emoji-notifications-web-shortcuts/)
  **[unconfirmed]**.
- Whether a site added from Chrome, Edge or Firefox opens standalone or in that browser is reported both ways
  **[unconfirmed]**. Telling users to use Safari is the safe instruction.

### 1.3 In-app browsers (WhatsApp, Instagram, Facebook, Gmail, Google app)
- None of them offers Add to Home Screen, as far as can be found **[unconfirmed]**. Apps that embed Apple's
  SFSafariViewController send exactly Safari's user agent, but only the Safari app has Add to Home Screen
  (https://bugs.webkit.org/show_bug.cgi?id=198673, https://gist.github.com/aeharding/08eaafbb7742f78ede9b8d2f5d096354).
- What the user must do: open the page in Safari, then add it. The page should say, in the app's own terms where
  known: "Tap ••• (or the compass/Share button) and choose Open in Safari". The exact menu wording per app is
  **[unconfirmed]**, so keep the text general and also give the address to copy into Safari.
- Do not rely on `x-safari-https://` links to escape. They are not documented by Apple **[unconfirmed]**.

### 1.4 How the page tells where it is (exact tests)
```js
var ua = navigator.userAgent;
var isIPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
var isIOS = /iPhone|iPod/.test(ua) || isIPad;
var standalone = navigator.standalone === true
  || matchMedia('(display-mode: standalone)').matches
  || matchMedia('(display-mode: fullscreen)').matches;
var inApp = /\bFB[\w_]+\/|FBAN|FBAV|\bInstagram|\bGSA\/|\b(WAiOS|WA4A)\/|LinkedInApp|musical_ly|Bytedance|Snapchat|\bLine\//i.test(ua);
var otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);   // Chrome, Firefox, Edge, Opera on iOS
var safariMajor = (ua.match(/Version\/(\d+)/) || [])[1];  // only meaningful when !inApp && !otherBrowser
```
- **Use `Version/NN`, not the OS token.** From iOS 26, Safari freezes the OS version in its user agent ("iPhone OS
  18_6" and later 18_7) while `Version/26.0` stays true
  (https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes,
  https://bugs.webkit.org/show_bug.cgi?id=298473,
  https://nielsleenheer.com/articles/2025/the-user-agent-string-of-safari-on-ios-26-and-macos-26/). Version ≥ 27 means
  "Page Menu", 26 means "More (•••)", ≤ 18 means the Share button. Whether Safari 27 keeps the frozen OS token was not
  checked **[unconfirmed]**.
- **iPad** in its default desktop mode sends a Mac user agent ("Macintosh; Intel Mac OS X 10_15_7"). Only the touch test
  above separates it from a Mac (same Leenheer source). On a Mac, `navigator.maxTouchPoints` is 0 **[unconfirmed]**.
- **Standalone.** `navigator.standalone` is Safari-only and reports standalone mode
  (https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html).
  With manifest `display: standalone`, iOS reports `display-mode: fullscreen` true and `standalone` false
  (https://bugs.webkit.org/show_bug.cgi?id=264218, still NEW; MDN compat data 8.1.12). Hence all three tests.
- **In-app tokens** are copied from the inapp-spy library (https://unpkg.com/inapp-spy@5.0.10/dist/index.mjs)
  **[unconfirmed]**. Gmail has no known token. SFSafariViewController (used by some apps) cannot be told from Safari
  by user agent. Instagram's iOS UA now ends in `Safari/604.1`, so "iPhone without Safari/" no longer finds it
  (https://hackernoon.com/how-to-detect-instagram-facebook-and-tiktok-in-app-browsers **[unconfirmed]**).
- Edge on iOS sends `EdgiOS` (https://learn.microsoft.com/en-us/microsoft-edge/web-platform/user-agent-guidance).
  Chrome sends `CriOS` and Firefox `FxiOS` (Leenheer, above).
- **Playwright cannot test these branches.** `devices['iPhone 15']` sends "iPhone OS 17_5 … Version/26.6", which no
  real iPhone sends. `navigator.standalone` is `undefined` in Playwright WebKit, but `false` in real Safari
  **[measured]**. Unit-test the detection function on fixed UA strings instead.

## 2. What a home-screen web app can and cannot do

**Service worker and Cache Storage.** Both are supported (Safari iOS 11.3+, MDN compat data). Home-screen apps never
needed a service worker to install (https://webkit.org/blog/17333/webkit-features-in-safari-26-0/). Safari 27 adds
static routing, and it now unregisters a worker whose script is missing
(https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes).

**Quota and eviction** (https://webkit.org/blog/14403/updates-to-storage-policy/, Safari 17+):
- A browser app gets up to 60 % of the disk per origin and 80 % overall. Other apps (WKWebView) get 15 % and 20 %.
- A home-screen web app gets "the same origin quota and overall quota" as in the browser.
- Eviction removes whole origins, least recently used first. A full quota throws `QuotaExceededError`.
- `navigator.storage.persist()` exists (Safari 15.2+). WebKit grants it by heuristics, "like whether the website is
  opened as a Home Screen Web App". Call it once from the home-screen app.

**The seven-day rule** (https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/):
- In Safari tabs, after seven days of Safari use without the user interacting with the site, Safari deletes the site's
  IndexedDB, LocalStorage, SessionStorage, and "Service Worker registrations and cache".
- Home-screen apps "have their own counter of days of use", and WebKit does "not expect the first-party in such a web
  application to have its website data deleted".
- A Safari-tab reader who stays away for a while loses favourites and the offline copy. The home-screen app keeps them.

**Separate storage.** A home-screen app does not share storage with Safari. WebKit says this is "by design": "Home
Screen apps are created as isolated entities without shared state with the browser"
(https://bugs.webkit.org/show_bug.cgi?id=181849, comment of 2022-02-01, still NEW). So:
- favourites made in Safari are not in the home-screen app;
- the home-screen app must download the site again: its first launch needs the network.

Whether iOS 26 or 27 changed this is **[unconfirmed]**. Test it in the simulator.

**Web Share.**
- `navigator.share` is supported from Safari iOS 12.2. File sharing and `canShare` are supported from Safari iOS 14
  (MDN compat data 8.1.12, 2026-12-03).
- A share needs transient activation and consumes it
  (https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share). In WebKit's source, transient activation lasts
  5 s after the tap (`defaultTransientActivationDuration { 5_s }` in
  https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/LocalDOMWindow.cpp), and `Navigator::share` rejects
  with `NotAllowedError` unless `consumeTransientActivation()` succeeds (Source/WebCore/page/Navigator.cpp). That is
  trunk; shipping Safari may differ **[unconfirmed]**.
- An `await` before `share()` is allowed, but it must finish within those seconds. A rejected share cannot be retried
  without a new tap. WebKit's own article says an expired activation has "no solution yet"
  (https://webkit.org/blog/13862/the-user-activation-api/).
- Build the PNG `File` while the share sheet or card preview is opening, before the tap. On the tap, call
  `navigator.share({files:[file]})` and nothing else.
- Test with `navigator.canShare({files:[file]})` only: no title or text in that test (MDN). Text and an image in one
  share has failed on iOS before (https://bugs.webkit.org/show_bug.cgi?id=244408).

**Clipboard.**
- `navigator.clipboard.writeText` is supported from Safari iOS 13.4. It "must be called within user gesture event
  handlers" (MDN compat data).
- WebKit checks transient activation for clipboard writes but does not consume it
  (Source/WebCore/Modules/async-clipboard/Clipboard.cpp).
- Safari 27.2 fixed a bug where "transient activation could be incorrectly discarded", which made the clipboard fail
  on the first attempt (https://developer.apple.com/documentation/safari-release-notes/safari-27_2-release-notes).
- On iOS ≤ 27.1 a first copy can fail: report the failure and let the user tap again.

**Downloads.**
- `<a download>` is supported from Safari iOS 13 (MDN compat data). Where the file goes (Files › Downloads) is
  **[unconfirmed]**.
- In home-screen apps, downloads have a history of failing. An open bug says downloads in an iOS 18.4 web app lead to
  a state with no way to navigate back (https://bugs.webkit.org/show_bug.cgi?id=290847, NEW). See also
  https://bugs.webkit.org/show_bug.cgi?id=275288.
- **Do not offer a download link in standalone mode.** Use the share sheet.

**Pictures into Photos.** A web page cannot write to Photos. The way in is the share sheet's "Save Image" for a shared
PNG **[unconfirmed]**: no Apple page states it.

**Status bar and theme colour.**
- `apple-mobile-web-app-status-bar-style` only has an effect in standalone mode. The values shown by Apple are `black`
  and "translucent black" (`black-translucent`), with which content runs under the status bar (Apple archive document
  above).
- From iOS 26, `theme-color` is "only used for installed web apps" (MDN compat data note on `meta name=theme-color`).
  Safari 26 tabs instead take their tint from the page background
  (https://bugs.webkit.org/show_bug.cgi?id=301756 **[unconfirmed]**).
- How the meta tag and theme-color combine in an iOS 26/27 web app is **[unconfirmed]**: photograph it in the
  simulator.

**Safe areas and viewport.**
- `viewport-fit=cover` and `env(safe-area-inset-top/right/bottom/left)` are supported from Safari iOS 11 (MDN compat
  data). Use them on the top bar, the bottom sheets and both sides in landscape.
- `svh`, `lvh` and `dvh` are supported from 15.4.
- `interactive-widget` in the viewport tag is supported only from Safari 27.3
  (https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes), so do not depend on it.
- Safari 26.1 fixed "a bottom gap appearing on layouts with viewport-sized fixed containers on iOS"
  (https://developer.apple.com/documentation/safari-release-notes/safari-26_1-release-notes).

**Manifest members iOS honours** (MDN compat data, Safari iOS):
- honoured: `name`, `short_name`, `display` (`standalone`, `browser`), `start_url`, `scope`, `icons` (15.4), `id`
  (16.4), `theme_color` (15);
- not honoured: `background_color`, `orientation`, `shortcuts`, `share_target`, `display_override`,
  `prefer_related_applications`, `description`.

**Which icon is used.**
- The compat data note says manifest icons are "only used when no `apple-touch-icon` is present and either purpose is
  any or not specified". WebKit's Safari 26 article says "If you define your icons in the manifest, they're used"
  (https://webkit.org/blog/17333/webkit-features-in-safari-26-0/). The two do not agree.
- Ship a 180 × 180 opaque `apple-touch-icon` and give the same artwork to manifest icons with `purpose: any`. Then
  either rule gives the right icon.
- Safari 26 also accepts SVG icons (Safari 26 release notes).

**Startup image.**
- `<link rel="apple-touch-startup-image">` still exists, and the default "is a screenshot of the web application the
  last time it was launched" (Apple archive document, 2016).
- The images must match each device's size exactly **[unconfirmed]**. Not worth it here: set the `html` background
  colour and keep the first paint fast.

**Edge swipe back.**
- In standalone mode, forums report that the system swipe from the left edge goes back in history
  (https://developer.apple.com/forums/thread/99579, https://meta.discourse.org/t/back-button-in-ios-pwa/93909/14)
  **[unconfirmed]**. The page cannot turn it on or off.
- Every screen must have its own Back button (Contract 4), and hash routes must form a sensible history.

**Input zoom, text size.**
- Safari zooms the page when an input with a font size under 16 px gets focus. Use `font-size: 16px` or more on the
  search field **[unconfirmed]**: widely reported, no Apple page.
- `-webkit-text-size-adjust` is supported, prefixed only (MDN compat data). Set `-webkit-text-size-adjust: 100%` so
  landscape does not enlarge text.
- Screen Wake Lock works in home-screen apps only from Safari 18.4 (https://bugs.webkit.org/show_bug.cgi?id=254545,
  FIXED; MDN compat data). Feature-test it before use.

**Gujarati and Devanagari** (fixed in Safari 27, so still present on iOS ≤ 26):
- "canvas `fillText` with `textAlign=center` misplacing complex-shaped text" (178682402). Centre by hand: use
  `textAlign='left'` and `x = (W - ctx.measureText(s).width) / 2`.
- "synthetic bold incorrectly added advance width to zero-advance glyphs" (179418570). Ship real bold faces, or use no
  bold, for Indic text.
- "composition events were dispatched in the wrong order during IME input, causing incorrect character rendering with
  Devanagari" (174330850). Search on the `input` event and read `value`, never on keydown or composition events.
- Source for all three: https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes
- Before drawing, `await document.fonts.load('48px "Face"', sample)` for every face and script. A canvas does not
  trigger the font download (FontFace API: Safari iOS 10+).

## 3. Service worker for a small static site, fully offline after one visit

**Design.**
- `install`:
  - open `cache-<hash of all file contents>`;
  - fetch every file with `new Request(url, {cache: 'reload'})` (`Request.cache` is supported from Safari iOS 10.3);
  - put each response; then `skipWaiting()` only if the page has agreed (below).
- `activate`: delete every other cache whose name starts with `cache-`; `clients.claim()`.
- `fetch`: answer navigations (`request.mode === 'navigate'`) with the cached `index.html`, and other GETs with
  `caches.match(request, {ignoreSearch: true})`, falling back to the network.
- Updates: the browser checks `sw.js` byte by byte on navigation. A new hash makes a new worker.
  - Either let it wait and show "Update ready – reload" (post `SKIP_WAITING` from the page, reload on
    `controllerchange`),
  - or call `skipWaiting()` at once. The site is static and old pages read only cached files, so that is safe if every
    file of one version comes from one cache.
- First visit: the page is not controlled until `clients.claim()` runs. Wait for `navigator.serviceWorker.ready` and
  show "Ready to use offline" only after `install` has finished. A user who closes the tab early has no offline copy.
  **[measured]**: with `clients.claim()` the first page was controlled in both engines.

**Safari pitfalls.**
- **Redirected responses must never answer a navigation.** The Fetch standard turns a response whose URL list has more
  than one entry into a network error when the request's redirect mode is not "follow", which is the case for
  navigations (https://fetch.spec.whatwg.org/#http-fetch). WebKit reports "Response served by service worker has
  redirections".
  - **[measured]**: a server answering `/index.html` with 308 → `/` (as Cloudflare does), a cached `index.html` served
    to a navigation failed in WebKit and in Chromium.
  - Fix: if `response.redirected`, store `new Response(await response.blob(), {status, statusText, headers})`; or
    precache `./` and serve it to every navigation. **[measured]**: both fixes worked offline in both engines.
- Range requests only matter for audio and video, and the site has none. Safari expects a 206 for media, and the
  Cache API stores 200 responses **[unconfirmed]**. Do not precache media.
- `ignoreSearch` works in WebKit **[measured]** (`/?x=1` served offline).
- In Playwright WebKit, `context.setOffline(true)` makes even worker-served navigations fail ("WebKit encountered an
  internal error") **[measured]**. Test offline by stopping the local server instead.
- Safari 26 fixed navigation-preload responses that kept a redirect flag (Safari 26 release notes). Do not enable
  navigation preload.

**Cloudflare Pages.**
- `_headers` (https://developers.cloudflare.com/pages/configuration/headers/):
  - a plain file named `_headers` in the output folder;
  - each rule is a URL pattern line followed by indented `Name: value` lines; `#` starts a comment; one `*` splat per
    pattern; `! Name` removes a header set by an earlier rule;
  - at most 100 rules and 2,000 characters per line; repeated headers are joined with commas.
- Default caching (https://developers.cloudflare.com/pages/configuration/serving-pages/):
  - `Cache-Control: public, max-age=0, must-revalidate` and an `ETag` on every asset; Brotli/gzip;
  - also added: `Access-Control-Allow-Origin: *`, `Referrer-Policy: strict-origin-when-cross-origin` and
    `X-Content-Type-Options: nosniff`.
  - Give `sw.js` `Cache-Control: no-cache` explicitly.
- HTML redirects: `/about/index.html` → `/about/` and `/contact.html` → `/contact` (same page).
  **[measured]** on astro.pages.dev: `/index.html` and `/index` both answer **308** with `Location: /`.
- Not-found: with no top-level `404.html`, any unknown path returns the root `index.html` with status 200 (same page;
  **[measured]**). A typo in the precache list therefore caches HTML under a `.js` or `.woff2` name without any error.
  - Ship a `404.html`, or check `response.ok` and `Content-Type` for each file during install.
- Limits (https://developers.cloudflare.com/pages/platform/limits/): 20,000 files on the free plan, 25 MiB per file,
  500 builds a month, 100 custom domains.
- The site is served at `https://<project>.pages.dev`. Preview deployments get `X-Robots-Tag: noindex` (serving-pages
  page).
- Cloudflare now steers new projects to Workers static assets, but Pages keeps working
  (https://developers.cloudflare.com/workers/static-assets/migrate-from-pages/).

## 4. Android and desktop

- Chrome's install criteria (https://web.dev/articles/install-criteria):
  - not already installed; HTTPS;
  - one click or tap on the page, and 30 s spent viewing it, at any time;
  - a manifest with `name` or `short_name`, 192 px and 512 px icons, `start_url`, and `display` set to `fullscreen`,
    `standalone`, `minimal-ui` or `window-controls-overlay`;
  - `prefer_related_applications` absent or false.
- Installing from the menu has not needed a fetch handler since Chrome 108 (Android) and 112 (desktop). The automatic
  prompt still needs one (https://developer.chrome.com/blog/update-install-criteria). Our worker has one.
- `beforeinstallprompt`: Chrome Android 44+, never in Safari (MDN compat data). Call `preventDefault()`, keep the event,
  and call `prompt()` from the Install button's tap. Hide the button after `appinstalled`.
- Chrome 158 also has `navigator.install` (MDN compat data). Not needed.

## 5. The native iOS app: distribution facts for ios/README.md and the owner

**Paying.**
- The Apple Developer Program costs "99 USD … in local currency where available"; the price is shown during enrolment.
  "Enrollment in India is only available through the Apple Developer app"
  (https://developer.apple.com/support/enrollment/).
- An individual is listed as seller under their legal name. The amounts in £ and ₹ are **[unconfirmed]**: £79 was the
  UK price after 2015 (MacRumors), and Indian users report ₹8,700 a year
  (https://developer.apple.com/forums/thread/832616).
- To distribute in the EU, an account must declare trader status under the DSA
  (https://developer.apple.com/news/upcoming-requirements/). Leaving the EU out of the countries avoids that.

**Free Apple Account** (https://developer.apple.com/support/compare-memberships):
- Xcode signs with a "personal team" for running on one's own devices.
- Limits: 10 App IDs and 3 devices, both expiring after 7 days, and 3 apps per device.
- The provisioning profile expires 7 days after issue, and then the app must be rebuilt and reinstalled from Xcode,
  which needs a Mac. There is no TestFlight and no App Store.

**TestFlight** (https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview,
https://developer.apple.com/testflight/):
- Internal testers: up to 100 App Store Connect users. External testers: up to 10,000, invited by email or a public
  link.
- Testers install the free TestFlight app. Each build can be tested for 90 days, on up to 30 devices per tester.
- The first build sent to external testers goes through App Review; later builds may not need a full review.

**App Review rules that matter** (https://developer.apple.com/app-store/review/guidelines/):
- **4.2 Minimum Functionality.** "elevate it beyond a repackaged website"; "Apps that are simply a book … should be
  submitted to the Apple Books Store." This is the main risk.
  - Name the app-like features in the review notes: search in three scripts, the Roman reading guide, favourites,
    themes, keep-screen-on, share cards, fully offline.
  - 4.2.2 forbids "web clippings". 4.2.3 asks apps to work without downloads, and ours does.
- **5.2.1 Intellectual Property.** "Apps should be submitted by the person or legal entity that owns or has licensed the
  intellectual property". The owner needs written permission from the book's publisher or copyright holder, and the
  submitting account must be his or the licensee's.
- **1.1.5** forbids "inaccurate or misleading quotations of religious texts". Say in the notes that the text is a
  verified transcription of the printed book.
- **2.5.2:** no downloaded code; the bundled web files are fine. **2.5.6:** web content must use WebKit.
- **5.1.1:** "All apps must include a link to their privacy policy" in App Store Connect and inside the app, even an app
  that collects nothing. A one-page policy on the site is enough.
- Answer "Data Not Collected" in App Privacy **[unconfirmed]** wording.
- What gets such apps accepted or rejected in practice is known only from forum anecdote **[unconfirmed]**.

**Build requirements** (https://developer.apple.com/news/upcoming-requirements/):
- Since 2026-04-28, uploads must be built with Xcode 26 or later against the iOS 26 SDK.
- Since 2026-09-09, apps must target iOS 13 or later.
- An Xcode 27 requirement in spring 2027 is likely but not announced
  (https://developer.apple.com/forums/thread/839939) **[unconfirmed]**.

**Privacy manifest** (https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api):
- Since 2024-05-01, App Store Connect refuses apps that use a "required reason API" without a reason in
  `PrivacyInfo.xcprivacy`.
- `UserDefaults` is one of them. Declare `NSPrivacyAccessedAPICategoryUserDefaults` with reason `CA92.1` (the app
  reads its own defaults). The code `CA92.1` is quoted from Apple's list in https://developer.apple.com/forums/thread/735286;
  the Apple page did not render here **[unconfirmed]**.
- Add `NSPrivacyTracking` false and empty `NSPrivacyCollectedDataTypes`.
- `PHPhotoLibrary` add-only saving needs `NSPhotoLibraryAddUsageDescription` in Info.plist
  (https://developer.apple.com/documentation/bundleresources/information-property-list/nsphotolibraryaddusagedescription).

**Export compliance**
(https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations):
- Set `ITSAppUsesNonExemptEncryption` to `NO` (the app uses no encryption, or only exempt encryption). App Store Connect
  then stops asking at each upload.

**Screenshots**
(https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications):
- 1 to 10 per size, JPEG or PNG, no alpha.
- iPhone 6.9″: 1320 × 2868 (or 1290 × 2796, 1260 × 2736). If those are missing, 6.5″ (1284 × 2778 or 1242 × 2688) is
  required.
- iPad 13″ (2064 × 2752 or 2048 × 2732) is required only if the app runs on iPad. An iPhone-only app avoids it.

**WKWebView facts for the host:**
- `setURLSchemeHandler` raises an exception for a scheme WebKit already handles, such as `https`; check
  `WKWebView.handlesURLScheme(_:)`. Apple's tip: put the app's name in the scheme
  (https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/seturlschemehandler(_:forurlscheme:)).
- `allowsBackForwardNavigationGestures` defaults to false
  (https://developer.apple.com/documentation/webkit/wkwebview/allowsbackforwardnavigationgestures). Keep it false; the
  host's own edge swipe calls `onAndroidBack()`.
- `isInspectable` defaults to false (https://developer.apple.com/documentation/webkit/wkwebview/isinspectable). Set it
  in Debug builds for Safari's Web Inspector.
- On iPad, `UIActivityViewController` "must" be shown in a popover
  (https://developer.apple.com/documentation/uikit/uiactivityviewcontroller).
- localStorage is kept under the custom scheme's origin. Changing the scheme or host after release loses favourites
  **[unconfirmed]**. Add a UI test that relaunches the app and checks a favourite.

**Sideloading.**
- AltStore Classic is "Available Worldwide" but needs AltServer on a Mac or Windows PC, a free Apple Account, a refresh
  every 7 days, at most 3 sideloaded apps and 10 App IDs. AltStore PAL is "EU, Japan, and Brazil Only"
  (https://faq.altstore.io/).
- SideStore and Sideloadly use the same free-account signing, so the same 7-day and 3-app limits apply
  **[unconfirmed]**.
- The UK regulator (CMA) has designated Apple but chose not to prioritise alternative app stores. Its 2026 work is on
  app review and steering (https://www.gov.uk/cma-cases/apples-mobile-platform). Nothing opens sideloading in the UK or
  India as of this writing **[unconfirmed]** for after August 2026.
- Not a realistic route for the owner's readers. TestFlight (paid account) or the App Store are.

## Pitfalls the builders must not miss

1. Choose the Safari instruction by `Version/NN` (27+: Page Menu → Share; 26: More (•••) → Share; ≤18: Share button), never by `iPhone OS NN`, and always add "or tap Share if you see it".
2. Treat the home-screen app as a new browser: its first launch must be online, and favourites made in Safari do not carry over. Say so in the install instruction.
3. Never store a redirected response for a navigation. Cloudflare sends 308 for `/index.html`: precache `./` or rebuild the response.
4. With no `404.html`, Cloudflare answers missing files with `index.html` and status 200. Check `Content-Type` of every precached file, or ship `404.html`.
5. Show "Ready offline" only after the worker's `install` has finished, and use `clients.claim()`.
6. Make the share PNG before the tap. On the tap call `navigator.share` at once: the activation lasts about 5 s and a failed share cannot be retried without a new tap.
7. In standalone mode offer no `download` link (open WebKit bug 290847); use the share sheet.
8. Detect standalone with `navigator.standalone || display-mode: standalone || display-mode: fullscreen`, because iOS reports `fullscreen`.
9. Detect iPad as `Macintosh` plus `maxTouchPoints > 1`. Unit-test detection on fixed UA strings: Playwright's iPhone preset UA is not a real one.
10. On iOS ≤ 26, do not use `textAlign='center'` or synthetic bold for Gujarati and Devanagari canvas text; centre with `measureText`.
11. Search on the `input` event only (Devanagari IME events arrive out of order before Safari 27). Give the search field a font size of at least 16 px.
12. Test offline in Playwright WebKit by stopping the server, not with `setOffline(true)`.
13. Send `sw.js` with `Cache-Control: no-cache`, and keep every `_headers` line under 2,000 characters and the file under 100 rules.
14. In the iOS app, ship `PrivacyInfo.xcprivacy` with the UserDefaults reason, `ITSAppUsesNonExemptEncryption` = NO, `NSPhotoLibraryAddUsageDescription`, and a privacy-policy link in the app.
15. Before App Review, get written permission from the book's copyright holder, and write review notes listing the app-only features (guidelines 4.2 and 5.2.1).
