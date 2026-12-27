# WEBZONEBW PC Cleaner Agent — Windows (v2.0.0)

## Quick Start

1. Install the agent using `pc-cleaner-setup.exe`.
2. Open the WEBZONEBW PC Cleaner workspace: https://webzonebw.in/pc-cleaner/
3. Sign in and click "Pair Windows Device".
4. Enter the pairing code when prompted by the agent (or set `WEBZONEBW_PAIRING_CODE`).
5. The agent registers and begins polling for commands.

## Running Manually

```cmd
set WEBZONEBW_API_BASE=https://webzonebw.in
set WEBZONEBW_PAIRING_CODE=YOUR_8_CHAR_CODE
python pc-cleaner-agent.py
```

## Diagnostics Performed

- OS version and Windows 10/11 compatibility
- CPU and memory usage
- Disk capacity and health (SMART where supported)
- Network adapters, IP, gateway, DNS
- Wi-Fi signal information (where permitted)
- Connectivity and latency
- Firewall and antivirus status
- Windows Update status
- Startup application analysis
- Temporary-file analysis
- Browser storage analysis
- Duplicate-file analysis

## Safe Cleanup

Cleanup is limited to:
- System temp directories (%TEMP%, %LOCALAPPDATA%\Temp, etc.)
- Browser cache directories (INetCache, WebCache)
- Recycle Bin (user-approved)
- Duplicate files (user-selected, at least one copy retained)

Never deleted:
- C:\Windows\System32, SysWOW64, WinSxS, Boot, WinRE
- Documents, Desktop, Pictures, Downloads
- Any path outside the allowlist after symlink resolution

## Support

https://webzonebw.in/contact