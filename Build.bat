@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe call Setup.bat
if errorlevel 1 exit /b 1
call npm run lint || (pause & exit /b 1)
call npm test || (pause & exit /b 1)
call npm run dist || (pause & exit /b 1)
echo Find your installer and portable ZIP in release.
pause
