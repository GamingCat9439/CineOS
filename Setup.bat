@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 LTS from nodejs.org first. & pause & exit /b 1)
call npm ci || (pause & exit /b 1)
node node_modules\electron\install.js || (pause & exit /b 1)
echo CineOS development dependencies installed.
