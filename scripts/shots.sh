#!/usr/bin/env bash
# Runs inside the emulator (shots.yml): clean status bar, dark mode, then the Maestro flow.
set -euo pipefail
adb install -r tldm-demo.apk
# A cold emulator throws "Pixel Launcher isn't responding" dialogs over the app: hide them, let it settle.
adb shell settings put global hide_error_dialogs 1
adb shell settings put global anr_show_background 0
sleep 25
adb shell input keyevent KEYCODE_HOME
adb shell cmd uimode night yes
adb shell settings put global sysui_demo_allowed 1
adb shell am broadcast -a com.android.systemui.demo -e command enter
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941
adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false
adb shell am broadcast -a com.android.systemui.demo -e command network -e wifi show -e level 4
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false
mkdir -p shots-out && cd shots-out
"$HOME/.maestro/bin/maestro" test ../.maestro/shots.yaml --test-output-dir=maestro-out || status=$?
cd ..
./scripts/fgs-video.sh || echo "fgs video failed"
find shots-out -name '*.png' -o -name '*.mp4' | sort
exit "${status:-0}"
