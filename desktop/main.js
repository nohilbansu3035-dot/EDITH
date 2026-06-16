'use strict';

/**
 * EDITH Desktop — Electron Main Process
 *
 * Flow:
 *  1. App starts → spawn backend Node process
 *  2. Watch backend stdout for "BACKEND_READY"
 *  3. Once ready → create BrowserWindow loading frontend/dist/index.html
 *  4. On window close → kill backend process → quit
 */

const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell, dialog } = require('electron');
const { spawn }     = require('child_process');
const path          = require('path');
const fs            = require('fs');
const https         = require('https');

// ─── Paths ────────────────────────────────────────────────────
const isDev         = process.env.NODE_ENV === 'development' || !app.isPackaged;
const ROOT_DIR      = isDev ? path.join(__dirname, '..') : path.join(process.resourcesPath, 'app');
const BACKEND_ENTRY = path.join(ROOT_DIR, 'backend', 'dist', 'index.js');
const FRONTEND_DIST = path.join(ROOT_DIR, 'frontend', 'dist', 'index.html');
const ENV_FILE      = path.join(ROOT_DIR, '.env');
const ICON_PATH     = path.join(__dirname, 'assets', 'icon.ico');

// ─── State ────────────────────────────────────────────────────
let mainWindow   = null;
let backendProc  = null;
let tray         = null;
let backendReady = false;
let isQuitting   = false;

// ─── Prevent second instance ──────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}
app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

// ─── Start Backend ────────────────────────────────────────────
function startBackend() {
  if (!fs.existsSync(BACKEND_ENTRY)) {
    dialog.showErrorBox(
      'EDITH — Backend Not Found',
      `Cannot find backend at:\n${BACKEND_ENTRY}\n\nPlease run: cd backend && npm run build`,
    );
    app.quit();
    return;
  }

  // Read .env from root — pass vars to backend via environment
  const backendEnv = {
    ...process.env,
    PORT: '3001',
    NODE_ENV: 'production',
    FRONTEND_URL: 'http://localhost:3001',
  };

  // Load .env file manually if it exists
  if (fs.existsSync(ENV_FILE)) {
    const lines = fs.readFileSync(ENV_FILE, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx < 1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      backendEnv[key] = val;
    }
  }

  console.log('[Electron] Spawning backend:', BACKEND_ENTRY);

  backendProc = spawn(process.execPath, [BACKEND_ENTRY], {
    env: backendEnv,
    cwd: path.join(ROOT_DIR, 'backend'),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  // Watch stdout for BACKEND_READY signal
  backendProc.stdout.on('data', (data) => {
    const text = data.toString();
    process.stdout.write('[Backend] ' + text);

    if (!backendReady && text.includes('BACKEND_READY')) {
      backendReady = true;
      console.log('[Electron] Backend ready — opening window');
      createWindow();
    }
  });

  backendProc.stderr.on('data', (data) => {
    process.stderr.write('[Backend ERR] ' + data.toString());
  });

  backendProc.on('exit', (code, signal) => {
    console.log(`[Electron] Backend exited: code=${code} signal=${signal}`);
    if (!isQuitting) {
      dialog.showErrorBox(
        'EDITH — Backend Crashed',
        `The backend process stopped unexpectedly (code ${code}).\n\nCheck the log file in %APPDATA%\\EDITH\\`,
      );
      app.quit();
    }
  });

  // Timeout if backend doesn't start in 30 seconds
  setTimeout(() => {
    if (!backendReady) {
      dialog.showErrorBox(
        'EDITH — Backend Timeout',
        'The backend did not start within 30 seconds.\n\nMake sure your OpenRouter API key is set in the .env file.',
      );
      app.quit();
    }
  }, 30_000);
}

// ─── Create Main Window ───────────────────────────────────────
function createWindow() {
  const iconExists = fs.existsSync(ICON_PATH);

  mainWindow = new BrowserWindow({
    width:  1400,
    height: 900,
    minWidth:  1024,
    minHeight: 700,
    icon: iconExists ? ICON_PATH : undefined,
    title: 'EDITH — AI Business Hub',
    backgroundColor: '#0f0f1a',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    // Remove default menu bar
    autoHideMenuBar: true,
    frame: true,
    show: false, // Don't show until ready-to-show
  });

  // Remove menu bar completely
  mainWindow.setMenu(null);

  // Load the frontend
  if (fs.existsSync(FRONTEND_DIST)) {
    // Production: load built frontend
    mainWindow.loadFile(FRONTEND_DIST);
  } else if (isDev) {
    // Development: load Vite dev server
    mainWindow.loadURL('http://localhost:5173');
  } else {
    dialog.showErrorBox(
      'EDITH — Frontend Not Found',
      `Cannot find frontend at:\n${FRONTEND_DIST}\n\nPlease run: cd frontend && npm run build`,
    );
    app.quit();
    return;
  }

  // Show window once loaded
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  // Open external links in default browser, not Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Minimize to tray instead of closing
  mainWindow.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ─── System Tray ─────────────────────────────────────────────
function createTray() {
  // Use icon if available, otherwise create a simple placeholder
  let trayIcon;
  if (fs.existsSync(ICON_PATH)) {
    trayIcon = nativeImage.createFromPath(ICON_PATH).resize({ width: 16, height: 16 });
  } else {
    // 1x1 transparent PNG as fallback
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('EDITH — AI Business Hub');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open EDITH',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Open Data Folder',
      click: () => {
        const dataDir = path.join(process.env.APPDATA || '', 'EDITH');
        if (fs.existsSync(dataDir)) shell.openPath(dataDir);
      },
    },
    {
      label: 'Edit .env Settings',
      click: () => {
        if (fs.existsSync(ENV_FILE)) shell.openPath(ENV_FILE);
        else dialog.showMessageBox({ message: 'No .env file found at: ' + ENV_FILE });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit EDITH',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });

  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// ─── IPC Handlers ─────────────────────────────────────────────
ipcMain.handle('get-app-version', () => app.getVersion());
ipcMain.handle('get-data-path', () => path.join(process.env.APPDATA || '', 'EDITH'));
ipcMain.handle('open-data-folder', () => {
  const dir = path.join(process.env.APPDATA || '', 'EDITH');
  if (fs.existsSync(dir)) shell.openPath(dir);
});

// ─── App lifecycle ────────────────────────────────────────────
app.whenReady().then(() => {
  createTray();
  startBackend();
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  // Kill backend on exit
  if (backendProc && !backendProc.killed) {
    console.log('[Electron] Killing backend...');
    backendProc.kill('SIGTERM');
    // Force kill after 3s if it doesn't exit
    setTimeout(() => {
      if (backendProc && !backendProc.killed) backendProc.kill('SIGKILL');
    }, 3000);
  }
});

app.on('window-all-closed', () => {
  // On Windows, keep running in system tray
  // User must quit via tray menu
  if (process.platform !== 'darwin' && !tray) {
    isQuitting = true;
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) createWindow();
});
