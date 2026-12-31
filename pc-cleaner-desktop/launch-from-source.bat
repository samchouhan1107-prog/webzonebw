@echo off
setlocal
cd /d "%~dp0"
echo WEBZONEBW PC Cleaner — Launch from Python Source
where py >nul 2>nul && (
  py -3 pc_cleaner.py
  exit /b %ERRORLEVEL%
)
where python >nul 2>nul && (
  python pc_cleaner.py
  exit /b %ERRORLEVEL%
)
echo Python 3 was not found on PATH. Install Python 3.11+ from python.org and retry.
pause
exit /b 1
