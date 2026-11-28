#!/usr/bin/env bash
set -e

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/platform-tools:$PATH"

PKG="com.faris.mikman"
APK_PATH="android/app/build/outputs/apk/release/app-release.apk"
CPUS="$(nproc 2>/dev/null || echo 8)"
export CMAKE_BUILD_PARALLEL_LEVEL="$CPUS"

# Verify a phone is connected
if ! adb devices | grep -w "device" >/dev/null; then
  echo "No Android device detected. Plug in your phone with USB debugging enabled."
  exit 1
fi

# Detect connected device ABI (e.g. arm64-v8a) so we only compile native code for this phone
DEVICE_ABI="$(adb shell getprop ro.product.cpu.abi 2>/dev/null | tr -d '\r\n')"
DEVICE_ABI="${DEVICE_ABI:-arm64-v8a}"

# Build release APK unless --skip-build was passed and APK already exists
if [ "$1" != "--skip-build" ] || [ ! -f "$APK_PATH" ]; then
  echo "Building release APK for $DEVICE_ABI using $CPUS CPU threads..."
  (
    cd android && ./gradlew assembleRelease \
      -PreactNativeArchitectures="$DEVICE_ABI" \
      --parallel \
      --build-cache \
      --max-workers="$CPUS"
  )
fi

echo "Installing release APK onto device..."
adb install -r "$APK_PATH"

echo "Launching $PKG..."
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true

echo "Done!"
