import XCTest

/// The published web site (https://yashogan-madhuri.pages.dev) in the simulator's real Safari, the way a reader on an
/// iPhone uses it, including Add to Home Screen. Run only by .github/workflows/yashogan-safari.yml: it needs the
/// network and the environment variable YM_SAFARI=1 (passed as TEST_RUNNER_YM_SAFARI=1 to xcodebuild); the
/// yashogan-ios workflow skips this class.
///
/// Each test is one step of that workflow, run by its own xcodebuild call after `xcrun simctl openurl` has opened the
/// page in Safari, so a step that fails leaves the others' screenshots. The tests do not open the address
/// themselves: they bring Safari forward and work from what is on screen. Safari keeps the site's storage between
/// steps (the welcome sheet is answered once, in test01).
final class SafariUITests: XCTestCase {
    static let site = "yashogan-madhuri.pages.dev"
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private var shotNumber = 0
    /// The app whose element tree is attached when a step fails (Safari, or the Home Screen app in test07).
    private var current: XCUIApplication?

    // The page's texts (web/js/i18n.js) and the expected renderings, computed with lib/translit.js as described in
    // EnglishReaderUITests.
    static let titleEnglish = "Śrī Vallabha Yaśogāna Mādhurī"
    static let titleGujarati = "શ્રી વલ્લભ યશોગાન માધુરી"
    static let pada1FirstLine = "bhora bhayo bhāva so le śrī vallabha nāma"
    static let pada1SecondLine = "he rasanā tu ora vṛthā bake kyo nikāma"
    static let pada1GujaratiSecond = "હે રસના તુ ઓર"
    static let settings = ["Reading settings", "વાંચન સેટિંગ", "पढ़ने की सेटिंग"]
    static let close = ["Close", "બંધ કરો", "बंद करें"]
    static let back = ["Back", "પાછા", "वापस"]
    static let searchPlaceholder = ["Search padas", "પદ શોધો", "पद खोजें"]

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
            tree("at failure", of: current ?? safari)
        }
    }

    // MARK: a. the page loads; English; Gujarati

    /// First visit: the welcome sheet with its four choices (English highlighted, the simulator being in English),
    /// English chosen, the home screen's title in IAST.
    func test01FirstVisitWelcomeEnglish() {
        bringSafariForward()
        let choices = ["English", "Hinglish", "ગુજરાતી", "हिन्दी"].map { welcomeChoice($0) }
        waitUntil(90, "the welcome sheet with four choices") { choices.allSatisfy { $0.exists } }
        screenshot("welcome sheet")
        let values = choices.map { "\($0.label)=\(String(describing: $0.value))" }
        note("welcome choices", values.joined(separator: "\n"))
        let english = choices[0]
        if let value = english.value as? String, !value.isEmpty {
            XCTAssertEqual(value, "1", "English is the highlighted choice: \(values)")
        }
        english.tap()
        XCTAssertTrue(pageText(Self.titleEnglish).waitForExistence(timeout: 15), "the title in IAST")
        sleep(2) // the bundled font is swapped in when it has loaded
        screenshot("home in English (IAST title, serif)")
        tree("home in English", of: safari)
    }

    /// Gujarati from the reading settings: the title and pada 1 in the bundled Noto Serif Gujarati; then English again.
    func test02Gujarati() {
        bringSafariForward()
        answerWelcomeIfShown()
        waitForHome()
        chooseScript("ગુજરાતી")
        XCTAssertTrue(pageText(Self.titleGujarati).waitForExistence(timeout: 10), "the title in Gujarati")
        sleep(1)
        screenshot("home in Gujarati")
        search("bhor bhayo", opening: "ભોર ભયો ભાવ સો લે")
        XCTAssertTrue(pageText(Self.pada1GujaratiSecond).waitForExistence(timeout: 10), "pada 1 in Gujarati")
        sleep(1)
        screenshot("pada 1 in Gujarati")
        chooseScript("English")
        XCTAssertTrue(pageText(Self.pada1SecondLine).waitForExistence(timeout: 10), "pada 1 in English again")
        screenshot("pada 1 in English")
    }

    // MARK: b. search, a pada, the guide, About

    func test03SearchPadaGuide() {
        bringSafariForward()
        answerWelcomeIfShown()
        waitForHome()
        search("bhor bhayo", opening: "bhora bhayo bhāva")
        XCTAssertTrue(pageText(Self.pada1FirstLine).waitForExistence(timeout: 10), "the first line of pada 1")
        XCTAssertTrue(pageText(Self.pada1SecondLine).exists, "the second line of pada 1")
        screenshot("pada 1")
        goBackHome()
        let guide = web.links.matching(label(["How to read the English letters"])).firstMatch
        XCTAssertTrue(guide.waitForExistence(timeout: 10), "the guide link on the home screen")
        guide.tap()
        XCTAssertTrue(pageText("Reading guide").waitForExistence(timeout: 10), "the guide's top bar")
        XCTAssertTrue(pageText("Vowels").waitForExistence(timeout: 5), "the guide's first group")
        screenshot("guide")
        web.swipeUp()
        sleep(1)
        screenshot("guide, further down")
        XCTAssertGreaterThan(web.tables.count, 0, "the guide's tables")
    }

    /// The About page: whether the page says the book is saved for offline use.
    func test04AboutOffline() {
        bringSafariForward()
        answerWelcomeIfShown()
        waitForHome()
        let about = web.links.matching(label(["About this edition"], exactly: true)).firstMatch
        XCTAssertTrue(about.waitForExistence(timeout: 10), "the About link")
        about.tap()
        let offline = pageText("Offline use")
        XCTAssertTrue(offline.waitForExistence(timeout: 10), "the Offline use section")
        for _ in 0..<6 where !offline.isHittable { web.swipeUp(); sleep(1) }
        sleep(2)
        screenshot("About, offline use")
        let state = web.staticTexts.matching(label(["The book is saved on this device", "not saved for offline use"]))
            .firstMatch
        note("About, offline state", state.exists ? state.label : "no offline state shown")
    }

    // MARK: c. sharing through navigator.share

    func test05ShareAsText() {
        bringSafariForward()
        answerWelcomeIfShown()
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
        answerWelcomeIfShown()
        openPada1()
        openPageShareSheet()
        lowestButton(["As image"])?.tap()
        waitUntil(20, "the card sheet") { lowestButton(["Save"], exactly: true) != nil }
        sleep(3) // the card is drawn on a canvas once the sheet is open
        screenshot("card sheet")
        let share = lowestButton(["Share"], exactly: true)
        XCTAssertNotNil(share, "the card sheet's Share button")
        share?.tap()
        XCTAssertTrue(shareSheetShows(within: 20), "the iOS share sheet")
        sleep(2)
        screenshot("iOS share sheet, picture")
        tree("iOS share sheet, picture", of: safari)
        let saveImage = safari.descendants(matching: .any).matching(label(["Save Image"], exactly: true)).firstMatch
        let png = safari.descendants(matching: .any).matching(label([".png", "PNG"])).firstMatch
        note("share sheet, picture", "Save Image: \(saveImage.exists); PNG label: \(png.exists ? png.label : "none")")
        XCTAssertTrue(saveImage.exists || png.exists, "the share sheet offers the picture as an image file")
        closeShareSheet()
    }

    // MARK: d. the page's install steps against Safari's own interface

    func test07InstallStepsAndSafariDialog() {
        bringSafariForward()
        answerWelcomeIfShown()
        waitForHome()
        // the page's invitation on the home screen, then its steps
        let invite = web.buttons.matching(label(["It works offline once it is on your Home Screen"])).firstMatch
        XCTAssertTrue(invite.waitForExistence(timeout: 10), "the page's invitation to add it to the Home Screen")
        screenshot("home with the invitation")
        invite.tap()
        let steps = web.staticTexts.matching(label(["Tap the", "Scroll down", "Make sure", "Share"]))
        waitUntil(10, "the page's install steps") { steps.count > 0 }
        sleep(1)
        screenshot("the page's install steps")
        note("the page's install steps", web.staticTexts.allElementsBoundByIndex.map { $0.label }.joined(separator: "\n"))
        web.buttons.matching(label(Self.close, exactly: true)).firstMatch.tap()
        sleep(1)

        // Safari's own interface: the toolbar, its menu, the share sheet, the Add to Home Screen dialog
        let dialog = openAddToHomeScreenDialog()
        XCTAssertTrue(dialog, "Safari's Add to Home Screen dialog")
        guard dialog else { return }
        recordDialog()
        let cancel = safari.buttons.matching(label(["Cancel"], exactly: true)).firstMatch
        if cancel.exists { cancel.tap() }
    }

    // MARK: e. Add to Home Screen, and the Home Screen app

    func test08AddToHomeScreenAndOpen() {
        bringSafariForward()
        answerWelcomeIfShown()
        waitForHome()
        XCTAssertTrue(openAddToHomeScreenDialog(), "Safari's Add to Home Screen dialog")
        let name = recordDialog()
        let add = safari.buttons.matching(label(["Add"], exactly: true)).firstMatch
        XCTAssertTrue(add.exists, "the dialog's Add button")
        add.tap()
        sleep(3)
        screenshot("after Add")

        XCUIDevice.shared.press(.home)
        sleep(2)
        current = springboard
        let icon = springboard.icons.matching(label([name.isEmpty ? "Yaśogāna" : name], exactly: !name.isEmpty)).firstMatch
        XCTAssertTrue(icon.waitForExistence(timeout: 10), "the icon '\(name)' on the Home Screen")
        for _ in 0..<5 where !icon.isHittable {
            springboard.swipeLeft()
            sleep(1)
        }
        screenshot("Home Screen with the icon")
        note("Home Screen icon", "label '\(icon.label)', hittable \(icon.isHittable)")
        icon.tap()
        sleep(5)
        screenshot("the Home Screen app opened")

        // the Home Screen app is its own process; find the one in front
        let candidates = ["com.apple.webapp", "com.apple.WebSheet", "com.apple.mobilesafari"]
            .map { XCUIApplication(bundleIdentifier: $0) }
        let front = candidates.first { $0.state == .runningForeground }
        note("Home Screen app process", candidates.map { "\($0.debugDescription.prefix(80)) state \($0.state.rawValue)" }
            .joined(separator: "\n") + "\nin front: \(front.map { "\($0)" } ?? "none")")
        guard let webApp = front else {
            tree("springboard after opening the icon", of: springboard)
            XCTFail("no Home Screen app process in front")
            return
        }
        current = webApp
        tree("the Home Screen app", of: webApp)
        let page = webApp.webViews.firstMatch
        let english = page.descendants(matching: .any).matching(label(["English"], exactly: true)).firstMatch
        XCTAssertTrue(english.waitForExistence(timeout: 30), "the welcome sheet again (separate storage)")
        screenshot("Home Screen app, welcome sheet")
        let address = webApp.descendants(matching: .any).matching(
            NSPredicate(format: "identifier CONTAINS[c] 'URL' OR label ==[c] 'Address'")).firstMatch
        XCTAssertFalse(address.exists, "an address bar in the Home Screen app")
        english.tap()
        XCTAssertTrue(page.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", Self.titleEnglish))
            .firstMatch.waitForExistence(timeout: 15), "the title in the Home Screen app")
        sleep(1)
        screenshot("Home Screen app, home in English")
        let about = page.links.matching(label(["About this edition"], exactly: true)).firstMatch
        if about.waitForExistence(timeout: 5) {
            about.tap()
            let offline = page.descendants(matching: .any).matching(label(["Offline use"], exactly: true)).firstMatch
            if offline.waitForExistence(timeout: 10) {
                for _ in 0..<6 where !offline.isHittable { page.swipeUp(); sleep(1) }
            }
            sleep(5) // the service worker saves the book in the background
            screenshot("Home Screen app, About, offline use")
            let state = page.staticTexts.matching(label(["The book is saved on this device", "not saved for offline use"]))
                .firstMatch
            note("Home Screen app, offline state", state.exists ? state.label : "no offline state shown")
        }
    }

    // MARK: f. dark appearance (the workflow has switched the simulator to dark)

    func test09DarkAppearance() {
        bringSafariForward()
        answerWelcomeIfShown()
        sleep(2)
        screenshot("dark, the page as opened")
        openPada1()
        sleep(1)
        screenshot("dark, pada 1")
    }

    // MARK: Safari's interface

    /// Safari's toolbar, its menu and share sheet, up to the "Add to Home Screen" dialog. Every screen is
    /// photographed and every element tree attached: iOS 26 changed Safari's toolbar.
    func openAddToHomeScreenDialog() -> Bool {
        tree("Safari with the page", of: safari)
        // the share sheet can be reached from "More" (•••, iOS 26), "Page Menu" (27), or a Share button in the bar
        let chrome = ["More", "Page Menu", "Share", "More options", "Page menu"]
        let direct = safariButton(["Share"])
        let menu = safariButton(chrome)
        note("Safari toolbar buttons", safari.buttons.allElementsBoundByIndex.filter { $0.exists && !isInPage($0) }
            .map { "'\($0.label)' id '\($0.identifier)' \($0.frame)" }.joined(separator: "\n"))
        guard let first = direct ?? menu else {
            XCTFail("no More, Page Menu or Share button in Safari's toolbar")
            return false
        }
        screenshot("Safari toolbar")
        note("Safari button tapped", "'\(first.label)' id '\(first.identifier)'")
        first.tap()
        sleep(2)
        if direct == nil {
            screenshot("Safari menu")
            tree("Safari menu", of: safari)
            let share = safari.descendants(matching: .any).matching(label(["Share"], exactly: true)).allElementsBoundByIndex
                .filter { $0.exists && $0.isHittable && !isInPage($0) }.first
            guard let share = share else {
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
            add = safari.descendants(matching: .any).matching(label(["Add to Home Screen"], exactly: true))
                .allElementsBoundByIndex.filter { $0.exists && $0.isHittable && !isInPage($0) }.first
            if add != nil { break }
            // the actions list is below the apps: scroll the sheet
            let sheet = safari.collectionViews.firstMatch.exists ? safari.collectionViews.firstMatch : safari
            sheet.swipeUp()
            sleep(1)
            screenshot("Safari share sheet, scrolled \(attempt + 1)")
        }
        guard let addButton = add else {
            tree("Safari share sheet without Add to Home Screen", of: safari)
            XCTFail("no Add to Home Screen in Safari's share sheet")
            return false
        }
        screenshot("Safari share sheet, Add to Home Screen")
        addButton.tap()
        let dialogAdd = safari.buttons.matching(label(["Add"], exactly: true)).firstMatch
        let ok = dialogAdd.waitForExistence(timeout: 10)
        sleep(1)
        screenshot("Safari Add to Home Screen dialog")
        tree("Safari Add to Home Screen dialog", of: safari)
        return ok
    }

    /// The name Safari offers and the switches of the dialog; returns the name.
    @discardableResult
    func recordDialog() -> String {
        let fields = safari.textFields.allElementsBoundByIndex.filter { $0.exists && !isInPage($0) }
        let switches = safari.switches.allElementsBoundByIndex.filter { $0.exists && !isInPage($0) }
        let name = fields.compactMap { $0.value as? String }.first { !$0.isEmpty } ?? ""
        let text = "name fields: " + fields.map { "'\($0.label)' value '\(String(describing: $0.value))'" }.joined(separator: "; ") +
            "\nswitches: " + switches.map { "'\($0.label)' value '\(String(describing: $0.value))'" }.joined(separator: "; ") +
            "\nother texts: " + safari.staticTexts.allElementsBoundByIndex.filter { $0.exists && !isInPage($0) }
            .map { $0.label }.joined(separator: " | ")
        note("Add to Home Screen dialog", text)
        print("YM: Add to Home Screen name '\(name)'")
        return name
    }

    // MARK: The page

    var web: XCUIElement { safari.webViews.firstMatch }

    /// Brings Safari forward with the page the workflow opened, past any first-run screens of Safari's own.
    func bringSafariForward() {
        safari.activate()
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 20), "Safari in front")
        let pageReady = { self.welcomeChoice("English").exists || self.web.buttons.matching(self.label(Self.searchPlaceholder)).firstMatch.exists
            || self.pageText(Self.titleEnglish).exists || self.pageText("bhora bhayo").exists }
        let firstRun = ["Continue", "Not Now", "OK", "Done", "Dismiss", "Later", "Close", "Got It"]
        let end = Date().addingTimeInterval(60)
        var tapped: [String] = []
        while Date() < end && !pageReady() {
            let button = safari.buttons.matching(label(firstRun, exactly: true)).allElementsBoundByIndex
                .first { $0.exists && $0.isHittable && !isInPage($0) }
            if let button = button, tapped.count < 6 {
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
        if !pageReady() { tree("page not ready", of: safari) }
        XCTAssertTrue(pageReady(), "the page in Safari")
    }

    func welcomeChoice(_ name: String) -> XCUIElement {
        let kinds = NSPredicate(format: "elementType == %d OR elementType == %d",
                                XCUIElement.ElementType.switch.rawValue, XCUIElement.ElementType.button.rawValue)
        return web.descendants(matching: .any).matching(
            NSCompoundPredicate(andPredicateWithSubpredicates: [kinds, label([name], exactly: true)])).firstMatch
    }

    func answerWelcomeIfShown() {
        let english = welcomeChoice("English")
        if english.waitForExistence(timeout: 2) {
            screenshot("welcome sheet (answered English)")
            english.tap()
            sleep(1)
        }
    }

    func waitForHome() {
        let home = web.buttons.matching(label(Self.searchPlaceholder)).firstMatch
        if !home.waitForExistence(timeout: 5) { goBackHome() }
        XCTAssertTrue(home.waitForExistence(timeout: 20), "the home screen")
    }

    func goBackHome() {
        let home = web.buttons.matching(label(Self.searchPlaceholder)).firstMatch
        for _ in 0..<4 {
            if home.exists && home.isHittable { return }
            let back = web.buttons.matching(label(Self.back, exactly: true)).firstMatch
            if back.exists && back.isHittable { back.tap() } else { break }
            _ = home.waitForExistence(timeout: 3)
        }
        XCTAssertTrue(home.waitForExistence(timeout: 5), "back on the home screen")
    }

    /// Types `query` into the page's search and opens the result that contains `opening`.
    func search(_ query: String, opening: String) {
        let field = web.descendants(matching: .any).matching(NSPredicate(
            format: "elementType == %d OR elementType == %d", XCUIElement.ElementType.searchField.rawValue,
            XCUIElement.ElementType.textField.rawValue)).firstMatch
        for _ in 0..<3 {
            let open = web.buttons.matching(label(Self.searchPlaceholder)).firstMatch
            if open.exists && open.isHittable { open.tap() }
            if field.waitForExistence(timeout: 5) { break }
        }
        XCTAssertTrue(field.exists, "the search field")
        field.tap()
        let tip = safari.buttons.matching(label(["Continue"], exactly: true)).firstMatch
        if tip.waitForExistence(timeout: 2) && tip.isHittable && !isInPage(tip) { tip.tap() }
        field.typeText(query)
        let result = web.links.matching(NSPredicate(format: "label CONTAINS %@", opening)).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 15), "a result with '\(opening)'")
        screenshot("search results for '\(query)'")
        result.tap()
    }

    func openPada1() {
        waitForHome()
        search("bhor bhayo", opening: "bhora bhayo bhāva")
        XCTAssertTrue(pageText(Self.pada1SecondLine).waitForExistence(timeout: 10), "pada 1")
    }

    func openPageShareSheet() {
        let share = web.buttons.matching(label(["Share"], exactly: true)).firstMatch
        XCTAssertTrue(share.waitForExistence(timeout: 10), "the reader's Share button")
        share.tap()
        XCTAssertTrue(web.buttons.matching(label(["WhatsApp, Messages"])).firstMatch.waitForExistence(timeout: 10),
                      "the page's share sheet")
    }

    /// Chooses a rendering in the reading settings ("Read in", the upper of the two rows) and closes the sheet.
    func chooseScript(_ name: String) {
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

    func pageText(_ text: String) -> XCUIElement {
        web.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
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
            let shown = safari.descendants(matching: .any).matching(label(Self.shareSheetLabels, exactly: true))
                .allElementsBoundByIndex.contains { $0.exists && !isInPage($0) }
            if shown { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        } while Date() < end
        return false
    }

    func closeShareSheet() {
        let close = safari.buttons.matching(label(["Close", "Cancel"], exactly: true)).allElementsBoundByIndex
            .first { $0.exists && $0.isHittable && !isInPage($0) }
        if let close = close {
            close.tap()
        } else {
            safari.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.04)).tap()
        }
        sleep(2)
        if safari.descendants(matching: .any).matching(label(["Copy", "AirDrop"], exactly: true)).allElementsBoundByIndex
            .contains(where: { $0.exists && $0.isHittable && !isInPage($0) }) {
            safari.swipeDown(velocity: .fast)
            sleep(1)
        }
    }

    // MARK: Finding things

    func safariButton(_ labels: [String]) -> XCUIElement? {
        for name in labels {
            let found = safari.buttons.matching(NSPredicate(format: "label ==[c] %@ OR identifier ==[c] %@", name, name))
                .allElementsBoundByIndex.first { $0.exists && $0.isHittable && !isInPage($0) }
            if let found = found { return found }
        }
        return nil
    }

    /// Whether an element belongs to the page rather than to Safari: the page's elements lie inside the web view,
    /// whose frame Safari's toolbar and sheets overlap only at its edges, so compare with the page's own elements.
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

    func screenshot(_ title: String) {
        shotNumber += 1
        let test = name.components(separatedBy: " ").last?.trimmingCharacters(in: CharacterSet(charactersIn: "]")) ?? name
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = String(format: "%@ %02d %@", test, shotNumber, title)
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// An application's element tree, attached as text (read it before changing how a step finds its element).
    func tree(_ title: String, of application: XCUIApplication) {
        let test = name.components(separatedBy: " ").last?.trimmingCharacters(in: CharacterSet(charactersIn: "]")) ?? name
        let attachment = XCTAttachment(string: application.debugDescription)
        attachment.name = "\(test) tree \(title)"
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    func note(_ title: String, _ text: String) {
        let test = name.components(separatedBy: " ").last?.trimmingCharacters(in: CharacterSet(charactersIn: "]")) ?? name
        print("YM: \(title): \(text)")
        let attachment = XCTAttachment(string: text)
        attachment.name = "\(test) note \(title)"
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
