# iPhone and iPad app — શ્રી વલ્લભ યશોગાન માધુરી

This folder is the iPhone and iPad app. It is a small native shell around the reader in `../web/`, the same
pages that the Android app shows. The shell shows the reader full screen and adds what a web page cannot do on
its own: the iPhone share sheet for text and pictures, saving a picture to Photos, the clipboard, a swipe from the
left edge to go back, and a status bar that suits the page. The app uses no network at all.

| | |
|---|---|
| Name under the icon | **Yashogan** (Gujarati: યશોગાન, Hindi: यशोगान, following the phone's language) |
| Bundle id | `in.pushti.yashoganmadhuri` |
| Version | 1.0.0 (build 1) |
| Runs on | iPhone and iPad, iOS 15.0 or newer, every orientation (iPhones with Face ID do not turn upside down) |
| Made with | Swift and UIKit, one `WKWebView`; no third-party code, no packages |
| Permissions | only "add to Photos", asked the first time a picture is saved |

## What is in this folder

```text
YashoganMadhuri.xcodeproj   the Xcode project (written by hand; Xcode 26 opens it)
YashoganMadhuri/            the app: Swift sources, Info.plist, icon and colours, privacy manifest, translations
YashoganMadhuriTests/       unit tests
YashoganMadhuriUITests/     UI tests that drive the real app in a simulator
scripts/copy-web.sh         build step that copies ../web into the app
ci/                         helpers for the GitHub build
```

`web/` is the only copy of the reader. Every build copies it into the app as a folder `www`, keeping its folder
structure, and leaves out `test/`, Markdown files, `build.js`, dot files, and the files only the web site uses
(`sw.js`, `manifest.webmanifest`, `_headers`). Symbolic links are not copied. Nothing of `web/` is stored under
`ios/`. **Rebuild the app after every change to `web/`.**

## How it is built and tested

There is no Mac here, so the app is built and tested on GitHub's macOS computers. The workflow is
`.github/workflows/yashogan-ios.yml` at the top of the repository. It runs by itself whenever something in `ios/`
or the workflow changes, and it can be started by hand from the repository's *Actions* tab ("yashogan-ios",
*Run workflow*). One run takes about 45 minutes and does this:

1. builds the app and the tests for the iPhone simulator, without any signing;
2. lists what went into the app (Info.plist, translations, the `www` files);
3. runs the unit tests and the UI tests in an iPhone 17 simulator with iOS 26.5;
4. runs the iPad UI test in an iPad simulator with iOS 26.5;
5. builds an unsigned Release archive for a real iPhone, to prove that the device build compiles.

Each run keeps three downloads (*Actions* › the run › *Artifacts*):

- **ios-screenshots**: every screenshot the UI tests took, named after the test and the step;
- **ios-test-results**: the test summaries and the full build logs;
- **ios-device-archive**: `YashoganMadhuri-unsigned.xcarchive.zip`. It is not signed, so it cannot be installed as
  it is; it only shows that the code compiles for a real device.

From a computer without Xcode, `python3 tools/ci.py wait`, `log`, `artifacts` and `runs` follow the runs (see
`tools/ci.py`).

### The tests

Unit tests (`YashoganMadhuriTests/`) check the parts that could be wrong without anyone noticing:

- how addresses map to files: every file of the site is served with the right type; `..`, encoded `..`, encoded
  slashes, backslashes, NUL, double slashes, other hosts, ports and schemes, symbolic links out of the folder and
  folders are all refused with a 404;
- the copy of `web/` inside the app: complete, nothing left out that should be in, nothing in that should be out;
- the bridge: each of the eight methods, left-out arguments, wrong types, empty and over-long text, an oversized
  picture, unknown methods; the injected script itself, run in JavaScriptCore, and the result and back scripts with
  awkward text;
- the picture: a real PNG in every accepted form (data URL, plain, line breaks, missing padding), JPEG and WebP,
  bad base64, text that is not an image; the shared file's name and folder;
- file names: path parts, odd characters, Gujarati and Devanagari letters kept, length, never empty;
- colours: the colours the app puts around the page are read from `css/app.css` and must match; the status bar
  text stays readable; the launch colour matches the splash.

UI tests (`YashoganMadhuriUITests/`) start the real app, with its data cleared, and use it as a reader would:

| Test | What it does |
|---|---|
| home | the home screen shows the book's title; no button sits under the status bar |
| search | types `bhor bhayo` in Roman letters, finds pada 1, opens it, its text is on screen |
| share as text | opens the page's share sheet, taps *as text*, the iPhone share sheet appears (with *Copy*) |
| share picture | opens the picture card, taps *Share*, the share sheet appears and offers *Save Image* |
| save picture | taps *Save* on the card, answers the Photos permission alert, the page says "saved" |
| copy | taps *Copy*; the page says "copied" and the pasteboard changed and holds text (its contents are not read, as that would bring up a system prompt) |
| edge swipe | a swipe from the left edge goes back from the pada to the results and then home; on the home screen it does nothing |
| rotation | landscape and back: the pada stays, the top bar stays usable, the page fills the screen |
| favourite | a favourite is still there after the app is closed and opened again |
| dark / light | started in the phone's dark and light appearance: the page follows it; no white strip at the top or bottom |
| iPad | on an iPad the share sheet is a popover next to the page; for text and for the picture |

If the reader shows a first-launch language sheet, the UI tests choose Gujarati in it, so the screenshots show
Gujarati text.

## How it works (for the reviewer)

- **Address of the pages.** The reader is served to the web view at `yashogan://localhost/index.html` by the
  app's own handler for the private scheme `yashogan` (`Site.swift`, `SiteSchemeHandler.swift`). WebKit keeps the
  reader's favourites and settings per address, so **this scheme and host must never change**, or every reader
  would lose them after an update. A private scheme can never reach a server; `localhost` is a name WebKit treats as
  a trustworthy origin, and nothing is looked up. Files are answered with their proper type (UTF-8 for text),
  `Content-Length`, `Cache-Control: no-cache` and `X-Content-Type-Options: nosniff`; anything else gets a 404.
- **Nothing else loads.** Navigation is allowed only within that address; every other link, `window.open` and
  `target=_blank` is refused. A content rule list also blocks every http, https, ws, ftp, blob and file load, behind
  the page's own Content-Security-Policy.
- **The bridge.** At document start the app adds `window.AndroidBridge` with the same eight methods as the Android
  app (DESIGN.md, contract 3); the name is historical. `appVersion()` answers at once ("1.0.0"). The other methods
  post to the message handler `yashoganBridge`; the app accepts messages only from the main frame of
  `yashogan://localhost`, checks every argument (types, 100 000 characters of text, 40 million characters of
  picture, a safe file name) and answers through `window.onAndroidResult(action, ok, message)` with the same action
  names and messages as Android: `"share sheet opened"`, `"copied"`, `"saved"`, or the reason for a failure.
- **Sharing a picture.** The picture is written as a PNG file named as the page suggests
  (`yashogan-pada-12.png`) into the app's temporary folder, and the share sheet gets that file. For an image file
  the share sheet offers *Save Image*, and Messages, Mail, WhatsApp and Files receive the file itself with its
  name. The caption (pada heading and book title) goes along as text only to apps that send a message (Messages,
  Mail as subject and text, WhatsApp and other apps); it is held back from Save Image, Copy, Print, AirDrop and Save
  to Files, which would otherwise store a stray text. Shared files are deleted when the share sheet closes and when
  the app starts. On iPad the share sheet is a popover pointing at the place the reader tapped.
- **Saving a picture** asks for "add only" access to Photos: the app can add pictures but can never see the
  reader's photos. The request text is in English, Gujarati and Hindi.
- **Theme.** `setTheme` sets the colour behind the page to the theme's paper colour (from `css/app.css`), so no
  white shows when the page bounces or turns. The page draws its dark top bar under the status bar in every theme,
  so the status bar text is always light. The launch screen is the maroon of the page's splash (dark maroon when the
  phone is in dark mode).
- **Keep screen on** stops the screen from sleeping while a pada is open (if the reader asked for it); it is undone
  when the app goes to the background and restored when it comes back. A newly loaded page starts with it off.
- **Back.** iPhones have no back button. While the page says it can go back (`setCanGoBack(true)`), a swipe from
  the left edge of the screen calls `window.onAndroidBack()`. On the home screen the page says false and the swipe
  does nothing (an iPhone app never closes itself).
- **Web view.** It fills the whole screen, under the status bar and the home indicator; the page keeps clear of
  them itself (`viewport-fit=cover` and `env(safe-area-inset-*)`). No link previews, no back and forward swipes of
  its own, phone numbers and addresses are not turned into links. Its data is kept (favourites survive). If its
  content process dies, the page is reloaded. It can be inspected with Safari's Web Inspector in debug builds only.
- **Privacy.** `PrivacyInfo.xcprivacy` declares no tracking, no tracking domains, no collected data, and no
  "required reason" APIs, because the app's own code calls none (it does not use `UserDefaults` or file dates).
  `ITSAppUsesNonExemptEncryption` is false.
- **Icon.** `YashoganMadhuri/Assets.xcassets/AppIcon.appiconset/AppIcon.png` is a copy of
  `web/icons/app-icon-1024.png` (1024 × 1024, no transparency). To change the icon, run
  `tools/make_app_icons.py` as described in DESIGN.md and copy the new file over it:
  `cp web/icons/app-icon-1024.png ios/YashoganMadhuri/Assets.xcassets/AppIcon.appiconset/AppIcon.png`.
- **Deployment target iOS 15.0.** Xcode 26 builds for it; every API the app uses exists in iOS 15, apart from Web
  Inspector support (iOS 16.4), which is checked at run time.

## What was verified, and what was not

CI run 47753484788 (2026-12-07, Xcode 26.6, iOS 26.5 simulators) passed: on the iPhone 17, 24 unit tests and 11 UI
tests passed (the iPad test is skipped there); on the iPad (A16) the iPad test passed; the unsigned device archive
(arm64, iOS 15.0 and later) was built. The screenshots of that run show the Gujarati text in the bundled Noto Serif
Gujarati font, the top bar under the Dynamic Island with the clock readable, nothing under the home indicator, no
white strips, the dark appearance, the share sheet with the card's thumbnail, the file name
`yashogan-pada-1.png` and *Save Image*, the Photos permission alert with the English usage text (the
simulator is set to English), the "saved" message, and the iPad popover.

Everything above was checked only in simulators on GitHub's Macs. **Nothing here has run on a
real iPhone or iPad.** In particular these have not been seen on a device: the real Photos permission flow, sharing
into WhatsApp (which is not installed in the simulator), Mail and Messages with real accounts, the feel of the edge
swipe, the keep-screen-on setting, and the app icon on a real home screen. The first-run checklist at the end is
for that.

## Getting it onto a real iPhone

All routes need a Mac with Xcode (or a Mac in the cloud) at least once, because Apple signs apps only through its
own tools. The facts about Apple's programmes, prices and review rules are collected in
`../research/IOS_RESEARCH.md` section 5; check them there, as they change.

### 1. Your own iPhone, with a free Apple Account

1. On a Mac, install Xcode from the Mac App Store and sign in with your Apple Account (Xcode › Settings › Accounts).
2. Get this repository onto the Mac and open `yashogan_madhuri/ios/YashoganMadhuri.xcodeproj`.
3. Click the project, then the *YashoganMadhuri* target, *Signing & Capabilities*: tick *Automatically manage
   signing* and choose your team ("Your Name (Personal Team)"). If Xcode says the bundle id is taken, change it to
   something of your own, for example `in.pushti.yashoganmadhuri.yourname`.
4. Connect the iPhone with a cable, unlock it, and allow the Mac when it asks. On the iPhone, turn on *Developer
   Mode* (Settings › Privacy & Security › Developer Mode) when Xcode asks for it; the phone restarts.
5. Choose the iPhone at the top of the Xcode window and press ▶ (Run). The first time, the iPhone may refuse to open
   the app until you trust your own developer account in Settings › General › VPN & Device Management.

With a free account the app stops opening after a few days and has to be installed again from Xcode
(research §5 gives the current limits). This route is for trying the app, not for giving it to others.

### 2. TestFlight and the App Store, with a paid developer account

1. Join the Apple Developer Program (a yearly fee; research §5).
2. In App Store Connect create the app with the bundle id `in.pushti.yashoganmadhuri`.
3. In Xcode choose your team as above, choose *Any iOS Device*, then *Product › Archive*, and in the Organizer
   *Distribute App › App Store Connect*.
4. In App Store Connect add testers in *TestFlight*. Testers install the free TestFlight app and open the
   invitation. The first build for testers outside your team is reviewed by Apple.
5. For the App Store: screenshots, description, a privacy policy link, the "Data Not Collected" answer, and review
   notes. Before submitting, read research §5 on the review rules that matter for this app (a book in an app, and
   permission from the book's copyright holder).

Keep the bundle id and never change the page address (`yashogan://localhost`) in later versions.

## First run on a real iPhone: checklist

About ten minutes. Work through the steps in order. Whenever something is not as described, **take a screenshot**
(press the side button and volume up together) and note the step number.

**Before you start, write down** (Settings › General › About): the iPhone model and the *iOS Version*.

| # | Do this | It is right when | Note if wrong |
|---|---|---|---|
| 1 | Look at the home screen. | The app is called **Yashogan** (or યશોગાન / यशोगान if the iPhone is set to Gujarati / Hindi), not cut off. Its icon is the gold lotus on maroon, with rounded corners and nothing cut off. | Screenshot of the icon. |
| 2 | Turn on **Aeroplane mode**. Tap the icon. | A maroon screen, then the home page of the book within about 2 seconds. No white flash, no error. Gujarati letters look right (no boxes, vowel signs in place). | Screenshot. Leave Aeroplane mode on until step 11. |
| 3 | Look at the very top and bottom of the screen. | The clock and battery are white on the maroon bar and easy to read; no text or button is hidden under the camera cut-out (notch or Dynamic Island) or under the bar at the bottom. | Screenshot. |
| 4 | Open *About this edition*. | Near the bottom it says *Version 1.0.0*. | The version shown. |
| 5 | Open *Reading settings* (**A a**) and switch *Theme* to **Sepia**, then **Night**, then **Light**. | The whole screen follows each colour; the clock stays readable. Pull the page down and up hard: no white shows above or below it. | Screenshot of the wrong theme. |
| 6 | Tap the search field and type `vallabh`. | Results appear as you type; the page does not zoom in. | Screenshot with the keyboard open. |
| 7 | Open a pada. Turn the iPhone sideways and back (Control Centre: rotation lock off). | The page turns, does not go blank or jump to the top, and nothing hides under the camera cut-out in landscape. | What happened. |
| 8 | In the pada, *Share* › **As text** › **WhatsApp** (a chat with yourself) and send. | WhatsApp gets the whole pada with its heading and the book's name; letters correct. | Screenshot of the message. |
| 9 | *Share* › **As image**, wait for the card, tap *Share* › **WhatsApp** › send. Then once more with **Messages** or **Mail**, and once with **Save Image**. | The card arrives as a sharp picture; in WhatsApp, Messages and Mail the pada heading comes with it. *Save Image* puts it in Photos without a stray text. | Screenshot; name the app that failed. |
| 10 | *Share* › **As image** › *Save*. The first time the iPhone asks to let the app add to Photos: tap *Allow*. Open Photos. | The app says the picture is saved; it is the newest picture in Photos. Try once more after choosing *Don't Allow* in Settings › Yashogan › Photos: the app says it has no permission, and nothing crashes. | Screenshot of any message. |
| 11 | *Share* › **Copy**, then paste in Notes or a chat. Turn **Aeroplane mode off**. | The whole pada is pasted. | Screenshot. |
| 12 | **Back**: open a pada from *Sections*, open *Reading settings*, then swipe from the very left edge of the screen to the right, one swipe at a time. | First swipe closes the settings, the next returns to the list, then to *Sections*, then home. On the home page a swipe does nothing. | Which swipe did the wrong thing. |
| 13 | Mark two padas as favourites (♡), change the script to हिन्दी and make the text larger. Close the app completely (swipe it up from the app switcher) and open it again. | Favourites, script and text size are as you left them. | What was forgotten. |
| 14 | In *Reading settings* turn on **Keep screen on**. Open a pada and leave the iPhone untouched longer than its Auto-Lock time (Settings › Display & Brightness). | The screen stays on while the pada is open. Go back to the list: now it locks as usual. | |
| 15 | Settings › Display & Brightness › switch between **Dark** and **Light**, return to the app. | The app follows the phone (unless a theme was chosen in the app) and does not crash. | |
| 16 | Settings › Display & Brightness › Text Size: largest. Return to the app. | The app's text does not become huge or overlap; its size follows the app's own *Text size*. Set it back. | Screenshot. |
| 17 | Use the iPhone normally for a minute (camera, two other apps), then come back. | The app shows the page you were reading, or the home page; it does not crash. | |

iPad only (optional): the app fills the screen in both orientations, in Split View and Slide Over, and the share
sheet opens as a small window next to the button you tapped.

**Report** (copy, fill in, send):

```
iPhone: <model>      iOS version: <number>      App version (step 4): <…>
Install route: Xcode (free account) / TestFlight / App Store
Steps that failed: <step number — what happened instead — screenshot attached>
Steps skipped: <step number — why>
```
