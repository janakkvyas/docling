import UIKit
import XCTest

/// A reader who chooses English (IAST, the letters with marks) in the welcome sheet of the first launch.
final class EnglishReaderUITests: PageTestCase {
    // The expected texts are computed from the book's data with the transliteration the page uses, not typed by
    // hand. From yashogan_madhuri/, with node:
    //   global.window = {}; require('./web/data/book.js'); const T = require('./lib/translit.js');
    //   const B = window.BOOK, p = B.pads[0];
    //   T.convert(p.first, 'iast')            -> "bhora bhayo bhāva so le śrī vallabha nāma"
    //   T.convert(p.body[0].l[1][0], 'iast')  -> "he rasanā tu ora vṛthā bake kyo nikāma ||"
    //   T.convert(B.meta.title, 'iast')       -> "śrī vallabha yaśogāna mādhurī"
    //   T.convert(B.meta.title, 'en')         -> "shri vallabh yashogaan maadhuri"
    // The page capitalises the book's title in both Roman renderings (cvName in web/js/app.js), which gives the
    // titles in L.titles; web/index.html opened in a browser with an English locale shows the same texts.
    static let pada1FirstLine = "bhora bhayo bhāva so le śrī vallabha nāma"
    static let pada1SecondLine = "he rasanā tu ora vṛthā bake kyo nikāma"
    /// Opened from the search results, the reader marks the words searched for ("bhora bhayo"), which splits the
    /// first line into separate texts: the rest of it is one text.
    static let pada1FirstLineRest = "bhāva so le śrī vallabha nāma"
    /// lib/roman-guide.json: the first group of the guide and the first example of its first sound.
    static let guideFirstGroup = "Vowels"
    static let guideFirstExample = "amṛta"

    override func setUpWithError() throws {
        try super.setUpWithError()
        if UIDevice.current.userInterfaceIdiom == .pad {
            throw XCTSkip("phone tests; the iPad has IPadUITests and WalkThroughUITests")
        }
    }

    func testEnglishChosenInTheWelcomeSheet() {
        XCUIDevice.shared.orientation = .portrait
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 30), "the web view")

        // 1. the welcome sheet with its four choices; English is highlighted, the simulator being in English
        let buttons = L.welcomeChoices.map { welcomeChoice($0) }
        waitUntil(30, "the welcome sheet with four choices") { buttons.allSatisfy { $0.exists } }
        XCTAssertTrue(exactText("How would you like to read?").exists, "the welcome sheet's title")
        screenshot("welcome sheet")
        // aria-pressed="true" marks the device's choice; WebKit gives a toggle button's state as its value
        let values = buttons.map { String(describing: $0.value ?? "") }
        print("YM: welcome choices \(L.welcomeChoices) values \(values)")
        let highlighted = zip(L.welcomeChoices, values).filter { ["1", "true", "on"].contains($0.1.lowercased()) }.map { $0.0 }
        // the highlighted choice also carries the tag "Your device's language", inside its button
        let tag = exactText("device’s language")
        print("YM: device tag exists \(tag.exists) frame \(tag.exists ? tag.frame : .zero); English \(buttons[0].frame)")
        if values.allSatisfy({ $0.isEmpty }) {
            XCTAssertTrue(tag.exists, "the welcome sheet marks the device's choice (no switch values exposed)")
        } else {
            XCTAssertEqual(highlighted, ["English"], "the highlighted choice (values \(values))")
        }
        if tag.exists {
            XCTAssertTrue(buttons[0].frame.insetBy(dx: -2, dy: -2).contains(tag.frame), "the device's tag is on English")
        }

        // 2. one tap on English closes the sheet; the home screen's title is in IAST
        buttons[0].tap()
        XCTAssertTrue(element(.button, containing: L.searchPlaceholder).waitForExistence(timeout: 10), "the home screen")
        waitUntil(5, "the welcome sheet closes after one tap") { !buttons.contains { $0.exists } }
        XCTAssertTrue(exactText(L.titles["English"]!).waitForExistence(timeout: 10), "the title in IAST")
        screenshot("home in English")

        // 3. pada 1, found by typing Roman letters, shows its lines in IAST
        openPada1(firstLine: [Self.pada1FirstLine], secondLine: [Self.pada1SecondLine])
        XCTAssertTrue(exactText(Self.pada1FirstLineRest).exists, "the first line of pada 1 in IAST")
        XCTAssertTrue(exactText(Self.pada1SecondLine).exists, "the second line of pada 1 in IAST")
        screenshot("pada 1 in English")

        // 4. the reading guide, from its card on the home screen (shown in an English interface)
        goBackHome()
        let guideLink = app.webViews.firstMatch.links.matching(predicate(["How to read the English letters"])).firstMatch
        XCTAssertTrue(guideLink.waitForExistence(timeout: 10), "the link to the guide on the home screen")
        screenshot("home, the guide's card")
        guideLink.tap()
        XCTAssertTrue(exactText("Reading guide").waitForExistence(timeout: 10), "the guide's top bar")
        XCTAssertTrue(exactText(Self.guideFirstGroup).waitForExistence(timeout: 5), "the guide's first group")
        XCTAssertTrue(exactText(Self.guideFirstExample).waitForExistence(timeout: 5), "the first example of the guide")
        print("YM: guide tables in the element tree: \(app.webViews.firstMatch.tables.count)")
        screenshot("guide")
        app.webViews.firstMatch.swipeUp()
        sleep(1)
        screenshot("guide, further down")

        // 5. Hinglish from the reading settings: the title in plain Roman letters
        goBackHome()
        chooseInSettings("Hinglish")
        XCTAssertTrue(exactText(L.titles["Hinglish"]!).waitForExistence(timeout: 10), "the Hinglish title")
        XCTAssertFalse(exactText(L.titles["English"]!).exists, "the IAST title is gone")
        screenshot("home in Hinglish")
    }
}
