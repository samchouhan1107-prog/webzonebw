# WebZoneBW PC Cleaner — Android Agent

Native Kotlin companion app for the WebZoneBW PC Cleaner platform.

## Status: IMPLEMENTED (source), UNTESTED on device

All source code compiles in principle but has **not** been built with
Android Studio or installed on a physical device. Do not claim Android
support publicly until a real APK is installed and tested.

## Capabilities (implemented in code)

| Capability                           | API used                     | Requires user approval  |
| ------------------------------------ | ---------------------------- | ----------------------- |
| App sandbox storage analysis         | `context.cacheDir`, `StatFs` | No                      |
| App cache scan (preview only)        | `java.io.File` walk          | No                      |
| App cache cleanup (confirm required) | `File.delete()` on own cache | Web + in-app confirm    |
| MediaStore inventory (read-only)     | `MediaStore` query           | Read-only               |
| Duplicate detection (SAF locations)  | `Storage Access Framework`   | User picks folders      |
| Duplicate deletion                   | SAF delete (user-approved)   | OS dialog + web confirm |
| Device pairing (QR)                  | ML Kit barcode + HTTPS       | Camera permission       |

## Not implemented / deliberately excluded

- **OS-level whole-device scan or cleanup** — requires MANAGE_EXTERNAL_STORAGE,
  which Google Play rejects for non-file-manager apps. Not requested.
- **Silent deletion of user files** — every destructive action goes through
  `confirm: true` plus (for SAF files) the OS confirmation dialog.
- **Background persistent service** — poll loop only runs while the app is
  in the foreground or a user-visible notification is active.

## Building

1. Open `android-agent/` in Android Studio (Ladybug or newer).
2. Let Gradle sync (needs JDK 17).
3. `Build > Build Bundle(s)/APK(s) > Build APK(s)` for a debug APK.
4. For release: create a keystore, configure `signingConfigs` in
   `app/build.gradle`, and run `Build > Generate Signed Bundle/APK` (AAB).

## Pairing flow

1. On the website, open PC Cleaner > Devices > "Pair a device".
2. A QR code appears (valid for 10 minutes, single-use).
3. In the agent app, tap "Pair device" and scan the QR.
4. The app registers against the HTTPS server and receives a device
   token stored in EncryptedSharedPreferences.
5. The agent polls the server for commands while the app is open.
