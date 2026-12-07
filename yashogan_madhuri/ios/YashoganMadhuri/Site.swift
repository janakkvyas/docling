import CoreGraphics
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

    /// A WebKit content rule list that blocks every load from the network or the file system (a third line
    /// behind the page's Content-Security-Policy and the navigation policy). `blob:` and `data:` stay allowed:
    /// they hold data the page made itself, never leave the device, and the page's CSP allows them for pictures.
    /// One rule per scheme: WebKit's rule regular expressions have no alternation (`a|b`), and a list that does
    /// not compile is simply not applied.
    static let blockedLoadsRules = """
    [{"trigger":{"url-filter":"^https?:"},"action":{"type":"block"}},
     {"trigger":{"url-filter":"^wss?:"},"action":{"type":"block"}},
     {"trigger":{"url-filter":"^ftps?:"},"action":{"type":"block"}},
     {"trigger":{"url-filter":"^file:"},"action":{"type":"block"}}]
    """

    /// True when a security origin reported by WebKit is the bundled site's origin.
    static func isSiteOrigin(protocol proto: String, host: String, port: Int) -> Bool {
        proto.lowercased() == scheme && host.lowercased() == Site.host && port == 0
    }
}

/// Where an iPad share popover points after the screen changes size (rotation, Split View, Stage Manager).
///
/// The popover was opened from the point the reader tapped. After a resize the button that was tapped has moved
/// with the page's layout: a button near an edge (the top bar's Share, a sheet's buttons at the bottom) keeps its
/// distance from that edge, and anything in the middle third keeps its offset from the centre. The point is then
/// kept inside the view, so the popover never points off screen.
enum PopoverAnchor {
    static func moved(_ point: CGPoint, from old: CGSize, to new: CGSize) -> CGPoint {
        func axis(_ v: CGFloat, _ oldLength: CGFloat, _ newLength: CGFloat) -> CGFloat {
            guard oldLength > 0, newLength > 0 else { return v }
            let moved: CGFloat
            if v < oldLength / 3 {
                moved = v
            } else if v > oldLength * 2 / 3 {
                moved = newLength - (oldLength - v)
            } else {
                moved = newLength / 2 + (v - oldLength / 2)
            }
            return min(max(moved, 1), newLength - 1)
        }
        return CGPoint(x: axis(point.x, old.width, new.width), y: axis(point.y, old.height, new.height))
    }
}
