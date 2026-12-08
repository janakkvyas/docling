import XCTest

/// The published web site (https://yashogan-madhuri.pages.dev) in the simulator's real Safari, the way a reader on an
/// iPhone uses it, including Add to Home Screen. Run only by .github/workflows/yashogan-safari.yml: it needs the
/// network and the environment variable YM_SAFARI=1 (passed as TEST_RUNNER_YM_SAFARI=1 to xcodebuild); without it
/// every test here skips itself, so the yashogan-ios workflow does not run them.
///
/// Each test is one step of that workflow, run by its own xcodebuild call after `xcrun simctl openurl` has opened the
/// page in Safari, so a step that fails leaves the others' screenshots. The tests do not type the address
/// themselves: they bring Safari forward and work from what is on screen. Safari keeps the site's storage between
/// steps (the welcome sheet is answered in test01); a step that finds the page in another state (the welcome sheet
/// still open, another rendering, another screen) puts it back first, so each step stands on its own.
///
/// When a step cannot find what it looks for it fails at once, and tearDown attaches a screenshot and the element
/// tree of the app in front (read the tree before changing how a step finds an element).
///
/// The steps work with the page before and after its redesign of December 2026, whichever the site serves: before,
/// a search button on Home and the settings in a sheet behind "Reading settings"; after, a bottom bar (Home, Search,
/// Favourites, Settings), a "Go to pada number" box on Home and Settings as a page.
final class SafariUITests: XCTestCase {
    /// The host of the site under test: the workflow's `site` input (passed as TEST_RUNNER_YM_SITE), by default the
    /// published site.
    static let site: String = {
        let given = ProcessInfo.processInfo.environment["YM_SITE"] ?? ""
        return URL(string: given)?.host ?? "yashogan-madhuri.pages.dev"
    }()
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private var shotNumber = 0
    /// The app whose element tree is attached when a step fails (Safari, the Home Screen, or the Home Screen app).
    private var current: XCUIApplication?

    // The page's texts (web/js/i18n.js) and the renderings, computed from the book's data with lib/translit.js as
    // described in EnglishReaderUITests, and checked in a browser with web/index.html.
    static let titleEnglish = "Śrī Vallabha Yaśogāna Mādhurī"
    static let titleGujarati = "શ્રી વલ્લભ યશોગાન માધુરી"
    static let pada1FirstLine = "bhora bhayo bhāva so le śrī vallabha nāma"
    /// The part of the first line after the search's highlight ("bhora bhayo" is marked when the pada is opened from
    /// the results, which splits the line into separate texts).
    static let pada1FirstLineRest = "bhāva so le śrī vallabha nāma"
    static let pada1SecondLine = "he rasanā tu ora vṛthā bake kyo nikāma"
    static let pada1GujaratiFirst = "ભોર ભયો ભાવ સો લે"
    static let pada1GujaratiSecond = "હે રસના તુ ઓર"
    /// The first example of the guide's first sound (lib/roman-guide.json, "Vowels").
    static let guideFirstExample = "amṛta"
    /// Before the redesign: the settings button of the top bar.
    static let settings = ["Reading settings", "વાંચન સેટિંગ", "पढ़ने की सेटिंग"]
    static let close = ["Close", "બંધ કરો", "बंद करें"]
    static let back = ["Back", "પાછા", "वापस"]
    /// The search field's name in each interface language; before the redesign also the start of Home's search
    /// button.
    static let searchPlaceholder = ["Search padas", "પદ શોધો", "पद खोजें"]
    /// After the redesign: the tabs of the bottom bar, Home's number box, and the Settings page's first heading.
    static let tabHome = ["Home", "મુખ્ય", "मुख्य"]
    static let tabSearch = ["Search", "શોધો", "खोजें"]
    static let tabSettings = ["Settings", "સેટિંગ", "सेटिंग"]
    static let gotoLabel = ["Pada number", "પદ નંબર", "पद संख्या"]
    static let readIn = ["Read in", "લિપિ", "लिपि"]
    /// The four choices of the welcome sheet in the order an English device shows them, by their aria-labels.
    static let welcomeChoices = ["English", "Hinglish", "ગુજરાતી", "हिन्दी"]
    static let updateNotice = "A new version of the book is ready"
    /// The name the site gives Safari for the Home Screen in each reading language (web/js/boot.js, YMSiteName):
    /// English and Hinglish readers get "Yashogan", Gujarati and Hindi readers the name in their script.
    static let homeScreenNameEnglish = "Yashogan"
    static let homeScreenNameGujarati = "યશોગાન માધુરી"

    override func setUpWithError() throws {
        guard ProcessInfo.processInfo.environment["YM_SAFARI"] == "1" else {
            throw XCTSkip("runs only in the yashogan-safari workflow (network, real Safari)")
        }
        continueAfterFailure = false
        current = safari
    }

    override func tearDownWithError() throws {
        if let run = testRun, run.failureCount > 0 || run.unexpectedExceptionCount > 0 {
            screenshot("failure")
            if let app = current, app.state == .runningForeground || app.state == .runningBackground {
                tree("at failure", of: app)
            }
            if current !== springboard { tree("Home Screen at failure", of: springboard) }
        }
    }

    // MARK: a. the page loads; English; Gujarati

    /// First visit: the welcome sheet with its four choices (English highlighted, the simulator being in English);
    /// one tap on English closes it and the home screen's title is in IAST.
    func test01FirstVisitWelcomeEnglish() {
        bringSafariForward()
        let choices = Self.welcomeChoices.map { welcomeChoice($0) }
        waitUntil(90, "the welcome sheet with four choices") { choices.allSatisfy { $0.exists } }
        XCTAssertTrue(pageText("How would you like to read?").exists, "the welcome sheet's title")
        screenshot("welcome sheet")
        // aria-pressed="true" marks the device's choice; WebKit gives it as the switch's value
        let values = choices.map { "\($0.label)=\(String(describing: $0.value))" }
        note("welcome choices", values.joined(separator: "\n"))
        let on = choices.filter { ["1", "true", "on"].contains(String(describing: $0.value ?? "").lowercased()) }
            .map { $0.label }
        XCTAssertEqual(on, ["English"], "English is the one highlighted choice: \(values)")
        // On its first launch Safari shows a tip ("View Bookmarks, Share Menu, and Open Tabs") over the page, which
        // is not in the element tree; the first tap only closes it. bringSafariForward has spent a tap on the
        // sheet's title, but in run 47902836603 the tip came up only after that (it is on the screenshot above)
        // and took the tap on English. Spend one more on the title now that the page has stood for a while, so
        // that this one tap reaches the page.
        quietTap()
        choices[0].tap()
        XCTAssertTrue(pageText(Self.titleEnglish).waitForExistence(timeout: 15), "the title in IAST")
        waitUntil(5, "the welcome sheet closes after one tap") { !welcomeChoice("Hinglish").exists }
        sleep(2) // the bundled Latin font is swapped in when it has loaded
        screenshot("home in English (IAST title, bundled serif)")
        tree("home in English", of: safari)
        // Run 47797454556 showed "A new version of the book is ready" on the first visit. Since site version
        // 08099aadc94e a waiting worker of the same version takes over quietly, so on a first visit the notice must
        // never show. The worker installs in the background after the page has loaded: look for the notice for 10 s.
        let notice = pageText(Self.updateNotice)
        var seenAfter: TimeInterval?
        let start = Date()
        while Date().timeIntervalSince(start) < 10 {
            if notice.exists { seenAfter = Date().timeIntervalSince(start); break }
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        }
        if let seen = seenAfter {
            screenshot("update notice on the first visit")
            tree("update notice on the first visit", of: safari)
            note("update notice on the first visit", String(format: "shown, %.1f s after the home screen", seen))
        } else {
            note("update notice on the first visit", "not shown in 10 s after the home screen")
        }
        XCTAssertNil(seenAfter, "the update notice on a first visit")
        screenshot("home in English, 10 s later")
    }

    /// Gujarati from the reading settings: the title and pada 1 in the bundled Noto Serif Gujarati; then English again.
    func test02Gujarati() {
        bringSafariForward()
        englishHome()
        chooseScript("ગુજરાતી")
        XCTAssertTrue(pageText(Self.titleGujarati).waitForExistence(timeout: 10), "the title in Gujarati")
        sleep(1)
        screenshot("home in Gujarati")
        search("bhor bhayo", opening: Self.pada1GujaratiFirst)
        XCTAssertTrue(pageText(Self.pada1GujaratiSecond).waitForExistence(timeout: 10), "pada 1 in Gujarati")
        sleep(1)
        screenshot("pada 1 in Gujarati")
        chooseScript("English")
        XCTAssertTrue(pageText(Self.pada1SecondLine).waitForExistence(timeout: 10), "pada 1 in English again")
        screenshot("pada 1 in English")
    }

    // MARK: b. search, a pada, the guide

    func test03SearchPadaGuide() {
        bringSafariForward()
        englishHome()
        search("bhor bhayo", opening: "bhora bhayo bhāva")
        XCTAssertTrue(pageText(Self.pada1FirstLineRest).waitForExistence(timeout: 10), "the first line of pada 1")
        XCTAssertTrue(pageText(Self.pada1SecondLine).exists, "the second line of pada 1")
        screenshot("pada 1")
        goBackHome()
        // in an English interface the home screen links the guide with a card under the tiles
        let guide = web.links.matching(label(["How to read the English letters"])).firstMatch
        XCTAssertTrue(guide.waitForExistence(timeout: 10), "the guide link on the home screen")
        for _ in 0..<4 where !guide.isHittable { web.swipeUp(); sleep(1) }
        guide.tap()
        XCTAssertTrue(pageText("Reading guide").waitForExistence(timeout: 10), "the guide's top bar")
        XCTAssertTrue(pageText("Vowels").waitForExistence(timeout: 5), "the guide's first group")
        XCTAssertTrue(pageText(Self.guideFirstExample).waitForExistence(timeout: 5), "the first example of the guide")
        screenshot("guide")
        web.swipeUp()
        sleep(1)
        screenshot("guide, further down")
        note("guide tables", "\(web.tables.count) tables in the element tree")
    }

    /// The About page: whether the page says the book is saved for offline use in Safari.
    func test04AboutOffline() {
        bringSafariForward()
        englishHome()
        let about = web.links.matching(label(["About this edition"], exactly: true)).firstMatch
        XCTAssertTrue(about.waitForExistence(timeout: 10), "the About link")
        about.tap()
        let offline = pageText("Offline use")
        XCTAssertTrue(offline.waitForExistence(timeout: 10), "the Offline use section")
        for _ in 0..<8 where !offline.isHittable { web.swipeUp(); sleep(1) }
        sleep(2)
        screenshot("About, offline use")
        note("About, offline state", offlineState(in: web))
    }

    // MARK: c. sharing through navigator.share

    func test05ShareAsText() {
        bringSafariForward()
        englishHome()
        openPada1()
        openPageShareSheet()
        screenshot("page share sheet")
        let asText = lowestButton(["WhatsApp, Messages"])
        XCTAssertNotNil(asText, "the 'As text' button")
        asText?.tap()
        XCTAssertTrue(shareSheetShows(within: 15), "the iOS share sheet")
        sleep(2)
        screenshot("iOS share sheet, text")
        tree("iOS share sheet, text", of: safari)
        closeShareSheet()
        sleep(1)
        screenshot("after closing the share sheet")
        XCTAssertFalse(pageText("That did not work").exists, "a failure message after the sheet was closed")
    }

    func test06ShareCard() {
        bringSafariForward()
        englishHome()
        openPada1()
        openPageShareSheet()
        lowestButton(["As image"])?.tap()
        // on an iPhone the card sheet offers "Save to Photos" (the share sheet) and "Share"
        waitUntil(20, "the card sheet") { lowestButton(["Save to Photos"], exactly: true) != nil }
        sleep(3) // the card is drawn on a canvas once the sheet is open
        screenshot("card sheet")
        // a tap while the card is still being drawn only says "Preparing the card…": tap again then
        for attempt in 0..<3 {
            let share = lowestButton(["Share"], exactly: true)
            XCTAssertNotNil(share, "the card sheet's Share button")
            share?.tap()
            if shareSheetShows(within: 10) { break }
            note("card share, attempt \(attempt + 1)", "no share sheet yet; preparing shown: \(pageText("Preparing the card").exists)")
        }
        XCTAssertTrue(shareSheetShows(within: 10), "the iOS share sheet")
        sleep(2)
        screenshot("iOS share sheet, picture")
        tree("iOS share sheet, picture", of: safari)
        let saveImage = outsidePage(["Save Image"]).first
        let png = safari.descendants(matching: .any).matching(label([".png", "PNG"])).firstMatch
        note("share sheet, picture", "Save Image: \(saveImage != nil); PNG label: \(png.exists ? png.label : "none")")
        XCTAssertTrue(saveImage != nil || png.exists, "the share sheet offers the picture as an image file")
        closeShareSheet()
    }

    // MARK: d. the page's install steps against Safari's own interface

    func test07InstallStepsAndSafariDialog() {
        bringSafariForward()
        englishHome()
        // the page's invitation on the home screen (once the welcome is answered), then its steps
        let invite = web.buttons.matching(label(["It works offline once it is on your Home Screen"])).firstMatch
        XCTAssertTrue(invite.waitForExistence(timeout: 10), "the page's invitation to add it to the Home Screen")
        screenshot("home with the invitation")
        invite.tap()
        let steps = web.staticTexts.matching(label(["Tap the", "Scroll down", "Make sure", "The Home Screen app"]))
        if !steps.firstMatch.waitForExistence(timeout: 5) {
            screenshot("no install steps after the first tap")
            note("invitation", "the first tap on the invitation opened nothing; tapped again")
            invite.tap()
        }
        waitUntil(10, "the page's install steps") { steps.count > 0 }
        sleep(1)
        screenshot("the page's install steps")
        // every text of the page on screen (the sheet's texts are not grouped under one element)
        let texts = web.staticTexts.allElementsBoundByIndex.filter { $0.exists && $0.isHittable }.map { $0.label }
        note("the page's install steps", texts.joined(separator: "\n"))
        let close = web.buttons.matching(label(Self.close, exactly: true)).firstMatch
        XCTAssertTrue(close.exists, "the install sheet's Close button")
        close.tap()
        sleep(1)

        // Safari's own interface: the toolbar, its menu, the share sheet, the Add to Home Screen dialog. The name
        // Safari offers follows the reading language (English here), then Gujarati after a change in the settings.
        XCTAssertTrue(openAddToHomeScreenDialog(), "Safari's Add to Home Screen dialog")
        let english = recordDialog("English")
        cancelDialog()
        chooseScript("ગુજરાતી")
        XCTAssertTrue(pageText(Self.titleGujarati).waitForExistence(timeout: 10), "the title in Gujarati")
        sleep(1)
        screenshot("home in Gujarati, before the dialog")
        XCTAssertTrue(openAddToHomeScreenDialog(), "Safari's Add to Home Screen dialog, Gujarati chosen")
        let gujarati = recordDialog("Gujarati")
        cancelDialog()
        chooseScript("English")
        XCTAssertTrue(pageText(Self.titleEnglish).waitForExistence(timeout: 10), "the title in English again")
        note("Home Screen names offered", "English: '\(english)'\nGujarati: '\(gujarati)'")
        XCTAssertEqual(english, Self.homeScreenNameEnglish, "the name Safari offers with English chosen")
        XCTAssertEqual(gujarati, Self.homeScreenNameGujarati, "the name Safari offers with Gujarati chosen")
    }

    func cancelDialog() {
        let cancel = outsidePage(["Cancel"], type: .button).first
        XCTAssertNotNil(cancel, "the dialog's Cancel button")
        cancel?.tap()
        sleep(1)
        screenshot("after Cancel")
        XCTAssertFalse(safari.navigationBars["Add to Home Screen"].exists, "the dialog closed after Cancel")
        // Safari's share sheet is still open under the dialog (run 47804325553): close it too
        if shareSheetShows(within: 2) { closeShareSheet() }
    }

    // MARK: e. Add to Home Screen, and the Home Screen app

    func test08AddToHomeScreenAndOpen() {
        bringSafariForward()
        englishHome()
        XCTAssertTrue(openAddToHomeScreenDialog(), "Safari's Add to Home Screen dialog")
        let name = recordDialog("English")
        // with English chosen the site names itself "Yashogan" (web/js/boot.js); the icon is then looked for by
        // that name only
        XCTAssertEqual(name, Self.homeScreenNameEnglish, "the name Safari offers with English chosen")
        let add = outsidePage(["Add"], type: .button).first
        XCTAssertNotNil(add, "the dialog's Add button")
        add?.tap()
        sleep(3)
        screenshot("after Add")

        XCUIDevice.shared.press(.home)
        sleep(2)
        current = springboard
        let icon = springboard.icons.matching(label([Self.homeScreenNameEnglish], exactly: true)).firstMatch
        note("Home Screen icons", springboard.icons.allElementsBoundByIndex.map { $0.label }.joined(separator: "\n"))
        XCTAssertTrue(icon.waitForExistence(timeout: 10), "the icon '\(Self.homeScreenNameEnglish)' on the Home Screen")
        // A new icon goes to the first free place, which is often a later Home Screen page, not the first (run
        // 47804325553 had to swipe once); not as far as the App Library.
        var swipes = 0
        while !icon.isHittable && swipes < 3 { springboard.swipeLeft(); sleep(1); swipes += 1 }
        screenshot("Home Screen with the icon")
        note("Home Screen icon", "label '\(icon.label)', hittable \(icon.isHittable), on Home Screen page \(swipes + 1) " +
             "(\(swipes) swipe(s) left from the page shown after Home)")
        XCTAssertEqual(icon.label, Self.homeScreenNameEnglish, "the icon's label")
        icon.tap()
        sleep(6)
        screenshot("the Home Screen app opened")

        // The Home Screen app runs in its own process, not in Safari. Look for it among the hosts iOS uses.
        let hosts = ["com.apple.webapp", "com.apple.WebSheet", "com.apple.SafariViewService", "com.apple.mobilesafari"]
        let states = hosts.map { id -> String in "\(id): state \(XCUIApplication(bundleIdentifier: id).state.rawValue)" }
        note("Home Screen app host", states.joined(separator: "\n") + "\n(4 = in front, 3 = background, 1 = not running)")
        guard let host = hosts.first(where: { XCUIApplication(bundleIdentifier: $0).state == .runningForeground }) else {
            XCTFail("no known host of Home Screen apps is in front; see the screenshot of the opened app")
            return
        }
        let webApp = XCUIApplication(bundleIdentifier: host)
        current = webApp
        tree("the Home Screen app (\(host))", of: webApp)
        let page = webApp.webViews.firstMatch
        let english = page.descendants(matching: .any).matching(label(["English"], exactly: true)).firstMatch
        XCTAssertTrue(english.waitForExistence(timeout: 30), "the welcome sheet again (the Home Screen app has its own storage)")
        screenshot("Home Screen app, welcome sheet")
        // standalone: no address field of Safari's above or below the page
        let address = webApp.descendants(matching: .any).matching(NSPredicate(
            format: "identifier CONTAINS[c] 'URL' OR label ==[c] 'Address' OR label CONTAINS[c] %@", Self.site)).firstMatch
        XCTAssertFalse(address.exists, "an address bar in the Home Screen app: \(address.exists ? address.label : "")")
        // as in Safari, the first tap in a newly opened app may be lost: spend it on the sheet's title
        let sheetTitle = page.staticTexts.matching(label(["How would you like to read?"], exactly: true)).firstMatch
        if sheetTitle.exists && sheetTitle.isHittable { sheetTitle.tap(); sleep(1) }
        english.tap()
        let title = page.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", Self.titleEnglish))
            .firstMatch
        if !title.waitForExistence(timeout: 8) && english.exists {
            note("Home Screen app, welcome", "the tap on English did not close the sheet; tapped again")
            english.tap()
        }
        XCTAssertTrue(title.waitForExistence(timeout: 15), "the title in the Home Screen app")
        sleep(1)
        screenshot("Home Screen app, home in English")
        let about = page.links.matching(label(["About this edition"], exactly: true)).firstMatch
        XCTAssertTrue(about.waitForExistence(timeout: 5), "the About link in the Home Screen app")
        about.tap()
        let offline = page.descendants(matching: .any).matching(label(["Offline use"], exactly: true)).firstMatch
        XCTAssertTrue(offline.waitForExistence(timeout: 10), "the Offline use section in the Home Screen app")
        for _ in 0..<8 where !offline.isHittable { page.swipeUp(); sleep(1) }
        sleep(8) // the service worker of the Home Screen app saves the book in the background
        screenshot("Home Screen app, About, offline use")
        note("Home Screen app, offline state", offlineState(in: page))
    }

    // MARK: f. dark appearance (the workflow has switched the simulator to dark)

    func test09DarkAppearance() {
        bringSafariForward()
        englishHome()
        sleep(1)
        screenshot("dark, home")
        openPada1()
        sleep(1)
        screenshot("dark, pada 1")
    }

    // MARK: probes of the name Safari offers (an experiment: ios/ci/probes.py)

    /// One probe page (opened by the workflow when dispatched with probes=true): waits until the page says what it
    /// tested ("PROBE-READY p<n>"), opens Safari's Add to Home Screen dialog and records the name offered. It
    /// asserts nothing about the name: the markers in it tell which source Safari read (see ios/ci/probes.py).
    func test10ProbeHomeScreenName() {
        safari.activate()
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 20), "Safari in front")
        let ready = web.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "PROBE-READY")).firstMatch
        let firstRun = ["Continue", "Not Now", "OK", "Done", "Dismiss", "Later", "Close", "Got It"]
        let end = Date().addingTimeInterval(60)
        while Date() < end && !ready.exists {
            if let button = outsidePage(firstRun, type: .button).first(where: { $0.isHittable }) {
                screenshot("Safari first-run screen")
                button.tap()
                sleep(1)
            } else {
                RunLoop.current.run(until: Date().addingTimeInterval(0.5))
            }
        }
        XCTAssertTrue(ready.exists, "the probe page says it is ready")
        let probe = ready.label
        // spend the taps Safari keeps for itself (its first-launch tip, the first tap after it comes forward) on
        // the probe's heading, which does nothing
        let heading = web.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Probe p")).firstMatch
        for _ in 0..<2 {
            if heading.exists && heading.isHittable { heading.tap() } else {
                safari.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.01)).tap()
            }
            sleep(1)
        }
        let state = web.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "links:")).firstMatch
        note("probe page", "\(probe)\n\(state.exists ? state.label : "no state shown")")
        screenshot("probe \(probe)")
        XCTAssertTrue(openAddToHomeScreenDialog(), "Safari's Add to Home Screen dialog")
        let name = recordDialog(probe)
        note("probe result", "\(probe): '\(name)'")
        cancelDialog()
    }

    // MARK: Safari's interface

    /// Safari's toolbar, its menu and share sheet, up to the "Add to Home Screen" dialog. Every screen is
    /// photographed and every element tree attached: iOS 26 changed Safari's toolbar.
    func openAddToHomeScreenDialog() -> Bool {
        tree("Safari with the page", of: safari)
        note("Safari toolbar buttons", safari.buttons.allElementsBoundByIndex.filter { $0.exists && !isInPage($0) }
            .map { "'\($0.label)' id '\($0.identifier)' \($0.frame)" }.joined(separator: "\n"))
        // the share sheet is reached from "More" (•••) in Safari 26, "Page Menu" in 27, or a Share button in the bar
        let direct = safariButton(["Share"])
        let menu = safariButton(["More", "Page Menu", "More options", "Page menu"])
        guard let first = direct ?? menu else {
            XCTFail("no More, Page Menu or Share button in Safari's toolbar")
            return false
        }
        screenshot("Safari toolbar")
        note("Safari button tapped", "'\(first.label)' id '\(first.identifier)'")
        first.tap()
        sleep(2)
        if direct == nil {
            // the menu offers Share (and, in some versions, Add to Home Screen itself); a tap that did not open
            // the menu is repeated once
            let inMenu = { self.outsidePage(["Share", "Add to Home Screen"]).filter { $0.isHittable } }
            if inMenu().isEmpty {
                screenshot("Safari menu did not open")
                note("Safari menu", "nothing after the first tap on '\(first.label)'; tapped again")
                first.tap()
                sleep(2)
            }
            screenshot("Safari menu")
            tree("Safari menu", of: safari)
            let items = inMenu()
            note("Safari menu items", items.map { "'\($0.label)' \($0.elementType.rawValue) \($0.frame)" }.joined(separator: "\n"))
            if let add = items.first(where: { $0.label == "Add to Home Screen" }) {
                add.tap()
                let ok = safari.buttons.matching(label(["Add"], exactly: true)).firstMatch.waitForExistence(timeout: 10)
                sleep(1)
                screenshot("Safari Add to Home Screen dialog")
                tree("Safari Add to Home Screen dialog", of: safari)
                return ok
            }
            guard let share = items.first(where: { $0.label == "Share" }) else {
                XCTFail("no Share in Safari's menu")
                return false
            }
            share.tap()
            sleep(2)
        }
        XCTAssertTrue(shareSheetShows(within: 10), "Safari's share sheet")
        screenshot("Safari share sheet")
        tree("Safari share sheet", of: safari)
        var add: XCUIElement?
        for attempt in 0..<5 {
            add = outsidePage(["Add to Home Screen"]).first { $0.isHittable }
            if add != nil { break }
            // Safari 26 lists the actions after "View More" at the foot of the sheet's first screen
            if attempt == 0, let more = outsidePage(["View More"]).first(where: { $0.isHittable }) {
                note("Safari share sheet", "Add to Home Screen not in view: tapped View More")
                more.tap()
                sleep(2)
                screenshot("Safari share sheet, View More")
                continue
            }
            // the actions are listed below the apps: scroll the sheet
            let list = safari.collectionViews.firstMatch.exists ? safari.collectionViews.firstMatch : safari
            list.swipeUp()
            sleep(1)
            screenshot("Safari share sheet, scrolled \(attempt + 1)")
        }
        guard let addButton = add else {
            XCTFail("no Add to Home Screen in Safari's share sheet")
            return false
        }
        screenshot("Safari share sheet, Add to Home Screen")
        addButton.tap()
        let ok = safari.buttons.matching(label(["Add"], exactly: true)).firstMatch.waitForExistence(timeout: 10)
        sleep(1)
        screenshot("Safari Add to Home Screen dialog")
        tree("Safari Add to Home Screen dialog", of: safari)
        return ok
    }

    /// The name Safari offers and the switches of the dialog; returns the name.
    @discardableResult
    func recordDialog(_ when: String) -> String {
        // The dialog is a table with the name field (no label, the name as its value, keyboard focus), the address
        // and the "Open as Web App" switch. Safari's own address field (identifier TabBarItemTitle, label "Address")
        // stays in the tree under the dialog. Runs 47801743336 and 47804325553 filtered every field out with an
        // isInPage check, so the name is now read from the dialog's own table.
        let table = safari.tables.containing(NSPredicate(format: "elementType == %d AND label ==[c] %@",
                                                         XCUIElement.ElementType.switch.rawValue, "Open as Web App")).firstMatch
        // The dialog opens before Safari has read the page's name and icon: run 47902836603 photographed it empty,
        // its Add button dimmed, and read the name at that moment. Wait until Add can be used (Safari has
        // finished) and the name field shows a name, then read it.
        let addButton = safari.buttons.matching(label(["Add"], exactly: true)).firstMatch
        let ready = { addButton.exists && addButton.isEnabled
            && !((table.textFields.firstMatch.value as? String) ?? "").trimmingCharacters(in: .whitespaces).isEmpty }
        let start = Date()
        while Date().timeIntervalSince(start) < 20 && !ready() { RunLoop.current.run(until: Date().addingTimeInterval(0.5)) }
        let waited = String(format: "%.1f s", Date().timeIntervalSince(start))
        sleep(1)
        screenshot("Safari Add to Home Screen dialog, \(when), ready")
        let dialogField = table.exists ? table.textFields.firstMatch : nil
        let all = safari.textFields.allElementsBoundByIndex.filter { $0.exists }
        let others = all.filter { $0.identifier != "TabBarItemTitle" && $0.label != "Address" }
        let field = (dialogField?.exists ?? false) ? dialogField : others.first
        let name = (field?.value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let switches = safari.switches.allElementsBoundByIndex.filter { $0.exists && !isInPage($0) }
        let text = "name offered: '\(name)' (from \(dialogField?.exists ?? false ? "the dialog's table" : "the first other text field"))" +
            "\nAdd enabled: \(addButton.exists && addButton.isEnabled) after \(waited)" +
            "\nall text fields: " + all.map { "id '\($0.identifier)' label '\($0.label)' value '\(String(describing: $0.value))' \($0.frame)" }
            .joined(separator: "; ") +
            "\nswitches: " + switches.map { "'\($0.label)' value '\(String(describing: $0.value))'" }.joined(separator: "; ") +
            "\nother texts: " + safari.staticTexts.allElementsBoundByIndex.filter { $0.exists && !isInPage($0) }
            .map { $0.label }.joined(separator: " | ")
        note("Add to Home Screen dialog, \(when)", text)
        return name
    }

    // MARK: The page

    var web: XCUIElement { safari.webViews.firstMatch }

    /// Brings Safari forward with the page the workflow opened, past any first-run screens of Safari's own.
    func bringSafariForward() {
        safari.activate()
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 20), "Safari in front")
        let pageReady = {
            self.welcomeChoice("English").exists || self.homeShown.exists
                || self.web.buttons.matching(self.label(Self.back, exactly: true)).firstMatch.exists
                || self.tab(Self.tabHome) != nil
        }
        let firstRun = ["Continue", "Not Now", "OK", "Done", "Dismiss", "Later", "Close", "Got It"]
        let end = Date().addingTimeInterval(60)
        var tapped: [String] = []
        while Date() < end && !pageReady() {
            if let button = outsidePage(firstRun, type: .button).first(where: { $0.isHittable }), tapped.count < 6 {
                screenshot("Safari first-run screen")
                tree("Safari first-run screen", of: safari)
                tapped.append(button.label)
                button.tap()
                sleep(1)
            } else {
                RunLoop.current.run(until: Date().addingTimeInterval(0.5))
            }
        }
        if !tapped.isEmpty { note("Safari screens closed", tapped.joined(separator: ", ")) }
        XCTAssertTrue(pageReady(), "the page in Safari")
        // The first tap after Safari is brought forward does not reach the page or Safari's toolbar (seen in
        // test07 and test08 of run 47783363333; in test01 it closed Safari's first-launch tip).
        quietTap()
    }

    /// A tap on a text that does nothing when tapped (the welcome sheet's title, or the book's title on the home
    /// screen), to spend a tap that Safari keeps for itself: the first one after it is brought forward, or the one
    /// that closes its first-launch tip ("View Bookmarks, Share Menu, and Open Tabs"), which is not in the element
    /// tree and can appear a moment after the page.
    func quietTap() {
        let quiet = web.staticTexts.matching(label(["How would you like to read?", Self.titleEnglish, Self.titleGujarati],
                                                   exactly: true)).allElementsBoundByIndex.first { $0.isHittable }
        if let quiet = quiet {
            quiet.tap()
        } else {
            safari.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.01)).tap()
        }
        sleep(1)
    }

    func welcomeChoice(_ name: String) -> XCUIElement {
        let kinds = NSPredicate(format: "elementType == %d OR elementType == %d",
                                XCUIElement.ElementType.switch.rawValue, XCUIElement.ElementType.button.rawValue)
        return web.descendants(matching: .any).matching(
            NSCompoundPredicate(andPredicateWithSubpredicates: [kinds, label([name], exactly: true)])).firstMatch
    }

    /// The home screen in English (IAST), whatever state an earlier step left: the welcome sheet answered, back to
    /// home, English chosen.
    func englishHome() {
        let english = welcomeChoice("English")
        if english.waitForExistence(timeout: 2) {
            note("welcome sheet", "still open at the start of this step: answered English")
            english.tap()
            sleep(1)
        }
        goBackHome()
        if !pageText(Self.titleEnglish).exists {
            note("rendering", "not English at the start of this step: English chosen in the settings")
            chooseScript("English")
        }
        XCTAssertTrue(pageText(Self.titleEnglish).waitForExistence(timeout: 10), "the home screen in English")
    }

    /// What only the home screen shows: the number box (after the redesign) or the search button (before).
    var homeShown: XCUIElement {
        let box = web.textFields.matching(label(Self.gotoLabel)).firstMatch
        return box.exists ? box : web.buttons.matching(label(Self.searchPlaceholder)).firstMatch
    }

    /// A tab of the bottom bar (after the redesign): the lowest link with one of `labels` as its whole name.
    func tab(_ labels: [String]) -> XCUIElement? {
        web.links.matching(label(labels, exactly: true)).allElementsBoundByIndex
            .filter { $0.exists && $0.isHittable }.max { $0.frame.midY < $1.frame.midY }
    }

    func goBackHome() {
        for _ in 0..<5 {
            if homeShown.exists && homeShown.isHittable { return }
            let back = web.buttons.matching(label(Self.back, exactly: true)).firstMatch
            if let home = tab(Self.tabHome) {
                home.tap()
            } else if back.exists && back.isHittable {
                back.tap()
            } else if let safariBack = safariButton(["Back"]) {
                // the Search screen while its field has the keyboard: no Back of its own, and the bar steps aside
                safariBack.tap()
            } else {
                break
            }
            _ = homeShown.waitForExistence(timeout: 3)
        }
        XCTAssertTrue(homeShown.waitForExistence(timeout: 10), "the home screen")
    }

    /// Types `query` into the page's search and opens the result that contains `opening`.
    func search(_ query: String, opening: String) {
        let kinds = NSPredicate(format: "elementType == %d OR elementType == %d",
                                XCUIElement.ElementType.searchField.rawValue, XCUIElement.ElementType.textField.rawValue)
        // the search field, never Home's number box (also a text field)
        let field = web.descendants(matching: .any).matching(
            NSCompoundPredicate(andPredicateWithSubpredicates: [kinds, label(Self.searchPlaceholder)])).firstMatch
        for _ in 0..<3 {
            if let open = tab(Self.tabSearch) {
                open.tap()
            } else {
                let open = web.buttons.matching(label(Self.searchPlaceholder)).firstMatch
                if open.exists && open.isHittable { open.tap() }
            }
            if field.waitForExistence(timeout: 5) { break }
        }
        XCTAssertTrue(field.exists, "the search field")
        field.tap()
        if let tip = outsidePage(["Continue"], type: .button).first(where: { $0.isHittable }) { tip.tap() }
        // after the redesign the Search screen keeps the last query (run 47947800180 typed "bhor bhayo" after the
        // one test03 left, and found nothing): clear it first
        let left = (field.value as? String) ?? ""
        if !left.isEmpty && left != field.placeholderValue {
            note("search field", "held '\(left)' before typing: cleared")
            // the caret to the end of the text (a tap near the field's right edge), then one delete per character
            field.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
            field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: left.count + 2))
            let now = (field.value as? String) ?? ""
            XCTAssertTrue(now.isEmpty || now == field.placeholderValue, "the search field cleared: '\(now)'")
        }
        field.typeText(query)
        let result = web.links.matching(NSPredicate(format: "label CONTAINS %@", opening)).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 15), "a result with '\(opening)'")
        screenshot("search results for '\(query)'")
        result.tap()
    }

    func openPada1() {
        goBackHome()
        search("bhor bhayo", opening: "bhora bhayo bhāva")
        XCTAssertTrue(pageText(Self.pada1SecondLine).waitForExistence(timeout: 10), "pada 1")
    }

    func openPageShareSheet() {
        // the pada's Share button: in the top bar before the redesign, under the pada's title after it
        let share = web.buttons.matching(label(["Share"], exactly: true)).firstMatch
        XCTAssertTrue(share.waitForExistence(timeout: 10), "the reader's Share button")
        share.tap()
        XCTAssertTrue(web.buttons.matching(label(["WhatsApp, Messages"])).firstMatch.waitForExistence(timeout: 10),
                      "the page's share sheet")
    }

    /// Chooses a rendering in the settings ("Read in", the upper of the two rows), then goes back: after the
    /// redesign with Safari's Back from the Settings page, before it with the sheet's Close button.
    func chooseScript(_ name: String) {
        if let settingsTab = tab(Self.tabSettings) {
            settingsTab.tap()
            let page = web.descendants(matching: .any).matching(label(Self.readIn, exactly: true)).firstMatch
            XCTAssertTrue(page.waitForExistence(timeout: 10), "the Settings page")
            var choice: XCUIElement?
            waitUntil(10, "\(name) on the Settings page") {
                choice = web.descendants(matching: .any).matching(label([name], exactly: true)).allElementsBoundByIndex
                    .filter { $0.exists && $0.isHittable }.min { $0.frame.minY < $1.frame.minY }
                return choice != nil
            }
            choice?.tap()
            sleep(1)
            screenshot("settings, \(name)")
            let back = safariButton(["Back"])
            XCTAssertNotNil(back, "Safari's Back button")
            back?.tap()
            waitUntil(10, "back from the Settings page") { !page.exists }
            sleep(1)
            return
        }
        let settings = web.buttons.matching(label(Self.settings, exactly: true)).firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 10), "the settings button")
        settings.tap()
        var choice: XCUIElement?
        waitUntil(10, "\(name) in the settings") {
            choice = web.descendants(matching: .any).matching(label([name], exactly: true)).allElementsBoundByIndex
                .filter { $0.exists && $0.isHittable }.min { $0.frame.minY < $1.frame.minY }
            return choice != nil
        }
        choice?.tap()
        sleep(1)
        screenshot("settings, \(name)")
        let close = web.buttons.matching(label(Self.close, exactly: true)).firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5), "the sheet's close button")
        close.tap()
        sleep(1)
    }

    /// The sentence of About's "Offline use" that says whether this device holds the offline copy.
    func offlineState(in page: XCUIElement) -> String {
        let state = page.descendants(matching: .any)
            .matching(label(["The book is saved on this device", "not saved for offline use"])).firstMatch
        return state.exists ? state.label : "no offline state shown"
    }

    /// A text of the page (not the web area itself, whose label is the document's title).
    func pageText(_ text: String) -> XCUIElement {
        web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    func lowestButton(_ texts: [String], exactly: Bool = false) -> XCUIElement? {
        web.buttons.matching(label(texts, exactly: exactly)).allElementsBoundByIndex
            .filter { $0.exists && $0.isHittable }.max { $0.frame.midY < $1.frame.midY }
    }

    // MARK: The system share sheet

    static let shareSheetLabels = ["Copy", "Save Image", "Save to Files", "AirDrop", "Messages", "Mail", "Print",
                                   "Edit Actions…", "Edit Actions...", "Add to Home Screen", "Add to Reading List",
                                   "Add Bookmark", "Find on Page"]

    /// Waits until Safari shows the iOS share sheet (one of its labels outside the page).
    func shareSheetShows(within timeout: TimeInterval) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        repeat {
            if !outsidePage(Self.shareSheetLabels).isEmpty { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        } while Date() < end
        return false
    }

    func closeShareSheet() {
        if let close = outsidePage(["Close", "Cancel"], type: .button).first(where: { $0.isHittable }) {
            close.tap()
        } else {
            safari.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.04)).tap()
        }
        sleep(2)
        if !outsidePage(["Copy", "AirDrop"]).filter({ $0.isHittable }).isEmpty {
            safari.swipeDown(velocity: .fast)
            sleep(1)
        }
        XCTAssertTrue(outsidePage(["Copy", "AirDrop"]).filter { $0.isHittable }.isEmpty, "the share sheet closed")
    }

    // MARK: Finding things

    /// Safari's own elements (not the page's) with one of `labels`.
    func outsidePage(_ labels: [String], type: XCUIElement.ElementType = .any) -> [XCUIElement] {
        safari.descendants(matching: type).matching(label(labels, exactly: true)).allElementsBoundByIndex
            .filter { $0.exists && !isInPage($0) }
    }

    func safariButton(_ labels: [String]) -> XCUIElement? {
        for name in labels {
            let found = safari.buttons.matching(NSPredicate(format: "label ==[c] %@ OR identifier ==[c] %@", name, name))
                .allElementsBoundByIndex.first { $0.exists && $0.isHittable && !isInPage($0) }
            if let found = found { return found }
        }
        return nil
    }

    /// Whether an element belongs to the page rather than to Safari: the page's own element of that type and label
    /// has the same frame.
    func isInPage(_ element: XCUIElement) -> Bool {
        guard web.exists else { return false }
        let frame = element.frame
        return web.descendants(matching: element.elementType)
            .matching(NSPredicate(format: "label == %@", element.label)).allElementsBoundByIndex
            .contains { $0.frame == frame }
    }

    func label(_ texts: [String], exactly: Bool = false) -> NSPredicate {
        NSCompoundPredicate(orPredicateWithSubpredicates: texts.map {
            exactly ? NSPredicate(format: "label ==[c] %@", $0) : NSPredicate(format: "label CONTAINS[c] %@", $0)
        })
    }

    func waitUntil(_ timeout: TimeInterval, _ message: String, _ condition: () -> Bool) {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if condition() { return }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        XCTAssertTrue(condition(), message)
    }

    // MARK: Evidence

    private var testName: String {
        name.components(separatedBy: " ").last?.trimmingCharacters(in: CharacterSet(charactersIn: "]")) ?? name
    }

    func screenshot(_ title: String) {
        shotNumber += 1
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = String(format: "%@ %02d %@", testName, shotNumber, title)
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// An application's element tree, attached as text.
    func tree(_ title: String, of application: XCUIApplication) {
        let attachment = XCTAttachment(string: application.debugDescription)
        attachment.name = "\(testName) tree \(title)"
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    func note(_ title: String, _ text: String) {
        print("YM: \(title): \(text)")
        let attachment = XCTAttachment(string: text)
        attachment.name = "\(testName) note \(title)"
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
