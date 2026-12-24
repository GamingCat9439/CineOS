@echo off
setlocal
cd /d "%~dp0"
node scripts\publish.mjs
if errorlevel 1 (pause & exit /b 1)
pause
