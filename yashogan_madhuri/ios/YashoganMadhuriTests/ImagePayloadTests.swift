import UIKit
import XCTest
@testable import YashoganMadhuri

final class ImagePayloadTests: XCTestCase {
    /// A real PNG, drawn the way the page's canvas makes its cards.
    private func png(width: CGFloat = 400, height: CGFloat = 300) -> Data {
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: width, height: height))
        return renderer.pngData { context in
            UIColor(hex: 0x6C1826).setFill()
            context.fill(CGRect(x: 0, y: 0, width: width, height: height))
            ("શ્રી વલ્લભ" as NSString).draw(at: CGPoint(x: 20, y: 20),
                                            withAttributes: [.font: UIFont.systemFont(ofSize: 40)])
        }
    }

    func testRealPngInEveryAcceptedForm() throws {
        let data = png()
        let base64 = data.base64EncodedString()
        let forms = [
            base64,
            "data:image/png;base64," + base64,
            "DATA:image/png;BASE64," + base64,
            data.base64EncodedString(options: [.lineLength76Characters, .endLineWithLineFeed]),
            data.base64EncodedString(options: [.lineLength64Characters, .endLineWithCarriageReturn, .endLineWithLineFeed]),
            base64.trimmingCharacters(in: CharacterSet(charactersIn: "=")),
        ]
        for form in forms {
            let payload = try ImagePayload.parse(form)
            XCTAssertEqual(payload.kind, .png)
            XCTAssertEqual(payload.data, data)
        }
        XCTAssertNotNil(UIImage(data: try ImagePayload.parse(base64).data))
    }

    func testJpegAndWebpAreRecognised() throws {
        let jpeg = try XCTUnwrap(UIImage(data: png())?.jpegData(compressionQuality: 0.8))
        XCTAssertEqual(try ImagePayload.parse(jpeg.base64EncodedString()).kind, .jpeg)
        let webpHeader = Data([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20])
        XCTAssertEqual(try ImagePayload.parse(webpHeader.base64EncodedString()).kind, .webp)
    }

    func testRefusals() {
        func failure(_ text: String) -> String? {
            do {
                _ = try ImagePayload.parse(text)
                return nil
            } catch {
                return (error as? ImagePayload.Failure)?.message
            }
        }
        let good = png().base64EncodedString()
        XCTAssertEqual(failure(""), "no image data")
        XCTAssertEqual(failure("data:image/png;base64,"), "no image data")
        XCTAssertEqual(failure("data:image/png," + good), "not a base64 data URL")
        XCTAssertEqual(failure("data:image/png;base64"), "not a base64 data URL")
        XCTAssertEqual(failure("iVBO*RW0"), "invalid base64 at offset 4")
        XCTAssertEqual(failure(String(good.prefix(40)) + "é" + good.dropFirst(40)), "invalid base64 at offset 40")
        XCTAssertEqual(failure("iVBORw==AAAA"), "invalid base64 at offset 8", "data after the padding")
        XCTAssertEqual(failure("iVBORw0KG"), "invalid base64 length")
        XCTAssertEqual(failure(Data("hello, this is text".utf8).base64EncodedString()), "not a PNG, JPEG or WebP image")
        XCTAssertEqual(failure(Data("GIF89a......".utf8).base64EncodedString()), "not a PNG, JPEG or WebP image")
    }

    /// What the share sheet gets: a PNG file with a safe name, in its own folder, removed afterwards.
    func testSharedFile() throws {
        let payload = try ImagePayload.parse(png().base64EncodedString())
        let file = try SharedFiles.write(payload, suggestedName: "../yashogan pada 12.jpg")
        XCTAssertEqual(file.lastPathComponent, "yashogan_pada_12.png")
        XCTAssertEqual(file.deletingLastPathComponent().deletingLastPathComponent().standardizedFileURL.path,
                       SharedFiles.root.standardizedFileURL.path)
        XCTAssertEqual(try Data(contentsOf: file), payload.data)
        let second = try SharedFiles.write(payload, suggestedName: "../yashogan pada 12.jpg")
        XCTAssertNotEqual(second, file, "a second share never overwrites the first")
        SharedFiles.remove(file)
        XCTAssertFalse(FileManager.default.fileExists(atPath: file.deletingLastPathComponent().path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: second.path))
        SharedFiles.removeAll()
        XCTAssertFalse(FileManager.default.fileExists(atPath: second.path))
    }
}

final class FileNamesTests: XCTestCase {
    func testNames() {
        let cases: [(String, String)] = [
            ("yashogan-pada-12.png", "yashogan-pada-12.png"),
            ("yashogan-pada-229b-2of3.png", "yashogan-pada-229b-2of3.png"),
            ("card.jpeg", "card.png"),
            ("../../etc/passwd", "passwd.png"),
            ("..\\..\\evil.png", "evil.png"),
            ("a b?c*d.png", "a_b_c_d.png"),
            ("પદ ૧૨ શ્રી વલ્લભ.png", "પદ_૧૨_શ્રી_વલ્લભ.png"),
            ("पद १२.png", "पद_१२.png"),
            ("", "kirtan.png"),
            ("   ", "kirtan.png"),
            ("?!.png", "kirtan.png"),
            (".hidden", "hidden.png"),
            ("__x__.png", "x__.png"),
            ("a\u{202E}gnp.exe", "a_gnp.png"),
            ("a\u{0}b", "a_b.png"),
        ]
        for (input, expected) in cases {
            XCTAssertEqual(FileNames.safe(input, extension: "png"), expected, input)
        }
    }

    func testLength() {
        let long = String(repeating: "ક", count: 200)
        let name = FileNames.safe(long, extension: "png")
        XCTAssertEqual(name.unicodeScalars.count, FileNames.maxScalars + 4)
        XCTAssertTrue(name.hasSuffix(".png"))
        let spaced = FileNames.safe(String(repeating: "ab ", count: 60), extension: "jpg")
        XCTAssertLessThanOrEqual(spaced.unicodeScalars.count, FileNames.maxScalars + 4)
        XCTAssertFalse(spaced.dropLast(4).hasSuffix("_"))
    }
}

final class PageThemeTests: XCTestCase {
    /// The colours the host shows around the page are those of the page's stylesheet, theme by theme.
    func testColoursMatchTheStylesheet() throws {
        let css = try String(contentsOf: SiteFiles.bundled.root.appendingPathComponent("css/app.css"), encoding: .utf8)
        let selectors: [PageTheme: String] = [.light: ".t-light {", .sepia: ".t-sepia {", .dark: ".t-dark {"]
        for theme in PageTheme.allCases {
            let start = try XCTUnwrap(css.range(of: selectors[theme]!), "\(theme) block")
            let block = css[start.upperBound...].prefix { $0 != "}" }
            XCTAssertEqual(hex(of: "--paper", in: block), theme.paperHex, "\(theme) --paper")
            XCTAssertEqual(hex(of: "--bar", in: block), theme.barHex, "\(theme) --bar")
        }
    }

    /// The status bar text is light, so the bar under it must be dark in every theme.
    func testStatusBarIsReadable() {
        for theme in PageTheme.allCases {
            XCTAssertEqual(theme.statusBarStyle, .lightContent)
            XCTAssertLessThan(luminance(theme.barHex), 0.1, "\(theme)")
        }
    }

    /// The launch screen shows the splash colour of the page, light and dark.
    func testLaunchColour() throws {
        let colour = try XCTUnwrap(UIColor(named: "LaunchBackground"))
        XCTAssertEqual(rgb(colour.resolvedColor(with: UITraitCollection(userInterfaceStyle: .light))), PageTheme.light.barHex)
        XCTAssertEqual(rgb(colour.resolvedColor(with: UITraitCollection(userInterfaceStyle: .dark))), PageTheme.dark.barHex)
    }

    private func hex(of property: String, in block: Substring) -> UInt32? {
        guard let range = block.range(of: property + ":") else { return nil }
        let value = block[range.upperBound...].drop { $0 == " " }.prefix { $0 != ";" }
        guard value.hasPrefix("#") else { return nil }
        return UInt32(value.dropFirst(), radix: 16)
    }

    private func rgb(_ colour: UIColor) -> UInt32 {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        colour.getRed(&r, green: &g, blue: &b, alpha: &a)
        return UInt32((r * 255).rounded()) << 16 | UInt32((g * 255).rounded()) << 8 | UInt32((b * 255).rounded())
    }

    private func luminance(_ hex: UInt32) -> Double {
        func channel(_ v: UInt32) -> Double {
            let c = Double(v) / 255
            return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(hex >> 16 & 0xFF) + 0.7152 * channel(hex >> 8 & 0xFF) + 0.0722 * channel(hex & 0xFF)
    }
}
