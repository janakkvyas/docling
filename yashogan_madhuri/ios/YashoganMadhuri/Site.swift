import Foundation

/// The address the bundled site is served under.
///
/// The scheme and host form the page's origin, and WebKit keeps the reader's favourites, recent padas and
/// settings (`localStorage`) per origin. **They must never change**: a new scheme or host would start every
/// reader with empty favourites after an update.
///
/// - `yashogan`: a private scheme. WebKit lets an app serve its own scheme through a `WKURLSchemeHandler` (it
///   refuses http, https, file and other schemes it handles itself), and no web server can ever answer it.
/// - `localhost`: WebKit treats a localhost origin as potentially trustworthy, so the page gets the same web
///   APIs a secure page gets. The name is only a label here: nothing is ever looked up or connected.
enum Site {
    static let scheme = "yashogan"
    static let host = "localhost"
    /// The folder in the app bundle that holds the copy of `web/` (made by the "Copy web app" build phase).
    static let bundleFolder = "www"

    static var startURL: URL {
        URL(string: "\(scheme)://\(host)/index.html")!
    }

    /// True for any URL of the bundled site (whatever its path, query or fragment).
    static func isSiteURL(_ url: URL?) -> Bool {
        guard let url = url, let scheme = url.scheme, let host = url.host else { return false }
        return scheme.lowercased() == Site.scheme && host.lowercased() == Site.host && url.port == nil
            && url.user == nil && url.password == nil
    }

    /// True when a security origin reported by WebKit is the bundled site's origin.
    static func isSiteOrigin(protocol proto: String, host: String, port: Int) -> Bool {
        proto.lowercased() == scheme && host.lowercased() == Site.host && port == 0
    }
}
