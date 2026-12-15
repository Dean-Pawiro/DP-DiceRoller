@echo off
setlocal enabledelayedexpansion

REM Create Windows Desktop Shortcut for DnD Roller
REM This script creates a shortcut that launches the app without showing a cmd prompt

set "SCRIPT_DIR=%~dp0"
set "DESKTOP=%USERPROFILE%\Desktop"
set "SHORTCUT_PATH=%DESKTOP%\DnD Roller.lnk"

REM Use PowerShell to create the shortcut
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
"$WshShell = New-Object -ComObject WScript.Shell; ^
$Shortcut = $WshShell.CreateShortcut('%SHORTCUT_PATH%'); ^
$Shortcut.TargetPath = 'C:\\Windows\\System32\\cscript.exe'; ^
$Shortcut.Arguments = '""!SCRIPT_DIR!launcher.vbs""'; ^
$Shortcut.WorkingDirectory = '!SCRIPT_DIR!'; ^
$Shortcut.IconLocation = '!SCRIPT_DIR!assets\icons\Dice-Icon.png'; ^
$Shortcut.WindowStyle = 7; ^
$Shortcut.Save()"

if !errorlevel! equ 0 (
  echo [SUCCESS] Desktop shortcut created: %SHORTCUT_PATH%
  echo.
  echo The shortcut will:
  echo - Hide the command prompt window
  echo - Show a system tray icon labeled "DnD Roller"
  echo - Right-click menu with "Open" and "Quit" options
  echo - Automatically open the app in your browser
  echo.
  echo You can now double-click the "DnD Roller" icon on your desktop to start!
) else (
  echo [ERROR] Failed to create shortcut
  pause
  exit /b 1
)

endlocal
