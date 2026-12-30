#!/usr/bin/env bash
# Installs today's app, updates it with the native one, opens it and takes screenshots.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/foto.sh
ID=cl.frozenrites.app
VERSION=$(grep -oP 'versionCode \K\d+' android/app/build.gradle)
command -v convert >/dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq imagemagick >/dev/null; }
# Both debug builds are signed with this machine's debug key, as both store builds share the Play key.
adb install ../android/app/build/outputs/apk/debug/app-debug.apk
adb shell dumpsys package $ID | grep -m1 versionCode
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell dumpsys package $ID | grep -m1 "versionCode=$VERSION "
tiene() { echo "$1"; [[ "$1" == *"$2"* ]] || { echo "FALLA: no aparece $2"; exit 1; }; }
tiene "$(adb shell cmd package resolve-activity --brief -c android.intent.category.LAUNCHER $ID)" "$ID/.LauncherActivity"
adb shell pm grant $ID android.permission.POST_NOTIFICATIONS
# On a busy emulator Android's own launcher freezes, and its warning covers the app and takes the Back key.
# Hiding those warnings does not hide ours: the end of this script reads the log for crashes and freezes of the app.
adb shell settings put global hide_error_dialogs 1
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null || true
adb logcat -c
adb shell am start -W -n $ID/.LauncherActivity
sleep 25
adb exec-out screencap -p > /tmp/agenda.png; foto android-agenda /tmp/agenda.png
adb shell pidof $ID
tiene "$(adb shell am start -W -a android.intent.action.VIEW -d 'cl.frozenrites.app://login?code=prueba')" "$ID/.MainActivity"
sleep 2
adb shell pidof $ID
node scripts/revisar-android.mjs
foto android-efemerides /tmp/efemerides.png
foto android-ficha /tmp/ficha.png
foto android-video /tmp/video.png
foto android-mapa-auto /tmp/mapa-auto.png
foto android-mapa-waze /tmp/mapa-waze.png
adb logcat -d | grep -E 'Capacitor/Console|FATAL|AndroidRuntime' | tail -30 || true
if [[ "$(adb logcat -d -s ActivityManager)" == *"ANR in $ID"* ]]; then echo 'FALLA: la app se quedó pegada'; exit 1; fi
if adb logcat -d -s AndroidRuntime | grep -q "Process: $ID"; then echo 'FALLA: la app se cerró sola'; exit 1; fi
