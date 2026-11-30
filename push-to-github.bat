@echo off
REM WEBZONEBW - Commit sitemap/feed/llms changes and push to GitHub
REM Run this by double-clicking, or from a plain Command Prompt (cmd.exe).
REM Do NOT run inside PowerShell - PowerShell is broken on this machine.

cd /d c:\Users\HP\Downloads\WebZoneBW.in

echo ============================================
echo WEBZONEBW push script
echo ============================================

echo.
echo [1/4] Checking git works...
git --version
if errorlevel 1 (
    echo ERROR: git not found or not working.
    pause
    exit /b 1
)

echo.
echo [2/4] Staging changed files...
git add sitemap.xml feed.xml llms.txt
if errorlevel 1 (
    echo ERROR: git add failed.
    pause
    exit /b 1
)

echo.
echo [3/4] Committing...
git commit -m "Add 3 new articles (web-performance-optimization, server-security-hardening, modern-css-layout-techniques) to sitemap.xml, feed.xml and llms.txt"
if errorlevel 1 (
    echo NOTE: commit failed - possibly nothing to commit, continuing to push.
)

echo.
echo [4/4] Pushing local master to GitHub main...
git push origin master:main
if errorlevel 1 (
    echo.
    echo ERROR: push failed. Try: git pull origin main --rebase, then re-run this script.
    pause
    exit /b 1
)

echo.
echo ============================================
echo DONE. Check https://github.com/samchouhan1107-prog/webzonebw/commits
echo ============================================
pause
