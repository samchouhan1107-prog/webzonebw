@echo off
REM ============================================================
REM  WEBZONEBW PC Cleaner - Real End-to-End Verification Runner
REM  1. Starts the local agent   2. Waits   3. Opens the tokened UI
REM  4. You run: Dashboard -> Quick Scan -> verify real numbers
REM ============================================================
cd /d "%~dp0"

echo [1/3] Starting PC Cleaner local agent on 127.0.0.1:8765 ...
start "PC Cleaner Agent" cmd /k python local_server.py

echo [2/3] Waiting for agent to boot ...
timeout /t 3 /nobreak >nul

echo [3/3] Running end-to-end verification (real scans over HTTP) ...
python verify_pc_cleaner.py
echo.
echo ---- Running full security suite ...
python test_security.py
echo.
echo ---- If tests passed, open the UI URL printed by the agent window ----
echo ---- (it looks like http://127.0.0.1:8765/pc-cleaner/index.html#t=TOKEN) ----
echo ---- Then: Dashboard should say "Connected" and Quick Scan must show  ----
echo ---- real file counts from your %TEMP% folder. No token = 401.        ----
pause
