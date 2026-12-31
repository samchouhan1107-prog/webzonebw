# WebZoneBW PC Cleaner — Android Agent

Native Kotlin companion app for the WebZoneBW PC Cleaner platform.

## Status: IMPLEMENTED (source), UNTESTED on device

The source has **not** been compiled with Android Studio/Gradle or installed
on a physical device. Do not claim Android support publicly until a real APK
is built, installed and tested.

## Capabilities (implemented in code)

The native dashboard displays device, battery and storage measurements, lets the user measure and clear this app's cache, and analyzes files explicitly selected with Android's document picker. It labels large files at 100 MiB or more and groups byte-identical files using SHA-256. It also opens Android Settings for storage and app management. It does not expose Windows repair commands or claim unrestricted device cleaning.

| Capability                           | API used                     | Requires user approval  |
| ------------------------------------ | ---------------------------- | ----------------------- |
| App sandbox storage analysis          | `context.cacheDir`, `StatFs`       | No                   |
| Own app-cache preview and clear       | `java.io.File` within app cache    | In-app confirmation  |
| Large and exact-duplicate analysis    | Android document picker + SHA-256  | User selects files   |
| Other-app cache and trash             | Android Settings                   | User manages there   |
| Unused app review / uninstall         | Android Apps Settings              | User manages there   |
| Device pairing (QR)                   | ML Kit barcode + HTTPS             | Camera permission    |

## Not implemented / deliberately excluded

- **OS-level whole-device scan or cleanup** — requires MANAGE_EXTERNAL_STORAGE,
  which Google Play rejects for non-file-manager apps. Not requested.
- **Other-app cache cleanup, trash emptying, or silent app uninstall** —
  Android owns those flows. The cleaner links to the system settings screen.
- **Deletion of picked documents** — this build analyzes selected files but
  does not delete them or claim a Recycle Bin path.
- **Background persistent service** — poll loop only runs while the app is
  in the foreground or a user-visible notification is active.

## Building

The launcher uses the supplied WebZoneBW logo as its adaptive foreground at `app/src/main/res/drawable-nodpi/ic_launcher_foreground.png`, with the launcher definitions in `app/src/main/res/mipmap-anydpi-v26`.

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
