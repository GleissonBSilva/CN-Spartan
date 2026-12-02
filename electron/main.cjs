const { app, BrowserWindow, globalShortcut, shell } = require('electron');
const path = require('path');

const APP_URL = 'https://cn-spartan.pages.dev';
const APP_ORIGIN = new URL(APP_URL).origin;

// Único tipo de popup que será "validado" em segundo plano: o token do embed SuperFlix.
// Qualquer outro destino (propaganda etc.) é simplesmente descartado.
const EMBED_HOSTS = new Set(['superflixapi.boats', 'superflixapi.lat']);
const VALIDATION_MS = 2000;

function validateEmbedToken(url) {
  const win = new BrowserWindow({
    show: false,
    width: 800,
    height: 600,
    webPreferences: {
      audioMuted: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadURL(url).catch(() => {});
  setTimeout(() => {
    if (!win.isDestroyed()) win.destroy();
  }, VALIDATION_MS);
}

function handleWindowOpen(url) {
  try {
    const u = new URL(url);
    if (
      (u.protocol === 'https:' || u.protocol === 'http:') &&
      EMBED_HOSTS.has(u.hostname)
    ) {
      validateEmbedToken(url);
    }
  } catch {
    // URL inválida: ignora
  }
  return { action: 'deny' };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    title: 'Cine Spartan TV Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({ url }) => handleWindowOpen(url));

  // Iframes dos players também não podem abrir popups visíveis
  win.webContents.on('did-create-window', (child) => child.destroy());
  win.webContents.on('did-attach-webview', (_e, wc) => {
    wc.setWindowOpenHandler(({ url }) => handleWindowOpen(url));
  });

  // Navegação do frame principal só dentro do app; links externos vão ao navegador padrão
  win.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).origin !== APP_ORIGIN) {
      e.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });

  win.loadURL(APP_URL);
  return win;
}

app.whenReady().then(() => {
  createWindow();
  globalShortcut.register('F11', () => {
    const win = BrowserWindow.getFocusedWindow();
    if (win) win.setFullScreen(!win.isFullScreen());
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
