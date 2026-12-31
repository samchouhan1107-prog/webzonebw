@echo off
setlocal
set "APP=%~dp0dist\candidate-1.0.7\WEBZONEBW PC Cleaner.exe"
if not exist "%APP%" (
  echo Candidate executable not found:
  echo "%APP%"
  pause
  exit /b 2
)
echo Launching:
echo "%APP%"
"%APP%"
set "APP_EXIT_CODE=%ERRORLEVEL%"
echo.
echo Candidate process exit code: %APP_EXIT_CODE%
pause
exit /b %APP_EXIT_CODE%
