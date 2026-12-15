@echo off
setlocal

set "APP_DIR=%~dp0"
cd /d "%APP_DIR%"

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm is not installed or not in PATH.
  echo Install Node.js from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Dependency install failed.
    pause
    exit /b 1
  )
)

echo [INFO] Starting Dice Roller (local dev with auto-reload)...
start "Dice Roller Dev Server" cmd /k "cd /d "%APP_DIR%" && npm run local"

endlocal
