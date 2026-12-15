import { app, Tray, Menu, BrowserWindow } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import open from 'open';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_URL = 'http://127.0.0.1:5173';
let tray = null;
let mainWindow = null;

// Create a hidden window to keep app alive
function createWindow() {
  mainWindow = new BrowserWindow({
    show: false,
    width: 1,
    height: 1,
  });
  mainWindow.hide();
}

app.on('ready', () => {
  createWindow();

  const iconPath = path.join(__dirname, 'assets', 'icons', 'Dice-Icon.png');
  
  tray = new Tray(iconPath);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open',
      click: () => {
        open(APP_URL).catch((err) => {
          console.error('Failed to open browser:', err);
        });
      },
    },
    {
      label: 'Quit',
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.setToolTip('DnD Roller');

  // Don't quit when window closed
  app.on('window-all-closed', () => {
    // Prevent app from quitting
  });
});

app.on('quit', () => {
  if (mainWindow) {
    mainWindow.destroy();
  }
});

// Allow single instance
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}
