import SwiftUI
import WebKit
import AVFoundation

/// ウェブの裏フェスを映す枠。許可・振動・位置を iPhone の本物の機能につなぐ。
final class WebShell: NSObject, ObservableObject {
    @Published var failed = false

    let webView: WKWebView
    private let geo = GeoBridge()
    private let haptics = Haptics()
    /// 取り出している途中のファイル（主催者画面の記録など）の置き場所
    private var downloads: [ObjectIdentifier: URL] = [:]

    override init() {
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        // 音はタップを待たずに鳴らせる（捕獲の音・確保の音）
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.applicationNameForUserAgent = "UrafessApp/\(Site.version)"
        cfg.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: cfg)
        super.init()
        installBridge()

        cfg.userContentController.add(self, name: "geo")
        cfg.userContentController.add(self, name: "haptic")

        let bg = UIColor(red: 0x0E / 255, green: 0x0E / 255, blue: 0x0E / 255, alpha: 1)
        webView.isOpaque = false
        webView.backgroundColor = bg
        webView.underPageBackgroundColor = bg
        webView.scrollView.backgroundColor = bg
        // ホーム画面のアプリと同じに、画面の端まで使う（切り欠きの分はページが自分でよける）
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.allowsBackForwardNavigationGestures = false
        webView.allowsLinkPreview = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        #if DEBUG
        webView.isInspectable = true
        #endif

        // マイクを開いている間も振動を出せるようにする
        try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)

        geo.send = { [weak self] js in self?.run(js) }
        // 位置の許可が変わったら、次に開くページにも新しい状態を教える
        geo.onAuthChange = { [weak self] in self?.installBridge() }
        load()
    }

    /// ページが読み込まれる前に差し込む JavaScript を入れ直す（位置の許可のいまの状態を持たせる）
    private func installBridge() {
        let ucc = webView.configuration.userContentController
        ucc.removeAllUserScripts()
        ucc.addUserScript(WKUserScript(source: Bridge.script(version: Site.version), injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    func load() {
        failed = false
        webView.load(URLRequest(url: Site.start))
    }

    func reload() {
        failed = false
        if webView.url == nil { load() } else { webView.reload() }
    }

    private func run(_ js: String) {
        DispatchQueue.main.async { self.webView.evaluateJavaScript(js, completionHandler: nil) }
    }

    private var topController: UIViewController? {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        var top = scene?.keyWindow?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }
}

// MARK: - ページからの呼び出し（位置・振動）

extension WebShell: WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // 裏フェスのページからの呼び出しだけ受ける
        guard message.frameInfo.isMainFrame, Site.isOurs(message.frameInfo.request.url ?? webView.url) else { return }
        switch message.name {
        case "geo":
            guard let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
            if op == "start" { geo.start() } else if op == "stop" { geo.stop() }
        case "haptic":
            let pattern = (message.body as? [Any])?.compactMap { ($0 as? NSNumber)?.doubleValue } ?? []
            haptics.play(patternMs: pattern)
        default:
            break
        }
    }
}

// MARK: - 読み込みとリンク

extension WebShell: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        // ページが「ファイルとして取り出す」と言ったもの（主催者画面の記録の CSV）
        if navigationAction.shouldPerformDownload { return decisionHandler(.download) }
        let mainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        if !mainFrame || Site.isOurs(url) || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" {
            return decisionHandler(.allow)
        }
        // 外のリンク（LINE・地図・プレイリストなど）は Safari や相手のアプリで開く
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        // 画面に映せないものは、ファイルとして受け取る
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        // 新しいページに替わった。前のページが頼んでいた位置の見張りは止める（要るなら新しいページがまた頼む）
        geo.stop()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        failed = false
        #if DEBUG
        // シミュレーターで画面を撮るときだけ：読み込みのあとに流す JavaScript（Release には入らない）
        if let js = ProcessInfo.processInfo.environment["URAFESS_DEBUG_JS"] { webView.evaluateJavaScript(js, completionHandler: nil) }
        #endif
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // 外のリンクを Safari に渡したときの取り消しは、失敗ではない
        if (error as NSError).code == NSURLErrorCancelled { return }
        failed = true
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // 長く裏にいてページが落とされたら、開き直す
        reload()
    }
}

// MARK: - ファイルの取り出し（受け取ったら、共有の板を出す）

extension WebShell: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let name = suggestedFilename.isEmpty ? "urafess" : (suggestedFilename as NSString).lastPathComponent
        let url = dir.appendingPathComponent(name)
        downloads[ObjectIdentifier(download)] = url
        completionHandler(url)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = downloads.removeValue(forKey: ObjectIdentifier(download)), let top = topController else { return }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        top.present(sheet, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let url = downloads.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
    }
}

// MARK: - 許可と確認の板

extension WebShell: WKUIDelegate {
    /// マイク：iPhone の許可（最初の1回）だけで通す。ページごとの確認は出さない
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host.lowercased() == Site.start.host?.lowercased() ? .grant : .deny)
    }

    /// 動き・方角：確認を出さずに通す
    func webView(_ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host.lowercased() == Site.start.host?.lowercased() ? .grant : .deny)
    }

    /// 新しいタブで開くリンクは Safari へ
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if Site.isOurs(url) { webView.load(navigationAction.request) } else { UIApplication.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard let top = topController else { return completionHandler() }
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        top.present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard let top = topController else { return completionHandler(false) }
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "キャンセル", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        top.present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        guard let top = topController else { return completionHandler(nil) }
        let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText }
        a.addAction(UIAlertAction(title: "キャンセル", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
        top.present(a, animated: true)
    }
}

struct WebShellView: UIViewRepresentable {
    let shell: WebShell
    func makeUIView(context: Context) -> WKWebView { shell.webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
