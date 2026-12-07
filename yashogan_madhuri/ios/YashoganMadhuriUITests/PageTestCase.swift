import UIKit
import XCTest

/// Labels of the page in its three interface languages (web/js/i18n.js: Gujarati, Hindi, English).
enum L {
    static let bookTitle = ["યશોગાન", "यशोगान", "Yashogaan", "Yashogan"]
    static let searchPlaceholder = ["પદ શોધો", "पद खोजें", "Search padas"]
    static let share = ["મોકલો", "भेजें", "Share"]
    static let asTextSub = ["વોટ્સએપ", "व्हाट्सऐप", "WhatsApp"]
    static let asImage = ["ચિત્ર રૂપે", "चित्र के रूप में", "As image"]
    static let copySub = ["ક્લિપબોર્ડમાં", "क्लिपबोर्ड में", "to the clipboard"]
    static let save = ["સાચવો", "सहेजें", "Save"]
    static let saved = ["ચિત્ર સાચવ્યું", "चित्र सहेजा गया", "Image saved"]
    static let copied = ["નકલ થઈ ગઈ", "कॉपी हो गया", "Copied"]
    static let back = ["પાછા", "वापस", "Back"]
    static let settings = ["વાંચન સેટિંગ", "पढ़ने की सेटिंग", "Reading settings"]
    static let close = ["બંધ કરો", "बंद करें", "Close"]
    static let favAdd = ["પસંદમાં ઉમેરો", "पसंदीदा में जोड़ें", "Add to favourites"]
    static let favRemove = ["પસંદમાંથી કાઢો", "पसंदीदा से हटाएँ", "Remove from favourites"]
    /// The first line of pada 1 as the search results and the reader show it in each script.
    static let pada1FirstLine = ["ભોર ભયો", "भोर भयो", "Bhor bhayo"]
    /// Words of its second line.
    static let pada1SecondLine = ["હે રસના", "हे रसना", "He rasna"]
    /// The link to the next pada at the end of the reader.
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

    /// `--paper` of the page's light and night themes (web/css/app.css), as 0...255 components.
    static let paperLight: (r: CGFloat, g: CGFloat, b: CGFloat) = (0xFB, 0xF5, 0xE8)
    static let paperSepia: (r: CGFloat, g: CGFloat, b: CGFloat) = (0xF1, 0xE2, 0xC4)
    static let paperNight: (r: CGFloat, g: CGFloat, b: CGFloat) = (0x16, 0x11, 0x0E)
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
        // element tree: the search button appears only once the sheet has closed.
        XCTAssertTrue(element(.button, containing: L.searchPlaceholder).waitForExistence(timeout: 10),
                      "the home screen after one tap on \(choice)")
        waitUntil(5, "the welcome sheet closed after one tap") { !L.welcomeChoices.contains { welcomeChoice($0).exists } }
        guard let title = L.titles[choice] else { return XCTFail("no title known for \(choice)") }
        XCTAssertTrue(exactText(title).waitForExistence(timeout: 10), "the title in \(choice): \(title)")
    }

    /// After a restart with the page's data kept: the home screen, and no welcome sheet.
    func arriveHomeWithoutWelcome() {
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 30), "the web view")
        XCTAssertTrue(element(.button, containing: L.searchPlaceholder).waitForExistence(timeout: 30), "the home screen")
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

    /// Opens the search from the home screen's search button and types `query`.
    func search(_ query: String) {
        let field = app.webViews.firstMatch.descendants(matching: .any).matching(NSPredicate(
            format: "elementType == %d OR elementType == %d", XCUIElement.ElementType.searchField.rawValue,
            XCUIElement.ElementType.textField.rawValue)).firstMatch
        // the first tap right after launch can come before the page listens: tap again if nothing happened
        for _ in 0..<3 {
            let open = element(.button, containing: L.searchPlaceholder)
            if open.exists && open.isHittable { open.tap() }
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

    /// The page's Back button until the home screen shows (pada, then the search results, then home).
    func goBackHome() {
        let home = element(.button, containing: L.searchPlaceholder)
        for _ in 0..<5 {
            if home.exists && home.isHittable { break }
            let back = app.webViews.firstMatch.buttons.matching(predicate(L.back, exactly: true)).firstMatch
            if back.exists && back.isHittable { back.tap() } else { break }
            _ = home.waitForExistence(timeout: 3)
        }
        XCTAssertTrue(home.waitForExistence(timeout: 5), "back on the home screen")
    }

    /// Opens the reading settings (Aa), taps the topmost element labelled `name` (in "Read in" when the name is a
    /// rendering, the row above "Also show under each line"), photographs the sheet and closes it.
    func chooseInSettings(_ name: String) {
        openSettings()
        var choice: XCUIElement?
        waitUntil(10, "\(name) in the settings") {
            choice = app.webViews.firstMatch.descendants(matching: .any).matching(predicate([name], exactly: true))
                .allElementsBoundByIndex.filter { $0.exists }.min { $0.frame.minY < $1.frame.minY }
            return choice != nil
        }
        choice?.tap() // scrolls the sheet first if the button is below its fold
        sleep(1)
        screenshot("settings, \(name) chosen")
        closePageSheet()
    }

    func openSettings() {
        let settings = app.webViews.firstMatch.buttons.matching(predicate(L.settings, exactly: true)).firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 10), "the settings button")
        settings.tap()
        XCTAssertTrue(app.webViews.firstMatch.descendants(matching: .any).matching(predicate(L.close, exactly: true))
            .firstMatch.waitForExistence(timeout: 10), "the settings sheet")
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

    /// Opens the page's share sheet from the reader's top bar.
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
