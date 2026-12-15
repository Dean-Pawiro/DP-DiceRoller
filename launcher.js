#!/usr/bin/env node
import { spawn, exec } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import open from 'open';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_URL = 'http://127.0.0.1:5173';
let viteProcess = null;
let isQuitting = false;
let browserOpened = false;

// Start Vite dev server
function startViteServer() {
  console.log('[LAUNCHER] Starting Vite dev server on', APP_URL);
  
  viteProcess = spawn('npm', ['run', 'local'], {
    cwd: __dirname,
    stdio: ['ignore', 'ignore', 'ignore'],
    detached: false,
    shell: true,
  });

  viteProcess.on('error', (err) => {
    console.error('[LAUNCHER] Vite process error:', err.message);
    if (!isQuitting) {
      quit();
    }
  });

  viteProcess.on('exit', (code) => {
    console.log('[LAUNCHER] Server stopped');
    if (!isQuitting) {
      quit();
    }
  });

  // Open browser after server starts (only once)
  setTimeout(() => {
    if (!browserOpened) {
      browserOpened = true;
      console.log('[LAUNCHER] Opening browser...');
      open(APP_URL).catch((err) => {
        console.error('[LAUNCHER] Failed to open browser:', err.message);
      });
    }
  }, 2000);

  // Try to add to system tray using Windows notification
  showTrayNotification('DnD Roller Started', 'Right-click the app in your taskbar for options');
}

// Show Windows notification
function showTrayNotification(title, message) {
  try {
    const psScript = `
      [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications.ToastNotification, Windows.Data.Xml.Dom.XmlDocument, Windows] | Out-Null
      [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("DnD Roller").Show([Windows.UI.Notifications.ToastNotification]::new([Windows.Data.Xml.Dom.XmlDocument]::new()));
    `;
    exec(`powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('${message}', '${title}')"`, { stdio: 'ignore' });
  } catch (e) {
    // Silently ignore if notification fails
  }
}

function quit() {
  if (isQuitting) return;
  isQuitting = true;

  console.log('[LAUNCHER] Shutting down...');

  if (viteProcess && viteProcess.pid) {
    try {
      process.kill(-viteProcess.pid);
    } catch (e) {
      try {
        process.kill(viteProcess.pid);
      } catch (e2) {
        // Ignore
      }
    }
  }

  setTimeout(() => {
    process.exit(0);
  }, 500);
}

// Handle termination signals
process.on('SIGINT', quit);
process.on('SIGTERM', quit);

console.log('[LAUNCHER] DnD Roller starting...  (Watch the taskbar, right-click to see options)');
startViteServer();
