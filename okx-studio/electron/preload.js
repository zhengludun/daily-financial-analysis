const { contextBridge, ipcRenderer } = require('electron');

let cache = {};
try {
  cache = ipcRenderer.sendSync('store:all') || {};
} catch (e) {
  cache = {};
}

function has(k) {
  return Object.prototype.hasOwnProperty.call(cache, k);
}

contextBridge.exposeInMainWorld('okxBridge', {
  platform: 'electron',
  storeGet(key) {
    return has(key) ? cache[key] : null;
  },
  storeSet(key, value) {
    if (value === null || value === undefined) delete cache[key];
    else cache[key] = value;
    ipcRenderer.invoke('store:set', key, value);
  },
  storeClear() {
    cache = {};
    ipcRenderer.invoke('store:clear');
  },
  ocr(dataUrl) {
    return ipcRenderer.invoke('ocr:run', dataUrl);
  },
  info() {
    return ipcRenderer.invoke('app:info');
  },
  exportData() {
    return ipcRenderer.invoke('app:export');
  },
  saveText(name, text) {
    return ipcRenderer.invoke('app:saveText', name, text);
  }
});
