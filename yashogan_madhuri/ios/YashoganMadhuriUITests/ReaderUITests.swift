import UIKit
import XCTest

/// The real app on an iPhone: the page, the bridge and the system sheets together.
final class ReaderUITests: PageTestCase {
    override func setUpWithError() throws {
        try super.setUpWithError()
        if UIDevice.current.userInterfaceIdiom == .pad {
            throw XCTSkip("phone tests; the iPad has IPadUITests")
        }
    }

    func test01HomeShowsTheBook() {
        launch()
        XCTAssertTrue(text(L.bookTitle).waitForExistence(timeout: 10), "the book's title")
        screenshot("home")
        // nothing of the page is hidden under the status bar: the top bar's buttons start below it
        let top = app.webViews.firstMatch.buttons.allElementsBoundByIndex.filter { $0.isHittable }
            .map { $0.frame.minY }.min() ?? 0
        XCTAssertGreaterThanOrEqual(top, app.windows.firstMatch.frame.minY + 44, "a button under the status bar")
    }

    func test02SearchInRomanLettersOpensAPada() {
        launch()
        openPada1()
        screenshot("pada 1")
        XCTAssertTrue(text(L.pada1FirstLine).exists)
    }

    func test03ShareAsTextOpensTheSystemShareSheet() {
        launch()
        openPada1()
        openPageShareSheet()
        screenshot("page share sheet")
        let asText = try? XCTUnwrap(lowestButton(L.asTextSub))
        XCTAssertNotNil(asText, "the 'as text' button")
        asText?.tap()
        XCTAssertTrue(systemShareSheet().waitForExistence(timeout: 15), "the system share sheet")
        sleep(1)
        screenshot("system share sheet, text")
        XCTAssertTrue(app.descendants(matching: .any).matching(predicate(["Copy"], exactly: true)).firstMatch.exists)
        closeSystemShareSheet()
        XCTAssertTrue(text(L.pada1SecondLine).waitForExistence(timeout: 5), "back on the pada")
        // closing the sheet without sharing is not a failure: the page says nothing
        sleep(1)
        XCTAssertFalse(text(L.failed).exists, "a failure message after the share sheet was closed")
    }

    func test04ShareTheImageCard() {
        launch()
        openPada1()
        openPageShareSheet()
        lowestButton(L.asImage)?.tap()
        waitUntil(20, "the card sheet") { lowestButton(L.save, exactly: true) != nil }
        sleep(2) // the card is drawn on a canvas once the sheet is open
        screenshot("card sheet")
        let share = try? XCTUnwrap(lowestButton(L.share, exactly: true))
        share?.tap()
        XCTAssertTrue(systemShareSheet().waitForExistence(timeout: 20), "the system share sheet")
        sleep(1)
        screenshot("system share sheet, picture")
        // a PNG file is offered: the system adds "Save Image" for pictures
        let saveImage = app.descendants(matching: .any).matching(predicate(["Save Image"], exactly: true)).firstMatch
        XCTAssertTrue(saveImage.waitForExistence(timeout: 5), "'Save Image' in the share sheet")
        closeSystemShareSheet()
    }

    func test05SaveThePictureToPhotos() {
        launch()
        openPada1()
        openPageShareSheet()
        lowestButton(L.asImage)?.tap()
        waitUntil(20, "the card sheet") { lowestButton(L.save, exactly: true) != nil }
        sleep(2)
        lowestButton(L.save, exactly: true)?.tap()

        // the add-only permission alert, shown by the system once
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allowLabels = ["Allow", "OK", "Allow Access", "Allow Full Access", "Allow Add Only"]
        let alert = springboard.alerts.firstMatch
        if alert.waitForExistence(timeout: 10) {
            screenshot("photos permission")
            let allow = alert.buttons.matching(predicate(allowLabels, exactly: true)).firstMatch
            XCTAssertTrue(allow.exists, "an Allow button in: \(alert.buttons.allElementsBoundByIndex.map { $0.label })")
            allow.tap()
        }
        XCTAssertTrue(text(L.saved).waitForExistence(timeout: 15), "the page says the picture was saved")
        screenshot("saved")
    }

    func test06CopyPutsTextOnThePasteboard() {
        launch()
        openPada1()
        let before = UIPasteboard.general.changeCount
        openPageShareSheet()
        let copy = try? XCTUnwrap(lowestButton(L.copySub))
        XCTAssertNotNil(copy, "the copy button")
        copy?.tap()
        XCTAssertTrue(text(L.copied).waitForExistence(timeout: 10), "the page says it was copied")
        screenshot("copied")
        // reading the pasteboard's contents would bring up a system prompt; its change count and type do not
        waitUntil(5, "the pasteboard changed") { UIPasteboard.general.changeCount != before }
        XCTAssertTrue(UIPasteboard.general.hasStrings)
    }

    func test07EdgeSwipeGoesBack() {
        launch()
        openPada1()
        // go on to pada 2 (it replaces pada 1 in the history): a swipe to the right inside the reader is also the
        // page's own "previous pada" gesture, which must not fire when the swipe starts at the screen's edge
        let next = app.webViews.firstMatch.links.matching(predicate(L.nextPada)).firstMatch
        XCTAssertTrue(next.waitForExistence(timeout: 10), "the link to the next pada")
        next.tap()
        waitUntil(10, "pada 2 is open") { !text(L.pada1SecondLine).exists }
        swipeFromLeftEdge()
        // back from the pada to the search results, not to pada 1
        let result = app.webViews.firstMatch.links.matching(predicate(L.pada1FirstLine)).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 10), "back on the search results")
        sleep(2)
        screenshot("after swipe from the pada")
        XCTAssertFalse(text(L.pada1SecondLine).exists, "the edge swipe also turned to the previous pada")
        XCTAssertTrue(result.exists, "still on the search results")
        swipeFromLeftEdge()
        XCTAssertTrue(text(L.bookTitle).waitForExistence(timeout: 10), "back on the home screen")
        screenshot("home after swipes")
        // on the home screen the page says it cannot go back: the swipe does nothing and the app stays
        swipeFromLeftEdge()
        sleep(1)
        XCTAssertEqual(app.state, .runningForeground)
        XCTAssertTrue(element(.button, containing: L.searchPlaceholder).exists)
    }

    func test08RotationKeepsThePageUsable() {
        launch()
        openPada1()
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(2)
        screenshot("landscape")
        XCTAssertTrue(text(L.pada1SecondLine).exists, "the pada after rotation")
        let share = app.webViews.firstMatch.buttons.matching(predicate(L.share, exactly: true)).firstMatch
        XCTAssertTrue(share.isHittable, "the top bar after rotation")
        let page = app.webViews.firstMatch.frame
        let window = app.windows.firstMatch.frame
        XCTAssertEqual(page.width, window.width, accuracy: 1, "the page fills the width")
        XCTAssertEqual(page.height, window.height, accuracy: 1, "the page fills the height")
        XCUIDevice.shared.orientation = .portrait
        sleep(2)
        screenshot("portrait again")
        XCTAssertTrue(text(L.pada1SecondLine).exists)
    }

    /// Favourites live in the page's storage under the app's private origin: they must survive a restart.
    func test09FavouriteSurvivesARestart() {
        launch()
        openPada1()
        let add = app.webViews.firstMatch.descendants(matching: .any).matching(predicate(L.favAdd, exactly: true)).firstMatch
        XCTAssertTrue(add.waitForExistence(timeout: 10), "the favourite button")
        add.tap()
        XCTAssertTrue(app.webViews.firstMatch.descendants(matching: .any).matching(predicate(L.favRemove, exactly: true)).firstMatch
            .waitForExistence(timeout: 5))
        sleep(1)
        app.terminate()
        app.launchEnvironment["YM_UITEST_RESET"] = "0" // keep the website data this time
        app.launch()
        arriveHome()
        openPada1()
        XCTAssertTrue(app.webViews.firstMatch.descendants(matching: .any).matching(predicate(L.favRemove, exactly: true)).firstMatch
            .waitForExistence(timeout: 10), "still a favourite after the restart")
        screenshot("favourite after restart")
    }

    /// Saving when the reader has refused Photos access: the page is told why, and the app carries on.
    /// The workflow runs this test on its own, after `simctl privacy revoke photos-add`; in the main run it is
    /// skipped, because test05 has allowed access by then. If the system asks, the test refuses.
    func test10SaveWithPhotosAccessRefused() {
        launch()
        openPada1()
        openPageShareSheet()
        lowestButton(L.asImage)?.tap()
        waitUntil(20, "the card sheet") { lowestButton(L.save, exactly: true) != nil }
        sleep(2)
        lowestButton(L.save, exactly: true)?.tap()
        // the page's message stays on screen for under 3 seconds: watch for it and for a permission alert together
        let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        let refused = text(["no permission"])
        var sawMessage = false
        waitUntil(15, "a permission alert or the page's message") {
            if refused.exists { sawMessage = true; screenshot("photos refused"); return true }
            return alert.exists
        }
        if !sawMessage {
            let refuse = alert.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Don'")).firstMatch
            XCTAssertTrue(refuse.exists, "a Don't Allow button in: \(alert.buttons.allElementsBoundByIndex.map { $0.label })")
            refuse.tap()
            XCTAssertTrue(refused.waitForExistence(timeout: 10), "the page says there is no permission")
            screenshot("photos refused")
        }
        XCTAssertFalse(text(L.saved).exists)
        XCTAssertEqual(app.state, .runningForeground)
        // the card sheet still works: Share opens the system share sheet
        lowestButton(L.share, exactly: true)?.tap()
        XCTAssertTrue(systemShareSheet().waitForExistence(timeout: 20), "the system share sheet after the refusal")
        closeSystemShareSheet()
    }

    func swipeFromLeftEdge() {
        let window = app.windows.firstMatch
        let start = window.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
        let end = window.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: end)
    }
}

/// The page in the phone's dark and light appearance, as at a first launch (no theme chosen yet).
final class AppearanceUITests: PageTestCase {
    func testDarkAppearanceAtLaunch() {
        launch(appearance: "dark")
        sleep(1)
        let image = XCUIScreen.main.screenshot().image
        screenshot("dark home")
        let edge = pixel(image, x: 0.01, y: 0.75)
        XCTAssertLessThan(brightness(edge), 0.12, "dark page background, got \(edge)")
        checkNoWhiteBars(image)
    }

    func testLightAppearanceAtLaunch() {
        launch(appearance: "light")
        sleep(1)
        let image = XCUIScreen.main.screenshot().image
        screenshot("light home")
        let edge = pixel(image, x: 0.01, y: 0.75)
        XCTAssertGreaterThan(brightness(edge), 0.85, "light page background, got \(edge)")
        checkNoWhiteBars(image)
    }

    /// The status bar area shows the page's dark top bar, and the very bottom row is the page, not white.
    private func checkNoWhiteBars(_ image: UIImage) {
        let top = pixel(image, x: 0.5, y: 0.005)
        XCTAssertLessThan(brightness(top), 0.5, "the strip behind the status bar, got \(top)")
        let bottom = pixel(image, x: 0.02, y: 0.998)
        XCTAssertLessThan(bottom.r + bottom.g + bottom.b, 2.97, "pure white at the bottom edge")
    }
}
