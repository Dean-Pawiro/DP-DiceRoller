' DnD Roller - System Tray Launcher
' Launches the tray app with hidden command prompt

Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

strScriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
strTrayScript = fso.BuildPath(strScriptDir, "tray.py")

' Run pythonw (no console window) with the tray script
WshShell.Run "pythonw """ & strTrayScript & """", 0, False

Set WshShell = Nothing
Set fso = Nothing
