#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "WEBZONEBW PC Cleaner — iOS / iPadOS Check Helper"
if ! command -v swift >/dev/null 2>&1; then
  echo "Swift / Xcode not found. Open ios-agent/ on macOS with Xcode 15+ (iOS 16+ SDK)."
  exit 1
fi
swift --version
echo "To build an installable IPA on macOS:"
echo "  1. Create or open an iOS App target in Xcode targeting iOS 16+."
echo "  2. Add Sources/CleanerCore/*.swift and Info.plist to the target."
echo "  3. Select your Apple Developer Signing Team and Bundle ID in.webzonebw.pccleaner.agent."
echo "  4. Run Product > Test on an iOS 16+ simulator or device, then Product > Archive."
swift test || true
