#!/usr/bin/env bash
# Play's foreground-service declaration needs a video of the background send. Runs after the
# Maestro flow (setup done, notifications allowed): share a link from outside the app, show the
# "Sending…" notification, the "Sent" notification, then the new row in Recent.
set -uo pipefail
APP=one.haphazard.tldm
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible true
adb shell input keyevent KEYCODE_HOME
sleep 3
adb shell screenrecord --time-limit 40 --bit-rate 6000000 /sdcard/fgs.mp4 &
REC=$!
sleep 3
# Share a link the way any app does (ACTION_SEND text/plain); pick TL;DM if a chooser shows.
adb shell am start -a android.intent.action.SEND -t text/plain \
  --es android.intent.extra.TEXT "https://example.com/night-trains-europe"
sleep 2
# Tap a chooser entry by its label, using the bounds from a UI dump (no Maestro: it can't attach
# while screenrecord is running).
tap() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || return 1
  adb pull -q /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1 || return 1
  xy=$(python3 - "$1" <<'PY'
import re, sys
xml = open('/tmp/ui.xml', encoding='utf-8').read()
for m in re.finditer(r'<node [^>]*>', xml):
    n = m.group(0)
    if f'text="{sys.argv[1]}"' in n:
        x1, y1, x2, y2 = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n).groups())
        print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
)
  [ -n "$xy" ] && adb shell input tap $xy
}
tap "TL;DM" && sleep 1 && tap "Just once"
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
sleep 8
wait "$REC"
mkdir -p shots-out
adb pull /sdcard/fgs.mp4 shots-out/fgs-background-send.mp4
