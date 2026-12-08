const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = ['config', 'media', 'sys', 'bt', 'net', 'wallpaper'];

contextBridge.exposeInMainWorld('api', {
  lang: ipcRenderer.sendSync('lang:get'),   // язык интерфейса нужен сразу, до отрисовки
  on: (ch, cb) => { if (CHANNELS.includes(ch)) ipcRenderer.on(ch, (_e, d) => cb(d)); },
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (cfg) => ipcRenderer.send('config:set', cfg),
  getMedia: () => ipcRenderer.invoke('media:get'),
  mediaCmd: (cmd) => ipcRenderer.send('media:cmd', cmd),
  getBt: () => ipcRenderer.invoke('bt:get'),
  getSys: () => ipcRenderer.invoke('sys:get'),
  getNet: () => ipcRenderer.invoke('net:get'),
  getWallpaper: () => ipcRenderer.invoke('wallpaper:get'),
  wallpaperPalette: () => ipcRenderer.invoke('wallpaper:palette'),
  launchIcons: (targets) => ipcRenderer.invoke('launcher:icons', targets),
  captureSource: () => ipcRenderer.invoke('wallpaper:capture-source'),
  excludeFromCapture: (on) => ipcRenderer.send('desk:exclude-capture', on),
  pickPhotos: () => ipcRenderer.invoke('photos:pick'),
  pickLaunch: (kind) => ipcRenderer.invoke('launcher:pick', kind),
  launch: (target) => ipcRenderer.send('launcher:open', target),
  fetchJson: (url) => ipcRenderer.invoke('fetch:json', url),
  fetchText: (url) => ipcRenderer.invoke('fetch:text', url),
  setRegion: (rects) => ipcRenderer.send('region:set', rects),
  floatDrag: (on) => ipcRenderer.send('float:drag', on),   // окно «поверх всех» тянут мышью за карточку
  openEditor: () => ipcRenderer.send('editor:open'),
});
