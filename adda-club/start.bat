@echo off
rem Double-click to run Playmate on this Windows computer, then open http://localhost:3000
title Playmate
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js is not installed. Install the LTS version from https://nodejs.org
  echo then double-click start.bat again.
  start "" https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing Playmate. This takes a minute the first time...
  call npm install
  if errorlevel 1 (
    echo Install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo.
echo  Playmate is starting at http://localhost:3000
echo  Keep this window open while you use it. Close it to stop Playmate.
echo.
start "" cmd /c "timeout /t 4 >nul & start http://localhost:3000"
call npm run dev
pause
