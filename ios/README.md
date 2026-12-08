# Urafess（iPhone アプリ）

TestFlight に乗せるための iPhone アプリ。中身は今のウェブの裏フェス（`app/`、https://urafess.denkingon.workers.dev/）をそのまま映す。ウェブを直せば、アプリの中身も同じに変わる（アプリを出し直さなくていい）。

## アプリにすると変わること

| こと | ウェブ | このアプリ |
| --- | --- | --- |
| 動き・方角の許可 | 確認が出る | 確認なしで通る |
| マイクの許可 | ページの確認 | iPhone の確認が最初の1回だけ |
| 位置の許可 | ページの確認 | iPhone の確認が最初の1回だけ（`GeoBridge.swift`） |
| 振動 | iPhone では出ない | 出る（`Haptics.swift`。ページの `navigator.vibrate` をそのまま受ける） |
| 画面 | 消えることがある | 開いている間は消えない |
| 置き方 | ホーム画面に追加 | TestFlight から入れる |

UWB の捕獲はまだ入れていない（試作は本人の Mac の `~/urafess-uwb`）。

## 中身

| ファイル | 役目 |
| --- | --- |
| `project.yml` | xcodegen の設計図。`xcodegen generate` で `Urafess.xcodeproj` を作る（xcodeproj はリポジトリに入れない） |
| `Urafess/Sources/UrafessApp.swift` | 入口。開く先（本番）と、つながらないときの画面 |
| `Urafess/Sources/WebShell.swift` | ウェブを映す枠。許可・外のリンク・確認の板 |
| `Urafess/Sources/Bridge.swift` | ページが読み込まれる前に差し込む JavaScript（位置・振動・「ホーム画面のアプリ」扱い） |
| `Urafess/Sources/GeoBridge.swift` | 位置を iPhone から取ってページへ渡す |
| `Urafess/Sources/Haptics.swift` | 振動 |
| `Urafess/Info.plist` | 許可の文言など |
| `Urafess/PrivacyInfo.xcprivacy` | 集めるもの（位置）の申告 |
| `build.sh` と `ExportOptions.plist` | 組み立て・TestFlight へ上げる |
| `TESTFLIGHT.md` | TestFlight までの道のり、実機で確かめること、審査に出す文の下書き |
| `Urafess/Assets.xcassets` | アイコン（`app/icon/icon-maskable.svg` から書き出した 1024px） |

## 組み立て方（Mac）

```sh
cd ios
./build.sh check            # 署名なしで組み立てが通るか
./build.sh sim              # シミュレーター向け
./build.sh device TEAM_ID   # つないである iPhone に入れて開く（無料の Apple ID でもできる）
./build.sh upload TEAM_ID   # 署名して TestFlight へ上げる
open Urafess.xcodeproj      # Xcode で開く
```

Xcode で自分の Apple ID のチームを選び、iPhone をつないで ▶ を押す。手元のサーバーで試すときは、Xcode の Scheme の環境変数に `URAFESS_URL` を入れる（Debug のときだけ効く）。

## 確かめたこと・まだのこと（2026-12-01）

- 確かめた：Mac（Xcode 27.2）で `./build.sh check`（iPhone 向け・署名なし）が通る。差し込む JavaScript を手元のウェブに入れて、位置の頼み方・位置の受け取り・振動の呼び出しが通る（偽の iPhone アプリ側で）
- まだ：iPhone の実機（`TESTFLIGHT.md` の「実機で確かめること」）、署名、QR を読んだときにアプリで開くこと
