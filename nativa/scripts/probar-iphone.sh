#!/usr/bin/env bash
# Builds for the simulator (no Apple account needed), opens the app and takes a screenshot.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/foto.sh
ID=cl.frozenrites.app
xcodebuild -version
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/dd CODE_SIGNING_ALLOWED=NO build \
  | grep -E '(error|warning: .*(App/|Info.plist))|BUILD' || true
APP=/tmp/dd/Build/Products/Debug-iphonesimulator/App.app
test -d "$APP"; test -f "$APP/PrivacyInfo.xcprivacy"; test -f "$APP/public/nativa.js"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -sdk iphoneos \
  -destination 'generic/platform=iOS' -derivedDataPath /tmp/dd CODE_SIGNING_ALLOWED=NO build | grep -E 'error|BUILD'
SIM=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=[x for r,l in json.load(sys.stdin)['devices'].items() if 'iOS' in r for x in l if x['name'].startswith('iPhone')]
print(d[0]['udid']); print(d[0]['name'],file=sys.stderr)")
xcrun simctl boot "$SIM"; xcrun simctl bootstatus "$SIM" -b >/dev/null
xcrun simctl install "$SIM" "$APP"
xcrun simctl launch "$SIM" $ID
sleep 25
xcrun simctl io "$SIM" screenshot /tmp/agenda.png; foto iphone-agenda /tmp/agenda.png
xcrun simctl spawn "$SIM" launchctl list | grep $ID
xcrun simctl spawn "$SIM" log show --last 2m --style compact --predicate 'process == "App"' 2>/dev/null | grep -iE '\[(error|warn)\]|JS Eval|⚡️' | tail -30 || true
