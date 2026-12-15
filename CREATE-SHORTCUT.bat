@echo off
setlocal

REM Creates a "DnD Roller" desktop shortcut that starts the app without a console window.
set "APP_DIR=%~dp0"

powershell -NoProfile -Command "$ErrorActionPreference = 'Stop'; $dir = $env:APP_DIR; $path = Join-Path ([Environment]::GetFolderPath('Desktop')) 'DnD Roller.lnk'; $s = (New-Object -ComObject WScript.Shell).CreateShortcut($path); $s.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'; $s.Arguments = [char]34 + $dir + 'launcher.vbs' + [char]34; $s.WorkingDirectory = $dir; $s.IconLocation = $dir + 'assets\icons\Dice-Icon.ico'; $s.Save(); Write-Host ('[SUCCESS] Shortcut created: ' + $path)"

if errorlevel 1 (
  echo [ERROR] Failed to create shortcut.
  pause
  exit /b 1
)

echo Double-click "DnD Roller" on your desktop to start.
pause
endlocal
