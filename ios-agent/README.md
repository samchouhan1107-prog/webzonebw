# WebZoneBW PC Cleaner — iOS Agent

Native Swift/SwiftUI companion for the WebZoneBW PC Cleaner platform.

## Status: IMPLEMENTED (source), UNTESTED on device

No Xcode build has been run and no TestFlight build has been installed.
Do not claim iOS support publicly until a real build is tested on device.

## Capabilities (implemented in code, sandbox-respecting)

| Capability               | API                                          | Notes                     |
| ------------------------ | -------------------------------------------- | ------------------------- |
| App cache analysis       | `FileManager` + `URLResourceValues`          | Sandbox only              |
| Free/total disk report   | `volumeAvailableCapacityForImportantUsage`   | Read-only                 |
| Duplicate detection      | Size filter + streaming SHA-256              | On user-picked files only |
| User-picked file listing | Security-scoped URLs from `UIDocumentPicker` | Requires user pick        |
| User-approved deletion   | In-app confirmation UI                       | Never silent              |
| Device pairing           | HTTPS + Keychain-stored token                | 8-char code from website  |

## Deliberately NOT implemented

- **Device-wide cache clearing** — iOS sandboxing makes this impossible
  for third-party apps. We never promise it.
- **Clearing other apps' caches** — forbidden by App Store guidelines.
- **Silent background scanning** — iOS does not allow it and it would be
  a privacy violation.

## Building

1. Open `ios-agent/CleanerAgent.xcodeproj` in Xcode 15+.
2. Set your development team and bundle ID in Signing & Capabilities.
3. Product > Build, or Product > Archive for TestFlight.
4. Tests: `swift test` for the CleanerCore package unit tests.

## Privacy disclosures required before release

- The app scans ONLY its own sandbox and folders you pick.
- Storage statistics stay on the device except the summary numbers sent
  to the WebZoneBW server when you run a paired scan.
- Deletion always requires your explicit confirmation.
- Camera use is limited to QR pairing and never runs in background.
