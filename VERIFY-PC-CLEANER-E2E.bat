@echo off
setlocal EnableDelayedExpansion
REM ============================================================
REM  WEBZONEBW PC Cleaner — END-TO-END VERIFICATION (one click)
REM  Starts the real agent, runs scripts\verify_pc_cleaner_e2e.py,
REM  shows PASS/FAIL per test, preserves the report, pauses at end.
REM  Pure CMD — no PowerShell dependency.
REM ============================================================
title WEBZONEBW PC Cleaner - E2E Verification
cd /d "%~dp0"
if errorlevel 1 (
    echo  [X] Could not find project root.
    pause
    exit /b 1
)

if not exist "pc-cleaner\agent\local_server.py" (
    echo  [X] pc-cleaner\agent\local_server.py not found. Run from the project root.
    pause
    exit /b 1
)

REM --- Locate Python ------------------------------------------------
set "PYEXE="
where py >nul 2>nul && set "PYEXE=py"
if not defined PYEXE where python >nul 2>nul && set "PYEXE=python"
if not defined PYEXE where python3 >nul 2>nul && set "PYEXE=python3"
if not defined PYEXE (
    echo  [X] Python was not found. Install Python 3.8+ ^(tick "Add to PATH"^).
    pause
    exit /b 1
)
echo  [i] Using Python: %PYEXE%
echo.

REM --- Run the verifier (it starts/stops the agent itself) ----------
if not exist "reports" mkdir "reports"
set "REPORTFILE=reports\pc-cleaner-e2e-report.txt"
echo  [i] Running end-to-end verification... this starts a REAL agent,
echo      performs REAL read-only scans, and deletes nothing.
echo.

%PYEXE% scripts\verify_pc_cleaner_e2e.py > "%REPORTFILE%" 2>&1
set "RC=!errorlevel!"
type "%REPORTFILE%"
echo.
echo  ------------------------------------------------------------
if "!RC!"=="0" (
    echo  [OK] VERIFICATION PASSED — all results are real.
) else (
    echo  [X] VERIFICATION FAILED — see FAIL lines above.
)
echo  Full report saved to: %REPORTFILE%
echo  ------------------------------------------------------------
echo.
pause
exit /b !RC!
