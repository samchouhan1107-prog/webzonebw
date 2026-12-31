@echo off
:: WEBZONEBW PC Cleaner Agent — Inno Setup Build Helper
:: Requires: Inno Setup 6 installed at the default location

set "ISCC=C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" (
    echo ERROR: Inno Setup compiler not found at "%ISCC%"
    echo Install Inno Setup 6 from https://jrsoftware.org/isinfo.php
    pause
    exit /b 1
)

echo Building WEBZONEBW PC Cleaner Agent installer...
"%ISCC%" WebZoneBWCleanerAgent.iss

if errorlevel 1 (
    echo ERROR: Installer build failed.
    pause
    exit /b 1
)

echo.
echo Build complete. Output: Output\WebZoneBW-Cleaner-Agent-Setup.exe
pause
