'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tyche', {
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (s) => ipcRenderer.invoke('save-settings', s),
  openURL: (url) => ipcRenderer.invoke('open-url', url),
  openScreenRecordingSettings: () => ipcRenderer.invoke('open-screen-recording-settings'),
  copyClipboardText: (text) => ipcRenderer.invoke('copy-clipboard-text', text),
});
