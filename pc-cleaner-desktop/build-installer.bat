@echo off
setlocal
cd /d "%~dp0"

set "APP_EXE=dist\candidate-1.0.7\WEBZONEBW PC Cleaner.exe"
set "SETUP_EXE=dist\setup-1.0.7\WEBZONEBW-PC-Cleaner-Setup-1.0.7-x64.exe"
set "ISCC="

if not exist "%APP_EXE%" (
    echo ERROR: Candidate executable is missing:
    echo   %APP_EXE%
    echo Build it first with build-and-verify.bat.
    exit /b 2
)

if defined ISCC_EXE if exist "%ISCC_EXE%" set "ISCC=%ISCC_EXE%"
if not defined ISCC if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles(x86)%\Inno Setup 7\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 7\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\Inno Setup 7\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 7\ISCC.exe"
if not defined ISCC for /f "delims=" %%I in ('where ISCC.exe 2^>nul') do if not defined ISCC set "ISCC=%%~fI"

if not defined ISCC (
    echo ERROR: Inno Setup 6 or 7 was not found.
    echo Install Inno Setup or set ISCC_EXE to the full path of ISCC.exe.
    exit /b 3
)

if not exist "dist\setup-1.0.7" mkdir "dist\setup-1.0.7"
echo Compiling setup with:
echo   %ISCC%
"%ISCC%" /Qp "installer\build_installer.iss"
if errorlevel 1 (
    echo ERROR: Inno Setup compilation failed.
    exit /b 4
)

if not exist "%SETUP_EXE%" (
    echo ERROR: Compiler returned success but setup output was not found:
    echo   %SETUP_EXE%
    exit /b 5
)

echo.
echo Setup created:
echo   %SETUP_EXE%
echo.
echo SHA-256:
certutil -hashfile "%SETUP_EXE%" SHA256
exit /b 0
