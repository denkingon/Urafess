#!/bin/sh
# Urafess（iPhone アプリ）を Mac で組み立てる。
#   ./build.sh check            署名なしで組み立てが通るかだけ確かめる
#   ./build.sh sim              シミュレーター向けに組み立てる（build/sim/ に Urafess.app）
#   ./build.sh device TEAM_ID   つないである iPhone に入れて開く（無料の Apple ID のチームでもできる。7日で切れる）
#   ./build.sh upload TEAM_ID   署名して App Store Connect（TestFlight）へ上げる
#                               TEAM_ID は Apple Developer Program のチームの10文字。Xcode にその Apple ID でサインインしておく
set -eu
cd "$(dirname "$0")"
xcodegen generate >/dev/null

case "${1:-check}" in
  check)
    xcodebuild -project Urafess.xcodeproj -scheme Urafess -destination 'generic/platform=iOS' \
      -configuration Release -derivedDataPath build/check CODE_SIGNING_ALLOWED=NO build | tail -3
    ;;
  sim)
    xcodebuild -project Urafess.xcodeproj -scheme Urafess -destination 'generic/platform=iOS Simulator' \
      -configuration Debug -derivedDataPath build/sim build | tail -3
    echo "build/sim/Build/Products/Debug-iphonesimulator/Urafess.app"
    ;;
  device)
    TEAM="${2:?TEAM_ID が要る}"
    mkdir -p build
    # つないである本物の iPhone を1台さがす（3つめに ID を書けば、その1台に入れる）
    xcrun devicectl list devices --json-output build/devices.json >/dev/null 2>&1 || true
    PAIR="$(python3 - "${3:-}" <<'PY'
import json, sys
want = sys.argv[1] if len(sys.argv) > 1 else ""
try:
    ds = json.load(open("build/devices.json"))["result"]["devices"]
except Exception:
    ds = []
# 本物の iPhone は reality が空のことがある（12/2 に実機で確認）。シミュレーターだけ除く
real = [d for d in ds
        if d.get("hardwareProperties", {}).get("reality") != "simulated"
        and d.get("hardwareProperties", {}).get("platform") == "iOS"
        and (not want or want in (d.get("identifier"), d.get("hardwareProperties", {}).get("udid")))]
if real:
    print(real[0]["identifier"], real[0]["hardwareProperties"].get("udid", ""))
PY
)"
    DEV="${PAIR%% *}"
    UDID="${PAIR##* }"
    if [ -z "$DEV" ]; then
      echo "iPhone が見つからない。ケーブルでつないで、iPhone 側で「信頼」を押す（Developer Mode もオンにしておく）" >&2
      exit 1
    fi
    # その iPhone を宛先にすると、チームへの登録（無料の Apple ID でも要る）まで Xcode がやる
    xcodebuild -project Urafess.xcodeproj -scheme Urafess -destination "platform=iOS,id=$UDID" \
      -configuration Debug -derivedDataPath build/device \
      DEVELOPMENT_TEAM="$TEAM" -allowProvisioningUpdates -allowProvisioningDeviceRegistration build | tail -3
    xcrun devicectl device install app --device "$DEV" build/device/Build/Products/Debug-iphoneos/Urafess.app
    # 無料の Apple ID のときは、最初の1回だけ iPhone の 設定 → 一般 → VPNとデバイス管理 で開発元を信頼する
    xcrun devicectl device process launch --device "$DEV" com.denkingon.urafess || \
      echo "入った。開けないときは iPhone の 設定 → 一般 → VPNとデバイス管理 で信頼してから、アイコンを押す"
    ;;
  upload)
    TEAM="${2:?TEAM_ID が要る}"
    # ビルド番号は上げるたびに増える必要がある。日時から作る
    BUILD="$(date +%y%m%d%H%M)"
    xcodebuild -project Urafess.xcodeproj -scheme Urafess -destination 'generic/platform=iOS' \
      -configuration Release -archivePath build/Urafess.xcarchive \
      DEVELOPMENT_TEAM="$TEAM" CURRENT_PROJECT_VERSION="$BUILD" -allowProvisioningUpdates archive | tail -3
    xcodebuild -exportArchive -archivePath build/Urafess.xcarchive -exportOptionsPlist ExportOptions.plist \
      -exportPath build/export -allowProvisioningUpdates | tail -5
    echo "上げた：ビルド $BUILD"
    ;;
  *)
    echo "使い方: ./build.sh check | sim | device TEAM_ID | upload TEAM_ID" >&2
    exit 2
    ;;
esac
