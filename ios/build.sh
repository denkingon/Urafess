#!/bin/sh
# Urafess（iPhone アプリ）を Mac で組み立てる。
#   ./build.sh check            署名なしで組み立てが通るかだけ確かめる
#   ./build.sh sim              シミュレーター向けに組み立てる（build/sim/ に Urafess.app）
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
    echo "使い方: ./build.sh check | sim | upload TEAM_ID" >&2
    exit 2
    ;;
esac
