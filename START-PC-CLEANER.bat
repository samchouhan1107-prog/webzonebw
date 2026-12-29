@echo off
REM ============================================================
REM  WEBZONEBW PC CLEANER — ONE-CLICK LAUNCHER (local mode)
REM  Double-click this file. It:
REM    1. Finds Python on this PC (py launcher, then python/python3)
REM    2. Starts the local agent server (127.0.0.1, port 8765)
REM    3. Opens your browser; the server redirects tokenless entry to a
REM       fresh token URL, so the plain URL always works.
REM  No login, no internet required, no install step.
REM ============================================================
title WEBZONEBW PC Cleaner - Local Mode
cd /d "%~dp0pc-cleaner\agent"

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
echo  [i] Starting PC Cleaner local server...
echo.

REM --- 2. Start server, wait for the port, then open the browser ----
REM The token changes every launch, but the server 302-redirects any
REM tokenless entry request to the fresh token URL — so opening the
REM plain URL is always safe, even from a stale bookmark.
start "WZBW-PC-CLEANER" /min %PYEXE% local_server.py

set /a tries=0
:waitloop
timeout /t 1 /nobreak >nul
set /a tries+=1
powershell -NoProfile -Command "try{$c=New-Object Net.Sockets.TcpClient;$c.Connect('127.0.0.1',8765);$c.Close();exit 0}catch{exit 1}" >nul 2>nul
if errorlevel 1 (
    if %tries% lss 15 goto waitloop
)

start "" "http://127.0.0.1:8765/pc-cleaner/index.html"

echo  [OK] PC Cleaner is running in your browser.
echo       Keep this window open while using it. Close it (or press
echo       Ctrl+C) to stop PC Cleaner.
echo.
pause
