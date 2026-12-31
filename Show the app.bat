@echo off
title Ramailo Momo
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js first: https://nodejs.org & pause & exit /b)
if not exist node_modules\wrangler (echo Getting things ready. This happens once. & call npm install)
call npm run show
pause
