import UIKit
import XCTest

/// One walk through the reader's screens with a screenshot of each, on the iPhone upright and on the iPad in
/// landscape: the Settings page (a tab of the bottom bar); the pada's Text size sheet; pada 1 in हिन्दी, Hinglish
/// and English (IAST); sepia and night on a pada; a favourite; the guide; About; Sections; Ragas; Poets; First lines;
/// Favourites; a search that finds nothing. Each screen is recognised by a text only it shows.
///
/// The texts in English letters were computed from the book's data with lib/translit.js (as in
/// EnglishReaderUITests) and read from web/index.html in a browser with an English locale.
final class WalkThroughUITests: PageTestCase {
    /// The second line of pada 1 in each rendering (the first carries the search's highlight, which splits it).
    static let pada1Hindi = "हे रसना तु ओर वृथा बके क्यो निकाम"
    static let pada1Hinglish = "He rasna tu or vritha bake kyo nikaam"
    static let pada1English = EnglishReaderUITests.pada1SecondLine
    /// The first line of pada 1 in IAST, as the favourites list shows it.
    static let pada1EnglishFirst = EnglishReaderUITests.pada1FirstLine
    /// The first section (its title and range) as the Sections screen shows it in IAST.
    static let firstSection = "prātaḥ smaraṇanā pado"
    static let firstSectionRange = "Padas 1–14"
    /// The rāga of pada 1, and the count under the Ragas title.
    static let raga = "bhairava"
    static let ragaCount = "63 ragas"
    /// The first words of the note on the Poets screen (poetNote), and the poet of pada 1 in IAST (capitalised as
    /// the page writes names, cvName in web/js/app.js).
    static let poetNote = "Read from the poet’s signature"
    static let pada1Poet = "Rasikadāsa"
    /// The first entry of the first-lines index in IAST (English alphabetical order, marks folded away).
    static let firstOfFirstLines = "aba kahā socata mana ajñānī"

    private var isPad: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    func testWalkThroughTheScreens() throws {
        launch(choose: "English")
        if isPad {
            XCUIDevice.shared.orientation = .landscapeLeft
            sleep(2)
        }
        screenshot("home")

        // pada 1 in English (IAST) with its three buttons; the Text size sheet over it; then the Settings page
        openPada1(firstLine: [Self.pada1EnglishFirst], secondLine: [Self.pada1English])
        screenshot("pada 1, English (IAST)")
        for label in ["Favourite", "Share", "Text size"] {
            XCTAssertTrue(app.webViews.firstMatch.descendants(matching: .any).matching(predicate([label], exactly: true))
                .firstMatch.exists, "'\(label)' under the pada's title")
        }
        let textSize = app.webViews.firstMatch.buttons.matching(predicate(L.textSize, exactly: true)).firstMatch
        textSize.tap()
        for label in ["Smaller text", "Larger text", "All settings"] {
            XCTAssertTrue(exactText(label).waitForExistence(timeout: 5), "'\(label)' in the Text size sheet")
        }
        screenshot("text size sheet")
        closePageSheet()
        openSettings()
        for label in ["Read in", "Also show under each line", "Text size", "Colours", "Keep screen on", "About this edition"] {
            XCTAssertTrue(exactText(label).exists, "'\(label)' on the Settings page")
        }
        screenshot("settings page")
        leaveSettings()
        XCTAssertTrue(exactText(Self.pada1English).waitForExistence(timeout: 10), "back on pada 1 from Settings")

        // the same pada in हिन्दी (the interface turns Hindi) and in Hinglish
        chooseInSettings("हिन्दी")
        XCTAssertTrue(exactText(Self.pada1Hindi).waitForExistence(timeout: 10), "pada 1 in Devanagari")
        screenshot("pada 1, हिन्दी")
        chooseInSettings("Hinglish")
        XCTAssertTrue(exactText(Self.pada1Hinglish).waitForExistence(timeout: 10), "pada 1 in Hinglish")
        screenshot("pada 1, Hinglish")

        // sepia and night on the pada, then light again
        chooseInSettings("Sepia")
        try checkPaper(L.paperSepia, "sepia")
        screenshot("pada 1, sepia")
        chooseInSettings("Night")
        try checkPaper(L.paperNight, "night")
        screenshot("pada 1, night")
        chooseInSettings("Light")
        try checkPaper(L.paperLight, "light")

        // back to English (IAST); pada 1 becomes a favourite
        chooseInSettings("English")
        XCTAssertTrue(exactText(Self.pada1English).waitForExistence(timeout: 10), "pada 1 in IAST again")
        let favourite = favouriteButton()
        XCTAssertTrue(favourite.waitForExistence(timeout: 10), "the Favourite button")
        favourite.tap()
        XCTAssertTrue(text(L.favAdded).waitForExistence(timeout: 5), "pada 1 is a favourite")

        // the guide, from its card on the home screen
        goBackHome()
        openFromHome(link: "How to read the English letters")
        XCTAssertTrue(exactText("Reading guide").waitForExistence(timeout: 10), "the guide's top bar")
        XCTAssertTrue(exactText(EnglishReaderUITests.guideFirstGroup).exists, "the guide's first group")
        screenshot("guide")

        goBackHome()
        openFromHome(link: "About this edition", exactly: true)
        XCTAssertTrue(exactText("The printed edition").waitForExistence(timeout: 10), "About: the printed edition")
        screenshot("about")

        goBackHome()
        openFromHome(link: "Sections")
        XCTAssertTrue(exactText(Self.firstSection).waitForExistence(timeout: 10), "the first section")
        XCTAssertTrue(exactText(Self.firstSectionRange).exists, "the first section's padas")
        screenshot("sections")

        goBackHome()
        openFromHome(link: "Ragas")
        XCTAssertTrue(exactText(Self.ragaCount).waitForExistence(timeout: 10), "the number of ragas")
        XCTAssertTrue(exactText(Self.raga).exists, "the raga of pada 1")
        screenshot("ragas")

        goBackHome()
        openFromHome(link: "Poets")
        XCTAssertTrue(exactText(Self.poetNote).waitForExistence(timeout: 10), "the Poets screen")
        XCTAssertTrue(app.webViews.firstMatch.links.matching(predicate([Self.pada1Poet])).firstMatch.exists,
                      "the poet of pada 1 among the poets")
        screenshot("poets")

        goBackHome()
        openFromHome(link: "First lines")
        XCTAssertTrue(exactText(Self.firstOfFirstLines).waitForExistence(timeout: 10), "the first of the first lines")
        screenshot("first lines")

        goBackHome()
        openTab(L.tabFavs)
        let saved = app.webViews.firstMatch.links.matching(NSPredicate(format: "label CONTAINS %@", Self.pada1EnglishFirst)).firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 10), "pada 1 among the favourites")
        XCTAssertFalse(exactText("No favourites yet").exists)
        screenshot("favourites with one pada")

        goBackHome()
        search("zzqx")
        XCTAssertTrue(exactText("No pada found").waitForExistence(timeout: 10), "the search's empty result")
        screenshot("search without a result")

        if isPad {
            XCUIDevice.shared.orientation = .portrait
            sleep(2)
        }
    }

    /// Taps the home screen's link whose label contains (or is) `link`.
    private func openFromHome(link: String, exactly: Bool = false) {
        let target = app.webViews.firstMatch.links.matching(predicate([link], exactly: exactly)).firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 10), "the link '\(link)' on the home screen")
        bringAboveBottomBar(target)
        target.tap()
    }

    /// On the iPhone (upright, where the screenshot's left edge is the page's), the paper at the left edge of the
    /// pada is the theme's colour.
    private func checkPaper(_ paper: (r: CGFloat, g: CGFloat, b: CGFloat), _ theme: String) throws {
        guard !isPad else { return }
        sleep(1)
        try assertColour(XCUIScreen.main.screenshot().image, x: 0.01, y: 0.6, is: paper, "the \(theme) paper")
    }
}
