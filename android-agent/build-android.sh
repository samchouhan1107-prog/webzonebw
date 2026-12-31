#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "WEBZONEBW PC Cleaner — Android Build Helper"
if [[ -x "./gradlew" ]]; then
  ./gradlew testDebugUnitTest assembleDebug
elif command -v gradle >/dev/null 2>&1; then
  gradle testDebugUnitTest assembleDebug
else
  echo "No gradlew or gradle found. Open android-agent/ in Android Studio (JDK 17) to sync and build the APK."
  exit 1
fi
APK="app/build/outputs/apk/debug/app-debug.apk"
if [[ -f "$APK" ]]; then
  echo "Built: $APK"
  sha256sum "$APK" 2>/dev/null || shasum -a 256 "$APK"
fi
