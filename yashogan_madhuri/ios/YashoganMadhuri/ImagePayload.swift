import Foundation

/// An image handed over by the page as base64: the output of `canvas.toDataURL("image/png")` as is, or the
/// plain base64 after its comma. Line breaks and missing padding are accepted; anything else that is not
/// base64 is refused, and the bytes must be a PNG, JPEG or WebP image (checked by their signature).
struct ImagePayload: Equatable {
    enum Kind: String {
        case png, jpeg, webp

        var fileExtension: String {
            switch self {
            case .png: return "png"
            case .jpeg: return "jpg"
            case .webp: return "webp"
            }
        }

        var uniformTypeIdentifier: String {
            switch self {
            case .png: return "public.png"
            case .jpeg: return "public.jpeg"
            case .webp: return "org.webmproject.webp"
            }
        }
    }

    struct Failure: Error, Equatable {
        let message: String
    }

    let data: Data
    let kind: Kind

    static func parse(_ text: String) throws -> ImagePayload {
        var body = Substring(text)
        if body.prefix(5).lowercased() == "data:" {
            guard let comma = body.firstIndex(of: ",") else { throw Failure(message: "not a base64 data URL") }
            guard body[..<comma].lowercased().hasSuffix(";base64") else {
                throw Failure(message: "not a base64 data URL")
            }
            body = body[body.index(after: comma)...]
        }
        let data = try decodeBase64(body)
        guard let kind = sniff(data) else { throw Failure(message: "not a PNG, JPEG or WebP image") }
        return ImagePayload(data: data, kind: kind)
    }

    /// Strict base64: the standard alphabet, whitespace ignored, padding optional but only at the end.
    static func decodeBase64(_ text: Substring) throws -> Data {
        var clean = [UInt8]()
        clean.reserveCapacity(text.utf8.count)
        var padding = 0
        for (offset, byte) in text.utf8.enumerated() {
            switch byte {
            case 0x20, 0x0A, 0x0D, 0x09:
                continue
            case UInt8(ascii: "="):
                padding += 1
                if padding > 2 { throw Failure(message: "invalid base64 at offset \(offset)") }
            case UInt8(ascii: "A")...UInt8(ascii: "Z"), UInt8(ascii: "a")...UInt8(ascii: "z"),
                 UInt8(ascii: "0")...UInt8(ascii: "9"), UInt8(ascii: "+"), UInt8(ascii: "/"):
                if padding > 0 { throw Failure(message: "invalid base64 at offset \(offset)") }
                clean.append(byte)
            default:
                throw Failure(message: "invalid base64 at offset \(offset)")
            }
        }
        if clean.isEmpty { throw Failure(message: "no image data") }
        switch clean.count % 4 {
        case 1: throw Failure(message: "invalid base64 length")
        case 2: clean.append(contentsOf: [UInt8(ascii: "="), UInt8(ascii: "=")])
        case 3: clean.append(UInt8(ascii: "="))
        default: break
        }
        guard let data = Data(base64Encoded: Data(clean)), !data.isEmpty else {
            throw Failure(message: "invalid base64")
        }
        return data
    }

    static func sniff(_ data: Data) -> Kind? {
        let head = [UInt8](data.prefix(12))
        if head.starts(with: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) { return .png }
        if head.starts(with: [0xFF, 0xD8, 0xFF]) { return .jpeg }
        if head.count >= 12, head.starts(with: [0x52, 0x49, 0x46, 0x46]),
           Array(head[8..<12]) == [0x57, 0x45, 0x42, 0x50] { return .webp }
        return nil
    }
}

/// File names for shared and saved pictures.
enum FileNames {
    static let maxScalars = 80
    static let defaultName = "kirtan"

    /// A name that is safe on every file system and in a share sheet: the last path segment of `requested`, its
    /// extension replaced by `ext`; letters of any script (with their vowel signs), digits, '-' and '_' kept;
    /// every other run of characters turned into one '_'; at most 80 characters; never hidden, never empty.
    static func safe(_ requested: String, extension ext: String) -> String {
        var base = requested.trimmingCharacters(in: .whitespacesAndNewlines)
        if let slash = base.lastIndex(where: { $0 == "/" || $0 == "\\" }) {
            base = String(base[base.index(after: slash)...])
        }
        if let dot = base.lastIndex(of: "."), dot != base.startIndex {
            base = String(base[..<dot])
        }
        var out = String.UnicodeScalarView()
        var count = 0
        var pendingSeparator = false
        for scalar in base.unicodeScalars {
            if count >= maxScalars { break }
            if scalar == "-" || scalar == "_" || CharacterSet.alphanumerics.contains(scalar) {
                if pendingSeparator && !out.isEmpty && count < maxScalars - 1 {
                    out.append("_")
                    count += 1
                }
                pendingSeparator = false
                out.append(scalar)
                count += 1
            } else {
                pendingSeparator = true
            }
        }
        var name = String(out)
        while name.hasPrefix("-") || name.hasPrefix("_") { name.removeFirst() }
        if name.isEmpty { name = defaultName }
        return name + "." + ext
    }
}
