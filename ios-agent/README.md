# WebZoneBW PC Cleaner — iOS Agent

Native Swift/SwiftUI companion for the WebZoneBW PC Cleaner platform.

## Status: IMPLEMENTED (source), UNTESTED on device

No Xcode build has been run and no TestFlight build has been installed.
Do not claim iOS support publicly until a real build is tested on device.

## Capabilities (implemented in code, sandbox-respecting)

The SwiftUI dashboard shows iOS/iPadOS model and OS information, current charge and power state when available, app-cache and OS-reported storage measurements, and their measurement time. Users can refresh and explicitly export a local text report. Missing measurements are shown as unavailable. Windows repair actions are not present on mobile.

| Capability               | API                                          | Notes                     |
| ------------------------ | -------------------------------------------- | ------------------------- |
| App cache analysis       | `FileManager` + `URLResourceValues`          | Sandbox only              |
| Free/total disk report   | `volumeAvailableCapacityForImportantUsage`   | Read-only                 |
| Large-file analysis      | Size from security-scoped picked URLs        | On user-picked files only |
| Duplicate detection      | Size filter + streaming SHA-256              | On user-picked files only |
| Own cache cleanup        | FileManager app-sandbox cache                | In-app confirmation       |
| Trash / unused apps      | User guidance to iOS system screens          | iOS controls the action   |
| Device pairing           | HTTPS + Keychain-stored token                | 8-char code from website  |

## Deliberately NOT implemented

- **Device-wide cache clearing** — iOS sandboxing makes this impossible
  for third-party apps. We never promise it.
- **Clearing other apps' caches** — forbidden by App Store guidelines.
- **Emptying Photos / Files Recently Deleted or uninstalling other apps** —
  those actions remain in iOS and require the user to manage them there.
- **Deleting picked documents** — picked files are analyzed but not removed by
  this app, because iOS does not provide a general third-party Recycle Bin API.
- **Silent background scanning** — iOS does not allow it and it would be
  a privacy violation.

## Building

This checkout contains a Swift package with the SwiftUI app source and safety tests, but no `.xcodeproj` app target. The package is downloadable and reviewable as source; an Xcode app target, signing settings, and device tests are still required before an IPA or TestFlight build can be produced.

To create an installable app on macOS, open `Package.swift` in Xcode to inspect and test the package, create an iOS App target, add the included Swift sources and `Info.plist` to that target, set the bundle identifier and signing team, then run it on an iOS 16+ simulator or device. This source ZIP does not contain an installable IPA.

The shared WebZoneBW shield/check app icon is in `Assets.xcassets/AppIcon.appiconset`. Set the app target's App Icon asset to `AppIcon` in Xcode.

## Privacy disclosures required before release

- The app scans ONLY its own sandbox and folders you pick.
- Storage statistics stay on the device except the summary numbers sent
  to the WebZoneBW server when you run a paired scan.
- Deletion always requires your explicit confirmation.
- Camera use is limited to QR pairing and never runs in background.
