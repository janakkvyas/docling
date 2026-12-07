import Foundation

/// Decides whether the page may be reloaded after iOS ended its web content process.
///
/// A page that brings its process down again at every load would otherwise be reloaded without end, the phone
/// working hard behind a blank screen. The guard counts the ends within a short window: up to `limit - 1` of them
/// the page is reloaded; at the `limit`-th within `window` seconds the app stops and shows its own "tap to reload"
/// screen. A tap there (`reset()`) starts the count again.
struct ReloadGuard {
    let limit: Int
    let window: TimeInterval
    private(set) var ends: [Date] = []

    init(limit: Int = 3, window: TimeInterval = 30) {
        self.limit = limit
        self.window = window
    }

    /// Records an end of the web content process at `now`; true if the page may be reloaded.
    mutating func processEnded(at now: Date = Date()) -> Bool {
        ends = ends.filter { now.timeIntervalSince($0) < window }
        ends.append(now)
        return ends.count < limit
    }

    mutating func reset() {
        ends = []
    }
}
