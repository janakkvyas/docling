# iPhone and iPad app — શ્રી વલ્લભ યશોગાન માધુરી

This folder is the iPhone and iPad app. It is a small native shell around the reader in `../web/`, the same pages
the Android app shows. The shell adds what a web page cannot do by itself: the iPhone share sheet for text and
pictures, saving a picture card to Photos, the clipboard, keep-screen-on, a swipe from the left edge to go back,
and a status bar that suits the page. The app uses no network at all.

| | |
|---|---|
| Name under the icon | **Yashogan** (યશોગાન on a phone set to Gujarati, यशोगान on one set to Hindi) |
| Bundle id | `in.pushti.yashoganmadhuri` |
| Version | 1.2.0 (build 2), the same version as the Android app; the reader in it is the redesigned one (bottom bar, pada number box, Settings page, poets) |
| Runs on | iPhone and iPad, iOS 15.0 or newer. iPhones do not turn upside down; iPads turn every way |
| Made with | Swift and UIKit, one `WKWebView`; no third-party code |
| Permissions | only "add to Photos", asked the first time a picture is saved |

## Three ways to put the book on an iPhone

Apple's facts below come from `../research/IOS_RESEARCH.md` section 5 (checked 2026-12-07). Apple changes
prices and rules; check its pages before paying.

### 1. The web app: no Apple account, no Mac

The reader is also a web site that can be added to the Home Screen from Safari and then works offline, with its
own icon and no browser bar. This needs no Apple account, no Mac and no review by Apple, and anyone can use it
from a link. It is described in `../web/README.md`, section "The web site". Its limits on an iPhone: the first
visit must be online; favourites made in Safari do not carry over to the Home Screen icon; the share card goes
to Photos through the share sheet's *Save Image*.

To add it in Safari 26 on an iPhone: open the site, tap **More** (•••) in the toolbar, then **Share**; in the share
sheet tap **View More** (or swipe the list up), then **Add to Home Screen**, leave *Open as Web App* on and tap
**Add**. The icon goes to the first free place, which is often a later Home Screen page, not the first: swipe left to
find it.

For most readers this is the simplest route. The native app below is only needed for the App Store.

### 2. Your own iPhone, with a Mac and a free Apple Account

What you need: a Mac with Xcode 26 or later (free from the Mac App Store), your Apple Account, the iPhone and a
cable.

1. Open Xcode, then Xcode › Settings › Accounts, and sign in with your Apple Account.
2. Copy this repository to the Mac and open `yashogan_madhuri/ios/YashoganMadhuri.xcodeproj`.
3. Click the project, the *YashoganMadhuri* target, then *Signing & Capabilities*. Tick *Automatically manage
   signing* and choose "Your Name (Personal Team)". If Xcode says the bundle id is taken, change it to something
   of your own, such as `in.pushti.yashoganmadhuri.yourname`.
4. Connect the iPhone, unlock it and tap *Trust*. When Xcode asks, turn on Settings › Privacy & Security ›
   *Developer Mode* on the iPhone; it restarts.
5. Choose the iPhone at the top of the Xcode window and press ▶ (Run). If the iPhone refuses to open the app, trust
   your account in Settings › General › VPN & Device Management.

Limits of a free account: the app stops opening **7 days** after it was installed, and must then be installed
again from Xcode on the Mac. At most 3 devices and 3 such apps per device, and 10 App IDs in 7 days. There is no
TestFlight and no App Store. This route is for trying the app on your own phone, not for giving it to others.

Xcode writes your team into the project file. Do not commit that change.

### 3. TestFlight and the App Store, with a paid Apple Developer account

**Have these ready first:**

- **Written permission from the book's publisher or copyright holder** to publish this text as an app. Apple's rule
  5.2.1 requires that an app is submitted by the owner of its content or by someone licensed by the owner. Do not
  publish the app, in TestFlight for outside testers or in the App Store, without it.
- **Membership of the Apple Developer Program**: 99 US dollars a year, in local currency where available (the price
  is shown when you enrol; about £79 or ₹8,700 is reported, not confirmed). In India you can enrol only through the
  Apple Developer app. As an individual, your legal name is shown as the seller.
- **A Mac with Xcode 26 or later.** Since 28 April 2026 Apple accepts only apps built with Xcode 26 and the iOS 26
  SDK.
- **A privacy policy page** on the web, and the same statement inside the app (rule 5.1.1). The site builds one,
  `privacy.html` (English, Gujarati and Hindi). Give **https://yashogan-madhuri.pages.dev/privacy** in App Store
  Connect: it opens that page (checked on 7 December 2026; https://yashogan-madhuri.pages.dev/privacy.html opens
  the same page, but the address with a slash at the end, `/privacy/`, does not). Inside the app the About page has its own
  *Privacy* section (the app collects nothing); it does not link to the web page.
- **Screenshots**: iPhone 6.9″ (1320 × 2868 pixels) and, because the app runs on iPad, iPad 13″ (2064 × 2752).
  1 to 10 of each, PNG or JPEG.
- A short description, a support web page or e-mail, an age rating, and the countries. Selling in the EU needs a
  "trader" declaration under the EU Digital Services Act; leaving the EU out avoids it.

**Steps:**

1. Enrol in the Apple Developer Program and wait for the confirmation e-mail.
2. In App Store Connect (appstoreconnect.apple.com) choose *Apps* › *+* › *New App*, with the bundle id
   `in.pushti.yashoganmadhuri`.
3. In Xcode choose your paid team under *Signing & Capabilities*, choose *Any iOS Device* at the top, then
   *Product* › *Archive*. In the window that opens choose *Distribute App* › *App Store Connect* › *Upload*.
4. **TestFlight.** In App Store Connect open *TestFlight*. Up to 100 people of your own team can test at once; up
   to 10,000 outside testers can be invited by e-mail or a public link, but the first build for outside testers is
   reviewed by Apple. Testers install the free TestFlight app. A build can be tested for 90 days.
5. **App Store.** Fill in the app page: description, screenshots, privacy policy link, the age rating, and under
   *App Privacy* answer that no data is collected. The export question is already answered in the app (it uses no
   encryption). In the review notes write that the text is a verified transcription of the printed book, that
   you hold the publisher's permission (attach it), and the features beyond a book: search in Gujarati, Hindi and
   English letters, the reading guide for English letters, favourites, themes, text size, keep-screen-on, picture
   cards to share and save, fully offline. Then *Submit for Review*.

**The main risk of rejection** is Apple's rule 4.2 (minimum functionality): an app must be more than a repackaged
web site, and "apps that are simply a book" belong in Apple Books. Honestly: this app is the web reader in a native
frame. What it adds natively is the share sheet with the picture as a file, saving to Photos, keep-screen-on, the
back swipe and working fully offline from the first launch. The reading features themselves (search across three
scripts, favourites, themes, the share cards) are the web page's. Whether that is enough is Apple's judgement;
nobody can promise it beforehand. If it is refused, route 1 still works for everyone.

Never change the bundle id or the page address `yashogan://localhost` in a later version: the readers' favourites
are stored under that address.

## What is in this folder

```text
YashoganMadhuri.xcodeproj   the Xcode project (Xcode 26 or later), with a shared scheme
YashoganMadhuri/            the app: Swift sources, Info.plist, icon and colours, privacy manifest, translations
YashoganMadhuriTests/       unit tests
YashoganMadhuriUITests/     UI tests that drive the real app in a simulator
scripts/copy-web.sh         build step that copies ../web into the app
ci/                         helpers for the GitHub build
```

`web/` is the only copy of the reader. Every build copies it into the app as the folder `www`, without `test/`,
Markdown files, `build.js`, dot files, symbolic links and the files only the web site uses (`sw.js`,
`manifest.webmanifest`, `_headers`). A new kind of file in `web/` is copied too; a unit test then fails until its
type is added to `SiteFiles.mimeTypes`. **Rebuild the app after every change to `web/`.**

## How it is built and tested

There is no Mac here: the app is built and tested on GitHub's Macs by `.github/workflows/yashogan-ios.yml` (at the
top of the repository). It runs when `ios/`, `web/` (the app bundles it) or the workflow changes, or by hand from
*Actions* › *yashogan-ios* › *Run workflow*. One run takes 10 to 20 minutes, plus any wait for a free Mac. When
GitHub has no Mac free for 15 minutes it cancels the run ("The job was not acquired by Runner of type hosted"); start
it again by hand, where another runner label (such as `macos-15-intel`, not tried yet) and simulator runtime can also be chosen. A run:

1. builds the app and the tests for the simulator, without signing, and lists what went into the app;
2. runs the unit tests and the UI tests on an iPhone 17 simulator with iOS 26.5;
3. runs one UI test again with Photos access refused (`simctl privacy revoke`);
4. runs the iPad UI tests on an iPad (A16) simulator;
5. builds an unsigned Release archive for a real iPhone, to prove the device build compiles.

Downloads of each run (*Artifacts*): **ios-screenshots** (every UI test's screenshots), **ios-test-results** (test
summaries and full logs), **ios-device-archive** (the unsigned archive; it cannot be installed as it is). From a
computer without Xcode, `python3 ../tools/ci.py wait | log | artifacts | runs` (from this folder) follows the runs;
add `--workflow yashogan-safari` for the Safari workflow below.

**Unit tests** check: addresses to files (`..`, encoded dots and slashes, backslashes, NUL, double slashes, other
hosts, ports and schemes, symbolic links out of the folder are all refused); the copy of `web/` in the app; every
bridge method with missing, wrong and over-long arguments, the injected script run in JavaScriptCore, and results
with awkward text; pictures in every accepted form and refusals of anything that is not PNG, JPEG or WebP; safe
file names; that the network block list compiles; where the iPad popover points, also when the tapped button has
gone and after the screen turns; that reloads stop after the page's process has ended three times in 30 seconds;
the message for refused Photos access; the icon in the text share sheet's header; and that the colours around
the page match `css/app.css`.

**UI tests** start the real app with its data cleared. A fresh start must show the reader's welcome sheet with its
four choices; one tap on a choice must close it and switch the page to that rendering (most tests choose
ગુજરાતી). Every step leaves a screenshot. They follow the redesigned reader (December 2026): Search, Favourites and
Settings are tabs of the bottom bar, Home is recognised by its "Go to pada number" box, Settings is a page (left
with the edge swipe), and the pada's buttons *Favourite*, *Share* and *Text size* sit under its title.

| Test | What it shows |
|---|---|
| home | the book's title; no button under the status bar (its real extent, Dynamic Island included) |
| search | `bhor bhayo` typed in Roman letters (from the Search tab) finds pada 1, which opens |
| share as text | the iPhone share sheet appears; closing it shows no error |
| share picture | the share sheet offers *Save Image* for the card |
| save picture | the Photos alert is answered *Allow*; the page says "saved" |
| Photos refused | with access refused, the page's own sentence "Photos access is off. Turn it on in Settings › Yashogan › Photos …" (in the reader's language) stays on screen, does not cover the card's buttons, and sharing still works |
| copy | the page says "copied" and the pasteboard holds text |
| edge swipe | from pada 2 (reached with *next*) a swipe from the left edge goes back to the results, not to pada 1; then home; on the home screen it does nothing |
| rotation | landscape and back: the pada stays, the top bar's Back and the bottom bar can be tapped, the page fills the screen |
| favourite | *Favourite* says "added"; after the app is closed and opened again (no welcome sheet the second time) the Favourites tab lists pada 1, which opens still marked |
| number box | `42` and *Open* on Home open pada 42; `9999` keeps Home with the page's message that the book has no such pada |
| bottom bar | the four tabs, each with its word, at the foot of the screen and at least 48 points tall; Favourites (empty), Settings and Search each open their screen; Search finds pada 1 |
| poets | the Poets row on Home lists રસિકદાસ; the poet in pada 1's heading line opens that poet's page with padas 1 and 2 |
| dark / light | started in dark and light appearance: the page's paper colour at the left edge, the bottom bar's colour down to the bottom edge, the dark strip under the status bar |
| English reader | the welcome sheet with English highlighted (the simulator is in English); one tap on English; the title *Śrī Vallabha Yaśogāna Mādhurī*; pada 1 in IAST; the reading guide from its card on the home screen; Hinglish in the settings gives *Shri Vallabh Yashogaan Maadhuri* |
| walk-through | on the iPhone upright and the iPad in landscape: the pada's three buttons and its Text size sheet; the Settings page; pada 1 in हिन्दी, Hinglish and English (IAST); sepia and night on the pada; the guide; About; Sections; Ragas; Poets; First lines; Favourites with one pada; a search that finds nothing |
| iPad | the share sheet is a popover: for text it hangs from the pada's Share button (under its title), for the picture from the card's Share button, and it stays by that button when the iPad turns |

### The web site in the simulator's Safari

`.github/workflows/yashogan-safari.yml` drives the real Safari of an iPhone 17 simulator on the published site,
https://yashogan-madhuri.pages.dev, with XCUITest (`YashoganMadhuriUITests/SafariUITests.swift`, through
`ci/safari.sh`). It runs when those files change, or by hand. Each step is one test in its own `xcodebuild` call,
so a failed step still leaves the others' screenshots; a step that cannot find an element attaches the element
tree. The steps: (a) the first visit's welcome sheet, English, the title in the bundled serif font, Gujarati in
Noto Serif Gujarati; (b) search in Roman letters, pada 1, the guide; About's offline state; (c) share as text and
the picture card through Safari's share sheet; (d) the page's own install steps, then Safari's menu, share sheet (with
*View More* when *Add to Home Screen* is not in view) and *Add to Home Screen* dialog; (e) adding the icon, opening it, the welcome sheet again (its own storage) and
About's offline state there; (f) dark appearance. Downloads: **safari-screenshots** (screenshots, element trees
and notes), **safari-test-results**. The steps work with the site before and after the redesign of December 2026
(a search button and a settings sheet before; the bottom bar, the number box and the Settings page after), so they
can run while the published site is still the earlier one.

## What was verified, and what was not

**Version 1.2.0** (this version): the UI tests, the iPad popover's anchor (the pada's Share button, now under its
title) and the page colours in `PageTheme.swift` were changed for the redesigned reader on 2026-12-07 without a Mac;
the runs below are of 1.0.0 with the reader before the redesign. Look at the newest yashogan-ios run before relying
on 1.2.0.

**The app** (yashogan-ios): run 47811561053 (2026-12-07, commit 89fa0a0, Xcode 26.6, iOS 26.5 simulators, the
web app as of that commit) passed, as did run 47790977529 before it:
35 unit tests; on the iPhone 17, 13 UI tests (the iPad test skips itself there), then the Photos-refused test on its
own; on the iPad (A16), the popover test and the walk-through in landscape; the unsigned device archive built. Its
screenshots show the welcome sheet and its one tap; English (IAST) chosen in it, pada 1 and the guide in IAST, and
Hinglish giving *Shri Vallabh Yashogaan Maadhuri*; the walk-through's screens, sepia and night; the page's
Gujarati sentence for refused Photos access above the card's buttons; on the iPad the text popover hanging from
the top bar's Share button with the reader's icon in its header, and the picture popover still by the card's Share
button after the iPad turned.

**The web site in Safari** (yashogan-safari): run 47804325553 (commit ef3716d, iPhone 17, iOS 26.5, the site as
published at 10:55 UTC) passed all nine steps. What Safari 26 really shows, from its screenshots and element trees:
the toolbar at the bottom has Back, the page menu, the address, Reload and **More** (•••); there is no Share
button in the bar. More opens a menu with **Share**, Add to Bookmarks, Add Bookmark to…, New Tab and New Private
Tab. The share sheet shows apps, then Copy, Add to Bookmarks, Add to Reading List and *View More*; swiping up
lists Add Bookmark to…, Add to Favorites, Find on Page, **Add to Home Screen**, Markup and Print. The dialog has
Cancel (×), *Add*, the name Safari offers, **યશોગાન માધુરી** (the site's own short name), the address, and *Open as
Web App*, switched on. The page's own three install steps say exactly this. The icon was put on a later Home
Screen page, not the first: the test had to swipe left once to reach it. Opened, it runs as a web app (host `com.apple.webapp`) with no address bar, shows the welcome sheet
again (its own storage), and About says "The book is saved on this device and works without the internet." In
Safari itself About says the same; *As text* opens the iOS share sheet; the picture card offers *Save Image* and
the file "yashogan-pada-1, PNG Image · 1.8 MB"; dark appearance gives the night colours.

Two things Safari's element tree does not show, so the tests rely on screenshots there: the page's tables (the
guide) and the texts of the page's install sheet. The first tap after Safari is brought forward is often lost
(on its first launch it closes Safari's tip about bookmarks and tabs), so each step first taps a title.

Everything was checked only in simulators on GitHub's Macs. **Nothing has run on a real iPhone or iPad.** Not
seen on a device: the real Photos flow, sharing into WhatsApp (not in the simulator) and whether WhatsApp keeps the
caption with the picture, Mail and Messages with real accounts, the feel of the edge swipe, keep-screen-on, the icon
on a real home screen, and iOS versions older than 26.5 (the app is built for iOS 15 and later). The checklist at
the end is for that.

## How it works (for a developer)

- **Address.** The reader is served at `yashogan://localhost/index.html` by the app's own handler for the private
  scheme `yashogan` (`Site.swift`, `SiteSchemeHandler.swift`), with the right types, UTF-8 for text,
  `Cache-Control: no-cache` and `nosniff`; anything else is a 404. WebKit keeps favourites and settings per origin,
  so the scheme and host must never change.
- **Nothing else loads.** Navigation is allowed only within that origin; other links, `window.open`, `target=_blank`
  and every other scheme are refused, link previews are off. A content rule list also blocks http(s), ws(s), ftp(s)
  and file loads, behind the page's Content-Security-Policy.
- **Bridge.** At document start, main frame only, the app defines a frozen `window.AndroidBridge` with the eight
  methods of DESIGN.md contract 3 (the name is historical); `appVersion()` answers at once. Messages are accepted
  only from the main frame of `yashogan://localhost`; text is limited to 100,000 characters and a picture to 40
  million characters of base64, which must decode to a PNG, JPEG or WebP. Results go to
  `window.onAndroidResult(action, ok, message)` as JSON-quoted strings: `"share sheet opened"`, `"copied"`,
  `"saved"`, or the reason; refused Photos access is `"photos-denied|<the app's name as Settings lists it>"`, which
  the page shows as its own translated sentence. A cancelled share sends nothing.
- **Pictures.** Shared as a PNG file named as the page asks (`yashogan-pada-12.png`) in the app's private temporary
  folder, one folder per share, deleted when the sheet closes and at every start. The caption goes only to apps
  that send messages (and as Mail's subject), not to Save Image, Copy, Print, AirDrop or Files. Saving uses
  add-only Photos access; the request text is in English, Gujarati and Hindi.
- **iPad.** The share sheet is a popover by the button that opened it, when that button is still on screen (the
  picture card's Share). *As text* and *Copy* are buttons of the page's own share sheet, which closes before the
  share starts: the popover then hangs from the pada's Share button under its title (`.tools [data-act="share"]`). After a rotation or a window resize it is
  pointed at that button again (`PopoverAnchor` until the page has been laid out). One window only.
- **Look.** The web view fills the screen; the page keeps clear of the notch, the Dynamic Island and the home
  indicator itself. The status bar text is light, because the page paints a dark strip under the status bar in all three themes
  (the top bar below it is light since the redesign). The
  launch screen is the maroon of the page's splash (dark in dark mode). Behind the page is the theme's paper
  colour, and the page does not rubber-band (the page asks for this; iOS 15 needs the app to do it).
- **Life cycle.** Keep-screen-on is dropped in the background and restored on return. If iOS ends the page's
  process, the page is reloaded, also when that happened in the background (checked on return, unless a reload is
  already under way). If the process ends three times within 30 seconds (`ReloadGuard`), the app stops reloading
  and shows a plain screen, "The page stopped. Tap here to open it again." (in English, Gujarati or Hindi).
- **Privacy.** `PrivacyInfo.xcprivacy` declares no tracking, no collected data and no required-reason APIs: the
  app's own code uses none (no `UserDefaults`, no file dates). If code that uses one is added, declare it there.
  `ITSAppUsesNonExemptEncryption` is false.
- **Icon.** `Assets.xcassets/AppIcon.appiconset/AppIcon.png` is a copy of `web/icons/app-icon-1024.png` (1024 ×
  1024, no transparency). After `tools/make_app_icons.py`, copy the new file over it.
- **Debug only.** `YM_UITEST_RESET` and `YM_UITEST_APPEARANCE` (used by the UI tests) and the Web Inspector exist
  only in Debug builds.

## First run on a real iPhone: checklist

About fifteen minutes. Work in order. When something is not as described, **take a screenshot** (side button and
volume up together) and note the step number.

**First write down** (Settings › General › About): the iPhone model and the *iOS Version*.

| # | Do this | It is right when | Note if wrong |
|---|---|---|---|
| 1 | Look at the home screen. | The app is called **Yashogan** (or યશોગાન / यशोगान), not cut off. The icon is the gold lotus on maroon. | Screenshot. |
| 2 | Turn on **Aeroplane mode**. Tap the icon. | A maroon screen, then the book within about 2 seconds. No white flash. Letters look right (no boxes, vowel signs in place). On the first launch a sheet asks how to read: choose a script. | Screenshot. Leave Aeroplane mode on until step 11. |
| 3 | Look at the top and bottom edges. | The clock and battery are white on the maroon bar; nothing is hidden under the camera cut-out or the bar at the bottom. | Screenshot. |
| 4 | Open *About this edition* (at the foot of Home, or *Settings* › *About this edition*). | It says *Version 1.2.0*. | The version shown. |
| 5 | Tap **Settings** in the bar at the foot of the screen: *Colours* **Sepia**, then **Night**, then **Light**. Pull the page down hard. | The screen follows each colour; the clock stays readable; no white or cream shows above the top bar. | Screenshot. |
| 6 | Tap **Search** in the bar at the foot of the screen and type `vallabh`. Then go *Home*, type `42` in *Go to pada number* and tap *Open*. | The keyboard comes up with the first tap; results appear as you type; the page does not zoom; the keyboard does not hide the results. The number box shows the number pad and opens pada 42. | Screenshot. |
| 7 | Open a pada. Turn the iPhone sideways and back (rotation lock off). | The page turns, stays on the same lines, nothing under the camera cut-out. | What happened. |
| 8 | In the pada: *Share* › **As text** › **WhatsApp** (a chat with yourself), send. | The whole pada with its heading and the book's name; letters correct. | Screenshot. |
| 9 | *Share* › **As image**, wait for the card, *Share* › **WhatsApp**, send. Again with **Messages** or **Mail**, and once with **Save Image**. | A sharp picture; in Messages and Mail the pada heading comes with it. *Save Image* puts only the picture in Photos. Say whether WhatsApp kept the heading. | Screenshot; name the app. |
| 10 | *Share* › **As image** › *Save*. Tap *Allow* when asked. Open Photos. Then Settings › Yashogan › Photos › *None*, and *Save* again. | First: "saved", and the card is the newest picture. Second: "Photos access is off. Turn it on in Settings › Yashogan › Photos, then save again." (in the reader's language); no crash. Set Photos back to *Add Photos Only*. | Screenshot of any message. |
| 11 | *Share* › **Copy**, paste in Notes. Turn **Aeroplane mode off**. | The whole pada is pasted. | Screenshot. |
| 12 | Open a pada from *Sections*, tap *Text size* under its title, then swipe from the very left edge to the right, one swipe at a time. | The text size panel closes, then the list, then *Sections*, then home. A swipe never jumps to the previous pada. On the home page a swipe does nothing. | Which swipe went wrong. |
| 13 | Mark two favourites (*Favourite* under the pada's title), change the script in *Settings* and make the text larger. Close the app fully (swipe it up in the app switcher), open it again. | Favourites, script and size are kept. | What was forgotten. |
| 14 | In *Settings* turn on **Keep screen on**, open a pada and wait longer than Auto-Lock. Then go back to the list and wait again. | The screen stays on in the pada and locks as usual in the list. | |
| 15 | Switch the iPhone between **Dark** and **Light** (Control Centre) with the app open. | The app follows (unless a theme was chosen in the app). | |
| 16 | Settings › Display & Brightness › Text Size: largest. Back to the app. | The app's text does not overlap; it follows the app's own *Text size*. Set it back. | Screenshot. |
| 17 | Use the camera and two big apps (a game, the browser with many tabs) for a minute, then come back. | The app shows the page you were reading, or reloads it; never a blank white screen. | |

iPad (optional): full screen in both orientations, in Split View and Stage Manager; the share sheet opens as a small
window by the button you tapped, and stays by it when you turn the iPad.

**Report** (copy, fill in, send):

```
iPhone: <model>      iOS version: <number>      App version (step 4): <…>
Install route: Xcode (free account) / TestFlight / App Store
Steps that failed: <step number — what happened instead — screenshot attached>
Steps skipped: <step number — why>
```
