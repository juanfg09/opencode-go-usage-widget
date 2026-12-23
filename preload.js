const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('widget', {
  getUsage: () => ipcRenderer.invoke('usage:get'),
  getBounds: () => ipcRenderer.invoke('window:getBounds'),
  setBounds: (bounds, mode) => ipcRenderer.invoke('window:setBounds', bounds, mode || 'resize'),
  saveBounds: (bounds) => ipcRenderer.invoke('window:saveBounds', bounds),
  isLocked: () => ipcRenderer.invoke('window:isLocked'),
  getLayout: () => ipcRenderer.invoke('layout:get'),
  getI18n: () => ipcRenderer.invoke('i18n:get'),
  onLangChanged: (cb) => ipcRenderer.on('lang:changed', () => cb()),
  showMenu: () => ipcRenderer.invoke('menu:show'),
  onRefresh: (cb) => ipcRenderer.on('usage:refresh', () => cb()),
  onLockChanged: (cb) => ipcRenderer.on('window:lockChanged', (_e, locked) => cb(locked)),
  onLayoutChanged: (cb) => ipcRenderer.on('layout:changed', (_e, layout) => cb(layout)),
});
