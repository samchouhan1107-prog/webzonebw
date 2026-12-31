@echo off
setlocal
cd /d "%~dp0"
echo WEBZONEBW PC Cleaner — Android Build Helper
where java >nul 2>nul || (echo JDK 17 not found on PATH. Open this folder in Android Studio instead. & exit /b 1)
if exist gradlew.bat (
  call gradlew.bat testDebugUnitTest assembleDebug || exit /b %ERRORLEVEL%
) else (
  where gradle >nul 2>nul || (echo No gradlew.bat or gradle found. Open android-agent in Android Studio to sync and build APK. & exit /b 1)
  call gradle testDebugUnitTest assembleDebug || exit /b %ERRORLEVEL%
)
echo.
echo Debug APK output: app\build\outputs\apk\debug\app-debug.apk
certutil -hashfile "app\build\outputs\apk\debug\app-debug.apk" SHA256
endlocal
