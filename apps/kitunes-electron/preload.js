const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronBridge', {
  // Main → Renderer
  onSetTheme:        (cb) => ipcRenderer.on('set-theme',          (_e, theme) => cb(theme)),
  onAdjustFontScale: (cb) => ipcRenderer.on('adjust-font-scale',  (_e, delta) => cb(delta)),
  onOpenFontSizes:   (cb) => ipcRenderer.on('open-font-sizes',    () => cb()),

  // Renderer → Main (keep menu checkmarks in sync)
  notifyTheme: (theme) => ipcRenderer.send('theme-changed', theme),
});
