#!/usr/bin/env bash
set -e

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/platform-tools:$PATH"

PKG="com.faris.mikman"

# Verify a phone is connected
if ! adb devices | grep -w "device" >/dev/null; then
  echo "No Android device detected. Plug in your phone with USB debugging enabled."
  exit 1
fi

# Open scrcpy mirror window if not already running
if ! pgrep -x scrcpy >/dev/null; then
  echo "Opening phone mirror (scrcpy)..."
  nohup scrcpy --stay-awake --turn-screen-off >/tmp/scrcpy.log 2>&1 &
fi

# If debug build is already installed (and --build wasn't passed), open the native dev app & start Metro;
# otherwise build & install the debug app onto the phone first.
if [ "$1" != "--build" ] && adb shell dumpsys package "$PKG" 2>/dev/null | grep -q "DEBUGGABLE"; then
  echo "Debug app already installed — launching $PKG and starting Metro..."
  adb reverse tcp:8081 tcp:8081 >/dev/null 2>&1 || true
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
  exec npx expo start
else
  echo "Installing dev build of $PKG on phone..."
  exec npx expo run:android
fi
