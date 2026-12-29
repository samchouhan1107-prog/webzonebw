# WEBZONEBW PC Cleaner — Launch Guide (local mode)

Everything needed to run the PC Cleaner on this PC, with no login and no
internet. Two double-clickable scripts live in the repository root:

| Script                     | What it does                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **`START-PC-CLEANER.bat`** | Finds Python → starts the local agent → waits for the port → opens your browser at the token URL. **This is the one you use daily.** |
| **`CHECK-PC-CLEANER.bat`** | Self-test: compiles the agent, starts the server, verifies the auth gate (401 without token). Run once after installing Python.      |

---

## First-time setup (once)

1. **Install Python 3.8+** — https://www.python.org/downloads/
   During install, tick **"Add Python to PATH"**. No other packages needed —
   the agent uses only the standard library.
2. Double-click **`CHECK-PC-CLEANER.bat`**. Expect:
   ```
   [1/3] Compiling agent files...
   [OK] Compile clean.
   [2/3] Starting server for a live check...
   [OK] Server is listening on 127.0.0.1:8765.
   [3/3] Checking /api/pc-cleaner/health-diagnostic ...
   OK: auth gate active (401 without token)
   ```
3. Close the test instance (the script prints the command), then
   double-click **`START-PC-CLEANER.bat`**.

## Daily use

- Double-click `START-PC-CLEANER.bat` → browser opens the workspace.
- Keep the black console window open while using the cleaner; closing it
  stops the service.
- All 8 sidebar pages work against your real machine:
  Dashboard · System Overview · Storage Analyzer · Temporary Files ·
  Browser Cleanup · Startup Applications · Scan System · Duplicates ·
  History · Settings (incl. dark/light theme).

## Offline & privacy

- The server binds to `127.0.0.1` only — nothing is reachable from the network.
- A fresh session token is generated every launch and shown in the console;
  the browser URL carries it (`#t=...`). Without the token, every API call
  returns 401 (verified by the self-check script).
- History and settings live in
  `%LOCALAPPDATA%\WebZoneBW\agent\local.db` (SQLite, on your disk only).
- Deletion always asks for confirmation and goes to the **Recycle Bin**.
  Note: the cleanup engine currently reports "maintenance mode" until the
  Recycle-Bin flow is validated on your host — scans, previews, and all
  read-only pages are fully functional now.

## Troubleshooting

| Symptom                          | Fix                                                                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| "Python was not found"           | Reinstall Python with _Add to PATH_ ticked.                                                                                                                        |
| Browser opens but shows an error | The token in the URL is from a previous run — relaunch via the .bat (it generates a fresh URL).                                                                    |
| Port 8765 busy                   | The server automatically falls back to a random port; use the URL printed in the console window.                                                                   |
| "Server did not start"           | Open `%TEMP%\webzonebw-pc-cleaner.log` — the Python traceback is there.                                                                                            |
| Hosted-website mode instead      | The .bat always uses local mode. The hosted flow (https://webzonebw.in/pc-cleaner/) needs a paired desktop agent and login — a separate, intentional product path. |
