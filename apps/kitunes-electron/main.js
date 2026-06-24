const { app, BrowserWindow, ipcMain, Menu, protocol, net, nativeTheme, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const DIST = app.isPackaged
  ? path.join(process.resourcesPath, 'dist')
  : path.join(__dirname, '../kitunes-client/dist');

let buildInfo = { version: 'dev', commit: 'dev' };
try {
  const buildInfoPath = app.isPackaged
    ? path.join(process.resourcesPath, 'buildInfo.json')
    : path.join(__dirname, '../../buildInfo.json');
  buildInfo = JSON.parse(fs.readFileSync(buildInfoPath, 'utf8'));
} catch {}

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

nativeTheme.themeSource = 'dark';

app.setAboutPanelOptions({ copyright: 'Kit Hayes' });

app.on('certificate-error', (event, _webContents, _url, _error, _certificate, callback) => {
  event.preventDefault();
  callback(true);
});

app.whenReady().then(() => {
  // Trust self-signed certificates from the media server
  session.defaultSession.setCertificateVerifyProc((_request, callback) => {
    callback(0);
  });

  // Inject CORS headers so renderer fetch() can reach the media server from the app:// origin
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'access-control-allow-origin': ['*'],
        'access-control-allow-methods': ['GET, POST, PUT, PATCH, DELETE, OPTIONS'],
        'access-control-allow-headers': ['Content-Type'],
      },
    });
  });

  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    let filePath = path.join(DIST, url.pathname);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST, 'index.html');
    }

    return net.fetch(pathToFileURL(filePath).toString());
  });

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: `Kitunes — ${buildInfo.version} · ${buildInfo.commit}`,
    icon: path.join(__dirname, 'images/icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  let currentTheme = 'system';

  const isMac = process.platform === 'darwin';

  function buildMenu() {
    const template = [];

    if (isMac) {
      template.push({
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      });
    }

    template.push(
      {
        label: 'Accessibility',
        submenu: [
          {
            label: 'Font Size',
            submenu: [
              { label: 'Decrease', accelerator: 'CmdOrCtrl+-', click: () => win.webContents.send('adjust-font-scale', -1) },
              { label: 'Reset',    accelerator: 'CmdOrCtrl+0', click: () => win.webContents.send('adjust-font-scale',  0) },
              { label: 'Increase', accelerator: 'CmdOrCtrl+=', click: () => win.webContents.send('adjust-font-scale', +1) },
              { type: 'separator' },
              { label: 'More Options…', click: () => win.webContents.send('open-font-sizes') },
            ],
          },
          {
            label: 'Color Theme',
            submenu: [
              { label: 'System', type: 'radio', checked: currentTheme === 'system', click: () => win.webContents.send('set-theme', 'system') },
              { label: 'Light',  type: 'radio', checked: currentTheme === 'light',  click: () => win.webContents.send('set-theme', 'light')  },
              { label: 'Dark',   type: 'radio', checked: currentTheme === 'dark',   click: () => win.webContents.send('set-theme', 'dark')   },
            ],
          },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'Help',
        submenu: [
          { label: 'Toggle Developer Console', accelerator: 'F12', click: () => win.webContents.toggleDevTools() },
        ],
      },
    );

    if (!isMac) {
      template.push({
        label: 'File',
        submenu: [{ role: 'quit' }],
      });
    }

    return Menu.buildFromTemplate(template);
  }

  Menu.setApplicationMenu(buildMenu());

  ipcMain.on('theme-changed', (_e, theme) => {
    currentTheme = theme;
    Menu.setApplicationMenu(buildMenu());
  });

  const windowTitle = `Kitunes — ${buildInfo.version} · ${buildInfo.commit}`;

  // Re-apply after the page loads (the HTML <title> tag overrides BrowserWindow title on load).
  win.webContents.on('did-finish-load', () => win.setTitle(windowTitle));
  // Prevent Expo Router's subsequent document.title updates from overriding it.
  win.webContents.on('page-title-updated', (event) => event.preventDefault());

  win.loadURL('app://kitunes/');
});

app.on('window-all-closed', () => {
  app.quit();
});
