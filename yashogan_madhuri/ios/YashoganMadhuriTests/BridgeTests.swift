import JavaScriptCore
import XCTest
@testable import YashoganMadhuri

final class BridgeTests: XCTestCase {
    private func message(_ method: String, _ args: [Any], anchor: Any? = nil) -> [String: Any] {
        var body: [String: Any] = ["method": method, "args": args]
        if let anchor = anchor { body["anchor"] = anchor }
        return body
    }

    func testCallsWithAllArguments() {
        XCTAssertEqual(BridgeMessage.decode(message("shareText", ["પદ", "subject"])),
                       .call(.shareText(text: "પદ", subject: "subject"), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("shareImage", ["iVBOR", "a.png", "cap"], anchor: ["x": 10, "y": 20.5])),
                       .call(.shareImage(base64: "iVBOR", fileName: "a.png", caption: "cap"),
                             anchor: CGPoint(x: 10, y: 20.5)))
        XCTAssertEqual(BridgeMessage.decode(message("saveImage", ["iVBOR", "a.png"])),
                       .call(.saveImage(base64: "iVBOR", fileName: "a.png"), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("copyText", ["x"])), .call(.copyText("x"), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("setTheme", ["sepia"])), .call(.setTheme(.sepia), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("setCanGoBack", [false])), .call(.setCanGoBack(false), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("setKeepScreenOn", [true])), .call(.setKeepScreenOn(true), anchor: nil))
    }

    func testOptionalArgumentsMayBeLeftOut() {
        XCTAssertEqual(BridgeMessage.decode(message("shareText", ["t"])), .call(.shareText(text: "t", subject: ""), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("shareText", ["t", NSNull()])),
                       .call(.shareText(text: "t", subject: ""), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("shareImage", ["d", NSNull(), "undefined"])),
                       .call(.shareImage(base64: "d", fileName: "", caption: ""), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("saveImage", ["d"])),
                       .call(.saveImage(base64: "d", fileName: ""), anchor: nil))
    }

    func testBadCallsAreRefusedWithAReason() {
        XCTAssertEqual(BridgeMessage.decode(message("shareText", [])), .reject(action: "shareText", message: "nothing to share"))
        XCTAssertEqual(BridgeMessage.decode(message("shareText", [""])), .reject(action: "shareText", message: "nothing to share"))
        XCTAssertEqual(BridgeMessage.decode(message("shareText", [42])), .reject(action: "shareText", message: "invalid arguments"))
        XCTAssertEqual(BridgeMessage.decode(message("copyText", [NSNull()])), .reject(action: "copyText", message: "nothing to copy"))
        XCTAssertEqual(BridgeMessage.decode(message("copyText", [["a"]])), .reject(action: "copyText", message: "invalid arguments"))
        XCTAssertEqual(BridgeMessage.decode(message("shareImage", [])), .reject(action: "shareImage", message: "no image data"))
        XCTAssertEqual(BridgeMessage.decode(message("shareImage", ["d", 3])), .reject(action: "shareImage", message: "invalid arguments"))
        XCTAssertEqual(BridgeMessage.decode(message("saveImage", [""])), .reject(action: "saveImage", message: "no image data"))

        let longText = String(repeating: "અ", count: Bridge.maxTextLength + 1)
        XCTAssertEqual(BridgeMessage.decode(message("shareText", [longText])), .reject(action: "shareText", message: "text too long"))
        XCTAssertEqual(BridgeMessage.decode(message("shareText", ["t", longText])), .reject(action: "shareText", message: "text too long"))
        XCTAssertEqual(BridgeMessage.decode(message("copyText", [longText])), .reject(action: "copyText", message: "text too long"))
        XCTAssertEqual(BridgeMessage.decode(message("shareImage", ["d", "", longText])),
                       .reject(action: "shareImage", message: "caption too long"))
    }

    func testOversizedPictureIsRefusedBeforeDecoding() {
        let huge = String(repeating: "A", count: Bridge.maxImageLength + 1)
        XCTAssertEqual(BridgeMessage.decode(message("shareImage", [huge, "a.png"])),
                       .reject(action: "shareImage", message: "image too large"))
        XCTAssertEqual(BridgeMessage.decode(message("saveImage", [huge])), .reject(action: "saveImage", message: "image too large"))
    }

    func testOptionalMethodsIgnoreBadArguments() {
        XCTAssertEqual(BridgeMessage.decode(message("setTheme", ["blue"])), .ignore)
        XCTAssertEqual(BridgeMessage.decode(message("setTheme", [1])), .ignore)
        XCTAssertEqual(BridgeMessage.decode(message("setTheme", [])), .ignore)
        XCTAssertEqual(BridgeMessage.decode(message("setCanGoBack", [1])), .ignore, "a number is not a boolean")
        XCTAssertEqual(BridgeMessage.decode(message("setCanGoBack", ["true"])), .ignore)
        XCTAssertEqual(BridgeMessage.decode(message("setKeepScreenOn", [])), .ignore)
        XCTAssertEqual(BridgeMessage.decode(message("appVersion", [])), .ignore)
        XCTAssertEqual(BridgeMessage.decode(message("eval", ["x"])), .ignore)
        XCTAssertEqual(BridgeMessage.decode("shareText"), .ignore)
        XCTAssertEqual(BridgeMessage.decode(["args": ["x"]]), .ignore)
    }

    func testBadAnchorsAreDropped() {
        XCTAssertEqual(BridgeMessage.decode(message("copyText", ["x"], anchor: ["x": "1", "y": 2] as [String: Any])), .call(.copyText("x"), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("copyText", ["x"], anchor: ["x": true, "y": 2] as [String: Any])), .call(.copyText("x"), anchor: nil))
        XCTAssertEqual(BridgeMessage.decode(message("copyText", ["x"], anchor: NSNull())), .call(.copyText("x"), anchor: nil))
    }

    /// The injected script, run in JavaScriptCore with a stand-in for the message handler: what the page's calls
    /// turn into, through the same decoder the app uses.
    func testInjectedScript() throws {
        let context = try XCTUnwrap(JSContext())
        var errors: [String] = []
        context.exceptionHandler = { _, value in errors.append(value?.toString() ?? "?") }
        context.evaluateScript("""
            var window = this; var posted = [];
            var document = { addEventListener: function () {} };
            window.webkit = { messageHandlers: { yashoganBridge: { postMessage: function (m) { posted.push(m); } } } };
            """)
        context.evaluateScript(Bridge.script(version: "1.0.0"))
        XCTAssertEqual(errors, [])

        XCTAssertEqual(context.evaluateScript("AndroidBridge.appVersion()").toString(), "1.0.0")
        let names = context.evaluateScript("Object.keys(AndroidBridge).sort().join(',')").toString()
        XCTAssertEqual(names, "appVersion,copyText,saveImage,setCanGoBack,setKeepScreenOn,setTheme,shareImage,shareText")
        XCTAssertEqual(context.evaluateScript("AndroidBridge.x = 1; AndroidBridge.x === undefined && Object.isFrozen(AndroidBridge)").toBool(), true)
        XCTAssertEqual(context.evaluateScript("typeof window.__yashoganAnchorRect").toString(), "function")
        XCTAssertEqual(context.evaluateScript("Object.keys(window).indexOf('__yashoganAnchorRect')").toInt32(), -1,
                       "the anchor function is hidden from the page's enumeration")
        XCTAssertTrue(context.evaluateScript(Bridge.anchorRectScript).isNull, "nothing tapped yet")
        context.evaluateScript("window.AndroidBridge = null")
        XCTAssertEqual(context.evaluateScript("typeof AndroidBridge.shareText").toString(), "function", "cannot be replaced")

        context.evaluateScript("""
            AndroidBridge.shareText('text');
            AndroidBridge.shareText('text', undefined);
            AndroidBridge.shareImage('iVBOR', 'card.png', 'caption');
            AndroidBridge.saveImage('iVBOR');
            AndroidBridge.copyText(12);
            AndroidBridge.setTheme('dark');
            AndroidBridge.setCanGoBack(1);
            AndroidBridge.setKeepScreenOn();
            """)
        XCTAssertEqual(errors, [])
        let posted = try XCTUnwrap(context.objectForKeyedSubscript("posted").toArray())
        XCTAssertEqual(posted.map(BridgeMessage.decode), [
            .call(.shareText(text: "text", subject: ""), anchor: nil),
            .call(.shareText(text: "text", subject: ""), anchor: nil),
            .call(.shareImage(base64: "iVBOR", fileName: "card.png", caption: "caption"), anchor: nil),
            .call(.saveImage(base64: "iVBOR", fileName: ""), anchor: nil),
            .call(.copyText("12"), anchor: nil),
            .call(.setTheme(.dark), anchor: nil),
            .call(.setCanGoBack(true), anchor: nil),
            .call(.setKeepScreenOn(false), anchor: nil),
        ])
    }

    /// iPad: "As text" in the page's own share sheet closes that sheet before it shares, so the tapped button is
    /// gone when the popover opens. The popover then points at the pada's Share button (under its title), and a
    /// button still on screen (the picture card's Share) is pointed at itself.
    func testPopoverAnchorFallsBackToThePadaShareButton() throws {
        let context = try XCTUnwrap(JSContext())
        var errors: [String] = []
        context.exceptionHandler = { _, value in errors.append(value?.toString() ?? "?") }
        context.evaluateScript("""
            var window = this; var posted = []; var listeners = {};
            window.innerWidth = 820; window.innerHeight = 1180;
            var padaShare = { isConnected: true, getBoundingClientRect: function () {
              return { left: 700, top: 10, right: 744, bottom: 54, width: 44, height: 44 }; } };
            var document = { addEventListener: function (type, f) { listeners[type] = f; },
              querySelector: function (q) { return q === '.tools [data-act="share"]' ? padaShare : null; } };
            window.webkit = { messageHandlers: { yashoganBridge: { postMessage: function (m) { posted.push(m); } } } };
            """)
        context.evaluateScript(Bridge.script(version: "1.0.0"))
        context.evaluateScript("""
            var closed = { isConnected: false, closest: function () { return this; } };
            listeners.touchend({ changedTouches: [{ clientX: 400, clientY: 1100 }], target: closed });
            AndroidBridge.shareText('pada');
            var card = { isConnected: true, closest: function () { return this; }, getBoundingClientRect: function () {
              return { left: 300, top: 1000, right: 500, bottom: 1050, width: 200, height: 50 }; } };
            listeners.click({ clientX: 410, clientY: 1020, target: card });
            AndroidBridge.shareImage('iVBOR', 'card.png', '');
            """)
        XCTAssertEqual(errors, [])
        let posted = try XCTUnwrap(context.objectForKeyedSubscript("posted").toArray())
        XCTAssertEqual(posted.map(BridgeMessage.decode), [
            .call(.shareText(text: "pada", subject: ""), anchor: CGPoint(x: 722, y: 32)),
            .call(.shareImage(base64: "iVBOR", fileName: "card.png", caption: ""), anchor: CGPoint(x: 400, y: 1025)),
        ])
        // after a rotation the popover is pointed again at the element last tapped, where it is now
        XCTAssertEqual(Bridge.rect(from: context.evaluateScript(Bridge.anchorRectScript).toObject()),
                       CGRect(x: 300, y: 1000, width: 200, height: 50))
        context.evaluateScript("card.isConnected = false;")
        XCTAssertEqual(Bridge.rect(from: context.evaluateScript(Bridge.anchorRectScript).toObject()),
                       CGRect(x: 700, y: 10, width: 44, height: 44))
    }

    func testResultScriptQuotesItsArguments() throws {
        let context = try XCTUnwrap(JSContext())
        context.evaluateScript("var window = this; var got = null; window.onAndroidResult = function (a, ok, m) { got = [a, ok, m]; };")
        let nasty = "it's \"quoted\" </script>\u{2028}\n\\ ચિત્ર"
        context.evaluateScript(Bridge.resultScript(action: "saveImage", ok: false, message: nasty))
        let got = try XCTUnwrap(context.objectForKeyedSubscript("got").toArray())
        XCTAssertEqual(got[0] as? String, "saveImage")
        XCTAssertEqual(got[1] as? Bool, false)
        XCTAssertEqual(got[2] as? String, nasty)

        context.evaluateScript("window.onAndroidResult = undefined;")
        XCTAssertNotNil(context.evaluateScript(Bridge.resultScript(action: "copyText", ok: true, message: "copied")))
        XCTAssertNil(context.exception)
    }

    func testAnchorRect() {
        XCTAssertEqual(Bridge.rect(from: ["x": 10, "y": 20.5, "width": 48, "height": 44] as [String: Any]),
                       CGRect(x: 10, y: 20.5, width: 48, height: 44))
        XCTAssertNil(Bridge.rect(from: nil))
        XCTAssertNil(Bridge.rect(from: NSNull()))
        XCTAssertNil(Bridge.rect(from: ["x": 10, "y": 20, "width": 0, "height": 44] as [String: Any]), "an empty element")
        XCTAssertNil(Bridge.rect(from: ["x": "10", "y": 20, "width": 48, "height": 44] as [String: Any]))
        XCTAssertNil(Bridge.rect(from: ["x": true, "y": 20, "width": 48, "height": 44] as [String: Any]))
        XCTAssertNil(Bridge.rect(from: ["x": Double.nan, "y": 20, "width": 48, "height": 44] as [String: Any]))
    }

    func testBackScript() throws {
        let context = try XCTUnwrap(JSContext())
        context.evaluateScript("var window = this;")
        XCTAssertTrue(context.evaluateScript(Bridge.backScript).isNull)
        context.evaluateScript("window.onAndroidBack = function () { return true; };")
        XCTAssertEqual(context.evaluateScript(Bridge.backScript).toBool(), true)
        context.evaluateScript("window.onAndroidBack = function () { throw new Error('x'); };")
        XCTAssertEqual(context.evaluateScript(Bridge.backScript).toBool(), false)
    }
}
