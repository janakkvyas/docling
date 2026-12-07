import UIKit
import WebKit

/// The app's one screen: a WKWebView showing the bundled site, full screen and edge to edge.
final class WebViewController: UIViewController {
    private(set) var webView: WKWebView!
    private var theme: PageTheme?
    private var canGoBack = true
    private var keepScreenOn = false
    private var isActive = true
    private var sharing = false
    private lazy var edgeSwipe: UIScreenEdgePanGestureRecognizer = {
        let swipe = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(edgeSwiped(_:)))
        swipe.edges = .left
        swipe.delegate = self
        return swipe
    }()

    /// Website data (favourites, settings) is erased before loading; set by the UI tests only (debug builds).
    var resetWebsiteData = false

    override var preferredStatusBarStyle: UIStatusBarStyle { (theme ?? .light).statusBarStyle }

    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default() // persistent: favourites survive
        configuration.setURLSchemeHandler(SiteSchemeHandler(files: .bundled), forURLScheme: Site.scheme)
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.preferences.isFraudulentWebsiteWarningEnabled = false // nothing comes from the web
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.dataDetectorTypes = []
        configuration.allowsInlineMediaPlayback = false
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        configuration.allowsAirPlayForMediaPlayback = false
        configuration.allowsPictureInPictureMediaPlayback = false
        configuration.suppressesIncrementalRendering = false
        configuration.ignoresViewportScaleLimits = false

        let controller = configuration.userContentController
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        controller.addUserScript(WKUserScript(source: Bridge.script(version: version), injectionTime: .atDocumentStart,
                                              forMainFrameOnly: true))
        controller.add(WeakMessageHandler(self), name: Bridge.handlerName)

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsLinkPreview = false
        webView.allowsBackForwardNavigationGestures = false
        webView.isOpaque = false // until the page paints, the launch colour behind it shows, never white
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never // the page pads itself with env(safe-area-inset-*)
        webView.scrollView.keyboardDismissMode = .none
        if #available(iOS 16.4, *) {
            #if DEBUG
            webView.isInspectable = true
            #else
            webView.isInspectable = false
            #endif
        }
        webView.accessibilityIdentifier = "page"
        self.webView = webView

        let root = UIView()
        root.backgroundColor = UIColor(named: "LaunchBackground")
        webView.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            webView.topAnchor.constraint(equalTo: root.topAnchor),
            webView.bottomAnchor.constraint(equalTo: root.bottomAnchor),
        ])
        root.addGestureRecognizer(edgeSwipe)
        view = root
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        SharedFiles.removeAll()
        prepareAndLoad()
    }

    /// Blocks every load that is not the bundled site (a third line behind the page's Content-Security-Policy and
    /// the navigation policy below), then loads the start page.
    private func prepareAndLoad() {
        let group = DispatchGroup()
        if resetWebsiteData {
            group.enter()
            WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(),
                                                    modifiedSince: .distantPast) { group.leave() }
        }
        group.enter()
        let rules = """
        [{"trigger":{"url-filter":"^(https?|wss?|ftp|blob|file):"},"action":{"type":"block"}}]
        """
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "no-network",
                                                               encodedContentRuleList: rules) { [weak self] list, _ in
            if let list = list { self?.webView.configuration.userContentController.add(list) }
            group.leave()
        }
        group.notify(queue: .main) { [weak self] in
            self?.webView.load(URLRequest(url: Site.startURL))
        }
    }

    // MARK: Life cycle of the scene

    func sceneDidBecomeActive() {
        isActive = true
        applyKeepScreenOn()
    }

    func sceneDidEnterBackground() {
        isActive = false
        applyKeepScreenOn()
    }

    private func applyKeepScreenOn() {
        UIApplication.shared.isIdleTimerDisabled = keepScreenOn && isActive
    }

    // MARK: The bridge

    fileprivate func receive(_ message: WKScriptMessage) {
        guard message.webView === webView, message.frameInfo.isMainFrame,
              Site.isSiteOrigin(protocol: message.frameInfo.securityOrigin.protocol,
                                host: message.frameInfo.securityOrigin.host,
                                port: message.frameInfo.securityOrigin.port),
              Site.isSiteURL(webView.url) else { return }
        switch BridgeMessage.decode(message.body) {
        case .ignore:
            break
        case .reject(let action, let reason):
            report(action, ok: false, reason)
        case .call(let call, let anchor):
            perform(call, anchor: anchor)
        }
    }

    private func perform(_ call: BridgeCall, anchor: CGPoint?) {
        switch call {
        case .shareText(let text, let subject):
            presentShareSheet(items: ShareItems.text(text, subject: subject), action: "shareText", anchor: anchor,
                              cleanup: nil)
        case .shareImage(let base64, let fileName, let caption):
            decode(base64, action: "shareImage") { [weak self] payload in
                guard let self = self else { return }
                do {
                    let file = try SharedFiles.write(payload, suggestedName: fileName)
                    self.presentShareSheet(
                        items: ShareItems.image(file: file, typeIdentifier: payload.kind.uniformTypeIdentifier,
                                                caption: caption),
                        action: "shareImage", anchor: anchor, cleanup: { SharedFiles.remove(file) })
                } catch {
                    self.report("shareImage", ok: false, "the picture could not be written")
                }
            }
        case .saveImage(let base64, let fileName):
            decode(base64, action: "saveImage") { [weak self] payload in
                let name = FileNames.safe(fileName, extension: payload.kind.fileExtension)
                PhotoSaver.save(payload, fileName: name) { ok, message in
                    self?.report("saveImage", ok: ok, message)
                }
            }
        case .copyText(let text):
            UIPasteboard.general.string = text
            report("copyText", ok: true, "copied")
        case .setTheme(let theme):
            apply(theme)
        case .setCanGoBack(let can):
            canGoBack = can
            edgeSwipe.isEnabled = can
        case .setKeepScreenOn(let on):
            keepScreenOn = on
            applyKeepScreenOn()
        }
    }

    /// Decodes a picture off the main thread; failures go back to the page.
    private func decode(_ base64: String, action: String, then use: @escaping (ImagePayload) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let result = Result { try ImagePayload.parse(base64) }
            DispatchQueue.main.async {
                switch result {
                case .success(let payload): use(payload)
                case .failure(let error):
                    let message = (error as? ImagePayload.Failure)?.message ?? "invalid image"
                    self?.report(action, ok: false, message)
                }
            }
        }
    }

    private func presentShareSheet(items: [Any], action: String, anchor: CGPoint?, cleanup: (() -> Void)?) {
        guard !sharing, presentedViewController == nil else {
            cleanup?()
            report(action, ok: false, "a share sheet is already open")
            return
        }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.completionWithItemsHandler = { [weak self] _, _, _, error in
            self?.sharing = false
            cleanup?()
            if let error = error { self?.report(action, ok: false, error.localizedDescription) }
        }
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = webView
            let bounds = webView.bounds
            if let point = anchor, bounds.contains(point) {
                popover.sourceRect = CGRect(x: point.x - 1, y: point.y - 1, width: 2, height: 2)
                popover.permittedArrowDirections = .any
            } else {
                popover.sourceRect = CGRect(x: bounds.midX, y: bounds.midY, width: 0, height: 0)
                popover.permittedArrowDirections = []
            }
        }
        sharing = true
        present(sheet, animated: true) { [weak self] in
            self?.report(action, ok: true, "share sheet opened")
        }
    }

    private func report(_ action: String, ok: Bool, _ message: String) {
        webView.evaluateJavaScript(Bridge.resultScript(action: action, ok: ok, message: message), completionHandler: nil)
    }

    private func apply(_ theme: PageTheme) {
        self.theme = theme
        view.backgroundColor = theme.paperColor
        webView.underPageBackgroundColor = theme.paperColor
        setNeedsStatusBarAppearanceUpdate()
    }

    // MARK: Back

    @objc private func edgeSwiped(_ swipe: UIScreenEdgePanGestureRecognizer) {
        guard swipe.state == .ended, canGoBack else { return }
        let travel = swipe.translation(in: view).x
        let speed = swipe.velocity(in: view).x
        guard travel > 40 || speed > 300 else { return }
        goBack()
    }

    /// Asks the page to go back (`window.onAndroidBack()`); a page without that function goes back in history.
    func goBack() {
        webView.evaluateJavaScript(Bridge.backScript) { [weak self] result, _ in
            guard let self = self else { return }
            if result == nil || result is NSNull, self.webView.canGoBack {
                self.webView.goBack()
            }
        }
    }

    /// A newly loaded document starts like the Android host: back is asked of the page, the screen may sleep.
    private func documentStarted() {
        canGoBack = true
        edgeSwipe.isEnabled = true
        keepScreenOn = false
        applyKeepScreenOn()
    }
}

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // target=_blank (no target frame) and anything outside the bundled site are refused
        if navigationAction.targetFrame != nil, Site.isSiteURL(navigationAction.request.url) {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(navigationResponse.canShowMIMEType && Site.isSiteURL(navigationResponse.response.url)
                        ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        documentStarted()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if Site.isSiteURL(webView.url) {
            webView.reload()
        } else {
            webView.load(URLRequest(url: Site.startURL))
        }
    }
}

extension WebViewController: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        nil // window.open and target=_blank open nothing
    }

    func webView(_ webView: WKWebView, contextMenuConfigurationForElement elementInfo: WKContextMenuElementInfo,
                 completionHandler: @escaping (UIContextMenuConfiguration?) -> Void) {
        completionHandler(nil) // no link previews or link menus
    }
}

extension WebViewController: UIGestureRecognizerDelegate {
    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                           shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        gestureRecognizer === edgeSwipe
    }
}

/// Keeps WKUserContentController from holding the view controller strongly.
private final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WebViewController?

    init(_ target: WebViewController) {
        self.target = target
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.receive(message)
    }
}
