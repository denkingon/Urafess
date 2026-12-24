# Urafess のウェブページ

- `index.html`：今の版（v8）。開くとフォントシャッフルの題、背景に3秒で切り替わる夜の動画、下にスクロールすると夜の写真（タップで元の写真を大きく見られる）
- `v/番号/index.html`：これまでの版。写真と動画は `photos/` と `bg/` を共有する（各版の頭の `<base href="../../">` で参照）

## 版

| 版 | 中身 |
|---|---|
| v1 | 字だけ（フォントシャッフル） |
| v2 | 写真を下に並べた |
| v3 | 背景に夜の動画 |
| v4 | 背景を3秒で切替・写真をトリミング |
| v5 | 笑顔のアップ |
| v6 | スケボーを主役に |
| v7 | 題を4書体（Economica Bold・Sofia Sans ExtraBold・Shrikhand・Bodoni Moda Bold）で切り替え |
| v8 | 本人がページの上で直接組み直した形（2026-12-24 15:46 に「出す」を押したもの）。文を書き直し、写真を3枚にしぼった（今の `index.html` と同じ） |

v2〜v5 は、あとから手元のファイルで組み直したもの。当時見ていた画面と細かいところが違うことがある。
新しい版を出すときは、`index.html` を差し替え、同じものを `v/次の番号/index.html` に置いて `<meta charset="UTF-8">` の次の行に `<base href="../../">` を入れ、上の表に1行足す。

## 公開する

Cloudflare Pages のプロジェクト `urafess`（https://urafess.pages.dev ）で公開する。アプリの Worker `urafess` とは別物。main に入った変更がそのまま公開される。

| 項目 | 値 |
| --- | --- |
| Root directory | `site` |
| Build command | `sh build.sh` |
| Build output directory | `dist` |

`build.sh` に書いたファイルだけが公開される。これまでの版・使っていない写真と動画・この README は出ない。新しい版で写真や動画を足すときは、`build.sh` にも足す。

## 素材

- 写真：`photos/`（元）、`photos/c/`（トリミング）、`photos/s/`（笑顔のアップ）。位置情報などは消してある
- 動画：`bg/night.mp4`（Dropbox の IMG_2849.mov、2026-04-22 の夜。v3 で使用）、`bg/night_cuts.mp4`（それを5場面に切り、写真4枚をはさんだ3秒切替）
- フォントシャッフル：denkingon.github.io の font-shuffle ブランチの `assets/font-shuffle.js` をページに埋め込み

写真と動画には参加者の顔が写っている。このリポジトリは公開なので、そのつもりで。
