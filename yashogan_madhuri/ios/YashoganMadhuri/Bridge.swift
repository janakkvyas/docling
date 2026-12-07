import CoreGraphics
import Foundation

/// `window.AndroidBridge` on iOS (DESIGN.md, contracts 3 and 4): the same eight methods as the Android host.
///
/// A script injected at document start defines the object. Its methods normalise their arguments the way
/// Android's JavaScript interface does (null and undefined are "not given", strings are strings, flags are
/// booleans) and post `{method, args, anchor}` to the script message handler `yashoganBridge`. `anchor` is a point
/// in web view points for the share popover on iPad: the middle of the element last tapped if it is still on
/// screen, else the middle of the pada's Share button under its title (the page's own share sheet closes before it
/// shares), else the position of the last tap. `appVersion()` answers synchronously from a constant written into
/// the script.
enum Bridge {
    static let handlerName = "yashoganBridge"
    /// A hidden function of the injected script: the frame of the element the page was last tapped on.
    static let anchorFunction = "__yashoganAnchorRect"
    static let anchorRectScript = "(function(){var f=window.\(Bridge.anchorFunction);return typeof f==='function'?f():null;})();"

    /// The rectangle `anchorRectScript` answered, if it is a usable one.
    static func rect(from value: Any?) -> CGRect? {
        guard let dict = value as? [String: Any] else { return nil }
        var numbers: [CGFloat] = []
        for key in ["x", "y", "width", "height"] {
            guard let n = dict[key] as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(), n.doubleValue.isFinite else {
                return nil
            }
            numbers.append(CGFloat(n.doubleValue))
        }
        guard numbers[2] > 0, numbers[3] > 0 else { return nil }
        return CGRect(x: numbers[0], y: numbers[1], width: numbers[2], height: numbers[3])
    }

    static let maxTextLength = 100_000
    /// About 30 MB of image: far above what a kirtan card needs.
    static let maxImageLength = 40_000_000

    static func script(version: String) -> String {
        let versionLiteral = jsStringLiteral(version)
        return """
        (function () {
          'use strict';
          if (window.AndroidBridge) return;
          var handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.\(handlerName);
          if (!handler) return;
          var anchor = null;
          var anchorElement = null;
          var remember = function (e) {
            var p = e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e;
            if (typeof p.clientX === 'number' && typeof p.clientY === 'number') anchor = { x: p.clientX, y: p.clientY };
            var t = e.target;
            anchorElement = t && t.closest ? (t.closest('button, a, [role="button"]') || t) : null;
          };
          // the frame of an element still in the page and on screen, else null
          function frameOf(el) {
            if (!el || !el.isConnected || typeof el.getBoundingClientRect !== 'function') return null;
            var r = el.getBoundingClientRect();
            if (!(r.width > 0 && r.height > 0)) return null;
            var w = window.innerWidth, h = window.innerHeight;
            if (w > 0 && h > 0 && (r.right <= 0 || r.bottom <= 0 || r.left >= w || r.top >= h)) return null;
            return { x: r.left, y: r.top, width: r.width, height: r.height };
          }
          // What the share popover (iPad) points at: the element last tapped, where it is now; if it has gone (a
          // button of the page's own share sheet, which closes before the share starts), the pada's Share button
          // (.tools under the pada's title since the redesign of December 2026; before it, the top bar's).
          function anchorFrame() {
            return frameOf(anchorElement) ||
              frameOf(typeof document.querySelector === 'function' ? document.querySelector('.tools [data-act="share"]') : null);
          }
          Object.defineProperty(window, '\(anchorFunction)', { value: anchorFrame,
            writable: false, configurable: false, enumerable: false });
          document.addEventListener('touchend', remember, true);
          document.addEventListener('click', remember, true);
          function text(v) { return v === undefined || v === null ? null : String(v); }
          function post(method, args) {
            var f = anchorFrame();
            handler.postMessage({ method: method, args: args,
              anchor: f ? { x: f.x + f.width / 2, y: f.y + f.height / 2 } : anchor });
          }
          var bridge = {
            shareText: function (t, subject) { post('shareText', [text(t), text(subject)]); },
            shareImage: function (data, fileName, caption) { post('shareImage', [text(data), text(fileName), text(caption)]); },
            saveImage: function (data, fileName) { post('saveImage', [text(data), text(fileName)]); },
            copyText: function (t) { post('copyText', [text(t)]); },
            appVersion: function () { return \(versionLiteral); },
            setTheme: function (theme) { post('setTheme', [text(theme)]); },
            setCanGoBack: function (can) { post('setCanGoBack', [!!can]); },
            setKeepScreenOn: function (on) { post('setKeepScreenOn', [!!on]); }
          };
          Object.freeze(bridge);
          Object.defineProperty(window, 'AndroidBridge', { value: bridge, writable: false, configurable: false, enumerable: false });
        }());
        """
    }

    /// A JavaScript string literal for `value` (JSON, which is valid JavaScript since ES2019).
    static func jsStringLiteral(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]),
              let literal = String(data: data, encoding: .utf8) else { return "\"\"" }
        return literal
    }

    /// The script that delivers a result to `window.onAndroidResult(action, ok, message)`, if the page has it.
    static func resultScript(action: String, ok: Bool, message: String) -> String {
        "(function(){var f=window.onAndroidResult;if(typeof f==='function'){f(\(jsStringLiteral(action)),\(ok),"
            + "\(jsStringLiteral(message)));}})();"
    }

    /// Asks the page to go back: the answer is true or false, or null when the page has no `onAndroidBack`.
    static let backScript =
        "(function(){var f=window.onAndroidBack;if(typeof f!=='function')return null;try{return !!f();}catch(e){return false;}})();"
}

/// One call of the page, decoded and checked.
enum BridgeCall: Equatable {
    case shareText(text: String, subject: String)
    case shareImage(base64: String, fileName: String, caption: String)
    case saveImage(base64: String, fileName: String)
    case copyText(String)
    case setTheme(PageTheme)
    case setCanGoBack(Bool)
    case setKeepScreenOn(Bool)
}

/// What to do with a message from the page.
enum BridgeMessage: Equatable {
    /// Carry out the call; `anchor` is where the page was last tapped (web view points), if known.
    case call(BridgeCall, anchor: CGPoint?)
    /// Refuse it and tell the page through `onAndroidResult(action, false, message)`.
    case reject(action: String, message: String)
    /// Drop it silently (an unknown method, or an optional method with a bad argument, as on Android).
    case ignore

    static func decode(_ body: Any) -> BridgeMessage {
        guard let dict = body as? [String: Any], let method = dict["method"] as? String else { return .ignore }
        let args = dict["args"] as? [Any] ?? []
        let anchor = point(dict["anchor"])

        // An argument at `index`: nil when left out, null or undefined; .bad when present but of the wrong type.
        func string(_ index: Int) -> Arg<String> {
            guard index < args.count, !(args[index] is NSNull) else { return .missing }
            guard let value = args[index] as? String else { return .bad }
            return value == "undefined" ? .missing : .value(value)
        }
        func flag(_ index: Int) -> Bool? {
            guard index < args.count, let number = args[index] as? NSNumber,
                  CFGetTypeID(number) == CFBooleanGetTypeID() else { return nil }
            return number.boolValue
        }

        switch method {
        case "shareText":
            guard let text = string(0).text, let subject = string(1).text else {
                return .reject(action: method, message: "invalid arguments")
            }
            if text.isEmpty { return .reject(action: method, message: "nothing to share") }
            if text.utf16.count > Bridge.maxTextLength || subject.utf16.count > Bridge.maxTextLength {
                return .reject(action: method, message: "text too long")
            }
            return .call(.shareText(text: text, subject: subject), anchor: anchor)
        case "shareImage":
            guard let data = string(0).text, let name = string(1).text, let caption = string(2).text else {
                return .reject(action: method, message: "invalid arguments")
            }
            if data.isEmpty { return .reject(action: method, message: "no image data") }
            if data.utf16.count > Bridge.maxImageLength { return .reject(action: method, message: "image too large") }
            if caption.utf16.count > Bridge.maxTextLength { return .reject(action: method, message: "caption too long") }
            return .call(.shareImage(base64: data, fileName: name, caption: caption), anchor: anchor)
        case "saveImage":
            guard let data = string(0).text, let name = string(1).text else {
                return .reject(action: method, message: "invalid arguments")
            }
            if data.isEmpty { return .reject(action: method, message: "no image data") }
            if data.utf16.count > Bridge.maxImageLength { return .reject(action: method, message: "image too large") }
            return .call(.saveImage(base64: data, fileName: name), anchor: anchor)
        case "copyText":
            guard let text = string(0).text else { return .reject(action: method, message: "invalid arguments") }
            if text.isEmpty { return .reject(action: method, message: "nothing to copy") }
            if text.utf16.count > Bridge.maxTextLength { return .reject(action: method, message: "text too long") }
            return .call(.copyText(text), anchor: anchor)
        case "setTheme":
            guard case .value(let name) = string(0), let theme = PageTheme(rawValue: name) else { return .ignore }
            return .call(.setTheme(theme), anchor: nil)
        case "setCanGoBack":
            guard let can = flag(0) else { return .ignore }
            return .call(.setCanGoBack(can), anchor: nil)
        case "setKeepScreenOn":
            guard let on = flag(0) else { return .ignore }
            return .call(.setKeepScreenOn(on), anchor: nil)
        default:
            return .ignore
        }
    }

    private static func point(_ value: Any?) -> CGPoint? {
        guard let dict = value as? [String: Any], let x = dict["x"] as? NSNumber, let y = dict["y"] as? NSNumber,
              CFGetTypeID(x) != CFBooleanGetTypeID(), CFGetTypeID(y) != CFBooleanGetTypeID() else { return nil }
        let point = CGPoint(x: x.doubleValue, y: y.doubleValue)
        guard point.x.isFinite, point.y.isFinite else { return nil }
        return point
    }
}

private enum Arg<T> {
    case missing
    case bad
    case value(T)
}

private extension Arg where T == String {
    /// The text, "" when left out, nil when of the wrong type.
    var text: String? {
        switch self {
        case .missing: return ""
        case .bad: return nil
        case .value(let v): return v
        }
    }
}
