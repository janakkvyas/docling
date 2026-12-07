import UIKit
import WebKit

/// The app's one screen: a WKWebView showing the bundled site, full screen and edge to edge.
final class WebViewController: UIViewController {
    private(set) var webView: WKWebView!
    private var theme: PageTheme?
    private var canGoBack = true
    private var keepScreenOn = false
    private var isActive = true
    /// Ends of the web content process: reloads stop after three within 30 seconds.
    private var reloadGuard = ReloadGuard()
    /// A reload after such an end is under way (until the page has loaded or failed).
    private var isReloading = false
    /// The native "tap to reload" screen, shown when reloads have stopped.
    private var stoppedView: UIView?
    /// Where the open share popover points (iPad), and the size of the web view when it was placed there.
    private var popoverAnchor: (point: CGPoint, size: CGSize)?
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
        // The page asks for no rubber-banding (`overscroll-behavior-y: none` in app.css), which WebKit honours only
        // from iOS 16 on. Without it, pulling the page down would show the paper colour under the white status bar.
        webView.scrollView.bounces = false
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

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: nil) { [weak self] _ in self?.pointPopoverAtTappedElement() }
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
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "no-network",
                                                               encodedContentRuleList: Site.blockedLoadsRules) {
            [weak self] list, error in
            if let list = list {
                self?.webView.configuration.userContentController.add(list)
            } else {
                NSLog("YashoganMadhuri: the content rule list did not compile: %@", String(describing: error))
            }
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

    /// iOS may end the web content process while the app is in the background without telling the web view's
    /// delegate until the page is used again; the reader would come back to a blank screen. Ask the page for a
    /// sign of life and reload it if its process is gone (the page restores its place from its own storage). Not
    /// while a reload is already under way or the "tap to reload" screen is shown.
    func sceneWillEnterForeground() {
        guard !isReloading, stoppedView == nil else { return }
        webView.evaluateJavaScript("1") { [weak self] _, error in
            guard let self = self, !self.isReloading, self.stoppedView == nil,
                  let error = error as? WKError, error.code == .webContentProcessTerminated else { return }
            self.webContentProcessEnded()
        }
    }

    /// The web content process has ended: reload, unless it has ended too often in a short time.
    private func webContentProcessEnded() {
        if reloadGuard.processEnded() {
            reload()
        } else {
            NSLog("YashoganMadhuri: the page's process ended %ld times in %.0f s; reloads stopped",
                  reloadGuard.ends.count, reloadGuard.window)
            showStopped()
        }
    }

    private func reload() {
        isReloading = true
        if Site.isSiteURL(webView.url) {
            webView.reload()
        } else {
            webView.load(URLRequest(url: Site.startURL))
        }
    }

    /// A plain native screen over the page: a message, and a tap anywhere reloads it.
    private func showStopped() {
        isReloading = false
        guard stoppedView == nil else { return }
        let screen = UIView()
        screen.backgroundColor = UIColor(named: "LaunchBackground")
        let label = UILabel()
        label.text = Self.stoppedMessage
        label.textColor = .white
        label.font = UIFont.preferredFont(forTextStyle: .title3)
        label.adjustsFontForContentSizeCategory = true
        label.numberOfLines = 0
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        screen.addSubview(label)
        screen.isAccessibilityElement = true
        screen.accessibilityLabel = Self.stoppedMessage
        screen.accessibilityTraits = .button
        screen.accessibilityIdentifier = "reload"
        screen.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(reloadTapped)))
        screen.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(screen)
        NSLayoutConstraint.activate([
            screen.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            screen.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            screen.topAnchor.constraint(equalTo: view.topAnchor),
            screen.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            label.leadingAnchor.constraint(equalTo: screen.safeAreaLayoutGuide.leadingAnchor, constant: 32),
            label.trailingAnchor.constraint(equalTo: screen.safeAreaLayoutGuide.trailingAnchor, constant: -32),
            label.centerYAnchor.constraint(equalTo: screen.centerYAnchor),
        ])
        stoppedView = screen
    }

    @objc private func reloadTapped() {
        stoppedView?.removeFromSuperview()
        stoppedView = nil
        reloadGuard.reset()
        reload()
    }

    /// The words of the "tap to reload" screen in the app's language (English, Gujarati or Hindi).
    static var stoppedMessage: String {
        switch Bundle.main.preferredLocalizations.first {
        case "gu": return "પાનું અટકી ગયું. ફરી ખોલવા માટે અહીં દબાવો."
        case "hi": return "पृष्ठ रुक गया। फिर से खोलने के लिए यहाँ दबाएँ।"
        default: return "The page stopped. Tap here to open it again."
        }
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
        // Whether a sheet is open is read from UIKit itself, so that a completion handler that never runs cannot
        // block sharing for the rest of the session.
        guard presentedViewController == nil else {
            cleanup?()
            report(action, ok: false, "a share sheet is already open")
            return
        }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.completionWithItemsHandler = { [weak self] _, _, _, error in
            self?.popoverAnchor = nil
            cleanup?()
            if let error = error { self?.report(action, ok: false, error.localizedDescription) }
        }
        popoverAnchor = nil
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = webView
            popover.delegate = self
            let bounds = webView.bounds
            if let point = anchor, bounds.contains(point) {
                popover.sourceRect = CGRect(x: point.x - 1, y: point.y - 1, width: 2, height: 2)
                popover.permittedArrowDirections = .any
                popoverAnchor = (point, bounds.size)
            } else {
                popover.sourceRect = CGRect(x: bounds.midX, y: bounds.midY, width: 0, height: 0)
                popover.permittedArrowDirections = []
            }
        }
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

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isReloading = false
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        isReloading = false
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        isReloading = false
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webContentProcessEnded()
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

extension WebViewController {
    /// Once the page has been laid out for the new size, the share popover (iPad) is pointed at the element that
    /// opened it, wherever that element is now. Until then, and when it is gone, PopoverAnchor's estimate stands.
    fileprivate func pointPopoverAtTappedElement() {
        guard popoverAnchor != nil, let popover = presentedViewController?.popoverPresentationController else { return }
        webView.evaluateJavaScript(Bridge.anchorRectScript) { [weak self] result, _ in
            guard let self = self, self.popoverAnchor != nil, let rect = Bridge.rect(from: result),
                  self.webView.bounds.intersects(rect) else { return }
            let visible = rect.intersection(self.webView.bounds)
            popover.sourceRect = visible
            popover.containerView?.setNeedsLayout()
            self.popoverAnchor = (CGPoint(x: visible.midX, y: visible.midY), self.webView.bounds.size)
        }
    }
}

extension WebViewController: UIPopoverPresentationControllerDelegate {
    /// After a rotation or a change of window size the tapped button has moved: point the popover at where it is
    /// now (PopoverAnchor), or at the middle of the page if it was opened without a tap.
    func popoverPresentationController(_ popoverPresentationController: UIPopoverPresentationController,
                                       willRepositionPopoverTo rect: UnsafeMutablePointer<CGRect>,
                                       in view: AutoreleasingUnsafeMutablePointer<UIView>) {
        let size = webView.bounds.size
        view.pointee = webView
        guard let anchor = popoverAnchor else {
            rect.pointee = CGRect(x: size.width / 2, y: size.height / 2, width: 0, height: 0)
            return
        }
        let point = PopoverAnchor.moved(anchor.point, from: anchor.size, to: size)
        popoverAnchor = (point, size)
        rect.pointee = CGRect(x: point.x - 1, y: point.y - 1, width: 2, height: 2)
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
