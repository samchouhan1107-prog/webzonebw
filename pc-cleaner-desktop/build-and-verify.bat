@echo off
setlocal
cd /d "%~dp0"
echo WEBZONEBW PC Cleaner — Build ^& Verify Candidate 1.0.7
echo.
python -m unittest tests\test_core.py -v || (echo Unit tests failed. Aborting build. & pause & exit /b 1)
python -m pip install -r requirements.txt || (echo Dependency install failed. & pause & exit /b 1)
python build.py || (echo PyInstaller build failed. & pause & exit /b 1)
set "EXE=dist\candidate-1.0.7\WEBZONEBW PC Cleaner.exe"
if not exist "%EXE%" (echo Expected EXE not found: "%EXE%" & pause & exit /b 2)
echo.
echo SHA-256 checksum:
certutil -hashfile "%EXE%" SHA256
echo.
echo To publish on the website, copy the verified EXE to:
echo   ..\pc-cleaner\downloads\WEBZONEBW-PC-Cleaner-Windows-1.0.7.exe
echo Cleanup remains disabled (CLEANUP_ENABLED = False) until native Windows checks pass.
pause
endlocal
