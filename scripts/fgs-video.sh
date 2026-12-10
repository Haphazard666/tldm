#!/usr/bin/env bash
# Play's foreground-service declaration needs a video of the background send. Runs after the
# Maestro flow (setup done, notifications allowed): share a link from outside the app, show the
# "Sending…" notification, the "Sent" notification, then the new row in Recent.
set -uo pipefail
APP=one.haphazard.tldm
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible true
adb shell input keyevent KEYCODE_HOME
sleep 3
adb shell screenrecord --time-limit 32 --bit-rate 6000000 /sdcard/fgs.mp4 &
REC=$!
sleep 3
# Share a link the way any app does (ACTION_SEND text/plain); pick TL;DM if a chooser shows.
adb shell am start -a android.intent.action.SEND -t text/plain \
  --es android.intent.extra.TEXT "https://example.com/night-trains-europe"
sleep 2
if adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb shell cat /sdcard/ui.xml | grep -q 'TL;DM'; then
  "$HOME/.maestro/bin/maestro" test .maestro/pick-tldm.yaml || true
fi
sleep 1
adb shell cmd statusbar expand-notifications
sleep 5
adb shell cmd statusbar collapse
sleep 5
adb shell cmd statusbar expand-notifications
sleep 5
adb shell cmd statusbar collapse
sleep 1
adb shell monkey -p "$APP" -c android.intent.category.LAUNCHER 1 >/dev/null
wait "$REC"
mkdir -p shots-out
adb pull /sdcard/fgs.mp4 shots-out/fgs-background-send.mp4
