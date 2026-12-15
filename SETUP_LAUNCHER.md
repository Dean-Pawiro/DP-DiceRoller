# DnD Roller Desktop Launcher Setup

## Quick Start

1. **Install Dependencies** (one-time)
   ```
   npm install
   ```

2. **Create Desktop Shortcut**
   ```
   Double-click: CREATE-SHORTCUT.bat
   ```

3. **Done!** A "DnD Roller" icon will appear on your desktop

---

## Features

✨ **No Command Prompt** - Runs completely hidden in the background

🎯 **System Tray Icon** - "DnD Roller" appears in your Windows system tray

📋 **Context Menu** - Right-click tray icon for:
   - **Open** - Opens the app in a new browser tab
   - **Quit** - Cleanly stops the application

🚀 **Auto-Launch** - Automatically opens the dice roller in your browser when you click the desktop shortcut

---

## How to Use

1. **Click the desktop shortcut** to start the application
2. **Right-click the tray icon** to access the menu
3. **Choose "Open"** to open a new browser tab
4. **Choose "Quit"** to stop the application

---

## Troubleshooting

**"npm is not installed"**
- Install Node.js from https://nodejs.org/

**Shortcut creation fails**
- Run `CREATE-SHORTCUT.bat` with administrator privileges
- Or manually create a shortcut to `launcher.vbs`

**Port 5173 already in use**
- Edit line 10 in start.bat and change the port number
- Update APP_URL in launcher.js if needed

**Tray icon not showing**
- Wait a moment, it may take 2-3 seconds to appear
- Check Windows Notification Area settings

---

## File Structure

- `launcher.js` - Main launcher script (manages server & tray)
- `launcher.vbs` - VBScript wrapper (hides cmd prompt)
- `CREATE-SHORTCUT.bat` - Creates desktop shortcut
- `start.bat` - Original development launcher

---

## Advanced: Manual Shortcut Creation

If the batch file doesn't work, create a shortcut manually:

1. Right-click desktop → New → Shortcut
2. For location, enter: `cscript.exe "e:\Apps\Dice-Roller\launcher.vbs"`
3. Name it: `DnD Roller`
4. Right-click shortcut → Properties
5. Set window style to "Minimized"
6. Change icon to: `e:\Apps\Dice-Roller\assets\icons\Dice-Icon.ico`
