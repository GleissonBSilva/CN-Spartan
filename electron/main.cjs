const { app, BrowserWindow, globalShortcut, session, shell } = require('electron');
const path = require('path');

const APP_URL = 'https://cn-spartan.pages.dev';
const APP_ORIGIN = new URL(APP_URL).origin;

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Domínios legítimos de players/verificação que podem abrir janela auxiliar de challenge/sessão
const TRUSTED_PLAYER_HOST_PATTERNS = [
  'superflixapi',
  'challenges.cloudflare.com',
  'cloudflare.com',
  'vidlink.pro',
  'vidsrc.',
  'multiembed.mov',
  'streamingnow.mov',
  '2embed.cc',
  'warezcdn.',
];

// Redes de propaganda invasivas e redirecionadores de adware bloqueados
const BLOCKED_AD_PATTERNS = [
  'adsterra', 'popads', 'clickadu', 'propellerads', 'monetag',
  'exoclick', 'adnxs', 'histats', 'adkeep', 'syndication',
  'doubleclick', 'trafficjunky', 'richaudience', 'bet365',
  '1xbet', 'blaze', 'betano', 'onclkds', 'clkmc', 'go.redirect',
  'directrev', 'adtrue', 'yllix', 'hilltopads', 'galaksion',
  'a-ads', 'pushwhoosh', 'notix', 'tsyndicate', 'admaven',
  'coinhive', 'realsrv', 'mcclp', 'trafficfactory',
  'googlesyndication', 'googleadservices', 'vidazoo', 'teads',
  'pubmatic', 'openx', 'rubiconproject', 'criteo', 'outbrain',
  'taboola', 'mgid', 'inmobi', 'vdo.ai', 'adcash', 'popcash',
  'bidvertiser', 'betfair', 'sportingbet', 'kto.com', 'cassino',
  'tigrinho', 'stake.com', 'aff_short_key', 'clickid', 'popmyads',
  'juicyads', 'trafficstars', 'ero-advertising', 'hubvisor',
];

function isBlockedAdUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const lower = rawUrl.toLowerCase();
  return BLOCKED_AD_PATTERNS.some((p) => lower.includes(p));
}

function isTrustedEmbedChallengeUrl(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank') return true;
  if (isBlockedAdUrl(rawUrl)) return false;
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    return TRUSTED_PLAYER_HOST_PATTERNS.some((p) => host.includes(p));
  } catch {
    return false;
  }
}

function handleWindowOpen(url, disposition) {
  if (!url) return { action: 'deny' };
  if (isBlockedAdUrl(url)) return { action: 'deny' };

  // Links externos legítimos do próprio app (ex: download APK, TMDB, uBlock)
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname.includes('github.com') ||
      parsed.hostname.includes('themoviedb.org') ||
      parsed.hostname.includes('ublockorigin.com') ||
      parsed.hostname.includes('wa.me') ||
      parsed.hostname.includes('whatsapp.com')
    ) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
  } catch {}

  // Permite que challenges/tokens legítimos do player (ex: superflixapi / turnstile)
  // completem a validação na mesma sessão de cookies sem exibir propaganda ao usuário
  if (isTrustedEmbedChallengeUrl(url)) {
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        show: false,
        width: 480,
        height: 600,
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      },
    };
  }

  return { action: 'deny' };
}

function attachChildChallengeGuards(childWin) {
  if (!childWin || childWin.isDestroyed()) return;
  childWin.webContents.setAudioMuted(true);
  childWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const closeTimer = setTimeout(() => {
    if (!childWin.isDestroyed()) childWin.destroy();
  }, 12000);

  childWin.on('closed', () => clearTimeout(closeTimer));

  const guardNavigation = (e, targetUrl) => {
    if (!targetUrl || targetUrl === 'about:blank') return;
    if (isBlockedAdUrl(targetUrl) || !isTrustedEmbedChallengeUrl(targetUrl)) {
      e.preventDefault();
      if (!childWin.isDestroyed()) childWin.destroy();
    }
  };

  childWin.webContents.on('will-navigate', guardNavigation);
  childWin.webContents.on('will-redirect', guardNavigation);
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
  win.webContents.setWindowOpenHandler(({ url, disposition }) =>
    handleWindowOpen(url, disposition)
  );

  // Anexa handlers em todos os iframes (inclusive cross-origin, como superflixapi)
  win.webContents.on('frame-created', (_event, details) => {
    const frame = details.frame;
    if (!frame) return;
    // Em versões recentes do Electron, popups de subframes passam por setWindowOpenHandler do webContents principal
  });

  win.webContents.on('did-create-window', (childWin) => {
    attachChildChallengeGuards(childWin);
  });

  win.webContents.on('did-attach-webview', (_e, wc) => {
    wc.setWindowOpenHandler(({ url, disposition }) => handleWindowOpen(url, disposition));
  });

  // Navegação do frame principal só dentro do app; bloqueia redirecionamento de adware
  win.webContents.on('will-navigate', (e, url) => {
    try {
      const parsed = new URL(url);
      if (parsed.origin !== APP_ORIGIN) {
        e.preventDefault();
        if (!isBlockedAdUrl(url) && (parsed.hostname.includes('github.com') || parsed.hostname.includes('wa.me') || parsed.hostname.includes('whatsapp.com'))) {
          shell.openExternal(url);
        }
      }
    } catch {
      e.preventDefault();
    }
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });

  win.loadURL(APP_URL, { userAgent: CHROME_UA });
  return win;
}

app.whenReady().then(() => {
  const ses = session.defaultSession;
  ses.setUserAgent(CHROME_UA);

  ses.webRequest.onBeforeRequest((details, callback) => {
    if (details.resourceType !== 'mainFrame' && isBlockedAdUrl(details.url)) {
      return callback({ cancel: true });
    }
    callback({ cancel: false });
  });

  // Remove a assinatura Electron/ e garante Referer válido nas requisições aos players
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders;
    headers['User-Agent'] = CHROME_UA;
    try {
      const host = new URL(details.url).hostname.toLowerCase();
      if (host.includes('superflixapi') && !headers['Referer']) {
        headers['Referer'] = APP_URL + '/';
      }
    } catch {}
    callback({ requestHeaders: headers });
  });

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
