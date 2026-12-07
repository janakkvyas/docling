import UIKit
import XCTest

/// Labels of the page in its three interface languages (web/js/i18n.js: Gujarati, Hindi, English).
enum L {
    static let bookTitle = ["યશોગાન", "यशोगान", "Yashogaan", "Yashogan"]
    /// The search field's name (its aria-label, searchLabel) on the Search screen.
    static let searchPlaceholder = ["પદ શોધો", "पद खोजें", "Search padas"]
    /// The four tabs of the bottom bar (tabHome, tabSearch, tabFavs, tabSettings). The Gujarati word for Favourites
    /// is also the pada's Favourite button: a tab is a link, that button is not.
    static let tabHome = ["મુખ્ય", "मुख्य", "Home"]
    static let tabSearch = ["શોધો", "खोजें", "Search"]
    static let tabFavs = ["પસંદ", "पसंदीदा", "Favourites"]
    static let tabSettings = ["સેટિંગ", "सेटिंग", "Settings"]
    /// Home's "Go to pada number" box (gotoLabel, its aria-label) and its button (gotoBtn).
    static let gotoLabel = ["પદ નંબર", "पद संख्या", "Pada number"]
    static let gotoButton = ["ખોલો", "खोलें", "Open"]
    /// The heading of the Settings page's first section (script), which only that page shows.
    static let readIn = ["લિપિ", "लिपि", "Read in"]
    /// The Poets row on Home (poets).
    static let poets = ["કવિ", "कवि", "Poets"]
    /// The pada's three buttons under its title (favShort, share, textSizeBtn).
    static let favourite = ["પસંદ", "पसंद", "Favourite"]
    static let textSize = ["અક્ષર કદ", "अक्षर आकार", "Text size"]
    /// The message after the Favourite button (favAdded).
    static let favAdded = ["પસંદમાં ઉમેર્યું", "पसंदीदा में जोड़ा", "Added to favourites"]
    /// The empty Favourites screen (favEmpty).
    static let favEmpty = ["હજુ કોઈ પદ પસંદમાં નથી", "अभी कोई पद पसंदीदा में नहीं है", "No favourites yet"]
    static let share = ["મોકલો", "भेजें", "Share"]
    static let asTextSub = ["વોટ્સએપ", "व्हाट्सऐप", "WhatsApp"]
    static let asImage = ["ચિત્ર રૂપે", "चित्र के रूप में", "As image"]
    static let copySub = ["ક્લિપબોર્ડમાં", "क्लिपबोर्ड में", "to the clipboard"]
    static let save = ["સાચવો", "सहेजें", "Save"]
    static let saved = ["ચિત્ર સાચવ્યું", "चित्र सहेजा गया", "Image saved"]
    static let copied = ["નકલ થઈ ગઈ", "कॉपी हो गया", "Copied"]
    static let back = ["પાછા", "वापस", "Back"]
    static let close = ["બંધ કરો", "बंद करें", "Close"]
    /// The first line of pada 1 as the search results and the reader show it in each script.
    static let pada1FirstLine = ["ભોર ભયો", "भोर भयो", "Bhor bhayo"]
    /// Words of its second line.
    static let pada1SecondLine = ["હે રસના", "हे रसना", "He rasna"]
    /// The link to the next pada at the end of the reader (a large button with the next pada's number and line).
    static let nextPada = ["આગલું પદ", "अगला पद", "Next pada"]
    /// The page's message for a failed action (onAndroidResult with ok false).
    static let failed = ["થઈ શક્યું નહીં", "नहीं हो सका", "That did not work"]
    /// Words of the page's message when Photos access is refused (i18n key photosDenied).
    static let photosDenied = ["પરવાનગી બંધ છે", "अनुमति बंद है", "Photos access is off"]

    /// The welcome sheet: its title, and its four choices by their accessible names (SCRIPTS in web/js/app.js),
    /// in the order an English device shows them.
    static let welcomeTitle = ["પુસ્તક કેવી રીતે વાંચશો?", "पुस्तक कैसे पढ़ेंगे?", "How would you like to read?"]
    static let welcomeChoices = ["English", "Hinglish", "ગુજરાતી", "हिन्दी"]
    /// The book's title on the home screen in each rendering, by the choice's name. Computed from the book's data
    /// with lib/translit.js (see EnglishReaderUITests) and checked in a browser; the page capitalises the title in
    /// the two Roman renderings (cvName in web/js/app.js).
    static let titles = ["ગુજરાતી": "શ્રી વલ્લભ યશોગાન માધુરી", "हिन्दी": "श्री वल्लभ यशोगान माधुरी",
                         "English": "Śrī Vallabha Yaśogāna Mādhurī", "Hinglish": "Shri Vallabh Yashogaan Maadhuri"]

    /// `--paper` of the page's themes (web/css/app.css), as 0...255 components.
    static let paperLight: (r: CGFloat, g: CGFloat, b: CGFloat) = (0xFF, 0xFC, 0xF6)
    static let paperSepia: (r: CGFloat, g: CGFloat, b: CGFloat) = (0xF5, 0xEA, 0xD3)
    static let paperNight: (r: CGFloat, g: CGFloat, b: CGFloat) = (0x14, 0x10, 0x0D)
    /// `--tabs`, the bottom bar, which reaches down under the home indicator.
    static let tabsLight: (r: CGFloat, g: CGFloat, b: CGFloat) = (0xFF, 0xFF, 0xFF)
    static let tabsNight: (r: CGFloat, g: CGFloat, b: CGFloat) = (0x1D, 0x18, 0x14)
}

/// Common steps of the UI tests: a fresh start of the real app, and finding the page's elements in any of its
/// three languages.
class PageTestCase: XCTestCase {
    var app: XCUIApplication!
    private var shotNumber = 0

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        // a clean start every time: no saved settings, favourites or first-launch choices (debug builds only)
        app.launchEnvironment["YM_UITEST_RESET"] = "1"
    }

    override func tearDownWithError() throws {
        if let run = testRun, run.failureCount > 0 || run.unexpectedExceptionCount > 0 {
            screenshot("failure")
            let tree = XCTAttachment(string: app.debugDescription)
            tree.name = "\(name) element tree at failure"
            tree.lifetime = .keepAlways
            add(tree)
        }
        app.terminate()
    }

    // MARK: Launch

    /// A fresh start (data cleared): the welcome sheet must show, and one tap on `choice` must close it and
    /// switch the page to that rendering.
    func launch(appearance: String? = nil, choose choice: String = "ગુજરાતી") {
        if let appearance = appearance { app.launchEnvironment["YM_UITEST_APPEARANCE"] = appearance }
        XCUIDevice.shared.orientation = .portrait
        app.launch()
        answerWelcome(choice)
    }

    /// The first-launch welcome sheet: it must appear with its four choices; one tap on `choice` closes it, the
    /// home screen shows, and the book's title is in the chosen rendering.
    func answerWelcome(_ choice: String) {
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 30), "the web view")
        let choices = L.welcomeChoices.map { welcomeChoice($0) }
        waitUntil(30, "the welcome sheet with its four choices") { choices.allSatisfy { $0.exists } }
        // The sheet is in the element tree before the page has painted it: the iPad's first screenshot showed only
        // the paper colour and the loading spinner (run 47811561053). Wait until it can be tapped, and a moment more.
        waitUntil(10, "the welcome sheet on screen") { choices.allSatisfy { $0.isHittable } && text(L.welcomeTitle).exists }
        sleep(2)
        screenshot("welcome")
        let button = welcomeChoice(choice)
        button.tap()
        // While the sheet is open the page marks it aria-modal and the home screen behind it is not in the
        // element tree: the number box appears only once the sheet has closed.
        XCTAssertTrue(homeScreen.waitForExistence(timeout: 10), "the home screen after one tap on \(choice)")
        waitUntil(5, "the welcome sheet closed after one tap") { !L.welcomeChoices.contains { welcomeChoice($0).exists } }
        guard let title = L.titles[choice] else { return XCTFail("no title known for \(choice)") }
        XCTAssertTrue(exactText(title).waitForExistence(timeout: 10), "the title in \(choice): \(title)")
    }

    /// After a restart with the page's data kept: the home screen, and no welcome sheet.
    func arriveHomeWithoutWelcome() {
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 30), "the web view")
        XCTAssertTrue(homeScreen.waitForExistence(timeout: 30), "the home screen")
        sleep(1)
        XCTAssertFalse(L.welcomeChoices.contains { welcomeChoice($0).exists }, "the welcome sheet after a restart")
        XCTAssertFalse(text(L.welcomeTitle).exists,
                       "the welcome sheet's title after a restart")
    }

    /// A choice of the welcome sheet by its label (ગુજરાતી, हिन्दी, English, Hinglish): a toggle button, which the
    /// accessibility tree calls a switch.
    func welcomeChoice(_ label: String) -> XCUIElement {
        let kinds = NSPredicate(format: "elementType == %d OR elementType == %d",
                                XCUIElement.ElementType.switch.rawValue, XCUIElement.ElementType.button.rawValue)
        return app.webViews.firstMatch.descendants(matching: .any).matching(
            NSCompoundPredicate(andPredicateWithSubpredicates: [kinds, predicate([label], exactly: true)])).firstMatch
    }

    // MARK: Finding things

    /// What only the home screen shows: the "Go to pada number" box (a text field with the number pad).
    var homeScreen: XCUIElement {
        app.webViews.firstMatch.textFields.matching(predicate(L.gotoLabel)).firstMatch
    }

    /// A tab of the bottom bar: the lowest link with one of `labels` as its whole name.
    func tab(_ labels: [String]) -> XCUIElement? {
        app.webViews.firstMatch.links.matching(predicate(labels, exactly: true)).allElementsBoundByIndex
            .filter { $0.exists }.max { $0.frame.midY < $1.frame.midY }
    }

    /// The bottom bar itself (the nav element named after its four tabs). Its tabs fill it, icon and word, but the
    /// accessibility tree gives each tab only the frame of its word (23 points high on an iPhone), so the bar is
    /// what tells where a tap lands on a tab.
    var bottomBar: XCUIElement? {
        let names = zip(L.tabHome, L.tabSearch).map { NSPredicate(format: "label BEGINSWITH %@", "\($0), \($1)") }
        return app.webViews.firstMatch.otherElements.matching(NSCompoundPredicate(orPredicateWithSubpredicates: names))
            .allElementsBoundByIndex.filter { $0.exists }.max { $0.frame.minY < $1.frame.minY }
    }

    /// Scrolls the page until `element` lies above the bottom bar, so that a tap on it reaches it and not a tab
    /// (run 47902836841: "Poets" low on the English Home screen took the iPhone's tap to the Search tab, "First
    /// lines" the iPad's to Favourites). A slow drag, which does not fling the page past the element.
    func bringAboveBottomBar(_ element: XCUIElement) {
        let window = app.windows.firstMatch
        for _ in 0..<4 {
            guard let bar = bottomBar, element.frame.maxY > bar.frame.minY - 8 else { return }
            window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
                .press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)),
                       withVelocity: .slow, thenHoldForDuration: 0.3)
            sleep(1)
        }
        if let bar = bottomBar {
            XCTAssertLessThanOrEqual(element.frame.maxY, bar.frame.minY - 8, "\(element.label) above the bottom bar")
        }
    }

    /// A tap at a point of the screen, in points from the window's top left corner.
    func tapScreen(x: CGFloat, y: CGFloat) {
        app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)).tap()
    }

    /// Taps a tab of the bottom bar.
    func openTab(_ labels: [String]) {
        var found: XCUIElement?
        waitUntil(10, "the tab \(labels.last ?? "") in the bottom bar") {
            found = tab(labels)
            return found?.isHittable == true
        }
        found?.tap()
    }

    /// The pada's Favourite button: a toggle button (aria-pressed), which the accessibility tree may call a switch;
    /// never the Favourites tab, a link with the same Gujarati word.
    func favouriteButton() -> XCUIElement {
        let kinds = NSPredicate(format: "elementType == %d OR elementType == %d",
                                XCUIElement.ElementType.switch.rawValue, XCUIElement.ElementType.button.rawValue)
        return app.webViews.firstMatch.descendants(matching: .any).matching(
            NSCompoundPredicate(andPredicateWithSubpredicates: [kinds, predicate(L.favourite, exactly: true)])).firstMatch
    }

    /// The first element of `type` whose label contains any of `texts`.
    func element(_ type: XCUIElement.ElementType, containing texts: [String]) -> XCUIElement {
        app.webViews.firstMatch.descendants(matching: type).matching(predicate(texts)).firstMatch
    }

    /// Any element of the page that shows one of `texts`.
    func text(_ texts: [String]) -> XCUIElement {
        app.webViews.firstMatch.descendants(matching: .any).matching(predicate(texts)).firstMatch
    }

    /// An element whose label contains `text` with its case and marks exactly as given (śrī is not Śrī).
    func exactText(_ text: String) -> XCUIElement {
        app.webViews.firstMatch.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// The lowest hittable button labelled with one of `texts` (the one in a bottom sheet, when the top bar has
    /// a button with the same name).
    func lowestButton(_ texts: [String], exactly: Bool = false) -> XCUIElement? {
        let query = app.webViews.firstMatch.buttons.matching(predicate(texts, exactly: exactly))
        return query.allElementsBoundByIndex.filter { $0.exists && $0.isHittable }.max { $0.frame.midY < $1.frame.midY }
    }

    func predicate(_ texts: [String], exactly: Bool = false) -> NSPredicate {
        let parts = texts.map { text -> NSPredicate in
            exactly ? NSPredicate(format: "label ==[c] %@", text) : NSPredicate(format: "label CONTAINS[c] %@", text)
        }
        return NSCompoundPredicate(orPredicateWithSubpredicates: parts)
    }

    func waitUntil(_ timeout: TimeInterval, _ message: String, _ condition: () -> Bool) {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if condition() { return }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        XCTAssertTrue(condition(), message)
    }

    // MARK: Steps

    /// The Search screen's field (not Home's number box, also a text field).
    var searchField: XCUIElement {
        let kinds = NSPredicate(format: "elementType == %d OR elementType == %d",
                                XCUIElement.ElementType.searchField.rawValue, XCUIElement.ElementType.textField.rawValue)
        return app.webViews.firstMatch.descendants(matching: .any).matching(
            NSCompoundPredicate(andPredicateWithSubpredicates: [kinds, predicate(L.searchPlaceholder)])).firstMatch
    }

    /// Opens the search from the Search tab of the bottom bar and types `query`.
    func search(_ query: String) {
        let field = searchField
        // the first tap right after launch can come before the page listens: tap again if nothing happened
        for _ in 0..<3 {
            if let open = tab(L.tabSearch), open.isHittable { open.tap() }
            if field.waitForExistence(timeout: 5) { break }
        }
        XCTAssertTrue(field.exists, "the search field")
        field.tap()
        dismissKeyboardTip()
        field.typeText(query)
    }

    /// Searches for pada 1 by its first words typed in Roman letters and opens it from the results. The texts to
    /// look for depend on the rendering on screen (the defaults cover Gujarati, Hindi and Hinglish).
    func openPada1(firstLine: [String] = L.pada1FirstLine, secondLine: [String] = L.pada1SecondLine) {
        search("bhor bhayo")
        let result = app.webViews.firstMatch.links.matching(predicate(firstLine)).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 15), "pada 1 among the results")
        screenshot("search results")
        result.tap()
        XCTAssertTrue(text(secondLine).waitForExistence(timeout: 10), "the text of pada 1")
    }

    /// The Home tab of the bottom bar until the home screen shows (while the bar has stepped aside for the
    /// keyboard: the page's Back button, or the edge swipe on the Search screen, which has no Back button).
    func goBackHome() {
        let home = homeScreen
        for _ in 0..<4 {
            if home.exists && home.isHittable { break }
            let back = app.webViews.firstMatch.buttons.matching(predicate(L.back, exactly: true)).firstMatch
            if let homeTab = tab(L.tabHome), homeTab.isHittable {
                homeTab.tap()
            } else if back.exists && back.isHittable {
                back.tap()
            } else {
                // the Search screen while its field has the keyboard: no Back button, and the bar steps aside
                swipeFromLeftEdge()
            }
            _ = home.waitForExistence(timeout: 3)
        }
        XCTAssertTrue(home.waitForExistence(timeout: 5), "back on the home screen")
    }

    /// Opens the Settings page from the bottom bar, taps the topmost element labelled `name` (in "Read in" when the
    /// name is a rendering, the row above "Also show under each line"), photographs the page and goes back to the
    /// screen it was opened from with a swipe from the left edge (the app's own Back).
    func chooseInSettings(_ name: String) {
        openSettings()
        var choice: XCUIElement?
        waitUntil(10, "\(name) in the settings") {
            choice = app.webViews.firstMatch.descendants(matching: .any).matching(predicate([name], exactly: true))
                .allElementsBoundByIndex.filter { $0.exists }.min { $0.frame.minY < $1.frame.minY }
            return choice != nil
        }
        // a button behind the bottom bar would give the tap to a tab: bring it above the bar first
        if let button = choice { bringAboveBottomBar(button) }
        choice?.tap()
        sleep(1)
        screenshot("settings, \(name) chosen")
        leaveSettings()
    }

    func openSettings() {
        openTab(L.tabSettings)
        XCTAssertTrue(settingsPage.waitForExistence(timeout: 10), "the Settings page")
    }

    /// What only the Settings page shows: the heading of its first section (and its group of four buttons).
    var settingsPage: XCUIElement {
        app.webViews.firstMatch.descendants(matching: .any).matching(predicate(L.readIn, exactly: true)).firstMatch
    }

    /// Back from the Settings page (which has no Back button of its own) with the edge swipe.
    func leaveSettings() {
        swipeFromLeftEdge()
        waitUntil(10, "back from the Settings page") { !settingsPage.exists }
    }

    /// A swipe from the left edge of the screen: the app's Back (it asks the page, window.onAndroidBack).
    func swipeFromLeftEdge() {
        let window = app.windows.firstMatch
        let start = window.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
        let end = window.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: end)
    }

    /// The close button of the page's open sheet (the top bar has none).
    func closePageSheet() {
        let close = app.webViews.firstMatch.buttons.matching(predicate(L.close, exactly: true)).firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5), "the sheet's close button")
        close.tap()
        waitUntil(5, "the sheet closes") { !close.exists }
    }

    /// The system keyboard's one-time "slide to type" introduction, if it shows.
    func dismissKeyboardTip() {
        let tip = app.buttons.matching(NSPredicate(format: "label == 'Continue'")).firstMatch
        if tip.waitForExistence(timeout: 2) && tip.isHittable { tip.tap() }
    }

    /// Opens the page's share sheet from the pada's Share button (under its title).
    func openPageShareSheet() {
        let share = app.webViews.firstMatch.buttons.matching(predicate(L.share, exactly: true)).firstMatch
        XCTAssertTrue(share.waitForExistence(timeout: 10), "the share button of the reader")
        share.tap()
        XCTAssertTrue(element(.button, containing: L.asTextSub).waitForExistence(timeout: 10), "the page's share sheet")
    }

    // MARK: The system share sheet

    /// Labels that only the system share sheet shows.
    static let shareSheetLabels = ["Copy", "Save Image", "Save to Files", "AirDrop", "Messages", "Mail", "Print",
                                   "Edit Actions…", "Edit Actions..."]

    func systemShareSheet() -> XCUIElement {
        app.descendants(matching: .any).matching(predicate(PageTestCase.shareSheetLabels, exactly: true)).firstMatch
    }

    /// Closes the system share sheet: its Close button if it has one, else a tap above the sheet, else a swipe.
    func closeSystemShareSheet() {
        let close = app.buttons.matching(predicate(["Close", "Cancel"], exactly: true)).firstMatch
        if close.exists && close.isHittable {
            close.tap()
        } else {
            app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.04)).tap()
        }
        let end = Date().addingTimeInterval(4)
        while Date() < end && systemShareSheet().exists { RunLoop.current.run(until: Date().addingTimeInterval(0.25)) }
        if systemShareSheet().exists { app.swipeDown(velocity: .fast) }
        waitUntil(10, "the share sheet closes") { !systemShareSheet().exists }
    }

    // MARK: Evidence

    func screenshot(_ title: String) {
        shotNumber += 1
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = String(format: "%@ %02d %@", name.components(separatedBy: " ").last?
            .trimmingCharacters(in: CharacterSet(charactersIn: "]")) ?? name, shotNumber, title)
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// The colour of the screen at a point given as fractions of its width and height, as 0...255 components.
    /// A screenshot without a bitmap fails the test.
    func pixel(_ image: UIImage, x: CGFloat, y: CGFloat) throws -> (r: CGFloat, g: CGFloat, b: CGFloat) {
        let cg = try XCTUnwrap(image.cgImage, "the screenshot has no bitmap")
        let px = min(cg.width - 1, max(0, Int(CGFloat(cg.width) * x)))
        let py = min(cg.height - 1, max(0, Int(CGFloat(cg.height) * y)))
        var data = [UInt8](repeating: 0, count: 4)
        let drawn = data.withUnsafeMutableBytes { bytes -> Bool in
            guard let context = CGContext(data: bytes.baseAddress, width: 1, height: 1, bitsPerComponent: 8,
                                          bytesPerRow: 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            context.draw(cg, in: CGRect(x: -px, y: py - cg.height + 1, width: cg.width, height: cg.height))
            return true
        }
        XCTAssertTrue(drawn, "the pixel could not be read")
        return (CGFloat(data[0]), CGFloat(data[1]), CGFloat(data[2]))
    }

    /// Asserts that the screen at (x, y) shows `expected` (0...255 components) within `tolerance` per component.
    func assertColour(_ image: UIImage, x: CGFloat, y: CGFloat, is expected: (r: CGFloat, g: CGFloat, b: CGFloat),
                      tolerance: CGFloat = 10, _ what: String) throws {
        let c = try pixel(image, x: x, y: y)
        let off = max(abs(c.r - expected.r), abs(c.g - expected.g), abs(c.b - expected.b))
        XCTAssertLessThanOrEqual(off, tolerance, "\(what): got \(c), expected \(expected)")
    }

    /// Relative brightness, 0 (black) to 1 (white), of 0...255 components.
    func brightness(_ c: (r: CGFloat, g: CGFloat, b: CGFloat)) -> CGFloat {
        (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255
    }
}
