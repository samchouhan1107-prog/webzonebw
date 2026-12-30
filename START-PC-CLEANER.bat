@echo off
setlocal EnableDelayedExpansion
REM ============================================================
REM  WEBZONEBW PC CLEANER — ONE-CLICK LAUNCHER (local mode)
REM  Pure CMD (no PowerShell — works even if PS is broken).
REM    1. Finds Python (py launcher, then python/python3)
REM    2. Detects an already-running PC Cleaner agent on 8765
REM    3. Starts the agent; reads its ACTUAL bound port from
REM       local_server_startup.json (handles ephemeral fallback)
REM    4. Waits for a REAL HTTP health response (no fake success)
REM    5. Opens the browser on the correct port. The server 302-
REM       redirects tokenless entry to the fresh token URL.
REM  No token is ever printed to this console or to log files.
REM ============================================================
title WEBZONEBW PC Cleaner - Local Mode
cd /d "%~dp0pc-cleaner\agent"
if errorlevel 1 (
    echo  [X] Could not find pc-cleaner\agent directory.
    pause
    exit /b 1
)

REM --- 1. Locate Python -------------------------------------------
set "PYEXE="
where py >nul 2>nul && set "PYEXE=py"
if not defined PYEXE where python >nul 2>nul && set "PYEXE=python"
if not defined PYEXE where python3 >nul 2>nul && set "PYEXE=python3"

if not defined PYEXE (
    echo.
    echo  [X] Python was not found on this PC.
    echo      Install Python 3.8+ from https://www.python.org/downloads/
    echo      ^(tick "Add Python to PATH" during install^), then run this again.
    echo.
    pause
    exit /b 1
)

echo  [i] Using Python: %PYEXE%

REM --- 2. Is a PC Cleaner agent ALREADY running on 8765? ----------
REM Detect + reuse; never silently start a duplicate server.
if exist local_server_startup.json (
    for /f "usebackq tokens=2 delims=:," %%A in (`findstr /c:"\"port\"" local_server_startup.json`) do set "LASTPORT=%%~A"
    set "LASTPORT=!LASTPORT: =!"
    if defined LASTPORT (
        echo  [i] Previous session ended on port !LASTPORT! — checking...
    )
)
set "DETECTED="
if defined LASTPORT if exist local_server_startup.json (
    for /f "usebackq delims=" %%L in (`type local_server_startup.json 2^>nul`) do set "JLINE=%%L"
)

REM Use python itself for the detection probe (CMD cannot make HTTP calls)
%PYEXE% detect_existing_agent.py 8765 >nul 2>nul
if not errorlevel 1 (
    echo  [OK] PC Cleaner is ALREADY running on port 8765. Reusing it.
    start "" "http://127.0.0.1:8765/"
    echo       (Browser opened on the existing instance — no second server started.)
    echo.
    pause
    exit /b 0
)

REM --- 3. Start the server (visible window: no hidden failures) ---
echo  [i] Starting PC Cleaner local server...
start "WZBW-PC-CLEANER" %PYEXE% local_server.py

REM --- 4. Wait for the REAL bound port, then REAL HTTP health -----
set "PORT="
set /a tries=0
:waitloop
if exist local_server_startup.json (
    for /f "usebackq tokens=2 delims=:," %%A in (`findstr /c:"\"port\"" local_server_startup.json 2^>nul`) do set "PORT=%%~A"
    set "PORT=!PORT: =!"
)
if not defined PORT (
    set /a tries+=1
    if %tries% geq 20 (
        echo.
        echo  [X] The server did not start within 20 seconds.
        echo      Check the "WZBW-PC-CLEANER" window for the error message.
        pause
        exit /b 1
    )
    timeout /t 1 /nobreak >nul
    goto waitloop
)

REM Real HTTP health check via python (CMD-native, no PowerShell)
%PYEXE% detect_existing_agent.py !PORT! >nul 2>nul
if errorlevel 1 (
    set /a tries+=1
    if %tries% geq 20 (
        echo  [X] Server bound port !PORT! but is not answering HTTP.
        echo      Check the "WZBW-PC-CLEANER" window for the error message.
        pause
        exit /b 1
    )
    timeout /t 1 /nobreak >nul
    goto waitloop
)

echo  [OK] Server healthy on port !PORT!.

REM --- 5. Open the browser on the ACTUAL port ----------------------
REM Tokenless entry; the server 302-redirects to the tokened URL.
start "" "http://127.0.0.1:!PORT!/"

echo  [OK] PC Cleaner is running in your browser.
echo       Keep the server window open while using it. Close it
echo       (or press Ctrl+C there) to stop PC Cleaner.
echo.
pause
exit /b 0
