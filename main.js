const { app, BrowserWindow, ipcMain, screen, shell, Menu } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { getUsage } = require('./usage');
const locales = require('./locales');

// Mismo tamaño que el contenido (stage) para que no sobre espacio vacío.
const SIZES = {
  horizontal: { width: 302, height: 142 },
  vertical: { width: 194, height: 398 },
};
const SIZE_VERSION = 3;
const MIN_W = 140;
const MIN_H = 90;

/** @type {Map<string, BrowserWindow>} displayId -> ventana */
const windows = new Map();
/** @type {Map<number, string>} webContents.id -> displayId */
const winDisplay = new Map();

function settingsPath() {
  return path.join(app.getPath('userData'), 'window.json');
}

function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
  } catch {
    return {};
  }
}

function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(next, null, 2));
  } catch {
    /* ignorar */
  }
  return next;
}

function currentLayout() {
  return loadSettings().layout === 'vertical' ? 'vertical' : 'horizontal';
}

function currentLang() {
  const saved = loadSettings().lang;
  if (saved && locales[saved]) return saved;
  const loc = String(app.getLocale() || 'es').toLowerCase();
  if (loc.startsWith('en')) return 'en';
  if (loc.startsWith('pt')) return 'pt';
  if (loc.startsWith('fr')) return 'fr';
  return 'es';
}

function i18nPayload() {
  const lang = currentLang();
  const strings = locales[lang];
  return { lang, strings, dateLocale: strings.dateLocale };
}

function setLanguage(lang) {
  if (!locales[lang]) return;
  saveSettings({ lang });
  for (const win of windows.values()) {
    if (!win.isDestroyed()) win.webContents.send('lang:changed', lang);
  }
}

function applyAutoStart(enable) {
  saveSettings({ autoStart: !!enable });
  try {
    app.setLoginItemSettings({
      openAtLogin: !!enable,
      path: process.execPath,
      args: app.isPackaged ? [] : [path.join(__dirname)],
    });
  } catch {
    /* ignorar */
  }
}

function autoStartEnabled() {
  return loadSettings().autoStart !== false;
}

function displayKey(display) {
  return String(display.id);
}

function sizeForSettings(settings) {
  const def = SIZES[currentLayout()];
  if (settings.sizeV !== SIZE_VERSION) return { width: def.width, height: def.height };
  return {
    width: Math.max(MIN_W, Number(settings.width) || def.width),
    height: Math.max(MIN_H, Number(settings.height) || def.height),
  };
}

function migrateSizeVersion() {
  const settings = loadSettings();
  if (settings.sizeV === SIZE_VERSION) return;
  const def = SIZES[currentLayout()];
  saveSettings({ sizeV: SIZE_VERSION, width: def.width, height: def.height });
}

/**
 * Posición compartida entre monitores como fracción del espacio libre
 * (0 = borde izquierdo/arriba, 1 = borde derecho/abajo del área de trabajo).
 * Por defecto arriba a la derecha en todas las pantallas.
 */
function loadAnchor(settings) {
  if (typeof settings.relX === 'number' && typeof settings.relY === 'number') {
    return { fx: clamp01(settings.relX), fy: clamp01(settings.relY) };
  }
  // Migración: si había una posición guardada de un solo monitor, se usa como referencia.
  if (typeof settings.x === 'number' && typeof settings.y === 'number') {
    const primary = screen.getPrimaryDisplay();
    const wa = primary.workArea;
    const { width, height } = sizeForSettings(settings);
    const freeW = Math.max(1, wa.width - width);
    const freeH = Math.max(1, wa.height - height);
    return {
      fx: clamp01((settings.x - wa.x) / freeW),
      fy: clamp01((settings.y - wa.y) / freeH),
    };
  }
  return { fx: 1, fy: 0 };
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function boundsFromAnchor(display, anchor, width, height) {
  const wa = display.workArea;
  const x = wa.x + anchor.fx * Math.max(0, wa.width - width);
  const y = wa.y + anchor.fy * Math.max(0, wa.height - height);
  return clampToDisplay({ x, y, width, height }, display);
}

function boundsForDisplay(display) {
  const settings = loadSettings();
  const { width, height } = sizeForSettings(settings);
  return boundsFromAnchor(display, loadAnchor(settings), width, height);
}

function saveBoundsForWindow(win, bounds) {
  const id = winDisplay.get(win.webContents.id);
  if (!id || !bounds) return null;
  const display = screen.getDisplayMatching(bounds);
  const wa = display.workArea;
  const anchor = {
    fx: clamp01((bounds.x - wa.x) / Math.max(1, wa.width - bounds.width)),
    fy: clamp01((bounds.y - wa.y) / Math.max(1, wa.height - bounds.height)),
  };
  saveSettings({
    relX: anchor.fx,
    relY: anchor.fy,
    width: bounds.width,
    height: bounds.height,
    sizeV: SIZE_VERSION,
  });
  return { anchor, width: bounds.width, height: bounds.height };
}

function clampToDisplay(bounds, display) {
  const wa = display.workArea;
  const width = Math.max(MIN_W, Math.round(bounds.width));
  const height = Math.max(MIN_H, Math.round(bounds.height));
  let x = Math.round(bounds.x);
  let y = Math.round(bounds.y);
  if (width <= wa.width) x = Math.min(Math.max(x, wa.x), wa.x + wa.width - width);
  else x = wa.x;
  if (height <= wa.height) y = Math.min(Math.max(y, wa.y), wa.y + wa.height - height);
  else y = wa.y;
  return { x, y, width, height };
}

function createWindowForDisplay(display) {
  const key = displayKey(display);
  if (windows.has(key)) return windows.get(key);
  const bounds = boundsForDisplay(display);

  const win = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    // Vive sobre el fondo de pantalla del monitor, pero cualquier ventana normal lo tapa.
    alwaysOnTop: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: 'OpenCode Go',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  const wcId = win.webContents.id;
  windows.set(key, win);
  winDisplay.set(wcId, key);

  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
  win.webContents.once('did-finish-load', () => {
    win.webContents.send('layout:changed', currentLayout());
    win.webContents.send('lang:changed', currentLang());
  });
  win.on('closed', () => {
    windows.delete(key);
    winDisplay.delete(wcId);
  });
  return win;
}

function reconcileDisplays() {
  const displays = screen.getAllDisplays();
  const ids = new Set(displays.map(displayKey));
  for (const [key, win] of [...windows.entries()]) {
    if (!ids.has(key) && !win.isDestroyed()) win.close();
  }
  for (const display of displays) {
    if (!windows.has(displayKey(display))) createWindowForDisplay(display);
  }
}

function winFromEvent(event) {
  return BrowserWindow.fromWebContents(event.sender) || null;
}

function applyBounds(win, bounds, save) {
  if (!win || win.isDestroyed() || !bounds) return null;
  const display = screen.getDisplayMatching(win.getBounds());
  const next = clampToDisplay(bounds, display);
  win.setBounds(next);
  if (save) saveBoundsForWindow(win, next);
  return next;
}

/** Coloca todas las ventanas (menos `except`) en la misma posición relativa. */
function applyAnchorToOthers(exceptWin, anchor, width, height) {
  for (const win of windows.values()) {
    if (win === exceptWin || win.isDestroyed()) continue;
    const display = screen.getDisplayMatching(win.getBounds());
    win.setBounds(boundsFromAnchor(display, anchor, width, height));
  }
}

function applyAnchorToAll(anchor, width, height) {
  for (const win of windows.values()) {
    if (win.isDestroyed()) continue;
    const display = screen.getDisplayMatching(win.getBounds());
    win.setBounds(boundsFromAnchor(display, anchor, width, height));
  }
}

function setLayout(layout) {
  const next = layout === 'vertical' ? 'vertical' : 'horizontal';
  const settings = loadSettings();
  const anchor = loadAnchor(settings);
  const size = SIZES[next];
  saveSettings({ layout: next, width: size.width, height: size.height, sizeV: SIZE_VERSION });
  for (const win of windows.values()) {
    if (win.isDestroyed()) continue;
    const display = screen.getDisplayMatching(win.getBounds());
    win.setBounds(boundsFromAnchor(display, anchor, size.width, size.height));
    win.webContents.send('layout:changed', next);
  }
}

function resetDefaultSize() {
  const settings = loadSettings();
  const anchor = loadAnchor(settings);
  const size = SIZES[currentLayout()];
  saveSettings({ width: size.width, height: size.height });
  applyAnchorToAll(anchor, size.width, size.height);
}

ipcMain.handle('usage:get', () => getUsage());
ipcMain.handle('window:getBounds', (event) => {
  const win = winFromEvent(event);
  return win && !win.isDestroyed() ? win.getBounds() : null;
});
ipcMain.handle('window:setBounds', (event, bounds, mode) => {
  const win = winFromEvent(event);
  const next = applyBounds(win, bounds, false);
  // Al arrastrar, las demás pantallas siguen el movimiento en vivo.
  if (next && mode === 'drag') {
    const display = screen.getDisplayMatching(next);
    const wa = display.workArea;
    const anchor = {
      fx: clamp01((next.x - wa.x) / Math.max(1, wa.width - next.width)),
      fy: clamp01((next.y - wa.y) / Math.max(1, wa.height - next.height)),
    };
    applyAnchorToOthers(win, anchor, next.width, next.height);
  }
  return next;
});
ipcMain.handle('window:saveBounds', (event, bounds) => {
  const win = winFromEvent(event);
  const saved = applyBounds(win, bounds, false);
  if (!saved) return null;
  const info = saveBoundsForWindow(win, saved);
  if (info) {
    applyAnchorToOthers(win, info.anchor, info.width, info.height);
  }
  return saved;
});
ipcMain.handle('window:isLocked', () => !!loadSettings().locked);
ipcMain.handle('layout:get', () => currentLayout());
ipcMain.handle('i18n:get', () => i18nPayload());

ipcMain.handle('menu:show', (event) => {
  const win = winFromEvent(event);
  if (!win) return;
  const settings = loadSettings();
  const locked = !!settings.locked;
  const layout = currentLayout();
  const lang = currentLang();
  const t = locales[lang];
  const menu = Menu.buildFromTemplate([
    {
      label: t.menuRefresh,
      click: () => {
        for (const w of windows.values()) if (!w.isDestroyed()) w.webContents.send('usage:refresh');
      },
    },
    {
      label: t.menuConsole,
      click: () => shell.openExternal('https://opencode.ai/console/go'),
    },
    { type: 'separator' },
    {
      label: t.menuHorizontal,
      type: 'radio',
      checked: layout === 'horizontal',
      click: () => setLayout('horizontal'),
    },
    {
      label: t.menuVertical,
      type: 'radio',
      checked: layout === 'vertical',
      click: () => setLayout('vertical'),
    },
    { type: 'separator' },
    {
      label: t.menuLock,
      type: 'checkbox',
      checked: locked,
      click: (item) => {
        saveSettings({ locked: item.checked });
        for (const w of windows.values()) {
          if (!w.isDestroyed()) w.webContents.send('window:lockChanged', item.checked);
        }
      },
    },
    {
      label: t.menuAutoStart,
      type: 'checkbox',
      checked: autoStartEnabled(),
      click: (item) => applyAutoStart(item.checked),
    },
    {
      label: t.menuDefaultSize,
      click: () => resetDefaultSize(),
    },
    {
      label: t.menuLanguage,
      submenu: Object.keys(locales).map((code) => ({
        label: locales[code].label,
        type: 'radio',
        checked: lang === code,
        click: () => setLanguage(code),
      })),
    },
    { type: 'separator' },
    {
      label: t.menuClose,
      click: () => app.quit(),
    },
  ]);
  menu.popup({ window: win });
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    for (const win of windows.values()) {
      if (!win.isDestroyed()) win.showInactive();
    }
  });
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  });
  app.whenReady().then(() => {
    applyAutoStart(autoStartEnabled());
    if (!loadSettings().lang) saveSettings({ lang: currentLang() });
    migrateSizeVersion();
    for (const display of screen.getAllDisplays()) createWindowForDisplay(display);
    screen.on('display-added', reconcileDisplays);
    screen.on('display-removed', reconcileDisplays);
    screen.on('display-metrics-changed', () => {
      reconcileDisplays();
      const settings = loadSettings();
      const { width, height } = sizeForSettings(settings);
      applyAnchorToAll(loadAnchor(settings), width, height);
    });
  });
  app.on('window-all-closed', () => app.quit());
}
