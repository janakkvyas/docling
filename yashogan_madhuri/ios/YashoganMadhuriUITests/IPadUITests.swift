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
        print("YM: popover exists \(popover.exists), frame \(popover.frame), window \(app.windows.firstMatch.frame)")
        XCTAssertTrue(popover.exists, "the share sheet is a popover")
        XCTAssertLessThan(popover.frame.width, app.windows.firstMatch.frame.width / 2, "a popover, not a full-screen sheet")
        // "As text" was tapped in the page's own share sheet, which closes before the popover opens: the popover
        // points at the pada's Share button (under its title since the redesign) instead, so it hangs just below it
        let padaShare = app.webViews.firstMatch.buttons.matching(predicate(L.share, exactly: true))
            .allElementsBoundByIndex.filter { $0.exists }.min { $0.frame.midY < $1.frame.midY }
        print("YM: text popover \(popover.frame), the pada's Share \(String(describing: padaShare?.frame))")
        if let button = padaShare?.frame {
            XCTAssertTrue((popover.frame.minX - 30...popover.frame.maxX + 30).contains(button.midX),
                          "the popover lies under the pada's Share button: \(popover.frame) vs \(button)")
            XCTAssertGreaterThanOrEqual(popover.frame.minY, button.midY, "the popover opens below the Share button")
            XCTAssertLessThan(popover.frame.minY - button.maxY, 60, "the popover starts right under the Share button")
        } else {
            XCTFail("the pada's Share button")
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

        // turning the iPad with the popover open: it stays open and points at the Share button where it is now
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(3)
        screenshot("share popover, picture, after turning")
        let turned = systemShareSheet()
        XCTAssertTrue(turned.exists, "the popover after turning")
        let window = app.windows.firstMatch.frame
        print("YM: after turning, popover \(app.popovers.firstMatch.frame), share sheet item \(turned.frame), window \(window)")
        XCTAssertTrue(window.contains(CGPoint(x: turned.frame.midX, y: turned.frame.midY)), "the popover is on screen")
        // the popover points at the card sheet's Share button where the turned page has put it
        let shareButton = app.webViews.firstMatch.buttons.matching(predicate(L.share, exactly: true))
            .allElementsBoundByIndex.max { $0.frame.midY < $1.frame.midY }
        let popoverFrame = app.popovers.firstMatch.frame
        print("YM: after turning, Share button \(String(describing: shareButton?.frame))")
        if let button = shareButton?.frame {
            XCTAssertLessThan(abs(popoverFrame.midX - button.midX), 60, "the popover is centred on the Share button")
        } else {
            XCTFail("the card sheet's Share button after turning")
        }
        XCUIDevice.shared.orientation = .portrait
        sleep(2)
        screenshot("share popover, picture, portrait again")
    }
}
