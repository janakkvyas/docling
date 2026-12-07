import XCTest

/// A reader who chooses English (IAST, the letters with marks) in the welcome sheet of the first launch.
final class EnglishReaderUITests: PageTestCase {
    // The expected texts are computed from the book's data with the transliteration the page uses, not typed by
    // hand. From yashogan_madhuri/, with node:
    //   global.window = {}; require('./web/data/book.js'); const T = require('./lib/translit.js');
    //   const p = window.BOOK.pads[0];
    //   T.convert(p.first, 'iast')          -> "bhora bhayo bhāva so le śrī vallabha nāma"
    //   T.convert(p.body[0].l[1][0], 'iast') -> "he rasanā tu ora vṛthā bake kyo nikāma ||"
    //   T.convert(window.BOOK.meta.title, 'iast') -> "śrī vallabha yaśogāna mādhurī"
    // The page writes the book's title with capitals (cvName in web/js/app.js): "Śrī Vallabha Yaśogāna Mādhurī", and
    // in Hinglish "Shri Vallabh Yashogaan Maadhuri".
    static let titleEnglish = "Śrī Vallabha Yaśogāna Mādhurī"
    static let titleHinglish = "Shri Vallabh Yashogaan Maadhuri"
    static let pada1FirstLine = "bhora bhayo bhāva so le śrī vallabha nāma"
    static let pada1SecondLine = "he rasanā tu ora vṛthā bake kyo nikāma"
    /// The four choices of the welcome sheet, by their aria-labels (SCRIPTS in web/js/app.js).
    static let choices = ["ગુજરાતી", "हिन्दी", "English", "Hinglish"]

    override func setUpWithError() throws {
        try super.setUpWithError()
        if UIDevice.current.userInterfaceIdiom == .pad {
            throw XCTSkip("phone tests; the iPad has IPadUITests")
        }
    }

    func testEnglishChosenInTheWelcomeSheet() {
        XCUIDevice.shared.orientation = .portrait
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 30), "the web view")

        // 1. the welcome sheet with its four choices
        let buttons = Self.choices.map { welcomeChoice($0) }
        waitUntil(30, "the welcome sheet with four choices") { buttons.allSatisfy { $0.exists } }
        XCTAssertTrue(exactText("How would you like to read?").exists, "the welcome sheet's title")
        screenshot("welcome sheet")
        // The highlighted choice carries aria-pressed="true"; WebKit shows it as the switch's value. The simulator's
        // language is English, so English (IAST) is the device's choice.
        let values = buttons.map { describe($0.value) }
        print("YM: welcome choices \(Self.choices) values \(values) selected \(buttons.map { $0.isSelected })")
        if values.contains(where: { !$0.isEmpty }) {
            let on = zip(Self.choices, values).filter { ["1", "true", "on"].contains($0.1.lowercased()) }.map { $0.0 }
            XCTAssertEqual(on, ["English"], "the highlighted choice (values \(values))")
        } else {
            let note = XCTAttachment(string: "The switches expose no value: \(app.webViews.firstMatch.debugDescription)")
            note.name = "welcome sheet values not exposed"
            note.lifetime = .keepAlways
            add(note)
        }

        // 2. English: the home screen's title in IAST with capitals
        buttons[2].tap()
        let title = exactText(Self.titleEnglish)
        XCTAssertTrue(title.waitForExistence(timeout: 10), "the title \(Self.titleEnglish)")
        waitUntil(5, "the welcome sheet closes") { !welcomeChoice("Hinglish").exists }
        XCTAssertTrue(element(.button, containing: L.searchPlaceholder).waitForExistence(timeout: 10), "the home screen")
        screenshot("home in English")

        // 3. pada 1, found by typing Roman letters, shows its lines in IAST
        openPada1(firstLine: [Self.pada1FirstLine], secondLine: [Self.pada1SecondLine])
        XCTAssertTrue(exactText(Self.pada1FirstLine).exists, "the first line of pada 1 in IAST")
        XCTAssertTrue(exactText(Self.pada1SecondLine).exists, "the second line of pada 1 in IAST")
        screenshot("pada 1 in English")

        // 4. the reading guide, from the card on the home screen
        goBackHome()
        let guideLink = app.webViews.firstMatch.links.matching(predicate(["How to read the English letters"])).firstMatch
        XCTAssertTrue(guideLink.waitForExistence(timeout: 10), "the link to the guide on the home screen")
        guideLink.tap()
        XCTAssertTrue(exactText("Reading guide").waitForExistence(timeout: 10), "the guide's top bar")
        XCTAssertTrue(exactText("Vowels").waitForExistence(timeout: 5), "the guide's first group")
        waitUntil(10, "the guide's tables of examples") { app.webViews.firstMatch.tables.count > 0 }
        print("YM: guide tables \(app.webViews.firstMatch.tables.count)")
        screenshot("guide")
        let table = app.webViews.firstMatch.tables.firstMatch
        if table.exists && !table.isHittable { app.webViews.firstMatch.swipeUp() }
        screenshot("guide, a table of examples")

        // 5. Hinglish from the reading settings: the title in plain Roman letters
        goBackHome()
        let settings = app.webViews.firstMatch.buttons.matching(predicate(["Reading settings"], exactly: true)).firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 10), "the settings button")
        settings.tap()
        // the sheet has two rows that offer Hinglish ("Read in" and "Also show under each line"): the first is higher
        var hinglish: XCUIElement?
        waitUntil(10, "Hinglish in the settings") {
            hinglish = app.webViews.firstMatch.descendants(matching: .any)
                .matching(predicate(["Hinglish"], exactly: true)).allElementsBoundByIndex
                .filter { $0.exists && $0.isHittable }.min { $0.frame.minY < $1.frame.minY }
            return hinglish != nil
        }
        hinglish?.tap()
        sleep(1)
        screenshot("settings, Hinglish chosen")
        let close = app.webViews.firstMatch.buttons.matching(predicate(["Close"], exactly: true)).firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5), "the sheet's close button")
        close.tap()
        XCTAssertTrue(exactText(Self.titleHinglish).waitForExistence(timeout: 10), "the title \(Self.titleHinglish)")
        XCTAssertFalse(exactText(Self.titleEnglish).exists, "the IAST title is gone")
        screenshot("home in Hinglish")
    }

    /// An element whose label contains `text`, with the case and the marks as given.
    private func exactText(_ text: String) -> XCUIElement {
        app.webViews.firstMatch.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// The page's Back button until the home screen shows (pada, then the search results, then home).
    private func goBackHome() {
        let home = element(.button, containing: L.searchPlaceholder)
        for _ in 0..<4 {
            if home.exists && home.isHittable { break }
            let back = app.webViews.firstMatch.buttons.matching(predicate(["Back"], exactly: true)).firstMatch
            if back.exists && back.isHittable { back.tap() }
            _ = home.waitForExistence(timeout: 3)
        }
        XCTAssertTrue(home.waitForExistence(timeout: 5), "back on the home screen")
    }

    private func describe(_ value: Any?) -> String {
        switch value {
        case let s as String: return s
        case let n as NSNumber: return n.stringValue
        default: return ""
        }
    }
}
