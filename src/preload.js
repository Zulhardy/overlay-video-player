// Bridge between the overlay UI pages and the main process. (Not loaded into video pages.)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ovl', {
  cmd: (action, arg) => ipcRenderer.invoke('cmd', { action, arg }),
  hotkeys: {
    get: () => ipcRenderer.invoke('hotkeys:get'),
    set: (name, accel) => ipcRenderer.invoke('hotkeys:set', { name, accel }),
    reset: () => ipcRenderer.invoke('hotkeys:reset'),
    pause: () => ipcRenderer.invoke('hotkeys:pause'),
    resume: () => ipcRenderer.invoke('hotkeys:resume')
  },
  on: (ch, fn) => { if (['ui', 'state', 'hover', 'status', 'refresh', 'captions', 'section', 'pillDragEnded', 'updates'].includes(ch)) ipcRenderer.on(ch, (_e, d) => fn(d)); },
  updates: {
    get: () => ipcRenderer.invoke('updates:get'),
    check: () => ipcRenderer.invoke('updates:check'),
    install: () => ipcRenderer.invoke('updates:install'),
    restart: () => ipcRenderer.invoke('updates:restart'),
    setPref: (key, value) => ipcRenderer.invoke('updates:setPref', { key, value }),
    openRelease: () => ipcRenderer.invoke('updates:openRelease')
  },
  loader: {
    get: () => ipcRenderer.invoke('loader:get'),
    load: (o) => ipcRenderer.invoke('loader:load', o),
    browse: () => ipcRenderer.invoke('loader:browse'),
    opacity: (o) => ipcRenderer.invoke('loader:opacity', o),
    setup: () => ipcRenderer.invoke('loader:setup'),
    setTheme: (t) => ipcRenderer.invoke('loader:setTheme', t),
    action: (name) => ipcRenderer.invoke('loader:action', name),
    newKey: () => ipcRenderer.invoke('loader:newKey'),
    openLogs: () => ipcRenderer.invoke('loader:openLogs'),
    copyBookmarklet: () => ipcRenderer.invoke('loader:copyBookmarklet'),
    fav: (action, arg) => ipcRenderer.invoke('loader:fav', { action, arg }),
    close: () => ipcRenderer.send('loader:close')
  }
});
