import WebKit
import XCTest
@testable import YashoganMadhuri

final class SiteFilesTests: XCTestCase {
    private var root: URL!

    override func setUpWithError() throws {
        root = FileManager.default.temporaryDirectory.appendingPathComponent("site-\(UUID().uuidString)")
        let fm = FileManager.default
        try fm.createDirectory(at: root.appendingPathComponent("css"), withIntermediateDirectories: true)
        try fm.createDirectory(at: root.appendingPathComponent("folder"), withIntermediateDirectories: true)
        try Data("<!DOCTYPE html>".utf8).write(to: root.appendingPathComponent("index.html"))
        try Data("body{}".utf8).write(to: root.appendingPathComponent("css/app.css"))
        try Data("x".utf8).write(to: root.appendingPathComponent("folder/index.html"))
        // a secret next to the site, and links pointing out of it
        try Data("secret".utf8).write(to: root.appendingPathComponent("../secret-\(root.lastPathComponent).txt"))
        try fm.createSymbolicLink(at: root.appendingPathComponent("escape.txt"),
                                  withDestinationURL: root.appendingPathComponent("../secret-\(root.lastPathComponent).txt"))
        try fm.createSymbolicLink(at: root.appendingPathComponent("outside"),
                                  withDestinationURL: fm.temporaryDirectory)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: root.appendingPathComponent("../secret-\(root.lastPathComponent).txt"))
        try? FileManager.default.removeItem(at: root)
    }

    private func path(_ string: String) -> String? {
        guard let url = URL(string: string) else { return nil }
        return SiteFiles.relativePath(for: url)
    }

    func testPathsOfTheSite() {
        XCTAssertEqual(path("yashogan://localhost/index.html"), "index.html")
        XCTAssertEqual(path("yashogan://localhost/"), "index.html")
        XCTAssertEqual(path("yashogan://localhost"), "index.html")
        XCTAssertEqual(path("yashogan://localhost/folder/"), "folder/index.html")
        XCTAssertEqual(path("yashogan://localhost/css/app.css?v=2#top"), "css/app.css")
        XCTAssertEqual(path("yashogan://localhost/index.html#/pad/12"), "index.html")
        XCTAssertEqual(path("yashogan://localhost/fonts/a%20b.ttf"), "fonts/a b.ttf")
        XCTAssertEqual(path("YASHOGAN://LOCALHOST/index.html"), "index.html")
    }

    func testHostilePathsAreRefused() {
        let hostile = [
            "yashogan://localhost/../secret.txt",
            "yashogan://localhost/css/../../secret.txt",
            "yashogan://localhost/%2e%2e/secret.txt",
            "yashogan://localhost/%2E%2E/%2E%2E/etc/passwd",
            "yashogan://localhost/css%2F..%2F..%2Fsecret.txt",
            "yashogan://localhost/./index.html",
            "yashogan://localhost//etc/passwd",
            "yashogan://localhost/css//app.css",
            "yashogan://localhost/%2Fetc%2Fpasswd",
            "yashogan://localhost/css%5C..%5Csecret.txt",
            "yashogan://localhost/index.html%00.png",
            "yashogan://other/index.html",
            "yashogan://localhost:8080/index.html",
            "yashogan://user@localhost/index.html",
            "https://localhost/index.html",
            "file:///etc/passwd",
        ]
        for url in hostile {
            XCTAssertNil(path(url), url)
        }
    }

    func testFilesAreConfinedToTheRoot() throws {
        let files = SiteFiles(root: root)
        XCTAssertNotNil(files.file(for: URL(string: "yashogan://localhost/css/app.css")!))
        XCTAssertNotNil(files.file(for: URL(string: "yashogan://localhost/folder/")!))
        XCTAssertNil(files.file(for: URL(string: "yashogan://localhost/escape.txt")!), "symlink out of the site")
        XCTAssertNil(files.file(for: URL(string: "yashogan://localhost/outside/secret-\(root.lastPathComponent).txt")!),
                     "symlinked folder out of the site")
        XCTAssertNil(files.file(for: URL(string: "yashogan://localhost/folder")!), "a folder is not a file")
        XCTAssertNil(files.file(for: URL(string: "yashogan://localhost/missing.js")!))
    }

    func testAnswers() throws {
        let files = SiteFiles(root: root)
        let ok = files.answer(for: URL(string: "yashogan://localhost/css/app.css")!)
        XCTAssertEqual(ok.status, 200)
        XCTAssertEqual(ok.headers["Content-Type"], "text/css; charset=utf-8")
        XCTAssertEqual(ok.headers["Content-Length"], "6")
        XCTAssertEqual(ok.headers["Cache-Control"], "no-cache")
        XCTAssertEqual(ok.headers["X-Content-Type-Options"], "nosniff")
        XCTAssertEqual(String(data: ok.body, encoding: .utf8), "body{}")

        for missing in ["yashogan://localhost/escape.txt", "yashogan://localhost/nothing.html",
                        "yashogan://localhost/%2e%2e/secret-\(root.lastPathComponent).txt"] {
            let answer = files.answer(for: URL(string: missing)!)
            XCTAssertEqual(answer.status, 404, missing)
            XCTAssertEqual(answer.headers["Content-Type"], "text/plain; charset=utf-8")
            XCTAssertFalse(String(data: answer.body, encoding: .utf8)!.contains("secret"))
        }
    }

    func testMimeTypes() {
        let expected = [
            "index.html": "text/html; charset=utf-8",
            "css/app.css": "text/css; charset=utf-8",
            "js/app.js": "text/javascript; charset=utf-8",
            "lib/roman-guide.json": "application/json; charset=utf-8",
            "fonts/NotoSerifGujarati-Regular.ttf": "font/ttf",
            "icons/icon.svg": "image/svg+xml; charset=utf-8",
            "icons/icon-192.png": "image/png",
            "fonts/OFL.txt": "text/plain; charset=utf-8",
            "ICONS/A.PNG": "image/png",
            "noextension": "application/octet-stream",
            ".hidden": "application/octet-stream",
            "a.exe": "application/octet-stream",
        ]
        for (path, type) in expected {
            XCTAssertEqual(SiteFiles.contentType(forPath: path), type, path)
        }
    }

    /// The copy of web/ in the app: complete, without the files left out, and every file of a known type.
    func testBundledSite() throws {
        let site = SiteFiles.bundled
        let fm = FileManager.default
        XCTAssertTrue(fm.fileExists(atPath: site.root.appendingPathComponent("index.html").path))
        XCTAssertTrue(fm.fileExists(atPath: site.root.appendingPathComponent("data/book.js").path))
        XCTAssertTrue(fm.fileExists(atPath: site.root.appendingPathComponent("fonts/NotoSerifGujarati-Regular.ttf").path))
        let enumerator = try XCTUnwrap(fm.enumerator(at: site.root, includingPropertiesForKeys: [.isRegularFileKey]))
        var count = 0
        for case let file as URL in enumerator {
            let values = try file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
            XCTAssertNotEqual(values.isSymbolicLink, true, file.path)
            guard values.isRegularFile == true else { continue }
            count += 1
            let relative = String(file.resolvingSymlinksInPath().path.dropFirst(site.root.path.count + 1))
            XCTAssertNotEqual(SiteFiles.mimeType(forPath: relative), "application/octet-stream", relative)
            XCTAssertFalse(relative.hasPrefix("test/"), relative)
            XCTAssertFalse(relative.hasSuffix(".md"), relative)
            XCTAssertFalse(["build.js", "sw.js", "manifest.webmanifest", "_headers"].contains(relative), relative)
            XCTAssertEqual(site.answer(for: URL(string: "yashogan://localhost/" + relative.addingPercentEncoding(
                withAllowedCharacters: .urlPathAllowed)!)!).status, 200, relative)
        }
        XCTAssertGreaterThan(count, 15)
    }
}

final class BlockedLoadsTests: XCTestCase {
    /// The rule list must compile: WebKit refuses a bad list without an error the app shows, and the block would
    /// then silently be missing.
    func testRuleListCompiles() {
        let done = expectation(description: "compiled")
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "test-no-network",
                                                               encodedContentRuleList: Site.blockedLoadsRules) { list, error in
            XCTAssertNotNil(list, "\(String(describing: error))")
            WKContentRuleListStore.default().removeContentRuleList(forIdentifier: "test-no-network") { _ in done.fulfill() }
        }
        wait(for: [done], timeout: 20)
    }
}

final class PopoverAnchorTests: XCTestCase {
    private let portrait = CGSize(width: 820, height: 1180)
    private let landscape = CGSize(width: 1180, height: 820)

    /// The top bar's Share button (top right) stays at the top right after the iPad turns.
    func testButtonNearAnEdgeKeepsItsDistanceFromThatEdge() {
        let moved = PopoverAnchor.moved(CGPoint(x: 790, y: 50), from: portrait, to: landscape)
        XCTAssertEqual(moved, CGPoint(x: 1150, y: 50))
        let back = PopoverAnchor.moved(moved, from: landscape, to: portrait)
        XCTAssertEqual(back, CGPoint(x: 790, y: 50))
        // a button of a bottom sheet keeps its distance from the bottom
        XCTAssertEqual(PopoverAnchor.moved(CGPoint(x: 30, y: 1130), from: portrait, to: landscape), CGPoint(x: 30, y: 770))
    }

    /// A button of a centred sheet keeps its offset from the centre.
    func testButtonInTheMiddleKeepsItsOffsetFromTheCentre() {
        XCTAssertEqual(PopoverAnchor.moved(CGPoint(x: 460, y: 600), from: portrait, to: landscape), CGPoint(x: 640, y: 420))
    }

    /// Never off screen, even when the window shrinks a lot (Split View, Stage Manager).
    func testThePointStaysInsideTheView() {
        let small = CGSize(width: 320, height: 300)
        for point in [CGPoint(x: 1, y: 1), CGPoint(x: 410, y: 590), CGPoint(x: 819, y: 1179), CGPoint(x: 500, y: 100)] {
            let moved = PopoverAnchor.moved(point, from: portrait, to: small)
            XCTAssertTrue(CGRect(origin: .zero, size: small).insetBy(dx: 0.5, dy: 0.5).contains(moved), "\(point) → \(moved)")
        }
    }
}
