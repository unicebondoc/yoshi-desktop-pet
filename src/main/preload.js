'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tyche', {
  onShowComment:    (cb) => ipcRenderer.on('show-comment',      (_, v) => cb(v)),
  onSettingsUpdated:(cb) => ipcRenderer.on('settings-updated',  (_, v) => cb(v)),
  onPetEvent:       (cb) => ipcRenderer.on('pet-event',         (_, v) => cb(v)),
  getSettings:      ()  => ipcRenderer.invoke('get-settings'),
  sendPetReply:     (text) => ipcRenderer.invoke('pet-reply', text),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('set-ignore-mouse-events', ignore),
  setFocusable: (focusable) => ipcRenderer.send('set-focusable', focusable),
  moveWindow:       (dx, dy) => ipcRenderer.send('move-window', dx, dy),
  showContextMenu:  ()  => ipcRenderer.send('show-context-menu'),
});
