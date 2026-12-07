import LinkPresentation
import UIKit
import XCTest
@testable import YashoganMadhuri

final class ReloadGuardTests: XCTestCase {
    private let start = Date(timeIntervalSinceReferenceDate: 0)

    /// Two ends in quick succession are reloaded; the third within 30 seconds stops the reloads.
    func testThirdEndWithinTheWindowStops() {
        var guarded = ReloadGuard()
        XCTAssertTrue(guarded.processEnded(at: start))
        XCTAssertTrue(guarded.processEnded(at: start + 1))
        XCTAssertFalse(guarded.processEnded(at: start + 29))
        XCTAssertFalse(guarded.processEnded(at: start + 30), "still stopped while the ends keep coming")
    }

    /// Ends far enough apart never stop the reloads: only those within the last 30 seconds count.
    func testSpacedEndsKeepReloading() {
        var guarded = ReloadGuard()
        for n in 0..<10 {
            XCTAssertTrue(guarded.processEnded(at: start + TimeInterval(n) * 20), "end \(n + 1)")
        }
    }

    /// After the reader's tap on "tap to reload" the count starts again.
    func testResetStartsAgain() {
        var guarded = ReloadGuard()
        _ = guarded.processEnded(at: start)
        _ = guarded.processEnded(at: start + 1)
        XCTAssertFalse(guarded.processEnded(at: start + 2))
        guarded.reset()
        XCTAssertTrue(guarded.processEnded(at: start + 3))
        XCTAssertTrue(guarded.processEnded(at: start + 4))
        XCTAssertFalse(guarded.processEnded(at: start + 5))
    }
}

final class HostMessageTests: XCTestCase {
    /// Refused Photos access is reported as "photos-denied|<name>", which the page turns into its own sentence.
    func testPhotosRefusalNamesTheApp() {
        XCTAssertEqual(PhotoSaver.refusal(appName: "યશોગાન"), "photos-denied|યશોગાન")
        XCTAssertEqual(PhotoSaver.refusal(appName: " Yashogan "), "photos-denied|Yashogan")
        XCTAssertEqual(PhotoSaver.refusal(appName: ""), "photos-denied", "the page then says Yashogan")
        XCTAssertEqual(PhotoSaver.refusal(appName: "a|b"), "photos-denied|a b", "the separator cannot occur in the name")
        XCTAssertEqual(PhotoSaver.deniedMessage, "photos-denied|" + PhotoSaver.appName)
    }

    /// The share sheet's header for text shows the reader's icon, not iOS's blank grey square.
    func testTextShareHeaderHasTheIcon() throws {
        let icon = try XCTUnwrap(TextItem.iconFile, "www/icons/icon-192.png in the app")
        let image = try XCTUnwrap(UIImage(contentsOfFile: icon.path))
        XCTAssertEqual(image.size.width * image.scale, 192)
        let item = TextItem(text: "ભોર ભયો", subject: "પદ ૧")
        let sheet = UIActivityViewController(activityItems: [item], applicationActivities: nil)
        let metadata = try XCTUnwrap(item.activityViewControllerLinkMetadata(sheet))
        XCTAssertEqual(metadata.title, "પદ ૧")
        XCTAssertNotNil(metadata.iconProvider)
    }
}
