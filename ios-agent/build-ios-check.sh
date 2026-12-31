#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "WEBZONEBW PC Cleaner — iOS / iPadOS Check Helper"
if ! command -v swift >/dev/null 2>&1; then
  echo "Swift / Xcode not found. Open ios-agent/ on macOS with Xcode 15+ (iOS 16+ SDK)."
  exit 1
fi
swift --version
echo "Checking the Swift package (tests must pass):"
swift test
echo
echo "To build an installable app on macOS:"
echo "  1. Open Package.swift in Xcode and create an iOS App target."
echo "  2. Add Sources/CleanerCore/*.swift and Info.plist to the app target."
echo "  3. Set bundle ID in.webzonebw.pccleaner.agent and select your signing team."
echo "  4. Run on an iOS 16+ simulator or device, then Product > Archive to create an IPA."
