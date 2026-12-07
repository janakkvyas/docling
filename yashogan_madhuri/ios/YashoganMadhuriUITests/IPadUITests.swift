import UIKit
import XCTest

/// On an iPad the share sheet is a popover: it must open, point at the page, and close again.
final class IPadUITests: PageTestCase {
    override func setUpWithError() throws {
        try super.setUpWithError()
        if UIDevice.current.userInterfaceIdiom != .pad {
            throw XCTSkip("iPad only")
        }
    }

    func testSharePopover() {
        launch()
        screenshot("home")
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(2)
        screenshot("home landscape")
        XCUIDevice.shared.orientation = .portrait
        sleep(2)
        openPada1()
        screenshot("pada")
        openPageShareSheet()
        lowestButton(L.asTextSub)?.tap()
        let sheet = systemShareSheet()
        XCTAssertTrue(sheet.waitForExistence(timeout: 15), "the share popover")
        sleep(1)
        screenshot("share popover, text")
        let popover = app.popovers.firstMatch
        if popover.exists {
            XCTAssertLessThan(popover.frame.width, app.windows.firstMatch.frame.width, "a popover, not a full-screen sheet")
        }
        // a tap outside the popover closes it
        app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.05, dy: 0.95)).tap()
        waitUntil(10, "the popover closes") { !systemShareSheet().exists }

        openPageShareSheet()
        lowestButton(L.asImage)?.tap()
        waitUntil(20, "the card sheet") { lowestButton(L.save, exactly: true) != nil }
        sleep(2)
        screenshot("card sheet")
        lowestButton(L.share, exactly: true)?.tap()
        XCTAssertTrue(systemShareSheet().waitForExistence(timeout: 20), "the share popover for the picture")
        sleep(1)
        screenshot("share popover, picture")
    }
}
