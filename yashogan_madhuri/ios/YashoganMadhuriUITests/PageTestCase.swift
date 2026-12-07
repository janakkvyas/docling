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

    func launch(appearance: String? = nil) {
        if let appearance = appearance { app.launchEnvironment["YM_UITEST_APPEARANCE"] = appearance }
        XCUIDevice.shared.orientation = .portrait
        app.launch()
        arriveHome()
    }

    /// Waits for the page, answers the first-launch welcome sheet if it shows, and waits for the home screen.
    /// While the sheet is open the page marks it `aria-modal`, so the home screen behind it is not in the element
    /// tree: wait for either.
    func arriveHome() {
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 30), "the web view")
        let search = element(.button, containing: L.searchPlaceholder)
        let choice = welcomeChoice()
        waitUntil(30, "the home screen or the welcome sheet") { search.exists || choice.exists }
        chooseGujaratiIfWelcomed()
        XCTAssertTrue(search.waitForExistence(timeout: 15), "the home screen")
    }

    /// A choice of the welcome sheet by its label (ગુજરાતી, हिन्दी, English, Hinglish): a toggle button, which the
    /// accessibility tree calls a switch.
    func welcomeChoice(_ label: String = "ગુજરાતી") -> XCUIElement {
        let kinds = NSPredicate(format: "elementType == %d OR elementType == %d",
                                XCUIElement.ElementType.switch.rawValue, XCUIElement.ElementType.button.rawValue)
        return app.webViews.firstMatch.descendants(matching: .any).matching(
            NSCompoundPredicate(andPredicateWithSubpredicates: [kinds, predicate([label], exactly: true)])).firstMatch
    }

    /// The first-launch welcome sheet (if this version of the page has one) offers the scripts: take Gujarati, so
    /// the screenshots show Gujarati text, then close whatever is left of the sheet.
    func chooseGujaratiIfWelcomed() {
        let gujarati = welcomeChoice()
        // tap() scrolls the sheet if the button is below its fold
        guard gujarati.waitForExistence(timeout: 2) else { return }
        screenshot("welcome")
        gujarati.tap()
        let home = element(.button, containing: L.searchPlaceholder)
        if home.waitForExistence(timeout: 5) { return }
        let notSearch = NSCompoundPredicate(notPredicateWithSubpredicate: predicate(L.searchPlaceholder))
        let finish = ["શરૂ કરો", "આગળ", "ચાલુ રાખો", "બરાબર", "બંધ કરો", "Start", "Continue", "Done", "OK", "Close"]
        for _ in 0..<3 {
            if home.exists && home.isHittable { break }
            let next = app.webViews.firstMatch.buttons.matching(
                NSCompoundPredicate(andPredicateWithSubpredicates: [predicate(finish, exactly: true), notSearch])).firstMatch
            if next.exists && next.isHittable { next.tap(); sleep(1) } else { break }
        }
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

    /// Searches for pada 1 by its first words typed in Roman letters and opens it from the results. The texts to
    /// look for depend on the rendering on screen (the defaults cover Gujarati, Hindi and Hinglish).
    func openPada1(firstLine: [String] = L.pada1FirstLine, secondLine: [String] = L.pada1SecondLine) {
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
        field.typeText("bhor bhayo")
        let result = app.webViews.firstMatch.links.matching(predicate(firstLine)).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 15), "pada 1 among the results")
        screenshot("search results")
        result.tap()
        XCTAssertTrue(text(secondLine).waitForExistence(timeout: 10), "the text of pada 1")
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

    /// The colour of the screen at a point given as fractions of its width and height.
    func pixel(_ image: UIImage, x: CGFloat, y: CGFloat) -> (r: CGFloat, g: CGFloat, b: CGFloat) {
        guard let cg = image.cgImage else { return (0, 0, 0) }
        let px = min(cg.width - 1, max(0, Int(CGFloat(cg.width) * x)))
        let py = min(cg.height - 1, max(0, Int(CGFloat(cg.height) * y)))
        var data = [UInt8](repeating: 0, count: 4)
        data.withUnsafeMutableBytes { bytes in
            guard let context = CGContext(data: bytes.baseAddress, width: 1, height: 1, bitsPerComponent: 8,
                                          bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
            context.draw(cg, in: CGRect(x: -px, y: py - cg.height + 1, width: cg.width, height: cg.height))
        }
        return (CGFloat(data[0]) / 255, CGFloat(data[1]) / 255, CGFloat(data[2]) / 255)
    }

    func brightness(_ c: (r: CGFloat, g: CGFloat, b: CGFloat)) -> CGFloat {
        0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
    }
}
