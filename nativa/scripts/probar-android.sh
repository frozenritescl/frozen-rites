#!/usr/bin/env bash
# Installs today's app, updates it with the native one, opens it and takes screenshots.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/foto.sh
ID=cl.frozenrites.app
command -v convert >/dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq imagemagick >/dev/null; }
# Both debug builds are signed with this machine's debug key, as both store builds share the Play key.
adb install ../android/app/build/outputs/apk/debug/app-debug.apk
adb shell dumpsys package $ID | grep -m1 versionCode
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell dumpsys package $ID | grep -m1 'versionCode=100 '
adb shell cmd package resolve-activity --brief -c android.intent.category.LAUNCHER $ID | tail -1 | tee /dev/stderr | grep -q "$ID/.LauncherActivity"
adb logcat -c
adb shell am start -W -n $ID/.LauncherActivity
sleep 25
adb exec-out screencap -p > /tmp/agenda.png; foto android-agenda /tmp/agenda.png
adb shell pidof $ID
adb shell am start -W -a android.intent.action.VIEW -d 'cl.frozenrites.app://login?code=prueba' | tee /dev/stderr | grep -q "$ID/.MainActivity"
sleep 2
adb shell pidof $ID
adb shell uiautomator dump /sdcard/v.xml >/dev/null && adb shell cat /sdcard/v.xml | grep -qi 'frozen rites'
adb logcat -d | grep -E 'Capacitor/Console|FATAL|AndroidRuntime' | tail -30 || true
! adb logcat -d | grep -q 'FATAL EXCEPTION.*'
