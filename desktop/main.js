// CodeOrbit desktop shell.
//
// This does not reimplement the editor — it points a native window at the
// same web client the browser uses (CODEORBIT_URL), and adds the things a
// browser tab can't give you: a dock/taskbar icon, a system tray with quick
// access, native OS notifications instead of browser notification banners,
// and external links (e.g. a GitHub export URL) opening in the user's real
// browser instead of inside the app.

const { app, BrowserWindow, Tray, Menu, nativeImage, Notification, ipcMain, shell } = require('electron');
const path = require('path');

const TARGET_URL = process.env.CODEORBIT_URL || 'http://localhost:4000';
const IS_DEV = !!process.env.CODEORBIT_DEV;
const ICON_PATH = path.join(__dirname, 'assets', 'icon.png');

let mainWindow = null;
let tray = null;

function createWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return mainWindow;
  }

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: 'CodeOrbit',
    icon: ICON_PATH,
    backgroundColor: '#0f1115',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // preload needs to reach ipcRenderer; renderer content itself stays remote/untrusted
    },
  });

  win.once('ready-to-show', () => win.show());

  // Anything the page tries to open in a new tab/window (GitHub export links,
  // "open hosted app" links, etc.) goes to the user's real browser instead of
  // spawning another bare Electron window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('did-fail-load', (_e, code, desc) => {
    if (code === -102 /* CONNECTION_REFUSED */) {
      win.loadURL(
        'data:text/html,' +
          encodeURIComponent(`
        <body style="font:14px -apple-system,sans-serif;background:#0f1115;color:#e6e6e6;
                      display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
          <div style="text-align:center;max-width:420px">
            <h2>Can't reach CodeOrbit</h2>
            <p>No server responded at<br><code>${TARGET_URL}</code></p>
            <p style="opacity:.7">Start the server (and client, in dev) first, then reopen this window.</p>
          </div>
        </body>`)
      );
    }
  });

  win.loadURL(TARGET_URL);
  if (IS_DEV) win.webContents.openDevTools({ mode: 'detach' });

  win.on('close', (e) => {
    // Match normal desktop-app behaviour on macOS: closing the window doesn't
    // quit the app, it just hides it — reopen from the dock or the tray.
    if (process.platform === 'darwin' && !app.isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  mainWindow = win;
  return win;
}

function buildTray() {
  const image = nativeImage.createFromPath(ICON_PATH).resize({ width: 18, height: 18 });
  tray = new Tray(image);
  tray.setToolTip('CodeOrbit');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open CodeOrbit', click: () => createWindow() },
      { type: 'separator' },
      { label: 'Reload', click: () => mainWindow && mainWindow.reload() },
      { type: 'separator' },
      {
        label: 'Quit CodeOrbit',
        click: () => {
          app.isQuitting = true;
          app.quit();
        },
      },
    ])
  );
  tray.on('click', () => createWindow());
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => createWindow() },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => mainWindow && mainWindow.reload() },
        { label: 'Toggle DevTools', accelerator: 'CmdOrCtrl+Alt+I', click: () => mainWindow && mainWindow.webContents.toggleDevTools() },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Renderer-side `new Notification(...)` calls are intercepted by preload.js
// and forwarded here over IPC, so any notification the web client already
// raises (or will raise in future) becomes a real native OS notification
// instead of an in-tab banner — with zero changes needed in client code.
ipcMain.on('codeorbit:notify', (_event, { title, body }) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: title || 'CodeOrbit', body: body || '', icon: ICON_PATH });
  n.on('click', () => createWindow());
  n.show();
});

app.whenReady().then(() => {
  createWindow();
  buildTray();
  buildMenu();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  app.isQuitting = true;
});
