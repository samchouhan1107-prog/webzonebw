@echo off
REM ============================================================
REM  WEBZONEBW PC CLEANER — SELF-CHECK
REM  Run this once after installing Python. It verifies, without
REM  starting the UI, that:
REM    - Python is available
REM    - both agent files compile with no syntax errors
REM    - the local server binds to 127.0.0.1:8765 and answers /status
REM ============================================================
title WEBZONEBW PC Cleaner - Self Check
cd /d "%~dp0pc-cleaner\agent"

set "PYEXE="
where py >nul 2>nul && set "PYEXE=py"
if not defined PYEXE where python >nul 2>nul && set "PYEXE=python"
if not defined PYEXE where python3 >nul 2>nul && set "PYEXE=python3"

if not defined PYEXE (
    echo  [X] Python not found. Install Python 3.8+ ^(python.org^) and retry.
    pause & exit /b 1
)

echo  [1/3] Compiling agent files...
%PYEXE% -m py_compile local_server.py pc_cleaner_agent_core.py
if errorlevel 1 (
    echo  [X] COMPILE FAILED - see errors above.
    pause & exit /b 1
)
echo  [OK] Compile clean.

echo  [2/3] Starting server for a live check...
start "" /b %PYEXE% local_server.py > "%TEMP%\webzonebw-pc-cleaner-check.log" 2>&1

set /a tries=0
:waitloop
timeout /t 1 /nobreak >nul
set /a tries+=1
%PYEXE% -c "import socket;s=socket.socket();s.settimeout(1);r=s.connect_ex(('127.0.0.1',8765));s.close();exit(0 if r==0 else 1)" >nul 2>nul
if errorlevel 1 (
    if %tries% lss 15 goto waitloop
    echo  [X] Server did not start. Log:
    type "%TEMP%\webzonebw-pc-cleaner-check.log"
    pause & exit /b 1
)
echo  [OK] Server is listening on 127.0.0.1:8765.

echo  [3/3] Checking /api/pc-cleaner/health-diagnostic (no token = expect 401)...
%PYEXE% -c "
import urllib.request, urllib.error
try:
    r = urllib.request.urlopen('http://127.0.0.1:8765/api/pc-cleaner/health-diagnostic', timeout=5)
    print('FAIL: endpoint open without token (HTTP 200)')
    exit(1)
except urllib.error.HTTPError as e:
    if e.code == 401:
        print('OK: auth gate active (401 without token)')
    else:
        print('WARN: status %d' % e.code)
        exit(1)
except Exception as e:
    print('WARN: %s' % e)
    exit(1)
" >nul 2>&1
if errorlevel 1 (
    echo  [X] Auth gate check did not return 401.
    pause & exit /b 1
)
echo  [OK] Auth gate active (401 without token).

echo.
echo  Done. If all three lines say OK, run START-PC-CLEANER.bat
echo  (the test server instance is still running - close it with:)
echo    taskkill /F /IM python.exe
echo  ^(only if no other Python apps are running^)
pause
