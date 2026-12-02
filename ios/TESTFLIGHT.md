# TestFlight に乗せるまで

2026-12-02 時点。上から順に進む。「本人」は本人の手が要るもの。

| # | こと | だれ | いま |
| --- | --- | --- | --- |
| 1 | Xcode を入れて一度開く | 本人 | 済（12/1） |
| 2 | アプリの土台（`ios/`）を作り、組み立てが通る | Claude | 済（12/1、署名なし） |
| 3 | シミュレーターで動かす | Claude | 済（12/1、入室・位置の確認・配役待ちまで） |
| 4 | Xcode に Apple ID でサインイン（Settings → Accounts） | 本人 | まだ |
| 5 | iPhone をつないで実機で試す（無料の Apple ID でできる。`./build.sh device TEAM_ID`） | 本人＋Claude | まだ |
| 6 | Apple Developer Program に入る（年99米ドル） | 本人 | まだ（12/2：入っていない。みんなに配るには要る） |
| 7 | `./build.sh upload TEAM_ID` で App Store Connect に上げる | Claude | 6 のあと |
| 8 | App Store Connect にアプリを登録する（名前・bundle ID `com.denkingon.urafess`） | Claude（本人のサインインの上で） | 6 のあと |
| 9 | 運営の数人を内部テスターに入れる（審査なし、すぐ入る） | 本人＋Claude | 8 のあと |
| 10 | 外部テスト用に下の文を入れて、審査に出す | Claude | 9 のあと |
| 11 | 公開リンクを作って配る | 本人 | 審査のあと |

## 入らないままできること・できないこと

| | 無料の Apple ID | Apple Developer Program |
| --- | --- | --- |
| 自分の iPhone に入れる | できる（Mac につないで入れる。7日で切れて入れ直し） | できる |
| ほかの人に配る（TestFlight） | できない | できる |

申し込みは https://developer.apple.com/programs/enroll/ （個人で登録。通るまで1〜2日かかることがある）。

## 実機で確かめること（5 のとき）

- 入室 → 許可のバナーを押す → 出る確認が「マイク」「位置」の2つだけか（動きは出ない見込み）
- 走ると光る・地図の自分の位置
- 捕獲の音（鬼のマイクが聞き取れるか、マナーモードでも鳴るか）
- 振動（捕まった・確保・知らせ）。マイクを開いている間も出るか
- 画面が消えないか。ホームに出て戻ったときにつなぎ直るか
- 主催者画面の「記録を取り出す」で共有の板が出るか
- ミッションの写真（カメラ）

## 審査に出すときの文（下書き）

**ベータ版 App の説明（日本語）**

裏フェスは、夜のキャンパスで遊ぶ鬼ごっこ（ドロケイ）のためのアプリです。ニックネームを入れて参加すると、鬼か逃走者の役が配られ、全員のスマホで同じタイマーが進みます。走った人は地図の上で光り、捕まえると全員に知らせが届きます。

**Beta App Description (English)**

Urafess is a companion app for a live game of tag played at night on a university campus. Players join with a nickname, are assigned a role (chaser or runner), and share one synchronized timer. Runners light up on the map while they run, and every capture is announced to all players.

**テストする内容（What to Test）**

ニックネームを入れて参加し、最初に出る許可（位置・マイク）を「許可」にしてください。配役のあと、地図・タイマー・捕獲の知らせ・振動が動くかを見てください。

**審査メモ（Review Notes）**

No account or sign-in is required: enter any nickname on the first screen to join. The game itself runs only while an organizer starts a round, so outside an event the app shows the waiting room. Location is used to show the player on the campus map during a round. The microphone is used to detect a short tone emitted by a nearby player's phone when a capture happens; no audio is recorded or sent. Haptics and precise location are provided natively.

**まだ決めていないもの（8〜10 で要る）**

- App Store Connect に出す名前（「Urafess」が取られていたら別の名前が要る）
- フィードバックを受けるメールアドレスと、審査の連絡先（名前・電話・メール）
- プライバシーポリシーのページ（位置を使うので求められることがある。ウェブに1枚足す）

## あとで足すもの

- UWB の捕獲（試作は本人の Mac の `~/urafess-uwb`）
- QR を読んだときにアプリで開く（Universal Links。チーム ID が決まってから）
- 画面を消してポケットに入れても位置を届ける（いまはウェブと同じで、画面をつけている間だけ）
