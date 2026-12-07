import Foundation
import WebKit

/// Maps request URLs of the bundled site to files in the app bundle's `www` folder.
///
/// Only regular files inside `root` are ever served: the URL must be on the site's scheme and host, its path
/// may not contain empty, `.` or `..` segments, backslashes or NUL, and the file found must still lie inside
/// `root` once symbolic links are resolved. Everything else is "not found".
struct SiteFiles {
    let root: URL

    init(root: URL) {
        self.root = root.standardizedFileURL.resolvingSymlinksInPath()
    }

    /// The site folder inside the app bundle.
    static var bundled: SiteFiles {
        SiteFiles(root: Bundle.main.bundleURL.appendingPathComponent(Site.bundleFolder, isDirectory: true))
    }

    /// The path relative to the site root that `url` asks for, or nil if the URL is not a safe site path.
    /// A path ending in `/` (or empty) asks for that folder's `index.html`.
    static func relativePath(for url: URL) -> String? {
        guard Site.isSiteURL(url) else { return nil }
        // percentEncodedPath keeps "%2F" apart from "/", so an encoded slash cannot create a segment
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        var encoded = components.percentEncodedPath
        if encoded.isEmpty { encoded = "/" }
        guard encoded.hasPrefix("/") else { return nil }
        encoded.removeFirst()
        if encoded.isEmpty || encoded.hasSuffix("/") { encoded += "index.html" }
        var segments: [String] = []
        for raw in encoded.split(separator: "/", omittingEmptySubsequences: false) {
            guard let segment = String(raw).removingPercentEncoding else { return nil }
            if segment.isEmpty || segment == "." || segment == ".." { return nil }
            if segment.contains("/") || segment.contains("\\") || segment.contains("\0") { return nil }
            segments.append(segment)
        }
        return segments.joined(separator: "/")
    }

    /// The file that serves `url`, or nil (404).
    func file(for url: URL) -> URL? {
        guard let relative = SiteFiles.relativePath(for: url) else { return nil }
        let candidate = root.appendingPathComponent(relative, isDirectory: false)
        let resolved = candidate.resolvingSymlinksInPath()
        guard resolved.path.hasPrefix(root.path + "/") else { return nil }
        guard let values = try? resolved.resourceValues(forKeys: [.isRegularFileKey]),
              values.isRegularFile == true else { return nil }
        return resolved
    }

    /// MIME types of every kind of file in web/ (and a few more), by extension.
    static let mimeTypes: [String: String] = [
        "html": "text/html",
        "htm": "text/html",
        "css": "text/css",
        "js": "text/javascript",
        "mjs": "text/javascript",
        "json": "application/json",
        "webmanifest": "application/manifest+json",
        "txt": "text/plain",
        "xml": "application/xml",
        "svg": "image/svg+xml",
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "gif": "image/gif",
        "webp": "image/webp",
        "ico": "image/x-icon",
        "ttf": "font/ttf",
        "otf": "font/otf",
        "woff": "font/woff",
        "woff2": "font/woff2",
    ]

    static func mimeType(forPath path: String) -> String {
        let name = path.split(separator: "/").last.map(String.init) ?? ""
        guard let dot = name.lastIndex(of: "."), dot != name.startIndex else { return "application/octet-stream" }
        let ext = name[name.index(after: dot)...].lowercased()
        return mimeTypes[ext] ?? "application/octet-stream"
    }

    /// The Content-Type header value: text types are declared UTF-8, so Gujarati and Devanagari in scripts and
    /// stylesheets decode correctly even without a charset in the file.
    static func contentType(forPath path: String) -> String {
        let mime = mimeType(forPath: path)
        let isText = mime.hasPrefix("text/") || mime == "application/json" || mime == "application/xml"
            || mime == "application/manifest+json" || mime == "image/svg+xml"
        return isText ? mime + "; charset=utf-8" : mime
    }

    /// Headers sent with every answer. The page's own Content-Security-Policy is in index.html.
    static func headers(contentType: String, length: Int) -> [String: String] {
        [
            "Content-Type": contentType,
            "Content-Length": String(length),
            "Cache-Control": "no-cache",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Cross-Origin-Opener-Policy": "same-origin",
        ]
    }

    /// The status, headers and body that answer `url`.
    func answer(for url: URL) -> (status: Int, headers: [String: String], body: Data) {
        if let file = file(for: url), let data = try? Data(contentsOf: file, options: .mappedIfSafe) {
            let path = SiteFiles.relativePath(for: url) ?? file.lastPathComponent
            return (200, SiteFiles.headers(contentType: SiteFiles.contentType(forPath: path), length: data.count), data)
        }
        let body = Data("Not Found".utf8)
        return (404, SiteFiles.headers(contentType: "text/plain; charset=utf-8", length: body.count), body)
    }
}

/// Serves the bundled site to the web view on `yashogan://localhost/`.
///
/// Files are read synchronously on the main thread when WebKit asks for them: they are small (the largest,
/// data/book.js, is about 1 MB and memory-mapped), and answering before `start` returns means a task can never be
/// answered after WebKit has stopped it, which would raise an exception.
final class SiteSchemeHandler: NSObject, WKURLSchemeHandler {
    let files: SiteFiles

    init(files: SiteFiles) {
        self.files = files
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }
        let answer = files.answer(for: url)
        guard let response = HTTPURLResponse(url: url, statusCode: answer.status, httpVersion: "HTTP/1.1",
                                             headerFields: answer.headers) else {
            urlSchemeTask.didFailWithError(URLError(.cannotParseResponse))
            return
        }
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(answer.body)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // every task is finished inside start(); nothing is ever pending
    }
}
