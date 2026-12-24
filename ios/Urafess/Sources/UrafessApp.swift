import SwiftUI

/// 裏フェスの iPhone アプリ。中身は今のウェブの裏フェス（Cloudflare）をそのまま映す。
/// アプリにして変わるのは、許可の聞き方（位置・マイク・動き）、振動、画面を消さないこと。
@main
struct UrafessApp: App {
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView()
                .preferredColorScheme(.dark)
                .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
                .onChange(of: phase) { _, now in
                    // 開いている間は画面を消さない（画面が消えるとつながりが切れて「いない人」になる）
                    UIApplication.shared.isIdleTimerDisabled = (now == .active)
                }
        }
    }
}

enum Site {
    /// 本番の裏フェス
    static let production = URL(string: "https://urafess.denkingon.workers.dev/")!

    /// 開く先。手元で試すときだけ、Xcode の環境変数 URAFESS_URL で差し替えられる
    static var start: URL {
        #if DEBUG
        if let s = ProcessInfo.processInfo.environment["URAFESS_URL"], let u = URL(string: s) { return u }
        #endif
        return production
    }

    /// アプリの中で開いてよい相手か（それ以外のリンクは Safari で開く）
    static func isOurs(_ url: URL?) -> Bool {
        guard let host = url?.host?.lowercased() else { return false }
        return host == start.host?.lowercased()
    }

    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
    }
}

struct RootView: View {
    @StateObject private var shell = WebShell()

    var body: some View {
        ZStack {
            Color(red: 0x0E / 255, green: 0x0E / 255, blue: 0x0E / 255).ignoresSafeArea()
            WebShellView(shell: shell).ignoresSafeArea()
            if shell.failed {
                VStack(spacing: 20) {
                    Text("つながらない").font(.title2.bold())
                    Text("NO CONNECTION").font(.footnote).opacity(0.6)
                    Button {
                        shell.reload()
                    } label: {
                        Text("もう一度  RETRY").font(.headline).padding(.horizontal, 28).padding(.vertical, 14)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.white)
                    .foregroundStyle(.black)
                }
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(red: 0x0E / 255, green: 0x0E / 255, blue: 0x0E / 255).ignoresSafeArea())
            }
        }
    }
}
